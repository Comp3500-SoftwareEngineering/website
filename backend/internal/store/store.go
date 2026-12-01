package store

import (
	"context"
	"errors"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

var ErrConflict = errors.New("store: version conflict")

const NoVersion int64 = 0

type Doc struct {
	Version int64
	State   *state.State
}

type Store interface {
	Get(ctx context.Context, userID string) (Doc, error)
	Put(ctx context.Context, userID string, expected int64, s state.State) (int64, error)
	Delete(ctx context.Context, userID string) error
	Ping(ctx context.Context) error
}
