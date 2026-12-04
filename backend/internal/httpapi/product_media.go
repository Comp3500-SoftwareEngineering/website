package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"path"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

const uploadTimeout = 90 * time.Second

var productImageJobs = make(chan struct{}, 1)

func readProductJSON(w http.ResponseWriter, body io.Reader, p *product.Product) bool {
	dec := json.NewDecoder(body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(p); err != nil {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Product metadata is too large")
		} else {
			writeError(w, http.StatusBadRequest, "invalid_request", "Body must be one product object of the documented shape")
		}
		return false
	}
	if hasTrailingData(dec) {
		writeError(w, http.StatusBadRequest, "invalid_request", "Body must contain a single JSON object")
		return false
	}
	return true
}

func (s *Server) readProductUpload(w http.ResponseWriter, r *http.Request) (p product.Product, upload []byte, ok bool) {
	if _, enabled := s.Products.(store.ProductMediaStore); !enabled {
		writeError(w, http.StatusServiceUnavailable, "image_unavailable", "Product image storage is unavailable")
		return
	}

	bad := func(err error) {
		var tooLarge *http.MaxBytesError
		if errors.As(err, &tooLarge) || errors.Is(err, product.ErrImageTooLarge) {
			writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "The image and its normalized copy must fit within 5 MiB")
			return
		}
		writeError(w, http.StatusBadRequest, "invalid_request", "Expected a product JSON part followed by one image file")
	}
	r.Body = http.MaxBytesReader(w, r.Body, product.MaxImageBytes+product.MaxBodyBytes+16*1024)
	parts, err := r.MultipartReader()
	if err != nil {
		bad(err)
		return
	}
	meta, err := parts.NextPart()
	if err != nil || meta.FormName() != "product" || meta.FileName() != "" {
		bad(err)
		return
	}
	jsonBytes, err := io.ReadAll(io.LimitReader(meta, product.MaxBodyBytes+1))
	if err != nil {
		bad(err)
		return
	}
	if len(jsonBytes) > product.MaxBodyBytes {
		writeError(w, http.StatusRequestEntityTooLarge, "payload_too_large", "Product metadata is too large")
		return
	}
	if !readProductJSON(w, bytes.NewReader(jsonBytes), &p) {
		return
	}
	part, err := parts.NextPart()
	if err != nil || part.FormName() != "image" || part.FileName() == "" {
		bad(err)
		return
	}
	imageData, err := io.ReadAll(io.LimitReader(part, product.MaxImageBytes+1))
	if err != nil {
		bad(err)
		return
	}
	if len(imageData) > product.MaxImageBytes {
		bad(product.ErrImageTooLarge)
		return
	}
	if _, err := parts.NextPart(); err != io.EOF {
		bad(err)
		return
	}
	p.Image, upload, err = product.NormalizeImage(part.FileName(), part.Header.Get("Content-Type"), imageData)
	if err != nil {
		if errors.Is(err, product.ErrImageTooLarge) {
			bad(err)
			return
		}
		writeError(w, http.StatusUnprocessableEntity, "invalid_image", err.Error())
		return
	}
	return p, upload, true
}

func (s *Server) getProductMedia(w http.ResponseWriter, r *http.Request) {
	slug, name := r.PathValue("slug"), r.PathValue("name")
	if len(slug) > maxSlug || !slugPattern.MatchString(slug) || !product.ManagedImage(name) {
		writeError(w, http.StatusNotFound, "not_found", "Image not found")
		return
	}
	data, err := s.Products.(store.ProductMediaStore).GetProductMedia(r.Context(), slug, name)
	if err != nil {
		s.internal(w, r, "read product image", err)
		return
	}
	if len(data) == 0 {
		writeError(w, http.StatusNotFound, "not_found", "Image not found")
		return
	}
	w.Header().Set("Content-Type", mime.TypeByExtension(path.Ext(name)))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(data)
}
