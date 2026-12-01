package state

import (
	"errors"
	"fmt"
	"regexp"
	"unicode"
	"unicode/utf8"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

const (
	MaxBuilds        = 20
	MaxNameRunes     = 24
	MaxIDLength      = 32
	MinQuantity      = 1
	MaxQuantity      = 9
	MaxDocumentBytes = 64 << 10
)

var idPattern = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

type Part struct {
	Slug     string `json:"slug" bson:"slug"`
	Quantity int    `json:"quantity" bson:"quantity"`
}

type Build struct {
	ID    string          `json:"id" bson:"id"`
	Name  string          `json:"name" bson:"name"`
	Parts map[string]Part `json:"parts" bson:"parts"`
}

type State struct {
	ActiveID string  `json:"activeId" bson:"activeId"`
	Builds   []Build `json:"builds" bson:"builds"`
}

type ValidationError struct {
	Field   string
	Message string
}

func (e *ValidationError) Error() string { return e.Field + ": " + e.Message }

func invalid(field, format string, args ...any) error {
	return &ValidationError{Field: field, Message: fmt.Sprintf(format, args...)}
}

func Validate(s State, c *catalogue.Catalogue) error {
	if len(s.Builds) < 1 || len(s.Builds) > MaxBuilds {
		return invalid("builds", "must hold 1 to %d builds, got %d", MaxBuilds, len(s.Builds))
	}
	seen := make(map[string]struct{}, len(s.Builds))
	for i, b := range s.Builds {
		path := fmt.Sprintf("builds[%d]", i)
		if len(b.ID) < 1 || len(b.ID) > MaxIDLength || !idPattern.MatchString(b.ID) {
			return invalid(path+".id", "must be 1 to %d characters of A-Z a-z 0-9 _ -", MaxIDLength)
		}
		if _, dup := seen[b.ID]; dup {
			return invalid(path+".id", "duplicate id %q", b.ID)
		}
		seen[b.ID] = struct{}{}
		if err := validName(b.Name); err != nil {
			return invalid(path+".name", "%v", err)
		}
		if b.Parts == nil {
			return invalid(path+".parts", "is required (use {} for an empty build)")
		}
		for slot, part := range b.Parts {
			ppath := path + ".parts." + printable(slot)
			if !c.HasSlot(slot) {
				return invalid(ppath, "unknown slot")
			}
			if !c.Has(slot, part.Slug) {
				return invalid(ppath+".slug", "unknown part for this slot")
			}
			if part.Quantity < MinQuantity || part.Quantity > MaxQuantity {
				return invalid(ppath+".quantity", "must be %d to %d", MinQuantity, MaxQuantity)
			}
		}
	}
	if _, ok := seen[s.ActiveID]; !ok {
		return invalid("activeId", "must match a build id")
	}
	return nil
}

func validName(name string) error {
	if !utf8.ValidString(name) {
		return errors.New("must be valid UTF-8")
	}
	if utf8.RuneCountInString(name) > MaxNameRunes {
		return fmt.Errorf("must be at most %d characters", MaxNameRunes)
	}
	visible := false
	for _, r := range name {
		if unicode.IsControl(r) || isBidiOrLineBreak(r) {
			return errors.New("must not contain control or direction-changing characters")
		}
		if !unicode.IsSpace(r) && !unicode.Is(unicode.Cf, r) {
			visible = true
		}
	}
	if !visible {
		return errors.New("must not be blank")
	}
	return nil
}

// isBidiOrLineBreak reports characters that can make a name display as something else (right-to-left override, isolates, marks) or break a line.
// Zero-width joiners and variation selectors stay allowed because emoji sequences need them.
func isBidiOrLineBreak(r rune) bool {
	switch {
	case r == 0x061c, r == 0x200e, r == 0x200f, r == 0x2028, r == 0x2029:
		return true
	case r >= 0x202a && r <= 0x202e, r >= 0x2066 && r <= 0x2069:
		return true
	}
	return false
}

func printable(s string) string {
	if len(s) > MaxIDLength || !idPattern.MatchString(s) {
		return "?"
	}
	return s
}
