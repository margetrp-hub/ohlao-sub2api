package sysutil

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRuntimeBinaryCandidatesOrderAndDedup(t *testing.T) {
	customDir := t.TempDir()
	dataDir := t.TempDir()

	t.Setenv(RuntimeBinaryDirEnv, customDir)
	t.Setenv("DATA_DIR", dataDir)

	candidates := RuntimeBinaryCandidates()
	require.GreaterOrEqual(t, len(candidates), 2)
	require.Equal(t, filepath.Clean(customDir), candidates[0])
	require.Equal(t, filepath.Join(filepath.Clean(dataDir), ".runtime"), candidates[1])

	// Duplicate SUB2API_RUNTIME_DIR == DATA_DIR/.runtime must be deduplicated.
	t.Setenv(RuntimeBinaryDirEnv, filepath.Join(dataDir, ".runtime"))
	deduped := RuntimeBinaryCandidates()
	count := 0
	target := filepath.Join(filepath.Clean(dataDir), ".runtime")
	for _, c := range deduped {
		if c == target {
			count++
		}
	}
	require.Equal(t, 1, count)
}

func TestResolveReloadBinaryPathUsesMatchingStagedBinaryAndRespectsImageUpgrade(t *testing.T) {
	selfExe, err := os.Executable()
	require.NoError(t, err)
	selfBytes, err := os.ReadFile(selfExe)
	require.NoError(t, err)

	baseDir := t.TempDir()
	runtimeDir := t.TempDir()

	baseBin := filepath.Join(baseDir, RuntimeBinaryName())
	require.NoError(t, os.WriteFile(baseBin, selfBytes, 0o755))

	baseHash, err := FileSHA256(baseBin)
	require.NoError(t, err)
	require.Len(t, baseHash, 64)

	// Without a staged binary, resolves to base binary directly.
	require.Equal(t, baseBin, resolveReloadBinaryPathWithCandidates(baseBin, []string{runtimeDir}))

	// Stage a valid runnable binary + matching base-image-sha256 marker.
	stagedBin := filepath.Join(runtimeDir, RuntimeBinaryName())
	require.NoError(t, os.WriteFile(stagedBin, selfBytes, 0o755))
	require.NoError(t, os.WriteFile(filepath.Join(runtimeDir, BaseImageMarkerFile), []byte(baseHash+"\n"), 0o644))

	require.Equal(t, stagedBin, resolveReloadBinaryPathWithCandidates(baseBin, []string{runtimeDir}))

	// Simulate an explicit container image upgrade (base binary changes -> digest differs).
	upgradedBytes := append([]byte(nil), selfBytes...)
	upgradedBytes = append(upgradedBytes, '\n')
	require.NoError(t, os.WriteFile(baseBin, upgradedBytes, 0o755))

	// Stale staged binary must be ignored so the upgraded image binary wins.
	require.Equal(t, baseBin, resolveReloadBinaryPathWithCandidates(baseBin, []string{runtimeDir}))
}
