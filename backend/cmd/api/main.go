package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/config"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/httpapi"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/serve"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	cfg, err := config.FromEnv(os.Getenv)
	if err != nil {
		logger.Error("invalid configuration", "error", err.Error())
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, cfg, logger, nil); err != nil {
		logger.Error("server stopped", "error", err.Error())
		os.Exit(1)
	}
}

func run(ctx context.Context, cfg config.Config, logger *slog.Logger, ready func(addr string)) error {
	cat, err := catalogue.Load()
	if err != nil {
		return err
	}
	verifier, err := auth.NewJWKS(ctx, auth.Config{Issuer: cfg.Issuer, Audience: cfg.Audience}, cfg.JWKSURL)
	if err != nil {
		return err
	}
	var saved store.Store = store.NewMemory()
	var productsJSON []byte
	if cfg.Store == "mongo" {
		db, err := store.NewMongo(ctx, cfg.MongoURI, cfg.MongoDB)
		if err != nil {
			return err
		}
		defer db.Close(context.Background())
		saved = db
		products, err := db.LoadProducts(ctx)
		if err != nil {
			return err
		}
		cat, productsJSON = products.Catalogue, products.JSON
		logger.Info("using MongoDB", "database", cfg.MongoDB)
	} else {
		logger.Warn("using the in-memory store: saved data is lost on restart")
	}
	api := &httpapi.Server{Store: saved, Verifier: verifier, Catalogue: cat, Logger: logger, AllowedOrigins: cfg.AllowedOrigins, ProductsJSON: productsJSON}

	return serve.Run(ctx, cfg.Addr, api.Handler(), logger, ready)
}
