//go:build unit

package config

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestNormalizeFrontendReactRoutes(t *testing.T) {
	got, err := NormalizeFrontendReactRoutes([]string{
		" /model-plaza/ ",
		"/catalog",
		"/model-plaza",
		"/docs//",
		"/",
		"",
	})
	require.NoError(t, err)
	require.Equal(t, []string{"/model-plaza", "/catalog", "/docs", "/"}, got)

	for _, bad := range [][]string{
		{"/admin"},
		{"/admin/settings"},
		{"/setup"},
		{"/api/v1/settings"},
		{"/v1/usage"},
		{"/studio/studio.html"},
		{"/studio/assets/app.js"},
		{"/game"},
		{"/models"},
		{"model-plaza"},
		{"https://ohlaoai.com/docs"},
		{"/docs?page=1"},
		{"/docs/*"},
		{"/docs/../admin"},
	} {
		_, err := NormalizeFrontendReactRoutes(bad)
		require.Errorf(t, err, "expected error for %v", bad)
	}
}

func TestMatchesFrontendReactRoute(t *testing.T) {
	routes := []string{"/model-plaza", "/docs", "/legal", "/"}
	require.True(t, MatchesFrontendReactRoute("/", routes))
	require.True(t, MatchesFrontendReactRoute("/model-plaza", routes))
	require.True(t, MatchesFrontendReactRoute("/model-plaza/", routes))
	require.True(t, MatchesFrontendReactRoute("/docs", routes))
	require.True(t, MatchesFrontendReactRoute("/docs/quick-start", routes))
	require.True(t, MatchesFrontendReactRoute("/legal/admin-compliance", routes))

	// Segment-boundary and unmigrated/protected isolation:
	require.False(t, MatchesFrontendReactRoute("/docs-extra", routes))
	require.False(t, MatchesFrontendReactRoute("/dashboard", routes))
	require.False(t, MatchesFrontendReactRoute("/admin/settings", routes))
	require.False(t, MatchesFrontendReactRoute("/subsite-admin", routes))
	require.False(t, MatchesFrontendReactRoute("/setup", routes))
	require.False(t, MatchesFrontendReactRoute("/model-plaza", nil))

	// Defense in depth even if a blocked route somehow enters the slice:
	require.False(t, MatchesFrontendReactRoute("/admin/settings", []string{"/admin"}))
	require.True(t, MatchesFrontendReactRoute("/studio", []string{"/studio"}))
	require.False(t, MatchesFrontendReactRoute("/studio/studio.html", []string{"/studio"}))
	require.True(t, MatchesFrontendReactRoute("/subsite-admin", []string{"/subsite-admin"}))
	require.True(t, MatchesFrontendReactRoute("/subsite-admin/overview", []string{"/subsite-admin"}))
}
