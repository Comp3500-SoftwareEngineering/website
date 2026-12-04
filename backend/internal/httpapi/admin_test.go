package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type fakeProducts struct {
	mu       sync.Mutex
	order    []string
	items    map[string]product.Product
	failLoad bool
	failPut  bool
}

func newFakeProducts() *fakeProducts {
	f := &fakeProducts{items: map[string]product.Product{}}
	f.items["ryzen-5-7600"] = product.Product{Category: "processors", Code: "CPU", Kind: "cpu", Name: "Ryzen 5 7600", Price: "HK$ 1,399", Spec: "s", Specifications: [][]string{{"a", "b"}}}
	f.items["h6-flow"] = product.Product{Category: "cases", Code: "CASE", Kind: "case", Name: "H6 Flow", Price: "HK$ 999", Spec: "s", Specifications: [][]string{{"a", "b"}}}
	f.order = []string{"ryzen-5-7600", "h6-flow"}
	return f
}

func (f *fakeProducts) PutProduct(ctx context.Context, slug string, p product.Product, mode store.ProductWriteMode) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if f.failPut {
		return false, errors.New("disk on fire")
	}
	_, exists := f.items[slug]
	if (exists && mode == store.ProductCreate) || (!exists && mode == store.ProductReplace) {
		return false, store.ErrProductPrecondition
	}
	f.items[slug] = p
	if !exists {
		f.order = append(f.order, slug)
	}
	return !exists, nil
}

func (f *fakeProducts) CountProducts(ctx context.Context) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return 0, err
	}
	return len(f.items), nil
}

func (f *fakeProducts) DeleteProduct(ctx context.Context, slug string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if _, exists := f.items[slug]; !exists {
		return false, nil
	}
	delete(f.items, slug)
	for i, s := range f.order {
		if s == slug {
			f.order = append(f.order[:i], f.order[i+1:]...)
			break
		}
	}
	return true, nil
}

func (f *fakeProducts) LoadProducts(ctx context.Context) (store.Products, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return store.Products{}, err
	}
	if f.failLoad {
		return store.Products{}, errors.New("cannot read the catalogue")
	}
	var pairs []catalogue.Pair
	var listed []product.Product
	for _, slug := range f.order {
		p := f.items[slug]
		pairs = append(pairs, catalogue.Pair{Slot: p.Category, Slug: slug})
		p.Slug = slug
		listed = append(listed, p)
	}
	cat, err := catalogue.FromPairs([]string{"processors", "graphics", "motherboards", "memory", "storage", "power", "cases", "cooling"}, pairs)
	if err != nil {
		return store.Products{}, err
	}
	body, _ := json.Marshal(map[string]any{"products": listed})
	return store.Products{JSON: body, Catalogue: cat}, nil
}

func adminEnv(t *testing.T) (*env, *fakeProducts) {
	t.Helper()
	fake := newFakeProducts()
	loaded, _ := fake.LoadProducts(context.Background())
	e := setupWith(t, store.NewMemory(), func(s *Server) {
		s.Products, s.Catalogue, s.ProductsJSON = fake, loaded.Catalogue, loaded.JSON
	})
	return e, fake
}

const testBox = `{"category":"cases","code":"CASE / TEST","kind":"case","name":"Test Box","price":"HK$ 999","spec":"a box","specifications":[["Size","Mid tower"]],"match":{"supportedFormFactors":["ATX","mATX"]}}`

func (e *env) putProduct(token, slug, body string) resp {
	return e.do("PUT", "/v1/admin/products/"+slug, token, body, map[string]string{"Content-Type": "application/json"})
}

func buildWith(slot, slug string) string {
	return `{"state":{"activeId":"1","builds":[{"id":"1","name":"B","parts":{"` + slot + `":{"slug":"` + slug + `","quantity":1}}}]}}`
}

func listedProduct(t *testing.T, e *env, slug string) map[string]any {
	t.Helper()
	var body struct {
		Products []map[string]any `json:"products"`
	}
	if err := json.Unmarshal([]byte(e.do("GET", "/v1/products", "", "", nil).body), &body); err != nil {
		t.Fatal(err)
	}
	for _, item := range body.Products {
		if item["slug"] == slug {
			return item
		}
	}
	return nil
}

func TestAdminRoutesNeedAnAdminWithASecondFactor(t *testing.T) {
	e, fake := adminEnv(t)
	tests := []struct {
		name   string
		token  string
		status int
		code   string
	}{
		{"nobody signed in", "", 401, "unauthorized"},
		{"an ordinary user with a second factor", e.token("user"), 403, "forbidden"},
		{"staff with a second factor", e.tokenClaims("staff", "aal2", []map[string]any{{"method": "totp"}}, map[string]any{"app_metadata": map[string]any{"role": "staff"}}), 403, "forbidden"},
		{"an admin who signed in with Google only", e.tokenClaims("g", "aal1", []map[string]any{{"method": "oauth"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}}), 403, "forbidden"},
		{"an admin who has not finished the second factor", e.tokenClaims("a", "aal1", []map[string]any{{"method": "otp"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}}), 403, "mfa_required"},
		{"a user who put admin in user_metadata", e.tokenClaims("u", "aal2", []map[string]any{{"method": "totp"}}, map[string]any{"user_metadata": map[string]any{"role": "admin"}}), 403, "forbidden"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for _, r := range []resp{e.putProduct(tt.token, "test-box", testBox), e.do("DELETE", "/v1/admin/products/h6-flow", tt.token, "", nil)} {
				if r.status != tt.status || errCode(t, r) != tt.code {
					t.Fatalf("%d %s: %+v", tt.status, tt.code, r)
				}
			}
		})
	}
	if len(fake.items) != 2 {
		t.Fatalf("a refused request must change nothing, the catalogue has %d products", len(fake.items))
	}
	if r := e.putProduct(e.adminToken("admin"), "test-box", testBox); r.status != 201 {
		t.Fatalf("a real admin is accepted: %+v", r)
	}
}

func TestAdminCreatesUpdatesAndDeletesAProductAndTheChangeIsLiveAtOnce(t *testing.T) {
	e, _ := adminEnv(t)
	admin, user := e.adminToken("admin"), e.token("user")

	if r := e.do("PUT", "/v1/state", user, buildWith("cases", "test-box"), map[string]string{"If-Match": `"0"`, "Content-Type": "application/json"}); r.status != 422 {
		t.Fatalf("setup: a product that does not exist yet cannot be in a build: %+v", r)
	}
	r := e.putProduct(admin, "test-box", testBox)
	if r.status != 201 || !strings.Contains(r.body, `"created":true`) || !strings.Contains(r.body, `"slug":"test-box"`) {
		t.Fatalf("create: %+v", r)
	}
	if r := e.do("GET", "/v1/products", "", "", nil); !strings.Contains(r.body, `"slug":"test-box"`) || !strings.Contains(r.body, `"Test Box"`) {
		t.Fatalf("the public list shows it at once: %s", r.body)
	}
	if r := e.do("PUT", "/v1/state", user, buildWith("cases", "test-box"), map[string]string{"If-Match": `"0"`, "Content-Type": "application/json"}); r.status != 200 {
		t.Fatalf("builds may use the new product at once: %+v", r)
	}

	changed := strings.Replace(testBox, "HK$ 999", "HK$ 1,111", 1)
	if r := e.putProduct(admin, "test-box", changed); r.status != 200 || !strings.Contains(r.body, `"created":false`) {
		t.Fatalf("update: %+v", r)
	}
	if item := listedProduct(t, e, "test-box"); item["price"] != "HK$ 1,111" {
		t.Fatalf("the update is live: %v", item)
	}

	for i := 0; i < 2; i++ {
		if r := e.do("DELETE", "/v1/admin/products/test-box", admin, "", nil); r.status != 204 {
			t.Fatalf("delete #%d: %+v", i, r)
		}
	}
	if r := e.do("GET", "/v1/products", "", "", nil); strings.Contains(r.body, "test-box") {
		t.Fatalf("the deletion is live: %s", r.body)
	}
	if r := e.do("PUT", "/v1/state", user, buildWith("cases", "test-box"), map[string]string{"If-Match": `"1"`, "Content-Type": "application/json"}); r.status != 422 {
		t.Fatalf("builds can no longer use a deleted product: %+v", r)
	}
}

func TestAdminProductWritePreconditions(t *testing.T) {
	e, _ := adminEnv(t)
	admin := e.adminToken("admin")
	put := func(header, body string) resp {
		return e.do("PUT", "/v1/admin/products/test-box", admin, body,
			map[string]string{header: "*", "Content-Type": "application/json"})
	}
	if r := put("If-Match", testBox); r.status != 412 {
		t.Fatalf("replacing a missing product: %+v", r)
	}
	if r := put("If-None-Match", testBox); r.status != 201 {
		t.Fatalf("creating a new product: %+v", r)
	}
	changed := strings.Replace(testBox, "HK$ 999", "HK$ 1,111", 1)
	if r := put("If-None-Match", changed); r.status != 412 {
		t.Fatalf("creating an existing product: %+v", r)
	}
	if item := listedProduct(t, e, "test-box"); item["price"] != "HK$ 999" {
		t.Fatalf("the duplicate changed the stored product: %v", item)
	}
	if r := put("If-Match", changed); r.status != 200 {
		t.Fatalf("replacing an existing product: %+v", r)
	}
}

func TestAdminProductBodiesAreChecked(t *testing.T) {
	e, fake := adminEnv(t)
	admin := e.adminToken("admin")
	tests := []struct {
		name   string
		slug   string
		body   string
		status int
		code   string
		want   string
	}{
		{"an unknown field", "test-box", strings.Replace(testBox, `"spec"`, `"extra":1,"spec"`, 1), 400, "invalid_request", ""},
		{"not json", "test-box", `name=Test`, 400, "invalid_request", ""},
		{"empty body", "test-box", ``, 400, "invalid_request", ""},
		{"two objects", "test-box", testBox + testBox, 400, "invalid_request", ""},
		{"a slug that is not the name's", "other-name", testBox, 422, "invalid_request", "slug"},
		{"a price with a decimal", "test-box", strings.Replace(testBox, "HK$ 999", "HK$ 9.99", 1), 422, "invalid_request", "price"},
		{"a category that does not exist", "test-box", strings.Replace(testBox, `"cases"`, `"monitors"`, 1), 422, "invalid_request", "category"},
		{"an image outside the folder", "test-box", strings.Replace(testBox, `"spec"`, `"image":"/etc/passwd","spec"`, 1), 422, "invalid_request", "image"},
		{"a slug with capitals", "Test-Box", testBox, 422, "invalid_request", "slug"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := e.putProduct(admin, tt.slug, tt.body)
			if r.status != tt.status || errCode(t, r) != tt.code || !strings.Contains(r.body, tt.want) {
				t.Fatalf("want %d %s mentioning %q, got %+v", tt.status, tt.code, tt.want, r)
			}
		})
	}
	if r := e.do("PUT", "/v1/admin/products/test-box", admin, testBox, map[string]string{"Content-Type": "text/plain"}); r.status != 415 {
		t.Errorf("content type: %+v", r)
	}
	big := strings.Replace(testBox, `"a box"`, `"`+strings.Repeat("a", product.MaxBodyBytes)+`"`, 1)
	if r := e.putProduct(admin, "test-box", big); r.status != 413 || errCode(t, r) != "payload_too_large" {
		t.Errorf("oversize: %d", r.status)
	}
	if len(fake.items) != 2 {
		t.Fatalf("no refused body may reach the store, it has %d products", len(fake.items))
	}
	if r := e.do("DELETE", "/v1/admin/products/"+strings.Repeat("a", 200), admin, "", nil); r.status != 400 {
		t.Errorf("a very long slug in the path: %+v", r)
	}
	if r := e.do("DELETE", "/v1/admin/products/Not_A_Slug", admin, "", nil); r.status != 400 {
		t.Errorf("a malformed slug in the path: %+v", r)
	}
	if r := e.do("PATCH", "/v1/admin/products/test-box", admin, testBox, nil); r.status != 405 || errCode(t, r) != "method_not_allowed" {
		t.Errorf("other methods: %+v", r)
	}
}

func TestTheLastProductCannotBeDeleted(t *testing.T) {
	e, fake := adminEnv(t)
	admin := e.adminToken("admin")
	if r := e.do("DELETE", "/v1/admin/products/h6-flow", admin, "", nil); r.status != 204 {
		t.Fatalf("%+v", r)
	}
	if r := e.do("DELETE", "/v1/admin/products/ryzen-5-7600", admin, "", nil); r.status != 409 || errCode(t, r) != "conflict" {
		t.Fatalf("deleting the only product would leave an empty catalogue, which the API refuses to start with: %+v", r)
	}
	if len(fake.items) != 1 {
		t.Fatalf("the last product is still there: %d", len(fake.items))
	}
}

func TestAdminRoutesDoNotExistWithoutAProductStore(t *testing.T) {
	e := setup(t, store.NewMemory())
	if r := e.putProduct(e.adminToken("admin"), "test-box", testBox); r.status != 404 || errCode(t, r) != "not_found" {
		t.Fatalf("%+v", r)
	}
}

func TestAdminWritesAreLoggedWithWhoDidIt(t *testing.T) {
	e, _ := adminEnv(t)
	admin := e.adminToken("admin-user-7")
	e.putProduct(admin, "test-box", testBox)
	e.do("DELETE", "/v1/admin/products/test-box", admin, "", nil)
	logs := e.logs.String()
	for _, want := range []string{`msg="product saved"`, `msg="product deleted"`, "slug=test-box", "admin=admin-user-7", "request_id="} {
		if !strings.Contains(logs, want) {
			t.Errorf("the log must contain %q:\n%s", want, logs)
		}
	}
}

func TestStorageFailuresAreGenericAndNothingChangesSilently(t *testing.T) {
	e, fake := adminEnv(t)
	admin := e.adminToken("admin")
	fake.failPut = true
	if r := e.putProduct(admin, "test-box", testBox); r.status != 500 || errCode(t, r) != "internal" || strings.Contains(r.body, "disk on fire") {
		t.Fatalf("a failed write is a generic 500: %+v", r)
	}
	fake.failPut, fake.failLoad = false, true
	if r := e.putProduct(admin, "test-box", testBox); r.status != 500 || errCode(t, r) != "internal" || strings.Contains(r.body, "cannot read") {
		t.Fatalf("a write that cannot be reloaded is a generic 500: %+v", r)
	}
	if !strings.Contains(e.logs.String(), "cannot read the catalogue") {
		t.Fatalf("the cause is logged: %s", e.logs.String())
	}
	fake.failLoad = false
	if r := e.do("GET", "/v1/products", "", "", nil); strings.Contains(r.body, "test-box") {
		t.Fatalf("a catalogue that could not be reloaded keeps serving the old one: %s", r.body)
	}
}

func TestAWriteSurvivesTheClientHangingUp(t *testing.T) {
	var srv *Server
	e, fake := adminEnv(t)
	_ = e
	loaded, _ := fake.LoadProducts(context.Background())
	e2 := setupWith(t, store.NewMemory(), func(s *Server) {
		s.Products, s.Catalogue, s.ProductsJSON = fake, loaded.Catalogue, loaded.JSON
		srv = s
	})
	handler := srv.Handler()
	gone, hangUp := context.WithCancel(context.Background())
	hangUp()
	req := httptest.NewRequest("PUT", "/v1/admin/products/test-box", strings.NewReader(testBox)).WithContext(gone)
	req.Header.Set("Authorization", "Bearer "+e2.adminToken("admin"))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if rec.Code != 201 {
		t.Fatalf("a request whose client has gone is still carried out, got %d %s", rec.Code, rec.Body)
	}
	if !srv.snapshot().catalogue.HasProduct("test-box") || !strings.Contains(string(srv.snapshot().json), "test-box") {
		t.Fatal("the database and the served catalogue must agree after the write")
	}
	if _, saved := fake.items["test-box"]; !saved {
		t.Fatal("the product was written")
	}
}

func TestTheLastProductRuleLooksAtTheDatabaseNotAnOldCopy(t *testing.T) {
	e, fake := adminEnv(t)
	admin := e.adminToken("admin")
	fake.DeleteProduct(context.Background(), "h6-flow")
	if r := e.do("DELETE", "/v1/admin/products/ryzen-5-7600", admin, "", nil); r.status != 409 || errCode(t, r) != "conflict" {
		t.Fatalf("another process removed a product, so the served copy still lists two, but only one is left: %+v", r)
	}
	if len(fake.items) != 1 {
		t.Fatalf("the last product must still be there: %d", len(fake.items))
	}
}
