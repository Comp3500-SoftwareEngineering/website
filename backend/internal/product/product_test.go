package product

import (
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

var categoryIDs = []string{"processors", "graphics", "motherboards", "memory", "storage", "power", "cases", "cooling"}

func shop(t *testing.T) *catalogue.Catalogue {
	t.Helper()
	c, err := catalogue.FromPairs(categoryIDs, nil)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func good() Product {
	return Product{
		Category: "processors", Code: "CPU / AM5", Kind: "cpu", Name: "Ryzen 5 7600", Price: "HK$ 1,399",
		Spec:           "6C / 12T · 38 MB cache · 65 W",
		Specifications: [][]string{{"CPU socket", "AMD AM5"}, {"Default TDP", "65 W"}},
		Image:          "/images/products/ryzen-5-7600.webp",
		Match:          &Match{Socket: "AM5", Wattage: 65},
	}
}

func TestSlugMatchesTheStorefront(t *testing.T) {
	for name, want := range map[string]string{
		"AMD Ryzen 7 7800X3D":              "amd-ryzen-7-7800x3d",
		"  Spaced   Out  ":                 "spaced-out",
		"--dashes--":                       "dashes",
		"a/b\\c":                           "a-b-c",
		"Fractal Design North (Mid-Tower)": "fractal-design-north-mid-tower",
		"!!!":                              "",
		"x":                                "x",
		"under_score":                      "under-score",
		"Core i7-14700K":                   "core-i7-14700k",
		"WD_BLACK SN850X 2 TB":             "wd-black-sn850x-2-tb",
	} {
		if got := Slug(name); got != want {
			t.Errorf("Slug(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestEveryProductInTheCatalogueIsValid(t *testing.T) {
	raw, err := os.ReadFile("../../../src/data/catalogue.json")
	if errors.Is(err, os.ErrNotExist) {
		t.Skip("the site snapshot is not next to this module")
	}
	if err != nil {
		t.Fatal(err)
	}
	var snapshot struct {
		Products []Product `json:"products"`
	}
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		t.Fatal(err)
	}
	if len(snapshot.Products) < 30 {
		t.Fatalf("only %d products: the file or the decoding is wrong", len(snapshot.Products))
	}
	c := shop(t)
	for _, p := range snapshot.Products {
		if p.Slug != Slug(p.Name) {
			t.Errorf("%s: the catalogue's slug %q differs from Slug(name) %q", p.Name, p.Slug, Slug(p.Name))
		}
		if err := Validate(p.Slug, p, c); err != nil {
			t.Errorf("%s: %v", p.Name, err)
		}
	}
}

func TestAccepted(t *testing.T) {
	c := shop(t)
	minimal := Product{Category: "cooling", Code: "COOLER", Kind: "cooler", Name: "Fan", Price: "HK$ 999", Spec: "s", Specifications: [][]string{{"a", "b"}}}
	full := good()
	full.ImageAlt, full.SearchBrands, full.Latest, full.Featured = "A processor", []string{"AMD"}, true, true
	full.Match = &Match{Socket: "AM5", Wattage: 65, MemoryGeneration: "DDR5", FormFactor: "ATX", SupportedFormFactors: []string{"ATX", "mATX"}, M2Slots: 3, StorageInterface: "M.2"}
	for name, p := range map[string]Product{"minimal": minimal, "every optional field": full, "good": good()} {
		if err := Validate(Slug(p.Name), p, c); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestRejected(t *testing.T) {
	c := shop(t)
	change := func(f func(*Product)) Product { p := good(); f(&p); return p }
	long := func(n int) string { return strings.Repeat("a", n) }
	tests := []struct {
		name  string
		slug  string
		p     Product
		field string
	}{
		{"slug does not match the name", "other", good(), "slug"},
		{"slug field disagrees with the path", "ryzen-5-7600", change(func(p *Product) { p.Slug = "other" }), "slug"},
		{"name makes an empty slug", "", change(func(p *Product) { p.Name = "!!!" }), "name"},
		{"empty name", "", change(func(p *Product) { p.Name = "" }), "name"},
		{"non-ascii name", "ryzen", change(func(p *Product) { p.Name = "Ryzen ® 5" }), "name"},
		{"name too long", Slug(long(81)), change(func(p *Product) { p.Name = long(81) }), "name"},
		{"name with a tab", "", change(func(p *Product) { p.Name = "Ryzen\t5" }), "name"},
		{"unknown category", "ryzen-5-7600", change(func(p *Product) { p.Category = "monitors" }), "category"},
		{"kind of another category", "ryzen-5-7600", change(func(p *Product) { p.Kind = "gpu" }), "kind"},
		{"unknown kind", "ryzen-5-7600", change(func(p *Product) { p.Kind = "cpu2" }), "kind"},
		{"empty code", "ryzen-5-7600", change(func(p *Product) { p.Code = "" }), "code"},
		{"code too long", "ryzen-5-7600", change(func(p *Product) { p.Code = long(41) }), "code"},
		{"code with a newline", "ryzen-5-7600", change(func(p *Product) { p.Code = "CPU\nAM5" }), "code"},
		{"price without HK$", "ryzen-5-7600", change(func(p *Product) { p.Price = "1399" }), "price"},
		{"price with a decimal", "ryzen-5-7600", change(func(p *Product) { p.Price = "HK$ 13.99" }), "price"},
		{"price zero", "ryzen-5-7600", change(func(p *Product) { p.Price = "HK$ 0" }), "price"},
		{"price with wrong grouping", "ryzen-5-7600", change(func(p *Product) { p.Price = "HK$ 1,39" }), "price"},
		{"price negative", "ryzen-5-7600", change(func(p *Product) { p.Price = "HK$ -5" }), "price"},
		{"price absurd", "ryzen-5-7600", change(func(p *Product) { p.Price = "HK$ 1,000,000,000" }), "price"},
		{"empty spec", "ryzen-5-7600", change(func(p *Product) { p.Spec = "" }), "spec"},
		{"spec too long", "ryzen-5-7600", change(func(p *Product) { p.Spec = long(201) }), "spec"},
		{"spec with a right-to-left override", "ryzen-5-7600", change(func(p *Product) { p.Spec = "fast ‮gpj" }), "spec"},
		{"no specification rows", "ryzen-5-7600", change(func(p *Product) { p.Specifications = nil }), "specifications"},
		{"31 specification rows", "ryzen-5-7600", change(func(p *Product) {
			p.Specifications = nil
			for i := 0; i < 31; i++ {
				p.Specifications = append(p.Specifications, []string{"a", "b"})
			}
		}), "specifications"},
		{"a row with one cell", "ryzen-5-7600", change(func(p *Product) { p.Specifications = [][]string{{"only"}} }), "specifications[0]"},
		{"a row with three cells", "ryzen-5-7600", change(func(p *Product) { p.Specifications = [][]string{{"a", "b", "c"}} }), "specifications[0]"},
		{"an empty label", "ryzen-5-7600", change(func(p *Product) { p.Specifications = [][]string{{"", "b"}} }), "specifications[0]"},
		{"a value too long", "ryzen-5-7600", change(func(p *Product) { p.Specifications = [][]string{{"a", long(101)}} }), "specifications[0]"},
		{"image outside the images folder", "ryzen-5-7600", change(func(p *Product) { p.Image = "/etc/passwd" }), "image"},
		{"image with a path climb", "ryzen-5-7600", change(func(p *Product) { p.Image = "/images/products/../../secret.webp" }), "image"},
		{"image on another site", "ryzen-5-7600", change(func(p *Product) { p.Image = "https://evil.example/x.webp" }), "image"},
		{"image that is a script", "ryzen-5-7600", change(func(p *Product) { p.Image = "/images/products/x.svg" }), "image"},
		{"image with a query", "ryzen-5-7600", change(func(p *Product) { p.Image = "/images/products/x.webp?y=1" }), "image"},
		{"image alt too long", "ryzen-5-7600", change(func(p *Product) { p.ImageAlt = long(121) }), "imageAlt"},
		{"eleven search brands", "ryzen-5-7600", change(func(p *Product) { p.SearchBrands = make([]string, 11) }), "searchBrands"},
		{"an empty search brand", "ryzen-5-7600", change(func(p *Product) { p.SearchBrands = []string{""} }), "searchBrands"},
		{"wattage too high", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Wattage: 5001} }), "match.wattage"},
		{"wattage negative", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Wattage: -1} }), "match.wattage"},
		{"m2 slots too many", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{M2Slots: 11} }), "match.m2Slots"},
		{"unknown storage interface", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{StorageInterface: "floppy"} }), "match.storageInterface"},
		{"too many supported form factors", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{SupportedFormFactors: make([]string, 7)} }), "match.supportedFormFactors"},
		{"a socket too long", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Socket: long(21)} }), "match.socket"},
		{"storage interface smuggling two values", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Socket: "AM5", Wattage: 65, StorageInterface: "M.2 SATA"} }), "match.storageInterface"},
		{"a socket with a trailing space", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Socket: "AM5 ", Wattage: 65} }), "match.socket"},
		{"a socket with a double space", "ryzen-5-7600", change(func(p *Product) { p.Match = &Match{Socket: "AM  5", Wattage: 65} }), "match.socket"},
		{"a duplicate supported form factor", "ryzen-5-7600", change(func(p *Product) {
			p.Match = &Match{Socket: "AM5", Wattage: 65, SupportedFormFactors: []string{"ATX", "ATX"}}
		}), "match.supportedFormFactors"},
		{"a duplicate search brand", "ryzen-5-7600", change(func(p *Product) { p.SearchBrands = []string{"AMD", "AMD"} }), "searchBrands"},
		{"a zero-width space in the code", "ryzen-5-7600", change(func(p *Product) { p.Code = "CPU\u200b / AM5" }), "code"},
		{"a byte order mark in the spec", "ryzen-5-7600", change(func(p *Product) { p.Spec = "\ufeffsix cores" }), "spec"},
		{"a private use character in a cell", "ryzen-5-7600", change(func(p *Product) { p.Specifications = [][]string{{"a", "\ue000"}} }), "specifications[0]"},
		{"a spec of only spaces", "ryzen-5-7600", change(func(p *Product) { p.Spec = "   \u00a0 " }), "spec"},
		{"an image alt of only spaces", "ryzen-5-7600", change(func(p *Product) { p.ImageAlt = "   " }), "imageAlt"},
		{"an image name with a double dot", "ryzen-5-7600", change(func(p *Product) { p.Image = "/images/products/a..webp" }), "image"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var ve *ValidationError
			if err := Validate(tt.slug, tt.p, c); !errors.As(err, &ve) || ve.Field != tt.field {
				t.Fatalf("want a ValidationError on %q, got %v", tt.field, err)
			}
		})
	}
}

func TestEveryKindNeedsTheCompatibilityFactsTheRulesRead(t *testing.T) {
	c := shop(t)
	base := func(category, kind string, m *Match) Product {
		return Product{Category: category, Code: "C", Kind: kind, Name: "Part " + kind, Price: "HK$ 100", Spec: "s", Specifications: [][]string{{"a", "b"}}, Match: m}
	}
	tests := []struct {
		name    string
		p       Product
		missing string
	}{
		{"cpu without a socket", base("processors", "cpu", &Match{Wattage: 65}), "match.socket"},
		{"cpu without wattage", base("processors", "cpu", &Match{Socket: "AM5"}), "match.wattage"},
		{"cpu with no match at all", base("processors", "cpu", nil), "match.socket"},
		{"gpu without wattage", base("graphics", "gpu", &Match{}), "match.wattage"},
		{"board without a socket", base("motherboards", "board", &Match{MemoryGeneration: "DDR5", FormFactor: "ATX", M2Slots: 2}), "match.socket"},
		{"board without a memory generation", base("motherboards", "board", &Match{Socket: "AM5", FormFactor: "ATX", M2Slots: 2}), "match.memoryGeneration"},
		{"board without a form factor", base("motherboards", "board", &Match{Socket: "AM5", MemoryGeneration: "DDR5", M2Slots: 2}), "match.formFactor"},
		{"board without m.2 slots", base("motherboards", "board", &Match{Socket: "AM5", MemoryGeneration: "DDR5", FormFactor: "ATX"}), "match.m2Slots"},
		{"ram without a generation", base("memory", "ram", &Match{}), "match.memoryGeneration"},
		{"storage without an interface", base("storage", "storage", &Match{}), "match.storageInterface"},
		{"psu without wattage", base("power", "psu", &Match{}), "match.wattage"},
		{"psu with wattage zero", base("power", "psu", &Match{Wattage: 0}), "match.wattage"},
		{"case without supported form factors", base("cases", "case", &Match{}), "match.supportedFormFactors"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var ve *ValidationError
			if err := Validate(Slug(tt.p.Name), tt.p, c); !errors.As(err, &ve) || ve.Field != tt.missing {
				t.Fatalf("want a ValidationError on %q, got %v", tt.missing, err)
			}
		})
	}
	cooler := base("cooling", "cooler", nil)
	if err := Validate(Slug(cooler.Name), cooler, c); err != nil {
		t.Fatalf("a cooler needs no compatibility facts: %v", err)
	}
}

func TestAProductCannotShadowOneInAnotherCategory(t *testing.T) {
	existing, err := catalogue.FromPairs(categoryIDs, []catalogue.Pair{{Slot: "memory", Slug: "ryzen-5-7600"}})
	if err != nil {
		t.Fatal(err)
	}
	var ve *ValidationError
	if err := Validate("ryzen-5-7600", good(), existing); !errors.As(err, &ve) || ve.Field != "category" {
		t.Fatalf("the site has one page and one lookup per name, so a second category must be refused: %v", err)
	}
	sameCategory, _ := catalogue.FromPairs(categoryIDs, []catalogue.Pair{{Slot: "processors", Slug: "ryzen-5-7600"}})
	if err := Validate("ryzen-5-7600", good(), sameCategory); err != nil {
		t.Fatalf("replacing a product in its own category is fine: %v", err)
	}
}

func TestErrorsDoNotEchoHostileText(t *testing.T) {
	p := good()
	p.Specifications = [][]string{{"<script>alert(1)</script>", ""}}
	err := Validate(Slug(p.Name), p, shop(t))
	if err == nil || strings.Contains(err.Error(), "<script>") {
		t.Fatalf("the message must not repeat what was sent: %v", err)
	}
}
