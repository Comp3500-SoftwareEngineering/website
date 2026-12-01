package catalogue

import "testing"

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
