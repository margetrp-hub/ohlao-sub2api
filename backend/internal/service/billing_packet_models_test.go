package service

import (
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestGetModelPricing_PacketAIModelsBillNormally(t *testing.T) {
	svc := NewBillingService(&config.Config{}, nil)
	models := []string{
		"deepseek-v4-1-flash-1017",
		"deepseek-v4-1-flash-nvfp4",
		"minimax-m3-1-flash",
		"qwen2.5-1.5b-instruct",
		"qwen-qwen2-5-1-5b-instruct",
	}
	for _, m := range models {
		pricing, err := svc.GetModelPricing(m)
		require.NoError(t, err, m)
		require.NotNil(t, pricing, m)
		require.Greater(t, pricing.InputPricePerToken, 0.0, m)
		require.Greater(t, pricing.OutputPricePerToken, 0.0, m)
	}
}
