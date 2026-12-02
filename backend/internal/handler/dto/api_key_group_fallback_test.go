package dto

import (
	"encoding/json"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyGroupFallbackResponseDefaultsAndIsolation(t *testing.T) {
	key := &service.APIKey{}
	data, err := json.Marshal(APIKeyFromService(key))
	require.NoError(t, err)
	require.Contains(t, string(data), `"group_fallback_enabled":false`)
	require.Contains(t, string(data), `"fallback_group_ids":[]`)
	key.GroupFallbackEnabled, key.FallbackGroupIDs = true, []int64{3, 2}
	response := APIKeyFromService(key)
	require.True(t, response.GroupFallbackEnabled)
	require.Equal(t, []int64{3, 2}, response.FallbackGroupIDs)
	response.FallbackGroupIDs[0] = 100
	require.Equal(t, int64(3), key.FallbackGroupIDs[0])
}
