package handler

import (
	"crypto/subtle"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strconv"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func (h *UsageHandler) PointsAccount(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "请先登录")
		return
	}
	if _, isSubsite := service.SubsiteTenantFromContext(c.Request.Context()); isSubsite && !service.EffectiveGameEnabled(c.Request.Context(), h.settingService) {
		response.Forbidden(c, "当前分站暂未开放积分活动")
		return
	}
	action := "read"
	if c.Request.Method == "POST" {
		action = "register"
	}
	if c.Param("action") == "checkin" {
		action = "checkin"
	} else if c.Param("action") != "" {
		response.NotFound(c, "积分接口不存在")
		return
	}
	limit, e1 := strconv.Atoi(c.DefaultQuery("limit", "20"))
	offset, e2 := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if e1 != nil || e2 != nil {
		response.BadRequest(c, "分页无效")
		return
	}
	c.Header("Cache-Control", "no-store")
	account, awarded, err := h.usageService.UserPoints(c.Request.Context(), subject.UserID, action, limit, offset)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"account": account, "awarded": awarded})
}

func (h *UsageHandler) PointsRedeemCatalog(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "请先登录")
		return
	}
	if _, isSubsite := service.SubsiteTenantFromContext(c.Request.Context()); isSubsite && !service.EffectiveGameEnabled(c.Request.Context(), h.settingService) {
		response.Forbidden(c, "当前分站暂未开放积分兑换")
		return
	}
	c.Header("Cache-Control", "no-store")
	catalog, err := h.usageService.GetPointsRedeemCatalog(c.Request.Context(), subject.UserID, currentGameSubsiteID(c))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, catalog)
}

func (h *UsageHandler) PointsRedeem(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "请先登录")
		return
	}
	if _, isSubsite := service.SubsiteTenantFromContext(c.Request.Context()); isSubsite && !service.EffectiveGameEnabled(c.Request.Context(), h.settingService) {
		response.Forbidden(c, "当前分站暂未开放积分兑换")
		return
	}
	var req struct {
		ItemID string `json:"item_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "兑换请求无效")
		return
	}
	c.Header("Cache-Control", "no-store")
	res, err := h.usageService.RedeemPointsForBalance(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.ItemID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, res)
}

func (h *UsageHandler) PointsBindings(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		response.Unauthorized(c, "请先登录")
		return
	}
	if _, isSubsite := service.SubsiteTenantFromContext(c.Request.Context()); isSubsite && !service.EffectiveGameEnabled(c.Request.Context(), h.settingService) {
		response.Forbidden(c, "当前分站暂未开放积分活动")
		return
	}
	c.Header("Cache-Control", "no-store")
	if c.Request.Method == "POST" {
		code, err := h.usageService.CreatePointsBindingCode(c.Request.Context(), subject.UserID)
		if err != nil {
			response.ErrorFrom(c, err)
			return
		}
		response.Success(c, code)
		return
	}
	if c.Request.Method == "DELETE" {
		var identity service.PointsIdentity
		if err := c.ShouldBindJSON(&identity); err != nil {
			response.BadRequest(c, "关联身份无效")
			return
		}
		if err := h.usageService.RevokePointsBinding(c.Request.Context(), subject.UserID, identity); err != nil {
			response.ErrorFrom(c, err)
			return
		}
	}
	identities, err := h.usageService.ListPointsBindings(c.Request.Context(), subject.UserID)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"bindings": identities})
}

func (h *UsageHandler) PointsPolicy(c *gin.Context) {
	if c.Request.Method == "PUT" {
		var p service.PointsPolicy
		if err := c.ShouldBindJSON(&p); err != nil {
			response.BadRequest(c, "积分设置无效")
			return
		}
		if err := h.usageService.SavePointsPolicy(c.Request.Context(), p); err != nil {
			response.ErrorFrom(c, err)
			return
		}
	}
	p, err := h.usageService.GetPointsPolicy(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, p)
}

func (h *UsageHandler) LotteryPolicy(c *gin.Context) {
	if c.Request.Method == "PUT" {
		var p service.LotteryPolicy
		if err := c.ShouldBindJSON(&p); err != nil {
			response.BadRequest(c, "扭蛋设置无效")
			return
		}
		if err := h.usageService.SaveLotteryPolicy(c.Request.Context(), p); err != nil {
			response.ErrorFrom(c, err)
			return
		}
	}
	p, err := h.usageService.GetLotteryPolicy(c.Request.Context())
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, p)
}

func (h *UsageHandler) LotteryDraws(c *gin.Context) {
	limit, e1 := strconv.Atoi(c.DefaultQuery("limit", "20"))
	offset, e2 := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if e1 != nil || e2 != nil {
		response.BadRequest(c, "分页无效")
		return
	}
	var userIDFilter *int64
	if raw := c.Query("user_id"); raw != "" {
		parsed, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || parsed <= 0 {
			response.BadRequest(c, "user_id 无效")
			return
		}
		userIDFilter = &parsed
	}
	data, err := h.usageService.ListLotteryDraws(c.Request.Context(), userIDFilter, limit, offset)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, data)
}

// This credential belongs only to the trusted external points bridge. It cannot be used as
// a user session or API key. Browser requests are never accepted on this bridge.
func PointsBridgeAuth() gin.HandlerFunc {
	expected := os.Getenv("OHLAO_POINTS_BRIDGE_TOKEN")
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		actual := c.GetHeader("X-OHLAO-Points-Token")
		if len(expected) < 32 || len(actual) != len(expected) || subtle.ConstantTimeCompare([]byte(actual), []byte(expected)) != 1 || c.GetHeader("Origin") != "" {
			response.Unauthorized(c, "积分服务凭据无效")
			c.Abort()
			return
		}
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 8192)
		c.Next()
	}
}

func (h *UsageHandler) PointsBridge(c *gin.Context) {
	var in struct {
		Identity    service.PointsIdentity `json:"identity"`
		UserID      int64                  `json:"user_id"`
		Action      string                 `json:"action"`
		Code        string                 `json:"code"`
		Limit       int                    `json:"limit"`
		Offset      int                    `json:"offset"`
		Path        string                 `json:"path"`
		Query       string                 `json:"query"`
		Status      string                 `json:"status"`
		AccountID   string                 `json:"account_id"`
		Order       service.PointsOrder    `json:"order"`
		Note        string                 `json:"note"`
		InviteCode  string                 `json:"invite_code"`
		InviteCount int64                  `json:"invite_count"`
		InviteRate  int64                  `json:"invite_rate"`
	}
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	if decoder.Decode(&in) != nil {
		response.BadRequest(c, "积分请求无效")
		return
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		response.BadRequest(c, "积分请求无效")
		return
	}
	if in.Limit == 0 {
		in.Limit = 20
	}
	if in.Action == "manage" {
		data, err := h.usageService.PointsManagement(c.Request.Context(), in.Path, in.Limit, in.Offset, in.Query, in.Status, in.AccountID)
		if err != nil {
			response.ErrorFrom(c, err)
			return
		}
		response.Success(c, data)
		return
	}
	if in.Action == "reserve" || in.Action == "resolve" {
		var data *service.PointsOrder
		var err error
		if in.Action == "reserve" {
			data, err = h.usageService.ReservePointsOrder(c.Request.Context(), in.Order)
		} else {
			data, err = h.usageService.ResolvePointsOrder(c.Request.Context(), in.Order.ID, in.Status, in.Note)
		}
		if err != nil {
			response.ErrorFrom(c, err)
			return
		}
		response.Success(c, data)
		return
	}
	if in.Action == "invite" {
		if err := h.usageService.CreditPointsInvite(c.Request.Context(), in.Identity, in.InviteCode, in.InviteCount, in.InviteRate); err != nil {
			response.ErrorFrom(c, err)
			return
		}
		response.Success(c, gin.H{"credited": true})
		return
	}
	if in.Action == "bind" {
		if in.UserID != 0 {
			response.BadRequest(c, "绑定必须使用一次性绑定码")
			return
		}
		if err := h.usageService.BindPointsIdentity(c.Request.Context(), in.Code, in.Identity); err != nil {
			response.ErrorFrom(c, err)
			return
		}
		response.Success(c, gin.H{"bound": true})
		return
	}
	var a *service.PointsAccount
	var awarded bool
	var err error
	if in.UserID > 0 && in.Identity == (service.PointsIdentity{}) {
		a, awarded, err = h.usageService.UserPoints(c.Request.Context(), in.UserID, in.Action, in.Limit, in.Offset)
	} else if in.UserID == 0 {
		a, awarded, err = h.usageService.ExternalPoints(c.Request.Context(), in.Identity, in.Action, in.Limit, in.Offset)
	} else {
		response.BadRequest(c, "关联身份无效")
		return
	}
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, gin.H{"account": a, "awarded": awarded})
}
