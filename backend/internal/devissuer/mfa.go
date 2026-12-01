package devissuer

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	totpStep   = 30 * time.Second
	totpDigits = 6
	secretSize = 20
	issuerName = "Comp3500"
)

func hotp(secret []byte, counter uint64, digits int) string {
	mac := hmac.New(sha1.New, secret)
	var message [8]byte
	binary.BigEndian.PutUint64(message[:], counter)
	mac.Write(message[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	value := binary.BigEndian.Uint32(sum[offset:offset+4]) & 0x7fffffff
	modulus := uint32(1)
	for range digits {
		modulus *= 10
	}
	return fmt.Sprintf("%0*d", digits, value%modulus)
}

func totpCounter(t time.Time) uint64 { return uint64(t.Unix() / int64(totpStep.Seconds())) }

type factor struct {
	secret   []byte
	verified bool
	lastUsed uint64
}

type factors struct {
	mu      sync.Mutex
	byEmail map[string]*factor
}

func (f *factors) enrolled(email string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	existing := f.byEmail[email]
	return existing != nil && existing.verified
}

func (i *Issuer) tokenEmail(r *http.Request) (string, bool) {
	scheme, raw, found := strings.Cut(r.Header.Get("Authorization"), " ")
	if !found || !strings.EqualFold(scheme, "Bearer") || raw == "" {
		return "", false
	}
	claims := jwt.MapClaims{}
	_, err := jwt.NewParser(
		jwt.WithValidMethods([]string{"ES256"}),
		jwt.WithIssuer(i.cfg.IssuerURL),
		jwt.WithAudience(i.cfg.Audience),
		jwt.WithExpirationRequired(),
		jwt.WithTimeFunc(i.now),
	).ParseWithClaims(raw, claims, func(*jwt.Token) (any, error) { return &i.key.PublicKey, nil })
	if err != nil {
		return "", false
	}
	email, _ := claims["email"].(string)
	return email, email != ""
}

func (i *Issuer) enroll(w http.ResponseWriter, r *http.Request) {
	email, ok := i.tokenEmail(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Sign in first")
		return
	}
	i.factors.mu.Lock()
	defer i.factors.mu.Unlock()
	if existing := i.factors.byEmail[email]; existing != nil && existing.verified {
		writeError(w, http.StatusConflict, "already_enrolled", "This email already has an authenticator")
		return
	}
	secret := make([]byte, secretSize)
	if _, err := rand.Read(secret); err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "Internal error")
		return
	}
	i.factors.byEmail[email] = &factor{secret: secret}
	text := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(secret)
	label := url.QueryEscape(issuerName) + ":" + url.QueryEscape(email)
	query := url.Values{"secret": {text}, "issuer": {issuerName}, "algorithm": {"SHA1"}, "digits": {"6"}, "period": {"30"}}
	writeJSON(w, http.StatusOK, map[string]string{
		"secret":      text,
		"otpauth_uri": "otpauth://totp/" + label + "?" + query.Encode(),
	})
}

func (i *Issuer) reset(w http.ResponseWriter, r *http.Request) {
	email, ok := i.tokenEmail(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Sign in first")
		return
	}
	i.factors.mu.Lock()
	delete(i.factors.byEmail, email)
	i.factors.mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

func (i *Issuer) verify(w http.ResponseWriter, r *http.Request) {
	email, ok := i.tokenEmail(r)
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized", "Sign in first")
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}
	var body struct {
		Code string `json:"code"`
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil || dec.More() || !sixDigits(body.Code) {
		writeError(w, http.StatusBadRequest, "invalid_request", `Body must be {"code": "123456"}`)
		return
	}

	i.factors.mu.Lock()
	defer i.factors.mu.Unlock()
	f := i.factors.byEmail[email]
	if f == nil {
		writeError(w, http.StatusConflict, "not_enrolled", "Set up an authenticator first")
		return
	}
	now := totpCounter(i.now())
	matched := uint64(0)
	for counter := now - 1; counter <= now+1; counter++ {
		if counter > f.lastUsed && subtle.ConstantTimeCompare([]byte(hotp(f.secret, counter, totpDigits)), []byte(body.Code)) == 1 {
			matched = counter
		}
	}
	if matched == 0 {
		writeError(w, http.StatusUnauthorized, "invalid_code", "That code is not valid")
		return
	}
	f.verified, f.lastUsed = true, matched
	i.writeToken(w, email, true, "aal2", "totp", "otp")
}

func sixDigits(s string) bool {
	if len(s) != totpDigits {
		return false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}
