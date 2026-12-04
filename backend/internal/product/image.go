package product

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"path"
	"regexp"
	"strings"

	_ "golang.org/x/image/webp"
)

const MaxImageBytes = 5 << 20

var managedImage = regexp.MustCompile(`^upload-[0-9a-f]{64}\.(png|jpg)$`)

func ManagedImage(name string) bool { return managedImage.MatchString(name) }

var ErrImageTooLarge = errors.New("Image must fit within 5 MiB")

type imageOutput struct{ bytes.Buffer }

func (out *imageOutput) Write(p []byte) (int, error) {
	if out.Len()+len(p) > MaxImageBytes {
		return 0, ErrImageTooLarge
	}
	return out.Buffer.Write(p)
}

// NormalizeImage verifies bytes before decoding and only retains re-encoded pixels.
func NormalizeImage(filename, declared string, data []byte) (string, []byte, error) {
	if len(data) > MaxImageBytes {
		return "", nil, ErrImageTooLarge
	}
	expected := map[string]string{".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}[strings.ToLower(path.Ext(filename))]
	if expected == "" || http.DetectContentType(data) != expected || (declared != "" && declared != "application/octet-stream" && declared != expected) {
		return "", nil, errors.New("Choose a JPEG, PNG or WebP whose file extension and content match")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || "image/"+format != expected {
		return "", nil, errors.New("The image header is invalid")
	}
	if cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width > 4096 || cfg.Height > 4096 || cfg.Width*cfg.Height > 8_000_000 {
		return "", nil, errors.New("Image dimensions must fit within 4096 × 4096 and 8 million pixels")
	}
	if (format == "jpeg" && !bytes.HasSuffix(data, []byte{0xff, 0xd9})) ||
		(format == "png" && !bytes.HasSuffix(data, []byte{0, 0, 0, 0, 'I', 'E', 'N', 'D', 0xae, 0x42, 0x60, 0x82})) ||
		(format == "webp" && uint64(binary.LittleEndian.Uint32(data[4:8]))+8 != uint64(len(data))) {
		return "", nil, errors.New("The image is incomplete or contains trailing data")
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil || img.Bounds().Dx() != cfg.Width || img.Bounds().Dy() != cfg.Height {
		return "", nil, errors.New("The image could not be decoded")
	}
	if format == "jpeg" {
		img = orient(img, jpegOrientation(data))
	}
	var out imageOutput
	extension := "png"
	if opaque, ok := img.(interface{ Opaque() bool }); format == "jpeg" || (format == "webp" && ok && opaque.Opaque()) {
		extension = "jpg"
		err = jpeg.Encode(&out, img, &jpeg.Options{Quality: 90})
	} else {
		err = png.Encode(&out, img)
	}
	if err != nil {
		return "", nil, err
	}
	// Digest the normalized bytes so browser and deployment caches are immutable.
	name := fmt.Sprintf("upload-%x.%s", sha256.Sum256(out.Bytes()), extension)
	return "/images/products/" + name, out.Bytes(), nil
}
