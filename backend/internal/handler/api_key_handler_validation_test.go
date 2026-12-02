//go:build unit

package handler

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestAPIKeyGroupFallbackUpdatePresence(t *testing.T) {
	var omitted UpdateAPIKeyRequest
	require.NoError(t, json.Unmarshal([]byte(`{"name":"rename"}`), &omitted))
	require.Nil(t, omitted.GroupFallbackEnabled)
	require.Nil(t, omitted.FallbackGroupIDs)
	var disabled UpdateAPIKeyRequest
	require.NoError(t, json.Unmarshal([]byte(`{"group_fallback_enabled":false}`), &disabled))
	require.NotNil(t, disabled.GroupFallbackEnabled)
	require.False(t, *disabled.GroupFallbackEnabled)
	require.Nil(t, disabled.FallbackGroupIDs)
	var cleared UpdateAPIKeyRequest
	require.NoError(t, json.Unmarshal([]byte(`{"fallback_group_ids":[]}`), &cleared))
	require.NotNil(t, cleared.FallbackGroupIDs)
	require.Empty(t, *cleared.FallbackGroupIDs)
}

func TestValidateAPIKeyCreateRequest(t *testing.T) {
	zero, large, negative, nan, inf := 0.0, 1e100, -1.0, math.NaN(), math.Inf(1)
	positiveDays, zeroDays, negativeDays := 1, 0, -1
	require.NoError(t, validateAPIKeyCreateRequest(CreateAPIKeyRequest{}))
	require.NoError(t, validateAPIKeyCreateRequest(CreateAPIKeyRequest{Quota: &zero, RateLimit5h: &large, ExpiresInDays: &positiveDays}))

	for _, req := range []CreateAPIKeyRequest{
		{Quota: &negative},
		{Quota: &nan},
		{RateLimit5h: &inf},
		{RateLimit1d: &negative},
		{RateLimit7d: &negative},
		{ExpiresInDays: &zeroDays},
		{ExpiresInDays: &negativeDays},
	} {
		require.Error(t, validateAPIKeyCreateRequest(req))
	}
}

func TestValidateAPIKeyUpdateRequest(t *testing.T) {
	zero, large, negative, nan, inf := 0.0, 1e100, -1.0, math.NaN(), math.Inf(-1)
	require.NoError(t, validateAPIKeyUpdateRequest(UpdateAPIKeyRequest{Quota: &zero, RateLimit7d: &large}))

	for _, req := range []UpdateAPIKeyRequest{
		{Quota: &negative},
		{RateLimit5h: &nan},
		{RateLimit1d: &inf},
		{RateLimit7d: &negative},
	} {
		require.Error(t, validateAPIKeyUpdateRequest(req))
	}
}
