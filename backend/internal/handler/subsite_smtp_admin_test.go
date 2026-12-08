package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type handlerSecretEncryptor struct{}

func (handlerSecretEncryptor) Encrypt(plaintext string) (string, error) {
	return "encval:" + plaintext, nil
}

func (handlerSecretEncryptor) Decrypt(ciphertext string) (string, error) {
	return strings.TrimPrefix(ciphertext, "encval:"), nil
}

type stubHandlerSMTPSubsiteRepo struct {
	service.SubsiteRepository
	subsites map[int64]*service.Subsite
}

func (r *stubHandlerSMTPSubsiteRepo) GetSubsiteByID(_ context.Context, id int64) (*service.Subsite, error) {
	sub, ok := r.subsites[id]
	if !ok {
		return nil, service.ErrSubsiteNotFound
	}
	cp := *sub
	return &cp, nil
}

func (r *stubHandlerSMTPSubsiteRepo) CreateAuditLog(_ context.Context, _ *service.SubsiteAuditLog) error {
	return nil
}

func (r *stubHandlerSMTPSubsiteRepo) UpdateSubsiteSMTP(_ context.Context, subsiteID int64, input service.SubsiteSMTPUpdateInput) (*service.Subsite, error) {
	sub, ok := r.subsites[subsiteID]
	if !ok {
		return nil, service.ErrSubsiteNotFound
	}
	sub.SMTPEnabled = input.Enabled
	sub.SMTPHost = input.Host
	sub.SMTPPort = input.Port
	sub.SMTPUsername = input.Username
	if input.PasswordEncrypted != nil {
		sub.SMTPPasswordEncrypted = *input.PasswordEncrypted
	}
	sub.SMTPPasswordConfigured = strings.TrimSpace(sub.SMTPPasswordEncrypted) != ""
	sub.SMTPFromEmail = input.FromEmail
	sub.SMTPFromName = input.FromName
	sub.SMTPUseTLS = input.UseTLS
	cp := *sub
	return &cp, nil
}

func (r *stubHandlerSMTPSubsiteRepo) UpdateSubsiteLoginMedia(_ context.Context, subsiteID int64, mediaURL, mediaType string) (*service.Subsite, error) {
	sub, ok := r.subsites[subsiteID]
	if !ok {
		return nil, service.ErrSubsiteNotFound
	}
	sub.LoginMediaURL = mediaURL
	sub.LoginMediaType = mediaType
	cp := *sub
	return &cp, nil
}

func TestSubsiteAdminHandler_SMTPAndMediaLifecycle(t *testing.T) {
	gin.SetMode(gin.TestMode)

	repo := &stubHandlerSMTPSubsiteRepo{
		subsites: map[int64]*service.Subsite{
			77: {
				ID:          77,
				OwnerUserID: 501,
				Status:      service.SubsiteStatusActive,
				SiteName:    "Handler Subsite",
			},
		},
	}
	cfg := &config.Config{}
	subSvc := service.NewSubsiteService(repo, nil, cfg, nil)
	subSvc.SetSecretEncryptor(handlerSecretEncryptor{})
	subSvc.SetMediaDir(t.TempDir())

	adminHandler := NewSubsiteAdminHandler(subSvc)
	publicHandler := NewSubsiteHandler(subSvc, cfg)

	router := gin.New()
	router.Use(func(c *gin.Context) {
		if strings.HasPrefix(c.Request.URL.Path, "/api/v1/subsite-admin") {
			c.Set(string(middleware2.ContextKeyOwnedSubsite), repo.subsites[77])
		}
		c.Next()
	})
	router.PUT("/api/v1/subsite-admin/smtp", adminHandler.UpdateSMTP)
	router.POST("/api/v1/subsite-admin/smtp/test-connection", adminHandler.TestSMTPConnection)
	router.POST("/api/v1/subsite-admin/brand/login-media", adminHandler.UploadLoginMedia)
	router.DELETE("/api/v1/subsite-admin/brand/login-media", adminHandler.DeleteLoginMedia)
	router.GET("/api/v1/public/subsite-media/:subsite_id/:filename", publicHandler.ServePublicMedia)

	// 1. UpdateSMTP saves config and response NEVER exposes plaintext or encrypted password.
	body := `{"enabled":true,"host":"smtp.partner.example.com","port":465,"username":"no-reply@partner.example.com","password":"super-secret-password","from_email":"no-reply@partner.example.com","from_name":"Partner","use_tls":true}`
	req := httptest.NewRequest(http.MethodPut, "/api/v1/subsite-admin/smtp", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	require.Equal(t, http.StatusOK, rec.Code)
	respStr := rec.Body.String()
	require.NotContains(t, respStr, "super-secret-password")
	require.NotContains(t, respStr, "encval:")
	require.Contains(t, respStr, `"smtp_password_configured":true`)

	// 2. TestSMTPConnection without emailService returns 500 safely rather than panicking.
	reqConn := httptest.NewRequest(http.MethodPost, "/api/v1/subsite-admin/smtp/test-connection", strings.NewReader(`{"host":"smtp.partner.example.com","port":465}`))
	reqConn.Header.Set("Content-Type", "application/json")
	recConn := httptest.NewRecorder()
	router.ServeHTTP(recConn, reqConn)
	require.Equal(t, http.StatusInternalServerError, recConn.Code)

	// 3. UploadLoginMedia stores PNG and ServePublicMedia serves it with HTTP 200; traversal returns 404.
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	part, err := mw.CreateFormFile("file", "backdrop.png")
	require.NoError(t, err)
	pngBytes := append([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}, bytes.Repeat([]byte{0x02}, 32)...)
	_, err = part.Write(pngBytes)
	require.NoError(t, err)
	require.NoError(t, mw.Close())

	reqUp := httptest.NewRequest(http.MethodPost, "/api/v1/subsite-admin/brand/login-media", &buf)
	reqUp.Header.Set("Content-Type", mw.FormDataContentType())
	recUp := httptest.NewRecorder()
	router.ServeHTTP(recUp, reqUp)
	require.Equal(t, http.StatusOK, recUp.Code)

	var upPayload struct {
		Data struct {
			LoginMediaURL  string `json:"login_media_url"`
			LoginMediaType string `json:"login_media_type"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(recUp.Body.Bytes(), &upPayload))
	require.Equal(t, "image", upPayload.Data.LoginMediaType)
	require.True(t, strings.HasPrefix(upPayload.Data.LoginMediaURL, "/api/v1/public/subsite-media/77/"))

	reqGet := httptest.NewRequest(http.MethodGet, upPayload.Data.LoginMediaURL, nil)
	recGet := httptest.NewRecorder()
	router.ServeHTTP(recGet, reqGet)
	require.Equal(t, http.StatusOK, recGet.Code)
	require.Equal(t, "image/png", recGet.Header().Get("Content-Type"))
	require.Equal(t, pngBytes, recGet.Body.Bytes())

	reqBad := httptest.NewRequest(http.MethodGet, "/api/v1/public/subsite-media/77/..%2fetc%2fpasswd", nil)
	recBad := httptest.NewRecorder()
	router.ServeHTTP(recBad, reqBad)
	require.Equal(t, http.StatusNotFound, recBad.Code)

	// 4. DeleteLoginMedia clears override and returns 404 on subsequent public fetch.
	reqDel := httptest.NewRequest(http.MethodDelete, "/api/v1/subsite-admin/brand/login-media", nil)
	recDel := httptest.NewRecorder()
	router.ServeHTTP(recDel, reqDel)
	require.Equal(t, http.StatusOK, recDel.Code)

	reqAfterDel := httptest.NewRequest(http.MethodGet, upPayload.Data.LoginMediaURL, nil)
	recAfterDel := httptest.NewRecorder()
	router.ServeHTTP(recAfterDel, reqAfterDel)
	require.Equal(t, http.StatusNotFound, recAfterDel.Code)
}
