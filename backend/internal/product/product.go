package product

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

const (
	MaxBodyBytes = 64 << 10

	maxName        = 80
	maxCode        = 40
	maxSpec        = 200
	maxRows        = 30
	maxCell        = 100
	maxImage       = 120
	maxImageAlt    = 120
	maxBrands      = 10
	maxBrand       = 40
	maxMatchText   = 20
	maxFormFactors = 6
	maxWattage     = 5000
	maxM2Slots     = 10
)

var (
	pricePattern = regexp.MustCompile(`^HK\$ [1-9][0-9]{0,2}(,[0-9]{3})?$`)
	imagePattern = regexp.MustCompile(`^/images/products/[a-z0-9]+([._-][a-z0-9]+)*\.(webp|png|jpg|jpeg)$`)
	factPattern  = regexp.MustCompile(`^[A-Za-z0-9]+([ ./+-][A-Za-z0-9]+)*$`)
	nonSlug      = regexp.MustCompile(`[^a-z0-9]+`)
	kinds        = map[string]string{
		"processors": "cpu", "graphics": "gpu", "motherboards": "board", "memory": "ram",
		"storage": "storage", "power": "psu", "cases": "case", "cooling": "cooler",
	}
	requiredFacts = map[string][]string{
		"cpu": {"socket", "wattage"}, "gpu": {"wattage"}, "board": {"socket", "memoryGeneration", "formFactor", "m2Slots"},
		"ram": {"memoryGeneration"}, "storage": {"storageInterface"}, "psu": {"wattage"}, "case": {"supportedFormFactors"},
	}
)

type Match struct {
	Socket               string   `json:"socket,omitempty" bson:"socket,omitempty"`
	Wattage              int      `json:"wattage,omitempty" bson:"wattage,omitempty"`
	MemoryGeneration     string   `json:"memoryGeneration,omitempty" bson:"memoryGeneration,omitempty"`
	FormFactor           string   `json:"formFactor,omitempty" bson:"formFactor,omitempty"`
	SupportedFormFactors []string `json:"supportedFormFactors,omitempty" bson:"supportedFormFactors,omitempty"`
	M2Slots              int      `json:"m2Slots,omitempty" bson:"m2Slots,omitempty"`
	StorageInterface     string   `json:"storageInterface,omitempty" bson:"storageInterface,omitempty"`
}

type Product struct {
	Slug           string     `json:"slug,omitempty" bson:"-"`
	Category       string     `json:"category" bson:"category"`
	Code           string     `json:"code" bson:"code"`
	Kind           string     `json:"kind" bson:"kind"`
	Image          string     `json:"image,omitempty" bson:"image,omitempty"`
	ImageAlt       string     `json:"imageAlt,omitempty" bson:"imageAlt,omitempty"`
	SearchBrands   []string   `json:"searchBrands,omitempty" bson:"searchBrands,omitempty"`
	Latest         bool       `json:"latest,omitempty" bson:"latest,omitempty"`
	Featured       bool       `json:"featured,omitempty" bson:"featured,omitempty"`
	Name           string     `json:"name" bson:"name"`
	Price          string     `json:"price" bson:"price"`
	Spec           string     `json:"spec" bson:"spec"`
	Specifications [][]string `json:"specifications" bson:"specifications"`
	Match          *Match     `json:"match,omitempty" bson:"match,omitempty"`
}

type ValidationError struct {
	Field   string
	Message string
}

func (e *ValidationError) Error() string { return e.Field + ": " + e.Message }

func invalid(field, format string, args ...any) error {
	return &ValidationError{Field: field, Message: fmt.Sprintf(format, args...)}
}

func Slug(name string) string {
	return strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(name), "-"), "-")
}

// PriceHKD converts the catalogue price to whole Hong Kong dollars.
func PriceHKD(value string) (int64, error) {
	if !pricePattern.MatchString(value) {
		return 0, fmt.Errorf("invalid HKD catalogue price %q", value)
	}
	return strconv.ParseInt(strings.ReplaceAll(strings.TrimPrefix(value, "HK$ "), ",", ""), 10, 64)
}

func Validate(slug string, p Product, c *catalogue.Catalogue) error {
	if err := validName(p.Name); err != nil {
		return err
	}
	derived := Slug(p.Name)
	switch {
	case derived == "":
		return invalid("name", "must contain a letter or a digit")
	case slug != derived || (p.Slug != "" && p.Slug != derived):
		return invalid("slug", "must be the name lower-cased with other characters replaced by -")
	case !c.HasSlot(p.Category):
		return invalid("category", "unknown category")
	case c.HasProduct(slug) && !c.Has(p.Category, slug):
		return invalid("category", "a product with this name already exists in another category")
	case kinds[p.Category] != p.Kind:
		return invalid("kind", "does not belong to this category")
	}
	if err := text("code", p.Code, 1, maxCode); err != nil {
		return err
	}
	if !pricePattern.MatchString(p.Price) {
		return invalid("price", `must look like "HK$ 1,399" and stay below HK$ 1,000,000`)
	}
	if err := text("spec", p.Spec, 1, maxSpec); err != nil {
		return err
	}
	if err := validRows(p.Specifications); err != nil {
		return err
	}
	if p.Image != "" && (len(p.Image) > maxImage || !imagePattern.MatchString(p.Image)) {
		return invalid("image", "must be a .webp, .png or .jpg file in /images/products/")
	}
	if err := text("imageAlt", p.ImageAlt, 0, maxImageAlt); err != nil {
		return err
	}
	if err := validBrands(p.SearchBrands); err != nil {
		return err
	}
	var facts Match
	if p.Match != nil {
		facts = *p.Match
	}
	if err := validMatch(facts); err != nil {
		return err
	}
	for _, fact := range requiredFacts[p.Kind] {
		if !facts.has(fact) {
			return invalid("match."+fact, "is required for a %s", p.Kind)
		}
	}
	return nil
}

func validBrands(brands []string) error {
	if len(brands) > maxBrands {
		return invalid("searchBrands", "at most %d entries", maxBrands)
	}
	for _, brand := range brands {
		if err := text("searchBrands", brand, 1, maxBrand); err != nil {
			return err
		}
	}
	if hasDuplicates(brands) {
		return invalid("searchBrands", "must not repeat an entry")
	}
	return nil
}

func hasDuplicates(values []string) bool {
	seen := make(map[string]bool, len(values))
	for _, value := range values {
		if seen[value] {
			return true
		}
		seen[value] = true
	}
	return false
}

func (m Match) has(fact string) bool {
	switch fact {
	case "socket":
		return m.Socket != ""
	case "wattage":
		return m.Wattage >= 1
	case "memoryGeneration":
		return m.MemoryGeneration != ""
	case "formFactor":
		return m.FormFactor != ""
	case "m2Slots":
		return m.M2Slots >= 1
	case "storageInterface":
		return m.StorageInterface != ""
	case "supportedFormFactors":
		return len(m.SupportedFormFactors) > 0
	}
	return false
}

func validName(name string) error {
	if n := utf8.RuneCountInString(name); n < 1 || n > maxName {
		return invalid("name", "must be 1 to %d characters", maxName)
	}
	for _, r := range name {
		if r < 0x20 || r > 0x7e {
			return invalid("name", "must be printable ASCII")
		}
	}
	return nil
}

func validRows(rows [][]string) error {
	if len(rows) < 1 || len(rows) > maxRows {
		return invalid("specifications", "must have 1 to %d rows", maxRows)
	}
	for i, row := range rows {
		field := fmt.Sprintf("specifications[%d]", i)
		if len(row) != 2 {
			return invalid(field, "must be a [label, value] pair")
		}
		for _, cell := range row {
			if err := text(field, cell, 1, maxCell); err != nil {
				return err
			}
		}
	}
	return nil
}

func validMatch(m Match) error {
	switch {
	case m.Wattage < 0 || m.Wattage > maxWattage:
		return invalid("match.wattage", "must be 0 to %d", maxWattage)
	case m.M2Slots < 0 || m.M2Slots > maxM2Slots:
		return invalid("match.m2Slots", "must be 0 to %d", maxM2Slots)
	case len(m.SupportedFormFactors) > maxFormFactors:
		return invalid("match.supportedFormFactors", "at most %d entries", maxFormFactors)
	}
	switch m.StorageInterface {
	case "", "M.2", "SATA":
	default:
		return invalid("match.storageInterface", "must be M.2 or SATA")
	}
	for field, value := range map[string]string{
		"match.socket": m.Socket, "match.memoryGeneration": m.MemoryGeneration, "match.formFactor": m.FormFactor,
	} {
		if err := fact(field, value, 0); err != nil {
			return err
		}
	}
	for _, factor := range m.SupportedFormFactors {
		if err := fact("match.supportedFormFactors", factor, 1); err != nil {
			return err
		}
	}
	if hasDuplicates(m.SupportedFormFactors) {
		return invalid("match.supportedFormFactors", "must not repeat an entry")
	}
	return nil
}

func fact(field, value string, min int) error {
	if err := text(field, value, min, maxMatchText); err != nil {
		return err
	}
	if value != "" && !factPattern.MatchString(value) {
		return invalid(field, "must be letters and digits separated by single spaces or . / + -")
	}
	return nil
}

func text(field, value string, min, max int) error {
	if !utf8.ValidString(value) {
		return invalid(field, "must be valid UTF-8")
	}
	if n := utf8.RuneCountInString(value); n < min || n > max {
		return invalid(field, "must be %d to %d characters", min, max)
	}
	for _, r := range value {
		if invisible(r) {
			return invalid(field, "must not contain control, invisible or direction-changing characters")
		}
	}
	if value != "" && strings.TrimFunc(value, unicode.IsSpace) == "" {
		return invalid(field, "must not be blank")
	}
	return nil
}

func invisible(r rune) bool {
	return unicode.IsControl(r) || unicode.In(r, unicode.Cf, unicode.Co, unicode.Zl, unicode.Zp)
}
