package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/url"
	"strconv"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type gameSnapshots interface {
	Snapshot(context.Context, int64, string, int) (service.GameSnapshot, error)
}
type gamePoints interface {
	UserPoints(context.Context, int64, string, int, int) (*service.PointsAccount, bool, error)
}
type GameHandler struct {
	ranking gameSnapshots
	points  gamePoints
}

func NewGameHandler(usage *service.UsageService) *GameHandler {
	if usage == nil {
		return nil
	}
	return &GameHandler{ranking: service.NewGameService(usage), points: usage}
}

func gameError(c *gin.Context, status int, code, message string) {
	c.Header("Cache-Control", "no-store")
	c.JSON(status, gin.H{"success": false, "code": code, "message": message})
}

func (h *GameHandler) Ranking(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "10"))
	period := c.DefaultQuery("period", "week")
	if err != nil || limit < 1 || limit > 10 || (period != "today" && period != "week" && period != "month") {
		gameError(c, 400, "invalid_range", "排行范围无效")
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	data, err := h.ranking.Snapshot(ctx, subject.UserID, period, limit)
	if err != nil {
		gameError(c, 503, "ranking_unavailable", "排行暂时不可用，请刷新重试")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": data})
}

// The authenticated site user owns the account. The game cannot specify an
// identity or award amount, and there is no fallback to an external ledger.
func (h *GameHandler) Points(c *gin.Context) {
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	action, method := c.Param("action"), c.Request.Method
	validAccount := action == "account" && (method == "GET" || method == "POST")
	validCheckin := action == "checkin" && method == "POST"
	if !validAccount && !validCheckin {
		gameError(c, 404, "not_found", "积分接口不存在")
		return
	}
	limit, e1 := strconv.Atoi(c.DefaultQuery("limit", "20"))
	offset, e2 := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if e1 != nil || e2 != nil || limit < 1 || limit > 50 || offset < 0 || offset > 1000000 {
		gameError(c, 400, "invalid_page", "分页无效")
		return
	}
	if method == "POST" {
		origin, err := url.Parse(c.GetHeader("Origin"))
		if err != nil || origin.Host != c.Request.Host || (origin.Scheme != "http" && origin.Scheme != "https") || origin.User != nil || c.GetHeader("Sec-Fetch-Site") == "cross-site" {
			gameError(c, 403, "invalid_origin", "请从本站操作")
			return
		}
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, 1025))
		var fields map[string]json.RawMessage
		if c.ContentType() != "application/json" || err != nil || len(body) > 1024 || json.Unmarshal(body, &fields) != nil || fields == nil || len(fields) != 0 {
			gameError(c, 400, "invalid_body", "请求不能指定身份或积分")
			return
		}
	}
	operation := "read"
	if method == "POST" {
		operation = "register"
		if action == "checkin" {
			operation = "checkin"
		}
	}
	account, awarded, err := h.points.UserPoints(c.Request.Context(), subject.UserID, operation, limit, offset)
	if err != nil {
		status := infraerrors.Code(err)
		if status >= 500 {
			gameError(c, 503, "points_unconfirmed", "积分结果暂未确认，请刷新核对后重试")
		} else {
			gameError(c, status, infraerrors.Reason(err), infraerrors.Message(err))
		}
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": account, "awarded": awarded})
}
