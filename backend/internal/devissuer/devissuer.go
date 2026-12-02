package devissuer

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	maxEmails    = 20
	maxEmailLen  = 254
	maxBodyBytes = 1 << 10
)

type Config struct {
	IssuerURL      string
	Audience       string
	Emails         []string
	AdminEmails    []string
	AllowedOrigins []string
	TokenTTL       time.Duration
}

type Issuer struct {
	cfg     Config
	key     *ecdsa.PrivateKey
	kid     string
	emails  map[string]struct{}
	admins  map[string]struct{}
	origin  map[string]struct{}
	now     func() time.Time
	factors *factors
}

func New(cfg Config) (*Issuer, error) {
	if cfg.IssuerURL == "" {
		return nil, errors.New("devissuer: issuer URL is required")
	}
	if cfg.Audience == "" {
		cfg.Audience = "authenticated"
	}
	if cfg.TokenTTL <= 0 {
		cfg.TokenTTL = time.Hour
	}
	if len(cfg.Emails) == 0 || len(cfg.Emails) > maxEmails {
		return nil, fmt.Errorf("devissuer: between 1 and %d emails are required", maxEmails)
	}
	emails := make(map[string]struct{}, len(cfg.Emails))
	for _, e := range cfg.Emails {
		n, err := normalizeEmail(e)
		if err != nil {
			return nil, err
		}
		emails[n] = struct{}{}
	}
	admins := make(map[string]struct{}, len(cfg.AdminEmails))
	for _, e := range cfg.AdminEmails {
		n, err := normalizeEmail(e)
		if err != nil {
			return nil, errors.New("devissuer: an admin email is not a usable email address")
		}
		if _, ok := emails[n]; !ok {
			return nil, errors.New("devissuer: an admin email is not on the allow-list")
		}
		admins[n] = struct{}{}
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	digest := sha256.Sum256(append(key.X.Bytes(), key.Y.Bytes()...))
	origins := make(map[string]struct{}, len(cfg.AllowedOrigins))
	for _, o := range cfg.AllowedOrigins {
		origins[o] = struct{}{}
	}
	return &Issuer{cfg: cfg, key: key, kid: base64.RawURLEncoding.EncodeToString(digest[:8]), emails: emails, admins: admins, origin: origins, now: time.Now, factors: &factors{byEmail: map[string]*factor{}}}, nil
}

func normalizeEmail(raw string) (string, error) {
	e := strings.ToLower(strings.TrimSpace(raw))
	local, domain, ok := strings.Cut(e, "@")
	if !ok || local == "" || domain == "" || len(e) > maxEmailLen || strings.ContainsAny(e, " \t\r\n*,;<>\"'\\") || strings.Contains(domain, "@") || !strings.Contains(domain, ".") {
		return "", fmt.Errorf("devissuer: %q is not a usable email address", raw)
	}
	return e, nil
}

func subject(email string) string {
	sum := sha256.Sum256([]byte(email))
	return "dev-" + hex.EncodeToString(sum[:16])
}

func (i *Issuer) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("GET /.well-known/jwks.json", i.jwks)
	mux.HandleFunc("POST /dev/login", i.login)
	mux.HandleFunc("POST /dev/mfa/enroll", i.enroll)
	mux.HandleFunc("POST /dev/mfa/verify", i.verify)
	mux.HandleFunc("DELETE /dev/mfa", i.reset)
	return i.cors(mux)
}

func (i *Issuer) jwks(w http.ResponseWriter, _ *http.Request) {
	b64 := base64.RawURLEncoding.EncodeToString
	writeJSON(w, http.StatusOK, map[string]any{"keys": []map[string]string{{
		"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": i.kid,
		"x": b64(i.key.X.FillBytes(make([]byte, 32))), "y": b64(i.key.Y.FillBytes(make([]byte, 32))),
	}}})
}

func (i *Issuer) login(w http.ResponseWriter, r *http.Request) {
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}
	var body struct {
		Email string `json:"email"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request", `Body must be {"email": "..."}`)
		return
	}
	email, err := normalizeEmail(body.Email)
	if _, listed := i.emails[email]; err != nil || !listed {
		writeError(w, http.StatusForbidden, "not_allowed", "This email is not on the local allow-list")
		return
	}
	i.writeToken(w, email, i.factors.enrolled(email), "aal1", "otp")
}

func (i *Issuer) writeToken(w http.ResponseWriter, email string, enrolled bool, aal string, methods ...string) {
	now := i.now()
	amr := make([]map[string]any, len(methods))
	for n, method := range methods {
		amr[n] = map[string]any{"method": method, "timestamp": now.Unix()}
	}
	appMetadata := map[string]string{"provider": "email"}
	if _, ok := i.admins[email]; ok {
		appMetadata["role"] = "admin"
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{
		"iss": i.cfg.IssuerURL, "aud": i.cfg.Audience, "sub": subject(email), "role": "authenticated", "email": email,
		"iat": now.Unix(), "exp": now.Add(i.cfg.TokenTTL).Unix(), "aal": aal, "amr": amr, "app_metadata": appMetadata,
	})
	tok.Header["kid"] = i.kid
	signed, err := tok.SignedString(i.key)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "Internal error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"access_token": signed, "token_type": "bearer", "expires_in": int(i.cfg.TokenTTL.Seconds()),
		"mfa": map[string]bool{"enrolled": enrolled},
	})
}

func (i *Issuer) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		_, ok := i.origin[origin]
		if origin != "" {
			w.Header().Add("Vary", "Origin")
		}
		if ok {
			w.Header().Set("Access-Control-Allow-Origin", origin)
		}
		if r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "" {
			if ok {
				w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
				w.Header().Set("Access-Control-Max-Age", "600")
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": code, "message": message})
}
