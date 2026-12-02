package store

import (
	"encoding/json"
	"strings"
	"testing"

	"go.mongodb.org/mongo-driver/v2/bson"
)

func categories() []bson.M {
	return []bson.M{{"_id": "cpu", "name": "Processors", "order": int32(0)}, {"_id": "gpu", "name": "Graphics", "order": int32(1)}}
}

func TestBuildProducts(t *testing.T) {
	got, err := buildProducts(categories(), []bson.M{
		{"_id": "ryzen", "category": "cpu", "name": "Ryzen", "order": int32(0), "specifications": bson.A{bson.A{"Socket", "AM5"}}},
		{"_id": "rtx", "category": "gpu", "name": "RTX", "order": int32(1)},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !got.Catalogue.Has("cpu", "ryzen") || !got.Catalogue.Has("gpu", "rtx") || got.Catalogue.Has("cpu", "rtx") {
		t.Fatal("the catalogue must map each slug to its own category")
	}
	var body struct {
		Categories []map[string]any `json:"categories"`
		Products   []map[string]any `json:"products"`
	}
	if err := json.Unmarshal(got.JSON, &body); err != nil {
		t.Fatal(err)
	}
	if len(body.Products) != 2 || body.Products[0]["slug"] != "ryzen" || body.Products[1]["slug"] != "rtx" {
		t.Fatalf("products keep their order and carry a slug: %v", body.Products)
	}
	for _, p := range body.Products {
		if _, has := p["_id"]; has {
			t.Errorf("_id must not leak: %v", p)
		}
		if _, has := p["order"]; has {
			t.Errorf("order is storage detail: %v", p)
		}
	}
	if body.Categories[0]["id"] != "cpu" || body.Categories[0]["name"] != "Processors" || body.Categories[0]["order"] != nil || body.Categories[0]["_id"] != nil {
		t.Fatalf("categories expose id and name only: %v", body.Categories)
	}
	if specs, _ := body.Products[0]["specifications"].([]any); len(specs) != 1 {
		t.Fatalf("nested values survive the round trip: %v", body.Products[0])
	}
}

func TestBuildProductsRejectsBrokenData(t *testing.T) {
	ok := []bson.M{{"_id": "ryzen", "category": "cpu"}}
	tests := []struct {
		name       string
		categories []bson.M
		products   []bson.M
		want       string
	}{
		{"no categories", nil, ok, "seed:products"},
		{"no products", categories(), nil, "seed:products"},
		{"category without a string id", []bson.M{{"_id": 7}}, ok, "category document"},
		{"product without a string id", categories(), []bson.M{{"_id": 7, "category": "cpu"}}, "product document"},
		{"product with an empty id", categories(), []bson.M{{"_id": "", "category": "cpu"}}, "product document"},
		{"product without a category", categories(), []bson.M{{"_id": "ryzen"}}, "no category"},
		{"product in an unknown category", categories(), []bson.M{{"_id": "ryzen", "category": "ram"}}, "unknown slot"},
		{"duplicate slug in one category", categories(), []bson.M{{"_id": "a", "category": "cpu"}, {"_id": "a", "category": "cpu"}}, "duplicate slug"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := buildProducts(tt.categories, tt.products); err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("want an error mentioning %q, got %v", tt.want, err)
			}
		})
	}
}
