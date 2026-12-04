package product

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"math/rand/v2"
	"path"
	"testing"
)

func testJPEG(t *testing.T, img image.Image, orientation uint16) []byte {
	t.Helper()
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	if orientation == 0 {
		return out.Bytes()
	}
	tiff := []byte{'M', 'M', 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0}
	binary.BigEndian.PutUint16(tiff[18:], orientation)
	body := append([]byte("Exif\x00\x00"), tiff...)
	segment := append([]byte{0xff, 0xe1, 0, byte(len(body) + 2)}, body...)
	return append(append([]byte{0xff, 0xd8}, segment...), out.Bytes()[2:]...)
}

func TestNormalizeImageAppliesOrientation(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 32, 16))
	for y := range 16 {
		for x := range 32 {
			c := color.RGBA{255, 255, 255, 255}
			if x < 16 {
				c = color.RGBA{255, 0, 0, 255}
			}
			src.Set(x, y, c)
		}
	}
	for _, tc := range []struct {
		orientation        uint16
		width, height      int
		redX, redY, wX, wY int
	}{
		{1, 32, 16, 4, 8, 28, 8},
		{2, 32, 16, 28, 8, 4, 8},
		{3, 32, 16, 28, 8, 4, 8},
		{4, 32, 16, 4, 8, 28, 8},
		{5, 16, 32, 8, 4, 8, 28},
		{6, 16, 32, 8, 4, 8, 28},
		{7, 16, 32, 8, 28, 8, 4},
		{8, 16, 32, 8, 28, 8, 4},
	} {
		_, data, err := NormalizeImage("a.jpg", "image/jpeg", testJPEG(t, src, tc.orientation))
		if err != nil {
			t.Fatal(err)
		}
		got, _, err := image.Decode(bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		if got.Bounds().Dx() != tc.width || got.Bounds().Dy() != tc.height {
			t.Fatalf("orientation %d: size %v", tc.orientation, got.Bounds())
		}
		_, redGreen, _, _ := got.At(tc.redX, tc.redY).RGBA()
		_, whiteGreen, _, _ := got.At(tc.wX, tc.wY).RGBA()
		if redGreen > 0x4000 || whiteGreen < 0xc000 {
			t.Fatalf("orientation %d: pixels are in the wrong place", tc.orientation)
		}
	}
}

func TestNormalizeImageKeepsPhotosAsJPEG(t *testing.T) {
	photo := image.NewRGBA(image.Rect(0, 0, 3000, 2000))
	random := rand.New(rand.NewPCG(1, 2))
	for i := 0; i < len(photo.Pix); i += 4 {
		grey := uint8(110 + random.IntN(36))
		photo.Pix[i], photo.Pix[i+1], photo.Pix[i+2], photo.Pix[i+3] = grey, grey+uint8(random.IntN(20)), grey, 255
	}
	name, data, err := NormalizeImage("photo.jpg", "image/jpeg", testJPEG(t, photo, 0))
	if err != nil {
		t.Fatal(err)
	}
	if path.Ext(name) != ".jpg" || !ManagedImage(path.Base(name)) {
		t.Fatalf("name %q", name)
	}
	if _, format, err := image.DecodeConfig(bytes.NewReader(data)); err != nil || format != "jpeg" {
		t.Fatalf("format %q %v", format, err)
	}
	if bytes.Contains(data, []byte("Exif")) {
		t.Fatal("metadata kept")
	}
}
