package auth

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

const (
	issuer   = "https://project.supabase.co/auth/v1"
	audience = "authenticated"
)

type fixture struct {
	ec    *ecdsa.PrivateKey
	rsa   *rsa.PrivateKey
	other *ecdsa.PrivateKey
	v     *Verifier
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

func jwks(t *testing.T, ec *ecdsa.PublicKey, rk *rsa.PublicKey) []byte {
	t.Helper()
	pad := func(n *big.Int) []byte { return n.FillBytes(make([]byte, 32)) }
	set := map[string]any{"keys": []map[string]string{
		{"kty": "EC", "crv": "P-256", "kid": "ec1", "alg": "ES256", "use": "sig", "x": b64(pad(ec.X)), "y": b64(pad(ec.Y))},
		{"kty": "RSA", "kid": "rsa1", "alg": "RS256", "use": "sig", "n": b64(rk.N.Bytes()), "e": b64(big.NewInt(int64(rk.E)).Bytes())},
	}}
	out, err := json.Marshal(set)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	other, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	rk, _ := rsa.GenerateKey(rand.Reader, 2048)
	kf, err := keyfunc.NewJWKSetJSON(jwks(t, &ec.PublicKey, &rk.PublicKey))
	if err != nil {
		t.Fatal(err)
	}
	v, err := New(Config{Issuer: issuer, Audience: audience}, kf.Keyfunc)
	if err != nil {
		t.Fatal(err)
	}
	return &fixture{ec: ec, rsa: rk, other: other, v: v}
}

func claims(mut func(jwt.MapClaims)) jwt.MapClaims {
	c := jwt.MapClaims{"iss": issuer, "aud": audience, "sub": "user-1", "role": "authenticated",
		"exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix(),
		"aal": "aal2", "amr": []map[string]any{{"method": "otp"}, {"method": "totp"}}}
	if mut != nil {
		mut(c)
	}
	return c
}

func sign(t *testing.T, method jwt.SigningMethod, key any, kid string, c jwt.MapClaims) string {
	t.Helper()
	tok := jwt.NewWithClaims(method, c)
	if kid != "" {
		tok.Header["kid"] = kid
	}
	s, err := tok.SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestValidTokens(t *testing.T) {
	f := newFixture(t)
	for name, tok := range map[string]string{
		"ES256":                sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(nil)),
		"RS256":                sign(t, jwt.SigningMethodRS256, f.rsa, "rsa1", claims(nil)),
		"aud as array":         sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["aud"] = []string{audience} })),
		"just expired in skew": sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-10 * time.Second).Unix() })),
	} {
		got, err := f.v.Verify(tok)
		if err != nil || got.Sub != "user-1" {
			t.Errorf("%s: %+v %v", name, got, err)
		}
	}
}

func TestRejectedTokens(t *testing.T) {
	f := newFixture(t)
	good := sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(nil))
	parts := strings.Split(good, ".")
	forgedPayload, _ := json.Marshal(claims(func(c jwt.MapClaims) { c["sub"] = "someone-else" }))

	pubDER := append(f.ec.X.Bytes(), f.ec.Y.Bytes()...)
	hs := sign(t, jwt.SigningMethodHS256, pubDER, "ec1", claims(nil))
	none := sign(t, jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, "ec1", claims(nil))

	cases := map[string]string{
		"empty":               "",
		"garbage":             "not-a-jwt",
		"too long":            strings.Repeat("a", maxTokenLength+1),
		"alg none":            none,
		"HS256 key confusion": hs,
		"tampered payload":    parts[0] + "." + b64(forgedPayload) + "." + parts[2],
		"unknown kid":         sign(t, jwt.SigningMethodES256, f.ec, "missing", claims(nil)),
		"no kid":              sign(t, jwt.SigningMethodES256, f.ec, "", claims(nil)),
		"wrong key same kid":  sign(t, jwt.SigningMethodES256, f.other, "ec1", claims(nil)),
		"wrong issuer":        sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["iss"] = "https://evil.example/auth/v1" })),
		"missing issuer":      sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { delete(c, "iss") })),
		"wrong audience":      sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["aud"] = "other" })),
		"missing audience":    sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { delete(c, "aud") })),
		"expired":             sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-time.Hour).Unix() })),
		"no expiry":           sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { delete(c, "exp") })),
		"not yet valid":       sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["nbf"] = time.Now().Add(time.Hour).Unix() })),
		"anon role":           sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["role"] = "anon" })),
		"service_role":        sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["role"] = "service_role" })),
		"missing role":        sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { delete(c, "role") })),
		"empty subject":       sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["sub"] = "" })),
		"missing subject":     sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { delete(c, "sub") })),
		"anonymous user":      sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["is_anonymous"] = true })),
		"role only in user_md": sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) {
			delete(c, "role")
			c["user_metadata"] = map[string]string{"role": "authenticated"}
		})),
	}
	for name, tok := range cases {
		got, err := f.v.Verify(tok)
		if err == nil {
			t.Errorf("%s: token was accepted as %+v", name, got)
			continue
		}
		if !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: want ErrInvalidToken, got %v", name, err)
		}
	}
}

func TestRejectionKeepsTheReasonInTheErrorChain(t *testing.T) {
	f := newFixture(t)
	expired := sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-time.Hour).Unix() }))
	_, err := f.v.Verify(expired)
	if !errors.Is(err, ErrInvalidToken) || !errors.Is(err, jwt.ErrTokenExpired) {
		t.Fatalf("callers can tell an expired token from other failures: %v", err)
	}
	if strings.Contains(err.Error(), expired) {
		t.Fatal("the error must not echo the token")
	}
}

func methods(names ...string) []map[string]any {
	out := make([]map[string]any, len(names))
	for i, name := range names {
		out[i] = map[string]any{"method": name, "timestamp": time.Now().Unix()}
	}
	return out
}

func TestSecondFactorPolicy(t *testing.T) {
	f := newFixture(t)
	tests := []struct {
		name string
		aal  any
		amr  any
		want error
	}{
		{"email link and a verified authenticator", "aal2", methods("totp", "otp"), nil},
		{"aal3 is at least as strong", "aal3", methods("totp"), nil},
		{"google sign-in alone", "aal1", methods("oauth"), nil},
		{"google sign-in with the methods as plain strings", "aal1", []string{"oauth"}, nil},
		{"email link with no second factor", "aal1", methods("otp"), ErrMFARequired},
		{"password with no second factor", "aal1", methods("password"), ErrMFARequired},
		{"google mixed with an email link counts as an email login", "aal1", methods("oauth", "otp"), ErrMFARequired},
		{"an unknown method is not trusted", "aal1", methods("something-new"), ErrMFARequired},
		{"no amr claim", "aal1", nil, ErrMFARequired},
		{"an empty amr list", "aal1", []string{}, ErrMFARequired},
		{"no aal claim and no amr claim", nil, nil, ErrMFARequired},
		{"an entry without a method", "aal1", []map[string]any{{"timestamp": 1}}, ErrMFARequired},
		{"amr is not a list", "aal1", "oauth", ErrInvalidToken},
		{"an amr entry that is a number", "aal1", []any{7}, ErrInvalidToken},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tok := sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) {
				delete(c, "aal")
				delete(c, "amr")
				if tt.aal != nil {
					c["aal"] = tt.aal
				}
				if tt.amr != nil {
					c["amr"] = tt.amr
				}
			}))
			got, err := f.v.Verify(tok)
			if tt.want == nil {
				if err != nil || got.Sub != "user-1" {
					t.Fatalf("want an accepted token, got %+v %v", got, err)
				}
				return
			}
			if !errors.Is(err, tt.want) {
				t.Fatalf("want %v, got %v", tt.want, err)
			}
			if tt.want == ErrMFARequired && errors.Is(err, ErrInvalidToken) {
				t.Fatal("a missing second factor is not an invalid token")
			}
		})
	}
}

func TestSecondFactorIsOnlyReportedForOtherwiseValidTokens(t *testing.T) {
	f := newFixture(t)
	aal1 := func(c jwt.MapClaims) { c["aal"] = "aal1"; c["amr"] = methods("otp") }
	good := sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(aal1))
	parts := strings.Split(good, ".")
	for name, tok := range map[string]string{
		"wrong key":      sign(t, jwt.SigningMethodES256, f.other, "ec1", claims(aal1)),
		"tampered":       parts[0] + "." + parts[1] + "." + b64([]byte("not the signature")),
		"expired":        sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { aal1(c); c["exp"] = time.Now().Add(-time.Hour).Unix() })),
		"anonymous user": sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { aal1(c); c["is_anonymous"] = true })),
		"wrong role":     sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) { aal1(c); c["role"] = "anon" })),
	} {
		t.Run(name, func(t *testing.T) {
			_, err := f.v.Verify(tok)
			if !errors.Is(err, ErrInvalidToken) || errors.Is(err, ErrMFARequired) {
				t.Fatalf("a token that is not valid must not reveal whether it also lacks a second factor: %v", err)
			}
		})
	}
}

func TestAdminComesOnlyFromAppMetadataAndNeedsASecondFactor(t *testing.T) {
	f := newFixture(t)
	admin := map[string]any{"role": "admin"}
	tests := []struct {
		name  string
		aal   string
		amr   any
		extra map[string]any
		want  bool
	}{
		{"app_metadata admin with a second factor", "aal2", methods("totp", "otp"), map[string]any{"app_metadata": admin}, true},
		{"aal3 counts too", "aal3", methods("totp"), map[string]any{"app_metadata": admin}, true},
		{"app_metadata admin signed in with Google only", "aal1", methods("oauth"), map[string]any{"app_metadata": admin}, false},
		{"user_metadata cannot make an admin", "aal2", methods("totp"), map[string]any{"user_metadata": admin}, false},
		{"both metadata objects, only user_metadata says admin", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"role": "user"}, "user_metadata": admin}, false},
		{"a top-level app_role claim is ignored", "aal2", methods("totp"), map[string]any{"app_role": "admin"}, false},
		{"role must match exactly", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"role": "Admin"}}, false},
		{"a list of roles is not the role", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"role": []string{"admin"}}}, false},
		{"a roles list is not the role", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"roles": []string{"admin"}}}, false},
		{"no metadata at all", "aal2", methods("totp"), nil, false},
		{"app_metadata of the wrong shape", "aal2", methods("totp"), map[string]any{"app_metadata": "admin"}, false},
		{"an empty role", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"role": ""}}, false},
		{"the role key in capitals", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"ROLE": "admin"}}, false},
		{"the role key capitalised", "aal2", methods("totp"), map[string]any{"app_metadata": map[string]any{"Role": "admin"}}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tok := sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) {
				c["aal"], c["amr"] = tt.aal, tt.amr
				for k, v := range tt.extra {
					c[k] = v
				}
			}))
			got, err := f.v.Verify(tok)
			if err != nil {
				t.Fatalf("an ordinary sign-in must still be accepted whatever its metadata looks like: %v", err)
			}
			if got.Admin != tt.want {
				t.Fatalf("Admin = %v, want %v", got.Admin, tt.want)
			}
		})
	}
}

func TestOrderAdminIsTheAdminRoleOnAnyAcceptedSignIn(t *testing.T) {
	f := newFixture(t)
	admin := map[string]any{"role": "admin"}
	for _, tt := range []struct {
		name, aal, method, key string
		meta                   map[string]any
		want                   bool
	}{
		{"Google only", "aal1", "oauth", "app_metadata", admin, true},
		{"with a second factor", "aal2", "totp", "app_metadata", admin, true},
		{"staff is not an administrator", "aal2", "totp", "app_metadata", map[string]any{"role": "staff"}, false},
		{"user_metadata is ignored", "aal1", "oauth", "user_metadata", admin, false},
		{"role must match exactly", "aal1", "oauth", "app_metadata", map[string]any{"role": "Admin"}, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			got, err := f.v.Verify(sign(t, jwt.SigningMethodES256, f.ec, "ec1", claims(func(c jwt.MapClaims) {
				c["aal"], c["amr"], c[tt.key] = tt.aal, methods(tt.method), tt.meta
			})))
			if err != nil || got.OrderAdmin != tt.want {
				t.Fatalf("OrderAdmin = %v, want %v (%v)", got.OrderAdmin, tt.want, err)
			}
		})
	}
}

func TestNewRequiresSettings(t *testing.T) {
	kf := func(*jwt.Token) (any, error) { return nil, nil }
	for name, c := range map[string]Config{"no issuer": {Audience: audience}, "no audience": {Issuer: issuer}} {
		if _, err := New(c, kf); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if _, err := New(Config{Issuer: issuer, Audience: audience}, nil); err == nil {
		t.Error("nil keyfunc must be rejected")
	}
}

func TestJWKSOverHTTP(t *testing.T) {
	ec, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	rk, _ := rsa.GenerateKey(rand.Reader, 2048)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write(jwks(t, &ec.PublicKey, &rk.PublicKey))
	}))
	defer srv.Close()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	v, err := NewJWKS(ctx, Config{Issuer: issuer, Audience: audience}, srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := v.Verify(sign(t, jwt.SigningMethodES256, ec, "ec1", claims(nil))); err != nil || got.Sub != "user-1" {
		t.Fatalf("valid token over JWKS: %+v %v", got, err)
	}
	other, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if _, err := v.Verify(sign(t, jwt.SigningMethodES256, other, "ec1", claims(nil))); err == nil {
		t.Fatal("a token signed by an unknown key must be rejected")
	}
}

func TestAlgorithmAllowListIsIndependentOfKeyType(t *testing.T) {
	secret := []byte("shared-secret-for-hs256")
	v, err := New(Config{Issuer: issuer, Audience: audience}, func(*jwt.Token) (any, error) { return secret, nil })
	if err != nil {
		t.Fatal(err)
	}
	for _, m := range []jwt.SigningMethod{jwt.SigningMethodHS256, jwt.SigningMethodHS384, jwt.SigningMethodHS512} {
		tok := sign(t, m, secret, "k1", claims(nil))
		if got, err := v.Verify(tok); err == nil {
			t.Errorf("%s accepted as %+v", m.Alg(), got)
		}
	}
}

func TestStaffIsStaffOrAdminFromAppMetadataOnly(t *testing.T) {
	cases := []struct {
		name  string
		extra jwt.MapClaims
		want  bool
	}{
		{"staff", jwt.MapClaims{"app_metadata": map[string]any{"role": "staff"}}, true},
		{"admin", jwt.MapClaims{"app_metadata": map[string]any{"role": "admin"}}, true},
		{"customer", jwt.MapClaims{"app_metadata": map[string]any{"role": "customer"}}, false},
		{"capital", jwt.MapClaims{"app_metadata": map[string]any{"role": "Staff"}}, false},
		{"self-set", jwt.MapClaims{"user_metadata": map[string]any{"role": "staff"}}, false},
		{"none", jwt.MapClaims{}, false},
	}
	for _, tc := range cases {
		if got := isStaff(tokenClaims{AppMetadata: marshalled(t, tc.extra["app_metadata"])}); got != tc.want {
			t.Errorf("%s: %v", tc.name, got)
		}
	}
}

func marshalled(t *testing.T, v any) []byte {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}
