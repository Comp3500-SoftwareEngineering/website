package auth

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/MicahParks/keyfunc/v3"
	"github.com/golang-jwt/jwt/v5"
)

var ErrInvalidToken = errors.New("auth: invalid token")

const (
	maxTokenLength = 8 << 10
	leeway         = 30 * time.Second
)

type Config struct {
	Issuer   string
	Audience string
}

type Claims struct {
	Sub string
}

type Verifier struct {
	cfg    Config
	keys   jwt.Keyfunc
	parser *jwt.Parser
}

type tokenClaims struct {
	jwt.RegisteredClaims
	Role        string `json:"role"`
	IsAnonymous bool   `json:"is_anonymous"`
}

func New(cfg Config, keys jwt.Keyfunc) (*Verifier, error) {
	if cfg.Issuer == "" || cfg.Audience == "" {
		return nil, errors.New("auth: issuer and audience are required")
	}
	if keys == nil {
		return nil, errors.New("auth: keyfunc is required")
	}
	return &Verifier{
		cfg:  cfg,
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
		return Claims{}, fmt.Errorf("%w: %v", ErrInvalidToken, err)
	}
	switch {
	case c.Subject == "":
		return Claims{}, fmt.Errorf("%w: no subject", ErrInvalidToken)
	case c.Role != "authenticated":
		return Claims{}, fmt.Errorf("%w: role %q", ErrInvalidToken, c.Role)
	case c.IsAnonymous:
		return Claims{}, fmt.Errorf("%w: anonymous user", ErrInvalidToken)
	}
	return Claims{Sub: c.Subject}, nil
}

func requireKid(next jwt.Keyfunc) jwt.Keyfunc {
	return func(t *jwt.Token) (any, error) {
		if kid, _ := t.Header["kid"].(string); kid == "" {
			return nil, errors.New("missing kid")
		}
		return next(t)
	}
}
