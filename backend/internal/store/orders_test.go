package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"reflect"
	"sync"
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

func TestMongoOrderListIsBoundedAndIndexed(t *testing.T) {
	m := mongoFromEnv(t)
	ctx := context.Background()
	prefix := fmt.Sprintf("bound-%d-", time.Now().UnixNano())
	t.Cleanup(func() {
		_, _ = m.orders().DeleteMany(context.Background(), bson.M{"userId": prefix})
	})
	for n := range 205 {
		value := order.Order{ID: fmt.Sprintf("%s%03d", prefix, n), UserID: prefix, Status: order.Pending, CreatedAt: time.Now().UTC().Truncate(time.Millisecond)}
		if _, err := m.orders().InsertOne(ctx, value); err != nil {
			t.Fatal(err)
		}
	}
	list, err := m.ListOrders(ctx, prefix)
	if err != nil || len(list) != 200 {
		t.Fatalf("the list must stop at 200: %d (%v)", len(list), err)
	}
	if n, err := m.CountOrders(ctx, prefix); err != nil || n != 205 {
		t.Fatalf("count: %d (%v)", n, err)
	}
	indexes, err := m.orders().Indexes().ListSpecifications(ctx)
	if err != nil || len(indexes) < 3 {
		t.Fatalf("orders need indexes for the owner list and the admin list: %d (%v)", len(indexes), err)
	}
}

func TestMongoOrderLimitAcrossConnections(t *testing.T) {
	first, second := mongoFromEnv(t), mongoFromEnv(t)
	ctx := context.Background()
	owner := fmt.Sprintf("order-limit-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		_, _ = first.orders().DeleteMany(ctx, bson.M{"userId": owner})
	})
	newOrder := func(n int) order.Order {
		return order.Order{ID: fmt.Sprintf("%s-%d", owner, n), UserID: owner, Status: order.Cancelled}
	}
	for n := range order.MaxPerAccount - 1 {
		if _, err := first.orders().InsertOne(ctx, newOrder(n)); err != nil {
			t.Fatal(err)
		}
	}

	stores := []*Mongo{first, second}
	const attempts = 6
	results := make(chan error, attempts)
	start := make(chan struct{})
	var requests sync.WaitGroup
	for n := range attempts {
		requests.Go(func() {
			<-start
			results <- stores[n%len(stores)].InsertOrder(ctx, newOrder(order.MaxPerAccount+n))
		})
	}
	close(start)
	requests.Wait()
	close(results)
	var added int
	for err := range results {
		if err == nil {
			added++
		} else if !errors.Is(err, ErrOrderLimit) {
			t.Fatalf("expected an order-limit response, got %v", err)
		}
	}
	if count, err := first.CountOrders(ctx, owner); err != nil || added != 1 || count != order.MaxPerAccount {
		t.Fatalf("expected one new order and %d total, got %d new and %d total (%v)", order.MaxPerAccount, added, count, err)
	}

	if err := second.DeleteCancelledOrder(ctx, newOrder(0).ID); err != nil {
		t.Fatal(err)
	}
	replacement := newOrder(order.MaxPerAccount + attempts)
	if err := first.InsertOrder(ctx, replacement); err != nil {
		t.Fatalf("deleting an older order must free capacity: %v", err)
	}
	if err := first.DeleteCancelledOrder(ctx, replacement.ID); err != nil {
		t.Fatal(err)
	}
	if err := second.InsertOrder(ctx, newOrder(order.MaxPerAccount+attempts+1)); err != nil {
		t.Fatalf("deleting a slotted order must free capacity: %v", err)
	}
}
