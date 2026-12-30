package sysutil

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

// RuntimeBinaryDirEnv optionally overrides the writable runtime directory used
// for staged self-updates when the primary binary directory is read-only
// (e.g. hardened containers with read_only: true or root-owned /usr/local/bin).
const RuntimeBinaryDirEnv = "SUB2API_RUNTIME_DIR"

// BaseImageMarkerFile records the SHA256 digest of the base read-only image
// binary that a staged runtime binary supersedes. When a container image is
// explicitly upgraded, the digest changes and stale staged binaries are ignored.
const BaseImageMarkerFile = "base-image-sha256"

// RuntimeBinaryName returns the platform-appropriate service executable name.
func RuntimeBinaryName() string {
	if runtime.GOOS == "windows" {
		return "sub2api.exe"
	}
	return "sub2api"
}

// RuntimeBinaryCandidates returns ordered, deduplicated writable candidate
// directories where in-place updates can stage the active executable when the
// base binary directory is read-only.
func RuntimeBinaryCandidates() []string {
	var raw []string
	if v := strings.TrimSpace(os.Getenv(RuntimeBinaryDirEnv)); v != "" {
		raw = append(raw, v)
	}
	if dataDir := strings.TrimSpace(os.Getenv("DATA_DIR")); dataDir != "" {
		raw = append(raw, filepath.Join(dataDir, ".runtime"))
	}
	if runtime.GOOS != "windows" {
		if info, err := os.Stat("/app/data"); err == nil && info.IsDir() {
			raw = append(raw, "/app/data/.runtime")
		}
	}

	seen := make(map[string]struct{}, len(raw))
	out := make([]string, 0, len(raw))
	for _, dir := range raw {
		abs, err := filepath.Abs(filepath.Clean(dir))
		if err != nil {
			continue
		}
		if _, dup := seen[abs]; dup {
			continue
		}
		seen[abs] = struct{}{}
		out = append(out, abs)
	}
	return out
}

// FileSHA256 computes the lowercase hex SHA256 digest of a regular file.
func FileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer func() { _ = f.Close() }()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// ResolveReloadBinaryPath resolves the executable that the blue-green
// supervisor should spawn on worker startup or hot-reload.
//
// In standard deployments (or containers launched via docker-entrypoint.sh from
// /app/data/.runtime/sub2api), this follows symlinks on entrypointPath directly.
// When the service was launched from a read-only base binary (e.g. /app/sub2api
// under readOnlyRootFilesystem without entrypoint staging) and UpdateService
// staged a newer binary into a writable runtime directory matching the base
// binary's SHA256 marker, the staged binary is returned so zero-downtime hot
// reload succeeds transparently.
func ResolveReloadBinaryPath(entrypointPath string) string {
	return resolveReloadBinaryPathWithCandidates(entrypointPath, RuntimeBinaryCandidates())
}

func resolveReloadBinaryPathWithCandidates(entrypointPath string, candidates []string) string {
	baseTarget := filepath.Clean(entrypointPath)
	if resolved, err := filepath.EvalSymlinks(entrypointPath); err == nil && resolved != "" {
		if abs, absErr := filepath.Abs(resolved); absErr == nil {
			baseTarget = filepath.Clean(abs)
		}
	}

	baseDir := filepath.Clean(filepath.Dir(baseTarget))
	for _, dir := range candidates {
		if filepath.Clean(dir) == baseDir {
			// Already running directly from a staged runtime directory.
			return baseTarget
		}
	}

	baseHash, err := FileSHA256(baseTarget)
	if err != nil || baseHash == "" {
		return baseTarget
	}

	binName := RuntimeBinaryName()
	for _, dir := range candidates {
		markerBytes, readErr := os.ReadFile(filepath.Join(dir, BaseImageMarkerFile))
		if readErr != nil {
			continue
		}
		if strings.TrimSpace(string(markerBytes)) != baseHash {
			continue
		}
		staged := filepath.Join(dir, binName)
		if err := VerifyBinaryForCurrentPlatform(staged); err == nil {
			return staged
		}
	}

	return baseTarget
}
