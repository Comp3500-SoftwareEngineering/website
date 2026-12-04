package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

var (
	ErrInvalidToken = errors.New("auth: invalid token")
	ErrMFARequired  = errors.New("auth: two-factor authentication required")
)

const (
	maxTokenLength = 8 << 10
	leeway         = 30 * time.Second
)

type Config struct {
	Issuer   string
	Audience string
}

type Claims struct {
	Sub        string
	Admin      bool
	OrderAdmin bool
	Staff      bool
}

// authMethods reads the amr claim, which Supabase sends as a list of {method, timestamp} objects
// and which RFC 8176 allows as a list of plain strings.
type authMethods []string

func (m *authMethods) UnmarshalJSON(data []byte) error {
	var entries []json.RawMessage
	if err := json.Unmarshal(data, &entries); err != nil {
		return err
	}
	for _, raw := range entries {
		var name string
		if err := json.Unmarshal(raw, &name); err != nil {
			var entry struct {
				Method string `json:"method"`
			}
			if err := json.Unmarshal(raw, &entry); err != nil {
				return err
			}
			name = entry.Method
		}
		*m = append(*m, name)
	}
	return nil
}

type Verifier struct {
	keys   jwt.Keyfunc
	parser *jwt.Parser
}

type tokenClaims struct {
	jwt.RegisteredClaims
	Role        string          `json:"role"`
	IsAnonymous bool            `json:"is_anonymous"`
	AAL         string          `json:"aal"`
	AMR         authMethods     `json:"amr"`
	AppMetadata json.RawMessage `json:"app_metadata"`
}

func isAdmin(c tokenClaims) bool {
	return (c.AAL == "aal2" || c.AAL == "aal3") && hasAdminRole(c)
}

func hasAdminRole(c tokenClaims) bool {
	var meta map[string]json.RawMessage
	if json.Unmarshal(c.AppMetadata, &meta) != nil {
		return false
	}
	var role string
	return json.Unmarshal(meta["role"], &role) == nil && role == "admin"
}

func isStaff(c tokenClaims) bool {
	var meta map[string]json.RawMessage
	if json.Unmarshal(c.AppMetadata, &meta) != nil {
		return false
	}
	var role string
	return json.Unmarshal(meta["role"], &role) == nil && (role == "staff" || role == "admin")
}

func secondFactorSatisfied(aal string, methods authMethods) bool {
	if aal == "aal2" || aal == "aal3" {
		return true
	}
	if len(methods) == 0 {
		return false
	}
	for _, method := range methods {
		if method != "oauth" {
			return false
		}
	}
	return true
}

func New(cfg Config, keys jwt.Keyfunc) (*Verifier, error) {
	if cfg.Issuer == "" || cfg.Audience == "" {
		return nil, errors.New("auth: issuer and audience are required")
	}
	if keys == nil {
		return nil, errors.New("auth: keyfunc is required")
	}
	return &Verifier{
		keys: requireKid(keys),
		parser: jwt.NewParser(
			jwt.WithValidMethods([]string{"ES256", "RS256"}),
			jwt.WithIssuer(cfg.Issuer),
			jwt.WithAudience(cfg.Audience),
			jwt.WithExpirationRequired(),
			jwt.WithLeeway(leeway),
		),
	}, nil
}

func NewJWKS(ctx context.Context, cfg Config, jwksURL string) (*Verifier, error) {
	k, err := keyfunc.NewDefaultCtx(ctx, []string{jwksURL})
	if err != nil {
		return nil, fmt.Errorf("auth: jwks: %w", err)
	}
	return New(cfg, k.Keyfunc)
}

func (v *Verifier) Verify(token string) (Claims, error) {
	if token == "" || len(token) > maxTokenLength {
		return Claims{}, fmt.Errorf("%w: bad length", ErrInvalidToken)
	}
	var c tokenClaims
	if _, err := v.parser.ParseWithClaims(token, &c, v.keys); err != nil {
		return Claims{}, fmt.Errorf("%w: %w", ErrInvalidToken, err)
	}
	switch {
	case c.Subject == "":
		return Claims{}, fmt.Errorf("%w: no subject", ErrInvalidToken)
	case c.Role != "authenticated":
		return Claims{}, fmt.Errorf("%w: role %q", ErrInvalidToken, c.Role)
	case c.IsAnonymous:
		return Claims{}, fmt.Errorf("%w: anonymous user", ErrInvalidToken)
	case !secondFactorSatisfied(c.AAL, c.AMR):
		return Claims{}, ErrMFARequired
	}
	return Claims{Sub: c.Subject, Admin: isAdmin(c), OrderAdmin: hasAdminRole(c), Staff: isStaff(c)}, nil
}

func requireKid(next jwt.Keyfunc) jwt.Keyfunc {
	return func(t *jwt.Token) (any, error) {
		if kid, _ := t.Header["kid"].(string); kid == "" {
			return nil, errors.New("missing kid")
		}
		return next(t)
	}
}
