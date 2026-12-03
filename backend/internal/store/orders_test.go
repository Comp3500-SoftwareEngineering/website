package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestMongoOrderPersistence(t *testing.T) {
	first := mongoFromEnv(t)
	ctx := context.Background()
	suffix := make([]byte, 16)
	if _, err := rand.Read(suffix); err != nil {
		t.Fatal(err)
	}
	id := "ORD-" + hex.EncodeToString(suffix)
	owner := "test-" + id
	value := order.Order{ID: id, UserID: owner, CreatedAt: time.Now().UTC().Truncate(time.Millisecond),
		Status: order.Pending, Total: 2798, Items: []order.Item{{
			Selection: order.Selection{Slug: "ryzen-5-7600", Quantity: 2}, Name: "Ryzen 5 7600", UnitPrice: 1399,
		}},
	}
	t.Cleanup(func() {
		_, _ = first.orders().DeleteOne(context.Background(), bson.M{"_id": id, "userId": owner})
	})
	if err := first.InsertOrder(ctx, value); err != nil {
		t.Fatal(err)
	}
	second := mongoFromEnv(t)
	if err := second.InsertOrder(ctx, value); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate insert: %v", err)
	}
	got, err := second.GetOrder(ctx, id, owner)
	if err != nil || !reflect.DeepEqual(got, value) {
		t.Fatalf("reading from a fresh connection: %+v (%v)", got, err)
	}
	if _, err := second.GetOrder(ctx, id, "another-user"); !errors.Is(err, ErrOrderNotFound) {
		t.Fatalf("foreign order lookup: %v", err)
	}
	list, err := second.ListOrders(ctx, owner)
	if err != nil || len(list) != 1 || list[0].ID != id {
		t.Fatalf("customer order list: %+v (%v)", list, err)
	}
	updated, err := second.UpdateOrderStatus(ctx, id, order.Pending, order.Cancelled)
	if err != nil || updated.Status != order.Cancelled {
		t.Fatalf("cancelling an order: %+v (%v)", updated, err)
	}
	got, err = first.GetOrder(ctx, id, owner)
	if err != nil || got.Status != order.Cancelled || got.Total != value.Total {
		t.Fatalf("persisted status and price: %+v (%v)", got, err)
	}
}
