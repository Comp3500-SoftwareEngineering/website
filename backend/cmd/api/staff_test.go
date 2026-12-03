package main

import (
	"io"
	"log/slog"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func TestSeedStaffLoadsOnceAndKeepsLaterChanges(t *testing.T) {
	mem := store.NewMemory()
	quiet := slog.New(slog.NewTextHandler(io.Discard, nil))
	if err := seedStaff(t.Context(), mem, quiet); err != nil {
		t.Fatal(err)
	}
	doc, err := mem.GetStaff(t.Context())
	if err != nil || doc.Version != 1 || len(doc.Data.Orders) != 3 {
		t.Fatalf("%+v %v", doc, err)
	}
	doc.Data.Stock[0].OnHand += 3
	if _, err := mem.PutStaff(t.Context(), 1, *doc.Data); err != nil {
		t.Fatal(err)
	}
	if err := seedStaff(t.Context(), mem, quiet); err != nil {
		t.Fatal(err)
	}
	if again, _ := mem.GetStaff(t.Context()); again.Version != 2 || again.Data.Stock[0].OnHand != doc.Data.Stock[0].OnHand {
		t.Fatal("a restart overwrote saved changes")
	}
}
