package config

import (
	"reflect"
	"strings"
	"testing"
)

const (
	testIssuer = "https://project.supabase.co/auth/v1"
	testOrigin = "https://store.example.com"
	testMongo  = "mongodb://app:secret@mongo:27017/comp3500?authSource=comp3500"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func valid(over map[string]string) map[string]string {
	m := map[string]string{
		"SUPABASE_ISSUER": testIssuer,
		"ALLOWED_ORIGINS": testOrigin,
	}
	for k, v := range over {
		m[k] = v
	}
	return m
}

func TestDefaultsAndParsing(t *testing.T) {
	c, err := FromEnv(env(valid(map[string]string{
		"SUPABASE_ISSUER": testIssuer + "/",
		"ALLOWED_ORIGINS": "http://localhost:4321, " + testOrigin,
	})))
	if err != nil {
		t.Fatal(err)
	}
	want := Config{
		Addr:           "127.0.0.1:8080",
		Issuer:         testIssuer,
		JWKSURL:        testIssuer + "/.well-known/jwks.json",
		Audience:       "authenticated",
		AllowedOrigins: []string{"http://localhost:4321", testOrigin},
		Store:          "memory",
	}
	if !reflect.DeepEqual(c, want) {
		t.Fatalf("got %+v, want %+v", c, want)
	}
}

func TestOverrides(t *testing.T) {
	c, err := FromEnv(env(map[string]string{
		"API_ADDR":          "0.0.0.0:9000",
		"SUPABASE_ISSUER":   "http://localhost:9999",
		"SUPABASE_JWKS_URL": "http://127.0.0.1:9999/keys",
		"SUPABASE_AUDIENCE": "other",
		"ALLOWED_ORIGINS":   "http://127.0.0.1:4321",
	}))
	if err != nil {
		t.Fatal(err)
	}
	checks := []struct{ name, got, want string }{
		{"address", c.Addr, "0.0.0.0:9000"},
		{"jwks url", c.JWKSURL, "http://127.0.0.1:9999/keys"},
		{"audience", c.Audience, "other"},
	}
	for _, tt := range checks {
		if tt.got != tt.want {
			t.Errorf("%s: got %q, want %q", tt.name, tt.got, tt.want)
		}
	}
}

func TestServiceNameIssuerMayUseHTTP(t *testing.T) {
	local := "http://localhost:4321"
	c, err := FromEnv(env(valid(map[string]string{
		"SUPABASE_ISSUER": "http://devissuer:9999",
		"ALLOWED_ORIGINS": local,
	})))
	if err != nil {
		t.Fatal(err)
	}
	if want := "http://devissuer:9999/.well-known/jwks.json"; c.JWKSURL != want {
		t.Fatalf("jwks url: got %q, want %q", c.JWKSURL, want)
	}

	for _, issuer := range []string{
		"http://example.com",
		"http://a.b",
		"http://10.0.0.5:9999",
		"http://[::2]:9999",
		"http://.:9999",
	} {
		t.Run(issuer, func(t *testing.T) {
			over := map[string]string{"SUPABASE_ISSUER": issuer, "ALLOWED_ORIGINS": local}
			if _, err := FromEnv(env(valid(over))); err == nil {
				t.Fatal("must be rejected")
			}
		})
	}

	t.Run("a plain-http service-name origin", func(t *testing.T) {
		over := map[string]string{"ALLOWED_ORIGINS": "http://devsite"}
		if _, err := FromEnv(env(valid(over))); err == nil {
			t.Fatal("must still be rejected")
		}
	})
}

func TestMongoSettings(t *testing.T) {
	tests := []struct {
		name    string
		over    map[string]string
		wantDB  string
		wantURI string
	}{
		{
			"default database",
			map[string]string{"STORE": "mongo", "MONGO_URI": testMongo},
			"comp3500", testMongo,
		},
		{
			"named database over srv",
			map[string]string{
				"STORE":     "mongo",
				"MONGO_URI": "mongodb+srv://a:b@example.net/x",
				"MONGO_DB":  "shop-1",
			},
			"shop-1", "mongodb+srv://a:b@example.net/x",
		},
		{
			"uri ignored unless the store is mongo",
			map[string]string{"MONGO_URI": "mongodb://x"},
			"", "",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c, err := FromEnv(env(valid(tt.over)))
			if err != nil {
				t.Fatal(err)
			}
			if c.MongoDB != tt.wantDB || c.MongoURI != tt.wantURI {
				t.Fatalf("got db %q uri %q, want db %q uri %q",
					c.MongoDB, c.MongoURI, tt.wantDB, tt.wantURI)
			}
		})
	}
}

func TestRejected(t *testing.T) {
	mongo := func(over map[string]string) map[string]string {
		m := map[string]string{"STORE": "mongo", "MONGO_URI": "mongodb://a:b@db/x"}
		for k, v := range over {
			m[k] = v
		}
		return m
	}
	tests := []struct {
		name string
		over map[string]string
		want string
	}{
		{"no issuer", map[string]string{"SUPABASE_ISSUER": ""}, "SUPABASE_ISSUER is required"},
		{"http issuer", map[string]string{"SUPABASE_ISSUER": "http://project.supabase.co/auth/v1"}, "must use https"},
		{"issuer with query", map[string]string{"SUPABASE_ISSUER": testIssuer + "?x=1"}, "not a valid URL"},
		{"issuer with credentials", map[string]string{"SUPABASE_ISSUER": "https://user:pw@example.com/auth/v1"}, "not a valid URL"},
		{"issuer is not a url", map[string]string{"SUPABASE_ISSUER": "project"}, "not a valid URL"},
		{"http jwks on public host", map[string]string{"SUPABASE_JWKS_URL": "http://project.supabase.co/keys"}, "SUPABASE_JWKS_URL must use https"},
		{"no origins", map[string]string{"ALLOWED_ORIGINS": ""}, "ALLOWED_ORIGINS is required"},
		{"wildcard origin", map[string]string{"ALLOWED_ORIGINS": "*"}, "wildcards"},
		{"wildcard subdomain", map[string]string{"ALLOWED_ORIGINS": "https://*.example.com"}, "wildcards"},
		{"origin with path", map[string]string{"ALLOWED_ORIGINS": testOrigin + "/app"}, "must look like"},
		{"origin trailing slash", map[string]string{"ALLOWED_ORIGINS": testOrigin + "/"}, "must look like"},
		{"origin with credentials", map[string]string{"ALLOWED_ORIGINS": "https://a:b@example.com"}, "must look like"},
		{"http public origin", map[string]string{"ALLOWED_ORIGINS": "http://store.example.com"}, "must use https"},
		{"one bad among good", map[string]string{"ALLOWED_ORIGINS": testOrigin + ",*"}, "wildcards"},
		{"unknown store", map[string]string{"STORE": "redis"}, "STORE must be memory or mongo"},
		{"mongo without uri", map[string]string{"STORE": "mongo"}, "MONGO_URI is required"},
		{"mongo with http uri", map[string]string{"STORE": "mongo", "MONGO_URI": "http://db:27017"}, "MONGO_URI is required"},
		{"mongo bad db name", mongo(map[string]string{"MONGO_DB": "a.b"}), "MONGO_DB must be"},
		{"mongo db name with dollar", mongo(map[string]string{"MONGO_DB": "$x"}), "MONGO_DB must be"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := FromEnv(env(valid(tt.over)))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("want an error mentioning %q, got %v", tt.want, err)
			}
		})
	}
}
