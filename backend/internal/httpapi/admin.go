package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"mime"
	"net/http"
	"regexp"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

const (
	maxSlug      = 100
	adminTimeout = 10 * time.Second
)

func (s *Server) putProduct(w http.ResponseWriter, r *http.Request, admin string) {
	slug := r.PathValue("slug")
	mode := store.ProductUpsert
	switch match, none := r.Header.Get("If-Match"), r.Header.Get("If-None-Match"); {
	case match == "" && none == "*":
		mode = store.ProductCreate
	case match == "*" && none == "":
		mode = store.ProductReplace
	case match != "" || none != "":
		writeError(w, http.StatusBadRequest, "invalid_request", "Use either If-Match: * or If-None-Match: *")
		return
	}
	if mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Content-Type must be application/json")
		return
	}
	var p product.Product
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, product.MaxBodyBytes))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&p); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Request body is too large")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must be one product object of the documented shape")
		return
	}
	if hasTrailingData(dec) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must contain a single JSON object")
		return
	}

	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), adminTimeout)
	defer cancel()
	s.adminMu.Lock()
	defer s.adminMu.Unlock()
	if err := product.Validate(slug, p, s.snapshot().catalogue); err != nil {
		var ve *product.ValidationError
		if errors.As(err, &ve) {
			writeError(w, http.StatusUnprocessableEntity, "invalid_request", ve.Error())
			return
		}
		s.internal(w, r, "validate product", err)
		return
	}
	created, err := s.Products.PutProduct(ctx, slug, p, mode)
	if errors.Is(err, store.ErrProductPrecondition) {
		message := "This product no longer exists. Go back and reload the product list."
		if mode == store.ProductCreate {
			message = "A product with this name already exists."
		}
		writeError(w, http.StatusPreconditionFailed, "product_precondition", message)
		return
	}
	if err != nil {
		s.internal(w, r, "write product", err)
		return
	}
	if err := s.reloadProducts(ctx); err != nil {
		s.internal(w, r, "reload products", err)
		return
	}
	s.log(r).Info("product saved", "slug", slug, "admin", admin, "created", created)
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, map[string]any{"slug": slug, "created": created})
}

func (s *Server) deleteProduct(w http.ResponseWriter, r *http.Request, admin string) {
	slug := r.PathValue("slug")
	if len(slug) > maxSlug || !slugPattern.MatchString(slug) {
		writeError(w, http.StatusBadRequest, "invalid_request", "slug must be lower-case letters and digits separated by -")
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), adminTimeout)
	defer cancel()
	s.adminMu.Lock()
	defer s.adminMu.Unlock()
	count, err := s.Products.CountProducts(ctx)
	if err != nil {
		s.internal(w, r, "count products", err)
		return
	}
	if count <= 1 {
		writeError(w, http.StatusConflict, "conflict", "The last product cannot be deleted")
		return
	}
	deleted, err := s.Products.DeleteProduct(ctx, slug)
	if err != nil {
		s.internal(w, r, "delete product", err)
		return
	}
	if err := s.reloadProducts(ctx); err != nil {
		s.internal(w, r, "reload products", err)
		return
	}
	s.log(r).Info("product deleted", "slug", slug, "admin", admin, "existed", deleted)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) reloadProducts(ctx context.Context) error {
	loaded, err := s.Products.LoadProducts(ctx)
	if err != nil {
		return err
	}
	s.live.Store(&snapshot{catalogue: loaded.Catalogue, json: loaded.JSON})
	return nil
}
