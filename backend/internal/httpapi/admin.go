package httpapi

import (
	"context"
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
	var p product.Product
	var upload []byte
	mt, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (mt != "application/json" && mt != "multipart/form-data") {
		writeError(w, http.StatusUnsupportedMediaType, "unsupported_media_type", "Use application/json or multipart/form-data")
		return
	}
	if mt == "multipart/form-data" {
		if mode == store.ProductUpsert || len(slug) > maxSlug || !slugPattern.MatchString(slug) {
			writeError(w, http.StatusBadRequest, "invalid_request", "An image upload needs a valid product slug and conditional write")
			return
		}
		select {
		case productImageJobs <- struct{}{}:
			defer func() { <-productImageJobs }()
		default:
			writeError(w, http.StatusTooManyRequests, "upload_busy", "Image processing is busy. Try again.")
			return
		}
		deadline := time.Now().Add(uploadTimeout)
		controller := http.NewResponseController(w)
		if err := errors.Join(controller.SetReadDeadline(deadline), controller.SetWriteDeadline(deadline)); err != nil {
			s.internal(w, r, "extend upload deadline", err)
			return
		}
		var ok bool
		p, upload, ok = s.readProductUpload(w, r)
		if !ok {
			return
		}
	} else if !readProductJSON(w, http.MaxBytesReader(w, r.Body, product.MaxBodyBytes), &p) {
		return
	}
	var previous *string
	if values := r.Header.Values("If-Product-Image"); len(values) > 0 {
		if len(values) != 1 || mode != store.ProductReplace || len(values[0]) > 120 {
			writeError(w, http.StatusBadRequest, "invalid_request", "Invalid product image precondition")
			return
		}
		expected := values[0]
		if expected == "-" {
			expected = ""
		}
		previous = &expected
	}
	if mt == "multipart/form-data" && mode == store.ProductReplace && previous == nil {
		writeError(w, http.StatusPreconditionRequired, "precondition_required", "Supply the previous product image path or - in If-Product-Image")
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
	var created bool
	if media, ok := s.Products.(store.ProductMediaStore); ok {
		created, err = media.PutProductMedia(ctx, slug, p, mode, upload, previous)
	} else {
		if len(upload) > 0 || previous != nil {
			writeError(w, http.StatusServiceUnavailable, "image_unavailable", "Product image storage is unavailable")
			return
		}
		created, err = s.Products.PutProduct(ctx, slug, p, mode)
	}
	if errors.Is(err, store.ErrImageCapacity) || errors.Is(err, store.ErrUnknownProductImage) {
		writeError(w, http.StatusConflict, "image_conflict", err.Error())
		return
	}
	if errors.Is(err, store.ErrProductPrecondition) {
		message := "This product or its image changed. Go back and reload the product list."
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
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	result := map[string]any{"slug": slug, "created": created}
	if err := s.reloadProducts(ctx); err != nil {
		if len(upload) == 0 && previous == nil {
			s.internal(w, r, "reload products", err)
			return
		}
		// MongoDB has acknowledged the write. A failed cache refresh must not
		// tell the editor to retry a replacement that already succeeded.
		s.cataloguePending.Store(true)
		s.log(r).Warn("product saved; catalogue refresh pending", "slug", slug, "error", err)
		status = http.StatusAccepted
		result["cataloguePending"] = true
	}
	s.log(r).Info("product saved", "slug", slug, "admin", admin, "created", created)
	writeJSON(w, status, result)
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
	s.cataloguePending.Store(false)
	return nil
}
