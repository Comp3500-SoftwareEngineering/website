package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/order"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

const maxStockMovements = 1000

type stockChange int

const (
	reserveStock stockChange = 1
	releaseStock stockChange = -1
)

type shortStock struct {
	name      string
	available int
}

func (e *shortStock) Error() string {
	return fmt.Sprintf("Only %d of %s available", e.available, e.name)
}

func (s *Server) moveStock(ctx context.Context, orderID string, lines []order.Item, change stockChange) (tracked []order.Selection, err error) {
	if s.Staff == nil || len(lines) == 0 {
		return nil, nil
	}
	for range 5 {
		doc, err := s.Staff.GetStaff(ctx)
		if err != nil || doc.Data == nil {
			return nil, err
		}
		tracked = nil
		for _, line := range lines {
			i := slices.IndexFunc(doc.Data.Stock, func(item staff.Stock) bool { return item.Slug == line.Slug })
			if i < 0 {
				continue
			}
			item := &doc.Data.Stock[i]
			if available := item.OnHand - item.Reserved; change == reserveStock && line.Quantity > available {
				return nil, &shortStock{line.Name, max(available, 0)}
			}
			before := item.Reserved
			item.Reserved = max(before+int(change)*line.Quantity, 0)
			kind := "Reserved for order"
			if change == releaseStock {
				kind = "Reservation released"
			}
			item.Movements = slices.Insert(item.Movements, 0, staff.Movement{
				Type: kind, Date: time.Now().UTC().Format("2006-01-02T15:04:05.000Z"), Actor: "Customer order",
				Label: fmt.Sprintf("%s · %s: %d", kind, orderID, line.Quantity), Reserved: item.Reserved - before,
			})
			item.Movements = item.Movements[:min(len(item.Movements), maxStockMovements)]
			tracked = append(tracked, line.Selection)
		}
		if tracked == nil {
			return nil, nil
		}
		_, err = s.Staff.PutStaff(ctx, doc.Version, *doc.Data)
		if !errors.Is(err, store.ErrConflict) {
			return tracked, err
		}
	}
	return nil, errors.New("stock kept changing")
}

func (s *Server) releaseHold(ctx context.Context, id string) error {
	held, err := s.Orders.ClaimHold(ctx, id)
	if err != nil || len(held) == 0 {
		return err
	}
	lines := make([]order.Item, len(held))
	for i, selection := range held {
		lines[i] = order.Item{Selection: selection}
	}
	if _, err := s.moveStock(ctx, id, lines, releaseStock); err != nil {
		return errors.Join(err, s.Orders.RestoreHold(ctx, id, held))
	}
	return nil
}

func (s *Server) undoReservation(ctx context.Context, value order.Order) {
	lines := slices.DeleteFunc(slices.Clone(value.Items), func(line order.Item) bool {
		return !slices.Contains(value.Held, line.Selection)
	})
	if _, err := s.moveStock(context.WithoutCancel(ctx), value.ID, lines, releaseStock); err != nil {
		s.Logger.Error("undo reservation", "order", value.ID, "err", err)
	}
}

func (s *Server) deleteOrder(w http.ResponseWriter, r *http.Request, _ string) {
	id := r.PathValue("id")
	if err := s.releaseHold(r.Context(), id); err != nil {
		s.internal(w, r, "release stock", err)
		return
	}
	switch err := s.Orders.DeleteCancelledOrder(r.Context(), id); {
	case errors.Is(err, store.ErrOrderNotFound):
		writeError(w, http.StatusNotFound, "not_found", "Order not found")
	case errors.Is(err, store.ErrConflict):
		writeError(w, http.StatusConflict, "conflict", "Only a cancelled order can be deleted")
	case err != nil:
		s.internal(w, r, "delete order", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
