package main

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/auth"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/catalogue"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/config"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/httpapi"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/serve"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

func main() {
	if len(os.Args) == 2 && os.Args[1] == "-healthcheck" {
		if err := healthcheck(os.Getenv, &http.Client{Timeout: 4 * time.Second}); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	cfg, err := config.FromEnv(os.Getenv)
	if err != nil {
		logger.Error("invalid configuration", "error", err.Error())
		os.Exit(2)
	}
	ctx, stop := serve.SignalContext()
	defer stop()
	if err := run(ctx, cfg, logger, nil); err != nil {
		logger.Error("server stopped", "error", err.Error())
		os.Exit(1)
	}
}

// The distroless image has no shell or curl, so the binary checks itself.
func healthcheck(getenv func(string) string, client *http.Client) error {
	addr := getenv("API_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return fmt.Errorf("healthcheck: API_ADDR %q: %w", addr, err)
	}
	res, err := client.Get("http://127.0.0.1:" + port + "/readyz")
	if err != nil {
		return fmt.Errorf("healthcheck: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("healthcheck: /readyz answered %d", res.StatusCode)
	}
	return nil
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
	memory := store.NewMemory()
	var saved store.Store = memory
	var staffData store.StaffStore = memory
	var productsJSON []byte
	var products store.ProductStore
	var orders store.OrderStore
	if cfg.Store == "mongo" {
		db, err := store.NewMongo(ctx, cfg.MongoURI, cfg.MongoDB)
		if err != nil {
			return err
		}
		defer func() {
			closeCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if err := db.Close(closeCtx); err != nil {
				logger.Warn("closing MongoDB", "error", err.Error())
			}
		}()
		saved, staffData, orders = db, db, db
		loaded, err := db.LoadProducts(ctx)
		if err != nil {
			return err
		}
		cat, productsJSON, products = loaded.Catalogue, loaded.JSON, db
		logger.Info("using MongoDB", "database", cfg.MongoDB)
	} else {
		logger.Warn("using the in-memory store: saved data is lost on restart")
	}
	if err := seedStaff(ctx, staffData, logger); err != nil {
		return err
	}
	api := &httpapi.Server{Staff: staffData, Store: saved, Verifier: verifier, Catalogue: cat, Logger: logger, AllowedOrigins: cfg.AllowedOrigins, ProductsJSON: productsJSON, Products: products, Orders: orders}

	return serve.Run(ctx, cfg.Addr, api.Handler(), logger, ready)
}
