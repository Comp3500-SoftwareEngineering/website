package devissuer

import (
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
	"strings"
	"testing"
	"time"

	"github.com/MicahParks/keyfunc/v3"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/httpapi"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

const origin = "http://localhost:4321"

func start(t *testing.T, emails ...string) (*Issuer, *httptest.Server) {
	t.Helper()
	var h http.Handler
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { h.ServeHTTP(w, r) }))
	t.Cleanup(srv.Close)
	i, err := New(Config{IssuerURL: srv.URL, Emails: emails, AllowedOrigins: []string{origin}})
	if err != nil {
		t.Fatal(err)
	}
	h = i.Handler()
	return i, srv
}

func post(t *testing.T, url, ct, body string) (int, string) {
	t.Helper()
	req, _ := http.NewRequest("POST", url+"/dev/login", strings.NewReader(body))
	if ct != "" {
		req.Header.Set("Content-Type", ct)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, string(b)
}

func login(t *testing.T, url, email string) string {
	t.Helper()
	status, body := post(t, url, "application/json", `{"email":"`+email+`"}`)
	if status != 200 {
		t.Fatalf("login %s: %d %s", email, status, body)
	}
	var out struct {
		AccessToken string `json:"access_token"`
		TokenType   string `json:"token_type"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.Unmarshal([]byte(body), &out); err != nil || out.TokenType != "bearer" || out.ExpiresIn != 3600 {
		t.Fatalf("response: %s", body)
	}
	return out.AccessToken
}

func verifier(t *testing.T, issuerURL, jwksURL string) *auth.Verifier {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	v, err := auth.NewJWKS(ctx, auth.Config{Issuer: issuerURL, Audience: "authenticated"}, jwksURL)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func signIn(t *testing.T, url, email string) string {
	t.Helper()
	token := login(t, url, email)
	secret, r := enroll(t, url, token)
	if r.status != 200 {
		t.Fatalf("enroll %s: %+v", email, r)
	}
	r = call(t, url, "/dev/mfa/verify", token, `{"code":"`+hotp(secret, totpCounter(time.Now()), totpDigits)+`"}`)
	if r.status != 200 {
		t.Fatalf("verify %s: %+v", email, r)
	}
	return r.json["access_token"].(string)
}

func TestListedEmailGetsATokenTheAPIAcceptsOnlyAfterTheSecondFactor(t *testing.T) {
	_, srv := start(t, "me@example.com")
	v := verifier(t, srv.URL, srv.URL+"/.well-known/jwks.json")
	if _, err := v.Verify(login(t, srv.URL, "me@example.com")); !errors.Is(err, auth.ErrMFARequired) {
		t.Fatalf("a first-factor token is not enough: %v", err)
	}
	claims, err := v.Verify(signIn(t, srv.URL, "me@example.com"))
	if err != nil || !strings.HasPrefix(claims.Sub, "dev-") {
		t.Fatalf("%+v %v", claims, err)
	}
	first := claimsOf(t, login(t, srv.URL, "me@example.com"))["sub"]
	normalised := claimsOf(t, login(t, srv.URL, "  "+strings.ToUpper("me@example.com")+" "))["sub"]
	if first != normalised || first != claims.Sub {
		t.Fatalf("the same person must get the same subject: %v %v %v", first, normalised, claims.Sub)
	}
}

func TestSubjectsDifferPerEmail(t *testing.T) {
	_, srv := start(t, "a@example.com", "b@example.com")
	v := verifier(t, srv.URL, srv.URL+"/.well-known/jwks.json")
	a, errA := v.Verify(signIn(t, srv.URL, "a@example.com"))
	b, errB := v.Verify(signIn(t, srv.URL, "b@example.com"))
	if errA != nil || errB != nil || a.Sub == "" || a.Sub == b.Sub {
		t.Fatalf("%q %q", a.Sub, b.Sub)
	}
}

func TestOnlyListedEmailsGetATokenOrEnumerationHints(t *testing.T) {
	_, srv := start(t, "me@example.com")
	for name, email := range map[string]string{
		"other person":      "you@example.com",
		"suffix lookalike":  "me@example.com" + ".evil.example",
		"prefix lookalike":  "xme@example.com",
		"plus addressing":   "me+1@example.com",
		"other domain":      "me@example.org",
		"empty":             "",
		"two addresses":     "me@example.com,you@example.com",
		"two ats":           "me@example.com@evil.example",
		"wildcard":          "*@example.com",
		"newline injection": "me@example.com\\nbcc: x@y.z",
		"unicode lookalike": "me@exаmple.com",
		"trailing dot":      "me@example.com.",
		"null byte":         "me@example.com\\u0000",
	} {
		status, body := post(t, srv.URL, "application/json", `{"email":"`+email+`"}`)
		if status != 403 || strings.Contains(body, "access_token") || strings.Contains(body, "eyJ") {
			t.Errorf("%s: %d %s", name, status, body)
		}
	}
}

func TestRequestShape(t *testing.T) {
	_, srv := start(t, "me@example.com")
	for name, c := range map[string]struct {
		ct, body string
		status   int
	}{
		"wrong content type": {"text/plain", `{"email":"me@example.com"}`, 415},
		"no content type":    {"", `{"email":"me@example.com"}`, 415},
		"malformed":          {"application/json", `{"email":`, 400},
		"unknown field":      {"application/json", `{"email":"me@example.com","admin":true}`, 400},
		"email not a string": {"application/json", `{"email":{"$ne":""}}`, 400},
		"oversize":           {"application/json", `{"email":"` + strings.Repeat("a", maxBodyBytes) + `"}`, 400},
	} {
		if status, body := post(t, srv.URL, c.ct, c.body); status != c.status || strings.Contains(body, "access_token") {
			t.Errorf("%s: %d %s", name, status, body)
		}
	}
	for _, m := range []string{"GET", "PUT", "DELETE"} {
		req, _ := http.NewRequest(m, srv.URL+"/dev/login", nil)
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 405 {
			t.Errorf("%s /dev/login: %d", m, res.StatusCode)
		}
	}
}

func TestTokenExpiryFollowsTTL(t *testing.T) {
	i, srv := start(t, "me@example.com")
	i.now = func() time.Time { return time.Now().Add(-2 * time.Hour) }
	v := verifier(t, srv.URL, srv.URL+"/.well-known/jwks.json")
	if _, err := v.Verify(login(t, srv.URL, "me@example.com")); err == nil {
		t.Fatal("a token issued two hours ago with a one-hour TTL must be expired")
	}
}

func TestTokensAreWorthlessToAnyOtherIssuer(t *testing.T) {
	_, dev := start(t, "me@example.com")
	token := login(t, dev.URL, "me@example.com")

	other, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	b64 := base64.RawURLEncoding.EncodeToString
	pad := func(n *big.Int) []byte { return n.FillBytes(make([]byte, 32)) }
	set, _ := json.Marshal(map[string]any{"keys": []map[string]string{{"kty": "EC", "crv": "P-256", "kid": "k1", "alg": "ES256", "use": "sig", "x": b64(pad(other.X)), "y": b64(pad(other.Y))}}})
	kf, err := keyfunc.NewJWKSetJSON(set)
	if err != nil {
		t.Fatal(err)
	}
	supabaseLike, _ := auth.New(auth.Config{Issuer: "https://project.supabase.co/auth/v1", Audience: "authenticated"}, kf.Keyfunc)
	if _, err := supabaseLike.Verify(token); err == nil {
		t.Fatal("a dev token must not verify against another issuer and key set")
	}
	sameKeysWrongIssuer := verifier(t, "https://project.supabase.co/auth/v1", dev.URL+"/.well-known/jwks.json")
	if _, err := sameKeysWrongIssuer.Verify(token); err == nil {
		t.Fatal("the issuer claim must match the configured issuer")
	}
}

func TestEachStartHasItsOwnKey(t *testing.T) {
	_, a := start(t, "me@example.com")
	_, b := start(t, "me@example.com")
	fetch := func(url string) string {
		res, err := http.Get(url + "/.well-known/jwks.json")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		out, _ := io.ReadAll(res.Body)
		return string(out)
	}
	if fetch(a.URL) == fetch(b.URL) {
		t.Fatal("two issuers must not share a signing key")
	}
	v := verifier(t, a.URL, b.URL+"/.well-known/jwks.json")
	if _, err := v.Verify(login(t, a.URL, "me@example.com")); err == nil {
		t.Fatal("a token must not verify against another instance's keys")
	}
}

func TestCORS(t *testing.T) {
	_, srv := start(t, "me@example.com")
	pre := func(o string) http.Header {
		req, _ := http.NewRequest("OPTIONS", srv.URL+"/dev/login", nil)
		req.Header.Set("Origin", o)
		req.Header.Set("Access-Control-Request-Method", "POST")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.Header
	}
	if h := pre(origin); h.Get("Access-Control-Allow-Origin") != origin || h.Get("Access-Control-Allow-Methods") == "" {
		t.Fatalf("allowed origin: %+v", h)
	}
	for _, o := range []string{"https://evil.example", "http://localhost:4322", "null"} {
		if h := pre(o); h.Get("Access-Control-Allow-Origin") != "" {
			t.Errorf("%s: %+v", o, h)
		}
	}
}

func TestNewRejectsBadConfig(t *testing.T) {
	many := make([]string, maxEmails+1)
	for i := range many {
		many[i] = "a" + strings.Repeat("b", i) + "@example.com"
	}
	for name, c := range map[string]Config{
		"no issuer url":    {Emails: []string{"me@example.com"}},
		"no emails":        {IssuerURL: "http://x"},
		"too many emails":  {IssuerURL: "http://x", Emails: many},
		"wildcard email":   {IssuerURL: "http://x", Emails: []string{"*@example.com"}},
		"no domain":        {IssuerURL: "http://x", Emails: []string{"me@"}},
		"no local part":    {IssuerURL: "http://x", Emails: []string{"@example.com"}},
		"no dot in domain": {IssuerURL: "http://x", Emails: []string{"me@localhost"}},
		"two ats":          {IssuerURL: "http://x", Emails: []string{"a@b@example.com"}},
		"space":            {IssuerURL: "http://x", Emails: []string{"me @example.com"}},
		"one bad of many":  {IssuerURL: "http://x", Emails: []string{"me@example.com", "oops"}},
	} {
		if _, err := New(c); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestEndToEndWithTheRealAPI(t *testing.T) {
	_, dev := start(t, "me@example.com")
	cat, _ := catalogue.Load()
	api := httptest.NewServer((&httpapi.Server{
		Store: store.NewMemory(), Verifier: verifier(t, dev.URL, dev.URL+"/.well-known/jwks.json"), Catalogue: cat,
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), AllowedOrigins: []string{origin},
	}).Handler())
	defer api.Close()

	put := func(token string) int {
		req, _ := http.NewRequest("PUT", api.URL+"/v1/state", strings.NewReader(`{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{}}]}}`))
		req.Header.Set("Authorization", "Bearer "+token)
		req.Header.Set("If-Match", `"0"`)
		req.Header.Set("Content-Type", "application/json")
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if got := put(login(t, dev.URL, "me@example.com")); got != 403 {
		t.Fatalf("a first-factor token must be refused with 403, got %d", got)
	}
	token := signIn(t, dev.URL, "me@example.com")
	req, _ := http.NewRequest("PUT", api.URL+"/v1/state", strings.NewReader(`{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{}}]}}`))
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("If-Match", `"0"`)
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 200 {
		t.Fatalf("put with a dev token: %d", res.StatusCode)
	}
	req, _ = http.NewRequest("GET", api.URL+"/v1/state", nil)
	res, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != 401 {
		t.Fatalf("no token: %d", res.StatusCode)
	}
}

func startWithAdmins(t *testing.T, emails, admins []string) (*Issuer, *httptest.Server) {
	t.Helper()
	var h http.Handler
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { h.ServeHTTP(w, r) }))
	t.Cleanup(srv.Close)
	i, err := New(Config{IssuerURL: srv.URL, Emails: emails, AdminEmails: admins, AllowedOrigins: []string{origin}})
	if err != nil {
		t.Fatal(err)
	}
	h = i.Handler()
	return i, srv
}

func appMetadata(t *testing.T, token string) map[string]any {
	t.Helper()
	m, _ := claimsOf(t, token)["app_metadata"].(map[string]any)
	if m == nil {
		t.Fatal("every token carries app_metadata")
	}
	return m
}

func aal2Token(t *testing.T, i *Issuer, srv, loginEmail string) string {
	t.Helper()
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	token, _ := firstFactor(t, srv, loginEmail)
	secret, _ := enroll(t, srv, token)
	r := call(t, srv, "/dev/mfa/verify", token, `{"code":"`+hotp(secret, totpCounter(now), 6)+`"}`)
	if r.status != 200 {
		t.Fatalf("verify: %+v", r)
	}
	return r.json["access_token"].(string)
}

func TestOrdinaryEmailHasNoRole(t *testing.T) {
	i, srv := startWithAdmins(t, []string{"me@example.com", "boss@example.com"}, []string{"boss@example.com"})
	first, _ := firstFactor(t, srv.URL, "me@example.com")
	second := aal2Token(t, i, srv.URL, "me@example.com")
	for _, tok := range []string{first, second} {
		m := appMetadata(t, tok)
		if _, has := m["role"]; has || m["provider"] != "email" {
			t.Fatalf("ordinary app_metadata: %v", m)
		}
	}
}

func TestAdminEmailHasTheRoleOnBothTokens(t *testing.T) {
	i, srv := startWithAdmins(t, []string{"me@example.com", "boss@example.com"}, []string{"boss@example.com"})
	first, _ := firstFactor(t, srv.URL, "boss@example.com")
	second := aal2Token(t, i, srv.URL, "boss@example.com")
	for _, tok := range []string{first, second} {
		m := appMetadata(t, tok)
		if m["role"] != "admin" || m["provider"] != "email" {
			t.Fatalf("admin app_metadata: %v", m)
		}
	}
	if claimsOf(t, first)["aal"] != "aal1" || claimsOf(t, second)["aal"] != "aal2" {
		t.Fatal("the issuer does not skip the second factor for admins")
	}
}

func TestAdminMatchUsesTheNormalizedEmail(t *testing.T) {
	i, srv := startWithAdmins(t, []string{"boss@example.com", "bos@example.com"}, []string{"  " + strings.ToUpper("boss@example.com") + " "})
	first, _ := firstFactor(t, srv.URL, "  "+strings.ToUpper("boss@example.com")+" ")
	if appMetadata(t, first)["role"] != "admin" {
		t.Fatal("a differently written admin email still gets the role")
	}
	if appMetadata(t, aal2Token(t, i, srv.URL, " "+strings.ToUpper("boss@example.com")))["role"] != "admin" {
		t.Fatal("the aal2 token too")
	}
	lookalike, _ := firstFactor(t, srv.URL, "bos@example.com")
	if _, has := appMetadata(t, lookalike)["role"]; has {
		t.Fatal("a lookalike is not an admin")
	}
}

func TestRoleIsNeverInUserMetadata(t *testing.T) {
	i, srv := startWithAdmins(t, []string{"boss@example.com"}, []string{"boss@example.com"})
	first, _ := firstFactor(t, srv.URL, "boss@example.com")
	for _, tok := range []string{first, aal2Token(t, i, srv.URL, "boss@example.com")} {
		if _, has := claimsOf(t, tok)["user_metadata"]; has {
			t.Fatal("user_metadata must not be set")
		}
	}
}

func TestNewChecksAdminEmails(t *testing.T) {
	base := Config{IssuerURL: "http://x", Emails: []string{"me@example.com"}}
	for name, admins := range map[string][]string{
		"not allowed":    {"other@example.com"},
		"one of two bad": {"me@example.com", "other@example.com"},
		"unusable":       {"oops"},
	} {
		c := base
		c.AdminEmails = admins
		_, err := New(c)
		if err == nil {
			t.Errorf("%s: expected an error", name)
		} else if strings.Contains(err.Error(), "other@example.com") {
			t.Errorf("%s: the error echoes the email: %v", name, err)
		}
	}
	for name, admins := range map[string][]string{
		"empty": nil, "duplicates": {"me@example.com", " ME@example.com"},
	} {
		c := base
		c.AdminEmails = admins
		if _, err := New(c); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
