package store

import (
	"context"
	"errors"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type OrderStore interface {
	InsertOrder(ctx context.Context, value order.Order) error
	GetOrder(ctx context.Context, id, owner string) (order.Order, error)
	ListOrders(ctx context.Context, owner string) ([]order.Order, error)
	UpdateOrderStatus(ctx context.Context, id, from, to string) (order.Order, error)
}

var ErrOrderNotFound = errors.New("store: order not found")

var _ OrderStore = (*Mongo)(nil)

func (m *Mongo) orders() *mongo.Collection {
	return m.users.Database().Collection("orders")
}

func (m *Mongo) InsertOrder(ctx context.Context, value order.Order) error {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	_, err := m.orders().InsertOne(ctx, value)
	if mongo.IsDuplicateKeyError(err) {
		return ErrConflict
	}
	return err
}

func (m *Mongo) GetOrder(ctx context.Context, id, owner string) (order.Order, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	var value order.Order
	err := m.orders().FindOne(ctx, bson.M{"_id": id, "userId": owner}).Decode(&value)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return order.Order{}, ErrOrderNotFound
	}
	return value, err
}

// An empty owner is used only by the administrator list.
func (m *Mongo) ListOrders(ctx context.Context, owner string) ([]order.Order, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	filter := bson.M{}
	if owner != "" {
		filter["userId"] = owner
	}
	sort := bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}
	cursor, err := m.orders().Find(ctx, filter, options.Find().SetSort(sort))
	if err != nil {
		return nil, err
	}
	values := make([]order.Order, 0)
	err = cursor.All(ctx, &values)
	return values, err
}

func (m *Mongo) UpdateOrderStatus(ctx context.Context, id, from, to string) (order.Order, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	var value order.Order
	err := m.orders().FindOneAndUpdate(ctx, bson.M{"_id": id, "status": from},
		bson.M{"$set": bson.M{"status": to}}, options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&value)
	if !errors.Is(err, mongo.ErrNoDocuments) {
		return value, err
	}
	err = m.orders().FindOne(ctx, bson.M{"_id": id}).Decode(&value)
	switch {
	case errors.Is(err, mongo.ErrNoDocuments):
		return order.Order{}, ErrOrderNotFound
	case err != nil:
		return order.Order{}, err
	case value.Status == to:
		return value, nil
	default:
		return order.Order{}, ErrConflict
	}
}
