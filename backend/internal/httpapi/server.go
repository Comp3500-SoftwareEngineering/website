package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type TokenVerifier interface {
	Verify(token string) (auth.Claims, error)
}

type Server struct {
	Store          store.Store
	Verifier       TokenVerifier
	Catalogue      *catalogue.Catalogue
	Logger         *slog.Logger
	AllowedOrigins []string
	ProductsJSON   []byte
	Products       store.ProductStore
	Staff          store.StaffStore
	Orders         store.OrderStore

	live             atomic.Pointer[snapshot]
	cataloguePending atomic.Bool
	adminMu          sync.Mutex
}

type snapshot struct {
	catalogue *catalogue.Catalogue
	json      []byte
}

func (s *Server) snapshot() *snapshot {
	if live := s.live.Load(); live != nil {
		return live
	}
	return &snapshot{catalogue: s.Catalogue, json: s.ProductsJSON}
}

type ctxKey int

const (
	userKey ctxKey = iota
	requestIDKey
)

func userFrom(ctx context.Context) string {
	user, _ := ctx.Value(userKey).(string)
	return user
}

func (s *Server) log(r *http.Request) *slog.Logger {
	id, _ := r.Context().Value(requestIDKey).(string)
	return s.Logger.With("request_id", id)
}

func pathMatches(template, path string) bool {
	want, got := strings.Split(template, "/"), strings.Split(path, "/")
	if len(want) != len(got) {
		return false
	}
	for i := range want {
		wildcard := strings.HasPrefix(want[i], "{") && strings.HasSuffix(want[i], "}")
		if want[i] != got[i] && !(wildcard && got[i] != "") {
			return false
		}
	}
	return true
}

func (s *Server) Handler() http.Handler {
	s.live.Store(&snapshot{catalogue: s.Catalogue, json: s.ProductsJSON})
	mux := http.NewServeMux()
	var templates []string
	handle := func(pattern string, h http.Handler) {
		mux.Handle(pattern, h)
		_, path, _ := strings.Cut(pattern, " ")
		templates = append(templates, path)
	}
	handle("GET /healthz", http.HandlerFunc(s.healthz))
	handle("GET /readyz", http.HandlerFunc(s.readyz))
	handle("GET /v1/products", http.HandlerFunc(s.products))
	handle("GET /v1/me", s.authenticated(s.me))
	handle("DELETE /v1/me", s.authenticated(s.deleteMe))
	handle("GET /v1/state", s.authenticated(s.getState))
	handle("PUT /v1/state", s.authenticated(s.putState))
	if s.Staff != nil {
		handle("GET /v1/staff/data", s.staffOnly(s.getStaff))
		handle("PUT /v1/staff/data", s.staffOnly(s.putStaff))
		handle("DELETE /v1/staff/data", s.staffOnly(s.resetStaff))
	}
	if s.Orders != nil {
		handle("POST /v1/orders", s.customerOnly(s.createOrder))
		handle("GET /v1/orders", s.authenticated(s.listUserOrders))
		handle("GET /v1/orders/{id}", s.authenticated(s.getUserOrder))
		handle("GET /v1/admin/orders", s.orderAdminOnly(s.listAdminOrders))
		handle("PATCH /v1/admin/orders/{id}/status", s.orderAdminOnly(s.updateOrderStatus))
		handle("DELETE /v1/admin/orders/{id}", s.orderAdminOnly(s.deleteOrder))
	}
	if s.Products != nil {
		handle("PUT /v1/admin/products/{slug}", s.adminOnly(s.putProduct))
		handle("DELETE /v1/admin/products/{slug}", s.adminOnly(s.deleteProduct))
		if _, ok := s.Products.(store.ProductMediaStore); ok {
			handle("GET /v1/products/{slug}/image/{name}", http.HandlerFunc(s.getProductMedia))
		}
	}

	routed := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// ServeMux answers unknown routes in plain text.
		if _, pattern := mux.Handler(r); pattern == "" {
			if slices.ContainsFunc(templates, func(template string) bool { return pathMatches(template, r.URL.Path) }) {
				writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method not allowed")
			} else {
				writeError(w, http.StatusNotFound, "not_found", "Not found")
			}
			return
		}
		mux.ServeHTTP(w, r)
	})
	return s.requestID(s.logRequests(s.recoverer(s.securityHeaders(s.cors(routed)))))
}

func (s *Server) healthz(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *Server) readyz(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := s.Store.Ping(ctx); err != nil {
		s.log(r).Warn("not ready", "error", err.Error())
		writeError(w, http.StatusServiceUnavailable, "not_ready", "Storage is not reachable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
}

func (s *Server) products(w http.ResponseWriter, r *http.Request) {
	if s.cataloguePending.Load() {
		s.adminMu.Lock()
		if s.cataloguePending.Load() {
			if err := s.reloadProducts(r.Context()); err != nil {
				s.adminMu.Unlock()
				s.log(r).Warn("catalogue refresh pending", "error", err)
				writeError(w, http.StatusServiceUnavailable, "catalogue_pending", "Catalogue refresh is pending. Try again shortly.")
				return
			}
		}
		s.adminMu.Unlock()
	}
	body := s.snapshot().json
	if body == nil {
		writeError(w, http.StatusNotFound, "not_found", "Not found")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "public, max-age=60")
	_, _ = w.Write(body)
}

func (s *Server) authenticated(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return s.withClaims(func(w http.ResponseWriter, r *http.Request, claims auth.Claims) { next(w, r, claims.Sub) })
}

func (s *Server) adminOnly(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return s.withClaims(func(w http.ResponseWriter, r *http.Request, claims auth.Claims) {
		if !claims.Admin {
			writeError(w, http.StatusForbidden, "forbidden", "This needs an administrator who has finished two-factor authentication")
			return
		}
		next(w, r, claims.Sub)
	})
}

func (s *Server) orderAdminOnly(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
	return s.withClaims(func(w http.ResponseWriter, r *http.Request, claims auth.Claims) {
		if !claims.OrderAdmin {
			writeError(w, http.StatusForbidden, "forbidden", "This needs an administrator")
			return
		}
		next(w, r, claims.Sub)
	})
}
func (s *Server) customerOnly(next func(http.ResponseWriter, *http.Request, string)) http.Handler {
    return s.withClaims(func(w http.ResponseWriter, r *http.Request, claims auth.Claims) {
        if claims.Admin || claims.OrderAdmin {
            writeError(w, http.StatusForbidden, "forbidden", "Administrators cannot place orders")
            return
        }
        next(w, r, claims.Sub)
    })
}

func (s *Server) withClaims(next func(http.ResponseWriter, *http.Request, auth.Claims)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := bearer(r.Header.Get("Authorization"))
		if !ok {
			unauthorized(w)
			return
		}
		claims, err := s.Verifier.Verify(token)
		if errors.Is(err, auth.ErrMFARequired) {
			writeError(w, http.StatusForbidden, "mfa_required", "Set up two-factor authentication on the sign-in page, then sign in again")
			return
		}
		if err != nil {
			s.Logger.Debug("token rejected", "reason", err.Error())
			unauthorized(w)
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), userKey, claims.Sub)), claims)
	})
}

func unauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="api"`)
	writeError(w, http.StatusUnauthorized, "unauthorized", "Missing or invalid access token")
}

func bearer(header string) (string, bool) {
	scheme, token, found := strings.Cut(header, " ")
	if !found || !strings.EqualFold(scheme, "Bearer") || token == "" || strings.ContainsAny(token, " \t") {
		return "", false
	}
	return token, true
}

type errorBody struct {
	Error   string `json:"error"`
	Message string `json:"message"`
	Version *int64 `json:"version,omitempty"`
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, errorBody{Error: code, Message: message})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

func (s *Server) requestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get("X-Request-Id")
		if !requestIDPattern.MatchString(id) {
			var raw [8]byte
			_, _ = rand.Read(raw[:])
			id = hex.EncodeToString(raw[:])
		}
		w.Header().Set("X-Request-Id", id)
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), requestIDKey, id)))
	})
}

func (s *Server) recoverer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			rec := recover()
			if rec == nil {
				return
			}
			if err, ok := rec.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(rec)
			}
			s.log(r).Error("panic in handler", "path", r.URL.Path, "panic", fmt.Sprint(rec), "stack", string(debug.Stack()))
			if sw, ok := w.(*statusWriter); ok && sw.wrote {
				return
			}
			writeError(w, http.StatusInternalServerError, "internal", "Internal error")
		}()
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
	wrote  bool
}

func (w *statusWriter) WriteHeader(code int) {
	if !w.wrote {
		w.status, w.wrote = code, true
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Write(b []byte) (int, error) {
	w.wrote = true
	return w.ResponseWriter.Write(b)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (s *Server) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		defer func() {
			level := slog.LevelInfo
			if sw.status >= 500 {
				level = slog.LevelWarn
			}
			s.log(r).Log(r.Context(), level, "request", "method", r.Method, "path", r.URL.Path, "status", sw.status, "ms", time.Since(start).Milliseconds())
		}()
		next.ServeHTTP(sw, r)
	})
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) cors(next http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(s.AllowedOrigins))
	for _, o := range s.AllowedOrigins {
		allowed[o] = struct{}{}
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		_, ok := allowed[origin]
		if origin != "" {
			w.Header().Add("Vary", "Origin")
		}
		if ok {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Expose-Headers", "ETag, X-Request-Id")
		}
		if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
			if ok {
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, If-Match, If-None-Match, If-Product-Image, Idempotency-Key")
				w.Header().Set("Access-Control-Max-Age", "600")
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
