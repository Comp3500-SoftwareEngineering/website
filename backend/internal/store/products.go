package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
)

// Products is what the API serves: the `categories` and `products` collections as JSON, plus the catalogue that saved builds are checked against.
type Products struct {
	JSON      []byte
	Catalogue *catalogue.Catalogue
}

func (m *Mongo) LoadProducts(ctx context.Context) (Products, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	db := m.users.Database()
	byOrder := options.Find().SetSort(bson.D{{Key: "order", Value: 1}})

	var categories []bson.M
	cur, err := db.Collection("categories").Find(ctx, bson.D{}, byOrder)
	if err == nil {
		err = cur.All(ctx, &categories)
	}
	if err != nil {
		return Products{}, fmt.Errorf("store: load categories: %w", err)
	}
	var products []bson.M
	cur, err = db.Collection("products").Find(ctx, bson.D{}, byOrder)
	if err == nil {
		err = cur.All(ctx, &products)
	}
	if err != nil {
		return Products{}, fmt.Errorf("store: load products: %w", err)
	}
	return buildProducts(categories, products)
}

// buildProducts turns the stored documents into the public JSON (slug instead of _id, no order) and the catalogue that saved builds are checked against.
func buildProducts(categories, products []bson.M) (Products, error) {
	if len(categories) == 0 || len(products) == 0 {
		return Products{}, errors.New("store: the catalogue is empty; run `bun run seed:products`")
	}
	ids := make([]string, 0, len(categories))
	for _, category := range categories {
		id, ok := category["_id"].(string)
		if !ok || id == "" {
			return Products{}, errors.New("store: a category document has no string _id")
		}
		ids = append(ids, id)
		category["id"] = id
		delete(category, "_id")
		delete(category, "order")
	}
	pairs := make([]catalogue.Pair, 0, len(products))
	for _, product := range products {
		slug, ok := product["_id"].(string)
		if !ok || slug == "" {
			return Products{}, errors.New("store: a product document has no string _id")
		}
		slot, ok := product["category"].(string)
		if !ok {
			return Products{}, fmt.Errorf("store: product %q has no category", slug)
		}
		pairs = append(pairs, catalogue.Pair{Slot: slot, Slug: slug})
		product["slug"] = slug
		delete(product, "_id")
		delete(product, "order")
	}
	cat, err := catalogue.FromPairs(ids, pairs)
	if err != nil {
		return Products{}, err
	}
	body, err := json.Marshal(map[string]any{"categories": categories, "products": products})
	if err != nil {
		return Products{}, fmt.Errorf("store: encode catalogue: %w", err)
	}
	return Products{JSON: body, Catalogue: cat}, nil
}
