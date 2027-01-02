package handler

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type gameBunkerStub struct {
	lastActor         service.BunkerActor
	lastAction        string
	lastStationTokens int64
	lastTarget        string
	lastHits          int
	lastScore         int
}

func (s *gameBunkerStub) record(actor service.BunkerActor, action string) map[string]any {
	s.lastActor = actor
	s.lastAction = action
	return map[string]any{"ok": true, "action": action, "actor": actor.Key}
}

func (s *gameBunkerStub) GetBunkerView(_ context.Context, actor service.BunkerActor, stationTokens int64) (*service.BunkerView, error) {
	s.lastActor = actor
	s.lastAction = "get"
	s.lastStationTokens = stationTokens
	return &service.BunkerView{Day: "2026-12-21", WeekKey: "2026-W52", GamePoints: 578}, nil
}
func (s *gameBunkerStub) GetNeighborBunker(_ context.Context, actor service.BunkerActor, targetUserID, _ string) (*service.NeighborBunkerView, error) {
	s.lastActor = actor
	s.lastAction = "visit"
	s.lastTarget = targetUserID
	return &service.NeighborBunkerView{TargetUserID: targetUserID, Name: "邻居", Era: 1}, nil
}
func (s *gameBunkerStub) BunkerCheckin(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "checkin"), nil
}
func (s *gameBunkerStub) BunkerUnlockFloor(_ context.Context, actor service.BunkerActor, floorID string) (map[string]any, error) {
	return s.record(actor, "unlock:"+floorID), nil
}
func (s *gameBunkerStub) BunkerUpgradeFloor(_ context.Context, actor service.BunkerActor, floorID string) (map[string]any, error) {
	return s.record(actor, "upgrade:"+floorID), nil
}
func (s *gameBunkerStub) BunkerUpgradeTech(_ context.Context, actor service.BunkerActor, techID string) (map[string]any, error) {
	return s.record(actor, "tech:"+techID), nil
}
func (s *gameBunkerStub) BunkerCollectIdleYield(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "collect"), nil
}
func (s *gameBunkerStub) BunkerClaimTokenAirdrop(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "airdrop_claim"), nil
}
func (s *gameBunkerStub) BunkerUpgradeCoreOverdrive(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "overdrive_upgrade"), nil
}
func (s *gameBunkerStub) BunkerHandleEvent(_ context.Context, actor service.BunkerActor, kind string) (map[string]any, error) {
	return s.record(actor, "event:"+kind), nil
}
func (s *gameBunkerStub) BunkerStartExpedition(_ context.Context, actor service.BunkerActor, missionID, crewID string) (map[string]any, error) {
	return s.record(actor, "exp_start:"+missionID+":"+crewID), nil
}
func (s *gameBunkerStub) BunkerClaimExpedition(_ context.Context, actor service.BunkerActor, expID string) (map[string]any, error) {
	return s.record(actor, "exp_claim:"+expID), nil
}
func (s *gameBunkerStub) BunkerClaimSeasonReward(_ context.Context, actor service.BunkerActor, _ int) (map[string]any, error) {
	return s.record(actor, "season_claim"), nil
}
func (s *gameBunkerStub) BunkerClaimAchievement(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "ach_claim:"+id), nil
}
func (s *gameBunkerStub) BunkerAscend(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "ascend"), nil
}
func (s *gameBunkerStub) BunkerUpgradeRelic(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "relic:"+id), nil
}
func (s *gameBunkerStub) BunkerRecruitCrew(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "crew_recruit:"+id), nil
}
func (s *gameBunkerStub) BunkerAssignCrew(_ context.Context, actor service.BunkerActor, id, fl string) (map[string]any, error) {
	return s.record(actor, "crew_assign:"+id+":"+fl), nil
}
func (s *gameBunkerStub) BunkerAutoAssignCrew(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "crew_auto_assign"), nil
}
func (s *gameBunkerStub) BunkerStarUpCrew(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "crew_star:"+id), nil
}
func (s *gameBunkerStub) BunkerTrainCrew(_ context.Context, actor service.BunkerActor, id string, steps int) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("crew_train:%s:%d", id, steps)), nil
}
func (s *gameBunkerStub) BunkerEmpireCollectAll(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "empire_collect_all"), nil
}
func (s *gameBunkerStub) BunkerEquipChip(_ context.Context, actor service.BunkerActor, fl string, _ int, cid string) (map[string]any, error) {
	return s.record(actor, "chip_equip:"+fl+":"+cid), nil
}
func (s *gameBunkerStub) BunkerAutoEquipChips(_ context.Context, actor service.BunkerActor, fl string) (map[string]any, error) {
	return s.record(actor, "chip_auto_equip:"+fl), nil
}
func (s *gameBunkerStub) BunkerClaimAllRewards(_ context.Context, actor service.BunkerActor, scope string, _ int64) (map[string]any, error) {
	return s.record(actor, "rewards_claim_all:"+scope), nil
}
func (s *gameBunkerStub) BunkerUpgradeChip(_ context.Context, actor service.BunkerActor, cid string) (map[string]any, error) {
	return s.record(actor, "chip_upgrade:"+cid), nil
}
func (s *gameBunkerStub) BunkerForgeChip(_ context.Context, actor service.BunkerActor, cid string) (map[string]any, error) {
	return s.record(actor, "chip_forge:"+cid), nil
}
func (s *gameBunkerStub) BunkerForgeChipsBatch(_ context.Context, actor service.BunkerActor, setID string, includeSSR bool) (map[string]any, error) {
	return s.record(actor, "chip_forge_batch:"+setID+":"+strings.TrimSpace(map[bool]string{true: "ssr", false: "nossr"}[includeSSR])), nil
}
func (s *gameBunkerStub) BunkerRollGacha(_ context.Context, actor service.BunkerActor, _ int) (map[string]any, error) {
	return s.record(actor, "gacha"), nil
}
func (s *gameBunkerStub) BunkerGreetAIVIP(_ context.Context, actor service.BunkerActor, id string, _, _ bool, _ int) (map[string]any, error) {
	return s.record(actor, "vip_greet:"+id), nil
}
func (s *gameBunkerStub) BunkerGiftAIVIP(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "vip_gift:"+id), nil
}
func (s *gameBunkerStub) BunkerSetAdvisorVIP(_ context.Context, actor service.BunkerActor, id string) (map[string]any, error) {
	return s.record(actor, "vip_advisor:"+id), nil
}
func (s *gameBunkerStub) BunkerClaimStationMilestone(_ context.Context, actor service.BunkerActor, tierID string, tokens int64) (map[string]any, error) {
	s.lastStationTokens = tokens
	return s.record(actor, "milestone:"+tierID), nil
}
func (s *gameBunkerStub) BunkerStartStressTest(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "stress_test"), nil
}
func (s *gameBunkerStub) BunkerBrewAlchemy(_ context.Context, actor service.BunkerActor, temp, _, _ string) (map[string]any, error) {
	return s.record(actor, "alchemy:"+temp), nil
}
func (s *gameBunkerStub) BunkerHelpNeighbor(_ context.Context, actor service.BunkerActor, tid, _ string) (map[string]any, error) {
	s.lastTarget = tid
	return s.record(actor, "visit_help:"+tid), nil
}
func (s *gameBunkerStub) BunkerContributeWonder(_ context.Context, actor service.BunkerActor, tokens int64, _ ...int) (map[string]any, error) {
	s.lastStationTokens = tokens
	return s.record(actor, "wonder_contribute"), nil
}
func (s *gameBunkerStub) BunkerClaimWonderTier(_ context.Context, actor service.BunkerActor, _ int, tokens int64) (map[string]any, error) {
	s.lastStationTokens = tokens
	return s.record(actor, "wonder_claim"), nil
}
func (s *gameBunkerStub) BunkerGiveKudos(_ context.Context, actor service.BunkerActor, tid string) (map[string]any, error) {
	s.lastTarget = tid
	return s.record(actor, "kudos:"+tid), nil
}
func (s *gameBunkerStub) BunkerClaimBossEgg(_ context.Context, actor service.BunkerActor, hits int) (map[string]any, error) {
	s.lastHits = hits
	return s.record(actor, "boss_egg"), nil
}
func (s *gameBunkerStub) BunkerSubmitPractice(_ context.Context, actor service.BunkerActor, score int) (map[string]any, error) {
	s.lastScore = score
	return s.record(actor, "practice"), nil
}
func (s *gameBunkerStub) BunkerUnlockOrEquipDecor(_ context.Context, actor service.BunkerActor, itemID, action string) (map[string]any, error) {
	return s.record(actor, "decor:"+action+":"+itemID), nil
}
func (s *gameBunkerStub) StarshipLaunch(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "starship_launch"), nil
}
func (s *gameBunkerStub) StarshipUnlockDeck(_ context.Context, actor service.BunkerActor, deckID string) (map[string]any, error) {
	return s.record(actor, "starship_deck_unlock:"+deckID), nil
}
func (s *gameBunkerStub) StarshipUpgradeDeck(_ context.Context, actor service.BunkerActor, deckID string) (map[string]any, error) {
	return s.record(actor, "starship_deck_upgrade:"+deckID), nil
}
func (s *gameBunkerStub) StarshipAssignSeat(_ context.Context, actor service.BunkerActor, seatIndex int, vipID string) (map[string]any, error) {
	return s.record(actor, "starship_seat_assign:"+vipID), nil
}
func (s *gameBunkerStub) StarshipCollectYield(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "starship_collect"), nil
}
func (s *gameBunkerStub) StarshipStartVoyage(_ context.Context, actor service.BunkerActor, routeID string) (map[string]any, error) {
	return s.record(actor, "starship_voyage_start:"+routeID), nil
}
func (s *gameBunkerStub) StarshipClaimVoyage(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "starship_voyage_claim"), nil
}
func (s *gameBunkerStub) StarshipUpgradeSystem(_ context.Context, actor service.BunkerActor, systemID string) (map[string]any, error) {
	return s.record(actor, "starship_system_upgrade:"+systemID), nil
}
func (s *gameBunkerStub) StationLaunch(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "station_launch"), nil
}
func (s *gameBunkerStub) StationUnlockModule(_ context.Context, actor service.BunkerActor, moduleID string) (map[string]any, error) {
	return s.record(actor, "station_module_unlock:"+moduleID), nil
}
func (s *gameBunkerStub) StationUpgradeModule(_ context.Context, actor service.BunkerActor, moduleID string) (map[string]any, error) {
	return s.record(actor, "station_module_upgrade:"+moduleID), nil
}
func (s *gameBunkerStub) StationCollectYield(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "station_collect"), nil
}
func (s *gameBunkerStub) StationRunOrder(_ context.Context, actor service.BunkerActor, orderID string) (map[string]any, error) {
	return s.record(actor, "station_order_run:"+orderID), nil
}
func (s *gameBunkerStub) StationUpgradeResearch(_ context.Context, actor service.BunkerActor, researchID string) (map[string]any, error) {
	return s.record(actor, "station_research_upgrade:"+researchID), nil
}
func (s *gameBunkerStub) ColonyLaunch(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "colony_launch"), nil
}
func (s *gameBunkerStub) ColonyUnlockOutpost(_ context.Context, actor service.BunkerActor, outpostID string) (map[string]any, error) {
	return s.record(actor, "colony_outpost_unlock:"+outpostID), nil
}
func (s *gameBunkerStub) ColonyUpgradeOutpost(_ context.Context, actor service.BunkerActor, outpostID string) (map[string]any, error) {
	return s.record(actor, "colony_outpost_upgrade:"+outpostID), nil
}
func (s *gameBunkerStub) ColonyCollectYield(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "colony_collect"), nil
}
func (s *gameBunkerStub) ColonyRunShipment(_ context.Context, actor service.BunkerActor, shipmentID string) (map[string]any, error) {
	return s.record(actor, "colony_shipment_run:"+shipmentID), nil
}
func (s *gameBunkerStub) ColonyUpgradeDirective(_ context.Context, actor service.BunkerActor, directiveID string) (map[string]any, error) {
	return s.record(actor, "colony_directive_upgrade:"+directiveID), nil
}
func (s *gameBunkerStub) BunkerSpeedupJob(_ context.Context, actor service.BunkerActor, jobID, mode string, seconds int) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("queue_speedup:%s:%s:%d", jobID, mode, seconds)), nil
}
func (s *gameBunkerStub) BunkerSyncQueues(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "queue_sync"), nil
}
func (s *gameBunkerStub) BunkerExchangeGachaTicket(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "gacha_exchange"), nil
}
func (s *gameBunkerStub) BunkerDismantleChip(_ context.Context, actor service.BunkerActor, chipID string, batchAll bool) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("chip_dismantle:%s:%v", chipID, batchAll)), nil
}
func (s *gameBunkerStub) BunkerBreakthroughVIP(_ context.Context, actor service.BunkerActor, vipID string) (map[string]any, error) {
	return s.record(actor, "vip_breakthrough:"+vipID), nil
}
func (s *gameBunkerStub) StationStartFoundry(_ context.Context, actor service.BunkerActor, recipeID string) (map[string]any, error) {
	return s.record(actor, "station_foundry_start:"+recipeID), nil
}
func (s *gameBunkerStub) StationClaimFoundry(_ context.Context, actor service.BunkerActor, jobID string) (map[string]any, error) {
	return s.record(actor, "station_foundry_claim:"+jobID), nil
}
func (s *gameBunkerStub) StationAssignCrew(_ context.Context, actor service.BunkerActor, crewID string) (map[string]any, error) {
	return s.record(actor, "station_crew_assign:"+crewID), nil
}
func (s *gameBunkerStub) StarshipAscendHull(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "starship_hull_ascend"), nil
}
func (s *gameBunkerStub) GalaxySurveyPlanet(_ context.Context, actor service.BunkerActor, planetID string) (map[string]any, error) {
	return s.record(actor, "galaxy_survey:"+planetID), nil
}
func (s *gameBunkerStub) GalaxyStartConquest(_ context.Context, actor service.BunkerActor, planetID, leadVipID string, _ []string) (map[string]any, error) {
	return s.record(actor, "galaxy_conquest_start:"+planetID+":"+leadVipID), nil
}
func (s *gameBunkerStub) GalaxyClaimConquest(_ context.Context, actor service.BunkerActor) (map[string]any, error) {
	return s.record(actor, "galaxy_conquest_claim"), nil
}
func (s *gameBunkerStub) GalaxyClearObstacle(_ context.Context, actor service.BunkerActor, planetID string, x, y int) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("galaxy_clear:%s:%d,%d", planetID, x, y)), nil
}
func (s *gameBunkerStub) GalaxyPlaceBuilding(_ context.Context, actor service.BunkerActor, planetID, buildingID string, x, y int, _ bool) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("galaxy_place:%s:%s:%d,%d", planetID, buildingID, x, y)), nil
}
func (s *gameBunkerStub) GalaxyUpgradeBuilding(_ context.Context, actor service.BunkerActor, planetID, instanceID string) (map[string]any, error) {
	return s.record(actor, "galaxy_upgrade:"+planetID+":"+instanceID), nil
}
func (s *gameBunkerStub) GalaxyMoveBuilding(_ context.Context, actor service.BunkerActor, planetID, instanceID string, x, y int, _ bool) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("galaxy_move:%s:%s:%d,%d", planetID, instanceID, x, y)), nil
}
func (s *gameBunkerStub) GalaxyDemolishBuilding(_ context.Context, actor service.BunkerActor, planetID, instanceID string) (map[string]any, error) {
	return s.record(actor, "galaxy_demolish:"+planetID+":"+instanceID), nil
}
func (s *gameBunkerStub) GalaxyAssignGovernor(_ context.Context, actor service.BunkerActor, planetID, actorKind, actorID string) (map[string]any, error) {
	return s.record(actor, fmt.Sprintf("galaxy_governor:%s:%s:%s", planetID, actorKind, actorID)), nil
}
func (s *gameBunkerStub) GalaxyCollectPlanet(_ context.Context, actor service.BunkerActor, planetID string) (map[string]any, error) {
	return s.record(actor, "galaxy_collect:"+planetID), nil
}

type gameWeeklySnapshotStub struct {
	gameSnapshotStub
	weeklyTokens   int64
	personalWeekly int64
	personalLife   int64
	activeModels   []service.BunkerActiveModel
}

func (s *gameWeeklySnapshotStub) WeeklyTotalTokens(_ context.Context, _ *int64) int64 {
	return s.weeklyTokens
}

func (s *gameWeeklySnapshotStub) PersonalTokenUsage(_ context.Context, _ int64) (int64, int64) {
	return s.personalWeekly, s.personalLife
}

func (s *gameWeeklySnapshotStub) PersonalActiveModels(_ context.Context, _ int64, _ int) []service.BunkerActiveModel {
	return s.activeModels
}

func bunkerTestRouter(h *GameHandler, authenticated bool) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		if authenticated {
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 7})
		}
	})
	r.GET("/capabilities", h.Capabilities)
	r.GET("/ranking", h.Ranking)
	r.GET("/bunker", h.BunkerGet)
	r.GET("/bunker/visit", h.BunkerVisit)
	r.POST("/engagement/checkin", h.BunkerCheckin)
	r.POST("/engagement/decor", h.BunkerDecor)
	r.POST("/engagement/kudos", h.SendKudos)
	r.POST("/engagement/boss-egg", h.ClaimBossEgg)
	r.POST("/engagement/practice", h.SubmitPracticeScore)
	r.POST("/bunker/unlock", h.BunkerUnlock)
	r.POST("/bunker/upgrade", h.BunkerUpgrade)
	r.POST("/bunker/tech/upgrade", h.BunkerTechUpgrade)
	r.POST("/bunker/collect", h.BunkerCollect)
	r.POST("/bunker/airdrop/claim", h.BunkerAirdropClaim)
	r.POST("/bunker/overdrive/upgrade", h.BunkerOverdriveUpgrade)
	r.POST("/bunker/event", h.BunkerEvent)
	r.POST("/bunker/crew/recruit", h.BunkerCrewRecruit)
	r.POST("/bunker/crew/assign", h.BunkerCrewAssign)
	r.POST("/bunker/crew/star", h.BunkerCrewStar)
	r.POST("/bunker/crew/train", h.BunkerCrewTrain)
	r.POST("/empire/collect-all", h.BunkerEmpireCollectAll)
	r.POST("/bunker/chip/equip", h.BunkerChipEquip)
	r.POST("/bunker/chip/upgrade", h.BunkerChipUpgrade)
	r.POST("/bunker/chip/forge", h.BunkerChipForge)
	r.POST("/bunker/chip/forge-batch", h.BunkerChipForgeBatch)
	r.POST("/bunker/gacha/roll", h.BunkerGachaRoll)
	r.POST("/bunker/vip/greet", h.BunkerVIPGreet)
	r.POST("/bunker/vip/gift", h.BunkerVIPGift)
	r.POST("/bunker/vip/advisor", h.BunkerVIPAdvisor)
	r.POST("/bunker/milestone/claim", h.BunkerMilestoneClaim)
	r.POST("/bunker/expedition/start", h.BunkerExpeditionStart)
	r.POST("/bunker/expedition/claim", h.BunkerExpeditionClaim)
	r.POST("/bunker/season/claim", h.BunkerSeasonClaim)
	r.POST("/bunker/achievement/claim", h.BunkerAchievementClaim)
	r.POST("/bunker/ascend", h.BunkerAscend)
	r.POST("/bunker/relic/upgrade", h.BunkerRelicUpgrade)
	r.POST("/bunker/stress-test", h.BunkerStressTest)
	r.POST("/bunker/alchemy/brew", h.BunkerAlchemyBrew)
	r.POST("/bunker/visit/help", h.BunkerVisitHelp)
	r.POST("/bunker/wonder/contribute", h.BunkerWonderContribute)
	r.POST("/bunker/wonder/claim", h.BunkerWonderClaim)
	r.POST("/starship/launch", h.StarshipLaunch)
	r.POST("/starship/deck/unlock", h.StarshipDeckUnlock)
	r.POST("/starship/deck/upgrade", h.StarshipDeckUpgrade)
	r.POST("/starship/system/upgrade", h.StarshipSystemUpgrade)
	r.POST("/starship/seat/assign", h.StarshipSeatAssign)
	r.POST("/starship/collect", h.StarshipCollect)
	r.POST("/starship/voyage/start", h.StarshipVoyageStart)
	r.POST("/starship/voyage/claim", h.StarshipVoyageClaim)
	r.POST("/station/launch", h.StationLaunch)
	r.POST("/station/module/unlock", h.StationModuleUnlock)
	r.POST("/station/module/upgrade", h.StationModuleUpgrade)
	r.POST("/station/collect", h.StationCollect)
	r.POST("/station/order/run", h.StationOrderRun)
	r.POST("/station/research/upgrade", h.StationResearchUpgrade)
	r.POST("/colony/launch", h.ColonyLaunch)
	r.POST("/colony/outpost/unlock", h.ColonyOutpostUnlock)
	r.POST("/colony/outpost/upgrade", h.ColonyOutpostUpgrade)
	r.POST("/colony/collect", h.ColonyCollect)
	r.POST("/colony/shipment/run", h.ColonyShipmentRun)
	r.POST("/colony/directive/upgrade", h.ColonyDirectiveUpgrade)
	return r
}

func bunkerCall(r http.Handler, method, path, body, origin, guest string) *httptest.ResponseRecorder {
	q := httptest.NewRequest(method, path, strings.NewReader(body))
	q.Header.Set("Content-Type", "application/json")
	if origin != "" {
		q.Header.Set("Origin", origin)
	}
	if guest != "" {
		q.Header.Set("X-Game-Guest", guest)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, q)
	return w
}

func TestBunkerCapabilitiesAuthAndAuthoritativeTokens(t *testing.T) {
	bk := &gameBunkerStub{}
	rk := &gameWeeklySnapshotStub{
		weeklyTokens:   6_500_000_000,
		personalWeekly: 42_000_000,
		personalLife:   120_000_000,
		activeModels: []service.BunkerActiveModel{
			{Model: "claude-sonnet-4-5", DisplayName: "claude-sonnet-4-5", VIPID: "cmei", VIPName: "C 妹", SpriteIndex: 1, ActiveNow: true},
		},
	}
	h := &GameHandler{ranking: rk, points: &gamePointsStub{}, lottery: &gameLotteryStub{}, bunker: bk}

	// Capabilities public even unauthenticated, includes white-label site metadata.
	rAnon := bunkerTestRouter(h, false)
	w := bunkerCall(rAnon, "GET", "/capabilities", "", "", "")
	require.Equal(t, 200, w.Code)
	require.Contains(t, w.Body.String(), `"provider":"native"`)
	require.Contains(t, w.Body.String(), `"bunker":true`)
	require.Contains(t, w.Body.String(), `"isSubsite":false`)
	require.Contains(t, w.Body.String(), `"siteName":""`)

	// Subsite tenant propagates white-label siteName & isSubsite=true in Capabilities.
	rSub := gin.New()
	rSub.Use(func(c *gin.Context) {
		c.Set(string(middleware.ContextKeySubsiteTenant), &service.SubsiteTenant{
			ID:       99,
			Status:   service.SubsiteStatusActive,
			SiteName: "星尘算力站",
		})
	})
	rSub.GET("/capabilities", h.Capabilities)
	wSub := bunkerCall(rSub, "GET", "/capabilities", "", "", "")
	require.Equal(t, 200, wSub.Code)
	require.Contains(t, wSub.Body.String(), `"siteName":"星尘算力站"`)
	require.Contains(t, wSub.Body.String(), `"isSubsite":true`)

	// Unauthenticated without guest -> 401 on ranking & bunker.
	require.Equal(t, 401, bunkerCall(rAnon, "GET", "/ranking", "", "", "").Code)
	require.Equal(t, 401, bunkerCall(rAnon, "GET", "/bunker", "", "", "").Code)

	// Valid guest header -> allowed on ranking & bunker.
	w = bunkerCall(rAnon, "GET", "/ranking", "", "", "bnk_guest01")
	require.Equal(t, 200, w.Code)
	require.Zero(t, rk.userID)

	w = bunkerCall(rAnon, "GET", "/bunker?stationTokens=999999999999", "", "", "bnk_guest01")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "g:bnk_guest01", bk.lastActor.Key)
	require.Equal(t, int64(6_500_000_000), bk.lastStationTokens)

	// Cross-origin POST rejected with 403.
	rAuth := bunkerTestRouter(h, true)
	require.Equal(t, 403, bunkerCall(rAuth, "POST", "/bunker/collect", "{}", "https://evil.invalid", "").Code)

	// Authoritative stationTokens prevents client spoofing on milestone/wonder claims, and ActiveModels propagates for auth user.
	w = bunkerCall(rAuth, "POST", "/bunker/milestone/claim", `{"tierId":"ms_80b","stationTokens":999999999999}`, "http://example.com", "")
	require.Equal(t, 200, w.Code)
	require.Equal(t, "u:7", bk.lastActor.Key)
	require.Equal(t, int64(6_500_000_000), bk.lastStationTokens)
	require.Len(t, bk.lastActor.ActiveModels, 1)
	require.Equal(t, "cmei", bk.lastActor.ActiveModels[0].VIPID)

	// Kudos accepts both camelCase (numeric or string) and snake_case.
	require.Equal(t, 200, bunkerCall(rAuth, "POST", "/engagement/kudos", `{"targetUserId":232}`, "http://example.com", "").Code)
	require.Equal(t, "232", bk.lastTarget)
	require.Equal(t, 200, bunkerCall(rAuth, "POST", "/engagement/kudos", `{"target_user_id":609}`, "http://example.com", "").Code)
	require.Equal(t, "609", bk.lastTarget)

	// Smoke-test all remaining bunker POST routes.
	routes := []struct {
		path string
		body string
	}{
		{"/engagement/checkin", `{}`},
		{"/engagement/decor", `{"itemId":"iced_tea","action":"unlock"}`},
		{"/engagement/boss-egg", `{"hits":10}`},
		{"/engagement/practice", `{"score":680}`},
		{"/bunker/unlock", `{"floorId":"b3"}`},
		{"/bunker/upgrade", `{"floorId":"b1"}`},
		{"/bunker/tech/upgrade", `{"techId":"drilling"}`},
		{"/bunker/collect", `{}`},
		{"/bunker/airdrop/claim", `{}`},
		{"/bunker/overdrive/upgrade", `{}`},
		{"/bunker/event", `{"kind":"steam_vent"}`},
		{"/bunker/crew/recruit", `{"crewId":"drill_zhuang"}`},
		{"/bunker/crew/assign", `{"crewId":"wrench_qiang","floorId":"b2"}`},
		{"/bunker/crew/star", `{"crewId":"wrench_qiang"}`},
		{"/bunker/chip/equip", `{"floorId":"b2","slotIndex":0,"chipId":"copper_turbo"}`},
		{"/bunker/chip/upgrade", `{"chipId":"copper_turbo"}`},
		{"/bunker/chip/forge", `{"chipId":"copper_turbo"}`},
		{"/bunker/gacha/roll", `{"count":1}`},
		{"/bunker/vip/greet", `{"vipId":"cmei","useInvite":false,"isFavoriteModel":true}`},
		{"/bunker/vip/gift", `{"vipId":"cmei"}`},
		{"/bunker/vip/advisor", `{"vipId":"cmei"}`},
		{"/bunker/expedition/start", `{"missionId":"exp_15m","crewId":"wrench_qiang"}`},
		{"/bunker/expedition/claim", `{"expeditionId":"exp_1"}`},
		{"/bunker/season/claim", `{"level":1}`},
		{"/bunker/achievement/claim", `{"achievementId":"ach_depth_b3"}`},
		{"/bunker/ascend", `{}`},
		{"/bunker/relic/upgrade", `{"relicId":"relic_drill"}`},
		{"/bunker/stress-test", `{}`},
		{"/bunker/alchemy/brew", `{"temp":"strict","context":"2m","batch":"steady"}`},
		{"/bunker/visit/help", `{"targetUserId":101,"targetName":"邻居家"}`},
		{"/bunker/wonder/contribute", `{"stationTokens":1000}`},
		{"/bunker/wonder/claim", `{"tier":1,"stationTokens":1000}`},
		{"/starship/launch", `{}`},
		{"/starship/deck/unlock", `{"deckId":"observatory"}`},
		{"/starship/deck/upgrade", `{"deckId":"bridge"}`},
		{"/starship/system/upgrade", `{"systemId":"thruster_tuning"}`},
		{"/starship/seat/assign", `{"seatIndex":0,"vipId":"hajimi"}`},
		{"/starship/collect", `{}`},
		{"/starship/voyage/start", `{"routeId":"moon_relay"}`},
		{"/starship/voyage/claim", `{}`},
		{"/station/launch", `{}`},
		{"/station/module/unlock", `{"moduleId":"quantum_relay"}`},
		{"/station/module/upgrade", `{"moduleId":"docking_port"}`},
		{"/station/collect", `{}`},
		{"/station/order/run", `{"orderId":"refine_compute"}`},
		{"/station/research/upgrade", `{"researchId":"orbital_battery"}`},
		{"/colony/launch", `{}`},
		{"/colony/outpost/unlock", `{"outpostId":"geo_reactor"}`},
		{"/colony/outpost/upgrade", `{"outpostId":"helium_extractor"}`},
		{"/colony/collect", `{}`},
		{"/colony/shipment/run", `{"shipmentId":"orbital_alloy_drop"}`},
		{"/colony/directive/upgrade", `{"directiveId":"magnetosphere"}`},
	}
	for _, rt := range routes {
		res := bunkerCall(rAuth, "POST", rt.path, rt.body, "http://example.com", "")
		require.Equal(t, 200, res.Code, "path=%s body=%s", rt.path, res.Body.String())
	}
	require.Equal(t, int64(42_000_000), bk.lastActor.PersonalWeeklyTokens)
	require.Equal(t, int64(120_000_000), bk.lastActor.PersonalLifetimeTokens)
}
