package service

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCompareVersionsOHLAOUpstreamUpgrade(t *testing.T) {
	require.Less(t, compareVersions("0.2.3+OL.r8", "v0.2.4-OL-r1"), 0)
	require.Equal(t, 0, compareVersions("0.2.4+OL.r1", "v0.2.4-OL-r1"))
	require.Greater(t, compareVersions("0.2.4+OL.r1", "v0.2.3-OL-r8"), 0)
}
