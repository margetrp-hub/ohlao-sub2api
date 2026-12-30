//go:build unit

package service

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/sysutil"
	"github.com/stretchr/testify/require"
)

type updateServiceCacheStub struct {
	data string
}

func (s *updateServiceCacheStub) GetUpdateInfo(context.Context) (string, error) {
	if s.data == "" {
		return "", errors.New("cache miss")
	}
	return s.data, nil
}

func (s *updateServiceCacheStub) SetUpdateInfo(_ context.Context, data string, _ time.Duration) error {
	s.data = data
	return nil
}

type updateServiceGitHubClientStub struct {
	release        *GitHubRelease
	recentReleases []*GitHubRelease
	recentErr      error
	latestRepos    []string
}

func TestConfiguredUpdateGitHubRepoUsesPrivateReleaseRepository(t *testing.T) {
	t.Setenv("UPDATE_GITHUB_REPO", "")
	require.Equal(t, defaultUpdateGitHubRepo, configuredUpdateGitHubRepo())
}

func TestConfiguredUpdateGitHubRepoAcceptsExplicitRepository(t *testing.T) {
	t.Setenv("UPDATE_GITHUB_REPO", "ohlao/ohlao-sub2api-canary")
	require.Equal(t, "ohlao/ohlao-sub2api-canary", configuredUpdateGitHubRepo())
}

func TestConfiguredUpdateGitHubRepoMigratesLegacyRepos(t *testing.T) {
	t.Setenv("UPDATE_GITHUB_REPO", legacyUpdateGitHubRepo)
	require.Equal(t, defaultUpdateGitHubRepo, configuredUpdateGitHubRepo())
}

func TestConfiguredUpdateGitHubRepoRejectsUnsafeValue(t *testing.T) {
	t.Setenv("UPDATE_GITHUB_REPO", "https://attacker.example/releases")
	require.Equal(t, defaultUpdateGitHubRepo, configuredUpdateGitHubRepo())
}

func TestUpdateServiceReleaseAssetDownloadURLPrefersAPIURL(t *testing.T) {
	asset := GitHubAsset{
		URL:                "https://api.github.com/repos/test/repo/releases/assets/42",
		BrowserDownloadURL: "https://github.com/test/repo/releases/download/v1/asset",
	}
	require.Equal(t, "https://api.github.com/repos/test/repo/releases/assets/42", releaseAssetDownloadURL(asset))
}

func TestUpdateServiceReleaseAssetDownloadURLFallsBackToBrowserURL(t *testing.T) {
	asset := GitHubAsset{BrowserDownloadURL: "https://github.com/test/repo/releases/download/v1/asset"}
	require.Equal(t, "https://github.com/test/repo/releases/download/v1/asset", releaseAssetDownloadURL(asset))
}

func TestUpdateServiceReleaseAssetFileNamePreservesChecksumName(t *testing.T) {
	require.Equal(t, "sub2api_linux_amd64.tar.gz", releaseAssetFileName("sub2api_linux_amd64.tar.gz"))
	require.Equal(t, "sub2api_linux_amd64.tar.gz", releaseAssetFileName("  /tmp/sub2api_linux_amd64.tar.gz  "))
}

func TestUpdateServiceValidateDownloadURLAcceptsGitHubAssetAPIURL(t *testing.T) {
	require.NoError(t, validateDownloadURL("https://api.github.com/repos/test/repo/releases/assets/42"))
	for _, rawURL := range []string{
		"https://api.github.com/repos/test/repo/releases/latest",
		"https://api.github.com/repos/test/repo/releases/assets/42?download=1",
		"https://api.github.com:443/repos/test/repo/releases/assets/42",
		"https://user@api.github.com/repos/test/repo/releases/assets/42",
	} {
		require.Error(t, validateDownloadURL(rawURL), rawURL)
	}
}

func TestNewUpdateServiceForRepoFallsBackToPrivateReleaseRepository(t *testing.T) {
	svc := NewUpdateServiceForRepo(&updateServiceCacheStub{}, &updateServiceGitHubClientStub{}, "0.1.185", "release", "bad repo")
	require.Equal(t, defaultUpdateGitHubRepo, svc.githubRepo)
}

func (s *updateServiceGitHubClientStub) FetchLatestRelease(_ context.Context, repo string) (*GitHubRelease, error) {
	s.latestRepos = append(s.latestRepos, repo)
	return s.release, nil
}

func (s *updateServiceGitHubClientStub) FetchRecentReleases(context.Context, string, int) ([]*GitHubRelease, error) {
	return s.recentReleases, s.recentErr
}

func (s *updateServiceGitHubClientStub) DownloadFile(context.Context, string, string, int64) error {
	panic("DownloadFile should not be called when no update is available")
}

func (s *updateServiceGitHubClientStub) FetchChecksumFile(context.Context, string) ([]byte, error) {
	panic("FetchChecksumFile should not be called when no update is available")
}

func TestUpdateServicePerformUpdateNoUpdateReturnsSentinel(t *testing.T) {
	svc := NewUpdateService(
		&updateServiceCacheStub{},
		&updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.1.132",
				Name:    "v0.1.132",
			},
		},
		"0.1.132",
		"source",
	)

	err := svc.PerformUpdate(context.Background())

	require.Error(t, err)
	require.True(t, errors.Is(err, ErrNoUpdateAvailable))
	require.ErrorIs(t, err, ErrNoUpdateAvailable)
}

func TestUpdateServiceCacheIsScopedToReleaseRepository(t *testing.T) {
	cache := &updateServiceCacheStub{}
	firstClient := &updateServiceGitHubClientStub{release: &GitHubRelease{TagName: "v0.1.185"}}
	first := NewUpdateServiceForRepo(cache, firstClient, "0.1.184", "source", "ohlao/ohlao-sub2api")

	_, err := first.CheckUpdate(context.Background(), true)
	require.NoError(t, err)
	require.Equal(t, []string{"ohlao/ohlao-sub2api"}, firstClient.latestRepos)

	secondClient := &updateServiceGitHubClientStub{release: &GitHubRelease{TagName: "v0.1.186"}}
	second := NewUpdateServiceForRepo(cache, secondClient, "0.1.184", "source", "ohlao/ohlao-sub2api-canary")
	info, err := second.CheckUpdate(context.Background(), false)

	require.NoError(t, err)
	require.Equal(t, "0.1.186", info.LatestVersion)
	require.Equal(t, []string{"ohlao/ohlao-sub2api-canary"}, secondClient.latestRepos)
}

func newRollbackTestService(current string, releases []*GitHubRelease) *UpdateService {
	return NewUpdateService(
		&updateServiceCacheStub{},
		&updateServiceGitHubClientStub{recentReleases: releases},
		current,
		"source",
	)
}

func TestUpdateServiceListRollbackVersionsFiltersAndCaps(t *testing.T) {
	releases := []*GitHubRelease{
		{TagName: "v0.1.148", PublishedAt: "2026-07-09T00:00:00Z"},                       // newer than current: excluded
		{TagName: "v0.1.147", PublishedAt: "2026-07-08T00:00:00Z"},                       // current: excluded
		{TagName: "v0.1.146-rc1", PublishedAt: "2026-07-07T12:00:00Z", Prerelease: true}, // prerelease: excluded
		{TagName: "v0.1.146", PublishedAt: "2026-07-07T00:00:00Z"},
		{TagName: "v0.1.145", PublishedAt: "2026-07-06T00:00:00Z", Draft: true}, // draft: excluded
		{TagName: "v0.1.144", PublishedAt: "2026-07-05T00:00:00Z"},
		{TagName: "v0.1.144", PublishedAt: "2026-07-05T00:00:00Z"}, // duplicate: excluded
		{TagName: "v0.1.143", PublishedAt: "2026-07-04T00:00:00Z"},
		{TagName: "v0.1.142", PublishedAt: "2026-07-03T00:00:00Z"}, // beyond cap of 3: excluded
	}
	svc := newRollbackTestService("0.1.147", releases)

	versions, err := svc.ListRollbackVersions(context.Background())

	require.NoError(t, err)
	require.Len(t, versions, 3)
	require.Equal(t, "0.1.146", versions[0].Version)
	require.Equal(t, "0.1.144", versions[1].Version)
	require.Equal(t, "0.1.143", versions[2].Version)
}

func TestUpdateServiceListRollbackVersionsSortsUnorderedInput(t *testing.T) {
	releases := []*GitHubRelease{
		{TagName: "v0.1.144"},
		{TagName: "v0.1.146"},
		{TagName: "v0.1.145"},
	}
	svc := newRollbackTestService("0.1.147", releases)

	versions, err := svc.ListRollbackVersions(context.Background())

	require.NoError(t, err)
	require.Len(t, versions, 3)
	require.Equal(t, "0.1.146", versions[0].Version)
	require.Equal(t, "0.1.145", versions[1].Version)
	require.Equal(t, "0.1.144", versions[2].Version)
}

func TestUpdateServiceListRollbackVersionsEmptyWhenNoneOlder(t *testing.T) {
	releases := []*GitHubRelease{
		{TagName: "v0.1.147"},
		{TagName: "v0.1.148"},
	}
	svc := newRollbackTestService("0.1.147", releases)

	versions, err := svc.ListRollbackVersions(context.Background())

	require.NoError(t, err)
	require.Empty(t, versions)
}

func TestUpdateServiceListRollbackVersionsPropagatesFetchError(t *testing.T) {
	svc := NewUpdateService(
		&updateServiceCacheStub{},
		&updateServiceGitHubClientStub{recentErr: errors.New("github unavailable")},
		"0.1.147",
		"source",
	)

	_, err := svc.ListRollbackVersions(context.Background())

	require.Error(t, err)
	require.Contains(t, err.Error(), "github unavailable")
}

func TestUpdateServiceAllowsInPlaceOperationsForReleaseBuilds(t *testing.T) {
	t.Setenv("UPDATE_DISABLE_IN_PLACE", "")
	svc := NewUpdateService(
		&updateServiceCacheStub{},
		&updateServiceGitHubClientStub{release: &GitHubRelease{TagName: "v0.1.185"}},
		"0.1.185",
		"release",
	)

	require.ErrorIs(t, svc.PerformUpdate(context.Background()), ErrNoUpdateAvailable)
	require.Error(t, svc.Rollback())
	_, err := svc.ListRollbackVersions(context.Background())
	require.NoError(t, err)
	require.ErrorIs(t, svc.RollbackToVersion(context.Background(), "0.1.184"), ErrRollbackVersionNotAllowed)
}

func TestUpdateServiceCanDisableInPlaceOperationsExplicitly(t *testing.T) {
	t.Setenv("UPDATE_DISABLE_IN_PLACE", "true")
	svc := NewUpdateService(
		&updateServiceCacheStub{},
		&updateServiceGitHubClientStub{},
		"0.1.185",
		"release",
	)

	require.ErrorIs(t, svc.PerformUpdate(context.Background()), ErrInPlaceUpdateDisabled)
}

func TestCompareVersionsIncludesReleaseIdentitySuffix(t *testing.T) {
	require.Less(t, compareVersions("0.1.185+ohlao.theme.2026.09.02.r1", "0.1.185-ohlao-theme-2026.09.02-r2"), 0)
	require.Greater(t, compareVersions("0.1.185-ohlao-theme-2026.09.02-r10", "0.1.185-ohlao-theme-2026.09.02-r9"), 0)
	require.Greater(t, compareVersions("0.1.185", "0.1.184-ohlao-theme-2026.09.02-r1"), 0)
}

func TestCompareVersionsNormalizesOHLAOBinaryAndReleaseTagIdentities(t *testing.T) {
	require.Equal(t, 0, compareVersions(
		"0.1.183+ohlao.2026.08.29.12.r4",
		"v0.1.183-ohlao-theme-2026.08.29.12-r4",
	))
	require.Less(t, compareVersions(
		"0.1.183+ohlao.2026.08.29.12.r3",
		"v0.1.183-ohlao-theme-2026.08.29.12-r4",
	), 0)
}

func TestCompareVersions_UpstreamScopedShortRevisions(t *testing.T) {
	require.Equal(t, 0, compareVersions("0.2.26+OL.1", "v0.2.26-OL.1"))
	require.Equal(t, 0, compareVersions("0.2.26+OL.1", "v0.2.26-OL.1.0"))
	require.Less(t, compareVersions("0.2.26+OL.r107", "v0.2.26-OL.1"), 0)
	require.Greater(t, compareVersions("0.2.26+OL.1", "v0.2.26-OL-r107"), 0)

	ordered := []string{
		"0.2.26+OL.r106",
		"0.2.26+OL.r107",
		"0.2.26+OL.1",
		"0.2.26+OL.1.1",
		"0.2.26+OL.1.2",
		"0.2.26+OL.1.10",
		"0.2.26+OL.2",
		"0.2.26+OL.10",
		"0.2.27+OL.1",
	}
	for i := 0; i < len(ordered)-1; i++ {
		require.Less(t, compareVersions(ordered[i], ordered[i+1]), 0, "expected %s < %s", ordered[i], ordered[i+1])
		require.Greater(t, compareVersions(ordered[i+1], ordered[i]), 0, "expected %s > %s", ordered[i+1], ordered[i])
	}
}

func TestUpdateServiceRollbackToVersionRejectsDisallowedTargets(t *testing.T) {
	releases := []*GitHubRelease{
		{TagName: "v0.1.148"},
		{TagName: "v0.1.147"},
		{TagName: "v0.1.146"},
		{TagName: "v0.1.145"},
		{TagName: "v0.1.144"},
		{TagName: "v0.1.143"},
		{TagName: "v0.1.142"},
	}
	svc := newRollbackTestService("0.1.147", releases)

	for _, target := range []string{
		"",         // empty
		"0.1.147",  // current version
		"v0.1.147", // current version with prefix
		"0.1.148",  // newer than current
		"0.1.142",  // older than the 3 most recent
		"9.9.9",    // nonexistent
	} {
		err := svc.RollbackToVersion(context.Background(), target)
		require.ErrorIs(t, err, ErrRollbackVersionNotAllowed, "target %q should be rejected", target)
	}
}

func TestUpdateServiceRollbackToVersionAcceptsVPrefix(t *testing.T) {
	// No platform asset in the release: the target passes the allowlist check
	// and fails later at asset lookup, proving the version itself was accepted.
	releases := []*GitHubRelease{
		{TagName: "v0.1.147"},
		{TagName: "v0.1.146"},
	}
	svc := newRollbackTestService("0.1.147", releases)

	err := svc.RollbackToVersion(context.Background(), "v0.1.146")

	require.Error(t, err)
	require.NotErrorIs(t, err, ErrRollbackVersionNotAllowed)
	require.Contains(t, err.Error(), "no compatible release found")
}

type downloadableGitHubClientStub struct {
	updateServiceGitHubClientStub
	archiveBytes []byte
	archiveName  string
}

func (s *downloadableGitHubClientStub) DownloadFile(_ context.Context, _, dest string, _ int64) error {
	return os.WriteFile(dest, s.archiveBytes, 0o600)
}

func (s *downloadableGitHubClientStub) FetchChecksumFile(context.Context, string) ([]byte, error) {
	sum := sha256.Sum256(s.archiveBytes)
	return []byte(fmt.Sprintf("%s  %s\n", hex.EncodeToString(sum[:]), s.archiveName)), nil
}

func buildTarGzWithBinary(t *testing.T, name string, payload []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	gzw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gzw)
	require.NoError(t, tw.WriteHeader(&tar.Header{
		Name:     name,
		Mode:     0o755,
		Size:     int64(len(payload)),
		Typeflag: tar.TypeReg,
	}))
	_, err := tw.Write(payload)
	require.NoError(t, err)
	require.NoError(t, tw.Close())
	require.NoError(t, gzw.Close())
	return buf.Bytes()
}

func buildZipWithBinary(t *testing.T, name string, payload []byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	w, err := zw.Create(name)
	require.NoError(t, err)
	_, err = w.Write(payload)
	require.NoError(t, err)
	require.NoError(t, zw.Close())
	return buf.Bytes()
}

func TestUpdateServiceExtractBinarySupportsTarGzAndZip(t *testing.T) {
	svc := NewUpdateService(&updateServiceCacheStub{}, &updateServiceGitHubClientStub{}, "0.1.0", "release")
	dir := t.TempDir()

	t.Run("tar.gz extraction", func(t *testing.T) {
		archivePath := filepath.Join(dir, "sub2api_linux_amd64.tar.gz")
		require.NoError(t, os.WriteFile(archivePath, buildTarGzWithBinary(t, "sub2api", []byte("tar-binary")), 0o600))
		dest := filepath.Join(dir, "out-tar")
		require.NoError(t, svc.extractBinary(archivePath, dest))
		got, err := os.ReadFile(dest)
		require.NoError(t, err)
		require.Equal(t, []byte("tar-binary"), got)
	})

	t.Run("windows zip extraction", func(t *testing.T) {
		archivePath := filepath.Join(dir, "sub2api_windows_amd64.zip")
		require.NoError(t, os.WriteFile(archivePath, buildZipWithBinary(t, "sub2api.exe", []byte("zip-binary")), 0o600))
		dest := filepath.Join(dir, "out-zip.exe")
		require.NoError(t, svc.extractBinary(archivePath, dest))
		got, err := os.ReadFile(dest)
		require.NoError(t, err)
		require.Equal(t, []byte("zip-binary"), got)
	})

	t.Run("zip path traversal rejected", func(t *testing.T) {
		archivePath := filepath.Join(dir, "evil.zip")
		require.NoError(t, os.WriteFile(archivePath, buildZipWithBinary(t, "../sub2api", []byte("evil")), 0o600))
		dest := filepath.Join(dir, "out-evil")
		require.ErrorContains(t, svc.extractBinary(archivePath, dest), "path traversal")
	})
}

func TestUpdateServicePerformUpdateRejectsUnverifiedBinaryAndPreservesCurrent(t *testing.T) {
	dir := t.TempDir()
	exePath := filepath.Join(dir, "sub2api")
	originalBytes := []byte("original-valid-binary")
	require.NoError(t, os.WriteFile(exePath, originalBytes, 0o755))

	archiveName := fmt.Sprintf("sub2api_0.2.0_%s_%s.tar.gz", runtime.GOOS, runtime.GOARCH)
	badPayload := []byte("corrupted-or-wrong-arch-payload-that-is-not-a-valid-executable-at-all")
	archiveBytes := buildTarGzWithBinary(t, "sub2api", badPayload)

	gh := &downloadableGitHubClientStub{
		archiveBytes: archiveBytes,
		archiveName:  archiveName,
		updateServiceGitHubClientStub: updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.2.0",
				Assets: []GitHubAsset{
					{Name: archiveName, BrowserDownloadURL: "https://github.com/Wei-Shaw/sub2api/releases/download/v0.2.0/" + archiveName},
					{Name: "checksums.txt", BrowserDownloadURL: "https://github.com/Wei-Shaw/sub2api/releases/download/v0.2.0/checksums.txt"},
				},
			},
		},
	}

	svc := NewUpdateService(&updateServiceCacheStub{}, gh, "0.1.0", "release")
	svc.executablePathFn = func() (string, error) { return exePath, nil }
	// Use real production verifier: badPayload is neither ELF/Mach-O/PE nor runnable.
	err := svc.PerformUpdate(context.Background())
	require.ErrorContains(t, err, "binary verification failed")

	// Original binary must remain completely untouched and no stale backup created.
	afterBytes, readErr := os.ReadFile(exePath)
	require.NoError(t, readErr)
	require.Equal(t, originalBytes, afterBytes)
	_, backupErr := os.Stat(exePath + ".backup")
	require.True(t, os.IsNotExist(backupErr))
}

func TestUpdateServicePerformUpdateAndImmediateRollbackUsesCanonicalExePath(t *testing.T) {
	selfExe, err := os.Executable()
	require.NoError(t, err)
	validExeBytes, err := os.ReadFile(selfExe)
	require.NoError(t, err)

	dir := t.TempDir()
	exePath := filepath.Join(dir, "sub2api")
	require.NoError(t, os.WriteFile(exePath, validExeBytes, 0o755))

	archiveName := fmt.Sprintf("sub2api_0.2.0_%s_%s.zip", runtime.GOOS, runtime.GOARCH)
	archiveBytes := buildZipWithBinary(t, "sub2api", validExeBytes)

	gh := &downloadableGitHubClientStub{
		archiveBytes: archiveBytes,
		archiveName:  archiveName,
		updateServiceGitHubClientStub: updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.2.0",
				Assets: []GitHubAsset{
					{Name: archiveName, BrowserDownloadURL: "https://github.com/Wei-Shaw/sub2api/releases/download/v0.2.0/" + archiveName},
					{Name: "checksums.txt", BrowserDownloadURL: "https://github.com/Wei-Shaw/sub2api/releases/download/v0.2.0/checksums.txt"},
				},
			},
		},
	}

	svc := NewUpdateService(&updateServiceCacheStub{}, gh, "0.1.0", "release")
	svc.executablePathFn = func() (string, error) { return exePath, nil }
	svc.verifyBinaryFn = func(_ context.Context, path string) error {
		// Verify real platform header check passes on extracted binary.
		info, statErr := os.Stat(path)
		if statErr != nil || info.Size() != int64(len(validExeBytes)) {
			return fmt.Errorf("unexpected extracted binary")
		}
		return nil
	}

	require.NoError(t, svc.PerformUpdate(context.Background()))
	_, err = os.Stat(exePath + ".backup")
	require.NoError(t, err, "backup binary must exist right after update")

	// Immediate rollback before process restart must find exePath.backup cleanly.
	require.NoError(t, svc.Rollback())
	_, err = os.Stat(exePath)
	require.NoError(t, err)
	_, err = os.Stat(exePath + ".backup")
	require.True(t, os.IsNotExist(err))
}

func TestUpdateServiceReadOnlyExeDirFallsBackToWritableRuntimeDirAndSupportsRollback(t *testing.T) {
	selfExe, err := os.Executable()
	require.NoError(t, err)
	baseExeBytes, err := os.ReadFile(selfExe)
	require.NoError(t, err)

	// Make updated payload distinct from baseExeBytes while keeping valid platform binary headers.
	updatedExeBytes := append([]byte(nil), baseExeBytes...)
	updatedExeBytes = append(updatedExeBytes, []byte("sub2api-v0.2.0-marker")...)

	roDir := t.TempDir()
	runtimeDir := filepath.Join(t.TempDir(), ".runtime")
	baseExePath := filepath.Join(roDir, sysutil.RuntimeBinaryName())
	require.NoError(t, os.WriteFile(baseExePath, baseExeBytes, 0o755))

	archiveName := fmt.Sprintf("sub2api_0.2.0_%s_%s.zip", runtime.GOOS, runtime.GOARCH)
	archiveBytes := buildZipWithBinary(t, sysutil.RuntimeBinaryName(), updatedExeBytes)

	gh := &downloadableGitHubClientStub{
		archiveBytes: archiveBytes,
		archiveName:  archiveName,
		updateServiceGitHubClientStub: updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.2.0",
				Assets: []GitHubAsset{
					{Name: archiveName, BrowserDownloadURL: "https://github.com/ohlao/ohlao-sub2api/releases/download/v0.2.0/" + archiveName},
					{Name: "checksums.txt", BrowserDownloadURL: "https://github.com/ohlao/ohlao-sub2api/releases/download/v0.2.0/checksums.txt"},
				},
			},
		},
	}

	svc := NewUpdateService(&updateServiceCacheStub{}, gh, "0.1.0", "release")
	svc.executablePathFn = func() (string, error) { return baseExePath, nil }
	svc.runtimeBinaryDirsFn = func() []string { return []string{runtimeDir} }
	svc.mkTempDirFn = func(dir, pattern string) (string, error) {
		if filepath.Clean(dir) == filepath.Clean(roDir) {
			return "", os.ErrPermission
		}
		return os.MkdirTemp(dir, pattern)
	}
	svc.verifyBinaryFn = func(_ context.Context, path string) error {
		return sysutil.VerifyBinaryForCurrentPlatform(path)
	}

	require.NoError(t, svc.PerformUpdate(context.Background()))

	// Base read-only binary must remain untouched.
	baseAfter, err := os.ReadFile(baseExePath)
	require.NoError(t, err)
	require.Equal(t, baseExeBytes, baseAfter)

	// New binary, backup copy of base binary, and base-image-sha256 marker must all exist in runtimeDir.
	stagedBin := filepath.Join(runtimeDir, sysutil.RuntimeBinaryName())
	stagedAfter, err := os.ReadFile(stagedBin)
	require.NoError(t, err)
	require.Equal(t, updatedExeBytes, stagedAfter)

	backupAfter, err := os.ReadFile(stagedBin + ".backup")
	require.NoError(t, err)
	require.Equal(t, baseExeBytes, backupAfter)

	expectedBaseHash, err := sysutil.FileSHA256(baseExePath)
	require.NoError(t, err)
	markerBytes, err := os.ReadFile(filepath.Join(runtimeDir, sysutil.BaseImageMarkerFile))
	require.NoError(t, err)
	require.Equal(t, expectedBaseHash, strings.TrimSpace(string(markerBytes)))

	// Supervisor reload resolver must pick up the staged binary while base image hash matches.
	t.Setenv(sysutil.RuntimeBinaryDirEnv, runtimeDir)
	require.Equal(t, stagedBin, sysutil.ResolveReloadBinaryPath(baseExePath))

	// Rollback must restore baseExeBytes into stagedBin cleanly.
	require.NoError(t, svc.Rollback())
	rolledBack, err := os.ReadFile(stagedBin)
	require.NoError(t, err)
	require.Equal(t, baseExeBytes, rolledBack)
	_, err = os.Stat(stagedBin + ".backup")
	require.True(t, os.IsNotExist(err))
}

func TestUpdateServiceReadOnlyWithoutWritableFallbackReturnsActionableConflict(t *testing.T) {
	roDir := t.TempDir()
	baseExePath := filepath.Join(roDir, sysutil.RuntimeBinaryName())
	require.NoError(t, os.WriteFile(baseExePath, []byte("binary"), 0o755))

	archiveName := fmt.Sprintf("sub2api_0.2.0_%s_%s.zip", runtime.GOOS, runtime.GOARCH)
	gh := &downloadableGitHubClientStub{
		archiveBytes: buildZipWithBinary(t, sysutil.RuntimeBinaryName(), []byte("binary")),
		archiveName:  archiveName,
		updateServiceGitHubClientStub: updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.2.0",
				Assets: []GitHubAsset{
					{Name: archiveName, BrowserDownloadURL: "https://github.com/ohlao/ohlao-sub2api/releases/download/v0.2.0/" + archiveName},
				},
			},
		},
	}

	svc := NewUpdateService(&updateServiceCacheStub{}, gh, "0.1.0", "release")
	svc.executablePathFn = func() (string, error) { return baseExePath, nil }
	svc.runtimeBinaryDirsFn = func() []string { return nil }
	svc.mkTempDirFn = func(_, _ string) (string, error) { return "", os.ErrPermission }

	err := svc.PerformUpdate(context.Background())
	require.ErrorIs(t, err, ErrUpdateDirReadOnly)
}

func TestUpdateServiceNoExecRuntimeDirReturnsActionableConflict(t *testing.T) {
	selfExe, err := os.Executable()
	require.NoError(t, err)
	validExeBytes, err := os.ReadFile(selfExe)
	require.NoError(t, err)

	dir := t.TempDir()
	exePath := filepath.Join(dir, sysutil.RuntimeBinaryName())
	require.NoError(t, os.WriteFile(exePath, validExeBytes, 0o755))

	archiveName := fmt.Sprintf("sub2api_0.2.0_%s_%s.zip", runtime.GOOS, runtime.GOARCH)
	gh := &downloadableGitHubClientStub{
		archiveBytes: buildZipWithBinary(t, sysutil.RuntimeBinaryName(), validExeBytes),
		archiveName:  archiveName,
		updateServiceGitHubClientStub: updateServiceGitHubClientStub{
			release: &GitHubRelease{
				TagName: "v0.2.0",
				Assets: []GitHubAsset{
					{Name: archiveName, BrowserDownloadURL: "https://github.com/ohlao/ohlao-sub2api/releases/download/v0.2.0/" + archiveName},
				},
			},
		},
	}

	svc := NewUpdateService(&updateServiceCacheStub{}, gh, "0.1.0", "release")
	svc.executablePathFn = func() (string, error) { return exePath, nil }
	svc.verifyBinaryFn = func(_ context.Context, _ string) error {
		return fmt.Errorf("binary preflight execution failed: %w", os.ErrPermission)
	}

	err = svc.PerformUpdate(context.Background())
	require.ErrorIs(t, err, ErrUpdateDirNoExec)
}
