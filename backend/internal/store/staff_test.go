package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"reflect"
	"testing"

	"go.mongodb.org/mongo-driver/v2/bson"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
)

func testStaffContract(t *testing.T, s StaffStore) {
	t.Helper()
	ctx := context.Background()
	seed, err := staff.Seed()
	if err != nil {
		t.Fatal(err)
	}
	if doc, err := s.GetStaff(ctx); err != nil || doc.Version != NoVersion || doc.Data != nil {
		t.Fatalf("empty store: %+v %v", doc, err)
	}
	if v, err := s.PutStaff(ctx, NoVersion, seed); err != nil || v != 1 {
		t.Fatalf("first write: %d %v", v, err)
	}
	if _, err := s.PutStaff(ctx, NoVersion, seed); !errors.Is(err, ErrConflict) {
		t.Fatalf("second insert: %v", err)
	}
	doc, err := s.GetStaff(ctx)
	if err != nil || doc.Version != 1 || !reflect.DeepEqual(*doc.Data, seed) {
		t.Fatalf("read back differs: %+v %v", doc, err)
	}
	changed := *doc.Data
	changed.Stock[0].OnHand += 5
	if v, err := s.PutStaff(ctx, 1, changed); err != nil || v != 2 {
		t.Fatalf("update: %d %v", v, err)
	}
	if _, err := s.PutStaff(ctx, 1, seed); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale update: %v", err)
	}
	if again, _ := s.GetStaff(ctx); again.Data.Stock[0].OnHand != changed.Stock[0].OnHand {
		t.Fatal("a refused write changed the data")
	}
}

func TestMemoryStaff(t *testing.T) { testStaffContract(t, NewMemory()) }

func TestMongoStaff(t *testing.T) {
	m := mongoFromEnv(t)
	raw := make([]byte, 8)
	rand.Read(raw)
	m.staffID = "test-" + hex.EncodeToString(raw)
	t.Cleanup(func() { _, _ = m.staff.DeleteOne(context.Background(), bson.D{{Key: "_id", Value: m.staffID}}) })
	testStaffContract(t, m)
}
