package httpapi

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"regexp"
	"slices"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

var orderKey = regexp.MustCompile(`^[a-zA-Z0-9_-]{16,80}$`)

func readOrderBody(w http.ResponseWriter, r *http.Request, body any) bool {
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return false
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10))
	dec.DisallowUnknownFields()
	err := dec.Decode(body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
		return false
	}
	if err != nil || hasTrailingData(dec) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must be one JSON object of the documented shape")
		return false
	}
	return true
}

func (s *Server) createOrder(w http.ResponseWriter, r *http.Request, user string) {
	key := r.Header.Get("Idempotency-Key")
	if !orderKey.MatchString(key) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Supply a valid Idempotency-Key")
		return
	}
	var body struct {
		Items []order.Selection `json:"items"`
	}
	if !readOrderBody(w, r, &body) {
		return
	}
	items := body.Items
	if len(items) < 1 || len(items) > order.MaxItems {
		writeError(w, http.StatusUnprocessableEntity, "invalid_items", fmt.Sprintf("Choose 1 to %d different products", order.MaxItems))
		return
	}
	slices.SortFunc(items, func(a, b order.Selection) int { return cmp.Compare(a.Slug, b.Slug) })
	for i, item := range items {
		if item.Quantity < state.MinQuantity || item.Quantity > state.MaxQuantity ||
			len(item.Slug) > maxSlug || !slugPattern.MatchString(item.Slug) || (i > 0 && items[i-1].Slug == item.Slug) {
			writeError(w, http.StatusUnprocessableEntity, "invalid_items", "Each product must be unique, with a valid slug and quantity from 1 to 9")
			return
		}
	}

	// A retry of the same key and account has the same MongoDB _id, even on another API instance.
	hash := sha256.Sum256([]byte(fmt.Sprintf("%d:%s%s", len(user), user, key)))
	id := "ORD-" + hex.EncodeToString(hash[:16])
	ctx := r.Context()
	existing, err := s.Orders.GetOrder(ctx, id, user)
	if !errors.Is(err, store.ErrOrderNotFound) {
		s.replayOrder(w, r, existing, items, err)
		return
	}

	placed, err := s.Orders.CountOrders(ctx, user)
	if err != nil {
		s.internal(w, r, "count orders", err)
		return
	}
	if placed >= order.MaxPerAccount {
		s.replayOrderOrLimit(w, r, id, user, items)
		return
	}

	var cat struct {
		Products []product.Product `json:"products"`
	}
	if err := json.Unmarshal(s.snapshot().json, &cat); err != nil {
		s.internal(w, r, "read order catalogue", err)
		return
	}
	bySlug := make(map[string]product.Product, len(cat.Products))
	for _, p := range cat.Products {
		bySlug[p.Slug] = p
	}
	value := order.Order{
		ID: id, UserID: user, Status: order.Pending, CreatedAt: time.Now().UTC().Truncate(time.Millisecond),
		Items: make([]order.Item, 0, len(items)),
	}
	for _, selection := range items {
		p, ok := bySlug[selection.Slug]
		if !ok {
			writeError(w, http.StatusUnprocessableEntity, "invalid_items", "Product is unavailable: "+selection.Slug)
			return
		}
		price, err := product.PriceHKD(p.Price)
		if err != nil {
			s.internal(w, r, "read order price", err)
			return
		}
		value.Items = append(value.Items, order.Item{Selection: selection, Name: p.Name, UnitPrice: price})
		value.Total += price * int64(selection.Quantity)
	}
	value.Held, err = s.moveStock(ctx, id, value.Items, reserveStock)
	var short *shortStock
	switch {
	case errors.As(err, &short):
		writeError(w, http.StatusConflict, "insufficient_stock", short.Error())
		return
	case err != nil:
		s.internal(w, r, "reserve stock", err)
		return
	}
	err = s.Orders.InsertOrder(ctx, value)
	if err != nil {
		s.undoReservation(ctx, value)
	}
	switch {
	case errors.Is(err, store.ErrConflict):
		existing, err := s.Orders.GetOrder(ctx, id, user)
		s.replayOrder(w, r, existing, items, err)
	case errors.Is(err, store.ErrOrderLimit):
		s.replayOrderOrLimit(w, r, id, user, items)
	case err != nil:
		s.internal(w, r, "insert order", err)
	default:
		w.Header().Set("Location", "/v1/orders/"+id)
		writeJSON(w, http.StatusCreated, value)
	}
}

func (s *Server) replayOrderOrLimit(w http.ResponseWriter, r *http.Request, id, user string, items []order.Selection) {
	existing, err := s.Orders.GetOrder(r.Context(), id, user)
	if !errors.Is(err, store.ErrOrderNotFound) {
		s.replayOrder(w, r, existing, items, err)
		return
	}
	writeError(w, http.StatusConflict, "order_limit", fmt.Sprintf("This account already has %d orders, the most it can place", order.MaxPerAccount))
}

func (s *Server) replayOrder(w http.ResponseWriter, r *http.Request, existing order.Order, items []order.Selection, err error) {
	if err != nil {
		s.internal(w, r, "read order for retry", err)
		return
	}
	if !slices.EqualFunc(existing.Items, items, func(line order.Item, selection order.Selection) bool {
		return line.Selection == selection
	}) {
		writeError(w, http.StatusConflict, "conflict", "This submission key was already used with different items")
		return
	}
	writeJSON(w, http.StatusOK, existing)
}

func (s *Server) listUserOrders(w http.ResponseWriter, r *http.Request, user string) {
	s.listOrders(w, r, user)
}

func (s *Server) listAdminOrders(w http.ResponseWriter, r *http.Request, _ string) {
	s.listOrders(w, r, "")
}

func (s *Server) listOrders(w http.ResponseWriter, r *http.Request, owner string) {
	values, err := s.Orders.ListOrders(r.Context(), owner)
	if err != nil {
		s.internal(w, r, "list orders", err)
		return
	}
	writeJSON(w, http.StatusOK, struct {
		Orders []order.Order `json:"orders"`
	}{values})
}

func (s *Server) getUserOrder(w http.ResponseWriter, r *http.Request, user string) {
	value, err := s.Orders.GetOrder(r.Context(), r.PathValue("id"), user)
	s.writeOrderResult(w, r, value, err)
}

func (s *Server) updateOrderStatus(w http.ResponseWriter, r *http.Request, _ string) {
	var body struct {
		Status string `json:"status"`
	}
	if !readOrderBody(w, r, &body) {
		return
	}
	if body.Status != order.Cancelled && body.Status != order.Accepted {
		writeError(w, http.StatusUnprocessableEntity, "invalid_status", "A pending order can only be accepted or cancelled")
		return
	}
	value, err := s.Orders.UpdateOrderStatus(r.Context(), r.PathValue("id"), order.Pending, body.Status)
	if err == nil && body.Status == order.Cancelled {
		if err := s.releaseHold(r.Context(), value.ID); err != nil {
			s.internal(w, r, "release stock", err)
			return
		}
	}
	s.writeOrderResult(w, r, value, err)
}

func (s *Server) writeOrderResult(w http.ResponseWriter, r *http.Request, value order.Order, err error) {
	switch {
	case errors.Is(err, store.ErrOrderNotFound):
		writeError(w, http.StatusNotFound, "not_found", "Order not found")
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", "The order status changed")
	case err != nil:
		s.internal(w, r, "read or update order", err)
	default:
		writeJSON(w, http.StatusOK, value)
	}
}
