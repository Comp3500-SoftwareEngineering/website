package store

import (
	"context"
	"errors"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/state"
)

var ErrConflict = errors.New("store: version conflict")
var ErrProductPrecondition = errors.New("store: product precondition failed")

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

type ProductWriteMode uint8

const (
	ProductUpsert ProductWriteMode = iota
	ProductCreate
	ProductReplace
)

type ProductStore interface {
	PutProduct(ctx context.Context, slug string, p product.Product, mode ProductWriteMode) (created bool, err error)
	DeleteProduct(ctx context.Context, slug string) (deleted bool, err error)
	LoadProducts(ctx context.Context) (Products, error)
	CountProducts(ctx context.Context) (int, error)
}
