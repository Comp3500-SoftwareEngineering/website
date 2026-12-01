package state

import (
	"encoding/json"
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
	var nilParts State = State{ActiveID: "1", Builds: []Build{{ID: "1", Name: "Build 1"}}}
	if err := Validate(nilParts, c); err != nil {
		t.Fatalf("null parts is valid: %v", err)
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
	cases := map[string]State{
		"no builds":              {ActiveID: "1"},
		"21 builds":              manyBuilds(MaxBuilds + 1),
		"active id missing":      mutate(func(s *State) { s.ActiveID = "2" }),
		"empty id":               mutate(func(s *State) { s.Builds[0].ID = "" }),
		"id with quote":          mutate(func(s *State) { s.Builds[0].ID = `1"]` }),
		"id too long":            mutate(func(s *State) { s.Builds[0].ID = strings.Repeat("a", MaxIDLength+1) }),
		"duplicate id":           mutate(func(s *State) { s.Builds = append(s.Builds, s.Builds[0]) }),
		"blank name":             mutate(func(s *State) { s.Builds[0].Name = "  \t" }),
		"empty name":             mutate(func(s *State) { s.Builds[0].Name = "" }),
		"name too long":          mutate(func(s *State) { s.Builds[0].Name = strings.Repeat("a", MaxNameRunes+1) }),
		"name with control char": mutate(func(s *State) { s.Builds[0].Name = "a\x00b" }),
		"name invalid utf8":      mutate(func(s *State) { s.Builds[0].Name = "a\xffb" }),
		"unknown slot":           mutate(func(s *State) { s.Builds[0].Parts["$ne"] = Part{Slug: "ryzen-5-7600", Quantity: 1} }),
		"proto slot":             mutate(func(s *State) { s.Builds[0].Parts["__proto__"] = Part{Slug: "ryzen-5-7600", Quantity: 1} }),
		"unknown slug":           mutate(func(s *State) { s.Builds[0].Parts["processors"] = Part{Slug: "nope", Quantity: 1} }),
		"slug of other slot":     mutate(func(s *State) { s.Builds[0].Parts["graphics"] = Part{Slug: "ryzen-5-7600", Quantity: 1} }),
		"quantity 0":             mutate(func(s *State) { s.Builds[0].Parts["processors"] = Part{Slug: "ryzen-5-7600", Quantity: 0} }),
		"quantity 10":            mutate(func(s *State) { s.Builds[0].Parts["processors"] = Part{Slug: "ryzen-5-7600", Quantity: 10} }),
		"quantity negative":      mutate(func(s *State) { s.Builds[0].Parts["processors"] = Part{Slug: "ryzen-5-7600", Quantity: -1} }),
	}
	for name, s := range cases {
		err := Validate(s, c)
		if err == nil {
			t.Errorf("%s: expected an error", name)
			continue
		}
		if _, ok := err.(*ValidationError); !ok {
			t.Errorf("%s: want *ValidationError, got %T", name, err)
		}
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
