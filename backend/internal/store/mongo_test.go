package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"sync"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

type scoped struct {
	Store
	prefix string
	mu     sync.Mutex
	used   map[string]struct{}
}

func (s *scoped) id(user string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.used[s.prefix+user] = struct{}{}
	return s.prefix + user
}

func (s *scoped) Get(ctx context.Context, user string) (Doc, error) {
	return s.Store.Get(ctx, s.id(user))
}
func (s *scoped) Put(ctx context.Context, user string, expected int64, st state.State) (int64, error) {
	return s.Store.Put(ctx, s.id(user), expected, st)
}
func (s *scoped) Delete(ctx context.Context, user string) error {
	return s.Store.Delete(ctx, s.id(user))
}

func mongoFromEnv(t *testing.T) *Mongo {
	t.Helper()
	uri, database := os.Getenv("MONGO_TEST_URI"), os.Getenv("MONGO_TEST_DB")
	if uri == "" || database == "" {
		t.Skip("set MONGO_TEST_URI and MONGO_TEST_DB to run the MongoDB tests (see deploy/README.md)")
	}
	m, err := NewMongo(context.Background(), uri, database)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = m.Close(context.Background()) })
	return m
}

func scopedMongo(t *testing.T) *scoped {
	t.Helper()
	m := mongoFromEnv(t)
	raw := make([]byte, 8)
	rand.Read(raw)
	s := &scoped{Store: m, prefix: "test-" + hex.EncodeToString(raw) + "-", used: map[string]struct{}{}}
	t.Cleanup(func() {
		for id := range s.used {
			_ = m.Delete(context.Background(), id)
		}
	})
	return s
}

func TestMongo(t *testing.T) {
	testContract(t, func(t *testing.T) Store { return scopedMongo(t) })
}

func TestMongoSurvivesANewConnection(t *testing.T) {
	first := scopedMongo(t)
	if _, err := first.Put(context.Background(), "u", 0, doc("kept")); err != nil {
		t.Fatal(err)
	}
	second := &scoped{Store: mongoFromEnv(t), prefix: first.prefix, used: map[string]struct{}{}}
	d, err := second.Get(context.Background(), "u")
	if err != nil || d.Version != 1 || d.State == nil || d.State.Builds[0].Name != "kept" {
		t.Fatalf("%+v %v", d, err)
	}
	if d.State.Builds[0].Parts["processors"].Slug != "ryzen-5-7600" {
		t.Fatalf("parts did not round-trip: %+v", d.State.Builds[0].Parts)
	}
}

func TestMongoRejectsUnsafeConnectionStrings(t *testing.T) {
	for name, uri := range map[string]string{
		"remote host without credentials":  "mongodb://db.example.com:27017/app",
		"service name without credentials": "mongodb://mongo:27017/app",
		"not a mongodb uri":                "http://localhost:27017",
		"empty":                            "",
	} {
		if err := requireCredentials(uri); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	for name, uri := range map[string]string{
		"credentials on a remote host":  "mongodb://app:secret@db.example.com:27017/app",
		"localhost without credentials": "mongodb://localhost:27017/app",
		"credentials on a service name": "mongodb://app:secret@mongo:27017/app",
	} {
		if err := requireCredentials(uri); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestLoadProductsFromSeededCollections(t *testing.T) {
	m := mongoFromEnv(t)
	got, err := m.LoadProducts(context.Background())
	if err != nil {
		t.Skipf("no seeded catalogue in the test database: %v", err)
	}
	if !got.Catalogue.Has("processors", "ryzen-5-7600") {
		t.Error("the seeded catalogue must contain ryzen-5-7600")
	}
	var body struct {
		Products []map[string]any `json:"products"`
	}
	if err := json.Unmarshal(got.JSON, &body); err != nil || len(body.Products) == 0 || body.Products[0]["slug"] == nil || body.Products[0]["_id"] != nil {
		t.Fatalf("products must carry slug and no _id: %v", err)
	}
}

func TestMongoPing(t *testing.T) {
	m := mongoFromEnv(t)
	if err := m.Ping(context.Background()); err != nil {
		t.Fatalf("a reachable database answers ping: %v", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := m.Ping(ctx); err == nil {
		t.Fatal("a cancelled context must fail the ping")
	}
}
