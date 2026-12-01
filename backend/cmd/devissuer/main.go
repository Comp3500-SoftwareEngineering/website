package main

import (
	"context"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/config"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/devissuer"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/serve"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	if os.Getenv("DEV_ISSUER_ENABLED") != "1" {
		logger.Error("refusing to start: this is a local development tool, set DEV_ISSUER_ENABLED=1 to run it")
		os.Exit(2)
	}
	origins, err := config.ParseOrigins(os.Getenv("ALLOWED_ORIGINS"))
	if err != nil {
		logger.Error("invalid configuration", "error", err.Error())
		os.Exit(2)
	}
	var emails []string
	for _, e := range strings.Split(os.Getenv("DEV_ALLOWED_EMAILS"), ",") {
		if strings.TrimSpace(e) != "" {
			emails = append(emails, e)
		}
	}
	issuer, err := devissuer.New(devissuer.Config{IssuerURL: os.Getenv("DEV_ISSUER_URL"), Emails: emails, AllowedOrigins: origins})
	if err != nil {
		logger.Error("invalid configuration", "error", err.Error())
		os.Exit(2)
	}
	addr := os.Getenv("DEV_ISSUER_ADDR")
	if addr == "" {
		addr = "127.0.0.1:9999"
	}
	logger.Warn("DEV ONLY: tokens are issued for the listed emails without proving ownership of them", "emails", len(emails))
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	if err := serve.Run(ctx, addr, issuer.Handler(), logger, nil); err != nil {
		logger.Error("server stopped", "error", err.Error())
		os.Exit(1)
	}
}
