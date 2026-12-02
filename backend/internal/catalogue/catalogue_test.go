package catalogue

import (
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"testing"
)

func TestEmbeddedCatalogue(t *testing.T) {
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, slot := range []string{"processors", "graphics", "motherboards", "memory", "storage", "power", "cases", "cooling"} {
		if !c.HasSlot(slot) {
			t.Errorf("missing slot %q", slot)
		}
	}
	if !c.Has("processors", "ryzen-5-7600") {
		t.Error("ryzen-5-7600 should be a processor")
	}
	if c.Has("graphics", "ryzen-5-7600") {
		t.Error("a slug of another slot must not match")
	}
	if c.Has("processors", "") || c.Has("", "ryzen-5-7600") || c.Has("nope", "ryzen-5-7600") {
		t.Error("empty or unknown keys must not match")
	}
	for _, key := range []string{"__proto__", "constructor", "$ne", "a.b"} {
		if c.HasSlot(key) || c.Has("processors", key) {
			t.Errorf("%q must not match", key)
		}
	}
}

func TestParseRejectsBadData(t *testing.T) {
	for name, data := range map[string]string{
		"not json":       `{`,
		"no slots":       `{"slots":[]}`,
		"empty slot id":  `{"slots":[{"id":"","slugs":["a"]}]}`,
		"duplicate slot": `{"slots":[{"id":"a","slugs":[]},{"id":"a","slugs":[]}]}`,
		"empty slug":     `{"slots":[{"id":"a","slugs":[""]}]}`,
		"duplicate slug": `{"slots":[{"id":"a","slugs":["x","x"]}]}`,
	} {
		if _, err := Parse([]byte(data)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestFromPairs(t *testing.T) {
	c, err := FromPairs([]string{"a", "b"}, []Pair{{"a", "x"}, {"b", "y"}})
	if err != nil || !c.Has("a", "x") || !c.Has("b", "y") || c.Has("a", "y") {
		t.Fatalf("%v", err)
	}
	if _, err := FromPairs([]string{"a"}, []Pair{{"zz", "x"}}); err == nil {
		t.Error("an unknown slot must be rejected")
	}
	if _, err := FromPairs([]string{"a"}, []Pair{{"a", "x"}, {"a", "x"}}); err == nil {
		t.Error("a duplicate slug must be rejected")
	}
}

func TestEmbeddedCatalogueMatchesTheSiteSnapshot(t *testing.T) {
	raw, err := os.ReadFile("../../../src/data/catalogue.json")
	if errors.Is(err, os.ErrNotExist) {
		t.Skip("the site snapshot is not next to this module (a Docker build context, for example)")
	}
	if err != nil {
		t.Fatal(err)
	}
	var snapshot struct {
		Categories []struct{ ID string }
		Products   []struct{ Slug, Category string }
	}
	if err := json.Unmarshal(raw, &snapshot); err != nil {
		t.Fatal(err)
	}
	var slots []string
	for _, c := range snapshot.Categories {
		slots = append(slots, c.ID)
	}
	var pairs []Pair
	for _, p := range snapshot.Products {
		pairs = append(pairs, Pair{Slot: p.Category, Slug: p.Slug})
	}
	want, err := FromPairs(slots, pairs)
	if err != nil {
		t.Fatal(err)
	}
	got, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got.slots, want.slots) {
		t.Fatal("backend/internal/catalogue/catalogue.json is stale against src/data/catalogue.json: run `bun run sync:catalogue` (or `bun run export:catalogue`) and commit both")
	}
}

func TestHasProductLooksInEverySlot(t *testing.T) {
	c, err := FromPairs([]string{"a", "b"}, []Pair{{"a", "x"}, {"b", "y"}})
	if err != nil {
		t.Fatal(err)
	}
	for slug, want := range map[string]bool{"x": true, "y": true, "z": false, "": false, "a": false} {
		if got := c.HasProduct(slug); got != want {
			t.Errorf("HasProduct(%q) = %v, want %v", slug, got, want)
		}
	}
}
