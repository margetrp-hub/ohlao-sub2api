//go:build embed || unit

package web

import (
	"net/http"
	"path"
	"strings"
)

// Vite emits content-hashed filenames under assets/, so the backend can apply
// immutable caching without relying on a reverse proxy to classify paths.
const staticAssetsCacheControl = "public, max-age=31536000, immutable"

// missingAssetCacheControl prevents browsers and CDNs from caching a 404 for a
// missing file under assets/ during a blue-green or process-level version switch.
const missingAssetCacheControl = "no-store"

// isEmbeddedAssetPath reports whether a cleaned URL path is under assets/ or react/assets/.
func isEmbeddedAssetPath(cleanPath string) bool {
	trimmed := strings.TrimPrefix(cleanPath, "/")
	return strings.HasPrefix(trimmed, "assets/") || strings.HasPrefix(trimmed, "react/assets/")
}

// isFingerprintedEmbeddedAssetPath reports whether a cleaned URL path refers to
// a fingerprinted Vite / bundle asset whose filename ends with "-<hash>"
// (8-char URL-safe Vite hash or 10..16-char alphanumeric/hex bundle hash).
func isFingerprintedEmbeddedAssetPath(cleanPath string) bool {
	cleanPath = strings.TrimPrefix(cleanPath, "/")
	if !strings.HasPrefix(cleanPath, "assets/") && !strings.HasPrefix(cleanPath, "react/assets/") {
		return false
	}

	filename := path.Base(cleanPath)
	extension := path.Ext(filename)
	stem := strings.TrimSuffix(filename, extension)
	if extension == "" {
		return false
	}

	// Vite default 8-char URL-safe hash (allows '_' and '-').
	if isMatchedFingerprintSuffix(stem, 8, true) {
		return true
	}
	// Longer content hashes (e.g., 12-char homepage/theme sha256 prefixes) avoid '-'
	// so hyphenated component names like "foo-bar-card.css" do not false-positive.
	for _, length := range []int{16, 12, 10} {
		if isMatchedFingerprintSuffix(stem, length, false) {
			return true
		}
	}
	return false
}

func isMatchedFingerprintSuffix(stem string, length int, allowHyphen bool) bool {
	delimiterIndex := len(stem) - length - 1
	if delimiterIndex < 1 || stem[delimiterIndex] != '-' {
		return false
	}
	fingerprint := stem[delimiterIndex+1:]
	hasDigit := false
	for _, char := range fingerprint {
		switch {
		case char >= '0' && char <= '9':
			hasDigit = true
		case (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || char == '_':
		case allowHyphen && char == '-':
		default:
			return false
		}
	}
	return allowHyphen || hasDigit
}

// applyStaticAssetCacheHeaders sets Cache-Control for long-cacheable static paths.
// index.html / SPA routes must keep no-cache and are not handled here.
func applyStaticAssetCacheHeaders(header http.Header, cleanPath string) {
	if header == nil || !isFingerprintedEmbeddedAssetPath(cleanPath) {
		return
	}
	header.Set("Cache-Control", staticAssetsCacheControl)
}
