package product

import (
	"bytes"
	"image"
	"image/jpeg"
	"image/png"
	"path"
	"testing"
)

func TestNormalizeImage(t *testing.T) {
	for _, tc := range []struct {
		extension, mime string
		encode          func(*bytes.Buffer, image.Image) error
	}{
		{"png", "image/png", func(w *bytes.Buffer, i image.Image) error { return png.Encode(w, i) }},
		{"jpg", "image/jpeg", func(w *bytes.Buffer, i image.Image) error { return jpeg.Encode(w, i, nil) }},
	} {
		var in bytes.Buffer
		if err := tc.encode(&in, image.NewRGBA(image.Rect(0, 0, 8, 8))); err != nil {
			t.Fatal(err)
		}
		name, bytes, err := NormalizeImage("a."+tc.extension, tc.mime, in.Bytes())
		if err != nil || !ManagedImage(path.Base(name)) {
			t.Fatalf("normalize: %q %v", name, err)
		}
		if !pngSignature(bytes) {
			t.Fatal("output is not a PNG")
		}
	}
	var original bytes.Buffer
	if err := png.Encode(&original, image.NewRGBA(image.Rect(0, 0, 8, 8))); err != nil {
		t.Fatal(err)
	}
	corrupt := original.Bytes()
	corrupt[len(corrupt)-13] ^= 0xff // Corrupt IDAT's CRC while retaining the PNG trailer.
	if _, _, err := NormalizeImage("corrupt.png", "image/png", corrupt); err == nil {
		t.Fatal("accepted a corrupt PNG")
	}

	var wide bytes.Buffer
	if err := png.Encode(&wide, image.NewRGBA(image.Rect(0, 0, 4097, 1))); err != nil {
		t.Fatal(err)
	}
	if _, _, err := NormalizeImage("wide.png", "image/png", wide.Bytes()); err == nil {
		t.Fatal("accepted excessive dimensions")
	}
}

func pngSignature(data []byte) bool {
	_, err := png.Decode(bytes.NewReader(data))
	return err == nil
}
