package handler

import (
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// applyGatewayStickyMode 按 API Key 的显式粘性档位调整 sessionHash，
// 并在非默认档位（turn / off）下于响应头透出 X-OHLAO-Sticky-Mode 方便排查与压测验证。
func applyGatewayStickyMode(c *gin.Context, apiKey *service.APIKey, rawSessionHash string) string {
	if apiKey == nil {
		return rawSessionHash
	}
	mode := apiKey.EffectiveStickyMode()
	if mode != service.StickyModeSession && c != nil {
		c.Header("X-OHLAO-Sticky-Mode", mode)
	}
	return service.ApplyAPIKeyStickyMode(apiKey, rawSessionHash, time.Now())
}
