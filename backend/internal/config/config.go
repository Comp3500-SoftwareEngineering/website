package config

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"regexp"
	"strings"
)

var dbNamePattern = regexp.MustCompile(`^[A-Za-z0-9_-]{1,38}$`)

type Config struct {
	Addr           string
	Issuer         string
	JWKSURL        string
	Audience       string
	AllowedOrigins []string
	Store          string
	MongoURI       string
	MongoDB        string
}

func FromEnv(get func(string) string) (Config, error) {
	c := Config{
		Addr:     orDefault(get("API_ADDR"), "127.0.0.1:8080"),
		Issuer:   strings.TrimRight(get("SUPABASE_ISSUER"), "/"),
		Audience: orDefault(get("SUPABASE_AUDIENCE"), "authenticated"),
		Store:    orDefault(get("STORE"), "memory"),
	}
	if c.Issuer == "" {
		return Config{}, errors.New("SUPABASE_ISSUER is required")
	}
	if err := checkURL("SUPABASE_ISSUER", c.Issuer); err != nil {
		return Config{}, err
	}
	c.JWKSURL = orDefault(get("SUPABASE_JWKS_URL"), c.Issuer+"/.well-known/jwks.json")
	if err := checkURL("SUPABASE_JWKS_URL", c.JWKSURL); err != nil {
		return Config{}, err
	}
	switch c.Store {
	case "memory":
	case "mongo":
		c.MongoURI = strings.TrimSpace(get("MONGO_URI"))
		if !strings.HasPrefix(c.MongoURI, "mongodb://") && !strings.HasPrefix(c.MongoURI, "mongodb+srv://") {
			return Config{}, errors.New("MONGO_URI is required with STORE=mongo and must start with mongodb:// or mongodb+srv://")
		}
		c.MongoDB = orDefault(get("MONGO_DB"), "comp3500")
		if !dbNamePattern.MatchString(c.MongoDB) {
			return Config{}, errors.New("MONGO_DB must be 1 to 38 characters of A-Z a-z 0-9 _ -")
		}
	default:
		return Config{}, fmt.Errorf("STORE must be memory or mongo, got %q", c.Store)
	}
	origins, err := ParseOrigins(get("ALLOWED_ORIGINS"))
	if err != nil {
		return Config{}, err
	}
	c.AllowedOrigins = origins
	return c, nil
}

func ParseOrigins(list string) ([]string, error) {
	if strings.TrimSpace(list) == "" {
		return nil, errors.New("ALLOWED_ORIGINS is required (comma-separated exact origins)")
	}
	var origins []string
	for _, o := range strings.Split(list, ",") {
		o = strings.TrimSpace(o)
		if err := checkOrigin(o); err != nil {
			return nil, err
		}
		origins = append(origins, o)
	}
	return origins, nil
}

func orDefault(v, d string) string {
	if strings.TrimSpace(v) == "" {
		return d
	}
	return strings.TrimSpace(v)
}

func checkURL(name, raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("%s is not a valid URL", name)
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && (isLoopback(u.Hostname()) || isInternalName(u.Hostname()))) {
		return fmt.Errorf("%s must use https (http is allowed only for localhost or a single-label service name)", name)
	}
	return nil
}

func checkOrigin(o string) error {
	if o == "*" || strings.Contains(o, "*") {
		return errors.New("ALLOWED_ORIGINS must not contain wildcards")
	}
	u, err := url.Parse(o)
	if err != nil || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || strings.HasSuffix(o, "/") {
		return fmt.Errorf("ALLOWED_ORIGINS entry %q must look like https://host[:port]", o)
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && isLoopback(u.Hostname())) {
		return fmt.Errorf("ALLOWED_ORIGINS entry %q must use https (http is allowed only for localhost)", o)
	}
	return nil
}

func isLoopback(host string) bool {
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

func isInternalName(host string) bool {
	return host != "" && !strings.Contains(host, ".") && net.ParseIP(host) == nil
}
