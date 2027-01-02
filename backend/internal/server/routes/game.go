package routes

import (
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// RegisterGameRoutes registers native /api/v1/game/* endpoints (capabilities, ranking,
// bunker idle tycoon, engagement quests, points, and lottery).
func RegisterGameRoutes(
	v1 *gin.RouterGroup,
	h *handler.Handlers,
	jwtAuth middleware.JWTAuthMiddleware,
	optionalJWT middleware.OptionalJWTAuthMiddleware,
	auditLog middleware.AuditLogMiddleware,
	settingService *service.SettingService,
	panelRateLimiter *middleware.PanelRateLimiter,
) {
	if h == nil || h.Game == nil {
		return
	}

	// Capabilities discovery is public without JWT parsing so stale browser tokens never block discovery.
	pub := v1.Group("/game")
	pub.Use(panelRateLimiter.PublicIP())
	pub.Use(middleware.BackendModeUserGuard(settingService))
	{
		pub.GET("/capabilities", h.Game.Capabilities)
	}

	// Optional-JWT routes: authenticated Sub2API users (u:<id>) or guest profiles (X-Game-Guest -> g:<id>).
	opt := v1.Group("/game")
	opt.Use(panelRateLimiter.PublicIP())
	opt.Use(gin.HandlerFunc(optionalJWT))
	opt.Use(middleware.BackendModeUserGuard(settingService))
	opt.Use(gin.HandlerFunc(auditLog))
	{
		opt.GET("/ranking", h.Game.Ranking)
		opt.GET("/bunker", h.Game.BunkerGet)
		opt.GET("/bunker/visit", h.Game.BunkerVisit)

		opt.POST("/engagement/checkin", h.Game.BunkerCheckin)
		opt.POST("/engagement/decor", h.Game.BunkerDecor)
		opt.POST("/engagement/practice", h.Game.SubmitPracticeScore)
		opt.POST("/engagement/boss-egg", h.Game.ClaimBossEgg)
		opt.POST("/engagement/kudos", h.Game.SendKudos)

		opt.POST("/bunker/unlock", h.Game.BunkerUnlock)
		opt.POST("/bunker/upgrade", h.Game.BunkerUpgrade)
		opt.POST("/bunker/tech/upgrade", h.Game.BunkerTechUpgrade)
		opt.POST("/bunker/collect", h.Game.BunkerCollect)
		opt.POST("/bunker/airdrop/claim", h.Game.BunkerAirdropClaim)
		opt.POST("/bunker/overdrive/upgrade", h.Game.BunkerOverdriveUpgrade)
		opt.POST("/bunker/event", h.Game.BunkerEvent)
		opt.POST("/bunker/crew/recruit", h.Game.BunkerCrewRecruit)
		opt.POST("/bunker/crew/assign", h.Game.BunkerCrewAssign)
		opt.POST("/bunker/crew/auto-assign", h.Game.BunkerCrewAutoAssign)
		opt.POST("/bunker/crew/star", h.Game.BunkerCrewStar)
		opt.POST("/bunker/crew/train", h.Game.BunkerCrewTrain)
		opt.POST("/empire/collect-all", h.Game.BunkerEmpireCollectAll)
		opt.POST("/bunker/chip/equip", h.Game.BunkerChipEquip)
		opt.POST("/bunker/chip/auto-equip", h.Game.BunkerChipAutoEquip)
		opt.POST("/bunker/chip/upgrade", h.Game.BunkerChipUpgrade)
		opt.POST("/bunker/chip/forge", h.Game.BunkerChipForge)
		opt.POST("/bunker/chip/forge-batch", h.Game.BunkerChipForgeBatch)
		opt.POST("/bunker/chip/dismantle", h.Game.BunkerChipDismantle)
		opt.POST("/bunker/rewards/claim-all", h.Game.BunkerRewardsClaimAll)
		opt.POST("/bunker/gacha/roll", h.Game.BunkerGachaRoll)
		opt.POST("/bunker/gacha/exchange", h.Game.BunkerGachaExchange)
		opt.POST("/bunker/vip/greet", h.Game.BunkerVIPGreet)
		opt.POST("/bunker/vip/gift", h.Game.BunkerVIPGift)
		opt.POST("/bunker/vip/advisor", h.Game.BunkerVIPAdvisor)
		opt.POST("/bunker/vip/breakthrough", h.Game.BunkerVIPBreakthrough)
		opt.POST("/bunker/queue/speedup", h.Game.BunkerQueueSpeedup)
		opt.POST("/bunker/queue/sync", h.Game.BunkerQueueSync)
		opt.POST("/bunker/milestone/claim", h.Game.BunkerMilestoneClaim)
		opt.POST("/bunker/expedition/start", h.Game.BunkerExpeditionStart)
		opt.POST("/bunker/expedition/claim", h.Game.BunkerExpeditionClaim)
		opt.POST("/bunker/season/claim", h.Game.BunkerSeasonClaim)
		opt.POST("/bunker/achievement/claim", h.Game.BunkerAchievementClaim)
		opt.POST("/bunker/ascend", h.Game.BunkerAscend)
		opt.POST("/bunker/relic/upgrade", h.Game.BunkerRelicUpgrade)
		opt.POST("/bunker/stress-test", h.Game.BunkerStressTest)
		opt.POST("/bunker/alchemy/brew", h.Game.BunkerAlchemyBrew)
		opt.POST("/bunker/visit/help", h.Game.BunkerVisitHelp)
		opt.POST("/bunker/wonder/contribute", h.Game.BunkerWonderContribute)
		opt.POST("/bunker/wonder/claim", h.Game.BunkerWonderClaim)

		// Independent Starship Realm (parallel multi-base endpoints)
		opt.POST("/starship/launch", h.Game.StarshipLaunch)
		opt.POST("/starship/deck/unlock", h.Game.StarshipDeckUnlock)
		opt.POST("/starship/deck/upgrade", h.Game.StarshipDeckUpgrade)
		opt.POST("/starship/system/upgrade", h.Game.StarshipSystemUpgrade)
		opt.POST("/starship/seat/assign", h.Game.StarshipSeatAssign)
		opt.POST("/starship/seat", h.Game.StarshipSeatAssign)
		opt.POST("/starship/collect", h.Game.StarshipCollect)
		opt.POST("/starship/voyage/start", h.Game.StarshipVoyageStart)
		opt.POST("/starship/voyage/claim", h.Game.StarshipVoyageClaim)
		opt.POST("/starship/hull/ascend", h.Game.StarshipHullAscend)

		// Independent Orbital Space Station Realm (parallel multi-base endpoints)
		opt.POST("/station/launch", h.Game.StationLaunch)
		opt.POST("/station/module/unlock", h.Game.StationModuleUnlock)
		opt.POST("/station/module/upgrade", h.Game.StationModuleUpgrade)
		opt.POST("/station/collect", h.Game.StationCollect)
		opt.POST("/station/order/run", h.Game.StationOrderRun)
		opt.POST("/station/research/upgrade", h.Game.StationResearchUpgrade)
		opt.POST("/station/foundry/start", h.Game.StationFoundryStart)
		opt.POST("/station/foundry/claim", h.Game.StationFoundryClaim)
		opt.POST("/station/crew/assign", h.Game.StationCrewAssign)

		// Independent Planetary Colony Realm (Helium-3 + Terraforming Evolution endpoints)
		opt.POST("/colony/launch", h.Game.ColonyLaunch)
		opt.POST("/colony/outpost/unlock", h.Game.ColonyOutpostUnlock)
		opt.POST("/colony/outpost/upgrade", h.Game.ColonyOutpostUpgrade)
		opt.POST("/colony/collect", h.Game.ColonyCollect)
		opt.POST("/colony/shipment/run", h.Game.ColonyShipmentRun)
		opt.POST("/colony/directive/upgrade", h.Game.ColonyDirectiveUpgrade)

		// Galaxy Star Map & 7x5 Planetary City-Builder Realm (Haolema 2.0 Stage 2)
		opt.POST("/galaxy/planet/survey", h.Game.GalaxyPlanetSurvey)
		opt.POST("/galaxy/conquest/start", h.Game.GalaxyConquestStart)
		opt.POST("/galaxy/conquest/claim", h.Game.GalaxyConquestClaim)
		opt.POST("/galaxy/planet/obstacle/clear", h.Game.GalaxyPlanetObstacleClear)
		opt.POST("/galaxy/planet/building/place", h.Game.GalaxyPlanetBuildingPlace)
		opt.POST("/galaxy/planet/building/upgrade", h.Game.GalaxyPlanetBuildingUpgrade)
		opt.POST("/galaxy/planet/building/move", h.Game.GalaxyPlanetBuildingMove)
		opt.POST("/galaxy/planet/building/demolish", h.Game.GalaxyPlanetBuildingDemolish)
		opt.POST("/galaxy/planet/governor/assign", h.Game.GalaxyPlanetGovernorAssign)
		opt.POST("/galaxy/planet/collect", h.Game.GalaxyPlanetCollect)
	}

	// Strictly JWT-authenticated routes: site points ledger, balance/pass redemption, lottery, legacy engagement view.
	strict := v1.Group("/game")
	strict.Use(gin.HandlerFunc(jwtAuth))
	strict.Use(middleware.BackendModeUserGuard(settingService))
	strict.Use(panelRateLimiter.Global())
	strict.Use(gin.HandlerFunc(auditLog))
	strict.Use(panelRateLimiter.Heavy())
	{
		strict.GET("/points/:action", h.Game.Points)
		strict.POST("/points/:action", h.Game.Points)
		strict.POST("/points/redeem", h.Game.RedeemPoints)
		strict.GET("/lottery/state", h.Game.LotteryState)
		strict.POST("/lottery/draw", h.Game.LotteryDraw)
		strict.GET("/lottery/history", h.Game.LotteryHistory)
		strict.GET("/lottery/winners", h.Game.LotteryWinners)
		strict.GET("/engagement", h.Game.Engagement)
	}
}
