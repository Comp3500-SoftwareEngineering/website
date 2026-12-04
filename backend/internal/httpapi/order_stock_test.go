package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

const tracked = "samsung-990-pro-2-tb"

func TestOrderStockAcceptAndDelete(t *testing.T) {
	db := &testOrders{values: make(map[string]order.Order)}
	stocks := store.NewMemory()
	seed, err := staff.Seed()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := stocks.PutStaff(context.Background(), store.NoVersion, seed); err != nil {
		t.Fatal(err)
	}
	e := setupWith(t, store.NewMemory(), func(s *Server) {
		s.Orders, s.Staff = db, stocks
		s.ProductsJSON = []byte(`{"products":[{"slug":"` + tracked + `","name":"SSD","price":"HK$ 700"},{"slug":"ryzen-5-7600","name":"CPU","price":"HK$ 1,399"}]}`)
	})
	admin := e.adminToken("admin")
	reserved := func() int {
		t.Helper()
		doc, err := stocks.GetStaff(context.Background())
		if err != nil {
			t.Fatal(err)
		}
		if err := staff.Validate(*doc.Data); err != nil {
			t.Fatalf("staff data became invalid: %v", err)
		}
		for _, item := range doc.Data.Stock {
			if item.Slug == tracked {
				return item.Reserved
			}
		}
		t.Fatal("tracked product is missing")
		return 0
	}
	n := 0
	place := func(items string) resp {
		n++
		return e.do("POST", "/v1/orders", e.token("customer"), `{"items":[`+items+`]}`, map[string]string{"Content-Type": "application/json", "Idempotency-Key": fmt.Sprintf("stock-order-%08d", n)})
	}
	placed := func(items string) order.Order {
		t.Helper()
		r := place(items)
		var value order.Order
		if err := json.Unmarshal([]byte(r.body), &value); r.status != http.StatusCreated || err != nil {
			t.Fatalf("place %s: %d %s", items, r.status, r.body)
		}
		if strings.Contains(r.body, "held") {
			t.Fatalf("the reservation record leaked to the client: %s", r.body)
		}
		return value
	}
	check := func(what string, got, want int) {
		t.Helper()
		if got != want {
			t.Fatalf("%s: got %d, want %d", what, got, want)
		}
	}
	patch := func(id, status string) int {
		return e.do("PATCH", "/v1/admin/orders/"+id+"/status", admin, `{"status":"`+status+`"}`, map[string]string{"Content-Type": "application/json"}).status
	}
	remove := func(token, id string) int { return e.do("DELETE", "/v1/admin/orders/"+id, token, "", nil).status }
	line := func(slug string, quantity int) string {
		return fmt.Sprintf(`{"slug":%q,"quantity":%d}`, slug, quantity)
	}

	start := reserved()
	placed(line("ryzen-5-7600", 2))
	check("a product without a stock record reserves nothing", reserved(), start)
	first := placed(line(tracked, 2))
	second := placed(line(tracked, 2))
	check("two orders reserve stock", reserved(), start+4)
	doc, err := stocks.GetStaff(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range doc.Data.Stock {
		if item.Slug == tracked && (item.Movements[0].OnHand != 0 || item.Movements[0].Reserved != 2 || !strings.HasPrefix(item.Movements[0].Label, "Reserved for order · ORD-")) {
			t.Fatalf("a movement records the change, not the totals: %+v", item.Movements[0])
		}
	}

	r := place(line(tracked, 9))
	check("over the available stock is refused", r.status, http.StatusConflict)
	if !strings.Contains(r.body, `"insufficient_stock"`) || !strings.Contains(r.body, "SSD") {
		t.Fatalf("unhelpful refusal: %s", r.body)
	}
	check("a refused order reserves nothing", reserved(), start+4)

	check("cancel", patch(first.ID, order.Cancelled), http.StatusOK)
	check("cancel again", patch(first.ID, order.Cancelled), http.StatusOK)
	check("cancel releases once", reserved(), start+2)

	db.values["ORD-old"] = order.Order{ID: "ORD-old", Status: order.Pending, Items: second.Items}
	check("cancel an order from before reservations", patch("ORD-old", order.Cancelled), http.StatusOK)
	check("it releases nobody else's reservation", reserved(), start+2)

	check("delete a pending order", remove(admin, second.ID), http.StatusConflict)
	check("accept", patch(second.ID, order.Accepted), http.StatusOK)
	check("accept again", patch(second.ID, order.Accepted), http.StatusOK)
	check("cancel after accept", patch(second.ID, order.Cancelled), http.StatusConflict)
	check("delete an accepted order", remove(admin, second.ID), http.StatusConflict)
	check("accepted orders keep their stock", reserved(), start+2)

	check("a customer cannot delete", remove(e.token("customer"), first.ID), http.StatusForbidden)
	check("delete a cancelled order", remove(admin, first.ID), http.StatusNoContent)
	check("delete it again", remove(admin, first.ID), http.StatusNotFound)
	check("delete releases nothing twice", reserved(), start+2)

	third := placed(line(tracked, 1))
	check("reset the sample", e.do("DELETE", "/v1/staff/data", admin, "", nil).status, http.StatusOK)
	check("the reset restores the sample count", reserved(), start)
	check("cancel an order placed before the reset", patch(third.ID, order.Cancelled), http.StatusOK)
	check("it releases none of the sample's reservations", reserved(), start)
}
