package routes

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func TestAgentSetupPromptMainSite(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	RegisterAgentSetupRoutes(r, nil)

	req := httptest.NewRequest(http.MethodGet, "https://ohlaoai.com/agent-setup/prompt.md", nil)
	req.Host = "ohlaoai.com"
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, "text/markdown") {
		t.Fatalf("expected text/markdown content-type, got %q", ct)
	}
	body := rec.Body.String()
	for _, want := range []string{
		"OHLAO AI",
		"https://ohlaoai.com/api/v1/model-plaza",
		"https://api.ohlaoai.com/v1",
		"ANTHROPIC_BASE_URL",
		"GOOGLE_GEMINI_BASE_URL",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("main-site prompt missing %q", want)
		}
	}
}

func TestAgentSetupPromptSubsiteIsolation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		tenant := &service.SubsiteTenant{
			ID:       9,
			SiteName: "Acme AI Hub",
			Domain:   "ai.acme.example",
		}
		c.Request = c.Request.WithContext(service.WithSubsiteTenant(c.Request.Context(), tenant))
		c.Next()
	})
	RegisterAgentSetupRoutes(r, nil)

	req := httptest.NewRequest(http.MethodGet, "https://ai.acme.example/agent-setup/prompt.md", nil)
	req.Host = "ai.acme.example"
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	body := rec.Body.String()
	if !strings.Contains(body, "Acme AI Hub") || !strings.Contains(body, "https://ai.acme.example/v1") {
		t.Fatalf("subsite prompt missing tenant identity/url: %s", body)
	}
	if strings.Contains(strings.ToLower(body), "ohlao") {
		t.Fatalf("subsite prompt leaked main-site brand: %s", body)
	}
}
