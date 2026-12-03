package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/staff"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func seedStaff(ctx context.Context, s store.StaffStore, logger *slog.Logger) error {
	doc, err := s.GetStaff(ctx)
	if err != nil || doc.Version != store.NoVersion {
		return err
	}
	data, err := staff.Seed()
	if err != nil {
		return err
	}
	if err := staff.Validate(data); err != nil {
		return fmt.Errorf("staff: seed.json: %w", err)
	}
	if _, err := s.PutStaff(ctx, store.NoVersion, data); err != nil && !errors.Is(err, store.ErrConflict) {
		return err
	}
	logger.Info("loaded the sample staff data", "orders", len(data.Orders), "parts", len(data.Stock))
	return nil
}
