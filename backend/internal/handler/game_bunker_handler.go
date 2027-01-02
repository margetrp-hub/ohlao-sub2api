package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

type gameBunker interface {
	GetBunkerView(context.Context, service.BunkerActor, int64) (*service.BunkerView, error)
	GetNeighborBunker(context.Context, service.BunkerActor, string, string) (*service.NeighborBunkerView, error)
	BunkerCheckin(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerUnlockFloor(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerUpgradeFloor(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerUpgradeTech(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerCollectIdleYield(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerClaimTokenAirdrop(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerUpgradeCoreOverdrive(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerHandleEvent(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerStartExpedition(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	BunkerClaimExpedition(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerClaimSeasonReward(context.Context, service.BunkerActor, int) (map[string]any, error)
	BunkerClaimAchievement(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerAscend(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerUpgradeRelic(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerRecruitCrew(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerAssignCrew(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	BunkerAutoAssignCrew(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerStarUpCrew(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerTrainCrew(context.Context, service.BunkerActor, string, int) (map[string]any, error)
	BunkerEmpireCollectAll(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerEquipChip(context.Context, service.BunkerActor, string, int, string) (map[string]any, error)
	BunkerAutoEquipChips(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerUpgradeChip(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerForgeChip(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerForgeChipsBatch(context.Context, service.BunkerActor, string, bool) (map[string]any, error)
	BunkerClaimAllRewards(context.Context, service.BunkerActor, string, int64) (map[string]any, error)
	BunkerRollGacha(context.Context, service.BunkerActor, int) (map[string]any, error)
	BunkerGreetAIVIP(context.Context, service.BunkerActor, string, bool, bool, int) (map[string]any, error)
	BunkerGiftAIVIP(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerSetAdvisorVIP(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerClaimStationMilestone(context.Context, service.BunkerActor, string, int64) (map[string]any, error)
	BunkerStartStressTest(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerBrewAlchemy(context.Context, service.BunkerActor, string, string, string) (map[string]any, error)
	BunkerHelpNeighbor(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	BunkerContributeWonder(context.Context, service.BunkerActor, int64, ...int) (map[string]any, error)
	BunkerClaimWonderTier(context.Context, service.BunkerActor, int, int64) (map[string]any, error)
	BunkerGiveKudos(context.Context, service.BunkerActor, string) (map[string]any, error)
	BunkerClaimBossEgg(context.Context, service.BunkerActor, int) (map[string]any, error)
	BunkerSubmitPractice(context.Context, service.BunkerActor, int) (map[string]any, error)
	BunkerUnlockOrEquipDecor(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	StarshipLaunch(context.Context, service.BunkerActor) (map[string]any, error)
	StarshipUnlockDeck(context.Context, service.BunkerActor, string) (map[string]any, error)
	StarshipUpgradeDeck(context.Context, service.BunkerActor, string) (map[string]any, error)
	StarshipUpgradeSystem(context.Context, service.BunkerActor, string) (map[string]any, error)
	StarshipAssignSeat(context.Context, service.BunkerActor, int, string) (map[string]any, error)
	StarshipCollectYield(context.Context, service.BunkerActor) (map[string]any, error)
	StarshipStartVoyage(context.Context, service.BunkerActor, string) (map[string]any, error)
	StarshipClaimVoyage(context.Context, service.BunkerActor) (map[string]any, error)
	StationLaunch(context.Context, service.BunkerActor) (map[string]any, error)
	StationUnlockModule(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationUpgradeModule(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationCollectYield(context.Context, service.BunkerActor) (map[string]any, error)
	StationRunOrder(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationUpgradeResearch(context.Context, service.BunkerActor, string) (map[string]any, error)
	ColonyLaunch(context.Context, service.BunkerActor) (map[string]any, error)
	ColonyUnlockOutpost(context.Context, service.BunkerActor, string) (map[string]any, error)
	ColonyUpgradeOutpost(context.Context, service.BunkerActor, string) (map[string]any, error)
	ColonyCollectYield(context.Context, service.BunkerActor) (map[string]any, error)
	ColonyRunShipment(context.Context, service.BunkerActor, string) (map[string]any, error)
	ColonyUpgradeDirective(context.Context, service.BunkerActor, string) (map[string]any, error)
	// Haolema 2.0 Stage 1 endpoints
	BunkerSpeedupJob(context.Context, service.BunkerActor, string, string, int) (map[string]any, error)
	BunkerSyncQueues(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerExchangeGachaTicket(context.Context, service.BunkerActor) (map[string]any, error)
	BunkerDismantleChip(context.Context, service.BunkerActor, string, bool) (map[string]any, error)
	BunkerBreakthroughVIP(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationStartFoundry(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationClaimFoundry(context.Context, service.BunkerActor, string) (map[string]any, error)
	StationAssignCrew(context.Context, service.BunkerActor, string) (map[string]any, error)
	// Haolema 2.0 Stage 2 endpoints (Starship Hull Ascension + Galaxy Conquest + Planetary City-Builder)
	StarshipAscendHull(context.Context, service.BunkerActor) (map[string]any, error)
	GalaxySurveyPlanet(context.Context, service.BunkerActor, string) (map[string]any, error)
	GalaxyStartConquest(context.Context, service.BunkerActor, string, string, []string) (map[string]any, error)
	GalaxyClaimConquest(context.Context, service.BunkerActor) (map[string]any, error)
	GalaxyClearObstacle(context.Context, service.BunkerActor, string, int, int) (map[string]any, error)
	GalaxyPlaceBuilding(context.Context, service.BunkerActor, string, string, int, int, bool) (map[string]any, error)
	GalaxyUpgradeBuilding(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	GalaxyMoveBuilding(context.Context, service.BunkerActor, string, string, int, int, bool) (map[string]any, error)
	GalaxyDemolishBuilding(context.Context, service.BunkerActor, string, string) (map[string]any, error)
	GalaxyAssignGovernor(context.Context, service.BunkerActor, string, string, string) (map[string]any, error)
	GalaxyCollectPlanet(context.Context, service.BunkerActor, string) (map[string]any, error)
}

type gameWeeklyTokenProvider interface {
	WeeklyTotalTokens(context.Context, *int64) int64
}

type gamePersonalTokenProvider interface {
	PersonalTokenUsage(context.Context, int64) (weekly int64, lifetime int64)
}

type gameActiveModelsProvider interface {
	PersonalActiveModels(context.Context, int64, int) []service.BunkerActiveModel
}

var (
	reGameGuestID   = regexp.MustCompile(`^[a-zA-Z0-9_-]{6,36}$`)
	reNonGuestChars = regexp.MustCompile(`[^a-zA-Z0-9_-]`)
)

type flexJSONString string

func (s *flexJSONString) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*s = ""
		return nil
	}
	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*s = flexJSONString(strings.TrimSpace(str))
		return nil
	}
	var num json.Number
	if err := json.Unmarshal(data, &num); err == nil {
		*s = flexJSONString(num.String())
		return nil
	}
	return fmt.Errorf("expected string or number")
}

func extractValidGameGuest(c *gin.Context) string {
	raw := strings.TrimSpace(c.GetHeader("X-Game-Guest"))
	if raw == "" {
		return ""
	}
	cleaned := reNonGuestChars.ReplaceAllString(raw, "")
	if len(cleaned) > 36 {
		cleaned = cleaned[:36]
	}
	if !reGameGuestID.MatchString(cleaned) {
		return ""
	}
	return cleaned
}

func resolveBunkerActor(c *gin.Context) (service.BunkerActor, bool) {
	subsiteID := currentGameSubsiteID(c)
	if subject, ok := middleware.GetAuthSubjectFromContext(c); ok && subject.UserID > 0 {
		return service.BunkerActor{
			Key:       fmt.Sprintf("u:%d", subject.UserID),
			UserID:    subject.UserID,
			SubsiteID: subsiteID,
		}, true
	}
	if guest := extractValidGameGuest(c); guest != "" {
		prefix := guest
		if len(prefix) > 6 {
			prefix = prefix[:6]
		}
		return service.BunkerActor{
			Key:         "g:" + guest,
			DisplayName: "堡主 " + prefix,
			SubsiteID:   subsiteID,
		}, true
	}
	return service.BunkerActor{}, false
}

func (h *GameHandler) resolveAuthoritativeStationTokens(c *gin.Context, fallback int64) int64 {
	if provider, ok := h.ranking.(gameWeeklyTokenProvider); ok && provider != nil {
		if live := provider.WeeklyTotalTokens(c.Request.Context(), currentGameSubsiteID(c)); live > 0 {
			return live
		}
	}
	if fallback < 0 {
		return 0
	}
	return fallback
}

func (h *GameHandler) enrichBunkerActorTokens(c *gin.Context, actor service.BunkerActor) service.BunkerActor {
	actor.StationWeeklyTokens = h.resolveAuthoritativeStationTokens(c, 0)
	if actor.UserID > 0 {
		if provider, ok := h.ranking.(gamePersonalTokenProvider); ok && provider != nil {
			actor.PersonalWeeklyTokens, actor.PersonalLifetimeTokens = provider.PersonalTokenUsage(c.Request.Context(), actor.UserID)
		}
		if mProvider, ok := h.ranking.(gameActiveModelsProvider); ok && mProvider != nil {
			actor.ActiveModels = mProvider.PersonalActiveModels(c.Request.Context(), actor.UserID, 5)
		}
	}
	return actor
}

func (h *GameHandler) bunkerPostGuard(c *gin.Context) (service.BunkerActor, bool) {
	if !h.checkGameFeatureEnabled(c) {
		return service.BunkerActor{}, false
	}
	if h.bunker == nil {
		gameError(c, 503, "bunker_unavailable", "地堡服务暂未就绪")
		return service.BunkerActor{}, false
	}
	if !checkGameSameOrigin(c) {
		return service.BunkerActor{}, false
	}
	actor, ok := resolveBunkerActor(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录或启用试玩档案")
		return service.BunkerActor{}, false
	}
	return h.enrichBunkerActorTokens(c, actor), true
}

func writeBunkerResponse(c *gin.Context, data any, err error, fallbackMsg string) {
	if err != nil {
		handleGamePostError(c, err, fallbackMsg)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"success": true, "data": data})
}

func (h *GameHandler) resolveSiteDisplayName(c *gin.Context) string {
	if tenant, ok := middleware.GetSubsiteTenantFromContext(c); ok && tenant != nil && tenant.IsActive() {
		if v := strings.TrimSpace(tenant.SiteName); v != "" {
			return v
		}
	}
	if h.settingService != nil {
		if v := strings.TrimSpace(h.settingService.GetSiteName(c.Request.Context())); v != "" {
			return v
		}
	}
	return ""
}

func (h *GameHandler) Capabilities(c *gin.Context) {
	enabled := service.EffectiveGameEnabled(c.Request.Context(), h.settingService)
	mode := "demo"
	if enabled {
		mode = "live"
	}
	siteName := h.resolveSiteDisplayName(c)
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{
		"success": true,
		"data": gin.H{
			"contractVersion": "v1",
			"provider":        "native",
			"source":          "sub2api",
			"configured":      enabled,
			"mode":            mode,
			"siteName":        siteName,
			"isSubsite":       currentGameSubsiteID(c) != nil,
			"features": gin.H{
				"ranking":     enabled,
				"currentUser": enabled,
				"points":      enabled && h.points != nil,
				"engagement":  enabled,
				"decor":       enabled && h.bunker != nil,
				"bunker":      enabled && h.bunker != nil,
				"lottery":     enabled && h.lottery != nil,
			},
		},
	})
}

func (h *GameHandler) BunkerGet(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if h.bunker == nil {
		gameError(c, 503, "bunker_unavailable", "地堡服务暂未就绪")
		return
	}
	actor, ok := resolveBunkerActor(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录或启用试玩档案")
		return
	}
	qTokens, _ := strconv.ParseInt(strings.TrimSpace(c.Query("stationTokens")), 10, 64)
	stationTokens := h.resolveAuthoritativeStationTokens(c, qTokens)
	actor = h.enrichBunkerActorTokens(c, actor)
	view, err := h.bunker.GetBunkerView(c.Request.Context(), actor, stationTokens)
	writeBunkerResponse(c, view, err, "地堡数据暂时不可用")
}

func (h *GameHandler) BunkerVisit(c *gin.Context) {
	if !h.checkGameFeatureEnabled(c) {
		return
	}
	if h.bunker == nil {
		gameError(c, 503, "bunker_unavailable", "地堡服务暂未就绪")
		return
	}
	actor, ok := resolveBunkerActor(c)
	if !ok {
		gameError(c, 401, "unauthorized", "请先登录或启用试玩档案")
		return
	}
	targetUserID := strings.TrimSpace(c.Query("targetUserId"))
	targetName := strings.TrimSpace(c.Query("targetName"))
	view, err := h.bunker.GetNeighborBunker(c.Request.Context(), actor, targetUserID, targetName)
	writeBunkerResponse(c, view, err, "无法访问该地堡")
}

func (h *GameHandler) BunkerCheckin(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerCheckin(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "开堡签到失败")
}

func (h *GameHandler) BunkerDecor(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ItemID string `json:"itemId"`
		Action string `json:"action"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUnlockOrEquipDecor(c.Request.Context(), actor, req.ItemID, req.Action)
	writeBunkerResponse(c, res, err, "工位装扮操作失败")
}

func (h *GameHandler) BunkerUnlock(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		FloorID string `json:"floorId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUnlockFloor(c.Request.Context(), actor, req.FloorID)
	writeBunkerResponse(c, res, err, "楼层开挖失败")
}

func (h *GameHandler) BunkerUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		FloorID string `json:"floorId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUpgradeFloor(c.Request.Context(), actor, req.FloorID)
	writeBunkerResponse(c, res, err, "楼层升级失败")
}

func (h *GameHandler) BunkerTechUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		TechID string `json:"techId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUpgradeTech(c.Request.Context(), actor, req.TechID)
	writeBunkerResponse(c, res, err, "科技研发失败")
}

func (h *GameHandler) BunkerCollect(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerCollectIdleYield(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "收取离线产出失败")
}

func (h *GameHandler) BunkerAirdropClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerClaimTokenAirdrop(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "领取算力补给箱失败")
}

func (h *GameHandler) BunkerOverdriveUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerUpgradeCoreOverdrive(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "奇点炉心调谐失败")
}

func (h *GameHandler) BunkerEvent(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Kind string `json:"kind"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerHandleEvent(c.Request.Context(), actor, req.Kind)
	writeBunkerResponse(c, res, err, "事件处理失败")
}

func (h *GameHandler) BunkerCrewRecruit(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		CrewID string `json:"crewId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerRecruitCrew(c.Request.Context(), actor, req.CrewID)
	writeBunkerResponse(c, res, err, "招募小马失败")
}

func (h *GameHandler) BunkerCrewAssign(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		CrewID  string `json:"crewId"`
		FloorID string `json:"floorId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerAssignCrew(c.Request.Context(), actor, req.CrewID, req.FloorID)
	writeBunkerResponse(c, res, err, "派驻小马失败")
}

func (h *GameHandler) BunkerCrewStar(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		CrewID string `json:"crewId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerStarUpCrew(c.Request.Context(), actor, req.CrewID)
	writeBunkerResponse(c, res, err, "小马升星失败")
}

func (h *GameHandler) BunkerCrewTrain(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		CrewID string `json:"crewId"`
		Steps  int    `json:"steps"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerTrainCrew(c.Request.Context(), actor, req.CrewID, req.Steps)
	writeBunkerResponse(c, res, err, "小马特训升级失败")
}

func (h *GameHandler) BunkerEmpireCollectAll(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerEmpireCollectAll(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "四基地一键巡收失败")
}

func (h *GameHandler) BunkerChipEquip(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		FloorID   string `json:"floorId"`
		SlotIndex int    `json:"slotIndex"`
		ChipID    string `json:"chipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerEquipChip(c.Request.Context(), actor, req.FloorID, req.SlotIndex, req.ChipID)
	writeBunkerResponse(c, res, err, "芯片装卸失败")
}

func (h *GameHandler) BunkerChipUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ChipID string `json:"chipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUpgradeChip(c.Request.Context(), actor, req.ChipID)
	writeBunkerResponse(c, res, err, "芯片强化失败")
}

func (h *GameHandler) BunkerChipForge(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ChipID     string `json:"chipId"`
		Mode       string `json:"mode"`
		SetID      string `json:"setId"`
		IncludeSSR *bool  `json:"includeSsr"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	if req.Mode == "all" || req.Mode == "set" || (req.ChipID == "" && req.SetID != "") {
		incSSR := false
		if req.IncludeSSR != nil {
			incSSR = *req.IncludeSSR
		}
		res, err := h.bunker.BunkerForgeChipsBatch(c.Request.Context(), actor, req.SetID, incSSR)
		writeBunkerResponse(c, res, err, "一键芯片重铸失败")
		return
	}
	res, err := h.bunker.BunkerForgeChip(c.Request.Context(), actor, req.ChipID)
	writeBunkerResponse(c, res, err, "芯片重铸失败")
}

func (h *GameHandler) BunkerChipForgeBatch(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		SetID      string `json:"setId"`
		IncludeSSR bool   `json:"includeSsr"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerForgeChipsBatch(c.Request.Context(), actor, req.SetID, req.IncludeSSR)
	writeBunkerResponse(c, res, err, "一键芯片重铸失败")
}

func (h *GameHandler) BunkerGachaRoll(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Count int `json:"count"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerRollGacha(c.Request.Context(), actor, req.Count)
	writeBunkerResponse(c, res, err, "扭蛋抽卡失败")
}

func (h *GameHandler) BunkerVIPGreet(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		VIPID           string `json:"vipId"`
		UseInvite       bool   `json:"useInvite"`
		IsFavoriteModel bool   `json:"isFavoriteModel"`
		Count           int    `json:"count"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerGreetAIVIP(c.Request.Context(), actor, req.VIPID, req.UseInvite, req.IsFavoriteModel, req.Count)
	writeBunkerResponse(c, res, err, "接待 AI 天团失败")
}

func (h *GameHandler) BunkerVIPGift(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		VIPID string `json:"vipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerGiftAIVIP(c.Request.Context(), actor, req.VIPID)
	writeBunkerResponse(c, res, err, "特调饮品投喂失败")
}

func (h *GameHandler) BunkerVIPAdvisor(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		VIPID string `json:"vipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerSetAdvisorVIP(c.Request.Context(), actor, req.VIPID)
	writeBunkerResponse(c, res, err, "顾问签约操作失败")
}

func (h *GameHandler) BunkerMilestoneClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		TierID        string `json:"tierId"`
		StationTokens int64  `json:"stationTokens"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	stationTokens := h.resolveAuthoritativeStationTokens(c, req.StationTokens)
	res, err := h.bunker.BunkerClaimStationMilestone(c.Request.Context(), actor, req.TierID, stationTokens)
	writeBunkerResponse(c, res, err, "领取里程碑空投失败")
}

func (h *GameHandler) BunkerExpeditionStart(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		MissionID string `json:"missionId"`
		CrewID    string `json:"crewId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerStartExpedition(c.Request.Context(), actor, req.MissionID, req.CrewID)
	writeBunkerResponse(c, res, err, "远征派遣失败")
}

func (h *GameHandler) BunkerExpeditionClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ExpeditionID string `json:"expeditionId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerClaimExpedition(c.Request.Context(), actor, req.ExpeditionID)
	writeBunkerResponse(c, res, err, "领取远征战利品失败")
}

func (h *GameHandler) BunkerSeasonClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Level int `json:"level"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerClaimSeasonReward(c.Request.Context(), actor, req.Level)
	writeBunkerResponse(c, res, err, "领取赛季通行证失败")
}

func (h *GameHandler) BunkerAchievementClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		AchievementID string `json:"achievementId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerClaimAchievement(c.Request.Context(), actor, req.AchievementID)
	writeBunkerResponse(c, res, err, "领取成就奖励失败")
}

func (h *GameHandler) BunkerAscend(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerAscend(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "地堡飞升失败")
}

func (h *GameHandler) BunkerRelicUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		RelicID string `json:"relicId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerUpgradeRelic(c.Request.Context(), actor, req.RelicID)
	writeBunkerResponse(c, res, err, "星核圣物强化失败")
}

func (h *GameHandler) BunkerStressTest(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerStartStressTest(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "压力测试启动失败")
}

func (h *GameHandler) BunkerAlchemyBrew(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Temp    string `json:"temp"`
		Context string `json:"context"`
		Batch   string `json:"batch"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerBrewAlchemy(c.Request.Context(), actor, req.Temp, req.Context, req.Batch)
	writeBunkerResponse(c, res, err, "开炉炼丹失败")
}

func (h *GameHandler) BunkerVisitHelp(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		TargetUserID flexJSONString `json:"targetUserId"`
		TargetName   string         `json:"targetName"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerHelpNeighbor(c.Request.Context(), actor, string(req.TargetUserID), req.TargetName)
	writeBunkerResponse(c, res, err, "邻里互助失败")
}

func (h *GameHandler) BunkerCrewAutoAssign(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerAutoAssignCrew(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "小马一键最优派驻失败")
}

func (h *GameHandler) BunkerChipAutoEquip(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		FloorID string `json:"floorId"`
	}
	_ = c.ShouldBindJSON(&req)
	res, err := h.bunker.BunkerAutoEquipChips(c.Request.Context(), actor, req.FloorID)
	writeBunkerResponse(c, res, err, "芯片一键最优配装失败")
}

func (h *GameHandler) BunkerRewardsClaimAll(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Scope         string `json:"scope"`
		StationTokens int64  `json:"stationTokens"`
	}
	_ = c.ShouldBindJSON(&req)
	stationTokens := h.resolveAuthoritativeStationTokens(c, req.StationTokens)
	res, err := h.bunker.BunkerClaimAllRewards(c.Request.Context(), actor, req.Scope, stationTokens)
	writeBunkerResponse(c, res, err, "一键领取奖励失败")
}

func (h *GameHandler) BunkerWonderContribute(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		StationTokens int64 `json:"stationTokens"`
		Count         int   `json:"count"`
		All           bool  `json:"all"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	stationTokens := h.resolveAuthoritativeStationTokens(c, req.StationTokens)
	times := req.Count
	if req.All {
		times = service.BunkerMaxDailyWonderContribs
	}
	res, err := h.bunker.BunkerContributeWonder(c.Request.Context(), actor, stationTokens, times)
	writeBunkerResponse(c, res, err, "奇观共建投料失败")
}

func (h *GameHandler) BunkerWonderClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		Tier          int   `json:"tier"`
		StationTokens int64 `json:"stationTokens"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	stationTokens := h.resolveAuthoritativeStationTokens(c, req.StationTokens)
	res, err := h.bunker.BunkerClaimWonderTier(c.Request.Context(), actor, req.Tier, stationTokens)
	writeBunkerResponse(c, res, err, "领取奇观宝箱失败")
}

func (h *GameHandler) StarshipLaunch(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StarshipLaunch(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "星舰启航失败")
}

func (h *GameHandler) StarshipDeckUnlock(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		DeckID string `json:"deckId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StarshipUnlockDeck(c.Request.Context(), actor, req.DeckID)
	writeBunkerResponse(c, res, err, "开启星舰舱室失败")
}

func (h *GameHandler) StarshipDeckUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		DeckID string `json:"deckId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StarshipUpgradeDeck(c.Request.Context(), actor, req.DeckID)
	writeBunkerResponse(c, res, err, "升级星舰舱室失败")
}

func (h *GameHandler) StarshipSeatAssign(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		SeatIndex int    `json:"seatIndex"`
		VipID     string `json:"vipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StarshipAssignSeat(c.Request.Context(), actor, req.SeatIndex, req.VipID)
	writeBunkerResponse(c, res, err, "分配驻舰天团席位失败")
}

func (h *GameHandler) StarshipCollect(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StarshipCollectYield(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "收取星舰收益失败")
}

func (h *GameHandler) StarshipVoyageStart(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		RouteID string `json:"routeId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StarshipStartVoyage(c.Request.Context(), actor, req.RouteID)
	writeBunkerResponse(c, res, err, "派遣星际航线失败")
}

func (h *GameHandler) StarshipVoyageClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StarshipClaimVoyage(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "领取星际航线奖励失败")
}

func (h *GameHandler) StarshipSystemUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		SystemID string `json:"systemId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StarshipUpgradeSystem(c.Request.Context(), actor, req.SystemID)
	writeBunkerResponse(c, res, err, "升级星舰改装失败")
}

func (h *GameHandler) StationLaunch(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StationLaunch(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "太空站建成失败")
}

func (h *GameHandler) StationModuleUnlock(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ModuleID string `json:"moduleId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationUnlockModule(c.Request.Context(), actor, req.ModuleID)
	writeBunkerResponse(c, res, err, "开启太空站模块失败")
}

func (h *GameHandler) StationModuleUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ModuleID string `json:"moduleId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationUpgradeModule(c.Request.Context(), actor, req.ModuleID)
	writeBunkerResponse(c, res, err, "升级太空站模块失败")
}

func (h *GameHandler) StationCollect(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StationCollectYield(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "收取太空站晶圆失败")
}

func (h *GameHandler) StationOrderRun(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		OrderID string `json:"orderId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationRunOrder(c.Request.Context(), actor, req.OrderID)
	writeBunkerResponse(c, res, err, "执行星港订单失败")
}

func (h *GameHandler) StationResearchUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ResearchID string `json:"researchId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationUpgradeResearch(c.Request.Context(), actor, req.ResearchID)
	writeBunkerResponse(c, res, err, "研发轨道科研失败")
}

func (h *GameHandler) ColonyLaunch(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.ColonyLaunch(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "建立行星殖民地失败")
}

func (h *GameHandler) ColonyOutpostUnlock(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		OutpostID string `json:"outpostId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.ColonyUnlockOutpost(c.Request.Context(), actor, req.OutpostID)
	writeBunkerResponse(c, res, err, "启用殖民地前哨失败")
}

func (h *GameHandler) ColonyOutpostUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		OutpostID string `json:"outpostId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.ColonyUpgradeOutpost(c.Request.Context(), actor, req.OutpostID)
	writeBunkerResponse(c, res, err, "升级殖民地前哨失败")
}

func (h *GameHandler) ColonyCollect(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.ColonyCollectYield(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "收取殖民地氦-3 失败")
}

func (h *GameHandler) ColonyShipmentRun(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ShipmentID string `json:"shipmentId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.ColonyRunShipment(c.Request.Context(), actor, req.ShipmentID)
	writeBunkerResponse(c, res, err, "执行天梯货运失败")
}

func (h *GameHandler) ColonyDirectiveUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		DirectiveID string `json:"directiveId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.ColonyUpgradeDirective(c.Request.Context(), actor, req.DirectiveID)
	writeBunkerResponse(c, res, err, "推进生态改造法令失败")
}

// ==================== Haolema 2.0 Stage 1 Handlers ====================

func (h *GameHandler) BunkerQueueSpeedup(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		JobID   string `json:"jobId"`
		Mode    string `json:"mode"`
		Seconds int    `json:"seconds"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerSpeedupJob(c.Request.Context(), actor, req.JobID, req.Mode, req.Seconds)
	writeBunkerResponse(c, res, err, "工程加速失败")
}

func (h *GameHandler) BunkerQueueSync(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerSyncQueues(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "同步施工队列失败")
}

func (h *GameHandler) BunkerGachaExchange(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.BunkerExchangeGachaTicket(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "兑换扭蛋币失败")
}

func (h *GameHandler) BunkerChipDismantle(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		ChipID   string `json:"chipId"`
		BatchAll bool   `json:"batchAll"`
	}
	_ = c.ShouldBindJSON(&req)
	res, err := h.bunker.BunkerDismantleChip(c.Request.Context(), actor, req.ChipID, req.BatchAll)
	writeBunkerResponse(c, res, err, "分解芯片失败")
}

func (h *GameHandler) BunkerVIPBreakthrough(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		VIPID string `json:"vipId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.BunkerBreakthroughVIP(c.Request.Context(), actor, req.VIPID)
	writeBunkerResponse(c, res, err, "AI 天团位阶突破失败")
}

func (h *GameHandler) StationFoundryStart(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		RecipeID string `json:"recipeId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationStartFoundry(c.Request.Context(), actor, req.RecipeID)
	writeBunkerResponse(c, res, err, "启动轨道工坊制造失败")
}

func (h *GameHandler) StationFoundryClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		JobID string `json:"jobId"`
	}
	_ = c.ShouldBindJSON(&req)
	res, err := h.bunker.StationClaimFoundry(c.Request.Context(), actor, req.JobID)
	writeBunkerResponse(c, res, err, "领取工坊产物失败")
}

func (h *GameHandler) StationCrewAssign(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		CrewID string `json:"crewId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.StationAssignCrew(c.Request.Context(), actor, req.CrewID)
	writeBunkerResponse(c, res, err, "太空站派驻 4★+ 小马失败")
}

// ==================== Haolema 2.0 Stage 2 Handlers ====================

func (h *GameHandler) StarshipHullAscend(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.StarshipAscendHull(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "星舰舰级升阶失败")
}

func (h *GameHandler) GalaxyPlanetSurvey(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID string `json:"planetId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxySurveyPlanet(c.Request.Context(), actor, req.PlanetID)
	writeBunkerResponse(c, res, err, "勘探星球失败")
}

func (h *GameHandler) GalaxyConquestStart(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID        string   `json:"planetId"`
		LeadVipID       string   `json:"leadVipId"`
		VanguardCrewIDs []string `json:"vanguardCrewIds"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyStartConquest(c.Request.Context(), actor, req.PlanetID, req.LeadVipID, req.VanguardCrewIDs)
	writeBunkerResponse(c, res, err, "派遣星域占领远征失败")
}

func (h *GameHandler) GalaxyConquestClaim(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	res, err := h.bunker.GalaxyClaimConquest(c.Request.Context(), actor)
	writeBunkerResponse(c, res, err, "插旗占领星球失败")
}

func (h *GameHandler) GalaxyPlanetObstacleClear(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID string `json:"planetId"`
		X        int    `json:"x"`
		Y        int    `json:"y"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyClearObstacle(c.Request.Context(), actor, req.PlanetID, req.X, req.Y)
	writeBunkerResponse(c, res, err, "清理地表障碍失败")
}

func (h *GameHandler) GalaxyPlanetBuildingPlace(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID   string `json:"planetId"`
		BuildingID string `json:"buildingId"`
		X          int    `json:"x"`
		Y          int    `json:"y"`
		Flipped    bool   `json:"flipped"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyPlaceBuilding(c.Request.Context(), actor, req.PlanetID, req.BuildingID, req.X, req.Y, req.Flipped)
	writeBunkerResponse(c, res, err, "放置星球建筑失败")
}

func (h *GameHandler) GalaxyPlanetBuildingUpgrade(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID   string `json:"planetId"`
		InstanceID string `json:"instanceId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyUpgradeBuilding(c.Request.Context(), actor, req.PlanetID, req.InstanceID)
	writeBunkerResponse(c, res, err, "升级星球建筑失败")
}

func (h *GameHandler) GalaxyPlanetBuildingMove(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID   string `json:"planetId"`
		InstanceID string `json:"instanceId"`
		X          int    `json:"x"`
		Y          int    `json:"y"`
		Flipped    bool   `json:"flipped"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyMoveBuilding(c.Request.Context(), actor, req.PlanetID, req.InstanceID, req.X, req.Y, req.Flipped)
	writeBunkerResponse(c, res, err, "调整星球建筑布局失败")
}

func (h *GameHandler) GalaxyPlanetBuildingDemolish(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID   string `json:"planetId"`
		InstanceID string `json:"instanceId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyDemolishBuilding(c.Request.Context(), actor, req.PlanetID, req.InstanceID)
	writeBunkerResponse(c, res, err, "拆除星球建筑失败")
}

func (h *GameHandler) GalaxyPlanetGovernorAssign(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID  string `json:"planetId"`
		ActorKind string `json:"actorKind"`
		ActorID   string `json:"actorId"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		gameError(c, 400, "invalid_body", "参数格式无效")
		return
	}
	res, err := h.bunker.GalaxyAssignGovernor(c.Request.Context(), actor, req.PlanetID, req.ActorKind, req.ActorID)
	writeBunkerResponse(c, res, err, "指派星球总督失败")
}

func (h *GameHandler) GalaxyPlanetCollect(c *gin.Context) {
	actor, ok := h.bunkerPostGuard(c)
	if !ok {
		return
	}
	var req struct {
		PlanetID string `json:"planetId"`
	}
	_ = c.ShouldBindJSON(&req)
	res, err := h.bunker.GalaxyCollectPlanet(c.Request.Context(), actor, req.PlanetID)
	writeBunkerResponse(c, res, err, "收取星球产出失败")
}
