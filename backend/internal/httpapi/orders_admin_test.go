package httpapi

import (
	"net/http"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func TestAdministratorsCannotPlaceOrders(t *testing.T) {
	db := &testOrders{values: make(map[string]order.Order)}
	e := setupWith(t, store.NewMemory(), func(s *Server) {
		s.Orders = db
		s.ProductsJSON = []byte(`{"products":[{"slug":"ssd","name":"SSD","price":"HK$ 700"}]}`)
	})
	google := e.tokenClaims("admin", "aal1", []map[string]any{{"method": "oauth"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}})
	for name, token := range map[string]string{"two-factor admin": e.adminToken("admin"), "Google admin": google} {
		r := e.do("POST", "/v1/orders", token, `{"items":[{"slug":"ssd","quantity":1}]}`, map[string]string{"Content-Type": "application/json", "Idempotency-Key": "admin-order-000001"})
		if r.status != http.StatusForbidden {
			t.Errorf("%s: status %d, want 403", name, r.status)
		}
	}
	if len(db.values) != 0 {
		t.Errorf("%d orders stored, want none", len(db.values))
	}
}
