package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/config"
)

func TestRunEndToEnd(t *testing.T) {
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	b64 := base64.RawURLEncoding.EncodeToString
	pad := func(n *big.Int) []byte { return n.FillBytes(make([]byte, 32)) }
	jwks, _ := json.Marshal(map[string]any{"keys": []map[string]string{{"kty": "EC", "crv": "P-256", "kid": "k1", "alg": "ES256", "use": "sig", "x": b64(pad(key.X)), "y": b64(pad(key.Y))}}})
	issuerSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.Write(jwks) }))
	defer issuerSrv.Close()

	cfg, err := config.FromEnv(func(k string) string {
		return map[string]string{
			"API_ADDR": "127.0.0.1:0", "SUPABASE_ISSUER": issuerSrv.URL, "SUPABASE_JWKS_URL": issuerSrv.URL + "/keys",
			"ALLOWED_ORIGINS": "http://localhost:4321",
		}[k]
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	addr := make(chan string, 1)
	done := make(chan error, 1)
	go func() {
		done <- run(ctx, cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), func(a string) { addr <- a })
	}()
	base := "http://" + <-addr

	tok := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{"iss": issuerSrv.URL, "aud": "authenticated", "sub": "u1", "role": "authenticated", "exp": time.Now().Add(time.Hour).Unix(), "aal": "aal2", "amr": []map[string]string{{"method": "totp"}}})
	tok.Header["kid"] = "k1"
	signed, _ := tok.SignedString(key)

	call := func(method, path, body string, h map[string]string) (int, string) {
		req, _ := http.NewRequest(method, base+path, strings.NewReader(body))
		for k, v := range h {
			req.Header.Set(k, v)
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		return res.StatusCode, string(b)
	}
	auth := map[string]string{"Authorization": "Bearer " + signed}
	if s, _ := call("GET", "/healthz", "", nil); s != 200 {
		t.Fatalf("healthz %d", s)
	}
	if s, _ := call("GET", "/v1/state", "", nil); s != 401 {
		t.Fatalf("no token: %d", s)
	}
	put := map[string]string{"Authorization": "Bearer " + signed, "If-Match": `"0"`, "Content-Type": "application/json"}
	if s, b := call("PUT", "/v1/state", `{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{"memory":{"slug":"flare-x5-32-gb","quantity":2}}}]}}`, put); s != 200 {
		t.Fatalf("put %d %s", s, b)
	}
	if s, b := call("GET", "/v1/state", "", auth); s != 200 || !strings.Contains(b, "flare-x5-32-gb") {
		t.Fatalf("get %d %s", s, b)
	}

	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("graceful shutdown returned %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("server did not stop")
	}
}

func TestHealthcheck(t *testing.T) {
	status := http.StatusOK
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/readyz" {
			t.Errorf("the container check asks /readyz, got %s", r.URL.Path)
		}
		w.WriteHeader(status)
	}))
	defer srv.Close()
	port := srv.URL[strings.LastIndex(srv.URL, ":")+1:]
	client := &http.Client{Timeout: time.Second}
	getenv := func(addr string) func(string) string {
		return func(k string) string {
			if k == "API_ADDR" {
				return addr
			}
			return ""
		}
	}

	tests := []struct {
		name    string
		addr    string
		status  int
		wantErr string
	}{
		{"ready, bound to every interface", "0.0.0.0:" + port, 200, ""},
		{"ready, bound to loopback", "127.0.0.1:" + port, 200, ""},
		{"storage down", "0.0.0.0:" + port, 503, "answered 503"},
		{"nothing listening", "0.0.0.0:1", 200, "healthcheck:"},
		{"malformed address", "not-an-address", 200, "API_ADDR"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			status = tt.status
			err := healthcheck(getenv(tt.addr), client)
			switch {
			case tt.wantErr == "" && err != nil:
				t.Fatalf("want healthy, got %v", err)
			case tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)):
				t.Fatalf("want an error mentioning %q, got %v", tt.wantErr, err)
			}
		})
	}
	status = 200
	if err := healthcheck(func(string) string { return "" }, &http.Client{Timeout: 200 * time.Millisecond}); err == nil {
		t.Log("the default address 127.0.0.1:8080 answered, which is fine on a machine that runs the API")
	}
}
