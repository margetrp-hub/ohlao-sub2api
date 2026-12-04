package admin

import (
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type inboundIPAccessCloudflareView struct {
	Enabled            bool   `json:"enabled"`
	ZoneID             string `json:"zone_id"`
	APITokenConfigured bool   `json:"api_token_configured"`
	LastSyncedAt       string `json:"last_synced_at,omitempty"`
	LastSyncStatus     string `json:"last_sync_status,omitempty"`
	LastSyncMessage    string `json:"last_sync_message,omitempty"`
}

type inboundIPAccessAdminView struct {
	Enabled                 bool                                    `json:"enabled"`
	TrustedIPs              []string                                `json:"trusted_ips"`
	BlockedIPs              []service.BlockedIPEntry                `json:"blocked_ips"`
	InvalidAuthAbuse        service.InvalidAuthAbuseRuntimeSettings `json:"invalid_auth_abuse"`
	InvalidAuthAbuseHealth  service.InvalidAuthAbuseHealth          `json:"invalid_auth_abuse_health"`
	SelfService             service.UserIPWhitelistPolicy           `json:"self_service"`
	Cloudflare              inboundIPAccessCloudflareView           `json:"cloudflare"`
	CurrentClientIP         string                                  `json:"current_client_ip"`
	EncryptionKeyConfigured bool                                    `json:"encryption_key_configured"`
	UserEntries             []service.UserIPWhitelistEntry          `json:"user_entries"`
	SyncResult              *service.CloudflareSyncResult           `json:"sync_result,omitempty"`
}

func (h *SettingHandler) buildInboundIPAccessView(c *gin.Context, settings *service.InboundIPAccessSettings, syncRes *service.CloudflareSyncResult) (inboundIPAccessAdminView, error) {
	entries, err := h.settingService.ListUserIPWhitelistEntries(c.Request.Context())
	if err != nil {
		return inboundIPAccessAdminView{}, err
	}
	var abuseHealth service.InvalidAuthAbuseHealth
	if h.apiKeyService != nil {
		abuseHealth = h.apiKeyService.InvalidAuthAbuseHealth()
	}
	trusted := settings.TrustedIPs
	if trusted == nil {
		trusted = []string{}
	}
	blocked := settings.BlockedIPs
	if blocked == nil {
		blocked = []service.BlockedIPEntry{}
	}
	return inboundIPAccessAdminView{
		Enabled:                settings.Enabled,
		TrustedIPs:             trusted,
		BlockedIPs:             blocked,
		InvalidAuthAbuse:       settings.InvalidAuthAbuse,
		InvalidAuthAbuseHealth: abuseHealth,
		SelfService:            settings.SelfService,
		Cloudflare: inboundIPAccessCloudflareView{
			Enabled:            settings.Cloudflare.Enabled,
			ZoneID:             settings.Cloudflare.ZoneID,
			APITokenConfigured: strings.TrimSpace(settings.Cloudflare.APITokenEncrypted) != "",
			LastSyncedAt:       settings.Cloudflare.LastSyncedAt,
			LastSyncStatus:     settings.Cloudflare.LastSyncStatus,
			LastSyncMessage:    settings.Cloudflare.LastSyncMessage,
		},
		CurrentClientIP:         strings.TrimSpace(middleware2.SecurityClientIP(c)),
		EncryptionKeyConfigured: h.settingService.IsTotpEncryptionKeyConfigured(),
		UserEntries:             entries,
		SyncResult:              syncRes,
	}, nil
}

// GetInboundIPAccessSettings 获取入站 IP 访问控制与用户白名单申请列表。
// GET /api/v1/admin/settings/inbound-ip-access
func (h *SettingHandler) GetInboundIPAccessSettings(c *gin.Context) {
	if h.settingService == nil {
		response.InternalError(c, "Setting service not initialized")
		return
	}
	settings, err := h.settingService.GetInboundIPAccessSettings(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	view, err := h.buildInboundIPAccessView(c, settings, nil)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, view)
}

// UpdateInboundIPAccessSettings 保存入站 IP 访问控制、限流参数及 Cloudflare 同步配置。
// PUT /api/v1/admin/settings/inbound-ip-access
func (h *SettingHandler) UpdateInboundIPAccessSettings(c *gin.Context) {
	if h.settingService == nil {
		response.InternalError(c, "Setting service not initialized")
		return
	}
	var req service.InboundIPAccessUpdateInput
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	req.CurrentClientIP = strings.TrimSpace(middleware2.SecurityClientIP(c))
	updated, syncRes, err := h.settingService.SetInboundIPAccessSettings(c.Request.Context(), req)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	view, err := h.buildInboundIPAccessView(c, updated, syncRes)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, view)
}

type syncInboundIPCloudflareRequest struct {
	Direction string `json:"direction"`
}

// SyncInboundIPAccessCloudflare 手动执行一次与 Cloudflare Zone IP Access Rules 的同步。
// POST /api/v1/admin/settings/inbound-ip-access/sync-cloudflare
func (h *SettingHandler) SyncInboundIPAccessCloudflare(c *gin.Context) {
	if h.settingService == nil {
		response.InternalError(c, "Setting service not initialized")
		return
	}
	var req syncInboundIPCloudflareRequest
	if c.Request != nil && c.Request.ContentLength > 0 {
		if err := c.ShouldBindJSON(&req); err != nil {
			response.BadRequest(c, "Invalid request: "+err.Error())
			return
		}
	}
	updated, syncRes, err := h.settingService.SyncInboundIPAccessCloudflare(c.Request.Context(), req.Direction)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	view, err := h.buildInboundIPAccessView(c, updated, syncRes)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, view)
}

type reviewUserIPWhitelistRequest struct {
	Action       string `json:"action"`
	RejectReason string `json:"reject_reason"`
}

// ReviewUserIPWhitelistEntry 管理员审批、拒绝或删除用户提交的白名单记录。
// POST /api/v1/admin/settings/inbound-ip-access/requests/:id/review
func (h *SettingHandler) ReviewUserIPWhitelistEntry(c *gin.Context) {
	if h.settingService == nil {
		response.InternalError(c, "Setting service not initialized")
		return
	}
	entryID := strings.TrimSpace(c.Param("id"))
	if entryID == "" {
		response.BadRequest(c, "Missing entry id")
		return
	}
	var req reviewUserIPWhitelistRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	var adminID int64
	if subj, ok := middleware2.GetAuthSubjectFromContext(c); ok {
		adminID = subj.UserID
	}
	entry, err := h.settingService.ReviewUserIPWhitelistEntry(c.Request.Context(), adminID, entryID, req.Action, req.RejectReason)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	settings, err := h.settingService.GetInboundIPAccessSettings(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	view, err := h.buildInboundIPAccessView(c, settings, nil)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{
		"entry":    entry,
		"overview": view,
	})
}
