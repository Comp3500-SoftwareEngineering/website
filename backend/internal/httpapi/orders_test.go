package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"reflect"
	"strings"
	"sync"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type sampleData = staff.Data

type testOrders struct {
	mu     sync.Mutex
	values map[string]order.Order
}

func (s *testOrders) InsertOrder(_ context.Context, value order.Order) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.values[value.ID]; ok {
		return store.ErrConflict
	}
	if s.countOrders(value.UserID) >= order.MaxPerAccount {
		return store.ErrOrderLimit
	}
	s.values[value.ID] = value
	return nil
}

func (s *testOrders) GetOrder(_ context.Context, id, owner string) (order.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	value, ok := s.values[id]
	if !ok || value.UserID != owner {
		return order.Order{}, store.ErrOrderNotFound
	}
	return value, nil
}

func (s *testOrders) ListOrders(_ context.Context, owner string) ([]order.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	values := []order.Order{}
	for _, value := range s.values {
		if owner == "" || value.UserID == owner {
			values = append(values, value)
		}
	}
	return values, nil
}

func (s *testOrders) CountOrders(_ context.Context, owner string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.countOrders(owner), nil
}

func (s *testOrders) countOrders(owner string) int64 {
	var n int64
	for _, value := range s.values {
		if value.UserID == owner {
			n++
		}
	}
	return n
}

func (s *testOrders) UpdateOrderStatus(_ context.Context, id, from, to string) (order.Order, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	value, exists := s.values[id]
	if !exists {
		return order.Order{}, store.ErrOrderNotFound
	}
	if value.Status != from && value.Status != to {
		return order.Order{}, store.ErrConflict
	}
	value.Status = to
	s.values[id] = value
	return value, nil
}

func (s *testOrders) ClaimHold(_ context.Context, id string) ([]order.Selection, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	value, ok := s.values[id]
	if !ok || value.Status != order.Cancelled {
		return nil, nil
	}
	held := value.Held
	value.Held = nil
	s.values[id] = value
	return held, nil
}

func (s *testOrders) RestoreHold(_ context.Context, id string, held []order.Selection) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	value := s.values[id]
	value.Held = held
	s.values[id] = value
	return nil
}

func (s *testOrders) ClearHolds(context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, value := range s.values {
		value.Held = nil
		s.values[id] = value
	}
	return nil
}

func (s *testOrders) DeleteCancelledOrder(_ context.Context, id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	value, ok := s.values[id]
	switch {
	case !ok:
		return store.ErrOrderNotFound
	case value.Status != order.Cancelled:
		return store.ErrConflict
	}
	delete(s.values, id)
	return nil
}

func TestOrderWorkflow(t *testing.T) {
	db := &testOrders{values: make(map[string]order.Order)}
	mem := store.NewMemory()
	sample, err := staff.Seed()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := mem.PutStaff(t.Context(), store.NoVersion, sample); err != nil {
		t.Fatal(err)
	}
	e := setupWith(t, mem, func(s *Server) {
		s.Orders = db
		s.Staff = mem
		s.ProductsJSON = []byte(`{"products":[{"slug":"amd-ryzen-7-7800x3d","name":"AMD Ryzen 7 7800X3D","price":"HK$ 2,799"},{"slug":"ssd","name":"SSD","price":"HK$ 700"}]}`)
	})
	user := e.tokenWith("customer", "aal1", []map[string]any{{"method": "oauth"}})
	other := e.token("other")
	admin := e.adminToken("admin")
	googleAdmin := e.tokenClaims("admin", "aal1", []map[string]any{{"method": "oauth"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}})
	staff := e.tokenClaims("staff", "aal2", []map[string]any{{"method": "totp"}}, map[string]any{"app_metadata": map[string]any{"role": "staff"}})
	selfAssigned := e.tokenClaims("pretender", "aal2", []map[string]any{{"method": "totp"}}, map[string]any{"user_metadata": map[string]any{"role": "admin"}})
	headers := map[string]string{"Content-Type": "application/json", "Idempotency-Key": "new-order-for-tests"}
	body := `{"items":[{"slug":"ssd","quantity":1},{"slug":"amd-ryzen-7-7800x3d","quantity":2}]}`
	wantStatus := func(r resp, status int) {
		t.Helper()
		if r.status != status {
			t.Fatalf("got %d, want %d: %s", r.status, status, r.body)
		}
	}

	for _, tc := range []struct {
		name, body string
		status     int
	}{
		{"empty", `{"items":[]}`, http.StatusUnprocessableEntity},
		{"unknown product", `{"items":[{"slug":"missing","quantity":1}]}`, http.StatusUnprocessableEntity},
		{"zero quantity", `{"items":[{"slug":"ssd","quantity":0}]}`, http.StatusUnprocessableEntity},
		{"excess quantity", `{"items":[{"slug":"ssd","quantity":10}]}`, http.StatusUnprocessableEntity},
		{"fractional quantity", `{"items":[{"slug":"ssd","quantity":1.5}]}`, http.StatusBadRequest},
		{"duplicate product", `{"items":[{"slug":"ssd","quantity":1},{"slug":"ssd","quantity":1}]}`, http.StatusUnprocessableEntity},
		{"client price", `{"items":[{"slug":"ssd","quantity":1,"unitPrice":1}]}`, http.StatusBadRequest},
		{"client owner", `{"userId":"other","items":[{"slug":"ssd","quantity":1}]}`, http.StatusBadRequest},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := e.do("POST", "/v1/orders", user, tc.body, headers)
			if r.status != tc.status {
				t.Fatalf("got %d, want %d: %s", r.status, tc.status, r.body)
			}
		})
	}
	preflight := e.do("OPTIONS", "/v1/orders", "", "", map[string]string{
		"Origin": origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,idempotency-key,content-type",
	})
	wantStatus(preflight, http.StatusNoContent)
	if !strings.Contains(preflight.header.Get("Access-Control-Allow-Methods"), "POST") ||
		!strings.Contains(preflight.header.Get("Access-Control-Allow-Methods"), "PATCH") ||
		!strings.Contains(preflight.header.Get("Access-Control-Allow-Headers"), "Idempotency-Key") {
		t.Fatalf("order preflight: %+v", preflight.header)
	}
	wantStatus(e.do("POST", "/v1/orders", "", body, headers), http.StatusUnauthorized)
	wantStatus(e.do("GET", "/v1/orders", "not-a-token", "", nil), http.StatusUnauthorized)
	const staffPath = "/v1/staff/data"
	before := e.do("GET", staffPath, staff, "", nil)
	wantStatus(before, http.StatusOK)
	checkStaffData := func(action string, held int) {
		t.Helper()
		after := e.do("GET", staffPath, staff, "", nil)
		wantStatus(after, http.StatusOK)
		var was, now struct{ Data sampleData }
		if err := errors.Join(json.Unmarshal([]byte(before.body), &was), json.Unmarshal([]byte(after.body), &now)); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(was.Data.Orders, now.Data.Orders) {
			t.Fatalf("%s changed sample orders", action)
		}
		for i, item := range now.Data.Stock {
			want := was.Data.Stock[i].Reserved
			if item.Slug == "amd-ryzen-7-7800x3d" {
				want += held
			}
			if item.Reserved != want || item.OnHand != was.Data.Stock[i].OnHand {
				t.Fatalf("%s left %s with %d reserved of %d, want %d reserved", action, item.Slug, item.Reserved, item.OnHand, want)
			}
		}
	}
	r := e.do("POST", "/v1/orders", user, body, headers)
	wantStatus(r, http.StatusCreated)
	checkStaffData("placing a customer order", 2)
	var created order.Order
	if err := json.Unmarshal([]byte(r.body), &created); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(created.ID, "ORD-") || r.header.Get("Location") != "/v1/orders/"+created.ID ||
		created.UserID != "customer" || created.Total != 6298 || created.Status != order.Pending ||
		created.CreatedAt.IsZero() || len(created.Items) != 2 || created.Items[0].UnitPrice != 2799 {
		t.Fatalf("unexpected order: %+v", created)
	}
	permuted := `{"items":[{"slug":"amd-ryzen-7-7800x3d","quantity":2},{"slug":"ssd","quantity":1}]}`
	retry := e.do("POST", "/v1/orders", user, permuted, headers)
	wantStatus(retry, http.StatusOK)
	if retry.body != r.body {
		t.Fatalf("retry changed the stored order: %s", retry.body)
	}
	wantStatus(e.do("POST", "/v1/orders", user, `{"items":[{"slug":"ssd","quantity":2}]}`, headers), http.StatusConflict)

	path := "/v1/orders/" + created.ID
	wantStatus(e.do("GET", path, user, "", nil), http.StatusOK)
	wantStatus(e.do("GET", path, other, "", nil), http.StatusNotFound)
	for token, count := range map[string]int{user: 1, other: 0} {
		r := e.do("GET", "/v1/orders", token, "", nil)
		wantStatus(r, http.StatusOK)
		var listed struct{ Orders []order.Order }
		if err := json.Unmarshal([]byte(r.body), &listed); err != nil || listed.Orders == nil || len(listed.Orders) != count {
			t.Fatalf("wrong customer list: %s (%v)", r.body, err)
		}
	}
	adminPath := "/v1/admin/orders"
	statusPath := adminPath + "/" + created.ID + "/status"
	cancel := `{"status":"cancelled"}`
	otpAdmin := e.tokenClaims("admin", "aal1", []map[string]any{{"method": "otp"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}})
	for _, token := range []string{user, staff, selfAssigned} {
		wantStatus(e.do("GET", adminPath, token, "", nil), http.StatusForbidden)
		wantStatus(e.do("PATCH", statusPath, token, cancel, headers), http.StatusForbidden)
	}
	wantStatus(e.do("GET", adminPath, "", "", nil), http.StatusUnauthorized)
	wantStatus(e.do("GET", adminPath, otpAdmin, "", nil), http.StatusForbidden)
	wantStatus(e.do("PATCH", statusPath, otpAdmin, cancel, headers), http.StatusForbidden)
	wantStatus(e.do("GET", adminPath, googleAdmin, "", nil), http.StatusOK)
	r = e.do("GET", adminPath, admin, "", nil)
	wantStatus(r, http.StatusOK)
	if !strings.Contains(r.body, created.ID) {
		t.Fatalf("admin cannot see order: %s", r.body)
	}
	wantStatus(e.do("PATCH", statusPath, admin, `{"status":"reserved"}`, headers), http.StatusUnprocessableEntity)
	cancelled := e.do("PATCH", statusPath, googleAdmin, cancel, headers)
	wantStatus(cancelled, http.StatusOK)
	wantStatus(e.do("PATCH", statusPath, admin, cancel, headers), http.StatusOK)
	checkStaffData("cancelling a customer order", 0)
	wantStatus(e.do("DELETE", staffPath, staff, "", nil), http.StatusOK)
	afterReset := e.do("GET", path, user, "", nil)
	wantStatus(afterReset, http.StatusOK)
	if afterReset.body != cancelled.body || !strings.Contains(afterReset.body, `"status":"cancelled"`) {
		t.Fatalf("resetting sample data changed the cancelled customer order: %s", afterReset.body)
	}
	second := e.do("POST", "/v1/orders", other, body, headers)
	wantStatus(second, http.StatusCreated)
	var another order.Order
	if err := json.Unmarshal([]byte(second.body), &another); err != nil || another.ID == created.ID || another.UserID != "other" {
		t.Fatalf("order keys must be scoped to each account: %s (%v)", second.body, err)
	}
	listed := e.do("GET", adminPath, admin, "", nil)
	wantStatus(listed, http.StatusOK)
	if !strings.Contains(listed.body, created.ID) || !strings.Contains(listed.body, another.ID) {
		t.Fatalf("admin list should include both accounts' orders: %s", listed.body)
	}

}

func TestOrderLimitPerAccount(t *testing.T) {
	db := &testOrders{values: make(map[string]order.Order)}
	e := setupWith(t, store.NewMemory(), func(s *Server) {
		s.Orders = db
		s.ProductsJSON = []byte(`{"products":[{"slug":"ssd","name":"SSD","price":"HK$ 700"}]}`)
	})
	user, other := e.token("customer"), e.token("other")
	body := `{"items":[{"slug":"ssd","quantity":1}]}`
	place := func(token string, n int) resp {
		return e.do("POST", "/v1/orders", token, body, map[string]string{"Content-Type": "application/json", "Idempotency-Key": fmt.Sprintf("order-number-%08d", n)})
	}
	for n := range 50 {
		if r := place(user, n); r.status != http.StatusCreated {
			t.Fatalf("order %d: got %d: %s", n, r.status, r.body)
		}
	}
	if r := place(user, 50); r.status != http.StatusConflict || !strings.Contains(r.body, `"order_limit"`) {
		t.Fatalf("the 51st order must be refused: %d %s", r.status, r.body)
	}
	if r := place(user, 0); r.status != http.StatusOK {
		t.Fatalf("retrying an accepted order must still work at the limit: %d %s", r.status, r.body)
	}
	if r := place(other, 0); r.status != http.StatusCreated {
		t.Fatalf("the limit is per account: %d %s", r.status, r.body)
	}
}
