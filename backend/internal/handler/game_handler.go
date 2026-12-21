package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/url"
	"strconv"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type gameSnapshots interface {
	Snapshot(context.Context, int64, string, int) (service.GameSnapshot, error)
}
type gameSiteSnapshots interface {
	SnapshotForSite(context.Context, int64, *int64, string, int) (service.GameSnapshot, error)
}
type gamePoints interface {
	UserPoints(context.Context, int64, string, int, int) (*service.PointsAccount, bool, error)
}
type gameLottery interface {
	GetLotteryState(context.Context, int64, *int64) (*service.LotteryStateView, error)
	DrawLottery(context.Context, int64, *int64, int) (*service.LotteryDrawResponse, error)
	ListLotteryDraws(context.Context, *int64, int, int) (*service.LotteryDrawsAdminView, error)
}
type gameLotteryWinners interface {
	ListPublicLotteryWinners(context.Context, *int64, int) ([]service.LotteryWinnerBroadcast, error)
}
type gameEngagement interface {
	GetGameEngagement(context.Context, int64, *int64) (*service.GameEngagementView, error)
	SubmitPracticeScore(context.Context, int64, *int64, int) (*service.QuestActionResponse, error)
	ClaimBossPokeEasterEgg(context.Context, int64, *int64, int) (*service.QuestActionResponse, error)
	SendStationKudos(context.Context, int64, *int64, int64) (*service.QuestActionResponse, error)
	RedeemPointsForBalance(context.Context, int64, *int64, string) (*service.PointsRedeemResponse, error)
}
type GameHandler struct {
	ranking        gameSnapshots
	points         gamePoints
	lottery        gameLottery
	engagement     gameEngagement
	bunker         gameBunker
	settingService *service.SettingService
}

func NewGameHandler(usage *service.UsageService) *GameHandler {
	if usage == nil {
		return nil
	}
	return &GameHandler{ranking: service.NewGameService(usage), points: usage, lottery: usage, engagement: usage, bunker: usage}
}

func (h *GameHandler) SetSettingService(settingService *service.SettingService) {
	h.settingService = settingService
}

func currentGameSubsiteID(c *gin.Context) *int64 {
	if tenant, ok := middleware.GetSubsiteTenantFromContext(c); ok && tenant != nil && tenant.IsActive() {
		id := tenant.ID
		return &id
	}
	return nil
}

func (h *GameHandler) checkGameFeatureEnabled(c *gin.Context) bool {
	if !service.EffectiveGameEnabled(c.Request.Context(), h.settingService) {
		gameError(c, 403, "game_disabled", "活动中心暂未开放")
		return false
	}
	return true
}

func checkGameSameOrigin(c *gin.Context) bool {
	origin, err := url.Parse(c.GetHeader("Origin"))
	if err != nil || origin.Host != c.Request.Host || (origin.Scheme != "http" && origin.Scheme != "https") || origin.User != nil || c.GetHeader("Sec-Fetch-Site") == "cross-site" {
		gameError(c, 403, "invalid_origin", "请从本站操作")
		return false
	}
	return true
}

func gameError(c *gin.Context, status int, code, message string) {
	c.Header("Cache-Control", "no-store")
	c.JSON(status, gin.H{"success": false, "code": code, "message": message})
}

func (h *GameHandler) Ranking(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	var userID int64
	if subject, ok := middleware.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
		userID = subject.UserID
	} else if extractValidGameGuest(c) == "" {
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
	var data service.GameSnapshot
	if siteRanking, ok := h.ranking.(gameSiteSnapshots); ok {
		data, err = siteRanking.SnapshotForSite(ctx, userID, currentGameSubsiteID(c), period, limit)
	} else {
		data, err = h.ranking.Snapshot(ctx, userID, period, limit)
	}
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
	if !h.checkGameFeatureEnabled(c) {
		return
	}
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
		if !checkGameSameOrigin(c) {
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

func (h *GameHandler) LotteryState(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.lottery == nil {
		gameError(c, 503, "lottery_unavailable", "抽奖服务暂未就绪")
		return
	}
	state, err := h.lottery.GetLotteryState(c.Request.Context(), subject.UserID, currentGameSubsiteID(c))
	if err != nil {
		status := infraerrors.Code(err)
		if status >= 500 {
			gameError(c, 503, "lottery_unavailable", "抽奖状态暂时不可用，请刷新重试")
		} else {
			gameError(c, status, infraerrors.Reason(err), infraerrors.Message(err))
		}
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": state})
}

func (h *GameHandler) LotteryDraw(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.lottery == nil {
		gameError(c, 503, "lottery_unavailable", "抽奖服务暂未就绪")
		return
	}
	if !checkGameSameOrigin(c) {
		return
	}
	if c.ContentType() != "application/json" {
		gameError(c, 400, "invalid_body", "请求格式无效")
		return
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, 1025))
	if err != nil || len(body) > 1024 {
		gameError(c, 400, "invalid_body", "请求体过大或不可读")
		return
	}
	var req struct {
		Count int `json:"count"`
	}
	dec := json.NewDecoder(strings.NewReader(string(body)))
	dec.DisallowUnknownFields()
	if dec.Decode(&req) != nil {
		gameError(c, 400, "invalid_body", "抽奖参数无效")
		return
	}
	if req.Count == 0 {
		req.Count = 1
	}
	result, err := h.lottery.DrawLottery(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.Count)
	if err != nil {
		status := infraerrors.Code(err)
		if status >= 500 {
			gameError(c, 503, "lottery_unconfirmed", "抽奖结果暂未确认，请先刷新核对")
		} else {
			gameError(c, status, infraerrors.Reason(err), infraerrors.Message(err))
		}
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": result})
}

func (h *GameHandler) LotteryHistory(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.lottery == nil {
		gameError(c, 503, "lottery_unavailable", "抽奖服务暂未就绪")
		return
	}
	limit, e1 := strconv.Atoi(c.DefaultQuery("limit", "20"))
	offset, e2 := strconv.Atoi(c.DefaultQuery("offset", "0"))
	if e1 != nil || e2 != nil || limit < 1 || limit > 50 || offset < 0 || offset > 1000000 {
		gameError(c, 400, "invalid_page", "分页无效")
		return
	}
	uid := subject.UserID
	data, err := h.lottery.ListLotteryDraws(c.Request.Context(), &uid, limit, offset)
	if err != nil {
		gameError(c, 503, "lottery_unavailable", "记录暂时不可用")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": data})
}

func (h *GameHandler) LotteryWinners(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if _, ok := middleware.GetAuthSubjectFromContext(c); !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	winnersReader, ok := h.lottery.(gameLotteryWinners)
	if !ok {
		c.JSON(200, gin.H{"success": true, "data": []any{}})
		return
	}
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "12"))
	if err != nil || limit < 1 || limit > 30 {
		limit = 12
	}
	items, err := winnersReader.ListPublicLotteryWinners(c.Request.Context(), currentGameSubsiteID(c), limit)
	if err != nil {
		gameError(c, 503, "lottery_unavailable", "中奖播报暂不可用")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": items})
}

func (h *GameHandler) Engagement(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.engagement == nil {
		gameError(c, 503, "game_unavailable", "互动服务暂未就绪")
		return
	}
	view, err := h.engagement.GetGameEngagement(c.Request.Context(), subject.UserID, currentGameSubsiteID(c))
	if err != nil {
		gameError(c, 503, "game_unavailable", "任务与互动数据暂时不可用")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": view})
}

func handleGamePostError(c *gin.Context, err error, fallbackMsg string) {
	status := infraerrors.Code(err)
	if status >= 500 {
		gameError(c, 503, "game_unconfirmed", fallbackMsg)
	} else {
		gameError(c, status, infraerrors.Reason(err), infraerrors.Message(err))
	}
}

func (h *GameHandler) SubmitPracticeScore(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if h.bunker != nil {
		actor, ok := h.bunkerPostGuard(c)
		if !ok {
			return
		}
		var req struct {
			Score int `json:"score"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			gameError(c, 400, "invalid_body", "参数格式无效")
			return
		}
		res, err := h.bunker.BunkerSubmitPractice(c.Request.Context(), actor, req.Score)
		writeBunkerResponse(c, res, err, "演练成绩提交失败")
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.engagement == nil {
		gameError(c, 503, "game_unavailable", "互动服务暂未就绪")
		return
	}
	if !checkGameSameOrigin(c) {
		return
	}
	var req struct {
		Score int `json:"score"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.engagement.SubmitPracticeScore(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.Score)
	if err != nil {
		handleGamePostError(c, err, "演练成绩提交失败")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": res})
}

func (h *GameHandler) ClaimBossEgg(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if h.bunker != nil {
		actor, ok := h.bunkerPostGuard(c)
		if !ok {
			return
		}
		var req struct {
			Hits int `json:"hits"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			gameError(c, 400, "invalid_body", "参数格式无效")
			return
		}
		res, err := h.bunker.BunkerClaimBossEgg(c.Request.Context(), actor, req.Hits)
		writeBunkerResponse(c, res, err, "彩蛋奖励领取失败")
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.engagement == nil {
		gameError(c, 503, "game_unavailable", "互动服务暂未就绪")
		return
	}
	if !checkGameSameOrigin(c) {
		return
	}
	var req struct {
		Hits int `json:"hits"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.engagement.ClaimBossPokeEasterEgg(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.Hits)
	if err != nil {
		handleGamePostError(c, err, "彩蛋奖励领取失败")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": res})
}

func (h *GameHandler) SendKudos(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if h.bunker != nil {
		actor, ok := h.bunkerPostGuard(c)
		if !ok {
			return
		}
		var req struct {
			TargetUserID      flexJSONString `json:"targetUserId"`
			TargetUserIDSnake flexJSONString `json:"target_user_id"`
		}
		if err := c.ShouldBindJSON(&req); err != nil {
			gameError(c, 400, "invalid_body", "参数格式无效")
			return
		}
		target := string(req.TargetUserID)
		if target == "" {
			target = string(req.TargetUserIDSnake)
		}
		res, err := h.bunker.BunkerGiveKudos(c.Request.Context(), actor, target)
		writeBunkerResponse(c, res, err, "请喝咖啡失败，请稍后重试")
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.engagement == nil {
		gameError(c, 503, "game_unavailable", "互动服务暂未就绪")
		return
	}
	if !checkGameSameOrigin(c) {
		return
	}
	var req struct {
		TargetUserID int64 `json:"target_user_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.engagement.SendStationKudos(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.TargetUserID)
	if err != nil {
		handleGamePostError(c, err, "请喝咖啡失败，请稍后重试")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": res})
}

func (h *GameHandler) RedeemPoints(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	subject, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录")
		return
	}
	if h.engagement == nil {
		gameError(c, 503, "game_unavailable", "兑换服务暂未就绪")
		return
	}
	if !checkGameSameOrigin(c) {
		return
	}
	var req struct {
		ItemID string `json:"item_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.engagement.RedeemPointsForBalance(c.Request.Context(), subject.UserID, currentGameSubsiteID(c), req.ItemID)
	if err != nil {
		handleGamePostError(c, err, "积分兑换暂未确认，请刷新积分账本核对")
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": res})
}
