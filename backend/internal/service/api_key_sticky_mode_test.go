package service

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestAPIKeyStickyModeNormalizationAndApply(t *testing.T) {
	mode, ok := NormalizeStickyMode("")
	require.True(t, ok)
	require.Equal(t, StickyModeSession, mode)

	mode, ok = NormalizeStickyMode(" TURN ")
	require.True(t, ok)
	require.Equal(t, StickyModeTurn, mode)

	mode, ok = NormalizeStickyMode("off")
	require.True(t, ok)
	require.Equal(t, StickyModeOff, mode)

	_, ok = NormalizeStickyMode("random")
	require.False(t, ok)

	t1 := time.Unix(1700000040, 0) // bucket 28333334
	t2 := time.Unix(1700000055, 0) // same 60s bucket
	t3 := time.Unix(1700000105, 0) // next 60s bucket

	sessKey := &APIKey{StickyMode: StickyModeSession}
	require.Equal(t, "abc123", ApplyAPIKeyStickyMode(sessKey, "abc123", t1))

	offKey := &APIKey{StickyMode: StickyModeOff}
	require.Equal(t, "", ApplyAPIKeyStickyMode(offKey, "abc123", t1))

	turnKey := &APIKey{StickyMode: StickyModeTurn}
	h1 := ApplyAPIKeyStickyMode(turnKey, "abc123", t1)
	h2 := ApplyAPIKeyStickyMode(turnKey, "abc123", t2)
	h3 := ApplyAPIKeyStickyMode(turnKey, "abc123", t3)
	require.NotEqual(t, "abc123", h1)
	require.Equal(t, h1, h2, "same 60s turn window should preserve short turn affinity")
	require.NotEqual(t, h1, h3, "next 60s window should rotate turn affinity")
}
