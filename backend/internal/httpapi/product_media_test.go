package httpapi

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"mime/multipart"
	"net/textproto"
	"path"
	"testing"

	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/product"
	"github.com/Comp3500-SoftwareEngineering/website/backend/internal/store"
)

type fakeMedia struct {
	*fakeProducts
	image     []byte
	imageName string
}

func (f *fakeMedia) PutProductMedia(ctx context.Context, slug string, p product.Product, mode store.ProductWriteMode, data []byte, _ *string) (bool, error) {
	created, err := f.PutProduct(ctx, slug, p, mode)
	if err == nil {
		f.mu.Lock()
		f.image, f.imageName = data, path.Base(p.Image)
		f.mu.Unlock()
	}
	return created, err
}

func (f *fakeMedia) GetProductMedia(_ context.Context, slug, name string) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if slug == "test-box" && name == f.imageName {
		return f.image, nil
	}
	return nil, nil
}

func TestProductMediaAuthorizationAndValidation(t *testing.T) {
	f := &fakeMedia{fakeProducts: newFakeProducts()}
	loaded, err := f.LoadProducts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	e := setupWith(t, store.NewMemory(), func(s *Server) { s.Products, s.Catalogue, s.ProductsJSON = f, loaded.Catalogue, loaded.JSON })
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	good := encoded.Bytes()
	challenge := func(token, filename, mime string, contents []byte) resp {
		t.Helper()
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		if err := w.WriteField("product", testBox); err != nil {
			t.Fatal(err)
		}
		h := make(textproto.MIMEHeader)
		h.Set("Content-Disposition", `form-data; name="image"; filename="`+filename+`"`)
		h.Set("Content-Type", mime)
		p, err := w.CreatePart(h)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := p.Write(contents); err != nil {
			t.Fatal(err)
		}
		if err := w.Close(); err != nil {
			t.Fatal(err)
		}
		return e.do("PUT", "/v1/admin/products/test-box", token, body.String(), map[string]string{"Content-Type": w.FormDataContentType(), "If-None-Match": "*"})
	}
	admin := e.adminToken("admin")
	for _, tc := range []struct {
		name, token, file, mime string
		data                    []byte
		want                    int
	}{
		{"anonymous", "", "safe.png", "image/png", good, 401},
		{"customer", e.token("customer"), "safe.png", "image/png", good, 403},
		{"staff", e.tokenClaims("s", "aal2", []map[string]any{{"method": "totp"}}, map[string]any{"app_metadata": map[string]any{"role": "staff"}}), "safe.png", "image/png", good, 403},
		{"Google without product MFA", e.tokenClaims("google", "aal1", []map[string]any{{"method": "oauth"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}}), "safe.png", "image/png", good, 403},
		{"email without MFA", e.tokenClaims("mail", "aal1", []map[string]any{{"method": "otp"}}, map[string]any{"app_metadata": map[string]any{"role": "admin"}}), "safe.png", "image/png", good, 403},
		{"extension", admin, "safe.svg", "image/png", good, 422},
		{"MIME", admin, "safe.png", "image/jpeg", good, 422},
		{"signature", admin, "safe.png", "image/png", []byte("not an image"), 422},
		{"truncated", admin, "safe.png", "image/png", good[:len(good)-2], 422},
		{"oversized", admin, "safe.png", "image/png", make([]byte, product.MaxImageBytes+1), 413},
		{"saved while catalogue refresh is pending", admin, "../../safe.png", "image/png", good, 202},
		{"create precondition", admin, "safe.png", "image/png", good, 412},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if tc.want == 202 {
				f.failLoad = true
			}
			r := challenge(tc.token, tc.file, tc.mime, tc.data)
			if r.status != tc.want {
				t.Fatalf("got %d want %d: %s", r.status, tc.want, r.body)
			}
		})
	}
	if r := e.do("GET", "/v1/products", "", "", nil); r.status != 503 || errCode(t, r) != "catalogue_pending" {
		t.Fatalf("catalogue refresh still pending: %+v", r)
	}
	f.failLoad = false
	item := listedProduct(t, e, "test-box")
	name, _ := item["image"].(string)
	if !product.ManagedImage(path.Base(name)) {
		t.Fatalf("generated image path: %q", name)
	}
	url := "/v1/products/test-box/image/" + path.Base(name)
	r := e.do("GET", url, "", "", nil)
	if r.status != 200 || r.header.Get("Content-Type") != "image/png" || r.header.Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("unsafe image response: %+v", r.header)
	}
	for _, invalid := range []string{"/v1/products/another-product/image/" + path.Base(name), "/v1/products/test-box/image/%2e%2e%2f" + path.Base(name)} {
		if r := e.do("GET", invalid, "", "", nil); r.status != 404 {
			t.Fatalf("unexpected path status %d", r.status)
		}
	}
}
