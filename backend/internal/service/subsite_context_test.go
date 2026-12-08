//go:build unit

package service

import (
	"bytes"
	"encoding/base64"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestSanitizeSubsiteLogoURL(t *testing.T) {
	// Empty clears logo
	emptyOut, err := SanitizeSubsiteLogoURL("   ")
	require.NoError(t, err)
	require.Equal(t, "", emptyOut)

	// HTTPS & relative path allowed
	httpsOut, err := SanitizeSubsiteLogoURL("https://cdn.example.com/logo.png")
	require.NoError(t, err)
	require.Equal(t, "https://cdn.example.com/logo.png", httpsOut)

	relOut, err := SanitizeSubsiteLogoURL("/assets/brand.png")
	require.NoError(t, err)
	require.Equal(t, "/assets/brand.png", relOut)

	// Disallowed schemes
	for _, bad := range []string{
		"http://cdn.example.com/logo.png",
		"javascript:alert(1)",
		"//evil.example.com/logo.png",
	} {
		_, err := SanitizeSubsiteLogoURL(bad)
		require.Error(t, err, "expected error for %s", bad)
	}

	// Valid PNG magic bytes
	pngBytes := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52}
	pngURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)
	outPNG, err := SanitizeSubsiteLogoURL(pngURI)
	require.NoError(t, err)
	require.Equal(t, pngURI, outPNG)

	// Valid GIF magic bytes
	gifBytes := append([]byte("GIF89a"), make([]byte, 16)...)
	gifURI := "data:image/gif;base64," + base64.StdEncoding.EncodeToString(gifBytes)
	outGIF, err := SanitizeSubsiteLogoURL(gifURI)
	require.NoError(t, err)
	require.Equal(t, gifURI, outGIF)

	// Valid WebP magic bytes
	webpBytes := append([]byte("RIFF\x24\x00\x00\x00WEBPVP8 "), make([]byte, 16)...)
	webpURI := "data:image/webp;base64," + base64.StdEncoding.EncodeToString(webpBytes)
	outWebP, err := SanitizeSubsiteLogoURL(webpURI)
	require.NoError(t, err)
	require.Equal(t, webpURI, outWebP)

	// Valid JPEG magic bytes
	jpegBytes := append([]byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00}, make([]byte, 16)...)
	jpegURI := "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(jpegBytes)
	outJPEG, err := SanitizeSubsiteLogoURL(jpegURI)
	require.NoError(t, err)
	require.Equal(t, jpegURI, outJPEG)

	// SVG data URI must be rejected
	svgBytes := []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)
	svgURI := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString(svgBytes)
	_, err = SanitizeSubsiteLogoURL(svgURI)
	require.Error(t, err)

	// Spoofed MIME (claims image/png, payload is SVG/HTML) must be rejected by magic-byte sniffing
	spoofURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(svgBytes)
	_, err = SanitizeSubsiteLogoURL(spoofURI)
	require.Error(t, err)

	// Exceeding 300KB decoded limit must be rejected
	oversized := bytes.Repeat([]byte{0xAA}, SubsiteMaxLogoDecodedBytes+128)
	copy(oversized, pngBytes)
	oversizedURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(oversized)
	_, err = SanitizeSubsiteLogoURL(oversizedURI)
	require.Error(t, err)
}
