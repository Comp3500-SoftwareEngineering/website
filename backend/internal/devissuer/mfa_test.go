package devissuer

import (
	"encoding/base32"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestHOTPMatchesRFC4226(t *testing.T) {
	secret := []byte("12345678901234567890")
	want := []string{"755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"}
	for counter, code := range want {
		if got := hotp(secret, uint64(counter), 6); got != code {
			t.Errorf("counter %d: got %s, want %s", counter, got, code)
		}
	}
}

func TestTOTPMatchesRFC6238(t *testing.T) {
	secret := []byte("12345678901234567890")
	for unix, code := range map[int64]string{
		59:          "94287082",
		1111111109:  "07081804",
		1111111111:  "14050471",
		1234567890:  "89005924",
		2000000000:  "69279037",
		20000000000: "65353130",
	} {
		if got := hotp(secret, totpCounter(time.Unix(unix, 0)), 8); got != code {
			t.Errorf("time %d: got %s, want %s", unix, got, code)
		}
	}
}

type reply struct {
	status int
	body   string
	json   map[string]any
}

func call(t *testing.T, srv, path, token, body string) reply {
	t.Helper()
	req, _ := http.NewRequest("POST", srv+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	out := reply{status: res.StatusCode, body: string(b)}
	_ = json.Unmarshal(b, &out.json)
	return out
}

func firstFactor(t *testing.T, srv, email string) (string, reply) {
	t.Helper()
	r := call(t, srv, "/dev/login", "", `{"email":"`+email+`"}`)
	if r.status != 200 {
		t.Fatalf("login: %+v", r)
	}
	token, _ := r.json["access_token"].(string)
	return token, r
}

func enroll(t *testing.T, srv, token string) (secret []byte, r reply) {
	t.Helper()
	r = call(t, srv, "/dev/mfa/enroll", token, "")
	if text, ok := r.json["secret"].(string); ok {
		var err error
		if secret, err = base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(text); err != nil {
			t.Fatalf("the secret must be base32: %v", err)
		}
	}
	return secret, r
}

func claimsOf(t *testing.T, token string) jwt.MapClaims {
	t.Helper()
	c := jwt.MapClaims{}
	if _, _, err := jwt.NewParser().ParseUnverified(token, c); err != nil {
		t.Fatal(err)
	}
	return c
}

func methodsOf(c jwt.MapClaims) []string {
	var out []string
	list, _ := c["amr"].([]any)
	for _, entry := range list {
		m, _ := entry.(map[string]any)
		name, _ := m["method"].(string)
		out = append(out, name)
	}
	return out
}

func TestFirstFactorTokenIsAal1WithAnEmailLinkMethod(t *testing.T) {
	_, srv := start(t, "me@example.com")
	token, r := firstFactor(t, srv.URL, "me@example.com")
	c := claimsOf(t, token)
	if c["aal"] != "aal1" || strings.Join(methodsOf(c), ",") != "otp" {
		t.Fatalf("a first-factor token says so: aal=%v amr=%v", c["aal"], methodsOf(c))
	}
	if mfa, _ := r.json["mfa"].(map[string]any); mfa["enrolled"] != false {
		t.Fatalf("a new email has no authenticator yet: %s", r.body)
	}
}

func TestEnrollGivesASecretAndAnAuthenticatorLink(t *testing.T) {
	_, srv := start(t, "me@example.com")
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	secret, r := enroll(t, srv.URL, token)
	if r.status != 200 || len(secret) != 20 {
		t.Fatalf("enroll: %+v", r)
	}
	uri, _ := r.json["otpauth_uri"].(string)
	for _, want := range []string{"otpauth://totp/", "secret=" + r.json["secret"].(string), "issuer=Comp3500", "digits=6", "period=30", "me%40example.com"} {
		if !strings.Contains(uri, want) {
			t.Errorf("the authenticator link must contain %q: %s", want, uri)
		}
	}
	if !regexp.MustCompile(`^[A-Z2-7]{32}$`).MatchString(r.json["secret"].(string)) {
		t.Errorf("the secret must be 32 base32 characters: %v", r.json["secret"])
	}
	again, _ := enroll(t, srv.URL, token)
	if string(again) == string(secret) {
		t.Error("enrolling again before confirming starts over with a new secret")
	}
}

func TestVerifyTurnsAFirstFactorTokenIntoAal2(t *testing.T) {
	i, srv := start(t, "me@example.com")
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	secret, _ := enroll(t, srv.URL, token)

	if r := call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"000000"}`); r.status != 401 || r.json["error"] != "invalid_code" || strings.Contains(r.body, "access_token") {
		t.Fatalf("a wrong code: %+v", r)
	}
	code := hotp(secret, totpCounter(now), 6)
	r := call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"`+code+`"}`)
	if r.status != 200 {
		t.Fatalf("the right code: %+v", r)
	}
	c := claimsOf(t, r.json["access_token"].(string))
	if c["aal"] != "aal2" || strings.Join(methodsOf(c), ",") != "totp,otp" || c["email"] != "me@example.com" {
		t.Fatalf("a verified token: aal=%v amr=%v", c["aal"], methodsOf(c))
	}
	if claimsOf(t, token)["aal"] != "aal1" {
		t.Fatal("the first-factor token stays aal1")
	}
}

func TestVerifyAcceptsOneStepOfClockDriftNotTwoAndNoReplay(t *testing.T) {
	i, srv := start(t, "me@example.com")
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	secret, _ := enroll(t, srv.URL, token)
	at := func(steps int) string { return hotp(secret, uint64(int64(totpCounter(now))+int64(steps)), 6) }
	try := func(code string) int {
		return call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"`+code+`"}`).status
	}

	if got := try(at(-2)); got != 401 {
		t.Errorf("a code two steps old: %d", got)
	}
	if got := try(at(2)); got != 401 {
		t.Errorf("a code two steps ahead: %d", got)
	}
	if got := try(at(-1)); got != 200 {
		t.Errorf("a code one step old is allowed for clock drift: %d", got)
	}
	if got := try(at(-1)); got != 401 {
		t.Errorf("the same code must not work twice: %d", got)
	}
	if got := try(at(0)); got != 200 {
		t.Errorf("a newer code works: %d", got)
	}
	if got := try(at(-1)); got != 401 {
		t.Errorf("an older code than the last one used is refused: %d", got)
	}
}

func TestReturningUserVerifiesWithoutEnrollingAgain(t *testing.T) {
	i, srv := start(t, "me@example.com")
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	secret, _ := enroll(t, srv.URL, token)
	call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"`+hotp(secret, totpCounter(now), 6)+`"}`)

	now = now.Add(5 * time.Minute)
	again, r := firstFactor(t, srv.URL, "me@example.com")
	if mfa, _ := r.json["mfa"].(map[string]any); mfa["enrolled"] != true {
		t.Fatalf("a second sign-in knows the authenticator exists: %s", r.body)
	}
	if _, r := enroll(t, srv.URL, again); r.status != 409 || r.json["error"] != "already_enrolled" {
		t.Fatalf("an enrolled user cannot replace the authenticator by signing in: %+v", r)
	}
	r = call(t, srv.URL, "/dev/mfa/verify", again, `{"code":"`+hotp(secret, totpCounter(now), 6)+`"}`)
	if r.status != 200 || claimsOf(t, r.json["access_token"].(string))["aal"] != "aal2" {
		t.Fatalf("verify as a returning user: %+v", r)
	}
}

func TestVerifyBeforeEnrollingIsRefused(t *testing.T) {
	_, srv := start(t, "me@example.com")
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	if r := call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"123456"}`); r.status != 409 || r.json["error"] != "not_enrolled" {
		t.Fatalf("%+v", r)
	}
}

func TestEachEmailHasItsOwnAuthenticator(t *testing.T) {
	i, srv := start(t, "a@example.com", "b@example.com")
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	a, _ := firstFactor(t, srv.URL, "a@example.com")
	b, _ := firstFactor(t, srv.URL, "b@example.com")
	secretA, _ := enroll(t, srv.URL, a)
	secretB, _ := enroll(t, srv.URL, b)
	if string(secretA) == string(secretB) {
		t.Fatal("two people must not share a secret")
	}
	if r := call(t, srv.URL, "/dev/mfa/verify", b, `{"code":"`+hotp(secretA, totpCounter(now), 6)+`"}`); r.status != 401 {
		t.Fatalf("a's code must not verify b: %+v", r)
	}
}

func TestMFAEndpointsNeedATokenFromThisIssuer(t *testing.T) {
	i, srv := start(t, "me@example.com")
	_, other := start(t, "me@example.com")
	foreign, _ := firstFactor(t, other.URL, "me@example.com")
	good, _ := firstFactor(t, srv.URL, "me@example.com")

	expiredIssuer, expiredSrv := start(t, "me@example.com")
	expiredIssuer.now = func() time.Time { return time.Now().Add(-2 * time.Hour) }
	expired, _ := firstFactor(t, expiredSrv.URL, "me@example.com")
	_ = i

	for name, token := range map[string]string{
		"no token":         "",
		"garbage":          "not-a-jwt",
		"another issuer":   foreign,
		"an expired token": expired,
		"alg none":         good[:strings.LastIndex(good, ".")+1],
	} {
		for _, path := range []string{"/dev/mfa/enroll", "/dev/mfa/verify"} {
			if r := call(t, srv.URL, path, token, `{"code":"123456"}`); r.status != 401 {
				t.Errorf("%s %s: %+v", name, path, r)
			}
		}
	}
}

func TestVerifyBodyIsStrict(t *testing.T) {
	_, srv := start(t, "me@example.com")
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	enroll(t, srv.URL, token)
	for name, body := range map[string]string{
		"empty":            ``,
		"not json":         `code=123456`,
		"no code":          `{}`,
		"too short":        `{"code":"12345"}`,
		"too long":         `{"code":"1234567"}`,
		"letters":          `{"code":"12345a"}`,
		"a number":         `{"code":123456}`,
		"unknown field":    `{"code":"123456","extra":1}`,
		"spaces":           `{"code":"123 456"}`,
		"oversized":        `{"code":"` + strings.Repeat("1", 5000) + `"}`,
		"trailing garbage": `{"code":"123456"} x`,
	} {
		if r := call(t, srv.URL, "/dev/mfa/verify", token, body); r.status != 400 || r.json["error"] != "invalid_request" {
			t.Errorf("%s: %+v", name, r)
		}
	}
}

func TestPreflightForMFAAllowsTheAuthorizationHeader(t *testing.T) {
	_, srv := start(t, "me@example.com")
	req, _ := http.NewRequest("OPTIONS", srv.URL+"/dev/mfa/verify", nil)
	req.Header.Set("Origin", origin)
	req.Header.Set("Access-Control-Request-Method", "POST")
	req.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	allow := strings.ToLower(res.Header.Get("Access-Control-Allow-Headers"))
	if !strings.Contains(allow, "authorization") || !strings.Contains(allow, "content-type") {
		t.Fatalf("the browser could not send the first-factor token: %q", allow)
	}
}

func TestResetLetsALocalDeveloperStartOverWithoutRestarting(t *testing.T) {
	i, srv := start(t, "me@example.com")
	now := time.Unix(1_700_000_000, 0)
	i.now = func() time.Time { return now }
	token, _ := firstFactor(t, srv.URL, "me@example.com")
	secret, _ := enroll(t, srv.URL, token)
	call(t, srv.URL, "/dev/mfa/verify", token, `{"code":"`+hotp(secret, totpCounter(now), 6)+`"}`)
	if _, r := firstFactor(t, srv.URL, "me@example.com"); r.json["mfa"].(map[string]any)["enrolled"] != true {
		t.Fatal("setup: the authenticator should be enrolled")
	}

	del := func(token string) int {
		req, _ := http.NewRequest("DELETE", srv.URL+"/dev/mfa", nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if got := del(""); got != 401 {
		t.Fatalf("no token: %d", got)
	}
	if got := del(token); got != 204 {
		t.Fatalf("reset: %d", got)
	}
	if got := del(token); got != 204 {
		t.Fatalf("resetting nothing is not an error: %d", got)
	}
	again, r := firstFactor(t, srv.URL, "me@example.com")
	if r.json["mfa"].(map[string]any)["enrolled"] != false {
		t.Fatalf("after a reset the email has no authenticator: %s", r.body)
	}
	if newSecret, r := enroll(t, srv.URL, again); r.status != 200 || string(newSecret) == string(secret) {
		t.Fatalf("enrolling after a reset gives a new secret: %+v", r)
	}
}
