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
	CountOrders(ctx context.Context, owner string) (int64, error)
	UpdateOrderStatus(ctx context.Context, id, from, to string) (order.Order, error)
	ClaimHold(ctx context.Context, id string) ([]order.Selection, error)
	RestoreHold(ctx context.Context, id string, held []order.Selection) error
	DeleteCancelledOrder(ctx context.Context, id string) error
	ClearHolds(ctx context.Context) error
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
	cursor, err := m.orders().Find(ctx, filter, options.Find().SetSort(sort).SetLimit(order.ListLimit))
	if err != nil {
		return nil, err
	}
	values := make([]order.Order, 0)
	err = cursor.All(ctx, &values)
	return values, err
}

func (m *Mongo) CountOrders(ctx context.Context, owner string) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	return m.orders().CountDocuments(ctx, bson.M{"userId": owner})
}

func (m *Mongo) indexOrders(ctx context.Context) error {
	_, err := m.orders().Indexes().CreateMany(ctx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "userId", Value: 1}, {Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}},
		{Keys: bson.D{{Key: "createdAt", Value: -1}, {Key: "_id", Value: -1}}},
	})
	return err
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

func (m *Mongo) ClaimHold(ctx context.Context, id string) ([]order.Selection, error) {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	var before order.Order
	err := m.orders().FindOneAndUpdate(ctx,
		bson.M{"_id": id, "status": order.Cancelled, "held": bson.M{"$exists": true}},
		bson.M{"$unset": bson.M{"held": ""}}).Decode(&before)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	return before.Held, err
}

func (m *Mongo) RestoreHold(ctx context.Context, id string, held []order.Selection) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), opTimeout)
	defer cancel()

	_, err := m.orders().UpdateOne(ctx, bson.M{"_id": id}, bson.M{"$set": bson.M{"held": held}})
	return err
}

func (m *Mongo) DeleteCancelledOrder(ctx context.Context, id string) error {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	res, err := m.orders().DeleteOne(ctx, bson.M{"_id": id, "status": order.Cancelled})
	if err != nil || res.DeletedCount == 1 {
		return err
	}
	switch n, err := m.orders().CountDocuments(ctx, bson.M{"_id": id}); {
	case err != nil:
		return err
	case n == 0:
		return ErrOrderNotFound
	}
	return ErrConflict
}

func (m *Mongo) ClearHolds(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, opTimeout)
	defer cancel()

	_, err := m.orders().UpdateMany(ctx, bson.M{"held": bson.M{"$exists": true}}, bson.M{"$unset": bson.M{"held": ""}})
	return err
}
