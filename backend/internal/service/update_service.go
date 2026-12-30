package service

import (
	"archive/tar"
	"archive/zip"
	"bufio"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/sysutil"
)

var (
	ErrNoUpdateAvailable         = infraerrors.Conflict("ALREADY_UP_TO_DATE", "no update available; current version is latest")
	ErrRollbackVersionNotAllowed = infraerrors.BadRequest("ROLLBACK_VERSION_NOT_ALLOWED", "version is not in the allowed rollback list")
	ErrInPlaceUpdateDisabled     = infraerrors.Conflict("IN_PLACE_UPDATE_DISABLED", "in-place updates are disabled by UPDATE_DISABLE_IN_PLACE")
	ErrUpdateDirReadOnly         = infraerrors.Conflict("UPDATE_DIR_READ_ONLY", "binary directory is read-only and no writable runtime directory is available; mount a writable DATA_DIR (e.g. /app/data) or set SUB2API_RUNTIME_DIR")
	ErrUpdateDirNoExec           = infraerrors.Conflict("UPDATE_DIR_NOEXEC", "target update directory is mounted noexec or lacks execute permission; remount with exec or point SUB2API_RUNTIME_DIR to an executable writable directory")
)

const (
	updateCacheKey = "update_check_cache"
	updateCacheTTL = 1200 // 20 minutes
	// Default GitHub repository used for update checks (override via UPDATE_GITHUB_REPO).
	defaultUpdateGitHubRepo = "ohlao/ohlao-sub2api"
	legacyUpdateGitHubRepo  = "margetrp-hub/ohlao-sub2api"

	// Security: allowed download domains for updates
	allowedDownloadHost = "github.com"
	allowedAssetHost    = "objects.githubusercontent.com"

	// Security: max download size (500MB)
	maxDownloadSize = 500 * 1024 * 1024

	// Rollback: expose at most the 3 most recent versions older than current
	maxRollbackVersions = 3
	// Fetch a few extra releases so filtering (current/newer/prerelease) still leaves enough candidates
	rollbackFetchPageSize = 15
)

// UpdateCache defines cache operations for update service
type UpdateCache interface {
	GetUpdateInfo(ctx context.Context) (string, error)
	SetUpdateInfo(ctx context.Context, data string, ttl time.Duration) error
}

// GitHubReleaseClient 获取 GitHub release 信息的接口
type GitHubReleaseClient interface {
	FetchLatestRelease(ctx context.Context, repo string) (*GitHubRelease, error)
	FetchRecentReleases(ctx context.Context, repo string, perPage int) ([]*GitHubRelease, error)
	DownloadFile(ctx context.Context, url, dest string, maxSize int64) error
	FetchChecksumFile(ctx context.Context, url string) ([]byte, error)
}

// UpdateService handles software updates
type UpdateService struct {
	cache          UpdateCache
	githubClient   GitHubReleaseClient
	githubRepo     string
	currentVersion string
	buildType      string // "source" for manual builds, "release" for CI builds

	// Optional test seams; nil uses production sysutil implementations.
	executablePathFn    func() (string, error)
	verifyBinaryFn      func(ctx context.Context, path string) error
	runtimeBinaryDirsFn func() []string
	mkTempDirFn         func(dir, pattern string) (string, error)
}

// NewUpdateService creates a new UpdateService
func NewUpdateService(cache UpdateCache, githubClient GitHubReleaseClient, version, buildType string) *UpdateService {
	return NewUpdateServiceForRepo(cache, githubClient, version, buildType, configuredUpdateGitHubRepo())
}

// NewUpdateServiceForRepo creates an update service with an explicit release repository.
func NewUpdateServiceForRepo(
	cache UpdateCache,
	githubClient GitHubReleaseClient,
	version string,
	buildType string,
	repo string,
) *UpdateService {
	if !isValidGitHubRepo(repo) {
		repo = defaultUpdateGitHubRepo
	}
	return &UpdateService{
		cache:          cache,
		githubClient:   githubClient,
		githubRepo:     repo,
		currentVersion: version,
		buildType:      buildType,
	}
}

func configuredUpdateGitHubRepo() string {
	if repo := strings.TrimSpace(os.Getenv("UPDATE_GITHUB_REPO")); isValidGitHubRepo(repo) {
		if strings.EqualFold(repo, legacyUpdateGitHubRepo) {
			return defaultUpdateGitHubRepo
		}
		return repo
	}
	return defaultUpdateGitHubRepo
}

func isValidGitHubRepo(repo string) bool {
	parts := strings.Split(repo, "/")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return false
	}
	for _, part := range parts {
		for _, char := range part {
			if (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') ||
				(char >= '0' && char <= '9') || char == '-' || char == '_' || char == '.' {
				continue
			}
			return false
		}
	}
	return true
}

// UpdateInfo contains update information
type UpdateInfo struct {
	CurrentVersion   string       `json:"current_version"`
	LatestVersion    string       `json:"latest_version"`
	HasUpdate        bool         `json:"has_update"`
	ReleaseInfo      *ReleaseInfo `json:"release_info,omitempty"`
	Cached           bool         `json:"cached"`
	Warning          string       `json:"warning,omitempty"`
	UpdateRepository string       `json:"update_repository"`
	BuildType        string       `json:"build_type"` // "source" or "release"
}

// ReleaseInfo contains GitHub release details
type ReleaseInfo struct {
	Name        string  `json:"name"`
	Body        string  `json:"body"`
	PublishedAt string  `json:"published_at"`
	HTMLURL     string  `json:"html_url"`
	Assets      []Asset `json:"assets,omitempty"`
}

// Asset represents a release asset
type Asset struct {
	Name        string `json:"name"`
	DownloadURL string `json:"download_url"`
	Size        int64  `json:"size"`
}

// GitHubRelease represents GitHub API response
type GitHubRelease struct {
	TagName     string        `json:"tag_name"`
	Name        string        `json:"name"`
	Body        string        `json:"body"`
	PublishedAt string        `json:"published_at"`
	HTMLURL     string        `json:"html_url"`
	Draft       bool          `json:"draft"`
	Prerelease  bool          `json:"prerelease"`
	Assets      []GitHubAsset `json:"assets"`
}

// RollbackVersion describes a release version the system can roll back to
type RollbackVersion struct {
	Version     string `json:"version"` // without "v" prefix, e.g. "0.1.146"
	PublishedAt string `json:"published_at"`
	HTMLURL     string `json:"html_url"`
}

type GitHubAsset struct {
	Name               string `json:"name"`
	URL                string `json:"url"`
	BrowserDownloadURL string `json:"browser_download_url"`
	Size               int64  `json:"size"`
}

func releaseAssetDownloadURL(asset GitHubAsset) string {
	if apiURL := strings.TrimSpace(asset.URL); apiURL != "" {
		return apiURL
	}
	return strings.TrimSpace(asset.BrowserDownloadURL)
}

// CheckUpdate checks for available updates
func (s *UpdateService) CheckUpdate(ctx context.Context, force bool) (*UpdateInfo, error) {
	// Try cache first
	if !force {
		if cached, err := s.getFromCache(ctx); err == nil && cached != nil {
			return cached, nil
		}
	}

	// Fetch from GitHub
	info, err := s.fetchLatestRelease(ctx)
	if err != nil {
		// Return cached on error
		if cached, cacheErr := s.getFromCache(ctx); cacheErr == nil && cached != nil {
			cached.Warning = "Using cached data: " + err.Error()
			return cached, nil
		}
		return &UpdateInfo{
			CurrentVersion:   s.currentVersion,
			LatestVersion:    s.currentVersion,
			HasUpdate:        false,
			Warning:          err.Error(),
			UpdateRepository: s.githubRepo,
			BuildType:        s.buildType,
		}, nil
	}

	// Cache result
	s.saveToCache(ctx, info)
	return info, nil
}

func (s *UpdateService) ensureInPlaceUpdateEnabled() error {
	// A one-click update is supported for both source and release binaries when
	// the running filesystem is writable. Operators that require immutable
	// image-only deployments can explicitly disable the endpoint.
	if value := strings.TrimSpace(os.Getenv("UPDATE_DISABLE_IN_PLACE")); value == "1" || strings.EqualFold(value, "true") || strings.EqualFold(value, "yes") {
		return ErrInPlaceUpdateDisabled
	}
	return nil
}

// PerformUpdate downloads and applies the update
// Uses atomic file replacement pattern for safe in-place updates
func (s *UpdateService) PerformUpdate(ctx context.Context) error {
	if err := s.ensureInPlaceUpdateEnabled(); err != nil {
		return err
	}
	info, err := s.CheckUpdate(ctx, true)
	if err != nil {
		return err
	}

	if !info.HasUpdate {
		return ErrNoUpdateAvailable
	}

	return s.applyReleaseAssets(ctx, info.ReleaseInfo.Assets)
}

// applyReleaseAssets downloads the platform archive from the given release assets,
// verifies its checksum, and atomically swaps the running binary.
// Shared by PerformUpdate (latest) and RollbackToVersion (specific older version).
func (s *UpdateService) applyReleaseAssets(ctx context.Context, releaseAssets []Asset) error {
	// Find matching archive and checksum for current platform
	archiveName := s.getArchiveName()
	var downloadURL string
	var checksumURL string
	var archiveFileName string

	for _, asset := range releaseAssets {
		if strings.Contains(asset.Name, archiveName) && !strings.HasSuffix(asset.Name, ".txt") {
			downloadURL = asset.DownloadURL
			archiveFileName = releaseAssetFileName(asset.Name)
		}
		if asset.Name == "checksums.txt" {
			checksumURL = asset.DownloadURL
		}
	}

	if downloadURL == "" {
		return fmt.Errorf("no compatible release found for %s/%s", runtime.GOOS, runtime.GOARCH)
	}

	// SECURITY: Validate download URL is from trusted domain
	if err := validateDownloadURL(downloadURL); err != nil {
		return fmt.Errorf("invalid download URL: %w", err)
	}
	if checksumURL != "" {
		if err := validateDownloadURL(checksumURL); err != nil {
			return fmt.Errorf("invalid checksum URL: %w", err)
		}
	}

	// Resolve canonical on-disk executable path (safe across multiple hot reloads on Linux
	// where /proc/self/exe would otherwise follow a renamed ".backup" inode).
	exePath, err := s.resolveExecutablePath()
	if err != nil {
		return fmt.Errorf("failed to get executable path: %w", err)
	}

	targetPath, tempDir, stagedFromBase, err := s.prepareUpdateTarget(exePath)
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(tempDir) }()

	// Download archive
	// Keep the release asset name on disk. GitHub's authenticated asset API URL
	// ends in a numeric asset ID, which is not the archive name used by checksums.txt.
	if archiveFileName == "" || archiveFileName == "." || archiveFileName == string(filepath.Separator) {
		return fmt.Errorf("invalid release archive name")
	}
	archivePath := filepath.Join(tempDir, archiveFileName)
	if err := s.downloadFile(ctx, downloadURL, archivePath); err != nil {
		return fmt.Errorf("download failed: %w", err)
	}

	// Verify checksum if available
	if checksumURL != "" {
		if err := s.verifyChecksum(ctx, archivePath, checksumURL); err != nil {
			return fmt.Errorf("checksum verification failed: %w", err)
		}
	}

	// Extract binary from archive (preserve .exe extension on Windows so preflight CreateProcess succeeds)
	extractedName := sysutil.RuntimeBinaryName()
	newBinaryPath := filepath.Join(tempDir, extractedName)
	if err := s.extractBinary(archivePath, newBinaryPath); err != nil {
		return fmt.Errorf("extraction failed: %w", err)
	}

	// Set executable permission before verification and replacement
	if err := os.Chmod(newBinaryPath, 0755); err != nil {
		return fmt.Errorf("chmod failed: %w", err)
	}

	// Verify executable format, CPU architecture, and runnable preflight check
	// BEFORE touching the active binary on disk.
	if err := s.verifyBinary(ctx, newBinaryPath); err != nil {
		if sysutil.IsReadOnlyOrPermissionError(err) || strings.Contains(strings.ToLower(err.Error()), "permission denied") {
			return ErrUpdateDirNoExec.WithCause(err)
		}
		return fmt.Errorf("binary verification failed: %w", err)
	}

	// Atomic replacement using rename pattern:
	// 1. Preserve current binary at targetPath.backup (rename existing target, or copy read-only base on first fallback)
	// 2. Rename new -> targetPath (atomic on Unix, same filesystem)
	// If step 2 fails, restore backup
	backupPath := targetPath + ".backup"

	// Remove old backup if exists; if locked by a retiring process (e.g. on Windows), move it aside.
	if removeErr := os.Remove(backupPath); removeErr != nil && !os.IsNotExist(removeErr) {
		_ = os.Rename(backupPath, fmt.Sprintf("%s.old.%d", backupPath, time.Now().UnixNano()))
	}

	hadExistingTarget := false
	if _, statErr := os.Stat(targetPath); statErr == nil {
		hadExistingTarget = true
		if err := os.Rename(targetPath, backupPath); err != nil {
			return fmt.Errorf("backup failed: %w", err)
		}
	} else if stagedFromBase {
		if err := copyFileAtomic(exePath, backupPath, tempDir); err != nil {
			return fmt.Errorf("backup base binary failed: %w", err)
		}
	} else {
		return fmt.Errorf("backup failed: %w", statErr)
	}

	// Step 2: Move new binary to target location (atomic, same filesystem)
	if err := os.Rename(newBinaryPath, targetPath); err != nil {
		// Restore backup on failure
		if hadExistingTarget {
			if restoreErr := os.Rename(backupPath, targetPath); restoreErr != nil {
				return fmt.Errorf("replace failed and restore failed: %w (restore error: %v)", err, restoreErr)
			}
		} else {
			_ = os.Remove(backupPath)
		}
		return fmt.Errorf("replace failed (restored backup): %w", err)
	}

	// When updating from a read-only base binary into a writable runtime dir,
	// record base-image-sha256 so the blue-green supervisor loads targetPath on
	// reload while automatically superseding it if the container image is later upgraded.
	if stagedFromBase {
		if baseHash, hashErr := sysutil.FileSHA256(exePath); hashErr == nil && baseHash != "" {
			markerPath := filepath.Join(filepath.Dir(targetPath), sysutil.BaseImageMarkerFile)
			tmpMarker := filepath.Join(tempDir, sysutil.BaseImageMarkerFile)
			if writeErr := os.WriteFile(tmpMarker, []byte(baseHash+"\n"), 0o644); writeErr == nil {
				_ = os.Rename(tmpMarker, markerPath)
			}
		}
	}

	// Success - backup file is kept for rollback capability
	// It will be cleaned up on next successful update
	return nil
}

func (s *UpdateService) prepareUpdateTarget(exePath string) (string, string, bool, error) {
	exeDir := filepath.Dir(exePath)
	tempDir, err := s.mkTempDir(exeDir, ".sub2api-update-*")
	if err == nil {
		return exePath, tempDir, false, nil
	}
	if !sysutil.IsReadOnlyOrPermissionError(err) {
		return "", "", false, fmt.Errorf("failed to create temp dir: %w", err)
	}

	// Base binary directory is read-only (e.g. hardened container rootfs).
	// Fall back to a writable persistent runtime directory such as DATA_DIR/.runtime.
	binName := sysutil.RuntimeBinaryName()
	cleanExeDir := filepath.Clean(exeDir)
	for _, candidateDir := range s.resolveRuntimeBinaryDirs() {
		if filepath.Clean(candidateDir) == cleanExeDir {
			continue
		}
		if mkErr := os.MkdirAll(candidateDir, 0o755); mkErr != nil {
			continue
		}
		fallbackTemp, tmpErr := s.mkTempDir(candidateDir, ".sub2api-update-*")
		if tmpErr != nil {
			continue
		}
		return filepath.Join(candidateDir, binName), fallbackTemp, true, nil
	}

	return "", "", false, ErrUpdateDirReadOnly.WithCause(err)
}

func (s *UpdateService) mkTempDir(dir, pattern string) (string, error) {
	if s.mkTempDirFn != nil {
		return s.mkTempDirFn(dir, pattern)
	}
	return os.MkdirTemp(dir, pattern)
}

func (s *UpdateService) resolveRuntimeBinaryDirs() []string {
	if s.runtimeBinaryDirsFn != nil {
		return s.runtimeBinaryDirsFn()
	}
	return sysutil.RuntimeBinaryCandidates()
}

func copyFileAtomic(srcPath, destPath, tempDir string) error {
	src, err := os.Open(srcPath)
	if err != nil {
		return err
	}
	defer func() { _ = src.Close() }()

	tmpCopy := filepath.Join(tempDir, filepath.Base(destPath)+".copy")
	dst, err := os.OpenFile(tmpCopy, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(dst, src); err != nil {
		_ = dst.Close()
		_ = os.Remove(tmpCopy)
		return err
	}
	if err := dst.Close(); err != nil {
		_ = os.Remove(tmpCopy)
		return err
	}
	return os.Rename(tmpCopy, destPath)
}

func releaseAssetFileName(rawName string) string {
	name := strings.TrimSpace(rawName)
	if name == "" {
		return ""
	}
	return filepath.Base(name)
}

// Rollback restores the previous version
func (s *UpdateService) Rollback() error {
	if err := s.ensureInPlaceUpdateEnabled(); err != nil {
		return err
	}
	exePath, err := s.resolveExecutablePath()
	if err != nil {
		return fmt.Errorf("failed to get executable path: %w", err)
	}

	targetPath := exePath
	backupFile := exePath + ".backup"
	if _, statErr := os.Stat(backupFile); os.IsNotExist(statErr) {
		found := false
		binName := sysutil.RuntimeBinaryName()
		for _, dir := range s.resolveRuntimeBinaryDirs() {
			candidateTarget := filepath.Join(dir, binName)
			candidateBackup := candidateTarget + ".backup"
			if _, candErr := os.Stat(candidateBackup); candErr == nil {
				targetPath = candidateTarget
				backupFile = candidateBackup
				found = true
				break
			}
		}
		if !found {
			return fmt.Errorf("no backup found")
		}
	}

	if err := sysutil.VerifyBinaryForCurrentPlatform(backupFile); err != nil {
		return fmt.Errorf("backup binary verification failed: %w", err)
	}

	// Atomic two-step swap (also safe on platforms that disallow renaming directly over an open executable)
	stagingOld := targetPath + ".rollback-old"
	_ = os.Remove(stagingOld)
	hadCurrent := false
	if _, statErr := os.Stat(targetPath); statErr == nil {
		if err := os.Rename(targetPath, stagingOld); err != nil {
			return fmt.Errorf("rollback staging failed: %w", err)
		}
		hadCurrent = true
	}

	if err := os.Rename(backupFile, targetPath); err != nil {
		if hadCurrent {
			_ = os.Rename(stagingOld, targetPath)
		}
		return fmt.Errorf("rollback failed: %w", err)
	}
	if hadCurrent {
		_ = os.Remove(stagingOld)
	}

	return nil
}

func (s *UpdateService) resolveExecutablePath() (string, error) {
	if s.executablePathFn != nil {
		return s.executablePathFn()
	}
	return sysutil.TargetExecutableFile("")
}

func (s *UpdateService) verifyBinary(ctx context.Context, path string) error {
	if s.verifyBinaryFn != nil {
		return s.verifyBinaryFn(ctx, path)
	}
	return sysutil.VerifyBinaryRunnable(ctx, path)
}

// ListRollbackVersions returns up to maxRollbackVersions release versions that are
// strictly older than the current version (the current version itself is excluded),
// newest first. Draft and prerelease entries are skipped.
func (s *UpdateService) ListRollbackVersions(ctx context.Context) ([]RollbackVersion, error) {
	if err := s.ensureInPlaceUpdateEnabled(); err != nil {
		return nil, err
	}
	releases, err := s.fetchRollbackCandidates(ctx)
	if err != nil {
		return nil, err
	}

	versions := make([]RollbackVersion, 0, len(releases))
	for _, r := range releases {
		versions = append(versions, RollbackVersion{
			Version:     strings.TrimPrefix(r.TagName, "v"),
			PublishedAt: r.PublishedAt,
			HTMLURL:     r.HTMLURL,
		})
	}
	return versions, nil
}

// RollbackToVersion downloads and installs a specific older version.
// The target must be one of the versions returned by ListRollbackVersions;
// anything else (including the current version) is rejected.
func (s *UpdateService) RollbackToVersion(ctx context.Context, version string) error {
	if err := s.ensureInPlaceUpdateEnabled(); err != nil {
		return err
	}
	target := strings.TrimPrefix(strings.TrimSpace(version), "v")
	if target == "" {
		return ErrRollbackVersionNotAllowed
	}

	releases, err := s.fetchRollbackCandidates(ctx)
	if err != nil {
		return err
	}

	var match *GitHubRelease
	for _, r := range releases {
		if strings.TrimPrefix(r.TagName, "v") == target {
			match = r
			break
		}
	}
	if match == nil {
		return ErrRollbackVersionNotAllowed
	}

	assets := make([]Asset, len(match.Assets))
	for i, a := range match.Assets {
		assets[i] = Asset{
			Name:        a.Name,
			DownloadURL: releaseAssetDownloadURL(a),
			Size:        a.Size,
		}
	}

	return s.applyReleaseAssets(ctx, assets)
}

// fetchRollbackCandidates fetches recent releases and keeps the newest
// maxRollbackVersions entries strictly older than the current version.
func (s *UpdateService) fetchRollbackCandidates(ctx context.Context) ([]*GitHubRelease, error) {
	releases, err := s.githubClient.FetchRecentReleases(ctx, s.githubRepo, rollbackFetchPageSize)
	if err != nil {
		return nil, err
	}

	seen := make(map[string]bool, len(releases))
	candidates := make([]*GitHubRelease, 0, maxRollbackVersions)
	for _, r := range releases {
		if r == nil || r.Draft || r.Prerelease {
			continue
		}
		v := strings.TrimPrefix(r.TagName, "v")
		if v == "" || seen[v] {
			continue
		}
		// Only versions strictly older than current (also excludes current itself)
		if compareVersions(v, s.currentVersion) >= 0 {
			continue
		}
		seen[v] = true
		candidates = append(candidates, r)
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		return compareVersions(
			strings.TrimPrefix(candidates[i].TagName, "v"),
			strings.TrimPrefix(candidates[j].TagName, "v"),
		) > 0
	})

	if len(candidates) > maxRollbackVersions {
		candidates = candidates[:maxRollbackVersions]
	}
	return candidates, nil
}

func (s *UpdateService) fetchLatestRelease(ctx context.Context) (*UpdateInfo, error) {
	release, err := s.githubClient.FetchLatestRelease(ctx, s.githubRepo)
	if err != nil {
		return nil, err
	}

	latestVersion := strings.TrimPrefix(release.TagName, "v")

	assets := make([]Asset, len(release.Assets))
	for i, a := range release.Assets {
		assets[i] = Asset{
			Name:        a.Name,
			DownloadURL: releaseAssetDownloadURL(a),
			Size:        a.Size,
		}
	}

	return &UpdateInfo{
		CurrentVersion:   s.currentVersion,
		LatestVersion:    latestVersion,
		HasUpdate:        compareVersions(s.currentVersion, latestVersion) < 0,
		UpdateRepository: s.githubRepo,
		ReleaseInfo: &ReleaseInfo{
			Name:        release.Name,
			Body:        release.Body,
			PublishedAt: release.PublishedAt,
			HTMLURL:     release.HTMLURL,
			Assets:      assets,
		},
		Cached:    false,
		BuildType: s.buildType,
	}, nil
}

func (s *UpdateService) downloadFile(ctx context.Context, downloadURL, dest string) error {
	return s.githubClient.DownloadFile(ctx, downloadURL, dest, maxDownloadSize)
}

func (s *UpdateService) getArchiveName() string {
	osName := runtime.GOOS
	arch := runtime.GOARCH
	return fmt.Sprintf("%s_%s", osName, arch)
}

// validateDownloadURL checks if the URL is from an allowed domain
// SECURITY: This prevents SSRF and ensures downloads only come from trusted GitHub domains
func validateDownloadURL(rawURL string) error {
	parsedURL, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("invalid URL: %w", err)
	}

	// Must be HTTPS
	if parsedURL.Scheme != "https" {
		return fmt.Errorf("only HTTPS URLs are allowed")
	}

	// The GitHub asset API endpoint is the only API URL accepted for downloads.
	// GitHub redirects it to a signed release-assets URL after authentication.
	host := parsedURL.Host
	if host == "api.github.com" {
		if parsedURL.User != nil || parsedURL.RawQuery != "" || parsedURL.Fragment != "" || !isGitHubAssetAPIPath(parsedURL.Path) {
			return fmt.Errorf("untrusted GitHub API download path: %s", parsedURL.Path)
		}
		return nil
	}

	// Check against allowed hosts
	// GitHub release URLs can be from github.com or objects.githubusercontent.com
	if host != allowedDownloadHost &&
		!strings.HasSuffix(host, "."+allowedDownloadHost) &&
		host != allowedAssetHost &&
		!strings.HasSuffix(host, "."+allowedAssetHost) {
		return fmt.Errorf("download from untrusted host: %s", host)
	}

	return nil
}

func isGitHubAssetAPIPath(path string) bool {
	parts := strings.Split(strings.Trim(path, "/"), "/")
	return len(parts) == 6 &&
		parts[0] == "repos" && parts[1] != "" && parts[2] != "" &&
		parts[3] == "releases" && parts[4] == "assets" && parts[5] != ""
}

func (s *UpdateService) verifyChecksum(ctx context.Context, filePath, checksumURL string) error {
	// Download checksums file
	checksumData, err := s.githubClient.FetchChecksumFile(ctx, checksumURL)
	if err != nil {
		return fmt.Errorf("failed to download checksums: %w", err)
	}

	// Calculate file hash
	f, err := os.Open(filePath)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()

	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return err
	}
	actualHash := hex.EncodeToString(h.Sum(nil))

	// Find expected hash in checksums file
	fileName := filepath.Base(filePath)
	scanner := bufio.NewScanner(strings.NewReader(string(checksumData)))
	for scanner.Scan() {
		line := scanner.Text()
		parts := strings.Fields(line)
		if len(parts) == 2 && parts[1] == fileName {
			if parts[0] == actualHash {
				return nil
			}
			return fmt.Errorf("checksum mismatch: expected %s, got %s", parts[0], actualHash)
		}
	}

	return fmt.Errorf("checksum not found for %s", fileName)
}

func (s *UpdateService) extractBinary(archivePath, destPath string) error {
	if strings.HasSuffix(strings.ToLower(archivePath), ".zip") {
		return extractBinaryFromZip(archivePath, destPath)
	}

	f, err := os.Open(archivePath)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()

	var reader io.Reader = f

	// Handle gzip compression
	if strings.HasSuffix(archivePath, ".gz") || strings.HasSuffix(archivePath, ".tar.gz") || strings.HasSuffix(archivePath, ".tgz") {
		gzr, err := gzip.NewReader(f)
		if err != nil {
			return err
		}
		defer func() { _ = gzr.Close() }()
		reader = gzr
	}

	// Handle tar archive
	if strings.Contains(archivePath, ".tar") {
		tr := tar.NewReader(reader)
		for {
			hdr, err := tr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				return err
			}

			// SECURITY: Prevent Zip Slip / Path Traversal attack
			// Only allow files with safe base names, no directory traversal
			baseName := filepath.Base(hdr.Name)

			// Check for path traversal attempts
			if strings.Contains(hdr.Name, "..") {
				return fmt.Errorf("path traversal attempt detected: %s", hdr.Name)
			}

			// Validate the entry is a regular file
			if hdr.Typeflag != tar.TypeReg {
				continue // Skip directories and special files
			}

			// Only extract the specific binary we need
			if baseName == "sub2api" || baseName == "sub2api.exe" {
				// Additional security: limit file size (max 500MB)
				const maxBinarySize = 500 * 1024 * 1024
				if hdr.Size > maxBinarySize {
					return fmt.Errorf("binary too large: %d bytes (max %d)", hdr.Size, maxBinarySize)
				}

				out, err := os.Create(destPath)
				if err != nil {
					return err
				}

				// Use LimitReader to prevent decompression bombs
				limited := io.LimitReader(tr, maxBinarySize)
				if _, err := io.Copy(out, limited); err != nil {
					_ = out.Close()
					return err
				}
				if err := out.Close(); err != nil {
					return err
				}
				return nil
			}
		}
		return fmt.Errorf("binary not found in archive")
	}

	// Direct copy for non-tar files (with size limit)
	const maxBinarySize = 500 * 1024 * 1024
	out, err := os.Create(destPath)
	if err != nil {
		return err
	}

	limited := io.LimitReader(reader, maxBinarySize)
	if _, err := io.Copy(out, limited); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

func extractBinaryFromZip(archivePath, destPath string) error {
	zr, err := zip.OpenReader(archivePath)
	if err != nil {
		return err
	}
	defer func() { _ = zr.Close() }()

	const maxBinarySize = 500 * 1024 * 1024
	for _, entry := range zr.File {
		cleanName := filepath.ToSlash(entry.Name)
		if strings.Contains(cleanName, "..") {
			return fmt.Errorf("path traversal attempt detected: %s", entry.Name)
		}
		if entry.FileInfo().IsDir() || !entry.Mode().IsRegular() {
			continue
		}
		baseName := filepath.Base(cleanName)
		if baseName != "sub2api" && baseName != "sub2api.exe" {
			continue
		}
		if entry.UncompressedSize64 > uint64(maxBinarySize) {
			return fmt.Errorf("binary too large: %d bytes (max %d)", entry.UncompressedSize64, maxBinarySize)
		}

		rc, err := entry.Open()
		if err != nil {
			return err
		}
		out, err := os.Create(destPath)
		if err != nil {
			_ = rc.Close()
			return err
		}
		limited := io.LimitReader(rc, maxBinarySize+1)
		written, copyErr := io.Copy(out, limited)
		_ = rc.Close()
		if copyErr != nil {
			_ = out.Close()
			return copyErr
		}
		if written > maxBinarySize {
			_ = out.Close()
			return fmt.Errorf("binary exceeds maximum allowed size (%d bytes)", maxBinarySize)
		}
		return out.Close()
	}
	return fmt.Errorf("binary not found in zip archive")
}

func (s *UpdateService) getFromCache(ctx context.Context) (*UpdateInfo, error) {
	data, err := s.cache.GetUpdateInfo(ctx)
	if err != nil {
		return nil, err
	}

	var cached struct {
		Latest      string       `json:"latest"`
		ReleaseInfo *ReleaseInfo `json:"release_info"`
		Timestamp   int64        `json:"timestamp"`
		Repository  string       `json:"repository"`
	}
	if err := json.Unmarshal([]byte(data), &cached); err != nil {
		return nil, err
	}
	if cached.Repository != s.githubRepo {
		return nil, fmt.Errorf("update cache belongs to repository %q", cached.Repository)
	}

	if time.Now().Unix()-cached.Timestamp > updateCacheTTL {
		return nil, fmt.Errorf("cache expired")
	}

	return &UpdateInfo{
		CurrentVersion:   s.currentVersion,
		LatestVersion:    cached.Latest,
		HasUpdate:        compareVersions(s.currentVersion, cached.Latest) < 0,
		UpdateRepository: s.githubRepo,
		ReleaseInfo:      cached.ReleaseInfo,
		Cached:           true,
		BuildType:        s.buildType,
	}, nil
}

func (s *UpdateService) saveToCache(ctx context.Context, info *UpdateInfo) {
	cacheData := struct {
		Latest      string       `json:"latest"`
		ReleaseInfo *ReleaseInfo `json:"release_info"`
		Timestamp   int64        `json:"timestamp"`
		Repository  string       `json:"repository"`
	}{
		Latest:      info.LatestVersion,
		ReleaseInfo: info.ReleaseInfo,
		Timestamp:   time.Now().Unix(),
		Repository:  s.githubRepo,
	}

	data, _ := json.Marshal(cacheData)
	_ = s.cache.SetUpdateInfo(ctx, string(data), time.Duration(updateCacheTTL)*time.Second)
}

// compareVersions compares the numeric version and, when those are equal, the
// OH LAO release identity suffix. This makes theme-only rebuilds visible.
func compareVersions(current, latest string) int {
	currentVersion := parseVersionIdentity(current)
	latestVersion := parseVersionIdentity(latest)

	for i := 0; i < 3; i++ {
		if currentVersion.parts[i] < latestVersion.parts[i] {
			return -1
		}
		if currentVersion.parts[i] > latestVersion.parts[i] {
			return 1
		}
	}

	return compareVersionSuffix(currentVersion.suffix, latestVersion.suffix)
}

type versionIdentity struct {
	parts  [3]int
	suffix string
}

func parseVersionIdentity(version string) versionIdentity {
	version = strings.TrimSpace(strings.TrimPrefix(version, "v"))
	base := version
	suffix := ""
	if index := strings.IndexAny(version, "+-"); index >= 0 {
		base = version[:index]
		suffix = normalizeVersionSuffix(version[index+1:])
	}

	parsed := versionIdentity{suffix: suffix}
	for i, part := range strings.Split(base, ".") {
		if i >= len(parsed.parts) {
			break
		}
		if value, err := strconv.Atoi(part); err == nil {
			parsed.parts[i] = value
		}
	}
	return parsed
}

func normalizeVersionSuffix(suffix string) string {
	suffix = strings.ToLower(strings.Trim(suffix, ".-_+"))
	suffix = strings.NewReplacer("-", ".", "_", ".").Replace(suffix)
	suffix = strings.TrimPrefix(suffix, "ohlao.theme.")
	suffix = strings.TrimPrefix(suffix, "ohlao.")
	return strings.Trim(suffix, ".")
}

func compareVersionSuffix(current, latest string) int {
	if current == latest {
		return 0
	}
	if current == "" {
		return -1
	}
	if latest == "" {
		return 1
	}

	currentTokens := splitNormalizedVersionTokens(current)
	latestTokens := splitNormalizedVersionTokens(latest)
	for i := 0; i < len(currentTokens) && i < len(latestTokens); i++ {
		left, right := currentTokens[i], latestTokens[i]
		if left == right {
			continue
		}
		leftNum, leftIsUint := parseUintToken(left)
		rightNum, rightIsUint := parseUintToken(right)
		leftLegacyNum, leftIsLegacyR := parseLegacyRToken(left)
		rightLegacyNum, rightIsLegacyR := parseLegacyRToken(right)

		switch {
		case leftIsUint && rightIsUint:
			if leftNum != rightNum {
				if leftNum < rightNum {
					return -1
				}
				return 1
			}
			continue
		case leftIsLegacyR && rightIsLegacyR:
			if leftLegacyNum != rightLegacyNum {
				if leftLegacyNum < rightLegacyNum {
					return -1
				}
				return 1
			}
			continue
		case leftIsUint && rightIsLegacyR:
			// 新制跟随上游短号（OL.1 / OL.1.1）严格大于历史旧制累加号（OL.r107）
			return 1
		case leftIsLegacyR && rightIsUint:
			return -1
		}
		if left < right {
			return -1
		}
		return 1
	}
	if len(currentTokens) < len(latestTokens) {
		return -1
	}
	if len(currentTokens) > len(latestTokens) {
		return 1
	}
	return 0
}

func splitNormalizedVersionTokens(s string) []string {
	tokens := strings.FieldsFunc(s, func(r rune) bool { return r == '.' || r == '-' || r == '_' })
	if len(tokens) > 2 && tokens[0] == "ol" {
		allNumeric := true
		for _, tok := range tokens[1:] {
			if _, ok := parseUintToken(tok); !ok {
				allNumeric = false
				break
			}
		}
		if allNumeric {
			for len(tokens) > 2 && tokens[len(tokens)-1] == "0" {
				tokens = tokens[:len(tokens)-1]
			}
		}
	}
	return tokens
}

func parseUintToken(tok string) (int, bool) {
	if tok == "" {
		return 0, false
	}
	for i := 0; i < len(tok); i++ {
		if tok[i] < '0' || tok[i] > '9' {
			return 0, false
		}
	}
	v, err := strconv.Atoi(tok)
	if err != nil {
		return 0, false
	}
	return v, true
}

func parseLegacyRToken(tok string) (int, bool) {
	if !strings.HasPrefix(tok, "r") {
		return 0, false
	}
	return parseUintToken(strings.TrimPrefix(tok, "r"))
}
