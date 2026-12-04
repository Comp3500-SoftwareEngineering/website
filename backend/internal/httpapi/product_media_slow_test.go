package httpapi

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type slowReader struct {
	io.Reader
	wait time.Duration
}

func (r *slowReader) Read(p []byte) (int, error) {
	time.Sleep(r.wait)
	r.wait = 0
	return r.Reader.Read(p)
}

func TestProductImageUploadOutlivesTheServerReadTimeout(t *testing.T) {
	f := &fakeMedia{fakeProducts: newFakeProducts()}
	loaded, err := f.LoadProducts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	e := setupWith(t, store.NewMemory(), func(s *Server) { s.Products, s.Catalogue, s.ProductsJSON = f, loaded.Catalogue, loaded.JSON })
	server := httptest.NewUnstartedServer(e.srv.Config.Handler)
	server.Config.ReadTimeout = 200 * time.Millisecond
	server.Start()
	defer server.Close()

	var picture, body bytes.Buffer
	if err := png.Encode(&picture, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	w := multipart.NewWriter(&body)
	_ = w.WriteField("product", testBox)
	part, err := w.CreateFormFile("image", "a.png")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = part.Write(picture.Bytes())
	_ = w.Close()
	half := body.Len() / 2
	request, err := http.NewRequest("PUT", server.URL+"/v1/admin/products/test-box", io.MultiReader(
		bytes.NewReader(body.Bytes()[:half]),
		&slowReader{bytes.NewReader(body.Bytes()[half:]), 600 * time.Millisecond},
	))
	if err != nil {
		t.Fatal(err)
	}
	request.ContentLength = int64(body.Len())
	request.Header.Set("Content-Type", w.FormDataContentType())
	request.Header.Set("If-None-Match", "*")
	request.Header.Set("Authorization", "Bearer "+e.adminToken("admin"))
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusCreated {
		text, _ := io.ReadAll(response.Body)
		t.Fatalf("got %d: %s", response.StatusCode, text)
	}
}
