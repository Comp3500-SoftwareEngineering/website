package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
)

type Products struct {
	JSON      []byte
	Catalogue *catalogue.Catalogue
}

func (m *Mongo) LoadProducts(ctx context.Context) (Products, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	db := m.users.Database()
	byOrder := options.Find().SetSort(bson.D{{Key: "order", Value: 1}, {Key: "_id", Value: 1}})

	var categories []bson.M
	cur, err := db.Collection("categories").Find(ctx, bson.D{}, byOrder)
	if err == nil {
		err = cur.All(ctx, &categories)
	}
	if err != nil {
		return Products{}, fmt.Errorf("store: load categories: %w", err)
	}
	var products []bson.M
	cur, err = db.Collection("products").Find(ctx, bson.D{}, byOrder.SetProjection(bson.M{"imageBytes": 0}))
	if err == nil {
		err = cur.All(ctx, &products)
	}
	if err != nil {
		return Products{}, fmt.Errorf("store: load products: %w", err)
	}
	return buildProducts(categories, products)
}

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

var _ ProductStore = (*Mongo)(nil)

type productDoc struct {
	ID              string `bson:"_id"`
	ImageBytes      []byte `bson:"imageBytes,omitempty"`
	ImageUploaded   bool   `bson:"imageUploaded,omitempty"`
	Order           int64  `bson:"order"`
	product.Product `bson:",inline"`
}

var ErrImageCapacity = errors.New("product image capacity reached")
var ErrUnknownProductImage = errors.New("uploaded image does not belong to this product")

type ProductMediaStore interface {
	PutProductMedia(context.Context, string, product.Product, ProductWriteMode, []byte, *string) (bool, error)
	GetProductMedia(context.Context, string, string) ([]byte, error)
}

func (m *Mongo) PutProduct(ctx context.Context, slug string, p product.Product, mode ProductWriteMode) (bool, error) {
	return m.PutProductMedia(ctx, slug, p, mode, nil, nil)
}

func (m *Mongo) PutProductMedia(ctx context.Context, slug string, p product.Product, mode ProductWriteMode, image []byte, previous *string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	products := m.users.Database().Collection("products")
	filter := bson.D{{Key: "_id", Value: slug}}
	var existing bson.M
	err := products.FindOne(ctx, filter).Decode(&existing)
	created := errors.Is(err, mongo.ErrNoDocuments)
	if err != nil && !created {
		return false, fmt.Errorf("store: find product: %w", err)
	}
	if (mode == ProductCreate && !created) || (mode == ProductReplace && created) {
		return false, ErrProductPrecondition
	}
	existingImage, _ := existing["image"].(string)
	if previous != nil && (created || *previous != existingImage) {
		return false, ErrProductPrecondition
	}
	uploaded, _ := existing["imageUploaded"].(bool)
	if len(image) == 0 && p.Image != existingImage && product.ManagedImage(path.Base(p.Image)) {
		return false, ErrUnknownProductImage
	}
	if len(image) > 0 && !uploaded {
		count, err := products.CountDocuments(ctx, bson.M{"imageUploaded": true})
		if err != nil {
			return false, err
		}
		if count >= 128 {
			return false, ErrImageCapacity
		}
	}
	if len(image) == 0 && uploaded && p.Image == existingImage {
		if data, ok := existing["imageBytes"].(bson.Binary); ok {
			image = data.Data
		}
	}
	order := orderOf(existing["order"])
	if created {
		var last bson.M
		err := products.FindOne(ctx, bson.D{}, options.FindOne().SetSort(bson.D{{Key: "order", Value: -1}})).Decode(&last)
		switch {
		case errors.Is(err, mongo.ErrNoDocuments):
			order = 0
		case err != nil:
			return false, fmt.Errorf("store: find the last product: %w", err)
		default:
			order = orderOf(last["order"]) + 1
		}
	}
	doc := productDoc{ID: slug, Order: order, Product: p, ImageBytes: image, ImageUploaded: len(image) > 0}
	if mode == ProductCreate || created {
		if _, err := products.InsertOne(ctx, doc); err != nil {
			if mongo.IsDuplicateKeyError(err) {
				return false, ErrProductPrecondition
			}
			return false, fmt.Errorf("store: create product: %w", err)
		}
		return true, nil
	}
	// Prevent an overlapping image update from being overwritten after our read.
	if existingImage == "" {
		filter = append(filter, bson.E{Key: "$or", Value: bson.A{bson.M{"image": ""}, bson.M{"image": bson.M{"$exists": false}}}})
	} else {
		filter = append(filter, bson.E{Key: "image", Value: existingImage})
	}
	result, err := products.ReplaceOne(ctx, filter, doc)
	if err != nil {
		return false, fmt.Errorf("store: write product: %w", err)
	}
	if result.MatchedCount == 0 {
		return false, ErrProductPrecondition
	}
	return created, nil
}

func (m *Mongo) CountProducts(ctx context.Context) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	n, err := m.users.Database().Collection("products").CountDocuments(ctx, bson.D{})
	if err != nil {
		return 0, fmt.Errorf("store: count products: %w", err)
	}
	return int(n), nil
}

func (m *Mongo) DeleteProduct(ctx context.Context, slug string) (bool, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	result, err := m.users.Database().Collection("products").DeleteOne(ctx, bson.D{{Key: "_id", Value: slug}})
	if err != nil {
		return false, fmt.Errorf("store: delete product: %w", err)
	}
	return result.DeletedCount > 0, nil
}

func orderOf(value any) int64 {
	switch n := value.(type) {
	case int32:
		return int64(n)
	case int64:
		return n
	case float64:
		return int64(n)
	}
	return 0
}

func (m *Mongo) GetProductMedia(ctx context.Context, slug, name string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()
	var doc productDoc
	err := m.users.Database().Collection("products").FindOne(ctx,
		bson.M{"_id": slug, "image": "/images/products/" + name, "imageUploaded": true},
		options.FindOne().SetProjection(bson.M{"imageBytes": 1})).Decode(&doc)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	return doc.ImageBytes, err
}
