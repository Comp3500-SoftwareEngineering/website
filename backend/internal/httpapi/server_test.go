package httpapi

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

const (
	issuer = "https://project.supabase.co/auth/v1"
	origin = "http://localhost:4321"
)

type env struct {
	t     *testing.T
	srv   *httptest.Server
	key   *ecdsa.PrivateKey
	store *store.Memory
	logs  *bytes.Buffer
}

func setup(t *testing.T, st store.Store) *env { return setupWith(t, st, nil) }

func setupWith(t *testing.T, st store.Store, customise func(*Server)) *env {
	t.Helper()
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	b64 := base64.RawURLEncoding.EncodeToString
	pad := func(n *big.Int) []byte { return n.FillBytes(make([]byte, 32)) }
	set, _ := json.Marshal(map[string]any{"keys": []map[string]string{{"kty": "EC", "crv": "P-256", "kid": "k1", "alg": "ES256", "use": "sig", "x": b64(pad(key.X)), "y": b64(pad(key.Y))}}})
	kf, err := keyfunc.NewJWKSetJSON(set)
	if err != nil {
		t.Fatal(err)
	}
	v, err := auth.New(auth.Config{Issuer: issuer, Audience: "authenticated"}, kf.Keyfunc)
	if err != nil {
		t.Fatal(err)
	}
	cat, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	mem, _ := st.(*store.Memory)
	logs := &bytes.Buffer{}
	s := &Server{Store: st, Verifier: v, Catalogue: cat, Logger: slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug})), AllowedOrigins: []string{origin}}
	if customise != nil {
		customise(s)
	}
	srv := httptest.NewServer(s.Handler())
	t.Cleanup(srv.Close)
	return &env{t: t, srv: srv, key: key, store: mem, logs: logs}
}

func (e *env) token(sub string) string {
	return e.tokenWith(sub, "aal2", []map[string]any{{"method": "otp"}, {"method": "totp"}})
}

func (e *env) tokenWith(sub, aal string, amr []map[string]any) string {
	return e.tokenClaims(sub, aal, amr, nil)
}

func (e *env) adminToken(sub string) string {
	return e.tokenClaims(sub, "aal2", []map[string]any{{"method": "otp"}, {"method": "totp"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}})
}

func (e *env) tokenClaims(sub, aal string, amr []map[string]any, extra map[string]any) string {
	claims := jwt.MapClaims{"iss": issuer, "aud": "authenticated", "sub": sub, "role": "authenticated", "exp": time.Now().Add(time.Hour).Unix(), "aal": aal, "amr": amr}
	for k, v := range extra {
		claims[k] = v
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodES256, claims)
	tok.Header["kid"] = "k1"
	s, err := tok.SignedString(e.key)
	if err != nil {
		e.t.Fatal(err)
	}
	return s
}

type resp struct {
	status int
	header http.Header
	body   string
}

func (e *env) do(method, path, token string, body string, hdr map[string]string) resp {
	e.t.Helper()
	req, _ := http.NewRequest(method, e.srv.URL+path, strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return resp{res.StatusCode, res.Header, string(b)}
}

func (e *env) put(token, version, body string) resp {
	return e.do("PUT", "/v1/state", token, body, map[string]string{"If-Match": version, "Content-Type": "application/json"})
}

const goodState = `{"state":{"activeId":"1","builds":[{"id":"1","name":"Build 1","parts":{"processors":{"slug":"ryzen-5-7600","quantity":1}}}]}}`

func errCode(t *testing.T, r resp) string {
	t.Helper()
	var b struct{ Error string }
	if err := json.Unmarshal([]byte(r.body), &b); err != nil {
		t.Fatalf("error body is not JSON: %q", r.body)
	}
	return b.Error
}

func TestHealthzNeedsNoAuth(t *testing.T) {
	e := setup(t, store.NewMemory())
	if r := e.do("GET", "/healthz", "", "", nil); r.status != 200 {
		t.Fatalf("%+v", r)
	}
}

func TestAuthRequired(t *testing.T) {
	e := setup(t, store.NewMemory())
	for name, h := range map[string]string{"none": "", "wrong scheme": "Basic abc", "bearer only": "Bearer", "two tokens": "Bearer a b", "garbage": "Bearer nope"} {
		for _, path := range []string{"/v1/me", "/v1/state"} {
			req, _ := http.NewRequest("GET", e.srv.URL+path, nil)
			if h != "" {
				req.Header.Set("Authorization", h)
			}
			res, _ := http.DefaultClient.Do(req)
			b, _ := io.ReadAll(res.Body)
			res.Body.Close()
			if res.StatusCode != 401 || res.Header.Get("WWW-Authenticate") == "" || !strings.Contains(string(b), `"unauthorized"`) {
				t.Errorf("%s %s: status %d body %s", name, path, res.StatusCode, b)
			}
		}
	}
	for _, r := range []resp{e.do("PUT", "/v1/state", "", goodState, map[string]string{"If-Match": `"0"`, "Content-Type": "application/json"}), e.do("DELETE", "/v1/me", "", "", nil)} {
		if r.status != 401 {
			t.Errorf("write without token: %d", r.status)
		}
	}
}

func TestTokenNeverAppearsInResponsesOrLogs(t *testing.T) {
	e := setup(t, store.NewMemory())
	bad := e.token("u") + "tampered"
	r := e.do("GET", "/v1/state", bad, "", nil)
	if r.status != 401 || strings.Contains(r.body, bad) || strings.Contains(e.logs.String(), bad) || strings.Contains(e.logs.String(), "Bearer") {
		t.Fatalf("token leaked: %+v logs=%s", r, e.logs.String())
	}
}

func TestEmptyThenSaveAndRead(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("user-a")
	r := e.do("GET", "/v1/state", tok, "", nil)
	if r.status != 200 || r.header.Get("ETag") != `"0"` || !strings.Contains(r.body, `"state":null`) {
		t.Fatalf("empty: %+v", r)
	}
	if r := e.do("GET", "/v1/me", tok, "", nil); !strings.Contains(r.body, `"user-a"`) {
		t.Fatalf("me: %+v", r)
	}
	r = e.put(tok, `"0"`, goodState)
	if r.status != 200 || r.header.Get("ETag") != `"1"` || !strings.Contains(r.body, `"version":1`) {
		t.Fatalf("first put: %+v", r)
	}
	r = e.do("GET", "/v1/state", tok, "", nil)
	if !strings.Contains(r.body, `"version":1`) || !strings.Contains(r.body, `"ryzen-5-7600"`) {
		t.Fatalf("read back: %+v", r)
	}
}

func TestIfMatchRules(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	for name, v := range map[string]string{"missing": "", "unquoted": "0", "unquoted multi digit": "123", "one quote only": `"123`, "single-quoted": `'1'`, "weak": `W/"0"`, "letters": `"abc"`, "empty quotes": `""`, "negative": `"-1"`, "huge": `"99999999999999999999"`, "star": "*"} {
		hdr := map[string]string{"Content-Type": "application/json"}
		if v != "" {
			hdr["If-Match"] = v
		}
		if r := e.do("PUT", "/v1/state", tok, goodState, hdr); r.status != 428 || errCode(t, r) != "precondition_required" {
			t.Errorf("%s: %+v", name, r)
		}
	}
}

func TestStaleWriterGetsConflictAndKeepsNothing(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	e.put(tok, `"0"`, goodState)
	r := e.put(tok, `"0"`, goodState)
	if r.status != 412 || errCode(t, r) != "version_conflict" || !strings.Contains(r.body, `"version":1`) || r.header.Get("ETag") != `"1"` {
		t.Fatalf("stale: %+v", r)
	}
	if r := e.put(tok, `"1"`, goodState); r.status != 200 {
		t.Fatalf("current version must work: %+v", r)
	}
}

func TestUsersCannotSeeOrChangeEachOther(t *testing.T) {
	e := setup(t, store.NewMemory())
	a, b := e.token("user-a"), e.token("user-b")
	e.put(a, `"0"`, goodState)
	if r := e.do("GET", "/v1/state", b, "", nil); !strings.Contains(r.body, `"state":null`) || r.header.Get("ETag") != `"0"` {
		t.Fatalf("b sees a's data: %+v", r)
	}
	if r := e.put(b, `"0"`, strings.ReplaceAll(goodState, "Build 1", "B only")); r.status != 200 {
		t.Fatalf("b writes own doc: %+v", r)
	}
	if r := e.do("GET", "/v1/state", a, "", nil); strings.Contains(r.body, "B only") || !strings.Contains(r.body, "Build 1") {
		t.Fatalf("a's data changed: %+v", r)
	}
	e.do("DELETE", "/v1/me", b, "", nil)
	if r := e.do("GET", "/v1/state", a, "", nil); !strings.Contains(r.body, `"version":1`) {
		t.Fatalf("b deleting must not touch a: %+v", r)
	}
	e.put(b, `"0"`, `{"userId":"user-a","state":`+goodState[len(`{"state":`):])
	if r := e.do("GET", "/v1/state?user=user-a&userId=user-a", b, "", nil); !strings.Contains(r.body, `"version":0`) && !strings.Contains(r.body, `"state":null`) {
		t.Fatalf("query must not select a user: %+v", r)
	}
}

func TestBodyValidation(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	part := func(p string) string {
		return `{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{"processors":` + p + `}}]}}`
	}
	cases := map[string]struct {
		body   string
		status int
		code   string
	}{
		"malformed json":          {`{"state":`, 400, "invalid_request"},
		"not an object":           {`[1]`, 400, "invalid_request"},
		"missing state":           {`{}`, 400, "invalid_request"},
		"state null":              {`{"state":null}`, 400, "invalid_request"},
		"unknown top-level field": {`{"state":` + goodState[len(`{"state":`):len(goodState)-1] + `,"extra":1}`, 400, "invalid_request"},
		"unknown field in part":   {part(`{"slug":"ryzen-5-7600","quantity":1,"$set":{"x":1}}`), 400, "invalid_request"},
		"operator as quantity":    {part(`{"slug":"ryzen-5-7600","quantity":{"$ne":0}}`), 400, "invalid_request"},
		"operator as slug":        {part(`{"slug":{"$ne":""},"quantity":1}`), 400, "invalid_request"},
		"quantity as string":      {part(`{"slug":"ryzen-5-7600","quantity":"1"}`), 400, "invalid_request"},
		"quantity fraction":       {part(`{"slug":"ryzen-5-7600","quantity":1.5}`), 400, "invalid_request"},
		"trailing json":           {goodState + ` {}`, 400, "invalid_request"},
		"unknown slug":            {part(`{"slug":"nope","quantity":1}`), 422, "invalid_request"},
		"quantity out of range":   {part(`{"slug":"ryzen-5-7600","quantity":10}`), 422, "invalid_request"},
		"unknown slot":            {`{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{"$where":{"slug":"x","quantity":1}}}]}}`, 422, "invalid_request"},
		"no builds":               {`{"state":{"activeId":"1","builds":[]}}`, 422, "invalid_request"},
		"parts missing":           {`{"state":{"activeId":"1","builds":[{"id":"1","name":"B"}]}}`, 422, "invalid_request"},
		"parts null":              {`{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":null}]}}`, 422, "invalid_request"},
	}
	for name, c := range cases {
		r := e.put(tok, `"0"`, c.body)
		if r.status != c.status || errCode(t, r) != c.code {
			t.Errorf("%s: want %d %s, got %d %s", name, c.status, c.code, r.status, r.body)
		}
	}
	if r := e.do("GET", "/v1/state", tok, "", nil); !strings.Contains(r.body, `"version":0`) {
		t.Fatalf("a rejected write must save nothing: %+v", r)
	}
}

func TestContentTypeAndSize(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	for name, ct := range map[string]string{"missing": "", "text": "text/plain", "form": "application/x-www-form-urlencoded"} {
		hdr := map[string]string{"If-Match": `"0"`}
		if ct != "" {
			hdr["Content-Type"] = ct
		}
		if r := e.do("PUT", "/v1/state", tok, goodState, hdr); r.status != 415 {
			t.Errorf("%s: %d", name, r.status)
		}
	}
	big := `{"state":{"activeId":"1","builds":[{"id":"1","name":"` + strings.Repeat("a", state.MaxDocumentBytes) + `","parts":{}}]}}`
	if r := e.put(tok, `"0"`, big); r.status != 413 || errCode(t, r) != "payload_too_large" {
		t.Fatalf("oversize: %d %s", r.status, r.body[:60])
	}
	if r := e.do("PUT", "/v1/state", tok, goodState, map[string]string{"If-Match": `"0"`, "Content-Type": "application/json; charset=utf-8"}); r.status != 200 {
		t.Fatalf("a charset parameter is fine: %d %s", r.status, r.body)
	}
}

func TestDelete(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	e.put(tok, `"0"`, goodState)
	for i := 0; i < 2; i++ {
		if r := e.do("DELETE", "/v1/me", tok, "", nil); r.status != 204 {
			t.Fatalf("delete #%d: %d", i, r.status)
		}
	}
	r := e.do("GET", "/v1/state", tok, "", nil)
	if !strings.Contains(r.body, `"state":null`) || !strings.Contains(r.body, `"version":2`) || r.header.Get("ETag") != `"2"` {
		t.Fatalf("after delete the state is gone and the version keeps counting: %+v", r)
	}
}

func TestADeleteCannotLetAStaleTabOverwriteLaterData(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	if r := e.put(tok, `"0"`, goodState); r.status != 200 {
		t.Fatalf("first save: %+v", r)
	}
	e.do("DELETE", "/v1/me", tok, "", nil)
	if r := e.put(tok, `"2"`, strings.ReplaceAll(goodState, "Build 1", "Saved after the delete")); r.status != 200 {
		t.Fatalf("recreate from the version a fresh read shows: %+v", r)
	}
	for _, stale := range []string{`"0"`, `"1"`} {
		r := e.put(tok, stale, strings.ReplaceAll(goodState, "Build 1", "Stale tab"))
		if r.status != 412 || errCode(t, r) != "version_conflict" {
			t.Fatalf("a tab that read version %s must be refused: %+v", stale, r)
		}
	}
	if r := e.do("GET", "/v1/state", tok, "", nil); !strings.Contains(r.body, "Saved after the delete") {
		t.Fatalf("the later save must survive: %+v", r)
	}
}

func TestCORS(t *testing.T) {
	e := setup(t, store.NewMemory())
	pre := func(o string) resp {
		return e.do("OPTIONS", "/v1/state", "", "", map[string]string{"Origin": o, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "authorization,if-match,content-type"})
	}
	r := pre(origin)
	h := r.header
	if r.status != 204 || h.Get("Access-Control-Allow-Origin") != origin || !strings.Contains(h.Get("Access-Control-Allow-Methods"), "PUT") ||
		!strings.Contains(h.Get("Access-Control-Allow-Headers"), "If-Match") || h.Get("Access-Control-Allow-Credentials") != "" {
		t.Fatalf("preflight: %+v", r)
	}
	for _, o := range []string{"https://evil.example", "http://localhost:4322", "null", "http://localhost:4321.evil.example", ""} {
		r := pre(o)
		if r.header.Get("Access-Control-Allow-Origin") != "" || r.header.Get("Access-Control-Allow-Methods") != "" {
			t.Errorf("origin %q must get no CORS headers: %+v", o, r.header)
		}
	}
	r = e.do("GET", "/v1/state", e.token("u"), "", map[string]string{"Origin": origin})
	if r.header.Get("Access-Control-Allow-Origin") != origin || r.header.Get("Access-Control-Expose-Headers") != "ETag, X-Request-Id" || !strings.Contains(r.header.Get("Vary"), "Origin") {
		t.Fatalf("simple response: %+v", r.header)
	}
	if r := e.do("GET", "/v1/state", e.token("u"), "", map[string]string{"Origin": "https://evil.example"}); r.header.Get("Access-Control-Allow-Origin") != "" {
		t.Fatalf("evil origin allowed: %+v", r.header)
	}
}

func TestJSONErrorsForUnknownRoutesAndMethods(t *testing.T) {
	e := setup(t, store.NewMemory())
	tok := e.token("u")
	if r := e.do("POST", "/v1/state", tok, "{}", nil); r.status != 405 || errCode(t, r) != "method_not_allowed" {
		t.Errorf("405: %+v", r)
	}
	if r := e.do("GET", "/v1/builds/1", tok, "", nil); r.status != 404 || errCode(t, r) != "not_found" {
		t.Errorf("404: %+v", r)
	}
	if r := e.do("GET", "/", tok, "", nil); r.status != 404 {
		t.Errorf("root: %+v", r)
	}
}

func TestResponsesAreNotCacheable(t *testing.T) {
	e := setup(t, store.NewMemory())
	for _, r := range []resp{e.do("GET", "/healthz", "", "", nil), e.do("GET", "/v1/state", e.token("u"), "", nil), e.do("GET", "/v1/state", "", "", nil)} {
		if r.header.Get("Cache-Control") != "no-store" || r.header.Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("headers: %+v", r.header)
		}
	}
}

type brokenStore struct{ store.Store }

func (brokenStore) Get(context.Context, string) (store.Doc, error) { panic("secret internals") }

type failingStore struct{ store.Store }

func (failingStore) Get(context.Context, string) (store.Doc, error) {
	return store.Doc{}, io.ErrUnexpectedEOF
}

func TestPanicsAndStoreErrorsAreGeneric(t *testing.T) {
	for name, st := range map[string]store.Store{"panic": brokenStore{store.NewMemory()}, "error": failingStore{store.NewMemory()}} {
		e := setup(t, st)
		r := e.do("GET", "/v1/state", e.token("u"), "", nil)
		if r.status != 500 || errCode(t, r) != "internal" || strings.Contains(r.body, "secret internals") || strings.Contains(r.body, "unexpected EOF") {
			t.Errorf("%s: %+v", name, r)
		}
	}
}

func TestProductsArePublicAndOptional(t *testing.T) {
	cat, _ := catalogue.Load()
	serve := func(body []byte) *httptest.ResponseRecorder {
		s := &Server{Store: store.NewMemory(), Catalogue: cat, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), ProductsJSON: body}
		rec := httptest.NewRecorder()
		s.Handler().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/v1/products", nil))
		return rec
	}
	rec := serve([]byte(`{"products":[]}`))
	if rec.Code != 200 || rec.Body.String() != `{"products":[]}` || rec.Header().Get("Content-Type") != "application/json" {
		t.Fatalf("%d %q", rec.Code, rec.Body.String())
	}
	if rec := serve(nil); rec.Code != 404 {
		t.Fatalf("with no catalogue loaded the route must not exist, got %d", rec.Code)
	}
}

func TestRequestIDIsGeneratedEchoedAndSanitised(t *testing.T) {
	e := setup(t, store.NewMemory())
	generated := e.do("GET", "/healthz", "", "", nil).header.Get("X-Request-Id")
	if !regexp.MustCompile(`^[0-9a-f]{16}$`).MatchString(generated) {
		t.Fatalf("a request without an id gets a generated one, got %q", generated)
	}
	if again := e.do("GET", "/healthz", "", "", nil).header.Get("X-Request-Id"); again == generated {
		t.Fatal("generated ids must differ between requests")
	}
	if r := e.do("GET", "/healthz", "", "", map[string]string{"X-Request-Id": "trace-42.a_b"}); r.header.Get("X-Request-Id") != "trace-42.a_b" {
		t.Fatalf("a well-formed id is kept: %v", r.header)
	}
	for name, hostile := range map[string]string{"space": "a b", "quote": `a"b`, "too long": strings.Repeat("a", 65), "equals": "a=b level=ERROR"} {
		got := e.do("GET", "/healthz", "", "", map[string]string{"X-Request-Id": hostile}).header.Get("X-Request-Id")
		if got == hostile || !regexp.MustCompile(`^[0-9a-f]{16}$`).MatchString(got) {
			t.Errorf("%s: a client-chosen id that could forge log fields must be replaced, got %q", name, got)
		}
	}
	if r := e.do("OPTIONS", "/v1/state", "", "", map[string]string{"Origin": origin, "Access-Control-Request-Method": "GET"}); r.header.Get("X-Request-Id") == "" {
		t.Error("preflight answers carry an id too")
	}
}

func TestEveryLogLineOfARequestCarriesItsID(t *testing.T) {
	e := setup(t, failingStore{store.NewMemory()})
	r := e.do("GET", "/v1/state", e.token("user-x"), "", map[string]string{"X-Request-Id": "req-abc"})
	if r.status != 500 {
		t.Fatalf("%+v", r)
	}
	lines := strings.Split(strings.TrimSpace(e.logs.String()), "\n")
	var failed, request string
	for _, line := range lines {
		if strings.Contains(line, `msg="request failed"`) {
			failed = line
		}
		if strings.Contains(line, "msg=request ") {
			request = line
		}
	}
	for name, line := range map[string]string{"error line": failed, "request line": request} {
		if !strings.Contains(line, "request_id=req-abc") {
			t.Errorf("%s must carry the request id: %q", name, line)
		}
	}
	if !strings.Contains(failed, "user=user-x") || !strings.Contains(failed, "level=ERROR") {
		t.Errorf("the failure line names the user and logs at error level: %q", failed)
	}
	if strings.Contains(request, "user-x") || !strings.Contains(request, "level=WARN") || !strings.Contains(request, "status=500") {
		t.Errorf("the request line has no user id and logs a 500 at warn level: %q", request)
	}
}

func TestReadyzReportsTheStore(t *testing.T) {
	e := setup(t, store.NewMemory())
	if r := e.do("GET", "/readyz", "", "", nil); r.status != 200 || !strings.Contains(r.body, "ready") {
		t.Fatalf("a reachable store is ready: %+v", r)
	}
	if r := e.do("POST", "/readyz", "", "", nil); r.status != 405 {
		t.Fatalf("readyz is GET only: %+v", r)
	}
	down := setup(t, unreachableStore{store.NewMemory()})
	r := down.do("GET", "/readyz", "", "", nil)
	if r.status != 503 || errCode(t, r) != "not_ready" || strings.Contains(r.body, "connection refused") {
		t.Fatalf("an unreachable store is not ready and the cause stays in the log: %+v", r)
	}
	if !strings.Contains(down.logs.String(), "connection refused") {
		t.Fatalf("the cause is logged: %s", down.logs.String())
	}
	if r := down.do("GET", "/healthz", "", "", nil); r.status != 200 {
		t.Fatalf("liveness does not depend on the store: %+v", r)
	}
}

type unreachableStore struct{ store.Store }

func (unreachableStore) Ping(context.Context) error { return errors.New("connection refused") }

func TestPanicHandlingKeepsTheDiagnosticsAndTheResponse(t *testing.T) {
	logs := &bytes.Buffer{}
	s := &Server{Logger: slog.New(slog.NewTextHandler(logs, nil))}
	run := func(h http.HandlerFunc) *httptest.ResponseRecorder {
		rec := httptest.NewRecorder()
		s.requestID(s.logRequests(s.recoverer(h))).ServeHTTP(rec, httptest.NewRequest("GET", "/x", nil))
		return rec
	}

	rec := run(func(http.ResponseWriter, *http.Request) { panic("kaboom 42") })
	if rec.Code != 500 || !strings.Contains(rec.Body.String(), `"internal"`) || strings.Contains(rec.Body.String(), "kaboom") {
		t.Fatalf("the client gets a generic 500: %d %s", rec.Code, rec.Body)
	}
	for _, want := range []string{"kaboom 42", "stack=", "goroutine ", "TestPanicHandlingKeepsTheDiagnosticsAndTheResponse", "status=500", "request_id="} {
		if !strings.Contains(logs.String(), want) {
			t.Errorf("the log must contain %q: %s", want, logs)
		}
	}

	logs.Reset()
	rec = run(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusAccepted)
		_, _ = w.Write([]byte(`{"ok":true}`))
		panic("late")
	})
	if rec.Code != http.StatusAccepted || rec.Body.String() != `{"ok":true}` {
		t.Fatalf("a panic after the response started must not append an error body or change the status: %d %q", rec.Code, rec.Body)
	}
	if !strings.Contains(logs.String(), "late") {
		t.Errorf("the late panic is still logged: %s", logs)
	}

	defer func() {
		if rec := recover(); rec != http.ErrAbortHandler {
			t.Fatalf("http.ErrAbortHandler must reach net/http, got %v", rec)
		}
	}()
	run(func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })
	t.Fatal("ErrAbortHandler was swallowed")
}

func TestStatusWriterLetsResponseControllerReachTheRealWriter(t *testing.T) {
	rec := httptest.NewRecorder()
	if err := http.NewResponseController(&statusWriter{ResponseWriter: rec}).Flush(); err != nil || !rec.Flushed {
		t.Fatalf("flush must reach the underlying writer: %v flushed=%v", err, rec.Flushed)
	}
}

func TestEmailLoginNeedsASecondFactorButGoogleDoesNot(t *testing.T) {
	e := setup(t, store.NewMemory())
	emailOnly := e.tokenWith("u", "aal1", []map[string]any{{"method": "otp"}})
	google := e.tokenWith("g", "aal1", []map[string]any{{"method": "oauth"}})
	verified := e.token("u")

	for _, tt := range []struct{ method, path, body string }{
		{"GET", "/v1/me", ""},
		{"GET", "/v1/state", ""},
		{"PUT", "/v1/state", goodState},
		{"DELETE", "/v1/me", ""},
	} {
		hdr := map[string]string{"If-Match": `"0"`, "Content-Type": "application/json"}
		r := e.do(tt.method, tt.path, emailOnly, tt.body, hdr)
		if r.status != 403 || errCode(t, r) != "mfa_required" || r.header.Get("WWW-Authenticate") != "" {
			t.Errorf("%s %s with an email login and no second factor: %+v", tt.method, tt.path, r)
		}
	}
	if r := e.do("GET", "/v1/state", google, "", nil); r.status != 200 {
		t.Errorf("a Google sign-in needs no second factor: %+v", r)
	}
	if r := e.do("GET", "/v1/state", verified, "", nil); r.status != 200 {
		t.Errorf("an email login with a verified authenticator is accepted: %+v", r)
	}
	if r := e.put(emailOnly, `"0"`, goodState); r.status == 200 {
		t.Fatal("a refused request must not save anything")
	}
	if r := e.do("GET", "/v1/state", verified, "", nil); !strings.Contains(r.body, `"state":null`) {
		t.Fatalf("nothing was saved by the refused write: %+v", r)
	}
}

func TestSecondFactorRefusalIsNotShownToInvalidTokens(t *testing.T) {
	e := setup(t, store.NewMemory())
	for name, tok := range map[string]string{"garbage": "not-a-jwt", "no token": ""} {
		if r := e.do("GET", "/v1/state", tok, "", nil); r.status != 401 || errCode(t, r) != "unauthorized" {
			t.Errorf("%s: %+v", name, r)
		}
	}
}
