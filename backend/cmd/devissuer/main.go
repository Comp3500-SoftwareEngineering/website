package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"strings"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/config"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/devissuer"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/serve"
)

type configError struct{ error }

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	ctx, stop := serve.SignalContext()
	defer stop()
	err := run(ctx, os.Getenv, logger, nil)
	if err == nil {
		return
	}
	var bad configError
	if errors.As(err, &bad) {
		logger.Error("invalid configuration", "error", err.Error())
		os.Exit(2)
	}
	logger.Error("server stopped", "error", err.Error())
	os.Exit(1)
}

func run(ctx context.Context, getenv func(string) string, logger *slog.Logger, ready func(addr string)) error {
	if getenv("DEV_ISSUER_ENABLED") != "1" {
		return configError{errors.New("refusing to start: this is a local development tool, set DEV_ISSUER_ENABLED=1 to run it")}
	}
	origins, err := config.ParseOrigins(getenv("ALLOWED_ORIGINS"))
	if err != nil {
		return configError{err}
	}
	emails := parseEmails(getenv("DEV_ALLOWED_EMAILS"))
	issuer, err := devissuer.New(devissuer.Config{IssuerURL: getenv("DEV_ISSUER_URL"), Emails: emails, AdminEmails: parseEmails(getenv("DEV_ADMIN_EMAILS")), AllowedOrigins: origins})
	if err != nil {
		return configError{err}
	}
	addr := getenv("DEV_ISSUER_ADDR")
	if addr == "" {
		addr = "127.0.0.1:9999"
	}
	logger.Warn("DEV ONLY: tokens are issued for the listed emails without proving ownership of them", "emails", len(emails))
	return serve.Run(ctx, addr, issuer.Handler(), logger, ready)
}

func parseEmails(list string) []string {
	var emails []string
	for e := range strings.SplitSeq(list, ",") {
		if e = strings.TrimSpace(e); e != "" {
			emails = append(emails, e)
		}
	}
	return emails
}
