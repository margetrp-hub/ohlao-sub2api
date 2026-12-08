package dto

import (
	"encoding/json"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func TestGroupDTO_IncludesIsActivityGroup(t *testing.T) {
	svcGroup := &service.Group{
		ID:              88,
		Name:            "Special Event",
		Platform:        service.PlatformAnthropic,
		RateMultiplier:  0.5,
		IsExclusive:     false,
		IsActivityGroup: true,
		Status:          service.StatusActive,
	}

	dto := GroupFromService(svcGroup)
	require.NotNil(t, dto)
	require.True(t, dto.IsActivityGroup)

	adminDTO := GroupFromServiceAdmin(svcGroup)
	require.NotNil(t, adminDTO)
	require.True(t, adminDTO.IsActivityGroup)

	raw, err := json.Marshal(dto)
	require.NoError(t, err)
	require.Contains(t, string(raw), `"is_activity_group":true`)
}
