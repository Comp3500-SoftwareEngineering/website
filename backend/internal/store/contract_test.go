package store

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

func doc(name string) state.State {
	return state.State{ActiveID: "1", Builds: []state.Build{{ID: "1", Name: name, Parts: map[string]state.Part{"processors": {Slug: "ryzen-5-7600", Quantity: 1}}}}}
}

func mustGet(t *testing.T, m Store, user string) Doc {
	t.Helper()
	d, err := m.Get(context.Background(), user)
	if err != nil {
		t.Fatalf("get %s: %v", user, err)
	}
	return d
}

func mustPut(t *testing.T, m Store, user string, expected int64, name string) int64 {
	t.Helper()
	v, err := m.Put(context.Background(), user, expected, doc(name))
	if err != nil {
		t.Fatalf("put %s at %d: %v", user, expected, err)
	}
	return v
}

func contractEmptyThenVersions(t *testing.T, newStore func(*testing.T) Store) {
	ctx, m := context.Background(), newStore(t)
	d, err := m.Get(ctx, "u1")
	if err != nil || d.Version != 0 || d.State != nil {
		t.Fatalf("empty get: %+v %v", d, err)
	}
	v, err := m.Put(ctx, "u1", 0, doc("a"))
	if err != nil || v != 1 {
		t.Fatalf("first put: %d %v", v, err)
	}
	if _, err := m.Put(ctx, "u1", 0, doc("b")); !errors.Is(err, ErrConflict) {
		t.Fatalf("stale put must conflict, got %v", err)
	}
	v, err = m.Put(ctx, "u1", 1, doc("c"))
	if err != nil || v != 2 {
		t.Fatalf("second put: %d %v", v, err)
	}
	d = mustGet(t, m, "u1")
	if d.Version != 2 || d.State == nil || d.State.Builds[0].Name != "c" {
		t.Fatalf("get after puts: %+v", d)
	}
}

func contractUsersAreIsolated(t *testing.T, newStore func(*testing.T) Store) {
	ctx, m := context.Background(), newStore(t)
	if _, err := m.Put(ctx, "a", 0, doc("A")); err != nil {
		t.Fatal(err)
	}
	d := mustGet(t, m, "b")
	if d.State != nil || d.Version != 0 {
		t.Fatalf("user b must see nothing: %+v", d)
	}
	if _, err := m.Put(ctx, "b", 0, doc("B")); err != nil {
		t.Fatalf("user b starts at version 0 independently: %v", err)
	}
}

func contractNoAliasing(t *testing.T, newStore func(*testing.T) Store) {
	ctx, m := context.Background(), newStore(t)
	in := doc("a")
	if _, err := m.Put(ctx, "u", 0, in); err != nil {
		t.Fatal(err)
	}
	in.Builds[0].Name = "changed after put"
	in.Builds[0].Parts["memory"] = state.Part{Slug: "x", Quantity: 1}
	d := mustGet(t, m, "u")
	if d.State.Builds[0].Name != "a" || len(d.State.Builds[0].Parts) != 1 {
		t.Fatalf("store must keep its own copy: %+v", d.State)
	}
	d.State.Builds[0].Parts["cases"] = state.Part{Slug: "y", Quantity: 1}
	again := mustGet(t, m, "u")
	if len(again.State.Builds[0].Parts) != 1 {
		t.Fatal("mutating a returned doc must not change the store")
	}
}

func contractDeleteKeepsTheVersionCounting(t *testing.T, newStore func(*testing.T) Store) {
	ctx, m := context.Background(), newStore(t)
	mustPut(t, m, "u", 0, "a")
	if err := m.Delete(ctx, "u"); err != nil {
		t.Fatal(err)
	}
	if err := m.Delete(ctx, "never-existed"); err != nil {
		t.Fatalf("deleting nothing is not an error: %v", err)
	}
	if d := mustGet(t, m, "never-existed"); d.Version != 1 || d.State != nil {
		t.Fatalf("clearing before the first save must record version 1: %+v", d)
	}
	if _, err := m.Put(ctx, "never-existed", 0, doc("late first import")); !errors.Is(err, ErrConflict) {
		t.Fatalf("a first import that read before the clear must be refused: %v", err)
	}
	d := mustGet(t, m, "u")
	if d.State != nil || d.Version != 2 {
		t.Fatalf("after delete the state is gone but the version moves on: %+v", d)
	}
	for _, stale := range []int64{0, 1} {
		if _, err := m.Put(ctx, "u", stale, doc("stale writer")); !errors.Is(err, ErrConflict) {
			t.Fatalf("a writer holding version %d must not overwrite after a delete, got %v", stale, err)
		}
	}
	if err := m.Delete(ctx, "u"); err != nil {
		t.Fatal(err)
	}
	if d := mustGet(t, m, "u"); d.Version != 2 {
		t.Fatalf("deleting twice must not move the version again: %+v", d)
	}
	if v := mustPut(t, m, "u", 2, "again"); v != 3 {
		t.Fatalf("saving over the tombstone: version %d", v)
	}
	if d := mustGet(t, m, "u"); d.State == nil || d.State.Builds[0].Name != "again" {
		t.Fatalf("after recreate: %+v", d)
	}
}

func contractPutNeedsAnExistingVersion(t *testing.T, newStore func(*testing.T) Store) {
	ctx, m := context.Background(), newStore(t)
	if _, err := m.Put(ctx, "ghost", 5, doc("x")); !errors.Is(err, ErrConflict) {
		t.Fatalf("writing at a version nobody has must conflict, got %v", err)
	}
	if d := mustGet(t, m, "ghost"); d.Version != 0 || d.State != nil {
		t.Fatalf("a refused write must leave nothing behind: %+v", d)
	}
}

func contractConcurrentWritersOneWins(t *testing.T, newStore func(*testing.T) Store) {
	for _, start := range []int64{0, 1} {
		ctx, m := context.Background(), newStore(t)
		if start == 1 {
			if _, err := m.Put(ctx, "u", 0, doc("first")); err != nil {
				t.Fatal(err)
			}
		}
		const writers = 50
		var wins, conflicts atomic.Int32
		var wg sync.WaitGroup
		gate := make(chan struct{})
		for range writers {
			wg.Add(1)
			go func() {
				defer wg.Done()
				<-gate
				switch _, err := m.Put(ctx, "u", start, doc("w")); {
				case err == nil:
					wins.Add(1)
				case errors.Is(err, ErrConflict):
					conflicts.Add(1)
				default:
					t.Errorf("unexpected error: %v", err)
				}
			}()
		}
		close(gate)
		wg.Wait()
		if wins.Load() != 1 || conflicts.Load() != writers-1 {
			t.Fatalf("start %d: wins=%d conflicts=%d", start, wins.Load(), conflicts.Load())
		}
		if d := mustGet(t, m, "u"); d.Version != start+1 {
			t.Fatalf("start %d: version %d", start, d.Version)
		}
	}
}

func testContract(t *testing.T, newStore func(*testing.T) Store) {
	for name, run := range map[string]func(*testing.T, func(*testing.T) Store){
		"empty then versions":         contractEmptyThenVersions,
		"users are isolated":          contractUsersAreIsolated,
		"no aliasing":                 contractNoAliasing,
		"delete keeps counting":       contractDeleteKeepsTheVersionCounting,
		"put needs a real version":    contractPutNeedsAnExistingVersion,
		"concurrent writers one wins": contractConcurrentWritersOneWins,
	} {
		t.Run(name, func(t *testing.T) { run(t, newStore) })
	}
}
