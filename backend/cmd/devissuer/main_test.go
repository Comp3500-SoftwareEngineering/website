package main

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func good() map[string]string {
	return map[string]string{
		"DEV_ISSUER_ENABLED": "1", "DEV_ISSUER_URL": "http://devissuer:9999", "DEV_ISSUER_ADDR": "127.0.0.1:0",
		"DEV_ALLOWED_EMAILS": "a@example.com, b@example.com", "ALLOWED_ORIGINS": "http://localhost:4321",
	}
}

func TestParseEmails(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want []string
	}{
		{"empty", "", nil},
		{"one", "a@example.com", []string{"a@example.com"}},
		{"spaces and empty entries are dropped", " a@example.com , ,b@example.com,", []string{"a@example.com", "b@example.com"}},
		{"only commas", ",,,", nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := parseEmails(tt.in); !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("got %q want %q", got, tt.want)
			}
		})
	}
}

func TestRunRefusesToStartWithoutEveryNeededSetting(t *testing.T) {
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	tests := []struct {
		name   string
		change func(map[string]string)
		want   string
	}{
		{"not enabled", func(m map[string]string) { delete(m, "DEV_ISSUER_ENABLED") }, "DEV_ISSUER_ENABLED=1"},
		{"enabled with the wrong value", func(m map[string]string) { m["DEV_ISSUER_ENABLED"] = "true" }, "DEV_ISSUER_ENABLED=1"},
		{"no origins", func(m map[string]string) { delete(m, "ALLOWED_ORIGINS") }, "ALLOWED_ORIGINS"},
		{"wildcard origin", func(m map[string]string) { m["ALLOWED_ORIGINS"] = "*" }, "wildcard"},
		{"no emails", func(m map[string]string) { delete(m, "DEV_ALLOWED_EMAILS") }, "emails"},
		{"no issuer url", func(m map[string]string) { delete(m, "DEV_ISSUER_URL") }, "issuer URL"},
		{"admin not on the allow-list", func(m map[string]string) { m["DEV_ADMIN_EMAILS"] = "c@example.com" }, "allow-list"},
		{"unusable admin", func(m map[string]string) { m["DEV_ADMIN_EMAILS"] = "oops" }, "usable"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := good()
			tt.change(m)
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			err := run(ctx, env(m), quiet, nil)
			var bad configError
			if !errors.As(err, &bad) || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("want a configError mentioning %q, got %v", tt.want, err)
			}
		})
	}
}

func TestRunServesTheIssuerThenStops(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	addr := make(chan string, 1)
	done := make(chan error, 1)
	go func() {
		done <- run(ctx, env(good()), slog.New(slog.NewTextHandler(io.Discard, nil)), func(a string) { addr <- a })
	}()
	base := "http://" + <-addr

	// One connection per request: Shutdown waits for a connection that never sent a request.
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	get := func(res *http.Response, err error) int {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		_, _ = io.Copy(io.Discard, res.Body)
		return res.StatusCode
	}
	if code := get(client.Get(base + "/.well-known/jwks.json")); code != 200 {
		t.Fatalf("the issuer publishes its keys, got %d", code)
	}
	if code := get(client.Post(base+"/dev/login", "application/json", strings.NewReader(`{"email":"a@example.com"}`))); code != 200 {
		t.Fatalf("a listed email gets a token, got %d", code)
	}
	if code := get(client.Post(base+"/dev/login", "application/json", strings.NewReader(`{"email":"stranger@example.com"}`))); code != 403 {
		t.Fatalf("an email that is not listed gets no token, got %d", code)
	}

	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("graceful stop returned %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the issuer did not stop")
	}
}

func TestRunAcceptsAdminsOnTheAllowList(t *testing.T) {
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	m := good()
	m["DEV_ADMIN_EMAILS"] = " a@example.com , b@example.com,"
	done := make(chan error, 1)
	ready := make(chan string, 1)
	go func() { done <- run(ctx, env(m), quiet, func(addr string) { ready <- addr }) }()
	select {
	case <-ready:
	case err := <-done:
		t.Fatalf("admins on the allow-list must start: %v", err)
	case <-time.After(5 * time.Second):
		t.Fatal("did not start")
	}
	cancel()
	<-done
}
