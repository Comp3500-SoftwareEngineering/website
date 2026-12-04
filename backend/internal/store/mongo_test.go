package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path"
	"strings"
	"sync"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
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
		"credentials on a remote host":  "mongodb://app:secret@example.com:27017/app",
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

func testProduct(t *testing.T) (string, product.Product) {
	t.Helper()
	raw := make([]byte, 4)
	rand.Read(raw)
	name := "ZZ Test " + hex.EncodeToString(raw) + " Box"
	return product.Slug(name), product.Product{
		Category: "cases", Code: "CASE / TEST", Kind: "case", Name: name, Price: "HK$ 999", Spec: "test only",
		Specifications: [][]string{{"Label", "Value"}}, Image: "/images/products/zz-test.webp", Latest: true,
		Match: &product.Match{FormFactor: "ATX"},
	}
}

func TestMongoProductWrites(t *testing.T) {
	m := mongoFromEnv(t)
	ctx := context.Background()
	slug, p := testProduct(t)
	t.Cleanup(func() { _, _ = m.DeleteProduct(context.Background(), slug) })

	before, err := m.LoadProducts(ctx)
	if err != nil {
		t.Skipf("no seeded catalogue in the test database: %v", err)
	}
	listed := func(loaded Products) (int, map[string]any) {
		var body struct {
			Products []map[string]any `json:"products"`
		}
		if err := json.Unmarshal(loaded.JSON, &body); err != nil {
			t.Fatal(err)
		}
		for i, item := range body.Products {
			if item["slug"] == slug {
				return i, item
			}
		}
		return -1, nil
	}
	if n, err := m.CountProducts(ctx); err != nil || n != countProducts(t, before) {
		t.Fatalf("CountProducts = %d (%v), the catalogue lists %d", n, err, countProducts(t, before))
	}
	if at, _ := listed(before); at != -1 {
		t.Fatal("the test product must not exist yet")
	}

	if created, err := m.PutProduct(ctx, slug, p, ProductCreate); err != nil || !created {
		t.Fatalf("first write: created=%v %v", created, err)
	}
	loaded, err := m.LoadProducts(ctx)
	if err != nil {
		t.Fatal(err)
	}
	at, item := listed(loaded)
	if at == -1 || !loaded.Catalogue.Has("cases", slug) {
		t.Fatalf("a written product is served and valid in builds (at %d)", at)
	}
	if at != countProducts(t, loaded)-1 {
		t.Fatalf("a new product goes last, got position %d of %d", at, countProducts(t, loaded))
	}
	if item["price"] != "HK$ 999" || item["image"] == nil || item["_id"] != nil || item["order"] != nil {
		t.Fatalf("stored shape: %v", item)
	}

	p.Price, p.Image, p.Latest = "HK$ 1,111", "", false
	if _, err := m.PutProduct(ctx, slug, p, ProductCreate); !errors.Is(err, ErrProductPrecondition) {
		t.Fatalf("create must not replace an existing product: %v", err)
	}
	if created, err := m.PutProduct(ctx, slug, p, ProductReplace); err != nil || created {
		t.Fatalf("a second write replaces: created=%v %v", created, err)
	}
	loaded, _ = m.LoadProducts(ctx)
	again, item := listed(loaded)
	if again != at {
		t.Fatalf("a replaced product keeps its place: %d then %d", at, again)
	}
	if item["price"] != "HK$ 1,111" || item["image"] != nil || item["latest"] != nil {
		t.Fatalf("a replace drops the fields that are no longer sent: %v", item)
	}

	if deleted, err := m.DeleteProduct(ctx, slug); err != nil || !deleted {
		t.Fatalf("delete: %v %v", deleted, err)
	}
	if _, err := m.PutProduct(ctx, slug, p, ProductReplace); !errors.Is(err, ErrProductPrecondition) {
		t.Fatalf("replace must not recreate a deleted product: %v", err)
	}
	if deleted, err := m.DeleteProduct(ctx, slug); err != nil || deleted {
		t.Fatalf("deleting twice reports nothing deleted: %v %v", deleted, err)
	}
	loaded, _ = m.LoadProducts(ctx)
	if gone, _ := listed(loaded); gone != -1 || loaded.Catalogue.Has("cases", slug) {
		t.Fatal("a deleted product is gone")
	}
	after := countProducts(t, loaded)
	if after != countProducts(t, before) {
		t.Fatalf("the real catalogue is back to %d products, was %d", after, countProducts(t, before))
	}
}

func countProducts(t *testing.T, p Products) int {
	t.Helper()
	var body struct {
		Products []json.RawMessage `json:"products"`
	}
	if err := json.Unmarshal(p.JSON, &body); err != nil {
		t.Fatal(err)
	}
	return len(body.Products)
}

func TestMongoProductMediaLifecycle(t *testing.T) {
	db := mongoFromEnv(t)
	ctx := context.Background()
	slug, p := testProduct(t)
	otherSlug, other := testProduct(t)
	t.Cleanup(func() { _, _ = db.DeleteProduct(ctx, slug); _, _ = db.DeleteProduct(ctx, otherSlug) })
	if _, err := db.LoadProducts(ctx); err != nil {
		t.Skip("needs seeded catalogue")
	}
	imgA := "/images/products/upload-" + strings.Repeat("a", 64) + ".png"
	imgB := "/images/products/upload-" + strings.Repeat("b", 64) + ".png"
	p.Image, other.Image = imgA, imgA
	if _, err := db.PutProductMedia(ctx, slug, p, ProductCreate, []byte("A"), nil); err != nil {
		t.Fatal(err)
	}
	if _, err := db.PutProductMedia(ctx, otherSlug, other, ProductCreate, []byte("A"), nil); err != nil {
		t.Fatal(err)
	}
	fresh := mongoFromEnv(t)
	check := func(slug, image, want string) {
		t.Helper()
		got, err := fresh.GetProductMedia(ctx, slug, path.Base(image))
		if err != nil || string(got) != want {
			t.Fatalf("%s: got %q, want %q (%v)", slug, got, want, err)
		}
	}
	if _, err := fresh.PutProduct(ctx, slug, p, ProductReplace); err != nil {
		t.Fatal(err)
	}
	check(slug, imgA, "A")
	stale := ""
	p.Image = imgB
	if _, err := fresh.PutProductMedia(ctx, slug, p, ProductReplace, []byte("B"), &stale); !errors.Is(err, ErrProductPrecondition) {
		t.Fatalf("stale replacement: %v", err)
	}
	check(slug, imgA, "A")
	if _, err := fresh.PutProductMedia(ctx, slug, p, ProductReplace, []byte("B"), &imgA); err != nil {
		t.Fatal(err)
	}
	check(slug, imgA, "")
	check(slug, imgB, "B")
	check(otherSlug, imgA, "A")
	type outcome struct {
		name string
		err  error
	}
	results := make(chan outcome, 2)
	for _, char := range []string{"c", "d"} {
		go func() {
			next := p
			next.Image = "/images/products/upload-" + strings.Repeat(char, 64) + ".png"
			_, err := fresh.PutProductMedia(ctx, slug, next, ProductReplace, []byte("winner"), &imgB)
			results <- outcome{next.Image, err}
		}()
	}
	first, second := <-results, <-results
	if first.err != nil {
		first, second = second, first
	}
	if first.err != nil || !errors.Is(second.err, ErrProductPrecondition) {
		t.Fatalf("exactly one competing image edit should win: %v / %v", first.err, second.err)
	}
	check(slug, first.name, "winner")
	check(slug, second.name, "")
	p.Image = ""
	if _, err := fresh.PutProductMedia(ctx, slug, p, ProductReplace, nil, &first.name); err != nil {
		t.Fatal(err)
	}
	check(slug, first.name, "")
	if _, err := db.DeleteProduct(ctx, otherSlug); err != nil {
		t.Fatal(err)
	}
	check(otherSlug, imgA, "")
}
