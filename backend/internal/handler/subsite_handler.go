package handler

import (
	"crypto/subtle"
	"net"
	"net/http"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	middleware2 "github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// SubsiteHandler handles public/internal subsite edge gates and main-site user self-apply flows.
type SubsiteHandler struct {
	subsiteService *service.SubsiteService
	cfg            *config.Config
}

func NewSubsiteHandler(subsiteService *service.SubsiteService, cfg *config.Config) *SubsiteHandler {
	return &SubsiteHandler{
		subsiteService: subsiteService,
		cfg:            cfg,
	}
}

type submitSubsiteApplicationRequest struct {
	SiteName     string   `json:"site_name" binding:"required"`
	ApplyReason  string   `json:"apply_reason" binding:"required"`
	MaxFeeAmount *float64 `json:"max_fee_amount"`
}

// TLSAsk validates whether an edge Caddy instance may issue an on-demand TLS certificate
// for the requested domain.
// GET /internal/subsites/tls-ask?domain=...
func (h *SubsiteHandler) TLSAsk(c *gin.Context) {
	if !h.isAuthorizedTLSAskCaller(c) {
		response.Forbidden(c, "TLS ask caller not authorized")
		return
	}
	if h == nil || h.subsiteService == nil {
		response.Error(c, http.StatusServiceUnavailable, "subsite service unavailable")
		return
	}
	domain := strings.TrimSpace(c.Query("domain"))
	if domain == "" {
		response.Forbidden(c, "missing domain parameter")
		return
	}
	if err := h.subsiteService.CheckTLSAsk(c.Request.Context(), domain); err != nil {
		response.ErrorFrom(c, err)
		return
	}
	c.String(http.StatusOK, "ok")
}

func (h *SubsiteHandler) isAuthorizedTLSAskCaller(c *gin.Context) bool {
	if c == nil || c.Request == nil {
		return false
	}
	if h != nil && h.cfg != nil {
		edgeSecret := strings.TrimSpace(h.cfg.Subsite.EdgeSecret)
		reqSecret := strings.TrimSpace(c.GetHeader(middleware2.HeaderSubsiteEdgeSecret))
		if edgeSecret != "" && reqSecret != "" && subtle.ConstantTimeCompare([]byte(reqSecret), []byte(edgeSecret)) == 1 {
			return true
		}
	}
	remoteIP := extractRemoteAddrIP(c.Request.RemoteAddr)
	if remoteIP == nil {
		return false
	}
	return remoteIP.IsLoopback()
}

func extractRemoteAddrIP(remoteAddr string) net.IP {
	raw := strings.TrimSpace(remoteAddr)
	if raw == "" {
		return nil
	}
	if host, _, err := net.SplitHostPort(raw); err == nil {
		raw = host
	}
	return net.ParseIP(strings.Trim(raw, "[]"))
}

// GetMyApplicationStatus returns the authenticated user's self-service subsite application status.
// GET /api/v1/user/subsite-application/status
func (h *SubsiteHandler) GetMyApplicationStatus(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if _, isSubsite := middleware2.GetSubsiteTenantFromContext(c); isSubsite {
		response.ErrorFrom(c, service.ErrSubsiteMainSiteOnly)
		return
	}
	if h == nil || h.subsiteService == nil {
		response.InternalError(c, "subsite service unavailable")
		return
	}
	view, err := h.subsiteService.GetMySubsiteApplicationStatus(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, view)
}

// SubmitApplication submits a new self-service subsite application on the main site.
// POST /api/v1/user/subsite-application
func (h *SubsiteHandler) SubmitApplication(c *gin.Context) {
	subject, ok := requireJWTSessionSubject(c)
	if !ok {
		return
	}
	if _, isSubsite := middleware2.GetSubsiteTenantFromContext(c); isSubsite {
		response.ErrorFrom(c, service.ErrSubsiteMainSiteOnly)
		return
	}
	if h == nil || h.subsiteService == nil {
		response.InternalError(c, "subsite service unavailable")
		return
	}
	var req submitSubsiteApplicationRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid application request: "+err.Error())
		return
	}
	view, err := h.subsiteService.SubmitSubsiteApplication(c.Request.Context(), subject.UserID, req.SiteName, req.ApplyReason, req.MaxFeeAmount)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Created(c, view)
}
