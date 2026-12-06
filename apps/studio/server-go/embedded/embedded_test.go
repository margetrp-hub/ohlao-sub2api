package embedded

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"testing/fstest"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestEmbeddedServer_SubsiteAndPersonalProviderGate(t *testing.T) {
	var seenHost, seenSubsiteHost, seenEdgeSecret string
	var allowPersonal atomic.Bool
	allowPersonal.Store(false)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/auth/me", func(w http.ResponseWriter, r *http.Request) {
		seenHost = r.Host
		seenSubsiteHost = r.Header.Get("X-Subsite-Host")
		seenEdgeSecret = r.Header.Get("X-Subsite-Edge-Secret")
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"code":0,"data":{"id":42,"username":"alice"}}`)
	})
	mux.HandleFunc("/v1/models", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"data":[{"id":"gpt-image-1"}]}`)
	})

	srv, err := New(Options{
		DataDir:              t.TempDir(),
		InProcessGatewayHost: "sub2api.internal",
		InProcessTransport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			return rec.Result(), nil
		}),
		AllowSameOriginEmbed: true,
		AllowPersonalProvidersFunc: func(context.Context) bool {
			return allowPersonal.Load()
		},
	})
	if err != nil {
		t.Fatalf("New embedded server: %v", err)
	}
	defer func() {
		srv.BeginShutdown()
		_ = srv.Close()
	}()

	// 1. Gateway config reflects request subsite host + allowPersonalProviders=false.
	cfgReq := httptest.NewRequest(http.MethodGet, "http://sub.example.com/studio-api/gateway/config", nil)
	cfgReq.Header.Set("X-Forwarded-Proto", "https")
	cfgReq.Header.Set("X-Subsite-Host", "sub.example.com")
	cfgReq.Header.Set("X-Subsite-Edge-Secret", "sec-123")
	cfgRec := httptest.NewRecorder()
	srv.ServeHTTP(cfgRec, cfgReq)
	if cfgRec.Code != http.StatusOK {
		t.Fatalf("gateway/config status = %d, body = %s", cfgRec.Code, cfgRec.Body.String())
	}
	var cfgBody map[string]any
	if err := json.Unmarshal(cfgRec.Body.Bytes(), &cfgBody); err != nil {
		t.Fatalf("decode gateway/config: %v", err)
	}
	if cfgBody["siteUrl"] != "https://sub.example.com" || cfgBody["allowPersonalProviders"] != false {
		t.Fatalf("unexpected gateway/config payload: %#v", cfgBody)
	}

	// 2. Embedded auth works for arbitrary custom subsite origin when same-origin, forwarding tenant headers.
	authReq := httptest.NewRequest(http.MethodPost, "http://sub.example.com/studio-api/auth/embedded",
		strings.NewReader(`{"parentOrigin":"https://sub.example.com","token":"jwt-user-token"}`))
	authReq.Header.Set("Origin", "https://sub.example.com")
	authReq.Header.Set("X-Forwarded-Proto", "https")
	authReq.Header.Set("X-Subsite-Host", "sub.example.com")
	authReq.Header.Set("X-Subsite-Edge-Secret", "sec-123")
	authReq.Header.Set("Content-Type", "application/json")
	authRec := httptest.NewRecorder()
	srv.ServeHTTP(authRec, authReq)
	if authRec.Code != http.StatusOK {
		t.Fatalf("auth/embedded status = %d, body = %s", authRec.Code, authRec.Body.String())
	}
	if seenHost != "sub.example.com" || seenSubsiteHost != "sub.example.com" || seenEdgeSecret != "sec-123" {
		t.Fatalf("tenant headers not forwarded in-process: host=%q subsite=%q secret=%q", seenHost, seenSubsiteHost, seenEdgeSecret)
	}

	// 3. Cross-origin embed is rejected even with AllowSameOriginEmbed.
	badOriginReq := httptest.NewRequest(http.MethodPost, "http://sub.example.com/studio-api/auth/embedded",
		strings.NewReader(`{"parentOrigin":"https://evil.example.com","token":"jwt-user-token"}`))
	badOriginReq.Header.Set("Origin", "https://evil.example.com")
	badOriginReq.Header.Set("X-Forwarded-Proto", "https")
	badOriginReq.Header.Set("Content-Type", "application/json")
	badOriginRec := httptest.NewRecorder()
	srv.ServeHTTP(badOriginRec, badOriginReq)
	if badOriginRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for cross-origin embed, got %d", badOriginRec.Code)
	}

	// 4. Custom external provider blocked when allowPersonalProviders=false, allowed through same-origin gateway.
	syncCustomReq := httptest.NewRequest(http.MethodPost, "http://sub.example.com/studio-api/model-sync",
		strings.NewReader(`{"apiKey":"sk-ext","gatewayBaseUrl":"https://api.openai.com/v1","providerType":"openai-compatible"}`))
	syncCustomReq.Header.Set("Authorization", "Bearer jwt-user-token")
	syncCustomReq.Header.Set("X-Forwarded-Proto", "https")
	syncCustomReq.Header.Set("Content-Type", "application/json")
	syncCustomRec := httptest.NewRecorder()
	srv.ServeHTTP(syncCustomRec, syncCustomReq)
	if syncCustomRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 PERSONAL_PROVIDER_DISABLED, got %d body=%s", syncCustomRec.Code, syncCustomRec.Body.String())
	}

	syncSameOriginReq := httptest.NewRequest(http.MethodPost, "http://sub.example.com/studio-api/model-sync",
		strings.NewReader(`{"apiKey":"sk-sub2api","gatewayBaseUrl":"https://sub.example.com/v1","providerType":"gateway-account"}`))
	syncSameOriginReq.Header.Set("Authorization", "Bearer jwt-user-token")
	syncSameOriginReq.Header.Set("X-Forwarded-Proto", "https")
	syncSameOriginReq.Header.Set("Content-Type", "application/json")
	syncSameOriginRec := httptest.NewRecorder()
	srv.ServeHTTP(syncSameOriginRec, syncSameOriginReq)
	if syncSameOriginRec.Code != http.StatusOK {
		t.Fatalf("expected 200 for same-origin gateway model-sync, got %d body=%s", syncSameOriginRec.Code, syncSameOriginRec.Body.String())
	}
}

func TestEmbeddedServer_StaticFSLibraryAndInProcessCritiqueGate(t *testing.T) {
	var allowPersonal atomic.Bool
	allowPersonal.Store(false)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/auth/me", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"code":0,"data":{"id":7,"username":"bob"}}`)
	})
	mux.HandleFunc("/v1/chat/completions", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"choices":[{"message":{"content":"{\"passed\":true,\"score\":92,\"verdict\":\"Great\",\"issues\":[],\"strengths\":[\"sharp\"],\"tunedPrompt\":\"refined crystal watch\",\"paramPatch\":{}}"}}]}`)
	})

	staticFS := fstest.MapFS{
		"cases.json": &fstest.MapFile{
			Data: []byte(`{"totalCases":1,"categories":["Product"],"styles":["Studio"],"scenes":["Commerce"],"cases":[{"id":1,"title":"Clock","image":"/studio-api/library-assets/cases/case-1.webp","thumbnail":"/studio-api/library-assets/thumbs/cases/case-1.webp","sourceLabel":"开源精选 · CC BY 4.0","prompt":"crystal clock","category":"Product"}]}`),
		},
		"inspirations.json": &fstest.MapFile{
			Data: []byte(`{"cases":[{"id":"ext-1","title":"Poster","image":"/studio-api/library-assets/inspirations/insp-01.webp","thumbnail":"/studio-api/library-assets/thumbs/inspirations/insp-01.webp","sourceLabel":"EvoLinkAI","prompt":"poster prompt","category":"Poster"}]}`),
		},
		"image-library/cases/case-1.webp":             &fstest.MapFile{Data: []byte("RIFFmockwebp1")},
		"image-library/thumbs/cases/case-1.webp":      &fstest.MapFile{Data: []byte("RIFFmockthumb1")},
		"image-library/inspirations/insp-01.webp":     &fstest.MapFile{Data: []byte("RIFFmockinsp1")},
		"image-library/thumbs/inspirations/insp-01.webp": &fstest.MapFile{Data: []byte("RIFFmockinspthumb1")},
	}

	srv, err := New(Options{
		DataDir:              t.TempDir(),
		InProcessGatewayHost: "sub2api.internal",
		InProcessTransport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			mux.ServeHTTP(rec, req)
			return rec.Result(), nil
		}),
		AllowSameOriginEmbed: true,
		AllowPersonalProvidersFunc: func(context.Context) bool {
			return allowPersonal.Load()
		},
		StaticFS: staticFS,
	})
	if err != nil {
		t.Fatalf("New embedded server: %v", err)
	}
	defer func() {
		srv.BeginShutdown()
		_ = srv.Close()
	}()

	// 1. /studio-api/library serves StaticFS cases + inspirations + 14 illustrated videoInspirations
	libReq := httptest.NewRequest(http.MethodGet, "http://ohlao.example/studio-api/library", nil)
	libReq.Header.Set("Authorization", "Bearer jwt-user")
	libRec := httptest.NewRecorder()
	srv.ServeHTTP(libRec, libReq)
	if libRec.Code != http.StatusOK {
		t.Fatalf("library status = %d body=%s", libRec.Code, libRec.Body.String())
	}
	var libBody map[string]any
	if err := json.Unmarshal(libRec.Body.Bytes(), &libBody); err != nil {
		t.Fatalf("decode library: %v", err)
	}
	casesArr, _ := libBody["cases"].([]any)
	vidArr, _ := libBody["videoInspirations"].([]any)
	if len(casesArr) != 2 || len(vidArr) != 14 {
		t.Fatalf("unexpected staticfs library counts: cases=%d vids=%d", len(casesArr), len(vidArr))
	}

	// 2. /studio-api/library-assets/* serves image-library/* from StaticFS
	assetReq := httptest.NewRequest(http.MethodGet, "http://ohlao.example/studio-api/library-assets/cases/case-1.webp", nil)
	assetRec := httptest.NewRecorder()
	srv.ServeHTTP(assetRec, assetReq)
	if assetRec.Code != http.StatusOK || !strings.Contains(assetRec.Header().Get("Content-Type"), "image/webp") {
		t.Fatalf("asset response status=%d type=%q", assetRec.Code, assetRec.Header().Get("Content-Type"))
	}

	// 3. In-process /studio-api/prompt/critique works through Sub2API when personal providers disabled
	critReq := httptest.NewRequest(http.MethodPost, "http://ohlao.example/studio-api/prompt/critique",
		strings.NewReader(`{"apiKey":"sk-sub2api","gatewayBaseUrl":"https://ohlao.example/v1","providerType":"gateway-account","prompt":"crystal clock","targetScore":85}`))
	critReq.Header.Set("Authorization", "Bearer jwt-user")
	critReq.Header.Set("X-Forwarded-Proto", "https")
	critReq.Header.Set("Content-Type", "application/json")
	critRec := httptest.NewRecorder()
	srv.ServeHTTP(critRec, critReq)
	if critRec.Code != http.StatusOK {
		t.Fatalf("in-process critique status=%d body=%s", critRec.Code, critRec.Body.String())
	}
	var critBody map[string]any
	if err := json.Unmarshal(critRec.Body.Bytes(), &critBody); err != nil {
		t.Fatalf("decode critique: %v", err)
	}
	if critBody["passed"] != true || critBody["score"] != float64(92) {
		t.Fatalf("unexpected critique payload: %#v", critBody)
	}

	// 4. Personal manual provider critique is blocked when AllowPersonalProvidersFunc=false
	badCritReq := httptest.NewRequest(http.MethodPost, "http://ohlao.example/studio-api/prompt/critique",
		strings.NewReader(`{"apiKey":"sk-ext","apiKeySource":"manual","gatewayBaseUrl":"https://api.openai.com/v1","providerType":"openai-compatible","prompt":"crystal clock"}`))
	badCritReq.Header.Set("Authorization", "Bearer jwt-user")
	badCritReq.Header.Set("Content-Type", "application/json")
	badCritRec := httptest.NewRecorder()
	srv.ServeHTTP(badCritRec, badCritReq)
	if badCritRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 PERSONAL_PROVIDER_DISABLED for manual critique, got %d body=%s", badCritRec.Code, badCritRec.Body.String())
	}
}
