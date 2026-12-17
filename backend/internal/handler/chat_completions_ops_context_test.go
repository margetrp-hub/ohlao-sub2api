package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestChatCompletions_SetsOpsModelContextBeforeGPTImageReject(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("openai gateway handler", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(
			http.MethodPost,
			"/v1/chat/completions",
			strings.NewReader(`{"model":"gpt-image-1","stream":true,"messages":[{"role":"user","content":"draw a cat"}]}`),
		)
		groupID := int64(16)
		c.Set(string(middleware2.ContextKeyAPIKey), &service.APIKey{
			ID:      5490,
			UserID:  272,
			GroupID: &groupID,
			Group:   &service.Group{ID: groupID, Platform: service.PlatformOpenAI},
		})
		c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 272})

		h := &OpenAIGatewayHandler{
			gatewayService:      &service.OpenAIGatewayService{},
			billingCacheService: &service.BillingCacheService{},
			apiKeyService:       &service.APIKeyService{},
			concurrencyHelper:   &ConcurrencyHelper{concurrencyService: &service.ConcurrencyService{}},
		}
		h.ChatCompletions(c)

		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "This model is not supported on the Chat Completions endpoint")
		require.Equal(t, "gpt-image-1", c.GetString(opsModelKey))
		require.True(t, c.GetBool(opsStreamKey))
		require.Equal(t, "gpt-image-1", c.Request.Context().Value(ctxkey.Model))
	})

	t.Run("anthropic gateway handler", func(t *testing.T) {
		rec := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(rec)
		c.Request = httptest.NewRequest(
			http.MethodPost,
			"/v1/chat/completions",
			strings.NewReader(`{"model":"gpt-image-2","stream":false,"messages":[{"role":"user","content":"draw a cat"}]}`),
		)
		groupID := int64(1)
		c.Set(string(middleware2.ContextKeyAPIKey), &service.APIKey{
			ID:      100,
			UserID:  200,
			GroupID: &groupID,
			Group:   &service.Group{ID: groupID, Platform: service.PlatformAnthropic},
		})
		c.Set(string(middleware2.ContextKeyUser), middleware2.AuthSubject{UserID: 200})

		h := &GatewayHandler{}
		h.ChatCompletions(c)

		require.Equal(t, http.StatusBadRequest, rec.Code)
		require.Contains(t, rec.Body.String(), "This model is not supported on the Chat Completions endpoint")
		require.Equal(t, "gpt-image-2", c.GetString(opsModelKey))
		require.False(t, c.GetBool(opsStreamKey))
		require.Equal(t, "gpt-image-2", c.Request.Context().Value(ctxkey.Model))
	})
}
