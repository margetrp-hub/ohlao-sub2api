package admin

import (
	"database/sql"
	"errors"
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// AccountHealthHandler 管理账号健康分：快照列表、阈值配置、手动隔离/恢复。
type AccountHealthHandler struct {
	service *service.AccountHealthService
}

func NewAccountHealthHandler(svc *service.AccountHealthService) *AccountHealthHandler {
	return &AccountHealthHandler{service: svc}
}

func (h *AccountHealthHandler) requireService(c *gin.Context) bool {
	if h == nil || h.service == nil {
		response.ErrorFrom(c, errors.New("account health service unavailable"))
		return false
	}
	return true
}

// Snapshot 返回最近一次评估快照。
// GET /api/v1/admin/account-health
func (h *AccountHealthHandler) Snapshot(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	response.Success(c, h.service.Report())
}

// RecentRequests returns a bounded, read-only batch for the visible account page.
func (h *AccountHealthHandler) RecentRequests(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	var req struct {
		AccountIDs []int64 `json:"account_ids" binding:"required,min=1,max=100,dive,gt=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Expected 1 to 100 positive account IDs")
		return
	}
	result, err := h.service.RecentRequests(c.Request.Context(), req.AccountIDs)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, result)
}

// GetSettings 读取阈值配置。
// GET /api/v1/admin/account-health/settings
func (h *AccountHealthHandler) GetSettings(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	response.Success(c, h.service.GetSettings(c.Request.Context()))
}

// UpdateSettings 更新阈值配置。
// PUT /api/v1/admin/account-health/settings
func (h *AccountHealthHandler) UpdateSettings(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	var req service.AccountHealthSettings
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "Invalid request: "+err.Error())
		return
	}
	out, err := h.service.UpdateSettings(c.Request.Context(), req)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, out)
}

// Isolate 手动隔离账号 24h。
// POST /api/v1/admin/account-health/:id/isolate
func (h *AccountHealthHandler) Isolate(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid account ID")
		return
	}
	if err := h.service.Isolate(c.Request.Context(), id); err != nil {
		h.mutationError(c, err)
		return
	}
	response.Success(c, gin.H{"message": "Account isolated successfully"})
}

// Resume 手动恢复账号。
// POST /api/v1/admin/account-health/:id/resume
func (h *AccountHealthHandler) Resume(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid account ID")
		return
	}
	if err := h.service.Resume(c.Request.Context(), id); err != nil {
		h.mutationError(c, err)
		return
	}
	response.Success(c, gin.H{"message": "Account resumed successfully"})
}

// AntiBanDoctor 运行非技术站长一键防封与开站体检。
// GET /api/v1/admin/account-health/anti-ban-doctor
func (h *AccountHealthHandler) AntiBanDoctor(c *gin.Context) {
	if !h.requireService(c) {
		return
	}
	report, err := h.service.RunAntiBanDoctor(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, report)
}

func (h *AccountHealthHandler) mutationError(c *gin.Context, err error) {
	if errors.Is(err, service.ErrAccountHealthConflict) {
		c.JSON(409, gin.H{"code": 409, "message": err.Error()})
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(404, gin.H{"code": 404, "message": "Account not found"})
		return
	}
	response.ErrorFrom(c, err)
}
