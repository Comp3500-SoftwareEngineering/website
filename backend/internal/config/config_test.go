package config

import (
	"reflect"
	"testing"
)

func env(m map[string]string) func(string) string { return func(k string) string { return m[k] } }

func TestDefaultsAndParsing(t *testing.T) {
	c, err := FromEnv(env(map[string]string{
		"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1/",
		"ALLOWED_ORIGINS": "http://localhost:4321, https://store.4realcomputer.com",
	}))
	if err != nil {
		t.Fatal(err)
	}
	want := Config{
		Addr:           "127.0.0.1:8080",
		Issuer:         "https://project.supabase.co/auth/v1",
		JWKSURL:        "https://project.supabase.co/auth/v1/.well-known/jwks.json",
		Audience:       "authenticated",
		AllowedOrigins: []string{"http://localhost:4321", "https://store.4realcomputer.com"},
		Store:          "memory",
	}
	if !reflect.DeepEqual(c, want) {
		t.Fatalf("got %+v", c)
	}
}

func TestOverrides(t *testing.T) {
	c, err := FromEnv(env(map[string]string{
		"API_ADDR": "0.0.0.0:9000", "SUPABASE_ISSUER": "http://localhost:9999", "SUPABASE_JWKS_URL": "http://127.0.0.1:9999/keys",
		"SUPABASE_AUDIENCE": "other", "ALLOWED_ORIGINS": "http://127.0.0.1:4321",
	}))
	if err != nil || c.Addr != "0.0.0.0:9000" || c.JWKSURL != "http://127.0.0.1:9999/keys" || c.Audience != "other" {
		t.Fatalf("%+v %v", c, err)
	}
}

func TestServiceNameIssuerMayUseHTTP(t *testing.T) {
	c, err := FromEnv(env(map[string]string{"SUPABASE_ISSUER": "http://devissuer:9999", "ALLOWED_ORIGINS": "http://localhost:4321"}))
	if err != nil || c.JWKSURL != "http://devissuer:9999/.well-known/jwks.json" {
		t.Fatalf("%+v %v", c, err)
	}
	for _, issuer := range []string{"http://example.com", "http://a.b", "http://10.0.0.5:9999", "http://[::2]:9999", "http://.:9999"} {
		if _, err := FromEnv(env(map[string]string{"SUPABASE_ISSUER": issuer, "ALLOWED_ORIGINS": "http://localhost:4321"})); err == nil {
			t.Errorf("%s must be rejected", issuer)
		}
	}
	if _, err := FromEnv(env(map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1", "ALLOWED_ORIGINS": "http://devsite"})); err == nil {
		t.Error("a plain-http service-name origin must still be rejected")
	}
}

func TestMongoSettings(t *testing.T) {
	c, err := FromEnv(env(map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1", "ALLOWED_ORIGINS": "https://store.4realcomputer.com", "STORE": "mongo", "MONGO_URI": "mongodb://app:secret@mongo:27017/comp3500?authSource=comp3500"}))
	if err != nil || c.Store != "mongo" || c.MongoDB != "comp3500" || c.MongoURI == "" {
		t.Fatalf("%+v %v", c, err)
	}
	c, err = FromEnv(env(map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1", "ALLOWED_ORIGINS": "https://store.4realcomputer.com", "STORE": "mongo", "MONGO_URI": "mongodb+srv://a:b@cluster.example.net/x", "MONGO_DB": "shop-1"}))
	if err != nil || c.MongoDB != "shop-1" {
		t.Fatalf("%+v %v", c, err)
	}
	if c, _ := FromEnv(env(map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1", "ALLOWED_ORIGINS": "https://store.4realcomputer.com", "MONGO_URI": "mongodb://x"})); c.MongoURI != "" {
		t.Fatal("MONGO_URI must be ignored unless STORE=mongo")
	}
}

func TestRejected(t *testing.T) {
	base := func(over map[string]string) map[string]string {
		m := map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1", "ALLOWED_ORIGINS": "https://store.4realcomputer.com"}
		for k, v := range over {
			m[k] = v
		}
		return m
	}
	cases := map[string]map[string]string{
		"no issuer":                 base(map[string]string{"SUPABASE_ISSUER": ""}),
		"http issuer":               base(map[string]string{"SUPABASE_ISSUER": "http://project.supabase.co/auth/v1"}),
		"issuer with query":         base(map[string]string{"SUPABASE_ISSUER": "https://project.supabase.co/auth/v1?x=1"}),
		"issuer with credentials":   base(map[string]string{"SUPABASE_ISSUER": "https://user:pw@project.supabase.co/auth/v1"}),
		"issuer is not a url":       base(map[string]string{"SUPABASE_ISSUER": "project"}),
		"http jwks on public host":  base(map[string]string{"SUPABASE_JWKS_URL": "http://project.supabase.co/keys"}),
		"no origins":                base(map[string]string{"ALLOWED_ORIGINS": ""}),
		"wildcard origin":           base(map[string]string{"ALLOWED_ORIGINS": "*"}),
		"wildcard subdomain":        base(map[string]string{"ALLOWED_ORIGINS": "https://*.example.com"}),
		"origin with path":          base(map[string]string{"ALLOWED_ORIGINS": "https://store.4realcomputer.com/app"}),
		"origin trailing slash":     base(map[string]string{"ALLOWED_ORIGINS": "https://store.4realcomputer.com/"}),
		"origin with credentials":   base(map[string]string{"ALLOWED_ORIGINS": "https://a:b@store.4realcomputer.com"}),
		"http public origin":        base(map[string]string{"ALLOWED_ORIGINS": "http://store.4realcomputer.com"}),
		"one bad among good":        base(map[string]string{"ALLOWED_ORIGINS": "https://store.4realcomputer.com,*"}),
		"unknown store":             base(map[string]string{"STORE": "redis"}),
		"mongo without uri":         base(map[string]string{"STORE": "mongo"}),
		"mongo with http uri":       base(map[string]string{"STORE": "mongo", "MONGO_URI": "http://db:27017"}),
		"mongo bad db name":         base(map[string]string{"STORE": "mongo", "MONGO_URI": "mongodb://a:b@db/x", "MONGO_DB": "a.b"}),
		"mongo db name with dollar": base(map[string]string{"STORE": "mongo", "MONGO_URI": "mongodb://a:b@db/x", "MONGO_DB": "$x"}),
	}
	for name, m := range cases {
		if _, err := FromEnv(env(m)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}
