package state

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

func cat(t *testing.T) *catalogue.Catalogue {
	t.Helper()
	c, err := catalogue.Load()
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func good() State {
	return State{ActiveID: "1", Builds: []Build{{ID: "1", Name: "Build 1", Parts: map[string]Part{
		"processors": {Slug: "ryzen-5-7600", Quantity: 1},
		"memory":     {Slug: "flare-x5-32-gb", Quantity: 2},
	}}}}
}

func TestValidAccepted(t *testing.T) {
	c := cat(t)
	if err := Validate(good(), c); err != nil {
		t.Fatal(err)
	}
	empty := State{ActiveID: "1", Builds: []Build{{ID: "1", Name: "Build 1", Parts: map[string]Part{}}}}
	if err := Validate(empty, c); err != nil {
		t.Fatalf("an empty build is valid: %v", err)
	}
	for name, value := range map[string]string{
		"emoji joined with a zero-width joiner": "👨\u200d👩\u200d👧 rig",
		"combining accent":                      "Cafe\u0301",
		"variation selector":                    "❤\ufe0f build",
	} {
		s := good()
		s.Builds[0].Name = value
		if err := Validate(s, c); err != nil {
			t.Errorf("%s must stay valid because the web client lets people type it: %v", name, err)
		}
	}
}

func TestRejected(t *testing.T) {
	c := cat(t)
	mutate := func(f func(*State)) State { s := good(); f(&s); return s }
	manyBuilds := func(n int) State {
		s := State{ActiveID: "b0"}
		for i := 0; i < n; i++ {
			s.Builds = append(s.Builds, Build{ID: "b" + string(rune('0'+i%10)) + strings.Repeat("x", i/10), Name: "n", Parts: map[string]Part{}})
		}
		s.ActiveID = s.Builds[0].ID
		return s
	}
	setName := func(name string) State { return mutate(func(s *State) { s.Builds[0].Name = name }) }
	setPart := func(slot string, p Part) State { return mutate(func(s *State) { s.Builds[0].Parts[slot] = p }) }
	tests := []struct {
		name  string
		state State
		field string
	}{
		{"no builds", State{ActiveID: "1"}, "builds"},
		{"21 builds", manyBuilds(MaxBuilds + 1), "builds"},
		{"active id missing", mutate(func(s *State) { s.ActiveID = "2" }), "activeId"},
		{"empty id", mutate(func(s *State) { s.Builds[0].ID = "" }), "builds[0].id"},
		{"id with quote", mutate(func(s *State) { s.Builds[0].ID = `1"]` }), "builds[0].id"},
		{"id too long", mutate(func(s *State) { s.Builds[0].ID = strings.Repeat("a", MaxIDLength+1) }), "builds[0].id"},
		{"duplicate id", mutate(func(s *State) { s.Builds = append(s.Builds, s.Builds[0]) }), "builds[1].id"},
		{"blank name", setName("  \t"), "builds[0].name"},
		{"empty name", setName(""), "builds[0].name"},
		{"name too long", setName(strings.Repeat("a", MaxNameRunes+1)), "builds[0].name"},
		{"name with control char", setName("a\x00b"), "builds[0].name"},
		{"name invalid utf8", setName("a\xffb"), "builds[0].name"},
		{"name with right-to-left override", setName("\u202egpj.exe"), "builds[0].name"},
		{"name with bidi isolate", setName("a\u2066b"), "builds[0].name"},
		{"name with line separator", setName("a\u2028b"), "builds[0].name"},
		{"name made only of zero-width characters", setName("\u200b\u200b"), "builds[0].name"},
		{"missing parts", mutate(func(s *State) { s.Builds[0].Parts = nil }), "builds[0].parts"},
		{"unknown slot", setPart("$ne", Part{Slug: "ryzen-5-7600", Quantity: 1}), "builds[0].parts.?"},
		{"proto slot", setPart("__proto__", Part{Slug: "ryzen-5-7600", Quantity: 1}), "builds[0].parts.__proto__"},
		{"unknown slug", setPart("processors", Part{Slug: "nope", Quantity: 1}), "builds[0].parts.processors.slug"},
		{"slug of other slot", setPart("graphics", Part{Slug: "ryzen-5-7600", Quantity: 1}), "builds[0].parts.graphics.slug"},
		{"quantity 0", setPart("processors", Part{Slug: "ryzen-5-7600", Quantity: 0}), "builds[0].parts.processors.quantity"},
		{"quantity 10", setPart("processors", Part{Slug: "ryzen-5-7600", Quantity: 10}), "builds[0].parts.processors.quantity"},
		{"quantity negative", setPart("processors", Part{Slug: "ryzen-5-7600", Quantity: -1}), "builds[0].parts.processors.quantity"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var ve *ValidationError
			if err := Validate(tt.state, c); !errors.As(err, &ve) || ve.Field != tt.field {
				t.Fatalf("want a ValidationError on %q, got %v", tt.field, err)
			}
		})
	}
}

func TestBoundaryValuesAccepted(t *testing.T) {
	c := cat(t)
	s := good()
	s.Builds[0].Name = strings.Repeat("é", MaxNameRunes)
	s.Builds[0].ID = strings.Repeat("a", MaxIDLength)
	s.ActiveID = s.Builds[0].ID
	s.Builds[0].Parts["processors"] = Part{Slug: "ryzen-5-7600", Quantity: MaxQuantity}
	if err := Validate(s, c); err != nil {
		t.Fatal(err)
	}
}

func TestErrorMessageDoesNotEchoHostileKeys(t *testing.T) {
	c := cat(t)
	s := good()
	s.Builds[0].Parts[`<script>alert(1)</script>`] = Part{Slug: "x", Quantity: 1}
	err := Validate(s, c)
	if err == nil || strings.Contains(err.Error(), "<script>") {
		t.Fatalf("error must not echo a hostile key: %v", err)
	}
}

func TestClientShapeRoundTrip(t *testing.T) {
	const doc = `{"activeId":"2","builds":[
		{"id":"1","name":"Build 1","parts":{}},
		{"id":"2","name":"Gaming","parts":{"processors":{"slug":"ryzen-5-7600","quantity":1},"graphics":{"slug":"radeon-rx-7800-xt","quantity":2}}}]}`
	var s State
	if err := json.Unmarshal([]byte(doc), &s); err != nil {
		t.Fatal(err)
	}
	if err := Validate(s, cat(t)); err != nil {
		t.Fatal(err)
	}
}
