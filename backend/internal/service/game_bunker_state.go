package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

const (
	bunkerGlobalKeyStationKudos = "station_kudos"
	bunkerGlobalKeyWeeklyWonder = "weekly_wonder"
	bunkerGlobalKeyLegacyImport = "legacy_engagement_imported"
)

// BunkerActor identifies a bunker caller (authenticated Sub2API user or preview guest).
type BunkerActor struct {
	Key                    string
	UserID                 int64
	DisplayName            string
	SubsiteID              *int64
	StationWeeklyTokens    int64
	PersonalWeeklyTokens   int64
	PersonalLifetimeTokens int64
	ActiveModels           []BunkerActiveModel
}

func (a BunkerActor) tokenContext(overrideStation int64) BunkerTokenContext {
	st := a.StationWeeklyTokens
	if overrideStation > 0 {
		st = overrideStation
	}
	return BunkerTokenContext{
		StationWeeklyTokens:    st,
		PersonalWeeklyTokens:   a.PersonalWeeklyTokens,
		PersonalLifetimeTokens: a.PersonalLifetimeTokens,
		ActiveModels:           a.ActiveModels,
	}
}

// BunkerTokenContext passes authoritative server-side Sub2API token metrics into bunker computations.
type BunkerTokenContext struct {
	StationWeeklyTokens    int64
	PersonalWeeklyTokens   int64
	PersonalLifetimeTokens int64
	ActiveModels           []BunkerActiveModel
}

type bunkerFlexString string

func (s *bunkerFlexString) UnmarshalJSON(data []byte) error {
	trimmed := strings.TrimSpace(string(data))
	if trimmed == "" || trimmed == "null" {
		*s = ""
		return nil
	}
	var str string
	if err := json.Unmarshal(data, &str); err == nil {
		*s = bunkerFlexString(strings.TrimSpace(str))
		return nil
	}
	var num json.Number
	if err := json.Unmarshal(data, &num); err == nil {
		*s = bunkerFlexString(num.String())
		return nil
	}
	*s = ""
	return nil
}

// Persisted structures — 1:1 compatible with legacy /opt/game/data/engagement.json.

type BunkerFloorSave struct {
	Unlocked bool     `json:"unlocked"`
	Level    int      `json:"level"`
	Chips    []string `json:"chips"`
}

type BunkerCrewSave struct {
	Stars         int    `json:"stars"`
	Level         int    `json:"level,omitempty"`
	Shards        int    `json:"shards"`
	AssignedFloor string `json:"assignedFloor"`
}

type BunkerChipSave struct {
	Count int `json:"count"`
	Level int `json:"level"`
}

type BunkerGachaSave struct {
	Tickets    int `json:"tickets"`
	TotalRolls int `json:"totalRolls"`
	PitySr     int `json:"pitySr"`
	PitySsr    int `json:"pitySsr"`
}

type BunkerExpeditionSave struct {
	ID        string `json:"id"`
	MissionID string `json:"missionId"`
	CrewID    string `json:"crewId"`
	StartedAt int64  `json:"startedAt"`
	EndsAt    int64  `json:"endsAt"`
}

type BunkerStreakSave struct {
	Current       int    `json:"current"`
	Best          int    `json:"best"`
	TotalCheckins int    `json:"totalCheckins"`
	LastDay       string `json:"lastDay"`
	MonthlyMedals int    `json:"monthlyMedals"`
}

type BunkerSeasonSave struct {
	MonthKey         string `json:"monthKey"`
	XP               int    `json:"xp"`
	ClaimedLevels    []int  `json:"claimedLevels"`
	CompletedSeasons int    `json:"completedSeasons"`
}

type BunkerStatsSave struct {
	LifetimePoints  int64 `json:"lifetimePoints"`
	TotalUpgrades   int   `json:"totalUpgrades"`
	ExpeditionsDone int   `json:"expeditionsDone"`
	EventsTotal     int   `json:"eventsTotal"`
	VIPsTotal       int   `json:"vipsTotal"`
}

type BunkerCoreState struct {
	Floors                map[string]*BunkerFloorSave `json:"floors"`
	Crew                  map[string]*BunkerCrewSave  `json:"crew"`
	Chips                 map[string]*BunkerChipSave  `json:"chips"`
	Tech                  map[string]int              `json:"tech"`
	VIPsMet               map[string]int              `json:"vipsMet"`
	Gacha                 BunkerGachaSave             `json:"gacha"`
	VIPInvites            int                         `json:"vipInvites"`
	ActiveVIPBuffUntil    int64                       `json:"activeVipBuffUntil"`
	ActiveVIPBuffPct      int                         `json:"activeVipBuffPct"`
	ClaimedMilestones     map[string][]string         `json:"claimedMilestones"`
	LastCollectAt         int64                       `json:"lastCollectAt"`
	Era                   int                         `json:"era"`
	StarCores             int                         `json:"starCores"`
	TotalStarCoresEarned  int                         `json:"totalStarCoresEarned"`
	Relics                map[string]int              `json:"relics"`
	Expeditions           []BunkerExpeditionSave      `json:"expeditions"`
	Streak                BunkerStreakSave            `json:"streak"`
	Season                BunkerSeasonSave            `json:"season"`
	Stats                 BunkerStatsSave             `json:"stats"`
	ClaimedAchievements   []string                    `json:"claimedAchievements"`
	VIPAffinity           map[string]int              `json:"vipAffinity"`
	AdvisorVIPID          string                      `json:"advisorVipId"`
	FeverUntil            int64                       `json:"feverUntil"`
	FeverMultiplier       float64                     `json:"feverMultiplier,omitempty"`
	FeverDrillPending     bool                        `json:"feverDrillPending,omitempty"`
	FeverDrillExpiresAt   int64                       `json:"feverDrillExpiresAt,omitempty"`
	AlchemyCodex          map[string]int              `json:"alchemyCodex"`
	AlchemyCombos         map[string]string           `json:"alchemyCombos,omitempty"`
	AlchemyBuffUntil      int64                       `json:"alchemyBuffUntil"`
	AlchemyBuffPct        int                         `json:"alchemyBuffPct"`
	ClaimedWonderTiers    map[string][]int            `json:"claimedWonderTiers"`
	NeighborLogs          []string                    `json:"neighborLogs"`
	CoreOverdriveRank     int                         `json:"coreOverdriveRank,omitempty"`
	LastAirdropTokens     int64                       `json:"lastAirdropTokens,omitempty"`
	AirdropBaselineInit   bool                        `json:"airdropBaselineInit,omitempty"`
	ClaimedSiteMilestones []string                    `json:"claimedSiteMilestones,omitempty"`
	WeeklySSRForgeCores   map[string]int              `json:"weeklySsrForgeCores,omitempty"`
	EconomyVersion        int                         `json:"economyVersion,omitempty"`
	Materials             BunkerMaterialsSave         `json:"materials"`
	CrewShards            map[string]int              `json:"crewShards,omitempty"`
	VIPCombatXP           map[string]int              `json:"vipCombatXp,omitempty"`
	VIPRank               map[string]int              `json:"vipRank,omitempty"`
	LastModelSyncTokens   map[string]int64            `json:"lastModelSyncTokens,omitempty"`
	SpeedupSeconds        int                         `json:"speedupSeconds,omitempty"`
	LastSpeedupTokens     int64                       `json:"lastSpeedupTokens,omitempty"`
	SpeedupBaselineInit   bool                        `json:"speedupBaselineInit,omitempty"`
	V2MaterialsSeeded     bool                        `json:"v2MaterialsSeeded,omitempty"`
}

type BunkerDailySave struct {
	Checkin                bool             `json:"checkin"`
	PracticeClear          bool             `json:"practice_clear"`
	BossPoke               bool             `json:"boss_poke"`
	KudosGive              bool             `json:"kudos_give"`
	KudosTarget            bunkerFlexString `json:"kudosTarget"`
	EventsHandled          int              `json:"eventsHandled"`
	UpgradesToday          int              `json:"upgradesToday"`
	StressTestCount        int              `json:"stressTestCount"`
	AlchemyCount           int              `json:"alchemyCount"`
	VIPGiftCount           int              `json:"vipGiftCount"`
	VIPInvitesUsed         int              `json:"vipInvitesUsed,omitempty"`
	RandomVIPGreets        int              `json:"randomVipGreets"`
	WonderContribCount     int              `json:"wonderContribCount"`
	AirdropClaimsToday     int              `json:"airdropClaimsToday,omitempty"`
	NeighborHelps          []string         `json:"neighborHelps"`
	TicketExchangesToday   int              `json:"ticketExchangesToday,omitempty"`
	SpeedupTokensEarnedSec int              `json:"speedupTokensEarnedSec,omitempty"`
	VIPModelXPAdded        map[string]int   `json:"vipModelXpAdded,omitempty"`
}

type BunkerUserBlob struct {
	Daily         map[string]*BunkerDailySave `json:"daily"`
	UnlockedDecor []string                    `json:"unlockedDecor"`
	EquippedDecor map[string]string           `json:"equippedDecor"`
	Bunker        *BunkerCoreState            `json:"bunker"`
	Starship      *StarshipCoreState          `json:"starship,omitempty"`
	Station       *StationCoreState           `json:"station,omitempty"`
	Colony        *ColonyCoreState            `json:"colony,omitempty"`
	Galaxy        *GalaxyCoreState            `json:"galaxy,omitempty"`
	BuildQueue    []BuildJobSave              `json:"buildQueue,omitempty"`
}

type BunkerUserRecord struct {
	ActorKey    string
	UserID      int64
	DisplayName string
	GamePoints  int64
	AllTimeBest int
	WeekKey     string
	WeekBest    int
	Blob        *BunkerUserBlob
	Squished    bool
}

type BunkerWeeklyWonderState struct {
	WeekKey          string           `json:"weekKey"`
	TotalContributed int64            `json:"totalContributed"`
	Contributors     map[string]int64 `json:"contributors"`
}

type bunkerLegacyUserJSON struct {
	Name          string                      `json:"name"`
	GamePoints    int64                       `json:"gamePoints"`
	AllTimeBest   int                         `json:"allTimeBest"`
	WeekKey       string                      `json:"weekKey"`
	WeekBest      int                         `json:"weekBest"`
	Daily         map[string]*BunkerDailySave `json:"daily"`
	UnlockedDecor []string                    `json:"unlockedDecor"`
	EquippedDecor map[string]string           `json:"equippedDecor"`
	Bunker        *BunkerCoreState            `json:"bunker"`
}

type bunkerLegacySnapshotJSON struct {
	Users        map[string]bunkerLegacyUserJSON `json:"users"`
	StationKudos map[string]int64                `json:"stationKudos"`
	WeeklyWonder *BunkerWeeklyWonderState        `json:"weeklyWonder"`
}

// Computed View structures — camelCase JSON matching BunkerGatewayClient.

type BunkerTechView struct {
	BunkerTechDef
	Level         int           `json:"level"`
	NextCost      *int64        `json:"nextCost"`
	CurrentEffect string        `json:"currentEffect"`
	ActiveJob     *BuildJobView `json:"activeJob,omitempty"`
	NextBuildSec  int           `json:"nextBuildSec,omitempty"`
}

type BunkerRelicView struct {
	BunkerRelicDef
	Level         int    `json:"level"`
	NextCost      *int   `json:"nextCost"`
	CurrentEffect string `json:"currentEffect"`
}

type BunkerChipEquipLoc struct {
	FloorID   string `json:"floorId"`
	SlotIndex int    `json:"slotIndex"`
}

type BunkerChipSetView struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	EquippedCount int    `json:"equippedCount"`
	Tier2Active   bool   `json:"tier2Active"`
	Tier4Active   bool   `json:"tier4Active"`
	BonusSummary  string `json:"bonusSummary"`
}

type BunkerCrewView struct {
	BunkerCrewDef
	Owned             bool              `json:"owned"`
	Stars             int               `json:"stars"`
	Level             int               `json:"level"`
	LevelCap          int               `json:"levelCap"`
	Shards            int               `json:"shards"`
	SynthShards       int               `json:"synthShards"`
	CanSynthesize     bool              `json:"canSynthesize"`
	NextStarShards    *int              `json:"nextStarShards"`
	NextStarReq       *CrewStarReqView  `json:"nextStarReq,omitempty"`
	NextTrainReq      *CrewTrainReqView `json:"nextTrainReq,omitempty"`
	CanTrain          bool              `json:"canTrain"`
	LevelLockedByStar bool              `json:"levelLockedByStar"`
	Grade             string            `json:"grade"`
	EffectiveRarity   string            `json:"effectiveRarity"`
	Passive2Unlocked  bool              `json:"passive2Unlocked"`
	Passive2Label     string            `json:"passive2Label"`
	Passive2LabelEn   string            `json:"passive2LabelEn"`
	CrossBaseUnlocked bool              `json:"crossBaseUnlocked"`
	Awakened          bool              `json:"awakened"`
	AssignedFloor     string            `json:"assignedFloor"`
	Resonating        bool              `json:"resonating"`
	PowerPct          int               `json:"powerPct"`
	OnExpedition      bool              `json:"onExpedition"`
}

type BunkerChipView struct {
	BunkerChipDef
	Owned            bool                 `json:"owned"`
	Count            int                  `json:"count"`
	Level            int                  `json:"level"`
	MaxLevel         int                  `json:"maxLevel"`
	Grade            string               `json:"grade"`
	IsUR             bool                 `json:"isUr"`
	UpgradeCost      *int64               `json:"upgradeCost"`
	NextUpgradeReq   *ChipUpgradeReqView  `json:"nextUpgradeReq,omitempty"`
	SubStat1         string               `json:"subStat1"`
	SubStat1En       string               `json:"subStat1En"`
	SubStat1Unlocked bool                 `json:"subStat1Unlocked"`
	SubStat2         string               `json:"subStat2"`
	SubStat2En       string               `json:"subStat2En"`
	SubStat2Unlocked bool                 `json:"subStat2Unlocked"`
	DismantleDust    int64                `json:"dismantleDust"`
	EquippedOn       []BunkerChipEquipLoc `json:"equippedOn"`
}

type BunkerVIPView struct {
	BunkerAISquadDef
	MetCount        int                     `json:"metCount"`
	Met             bool                    `json:"met"`
	AffinityXP      int                     `json:"affinityXp"`
	AffinityLevel   int                     `json:"affinityLevel"`
	NextAffinityXP  int                     `json:"nextAffinityXp"`
	CanSignAdvisor  bool                    `json:"canSignAdvisor"`
	IsAdvisor       bool                    `json:"isAdvisor"`
	CombatXP        int                     `json:"combatXp"`
	CombatLevel     int                     `json:"combatLevel"`
	CombatLevelCap  int                     `json:"combatLevelCap"`
	CombatLevelXP   int                     `json:"combatLevelXp"`
	CombatNextXP    int                     `json:"combatNextXp"`
	Rank            int                     `json:"rank"`
	RankTitle       string                  `json:"rankTitle"`
	RankTitleEn     string                  `json:"rankTitleEn"`
	AtRankCap       bool                    `json:"atRankCap"`
	BreakthroughReq *VIPBreakthroughReqView `json:"breakthroughReq,omitempty"`
	CanBreakthrough bool                    `json:"canBreakthrough"`
}

type BunkerSynergyView struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	CrewIDs     [2]string `json:"crewIds"`
	CrewNames   [2]string `json:"crewNames"`
	BonusPct    int       `json:"bonusPct"`
	Desc        string    `json:"desc"`
	Banter      [2]string `json:"banter"`
	ActiveFloor string    `json:"activeFloor"`
	Active      bool      `json:"active"`
}

type BunkerAlchemyRecipeView struct {
	BunkerAlchemyRecipeDef
	Count      int  `json:"count"`
	Discovered bool `json:"discovered"`
}

type BunkerWonderTierView struct {
	Tier          int    `json:"tier"`
	Target        int64  `json:"target"`
	MinContrib    int64  `json:"minContrib"`
	RewardSummary string `json:"rewardSummary"`
	Reached       bool   `json:"reached"`
	ContribMet    bool   `json:"contribMet"`
	Claimed       bool   `json:"claimed"`
	Claimable     bool   `json:"claimable"`
}

type BunkerFloorView struct {
	BunkerFloorDef
	Unlocked             bool                 `json:"unlocked"`
	EraLocked            bool                 `json:"eraLocked"`
	Level                int                  `json:"level"`
	MilestoneMult        float64              `json:"milestoneMult"`
	NextMilestone        *BunkerNextMilestone `json:"nextMilestone"`
	DiscountedUnlockCost int64                `json:"discountedUnlockCost"`
	TierName             string               `json:"tierName"`
	NextUpgradeCost      *int64               `json:"nextUpgradeCost"`
	CrewSlots            int                  `json:"crewSlots"`
	ChipSlots            int                  `json:"chipSlots"`
	AssignedCrewIDs      []string             `json:"assignedCrewIds"`
	EquippedChipIDs      []string             `json:"equippedChipIds"`
	EffectiveYield       int64                `json:"effectiveYield"`
	ActiveJob            *BuildJobView        `json:"activeJob,omitempty"`
	NextBuildSec         int                  `json:"nextBuildSec,omitempty"`
}

type BunkerGachaView struct {
	Tickets          int    `json:"tickets"`
	TicketOnly       bool   `json:"ticketOnly"`
	ExchangeToday    int    `json:"exchangeToday"`
	ExchangeCap      int    `json:"exchangeCap"`
	NextExchangeCost *int64 `json:"nextExchangeCost,omitempty"`
	SingleCost       int64  `json:"singleCost"`
	TenCost          int64  `json:"tenCost"`
	FiftyCost        int64  `json:"fiftyCost"`
	HundredCost      int64  `json:"hundredCost"`
	TotalRolls       int    `json:"totalRolls"`
	PitySr           int    `json:"pitySr"`
	PitySrCap        int    `json:"pitySrCap"`
	PitySsr          int    `json:"pitySsr"`
	PitySsrCap       int    `json:"pitySsrCap"`
}

type BunkerRulesView struct {
	BossPokeHits           int   `json:"bossPokeHits"`
	PracticePassScore      int   `json:"practicePassScore"`
	StressMaxScore         int   `json:"stressMaxScore"`
	VIPMaxBatchInvite      int   `json:"vipMaxBatchInvite"`
	SiteMilestoneB5Points  int64 `json:"siteMilestoneB5Points"`
	SiteMilestoneB10Points int64 `json:"siteMilestoneB10Points"`
	SiteMilestoneAscendPts int64 `json:"siteMilestoneAscendPoints"`
	SiteMilestoneAlchPts   int64 `json:"siteMilestoneAlchemyPoints"`
}

type BunkerCodexView struct {
	CrewCollected       int `json:"crewCollected"`
	CrewTotal           int `json:"crewTotal"`
	ChipsCollected      int `json:"chipsCollected"`
	ChipsTotal          int `json:"chipsTotal"`
	VIPsMet             int `json:"vipsMet"`
	VIPsTotal           int `json:"vipsTotal"`
	PermanentBonusPct   int `json:"permanentBonusPct"`
	AchievementBonusPct int `json:"achievementBonusPct"`
	MedalBonusPct       int `json:"medalBonusPct"`
	StarCoreBonusPct    int `json:"starCoreBonusPct"`
}

type BunkerPrestigeView struct {
	Era                      int               `json:"era"`
	EraTitle                 string            `json:"eraTitle"`
	NextEraTitle             string            `json:"nextEraTitle"`
	NextEraNewFloors         []string          `json:"nextEraNewFloors"`
	StarCores                int               `json:"starCores"`
	TotalStarCoresEarned     int               `json:"totalStarCoresEarned"`
	StarCoreBonusPct         int               `json:"starCoreBonusPct"`
	CanAscend                bool              `json:"canAscend"`
	ReqProsperity            int               `json:"reqProsperity"`
	ReqUnderground           int               `json:"reqUnderground"`
	UnlockedUnderground      int               `json:"unlockedUnderground"`
	ReqCapstoneFloorID       string            `json:"reqCapstoneFloorId"`
	ReqCapstoneCode          string            `json:"reqCapstoneCode"`
	ReqCapstoneLevel         int               `json:"reqCapstoneLevel"`
	CurCapstoneLevel         int               `json:"curCapstoneLevel"`
	ReqB10Level              int               `json:"reqB10Level"`
	CurB10Level              int               `json:"curB10Level"`
	ReqTotalUndergroundLevel int               `json:"reqTotalUndergroundLevel"`
	CurTotalUndergroundLevel int               `json:"curTotalUndergroundLevel"`
	EraCostMult              float64           `json:"eraCostMult"`
	AscendRewardCores        int               `json:"ascendRewardCores"`
	CritChancePct            int               `json:"critChancePct"`
	Relics                   []BunkerRelicView `json:"relics"`
}

type BunkerOverclockView struct {
	PersonalTokens  int64   `json:"personalTokens"`
	TierIndex       int     `json:"tierIndex"`
	BadgeTitle      string  `json:"badgeTitle"`
	Multiplier      float64 `json:"multiplier"`
	ChipBonus       float64 `json:"chipBonus"`
	TotalMultiplier float64 `json:"totalMultiplier"`
	NextTierTokens  *int64  `json:"nextTierTokens"`
	NextBadgeTitle  string  `json:"nextBadgeTitle"`
	ProgressPct     int     `json:"progressPct"`
}

type BunkerTokenAirdropView struct {
	LifetimeTokens  int64 `json:"lifetimeTokens"`
	TokensPerCrate  int64 `json:"tokensPerCrate"`
	PendingTokens   int64 `json:"pendingTokens"`
	ClaimableCrates int   `json:"claimableCrates"`
	ClaimedToday    int   `json:"claimedToday"`
	MaxDailyCrates  int   `json:"maxDailyCrates"`
	PointsPerCrate  int64 `json:"pointsPerCrate"`
	NextCratePct    int   `json:"nextCratePct"`
	Ready           bool  `json:"ready"`
}

type BunkerCoreOverdriveView struct {
	Rank            int    `json:"rank"`
	MaxRank         int    `json:"maxRank"`
	Unlocked        bool   `json:"unlocked"`
	UnlockHint      string `json:"unlockHint"`
	NextCost        *int64 `json:"nextCost"`
	YieldBonusPct   int    `json:"yieldBonusPct"`
	ProsperityBonus int    `json:"prosperityBonus"`
	BadgeTitle      string `json:"badgeTitle"`
}

type BunkerStreakView struct {
	Current          int    `json:"current"`
	Best             int    `json:"best"`
	TotalCheckins    int    `json:"totalCheckins"`
	LastDay          string `json:"lastDay"`
	MonthlyMedals    int    `json:"monthlyMedals"`
	NextMilestoneDay int    `json:"nextMilestoneDay"`
}

type BunkerSeasonRewardView struct {
	BunkerSeasonReward
	Unlocked  bool `json:"unlocked"`
	Claimed   bool `json:"claimed"`
	Claimable bool `json:"claimable"`
}

type BunkerSeasonView struct {
	MonthKey         string                   `json:"monthKey"`
	XP               int                      `json:"xp"`
	Level            int                      `json:"level"`
	MaxLevel         int                      `json:"maxLevel"`
	XPPerLevel       int                      `json:"xpPerLevel"`
	CurrentLevelXP   int                      `json:"currentLevelXp"`
	CompletedSeasons int                      `json:"completedSeasons"`
	ClaimableCount   int                      `json:"claimableCount"`
	Rewards          []BunkerSeasonRewardView `json:"rewards"`
}

type BunkerActiveExpeditionView struct {
	ID           string `json:"id"`
	MissionID    string `json:"missionId"`
	MissionName  string `json:"missionName"`
	CrewID       string `json:"crewId"`
	CrewName     string `json:"crewName"`
	StartedAt    int64  `json:"startedAt"`
	EndsAt       int64  `json:"endsAt"`
	RemainingSec int64  `json:"remainingSec"`
	ProgressPct  int    `json:"progressPct"`
	FreeFinish   bool   `json:"freeFinish"`
	Ready        bool   `json:"ready"`
}

type BunkerExpeditionCatalogItemView struct {
	BunkerExpeditionDef
	EffectiveDurationSec int   `json:"effectiveDurationSec"`
	EffectivePoints      int64 `json:"effectivePoints"`
}

type BunkerExpeditionsView struct {
	MaxSlots   int                               `json:"maxSlots"`
	Active     []BunkerActiveExpeditionView      `json:"active"`
	ReadyCount int                               `json:"readyCount"`
	Catalog    []BunkerExpeditionCatalogItemView `json:"catalog"`
}

type BunkerAchievementView struct {
	BunkerAchievementDef
	Progress    int64 `json:"progress"`
	RawProgress int64 `json:"rawProgress"`
	Completed   bool  `json:"completed"`
	Claimed     bool  `json:"claimed"`
	Claimable   bool  `json:"claimable"`
}

type BunkerAchievementsView struct {
	List           []BunkerAchievementView `json:"list"`
	ClaimedCount   int                     `json:"claimedCount"`
	TotalCount     int                     `json:"totalCount"`
	ClaimableCount int                     `json:"claimableCount"`
}

type BunkerFeverView struct {
	Active              bool    `json:"active"`
	Until               int64   `json:"until"`
	RemainingSec        int64   `json:"remainingSec"`
	Multiplier          float64 `json:"multiplier"`
	DrillPending        bool    `json:"drillPending"`
	DrillExpiresAt      int64   `json:"drillExpiresAt"`
	StressTestsToday    int     `json:"stressTestsToday"`
	MaxDailyStressTests int     `json:"maxDailyStressTests"`
	FreeAvailable       bool    `json:"freeAvailable"`
	NextCost            *int64  `json:"nextCost"`
}

type BunkerAlchemyView struct {
	BrewsToday        int                       `json:"brewsToday"`
	MaxDailyBrews     int                       `json:"maxDailyBrews"`
	FreeAvailable     bool                      `json:"freeAvailable"`
	NextCost          int64                     `json:"nextCost"`
	ActiveBuffUntil   int64                     `json:"activeBuffUntil"`
	ActiveBuffPct     int                       `json:"activeBuffPct"`
	DiscoveredCount   int                       `json:"discoveredCount"`
	TotalRecipes      int                       `json:"totalRecipes"`
	CodexBonusPct     int                       `json:"codexBonusPct"`
	MasterBonusActive bool                      `json:"masterBonusActive"`
	TriedCombos       map[string]string         `json:"triedCombos"`
	Recipes           []BunkerAlchemyRecipeView `json:"recipes"`
}

type BunkerWonderView struct {
	WeekKey             string                 `json:"weekKey"`
	Progress            int64                  `json:"progress"`
	MyContributed       int64                  `json:"myContributed"`
	ContributesToday    int                    `json:"contributesToday"`
	MaxDailyContributes int                    `json:"maxDailyContributes"`
	ContributeCost      int64                  `json:"contributeCost"`
	GlobalYieldPct      int                    `json:"globalYieldPct"`
	Tiers               []BunkerWonderTierView `json:"tiers"`
}

type BunkerSocialView struct {
	HelpsToday         int      `json:"helpsToday"`
	MaxDailyHelps      int      `json:"maxDailyHelps"`
	HelpedTargetsToday []string `json:"helpedTargetsToday"`
	RecentLogs         []string `json:"recentLogs"`
}

type BunkerLeaderboardRow struct {
	Rank              int    `json:"rank"`
	UserID            any    `json:"userId"`
	Name              string `json:"name"`
	DeepestCode       string `json:"deepestCode"`
	TotalLevel        int    `json:"totalLevel"`
	Prosperity        int    `json:"prosperity"`
	Era               int    `json:"era"`
	CoreOverdriveRank int    `json:"coreOverdriveRank,omitempty"`
	Self              bool   `json:"self,omitempty"`
}

type BunkerPracticeRow struct {
	Rank   int    `json:"rank"`
	UserID any    `json:"userId"`
	Name   string `json:"name"`
	Score  int    `json:"score"`
	Self   bool   `json:"self,omitempty"`
}

type BunkerDecorView struct {
	Catalog  []BunkerDecorDef  `json:"catalog"`
	Unlocked []string          `json:"unlocked"`
	Equipped map[string]string `json:"equipped"`
}

type BunkerMetricsView struct {
	Floors                  []BunkerFloorView       `json:"floors"`
	UnlockedCount           int                     `json:"unlockedCount"`
	TotalFloors             int                     `json:"totalFloors"`
	TotalLevel              int                     `json:"totalLevel"`
	DeepestCode             string                  `json:"deepestCode"`
	Prosperity              int                     `json:"prosperity"`
	BaseHourlyYield         int64                   `json:"baseHourlyYield"`
	PreOverclockHourlyYield int64                   `json:"preOverclockHourlyYield"`
	HourlyYield             int64                   `json:"hourlyYield"`
	RawBonusPct             int                     `json:"rawBonusPct"`
	EffectiveBonusPct       int                     `json:"effectiveBonusPct"`
	OfflineCapHours         float64                 `json:"offlineCapHours"`
	PendingCollect          int64                   `json:"pendingCollect"`
	VIPInvites              int                     `json:"vipInvites"`
	ActiveVIPBuffUntil      int64                   `json:"activeVipBuffUntil"`
	ActiveVIPBuffPct        int                     `json:"activeVipBuffPct"`
	OverclockChipBonus      float64                 `json:"overclockChipBonus"`
	Overclock               BunkerOverclockView     `json:"overclock"`
	TokenAirdrop            BunkerTokenAirdropView  `json:"tokenAirdrop"`
	CoreOverdrive           BunkerCoreOverdriveView `json:"coreOverdrive"`
	ActiveModels            []BunkerActiveModel     `json:"activeModels"`
	ModelHubBonusPct        int                     `json:"modelHubBonusPct"`
	EconomyVersion          int                     `json:"economyVersion"`
	Rules                   BunkerRulesView         `json:"rules"`
	Crew                    []BunkerCrewView        `json:"crew"`
	Chips                   []BunkerChipView        `json:"chips"`
	Tech                    []BunkerTechView        `json:"tech"`
	VIPs                    []BunkerVIPView         `json:"vips"`
	Gacha                   BunkerGachaView         `json:"gacha"`
	Codex                   BunkerCodexView         `json:"codex"`
	ClaimedMilestones       []string                `json:"claimedMilestones"`
	Leaderboard             []BunkerLeaderboardRow  `json:"leaderboard"`
	Prestige                BunkerPrestigeView      `json:"prestige"`
	Streak                  BunkerStreakView        `json:"streak"`
	Season                  BunkerSeasonView        `json:"season"`
	Expeditions             BunkerExpeditionsView   `json:"expeditions"`
	Achievements            BunkerAchievementsView  `json:"achievements"`
	AdvisorVIPID            string                  `json:"advisorVipId"`
	VIPGiftCost             int64                   `json:"vipGiftCost"`
	VIPGiftsToday           int                     `json:"vipGiftsToday"`
	MaxDailyVIPGifts        int                     `json:"maxDailyVipGifts"`
	Fever                   BunkerFeverView         `json:"fever"`
	ChipSets                []BunkerChipSetView     `json:"chipSets"`
	Synergies               []BunkerSynergyView     `json:"synergies"`
	Alchemy                 BunkerAlchemyView       `json:"alchemy"`
	Wonder                  BunkerWonderView        `json:"wonder"`
	Social                  BunkerSocialView        `json:"social"`
	NightOwlActive          bool                    `json:"nightOwlActive"`
	Materials               BunkerMaterialsSave     `json:"materials"`
	EngineeringQueue        EngineeringQueueView    `json:"engineeringQueue"`
	AwakenedAuraPct         int                     `json:"awakenedAuraPct"`
}

type bunkerComputedBonuses struct {
	EventPointsBonus   int
	OverclockChipBonus float64
	OverclockTotalMult float64
	EraCostMult        float64
	VIPBonusPct        int
	TechGachaLuck      float64
	DrillingDiscount   float64
	CritChancePct      int
	ExpDurationMult    float64
	ExpRewardMult      float64
	RelicDrillLv       int
	AdvisorID          string
	FeverMult          float64
	SSRPityCap         int
	SocialMult         float64
	SeasonXPMult       float64
	CollectFlatBonus   int64
	MaxDailyAlchemy    int
}

type BunkerView struct {
	Day                 string              `json:"day"`
	WeekKey             string              `json:"weekKey"`
	GamePoints          int64               `json:"gamePoints"`
	SitePoints          *int64              `json:"sitePoints,omitempty"`
	SiteCheckedIn       *bool               `json:"siteCheckedIn,omitempty"`
	Quests              []DailyQuestItem    `json:"quests"`
	CompletedQuestCount int                 `json:"completedQuestCount"`
	TotalQuestCount     int                 `json:"totalQuestCount"`
	MyPracticeBest      int                 `json:"myPracticeBest"`
	MyPracticeWeekBest  int                 `json:"myPracticeWeekBest"`
	PracticeLeaderboard []BunkerPracticeRow `json:"practiceLeaderboard"`
	KudosGivenToday     bool                `json:"kudosGivenToday"`
	KudosTargetUserID   any                 `json:"kudosTargetUserId"`
	StationKudos        map[string]int64    `json:"stationKudos"`
	EventsHandledToday  int                 `json:"eventsHandledToday"`
	MaxDailyEvents      int                 `json:"maxDailyEvents"`
	Decor               BunkerDecorView     `json:"decor"`
	Bunker              BunkerMetricsView   `json:"bunker"`
	Starship            StarshipView        `json:"starship"`
	Station             StationView         `json:"station"`
	Colony              ColonyView          `json:"colony"`
	Galaxy              GalaxyView          `json:"galaxy"`
}

type NeighborBunkerView struct {
	TargetUserID        string            `json:"targetUserId"`
	Name                string            `json:"name"`
	Era                 int               `json:"era"`
	EraTitle            string            `json:"eraTitle"`
	Prosperity          int               `json:"prosperity"`
	DeepestCode         string            `json:"deepestCode"`
	HourlyYield         int64             `json:"hourlyYield"`
	AdvisorVIPID        string            `json:"advisorVipId"`
	HelpedToday         bool              `json:"helpedToday"`
	HelpsRemainingToday int               `json:"helpsRemainingToday"`
	Floors              []BunkerFloorView `json:"floors"`
	Crew                []BunkerCrewView  `json:"crew"`
	VIPs                []BunkerVIPView   `json:"vips"`
}

type bunkerExtraCtx struct {
	StressTestsToday         int
	AlchemyToday             int
	VIPGiftsToday            int
	WonderContribsToday      int
	AirdropClaimsToday       int
	TicketExchangesToday     int
	HelpedTargetsToday       []string
	WonderProgress           int64
	MyWonderContributed      int64
	PersonalWeeklyTokens     int64
	PersonalLifetimeTokens   int64
	ActiveModels             []BunkerActiveModel
	StarshipBunkerBonusPct   int
	StationBunkerBonusPct    int
	StationOfflineBonusHours float64
	ColonyBunkerBonusPct     int
	ColonyOfflineBonusHours  float64
	GalaxyOpsSpeedPct        int
	GamePoints               int64
	StarDust                 int64
	OrbitAlloy               int64
	Helium3                  int64
	BuildQueue               []BuildJobSave
}

func bunkerDefaultEquippedDecor() map[string]string {
	return map[string]string{"pet": "orange_cat", "desk": "", "gear": "", "trophy": ""}
}

func defaultBunkerCoreState(nowMs int64) *BunkerCoreState {
	floors := make(map[string]*BunkerFloorSave, len(BunkerFloorCatalog))
	for _, f := range BunkerFloorCatalog {
		open := f.ID == "surface" || f.ID == "m1" || f.ID == "b1" || f.ID == "b2"
		lv := 0
		if open {
			lv = 1
		}
		chips := []string{}
		if f.ID == "b2" {
			chips = []string{"copper_turbo"}
		}
		floors[f.ID] = &BunkerFloorSave{Unlocked: open, Level: lv, Chips: chips}
	}
	return &BunkerCoreState{
		Floors: floors,
		Crew: map[string]*BunkerCrewSave{
			"wrench_qiang": {Stars: 1, Level: 1, Shards: 0, AssignedFloor: "b2"},
			"tea_ju":       {Stars: 1, Level: 1, Shards: 0, AssignedFloor: "b1"},
		},
		Chips: map[string]*BunkerChipSave{
			"copper_turbo": {Count: 1, Level: 1},
		},
		Tech:                  map[string]int{},
		VIPsMet:               map[string]int{},
		Gacha:                 BunkerGachaSave{Tickets: 2},
		VIPInvites:            2,
		ClaimedMilestones:     map[string][]string{},
		LastCollectAt:         nowMs - 2*3600*1000,
		Era:                   1,
		Relics:                map[string]int{},
		Expeditions:           []BunkerExpeditionSave{},
		Streak:                BunkerStreakSave{},
		Season:                BunkerSeasonSave{MonthKey: bunkerShanghaiMonthKey(time.UnixMilli(nowMs)), ClaimedLevels: []int{}},
		Stats:                 BunkerStatsSave{LifetimePoints: 80},
		ClaimedAchievements:   []string{},
		VIPAffinity:           map[string]int{},
		AlchemyCodex:          map[string]int{},
		AlchemyCombos:         map[string]string{},
		ClaimedWonderTiers:    map[string][]int{},
		NeighborLogs:          []string{},
		ClaimedSiteMilestones: []string{},
		WeeklySSRForgeCores:   map[string]int{},
		EconomyVersion:        BunkerEconomyVersion,
		Materials:             BunkerMaterialsSave{ChipDust: 40},
		CrewShards:            map[string]int{},
		VIPCombatXP:           map[string]int{},
		VIPRank:               map[string]int{},
		LastModelSyncTokens:   map[string]int64{},
		SpeedupSeconds:        600,
		V2MaterialsSeeded:     true,
	}
}

func normalizeBunkerCoreState(raw *BunkerCoreState, nowMs int64) *BunkerCoreState {
	def := defaultBunkerCoreState(nowMs)
	if raw == nil {
		return def
	}
	era := raw.Era
	if era < 1 {
		era = 1
	}
	floors := make(map[string]*BunkerFloorSave, len(BunkerFloorCatalog))
	for _, f := range BunkerFloorCatalog {
		prev := raw.Floors[f.ID]
		if prev == nil {
			prev = def.Floors[f.ID]
		}
		unlocked := prev.Unlocked
		if f.ID == "surface" || f.ID == "m1" {
			unlocked = true
		}
		if bunkerFloorMinEra(f) > era {
			unlocked = false
		}
		capLv := bunkerFloorMaxLevelForEra(f.MaxLevel, era)
		lv := 0
		if unlocked {
			lv = prev.Level
			if lv < 1 {
				lv = 1
			}
			if lv > capLv {
				lv = capLv
			}
		}
		chips := make([]string, 0, 3)
		for _, cid := range prev.Chips {
			if cid != "" && len(chips) < 3 {
				chips = append(chips, cid)
			}
		}
		floors[f.ID] = &BunkerFloorSave{Unlocked: unlocked, Level: lv, Chips: chips}
	}
	tech := make(map[string]int, len(BunkerTechCatalog))
	for _, t := range BunkerTechCatalog {
		v := raw.Tech[t.ID]
		if v < 0 {
			v = 0
		}
		if v > t.MaxLevel {
			v = t.MaxLevel
		}
		tech[t.ID] = v
	}
	relics := make(map[string]int, len(BunkerRelicCatalog))
	for _, r := range BunkerRelicCatalog {
		v := raw.Relics[r.ID]
		if v < 0 {
			v = 0
		}
		if v > r.MaxLevel {
			v = r.MaxLevel
		}
		relics[r.ID] = v
	}
	curMonth := bunkerShanghaiMonthKey(time.UnixMilli(nowMs))
	sameMonth := raw.Season.MonthKey == curMonth
	completedSeasons := max(0, raw.Season.CompletedSeasons)
	if !sameMonth && raw.Season.XP >= BunkerSeasonMaxLevel*BunkerSeasonXPPerLevel {
		completedSeasons++
	}
	seasonXP := 0
	claimedLevels := []int{}
	if sameMonth {
		seasonXP = max(0, raw.Season.XP)
		if len(raw.Season.ClaimedLevels) > 0 {
			claimedLevels = append(claimedLevels, raw.Season.ClaimedLevels...)
		}
	}

	crew := raw.Crew
	if crew == nil {
		crew = def.Crew
	}
	chips := raw.Chips
	if chips == nil {
		chips = def.Chips
	}
	vipsMet := raw.VIPsMet
	if vipsMet == nil {
		vipsMet = map[string]int{}
	}
	claimedMilestones := raw.ClaimedMilestones
	if claimedMilestones == nil {
		claimedMilestones = map[string][]string{}
	}
	lastCollect := raw.LastCollectAt
	if lastCollect <= 0 {
		lastCollect = def.LastCollectAt
	}
	exps := raw.Expeditions
	if exps == nil {
		exps = []BunkerExpeditionSave{}
	} else if len(exps) > 4 {
		exps = exps[:4]
	}
	claimedAch := raw.ClaimedAchievements
	if claimedAch == nil {
		claimedAch = []string{}
	}
	vipAff := raw.VIPAffinity
	if vipAff == nil {
		vipAff = map[string]int{}
	}
	alchemyCodex := raw.AlchemyCodex
	if alchemyCodex == nil {
		alchemyCodex = map[string]int{}
	}
	alchemyCombos := raw.AlchemyCombos
	if alchemyCombos == nil {
		alchemyCombos = map[string]string{}
	}
	claimedWonder := raw.ClaimedWonderTiers
	if claimedWonder == nil {
		claimedWonder = map[string][]int{}
	}
	logs := raw.NeighborLogs
	if logs == nil {
		logs = []string{}
	} else if len(logs) > 8 {
		logs = logs[:8]
	}
	claimedSiteMs := raw.ClaimedSiteMilestones
	if claimedSiteMs == nil {
		claimedSiteMs = []string{}
	}
	weeklySSRForge := raw.WeeklySSRForgeCores
	if weeklySSRForge == nil {
		weeklySSRForge = map[string]int{}
	}
	crewShards := raw.CrewShards
	if crewShards == nil {
		crewShards = map[string]int{}
	}
	vipCombatXP := raw.VIPCombatXP
	if vipCombatXP == nil {
		vipCombatXP = map[string]int{}
	}
	vipRank := raw.VIPRank
	if vipRank == nil {
		vipRank = map[string]int{}
	}
	lastModelSync := raw.LastModelSyncTokens
	if lastModelSync == nil {
		lastModelSync = map[string]int64{}
	}
	mats := raw.Materials
	foldLegacyMaterials(&mats)
	// Merge any lingering synthesis shards & normalize training levels on owned crew records
	for cid, cr := range crew {
		if cr == nil {
			continue
		}
		if cr.Level < 1 {
			cr.Level = 1
		} else if cr.Level > BunkerCrewMaxLevel {
			cr.Level = BunkerCrewMaxLevel
		}
		if crewShards[cid] > 0 {
			cr.Shards += crewShards[cid]
			delete(crewShards, cid)
		}
	}
	overdriveRank := max(0, min(BunkerCoreOverdriveMaxRank, raw.CoreOverdriveRank))
	feverMult := raw.FeverMultiplier
	if feverMult < 1.15 || feverMult > 1.60 {
		if raw.FeverUntil > nowMs {
			if feverMult > 1.60 {
				feverMult = 1.60
			} else {
				feverMult = 1.15
			}
		} else {
			feverMult = 0
		}
	}
	lifetime := raw.Stats.LifetimePoints
	if lifetime <= 0 {
		lifetime = 80
	}

	return &BunkerCoreState{
		Floors:  floors,
		Crew:    crew,
		Chips:   chips,
		Tech:    tech,
		VIPsMet: vipsMet,
		Gacha: BunkerGachaSave{
			Tickets:    max(0, raw.Gacha.Tickets),
			TotalRolls: max(0, raw.Gacha.TotalRolls),
			PitySr:     max(0, raw.Gacha.PitySr),
			PitySsr:    max(0, raw.Gacha.PitySsr),
		},
		VIPInvites:           max(0, raw.VIPInvites),
		ActiveVIPBuffUntil:   bunkerMax64(int64(0), raw.ActiveVIPBuffUntil),
		ActiveVIPBuffPct:     max(0, raw.ActiveVIPBuffPct),
		ClaimedMilestones:    claimedMilestones,
		LastCollectAt:        lastCollect,
		Era:                  era,
		StarCores:            max(0, raw.StarCores),
		TotalStarCoresEarned: max(0, raw.TotalStarCoresEarned),
		Relics:               relics,
		Expeditions:          exps,
		Streak: BunkerStreakSave{
			Current:       max(0, raw.Streak.Current),
			Best:          max(0, raw.Streak.Best),
			TotalCheckins: max(0, raw.Streak.TotalCheckins),
			LastDay:       raw.Streak.LastDay,
			MonthlyMedals: max(0, raw.Streak.MonthlyMedals),
		},
		Season: BunkerSeasonSave{
			MonthKey:         curMonth,
			XP:               seasonXP,
			ClaimedLevels:    claimedLevels,
			CompletedSeasons: completedSeasons,
		},
		Stats: BunkerStatsSave{
			LifetimePoints:  lifetime,
			TotalUpgrades:   max(0, raw.Stats.TotalUpgrades),
			ExpeditionsDone: max(0, raw.Stats.ExpeditionsDone),
			EventsTotal:     max(0, raw.Stats.EventsTotal),
			VIPsTotal:       max(0, raw.Stats.VIPsTotal),
		},
		ClaimedAchievements:   claimedAch,
		VIPAffinity:           vipAff,
		AdvisorVIPID:          raw.AdvisorVIPID,
		FeverUntil:            bunkerMax64(int64(0), raw.FeverUntil),
		FeverMultiplier:       feverMult,
		FeverDrillPending:     raw.FeverDrillPending && raw.FeverDrillExpiresAt > nowMs,
		FeverDrillExpiresAt:   bunkerMax64(int64(0), raw.FeverDrillExpiresAt),
		AlchemyCodex:          alchemyCodex,
		AlchemyCombos:         alchemyCombos,
		AlchemyBuffUntil:      bunkerMax64(int64(0), raw.AlchemyBuffUntil),
		AlchemyBuffPct:        max(0, raw.AlchemyBuffPct),
		ClaimedWonderTiers:    claimedWonder,
		NeighborLogs:          logs,
		CoreOverdriveRank:     overdriveRank,
		LastAirdropTokens:     bunkerMax64(int64(0), raw.LastAirdropTokens),
		AirdropBaselineInit:   raw.AirdropBaselineInit,
		ClaimedSiteMilestones: claimedSiteMs,
		WeeklySSRForgeCores:   weeklySSRForge,
		EconomyVersion:        max(0, raw.EconomyVersion),
		Materials:             mats,
		CrewShards:            crewShards,
		VIPCombatXP:           vipCombatXP,
		VIPRank:               vipRank,
		LastModelSyncTokens:   lastModelSync,
		SpeedupSeconds:        max(0, min(BunkerTokenSpeedupPoolCapSec, raw.SpeedupSeconds)),
		LastSpeedupTokens:     bunkerMax64(int64(0), raw.LastSpeedupTokens),
		SpeedupBaselineInit:   raw.SpeedupBaselineInit,
		V2MaterialsSeeded:     raw.V2MaterialsSeeded,
	}
}

// squishLegacyBunkerRecord performs a one-time non-punitive numeric compression (EconomyVersion -> 3)
// on pre-v3 saves so already-inflated hoards compress cleanly into the v3 long-term pacing economy
// while preserving 100% of player floors, eras, crew, stars, chips, tech, relics, starship, and achievements.
func squishLegacyBunkerRecord(rec *BunkerUserRecord) bool {
	if rec == nil || rec.Blob == nil || rec.Blob.Bunker == nil {
		return false
	}
	b := rec.Blob.Bunker
	changed := false
	if b.EconomyVersion < 3 {
		changed = true
		if rec.GamePoints > 6000 {
			excess := float64(rec.GamePoints - 6000)
			squished := int64(6000) + int64(math.Round(math.Sqrt(excess)*32.0))
			if squished > 40000 {
				squished = 40000
			}
			rec.GamePoints = squished
		}
		if b.StarCores > 15 {
			b.StarCores = min(40, 15+int(math.Round(float64(b.StarCores-15)*0.15)))
		}
		if b.TotalStarCoresEarned > 30 {
			b.TotalStarCoresEarned = max(b.StarCores, min(120, 30+int(math.Round(float64(b.TotalStarCoresEarned-30)*0.15))))
		}
		if b.Gacha.Tickets > 30 {
			b.Gacha.Tickets = min(60, 30+int(math.Round(float64(b.Gacha.Tickets-30)*0.20)))
		}
		if b.VIPInvites > 15 {
			b.VIPInvites = min(40, 15+int(math.Round(float64(b.VIPInvites-15)*0.20)))
		}
		if b.Stats.LifetimePoints > 8000 {
			b.Stats.LifetimePoints = 8000 + int64(math.Round(float64(b.Stats.LifetimePoints-8000)*0.12))
		}
		for _, ch := range b.Chips {
			if ch != nil && ch.Count > 50 {
				ch.Count = 50
			}
		}
		for _, cr := range b.Crew {
			if cr != nil && cr.Shards > 50 {
				cr.Shards = 50
			}
		}
	}
	if seedV4MaterialsIfNeeded(rec) {
		changed = true
	}
	if b.EconomyVersion < BunkerEconomyVersion {
		b.EconomyVersion = BunkerEconomyVersion
		changed = true
	}
	return changed
}

func normalizeBunkerUserBlob(raw *BunkerUserBlob, nowMs int64) *BunkerUserBlob {
	if raw == nil {
		raw = &BunkerUserBlob{}
	}
	if raw.Daily == nil {
		raw.Daily = map[string]*BunkerDailySave{}
	}
	if len(raw.UnlockedDecor) == 0 {
		raw.UnlockedDecor = []string{"orange_cat"}
	}
	eq := bunkerDefaultEquippedDecor()
	for k, v := range raw.EquippedDecor {
		eq[k] = v
	}
	raw.EquippedDecor = eq
	raw.Bunker = normalizeBunkerCoreState(raw.Bunker, nowMs)
	raw.Starship = normalizeStarshipCoreState(raw.Starship, nowMs)
	raw.Station = normalizeStationCoreState(raw.Station, time.UnixMilli(nowMs))
	raw.Colony = normalizeColonyCoreState(raw.Colony, time.UnixMilli(nowMs))
	raw.Galaxy = normalizeGalaxyCoreState(raw.Galaxy, raw.Colony, nowMs)
	if raw.BuildQueue == nil {
		raw.BuildQueue = []BuildJobSave{}
	}
	return raw
}

func ensureBunkerDaily(blob *BunkerUserBlob, day string) *BunkerDailySave {
	if blob.Daily == nil {
		blob.Daily = map[string]*BunkerDailySave{}
	}
	d := blob.Daily[day]
	if d == nil {
		d = &BunkerDailySave{NeighborHelps: []string{}}
		blob.Daily[day] = d
	}
	if d.NeighborHelps == nil {
		d.NeighborHelps = []string{}
	}
	// Keep at most the most recent 14 daily records to prevent unbounded JSONB growth.
	if len(blob.Daily) > 14 {
		keys := make([]string, 0, len(blob.Daily))
		for k := range blob.Daily {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, k := range keys[:len(keys)-14] {
			if k != day {
				delete(blob.Daily, k)
			}
		}
	}
	return d
}

func sanitizeBunkerDisplayName(name string, actorKey string, userID int64) string {
	trimmed := strings.TrimSpace(name)
	if userID > 0 {
		return GameDisplayName(trimmed, userID)
	}
	if trimmed != "" && !strings.Contains(trimmed, "@") {
		runes := []rune(trimmed)
		if len(runes) > 32 {
			runes = runes[:32]
		}
		return string(runes)
	}
	if strings.HasPrefix(actorKey, "g:") {
		suffix := strings.TrimPrefix(actorKey, "g:")
		if len(suffix) > 6 {
			suffix = suffix[:6]
		}
		return "堡主 " + suffix
	}
	return "玩家 " + actorKey
}

func parseBunkerUserIDFromKey(actorKey string) int64 {
	if strings.HasPrefix(actorKey, "u:") {
		if id, err := strconv.ParseInt(strings.TrimPrefix(actorKey, "u:"), 10, 64); err == nil && id > 0 {
			return id
		}
	}
	return 0
}

func formatBunkerLeaderboardUserID(actorKey string) any {
	if n, err := strconv.ParseInt(actorKey, 10, 64); err == nil && n > 0 {
		return n
	}
	return actorKey
}

func sliceContainsString(list []string, target string) bool {
	for _, s := range list {
		if s == target {
			return true
		}
	}
	return false
}

func sliceContainsInt(list []int, target int) bool {
	for _, v := range list {
		if v == target {
			return true
		}
	}
	return false
}

func computeBunkerMetrics(raw *BunkerCoreState, now time.Time, weekKey string, extra bunkerExtraCtx) (BunkerMetricsView, bunkerComputedBonuses) {
	nowMs := now.UnixMilli()
	bunker := normalizeBunkerCoreState(raw, nowMs)
	era := bunker.Era
	advisorID := ""
	if _, ok := bunkerFindVIP(bunker.AdvisorVIPID); ok {
		advisorID = bunker.AdvisorVIPID
	}
	chipEffectMult := 1.0
	if advisorID == "kmei" {
		chipEffectMult = 1.15
	}

	buildSpeedPct := bunkerBuildSpeedBonusPct(bunker)
	bunkerJobsByKey := map[string]*BuildJobView{}
	for _, bj := range extra.BuildQueue {
		if bj.Realm == "bunker" {
			v := toBuildJobView(bj, nowMs)
			bunkerJobsByKey[bj.Kind+":"+bj.TargetID] = &v
		}
	}

	techList := make([]BunkerTechView, 0, len(BunkerTechCatalog))
	for _, def := range BunkerTechCatalog {
		lv := bunker.Tech[def.ID]
		eff := "未研发"
		if lv > 0 {
			switch def.ID {
			case "drilling":
				eff = fmt.Sprintf("建造成本 -%d%%", lv*2)
			case "battery":
				eff = fmt.Sprintf("离线蓄能 +%dh", lv)
			case "compound":
				eff = fmt.Sprintf("全堡产出 +%d%%", lv*4)
			case "elevator":
				eff = fmt.Sprintf("岗位共鸣 +%d%%", lv*3)
			case "vip_magnet":
				eff = fmt.Sprintf("天团奖励 +%d%%", lv*5)
			case "gacha_luck":
				eff = fmt.Sprintf("高阶掉率 +%.1f%%", float64(lv)*0.6)
			}
		}
		nextBuildSec := 0
		if lv < def.MaxLevel {
			nextBuildSec = bunkerTechBuildDurationSec(lv+1, buildSpeedPct)
		}
		techList = append(techList, BunkerTechView{
			BunkerTechDef: def,
			Level:         lv,
			NextCost:      bunkerTechNextCost(def, lv),
			CurrentEffect: eff,
			ActiveJob:     bunkerJobsByKey["tech:"+def.ID],
			NextBuildSec:  nextBuildSec,
		})
	}

	relicList := make([]BunkerRelicView, 0, len(BunkerRelicCatalog))
	for _, def := range BunkerRelicCatalog {
		lv := bunker.Relics[def.ID]
		eff := "未激活"
		if lv > 0 {
			switch def.ID {
			case "relic_drill":
				eff = fmt.Sprintf("飞升初始 +%d 词元币，造价 -%d%%", lv*80, lv)
			case "relic_crit":
				eff = fmt.Sprintf("1.5x 暴击概率 %d%%", min(35, lv*2))
			case "relic_battery":
				eff = fmt.Sprintf("离线蓄能 +%.1fh", float64(lv)*1.5)
			case "relic_expedition":
				eff = fmt.Sprintf("耗时 -%d%%，奖励 +%d%%", lv*2, lv*5)
			case "relic_troupe":
				eff = fmt.Sprintf("天团收益 +%d%%", lv*6)
			case "relic_singularity":
				eff = fmt.Sprintf("全堡永久产速 +%d%%", lv*4)
			}
		}
		relicList = append(relicList, BunkerRelicView{
			BunkerRelicDef: def,
			Level:          lv,
			NextCost:       bunkerRelicNextCost(def, lv),
			CurrentEffect:  eff,
		})
	}

	relicDrillLv := bunker.Relics["relic_drill"]
	relicCritLv := bunker.Relics["relic_crit"]
	relicBatteryLv := bunker.Relics["relic_battery"]
	relicExpLv := bunker.Relics["relic_expedition"]
	relicTroupeLv := bunker.Relics["relic_troupe"]
	relicSingularityLv := bunker.Relics["relic_singularity"]

	drillingDiscount := float64(bunker.Tech["drilling"])*0.02 + float64(relicDrillLv)*0.01
	if advisorID == "cmei" {
		drillingDiscount += 0.05
	}
	if drillingDiscount > 0.36 {
		drillingDiscount = 0.36
	}
	eraCostMult := bunkerEraCostMultiplier(era)
	techOfflineHours := float64(bunker.Tech["battery"])*1.0 + float64(relicBatteryLv)*1.5
	if advisorID == "dafeiyu" {
		techOfflineHours += 4
	}
	techCompoundPct := bunker.Tech["compound"] * 4
	techResonancePct := bunker.Tech["elevator"] * 3
	techVIPPct := bunker.Tech["vip_magnet"]*5 + relicTroupeLv*6
	techGachaLuck := float64(bunker.Tech["gacha_luck"]) * 0.006
	critChancePct := min(35, relicCritLv*2)

	equippedMap := make(map[string][]BunkerChipEquipLoc)
	equippedSetIDs := map[string]map[string]struct{}{
		"cryo":        {},
		"slacker":     {},
		"singularity": {},
	}
	seenGlobalChips := make(map[string]struct{})
	globalChipPct := 0
	offlineHoursBonus := 0.0
	eventPointsBonus := 0
	if advisorID == "luna-lab" {
		eventPointsBonus = 2
	}
	overclockChipBonus := 0.0
	if advisorID == "gmei" {
		overclockChipBonus = 0.15
	}
	vipBonusPct := techVIPPct
	globalCrewResonanceBonus := techResonancePct

	for _, f := range BunkerFloorCatalog {
		if f.ID == "surface" {
			continue
		}
		fState := bunker.Floors[f.ID]
		if fState == nil || !fState.Unlocked {
			continue
		}
		maxSlots := bunkerSlotsForLevel(fState.Level)
		limit := min(len(fState.Chips), maxSlots)
		for slotIdx := 0; slotIdx < limit; slotIdx++ {
			cid := fState.Chips[slotIdx]
			cdef, ok := bunkerFindChip(cid)
			ownedRec := bunker.Chips[cid]
			if !ok || ownedRec == nil || ownedRec.Count <= 0 {
				continue
			}
			// Deduplicate global-scope chip passives by unique chip ID so slotting copies across 15 floors never explodes stats!
			if _, counted := seenGlobalChips[cid]; !counted {
				seenGlobalChips[cid] = struct{}{}
				lvl := max(1, min(BunkerChipMaxLevel, ownedRec.Level))
				scale := bunkerChipScaleForLevel(lvl) * chipEffectMult
				globalChipPct += int(math.Round(float64(cdef.GlobalPct) * scale))
				offlineHoursBonus += cdef.OfflineHoursBonus
				eventPointsBonus += cdef.EventPointsBonus
				overclockChipBonus += math.Round(cdef.OverclockBonus*scale*100) / 100
				vipBonusPct += int(math.Round(float64(cdef.VIPBonusPct) * scale))
				globalCrewResonanceBonus += int(math.Round(float64(cdef.CrewResonancePct) * scale))
				// V2 Chip Sub-Stats (Lv.5 / Lv.10) & UR Global Aura (Lv.15)
				subSpec := bunkerChipSubStatsForDef(cdef)
				if lvl >= 5 {
					critChancePct = min(35, critChancePct+subSpec.Sub1CritPct)
				}
				if lvl >= 10 {
					globalChipPct += subSpec.Sub2GlobalPct
					globalCrewResonanceBonus += subSpec.Sub2ResPct
					offlineHoursBonus += subSpec.Sub2OfflineH
				}
				if lvl >= BunkerChipMaxLevel {
					globalChipPct += 6 // UR cross-floor aura
				}
			}
			if setM, exists := equippedSetIDs[cdef.SetID]; exists {
				setM[cid] = struct{}{}
			}
			equippedMap[cid] = append(equippedMap[cid], BunkerChipEquipLoc{FloorID: f.ID, SlotIndex: slotIdx})
		}
	}

	chipSets := make([]BunkerChipSetView, 0, len(BunkerChipSetCatalog))
	for _, s := range BunkerChipSetCatalog {
		cnt := len(equippedSetIDs[s.ID])
		t2 := cnt >= 2
		t4 := cnt >= 4
		switch s.ID {
		case "cryo":
			if t2 {
				critChancePct = min(35, critChancePct+5)
				globalChipPct += 6
			}
			if t4 {
				critChancePct = min(35, critChancePct+5)
				globalChipPct += 8
			}
		case "slacker":
			if t2 {
				offlineHoursBonus += 3
				globalChipPct += 6
			}
			if t4 {
				offlineHoursBonus += 4
				eventPointsBonus += 2
			}
		case "singularity":
			if t2 {
				globalCrewResonanceBonus += 10
				globalChipPct += 8
			}
			if t4 {
				globalCrewResonanceBonus += 10
				globalChipPct += 10
			}
		}
		summary := s.Tier2Desc
		if t4 {
			summary = s.Tier4Desc
		}
		chipSets = append(chipSets, BunkerChipSetView{
			ID:            s.ID,
			Name:          s.Name,
			EquippedCount: cnt,
			Tier2Active:   t2,
			Tier4Active:   t4,
			BonusSummary:  summary,
		})
	}
	if globalCrewResonanceBonus > 100 {
		globalCrewResonanceBonus = 100
	}
	if vipBonusPct > 100 {
		vipBonusPct = 100
	}
	if overclockChipBonus > 0.15 {
		overclockChipBonus = 0.15
	}
	if globalChipPct > 80 {
		globalChipPct = 80
	}

	// Precompute synergy-shared resonance: when two synergy partners share a floor and at least one
	// matches their specialty floor, both gain full resonance so pairing synergies never penalizes stats.
	synergySharedResonance := make(map[string]bool)
	for _, syn := range BunkerCrewSynergyCatalog {
		r1 := bunker.Crew[syn.CrewIDs[0]]
		r2 := bunker.Crew[syn.CrewIDs[1]]
		if r1 == nil || r2 == nil || r1.AssignedFloor == "" || r1.AssignedFloor != r2.AssignedFloor {
			continue
		}
		fl := bunker.Floors[r1.AssignedFloor]
		if fl == nil || !fl.Unlocked {
			continue
		}
		d1, ok1 := bunkerFindCrew(syn.CrewIDs[0])
		d2, ok2 := bunkerFindCrew(syn.CrewIDs[1])
		if !ok1 || !ok2 {
			continue
		}
		match1 := r1.AssignedFloor == d1.SpecialtyFloor || d1.ID == "star_admiral"
		match2 := r2.AssignedFloor == d2.SpecialtyFloor || d2.ID == "star_admiral"
		if match1 || match2 {
			synergySharedResonance[d1.ID] = true
			synergySharedResonance[d2.ID] = true
		}
	}

	busyCrew := make(map[string]struct{}, len(bunker.Expeditions))
	for _, e := range bunker.Expeditions {
		busyCrew[e.CrewID] = struct{}{}
	}
	crewPassiveGlobalPct := 0
	crewPassiveM1Pct := 0
	crewList := make([]BunkerCrewView, 0, len(BunkerCrewCatalog))
	crewByID := make(map[string]BunkerCrewView, len(BunkerCrewCatalog))
	for _, def := range BunkerCrewCatalog {
		rec := bunker.Crew[def.ID]
		owned := rec != nil
		stars := 0
		level := 0
		levelCap := bunkerCrewLevelCap(1)
		shards := max(0, bunker.CrewShards[def.ID])
		assignedFloor := ""
		if owned {
			stars = max(1, min(BunkerCrewMaxStars, rec.Stars))
			levelCap = bunkerCrewLevelCap(stars)
			level = max(1, min(BunkerCrewMaxLevel, rec.Level))
			shards = max(0, rec.Shards)
			if rec.AssignedFloor != "" && bunker.Floors[rec.AssignedFloor] != nil && bunker.Floors[rec.AssignedFloor].Unlocked {
				assignedFloor = rec.AssignedFloor
			}
		}
		synthReq := bunkerCrewSynthShards(def.Rarity)
		resonating := assignedFloor != "" && (assignedFloor == def.SpecialtyFloor || def.ID == "star_admiral" || synergySharedResonance[def.ID])
		powerPct := def.SpecialtyBonus
		if owned {
			starMult := 1.0 + float64(stars-1)*0.18
			if stars >= 5 {
				starMult += 0.15 // 5* rarity promotion leap
			}
			if stars >= 6 {
				starMult += 0.25 // 6* EX awakening leap
			}
			levelMult := bunkerCrewLevelMult(level)
			resMult := 0.60
			if resonating {
				resMult = 1.0 + float64(globalCrewResonanceBonus)/100.0
			}
			powerPct = int(math.Round(float64(def.SpecialtyBonus) * starMult * levelMult * resMult))
		}
		var nextStar *int
		nextStarReq := bunkerCrewNextStarReq(stars)
		if owned && nextStarReq != nil {
			v := nextStarReq.Shards
			nextStar = &v
		}
		var nextTrainReq *CrewTrainReqView
		canTrain := false
		levelLockedByStar := false
		if owned {
			nextTrainReq = bunkerCrewNextTrainReq(level, stars)
			levelLockedByStar = level >= levelCap && level < BunkerCrewMaxLevel
			if nextTrainReq != nil {
				canTrain = extra.GamePoints >= nextTrainReq.Points &&
					extra.StarDust >= nextTrainReq.StarDust &&
					extra.OrbitAlloy >= nextTrainReq.OrbitAlloy &&
					extra.Helium3 >= nextTrainReq.Helium3
			}
		}
		p2Spec := bunkerCrewPassive2Map[def.ID]
		p2Unlocked := owned && stars >= 3
		if p2Unlocked {
			crewPassiveGlobalPct += p2Spec.GlobalYield
			crewPassiveM1Pct += p2Spec.M1BonusPct
			critChancePct = min(35, critChancePct+p2Spec.CritPct)
			offlineHoursBonus += p2Spec.OfflineHours
		}
		_, onExp := busyCrew[def.ID]
		cv := BunkerCrewView{
			BunkerCrewDef:     def,
			Owned:             owned,
			Stars:             stars,
			Level:             level,
			LevelCap:          levelCap,
			Shards:            shards,
			SynthShards:       synthReq,
			CanSynthesize:     !owned && shards >= synthReq,
			NextStarShards:    nextStar,
			NextStarReq:       nextStarReq,
			NextTrainReq:      nextTrainReq,
			CanTrain:          canTrain,
			LevelLockedByStar: levelLockedByStar,
			Grade:             bunkerCrewGradeForStars(stars),
			EffectiveRarity:   bunkerCrewEffectiveRarity(def.Rarity, stars),
			Passive2Unlocked:  p2Unlocked,
			Passive2Label:     p2Spec.Label,
			Passive2LabelEn:   p2Spec.LabelEn,
			CrossBaseUnlocked: owned && stars >= 4,
			Awakened:          owned && stars >= 6,
			AssignedFloor:     assignedFloor,
			Resonating:        resonating,
			PowerPct:          powerPct,
			OnExpedition:      onExp,
		}
		crewList = append(crewList, cv)
		crewByID[def.ID] = cv
	}
	awakenedAuraPct := bunkerAwakenedCrewAuraPct(bunker)

	chipList := make([]BunkerChipView, 0, len(BunkerChipCatalog))
	for _, def := range BunkerChipCatalog {
		rec := bunker.Chips[def.ID]
		owned := rec != nil && rec.Count > 0
		lv := 1
		cnt := 0
		var upCost *int64
		var upReq *ChipUpgradeReqView
		if owned {
			cnt = rec.Count
			lv = max(1, min(BunkerChipMaxLevel, rec.Level))
			upReq = bunkerChipNextUpgradeReq(lv)
			if upReq != nil {
				c := upReq.Dust
				upCost = &c
			}
		}
		subSpec := bunkerChipSubStatsForDef(def)
		eqOn := equippedMap[def.ID]
		if eqOn == nil {
			eqOn = []BunkerChipEquipLoc{}
		}
		chipList = append(chipList, BunkerChipView{
			BunkerChipDef:    def,
			Owned:            owned,
			Count:            cnt,
			Level:            lv,
			MaxLevel:         BunkerChipMaxLevel,
			Grade:            bunkerChipGrade(def.Rarity, lv),
			IsUR:             owned && lv >= BunkerChipMaxLevel,
			UpgradeCost:      upCost,
			NextUpgradeReq:   upReq,
			SubStat1:         subSpec.Sub1Label,
			SubStat1En:       subSpec.Sub1LabelEn,
			SubStat1Unlocked: owned && lv >= 5,
			SubStat2:         subSpec.Sub2Label,
			SubStat2En:       subSpec.Sub2LabelEn,
			SubStat2Unlocked: owned && lv >= 10,
			DismantleDust:    bunkerChipDismantleDust(def.Rarity),
			EquippedOn:       eqOn,
		})
	}

	vipM1RankBonusPct := 0
	vips := make([]BunkerVIPView, 0, len(BunkerAISquadCatalog))
	for _, def := range BunkerAISquadCatalog {
		metCount := max(0, bunker.VIPsMet[def.ID])
		affXP := max(0, bunker.VIPAffinity[def.ID]) + metCount*10
		lv, nextXP := bunkerAffinityProgressForXP(affXP)
		rank := max(0, min(BunkerVIPMaxRank, bunker.VIPRank[def.ID]))
		combatXP := max(0, bunker.VIPCombatXP[def.ID])
		cLv, cCurXP, cNextXP, atCap := bunkerVIPCombatLevelFromXP(combatXP, rank)
		rankTitle, rankTitleEn := bunkerVIPRankTitle(rank)
		btReq := bunkerVIPBreakthroughReq(rank)
		canBT := atCap && btReq != nil &&
			bunker.Materials.ComputeBeacons >= btReq.ComputeBeacons &&
			bunker.Materials.XenoGenes >= btReq.XenoGenes &&
			bunker.StarCores >= btReq.StarCores
		vipM1RankBonusPct += rank * 3
		vips = append(vips, BunkerVIPView{
			BunkerAISquadDef: def,
			MetCount:         metCount,
			Met:              metCount > 0 || affXP > 0 || combatXP > 0,
			AffinityXP:       affXP,
			AffinityLevel:    lv,
			NextAffinityXP:   nextXP,
			CanSignAdvisor:   lv >= 3,
			IsAdvisor:        advisorID == def.ID,
			CombatXP:         combatXP,
			CombatLevel:      cLv,
			CombatLevelCap:   bunkerVIPCombatLevelCap(rank),
			CombatLevelXP:    cCurXP,
			CombatNextXP:     cNextXP,
			Rank:             rank,
			RankTitle:        rankTitle,
			RankTitleEn:      rankTitleEn,
			AtRankCap:        atCap,
			BreakthroughReq:  btReq,
			CanBreakthrough:  canBT,
		})
	}

	floorSynergyPct := map[string]int{}
	synergies := make([]BunkerSynergyView, 0, len(BunkerCrewSynergyCatalog))
	for _, syn := range BunkerCrewSynergyCatalog {
		c1 := crewByID[syn.CrewIDs[0]]
		c2 := crewByID[syn.CrewIDs[1]]
		sameFloor := c1.Owned && c2.Owned && c1.AssignedFloor != "" && c1.AssignedFloor == c2.AssignedFloor
		activeFloor := ""
		if sameFloor {
			activeFloor = c1.AssignedFloor
			synBonus := syn.BonusPct
			if c1.Stars >= 5 || c2.Stars >= 5 {
				synBonus *= 2 // 5* Rarity Promotion doubles crew synergy bonus!
			}
			floorSynergyPct[activeFloor] += synBonus
			if syn.ID == "syn_tea_code" {
				eventPointsBonus += 1
			}
		}
		name1 := c1.Name
		if name1 == "" {
			name1 = syn.CrewIDs[0]
		}
		name2 := c2.Name
		if name2 == "" {
			name2 = syn.CrewIDs[1]
		}
		synergies = append(synergies, BunkerSynergyView{
			ID:          syn.ID,
			Name:        syn.Name,
			CrewIDs:     syn.CrewIDs,
			CrewNames:   [2]string{name1, name2},
			BonusPct:    syn.BonusPct,
			Desc:        syn.Desc,
			Banter:      syn.Banter,
			ActiveFloor: activeFloor,
			Active:      sameFloor,
		})
	}

	crewCollected := 0
	for _, c := range crewList {
		if c.Owned {
			crewCollected++
		}
	}
	chipsCollected := 0
	for _, c := range chipList {
		if c.Owned {
			chipsCollected++
		}
	}
	vipsMet := 0
	affinityBonusPct := 0
	for _, v := range vips {
		if v.Met {
			vipsMet++
		}
		if v.AffinityLevel > 1 {
			affinityBonusPct += v.AffinityLevel - 1
		}
	}
	codexSetBonuses := 0
	if crewCollected == len(BunkerCrewCatalog) {
		codexSetBonuses += 8
	}
	if chipsCollected == len(BunkerChipCatalog) {
		codexSetBonuses += 8
	}
	if vipsMet == len(BunkerAISquadCatalog) {
		codexSetBonuses += 10
	}

	alchemyRecipes := make([]BunkerAlchemyRecipeView, 0, len(BunkerAlchemyRecipeCatalog))
	alchemyDiscovered := 0
	for _, r := range BunkerAlchemyRecipeCatalog {
		cnt := max(0, bunker.AlchemyCodex[r.ID])
		disc := cnt > 0
		if disc {
			alchemyDiscovered++
		}
		alchemyRecipes = append(alchemyRecipes, BunkerAlchemyRecipeView{
			BunkerAlchemyRecipeDef: r,
			Count:                  cnt,
			Discovered:             disc,
		})
	}
	alchemyCodexPct := alchemyDiscovered
	activeAlchemyBuffPct := 0
	activeAlchemyBuffUntil := int64(0)
	if bunker.AlchemyBuffUntil > nowMs {
		activeAlchemyBuffPct = min(30, bunker.AlchemyBuffPct)
		activeAlchemyBuffUntil = bunker.AlchemyBuffUntil
	}

	wonderProgress := bunkerMax64(int64(0), extra.WonderProgress)
	myWonderContributed := bunkerMax64(int64(0), extra.MyWonderContributed)
	claimedWonder := bunker.ClaimedWonderTiers[weekKey]
	wonderYieldPct := 0
	wonderTiers := make([]BunkerWonderTierView, 0, len(BunkerWonderTierCatalog))
	for _, wt := range BunkerWonderTierCatalog {
		reached := wonderProgress >= wt.Target
		contribMet := myWonderContributed >= wt.MinContrib
		if reached && wt.YieldPct > wonderYieldPct {
			wonderYieldPct = wt.YieldPct
		}
		claimed := sliceContainsInt(claimedWonder, wt.Tier)
		wonderTiers = append(wonderTiers, BunkerWonderTierView{
			Tier:          wt.Tier,
			Target:        wt.Target,
			MinContrib:    wt.MinContrib,
			RewardSummary: wt.RewardSummary,
			Reached:       reached,
			ContribMet:    contribMet,
			Claimed:       claimed,
			Claimable:     reached && contribMet && !claimed,
		})
	}

	advisorYieldPct := 0
	switch advisorID {
	case "gmei":
		advisorYieldPct = 10
	case "hajimi", "cmei", "doubao", "kmei":
		advisorYieldPct = 8
	case "luna-lab":
		advisorYieldPct = 6
	}
	nightOwlActive := bunkerIsShanghaiNightOwl(now)
	nightOwlPct := 0
	if nightOwlActive {
		nightOwlPct = 10
	}

	alchemyMasterActive := alchemyDiscovered >= len(BunkerAlchemyRecipeCatalog)
	alchemyMasterPct := 0
	maxDailyAlchemy := BunkerMaxDailyAlchemy
	if alchemyMasterActive {
		alchemyMasterPct = 6
		maxDailyAlchemy = BunkerMaxDailyAlchemy + 1
	}

	overdriveYieldPct := bunker.CoreOverdriveRank * 2
	overdriveProsperity := bunker.CoreOverdriveRank * 80

	achievementBonusPct := len(bunker.ClaimedAchievements)
	medalBonusPct := bunker.Streak.MonthlyMedals*3 + bunker.Season.CompletedSeasons*5
	starCoreBonusPct := bunkerStarCoreBonusPct(bunker.StarCores) + relicSingularityLv*4
	permanentBonusPct := (crewCollected + chipsCollected + vipsMet) +
		codexSetBonuses +
		achievementBonusPct +
		medalBonusPct +
		starCoreBonusPct +
		alchemyCodexPct +
		alchemyMasterPct +
		affinityBonusPct +
		overdriveYieldPct

	activeVIPBuffPct := 0
	activeVIPBuffUntil := int64(0)
	if bunker.ActiveVIPBuffUntil > nowMs {
		activeVIPBuffPct = min(30, bunker.ActiveVIPBuffPct)
		activeVIPBuffUntil = bunker.ActiveVIPBuffUntil
	}
	feverActive := bunker.FeverUntil > nowMs
	feverMult := 1.0
	feverUntil := int64(0)
	feverRemSec := int64(0)
	if feverActive {
		feverMult = bunker.FeverMultiplier
		if feverMult < 1.15 {
			feverMult = 1.15
		}
		if feverMult > 1.60 {
			feverMult = 1.60
		}
		feverUntil = bunker.FeverUntil
		feverRemSec = bunkerMax64(int64(0), int64(math.Ceil(float64(bunker.FeverUntil-nowMs)/1000.0)))
	}

	ocChipBonusRounded := math.Round(overclockChipBonus*100) / 100
	ocTierIdx, ocBadge, ocBaseMult, ocTotalMult, ocNextTokens, ocNextBadge, ocProgPct := bunkerComputeOverclock(extra.PersonalWeeklyTokens, ocChipBonusRounded)
	overclockView := BunkerOverclockView{
		PersonalTokens:  bunkerMax64(int64(0), extra.PersonalWeeklyTokens),
		TierIndex:       ocTierIdx,
		BadgeTitle:      ocBadge,
		Multiplier:      ocBaseMult,
		ChipBonus:       ocChipBonusRounded,
		TotalMultiplier: ocTotalMult,
		NextTierTokens:  ocNextTokens,
		NextBadgeTitle:  ocNextBadge,
		ProgressPct:     ocProgPct,
	}

	activeModels := bunkerDeduplicateActiveModelsByVIP(extra.ActiveModels, 5)
	modelHubBonusPct := crewPassiveM1Pct + vipM1RankBonusPct
	for i, am := range activeModels {
		if i < 5 {
			modelHubBonusPct += 5
			if am.ActiveNow {
				modelHubBonusPct += 5
			}
		}
	}

	reqCapstoneFloorID, reqCapstoneCode, reqUnderground := bunkerEraCapstoneSpec(era)
	unlockedCount := 0
	unlockedUnderground := 0
	totalLevel := 0
	totalUndergroundLevel := 0
	b10Level := 0
	curCapstoneLevel := 0
	baseHourlyYield := int64(0)
	preOverclockHourlyYield := int64(0)
	hourlyYield := int64(0)
	deepestCode := "B1"
	globalRawBonusPct := globalChipPct + techCompoundPct + permanentBonusPct + crewPassiveGlobalPct + awakenedAuraPct + activeVIPBuffPct + activeAlchemyBuffPct + advisorYieldPct + wonderYieldPct + nightOwlPct + extra.StarshipBunkerBonusPct + extra.StationBunkerBonusPct + extra.ColonyBunkerBonusPct
	globalEffectiveBonusPct := bunkerSoftCapYieldBonusPct(globalRawBonusPct)

	floors := make([]BunkerFloorView, 0, len(BunkerFloorCatalog))
	for floorIdx, def := range BunkerFloorCatalog {
		eraLocked := bunkerFloorMinEra(def) > era
		cur := bunker.Floors[def.ID]
		unlocked := !eraLocked && cur != nil && cur.Unlocked
		maxLv := bunkerFloorMaxLevelForEra(def.MaxLevel, era)
		lv := 0
		if unlocked {
			lv = max(1, min(maxLv, cur.Level))
		}
		crewSlots := 0
		chipSlots := 0
		if unlocked && def.ID != "surface" {
			crewSlots = bunkerSlotsForLevel(lv)
			chipSlots = bunkerSlotsForLevel(lv)
		}
		assignedCrewIDs := []string{}
		crewPct := 0
		for _, c := range crewList {
			if c.AssignedFloor == def.ID {
				assignedCrewIDs = append(assignedCrewIDs, c.ID)
				crewPct += c.PowerPct
			}
		}
		crewPct += floorSynergyPct[def.ID]

		equippedChips := []string{}
		if unlocked && def.ID != "surface" && cur != nil {
			lim := min(len(cur.Chips), chipSlots)
			equippedChips = append(equippedChips, cur.Chips[:lim]...)
		}
		milestoneMult := 1.0
		var nextMs *BunkerNextMilestone
		if unlocked {
			milestoneMult = bunkerFloorMilestoneMultiplier(lv)
			nextMs = bunkerNextFloorMilestone(lv, maxLv)
		}

		effectiveYield := int64(0)
		if unlocked {
			unlockedCount++
			if bunkerIsDiggableStratum(def) {
				unlockedUnderground++
				totalUndergroundLevel += lv
				deepestCode = def.Code
			}
			if def.ID == "b10" {
				b10Level = lv
			}
			if def.ID == reqCapstoneFloorID {
				curCapstoneLevel = lv
			}
			totalLevel += lv
			floorBase := int64(math.Round(float64(lv*def.YieldPerLevel) * milestoneMult))
			baseHourlyYield += floorBase
			localChipPct := 0
			for _, cid := range equippedChips {
				cdef, ok := bunkerFindChip(cid)
				rec := bunker.Chips[cid]
				if !ok || rec == nil {
					continue
				}
				localChipPct += int(math.Round(float64(cdef.FloorPct) * bunkerChipScaleForLevel(rec.Level) * chipEffectMult))
				if rec.Level >= 5 {
					localChipPct += bunkerChipSubStatsForDef(cdef).Sub1FloorPct
				}
			}
			liveModelPct := 0
			if def.IsModelHub {
				liveModelPct = modelHubBonusPct
			}
			floorRawPct := crewPct + localChipPct + liveModelPct + globalRawBonusPct
			floorEffPct := bunkerSoftCapYieldBonusPct(floorRawPct)
			totalMult := 1.0 + float64(floorEffPct)/100.0
			preOC := int64(math.Round(float64(floorBase) * totalMult * feverMult))
			if preOC < floorBase {
				preOC = floorBase
			}
			preOverclockHourlyYield += preOC
			eff := int64(math.Round(float64(preOC) * ocTotalMult))
			if eff < preOC {
				eff = preOC
			}
			effectiveYield = eff
			hourlyYield += eff
		}

		var nextUpCost *int64
		if unlocked && lv < maxLv {
			rawCost := bunkerFloorUpgradeCostForLevel(def, lv)
			c := bunkerMax64(int64(10), int64(math.Round(float64(rawCost)*eraCostMult*(1.0-drillingDiscount))))
			nextUpCost = &c
		}
		discUnlock := int64(0)
		if def.UnlockCost > 0 {
			discUnlock = bunkerMax64(int64(10), int64(math.Round(float64(def.UnlockCost)*eraCostMult*(1.0-drillingDiscount))))
		}
		tierName := "未开挖岩层"
		if eraLocked {
			tierName = fmt.Sprintf("纪元 %d 飞升解锁", bunkerFloorMinEra(def))
		} else if unlocked && len(def.TierNames) > 0 {
			tierName = def.TierNames[min(len(def.TierNames)-1, lv-1)]
		}
		activeJob := bunkerJobsByKey["upgrade:"+def.ID]
		if activeJob == nil {
			activeJob = bunkerJobsByKey["unlock:"+def.ID]
		}
		nextBuildSec := 0
		if !unlocked && !eraLocked {
			nextBuildSec = bunkerFloorBuildDurationSec(floorIdx, 1, true, buildSpeedPct)
		} else if unlocked && lv < maxLv {
			nextBuildSec = bunkerFloorBuildDurationSec(floorIdx, lv+1, false, buildSpeedPct)
		}
		defCopy := def
		defCopy.MaxLevel = maxLv
		defCopy.MinEra = bunkerFloorMinEra(def)
		floors = append(floors, BunkerFloorView{
			BunkerFloorDef:       defCopy,
			Unlocked:             unlocked,
			EraLocked:            eraLocked,
			Level:                lv,
			MilestoneMult:        milestoneMult,
			NextMilestone:        nextMs,
			DiscountedUnlockCost: discUnlock,
			TierName:             tierName,
			NextUpgradeCost:      nextUpCost,
			CrewSlots:            crewSlots,
			ChipSlots:            chipSlots,
			AssignedCrewIDs:      assignedCrewIDs,
			EquippedChipIDs:      equippedChips,
			EffectiveYield:       effectiveYield,
			ActiveJob:            activeJob,
			NextBuildSec:         nextBuildSec,
		})
	}

	starSum := 0
	for _, c := range crewList {
		starSum += c.Stars
	}
	techSum := 0
	for _, t := range techList {
		techSum += t.Level
	}
	prosperity := unlockedCount*40 + totalLevel*35 + starSum*25 + chipsCollected*20 + vipsMet*30 + techSum*20 + overdriveProsperity
	offlineCapHours := math.Min(48.0, math.Round((8.0+offlineHoursBonus+techOfflineHours+extra.StationOfflineBonusHours+extra.ColonyOfflineBonusHours)*10.0)/10.0)
	elapsedHours := math.Max(0, math.Min(offlineCapHours, float64(nowMs-bunker.LastCollectAt)/3600000.0))
	pendingCollect := bunkerMax64(int64(0), int64(math.Floor(elapsedHours*float64(hourlyYield))))

	// Strict 4-condition ascension gate scaled dynamically per Era (Era 1: B1..B10, Era 2: B1..B12, Era 3: B1..B13, Era 4: B1..B14, Era 5+: B1..B15).
	reqCapstoneLevel := bunkerFloorMaxLevelForEra(10, era)
	reqTotalUndergroundLevel := int(math.Round(float64(reqUnderground*reqCapstoneLevel) * 0.70))
	reqProsperity := 2800 + (era-1)*1800
	canAscend := unlockedUnderground >= reqUnderground &&
		curCapstoneLevel >= reqCapstoneLevel &&
		totalUndergroundLevel >= reqTotalUndergroundLevel &&
		prosperity >= reqProsperity
	ascendRewardCores := 0
	if canAscend {
		// Meaningful steady star core yield scaled to Era & depth without flooding relics.
		depthBonus := max(0, (totalUndergroundLevel-reqTotalUndergroundLevel)/15)
		ascendRewardCores = max(3, 2+era+depthBonus+bunker.CoreOverdriveRank/5)
	}
	eraTitle := BunkerEraTitles[min(len(BunkerEraTitles)-1, era-1)]
	nextEraTitle := BunkerEraTitles[min(len(BunkerEraTitles)-1, era)]
	nextEraNewFloors := bunkerNextEraUnlockLabels(era)

	// B10 Endgame Core Overdrive view
	overdriveUnlocked := unlockedUnderground >= 10 && b10Level >= 10
	var overdriveNextCost *int64
	if bunker.CoreOverdriveRank < BunkerCoreOverdriveMaxRank {
		c := bunkerCoreOverdriveCost(bunker.CoreOverdriveRank)
		overdriveNextCost = &c
	}
	overdriveBadge := "未启动"
	if bunker.CoreOverdriveRank > 0 {
		overdriveBadge = fmt.Sprintf("超频阶位 +%d", bunker.CoreOverdriveRank)
	}
	coreOverdriveView := BunkerCoreOverdriveView{
		Rank:            bunker.CoreOverdriveRank,
		MaxRank:         BunkerCoreOverdriveMaxRank,
		Unlocked:        overdriveUnlocked,
		UnlockHint:      "开挖全部 10 层并将 B10 升至 Lv.10 后激活终局调谐",
		NextCost:        overdriveNextCost,
		YieldBonusPct:   overdriveYieldPct,
		ProsperityBonus: overdriveProsperity,
		BadgeTitle:      overdriveBadge,
	}

	// Real Sub2API Token Supply Airdrop calculation
	lifetimeTokens := bunkerMax64(int64(0), extra.PersonalLifetimeTokens)
	remainingDailyCrates := max(0, BunkerAirdropMaxDailyCrates-extra.AirdropClaimsToday)
	var pendingTokens int64
	if !bunker.AirdropBaselineInit {
		// Welcome crates for existing Sub2API users (capped at 2 crates on first claim, then tracks incremental delta)
		pendingTokens = min(lifetimeTokens, BunkerAirdropTokensPerCrate*2)
	} else if lifetimeTokens > bunker.LastAirdropTokens {
		pendingTokens = lifetimeTokens - bunker.LastAirdropTokens
	}
	rawCrates := int(pendingTokens / BunkerAirdropTokensPerCrate)
	claimableCrates := min(remainingDailyCrates, rawCrates)
	remTokens := pendingTokens % BunkerAirdropTokensPerCrate
	nextCratePct := 0
	if claimableCrates > 0 {
		nextCratePct = 100
	} else if remainingDailyCrates > 0 {
		nextCratePct = max(0, min(99, int(math.Round(float64(remTokens)/float64(BunkerAirdropTokensPerCrate)*100.0))))
	}
	tokenAirdropView := BunkerTokenAirdropView{
		LifetimeTokens:  lifetimeTokens,
		TokensPerCrate:  BunkerAirdropTokensPerCrate,
		PendingTokens:   pendingTokens,
		ClaimableCrates: claimableCrates,
		ClaimedToday:    extra.AirdropClaimsToday,
		MaxDailyCrates:  BunkerAirdropMaxDailyCrates,
		PointsPerCrate:  BunkerAirdropPointsPerCrate,
		NextCratePct:    nextCratePct,
		Ready:           claimableCrates > 0,
	}

	seasonLevel := min(BunkerSeasonMaxLevel, bunker.Season.XP/BunkerSeasonXPPerLevel)
	seasonCurXP := bunker.Season.XP % BunkerSeasonXPPerLevel
	if seasonLevel >= BunkerSeasonMaxLevel {
		seasonCurXP = BunkerSeasonXPPerLevel
	}
	seasonRewards := make([]BunkerSeasonRewardView, 0, BunkerSeasonMaxLevel)
	claimableSeason := 0
	for lv := 1; lv <= BunkerSeasonMaxLevel; lv++ {
		rw := bunkerSeasonRewardForLevel(lv)
		unl := seasonLevel >= lv
		clm := sliceContainsInt(bunker.Season.ClaimedLevels, lv)
		claimable := unl && !clm
		if claimable {
			claimableSeason++
		}
		seasonRewards = append(seasonRewards, BunkerSeasonRewardView{
			BunkerSeasonReward: rw,
			Unlocked:           unl,
			Claimed:            clm,
			Claimable:          claimable,
		})
	}

	metricValues := map[string]int64{
		"unlockedUnderground": int64(unlockedUnderground),
		"totalUpgrades":       int64(bunker.Stats.TotalUpgrades),
		"lifetimePoints":      bunker.Stats.LifetimePoints,
		"crewCollected":       int64(crewCollected),
		"expeditionsDone":     int64(bunker.Stats.ExpeditionsDone),
		"chipsCollected":      int64(chipsCollected),
		"vipsMet":             int64(vipsMet),
		"totalCheckins":       int64(bunker.Streak.TotalCheckins),
		"era":                 int64(era),
	}
	achievements := make([]BunkerAchievementView, 0, len(BunkerAchievementCatalog))
	claimableAch := 0
	for _, def := range BunkerAchievementCatalog {
		rawProg := bunkerMax64(int64(0), metricValues[def.Metric])
		claimed := sliceContainsString(bunker.ClaimedAchievements, def.ID)
		completed := rawProg >= def.Target
		claimable := completed && !claimed
		if claimable {
			claimableAch++
		}
		achievements = append(achievements, BunkerAchievementView{
			BunkerAchievementDef: def,
			Progress:             min(def.Target, rawProg),
			RawProgress:          rawProg,
			Completed:            completed,
			Claimed:              claimed,
			Claimable:            claimable,
		})
	}

	maxExpSlots := 2
	if relicExpLv >= 4 {
		maxExpSlots = 3
	}
	opsSpeedPct := min(40, bunkerBuildSpeedBonusPct(bunker)+extra.GalaxyOpsSpeedPct)
	expDurMult := 1.0 - float64(relicExpLv)*0.02 - float64(opsSpeedPct)/100.0
	if advisorID == "xiaoman" {
		expDurMult *= 0.85
	}
	if expDurMult < 0.45 {
		expDurMult = 0.45
	}
	expRewMult := 1.0 + float64(relicExpLv)*0.05
	if advisorID == "xiaoman" {
		expRewMult += 0.12
	}

	activeExps := make([]BunkerActiveExpeditionView, 0, len(bunker.Expeditions))
	readyExpCount := 0
	for _, e := range bunker.Expeditions {
		mDef, ok := bunkerFindExpedition(e.MissionID)
		if !ok {
			mDef = BunkerExpeditionCatalog[0]
		}
		crewName := e.CrewID
		if cDef, ok := bunkerFindCrew(e.CrewID); ok {
			crewName = cDef.Name
		}
		remSec := bunkerMax64(int64(0), int64(math.Ceil(float64(e.EndsAt-nowMs)/1000.0)))
		ready := remSec <= 0
		if ready {
			readyExpCount++
		}
		totalMs := e.EndsAt - e.StartedAt
		pct := 100
		if !ready && totalMs > 0 {
			pct = int(math.Round(float64(nowMs-e.StartedAt) * 100.0 / float64(totalMs)))
			if pct < 0 {
				pct = 0
			}
			if pct > 100 {
				pct = 100
			}
		}
		activeExps = append(activeExps, BunkerActiveExpeditionView{
			ID:           e.ID,
			MissionID:    e.MissionID,
			MissionName:  mDef.Name,
			CrewID:       e.CrewID,
			CrewName:     crewName,
			StartedAt:    e.StartedAt,
			EndsAt:       e.EndsAt,
			RemainingSec: remSec,
			ProgressPct:  pct,
			FreeFinish:   remSec > 0 && remSec <= int64(BunkerFreeFinishThresholdSec),
			Ready:        ready,
		})
	}
	expCatalogView := make([]BunkerExpeditionCatalogItemView, 0, len(BunkerExpeditionCatalog))
	for _, m := range BunkerExpeditionCatalog {
		expCatalogView = append(expCatalogView, BunkerExpeditionCatalogItemView{
			BunkerExpeditionDef:  m,
			EffectiveDurationSec: max(60, int(math.Round(float64(m.DurationSec)*expDurMult))),
			EffectivePoints:      int64(math.Round(float64(m.Points) * expRewMult)),
		})
	}

	claimedMs := bunker.ClaimedMilestones[weekKey]
	if claimedMs == nil {
		claimedMs = []string{}
	}
	helpedTargets := extra.HelpedTargetsToday
	if helpedTargets == nil {
		helpedTargets = []string{}
	}
	var stressNextCost *int64
	if extra.StressTestsToday < BunkerMaxDailyStressTests {
		c := bunkerStressTestCosts[extra.StressTestsToday]
		stressNextCost = &c
	}
	alchemyNextCost := bunkerAlchemyCosts[len(bunkerAlchemyCosts)-1]
	if alchemyMasterActive && extra.AlchemyToday <= 1 {
		alchemyNextCost = 0
	} else if extra.AlchemyToday < len(bunkerAlchemyCosts) {
		alchemyNextCost = bunkerAlchemyCosts[extra.AlchemyToday]
	}

	triedCombosCopy := make(map[string]string, len(bunker.AlchemyCombos))
	for k, v := range bunker.AlchemyCombos {
		triedCombosCopy[k] = v
	}

	ssrPityCap := BunkerGachaSSRPityCap
	if advisorID == "hajimi" {
		ssrPityCap = BunkerGachaHajimiSSRPityCap
	}
	socialMult := 1.0
	if advisorID == "doubao" {
		socialMult = 1.25
	}
	seasonXPMult := 1.0
	if advisorID == "kmei" {
		seasonXPMult = 1.15
	}
	collectFlatBonus := int64(0)
	if advisorID == "dafeiyu" {
		collectFlatBonus = 8
	}
	var nextExchCost *int64
	if extra.TicketExchangesToday < BunkerTicketExchangeDailyCap {
		c := bunkerTicketExchangeCosts[min(len(bunkerTicketExchangeCosts)-1, extra.TicketExchangesToday)]
		nextExchCost = &c
	}

	view := BunkerMetricsView{
		Floors:                  floors,
		UnlockedCount:           unlockedCount,
		TotalFloors:             len(BunkerFloorCatalog),
		TotalLevel:              totalLevel,
		DeepestCode:             deepestCode,
		Prosperity:              prosperity,
		BaseHourlyYield:         baseHourlyYield,
		PreOverclockHourlyYield: preOverclockHourlyYield,
		HourlyYield:             hourlyYield,
		RawBonusPct:             globalRawBonusPct,
		EffectiveBonusPct:       globalEffectiveBonusPct,
		OfflineCapHours:         offlineCapHours,
		PendingCollect:          pendingCollect,
		VIPInvites:              bunker.VIPInvites,
		ActiveVIPBuffUntil:      activeVIPBuffUntil,
		ActiveVIPBuffPct:        activeVIPBuffPct,
		OverclockChipBonus:      ocChipBonusRounded,
		Overclock:               overclockView,
		TokenAirdrop:            tokenAirdropView,
		CoreOverdrive:           coreOverdriveView,
		ActiveModels:            activeModels,
		ModelHubBonusPct:        modelHubBonusPct,
		EconomyVersion:          bunker.EconomyVersion,
		Rules: BunkerRulesView{
			BossPokeHits:           BossPokeHitsThreshold,
			PracticePassScore:      PracticePassScoreThreshold,
			StressMaxScore:         BunkerStressGradeTable[0].MinScore,
			VIPMaxBatchInvite:      BunkerVIPMaxBatchInvite,
			SiteMilestoneB5Points:  BunkerSiteMilestoneB5Points,
			SiteMilestoneB10Points: BunkerSiteMilestoneB10Points,
			SiteMilestoneAscendPts: BunkerSiteMilestoneAscendPts,
			SiteMilestoneAlchPts:   BunkerSiteMilestoneAlchemyPts,
		},
		Crew:  crewList,
		Chips: chipList,
		Tech:  techList,
		VIPs:  vips,
		Gacha: BunkerGachaView{
			Tickets:          bunker.Gacha.Tickets,
			TicketOnly:       true,
			ExchangeToday:    extra.TicketExchangesToday,
			ExchangeCap:      BunkerTicketExchangeDailyCap,
			NextExchangeCost: nextExchCost,
			SingleCost:       BunkerGachaSingleCost,
			TenCost:          BunkerGachaTenCost,
			FiftyCost:        BunkerGachaFiftyCost,
			HundredCost:      BunkerGachaHundredCost,
			TotalRolls:       bunker.Gacha.TotalRolls,
			PitySr:           bunker.Gacha.PitySr,
			PitySrCap:        BunkerGachaSRPityCap,
			PitySsr:          bunker.Gacha.PitySsr,
			PitySsrCap:       ssrPityCap,
		},
		Materials:       bunker.Materials,
		AwakenedAuraPct: awakenedAuraPct,
		Codex: BunkerCodexView{
			CrewCollected:       crewCollected,
			CrewTotal:           len(BunkerCrewCatalog),
			ChipsCollected:      chipsCollected,
			ChipsTotal:          len(BunkerChipCatalog),
			VIPsMet:             vipsMet,
			VIPsTotal:           len(BunkerAISquadCatalog),
			PermanentBonusPct:   permanentBonusPct,
			AchievementBonusPct: achievementBonusPct,
			MedalBonusPct:       medalBonusPct,
			StarCoreBonusPct:    starCoreBonusPct,
		},
		ClaimedMilestones: claimedMs,
		Leaderboard:       []BunkerLeaderboardRow{},
		Prestige: BunkerPrestigeView{
			Era:                      era,
			EraTitle:                 eraTitle,
			NextEraTitle:             nextEraTitle,
			NextEraNewFloors:         nextEraNewFloors,
			StarCores:                bunker.StarCores,
			TotalStarCoresEarned:     bunker.TotalStarCoresEarned,
			StarCoreBonusPct:         starCoreBonusPct,
			CanAscend:                canAscend,
			ReqProsperity:            reqProsperity,
			ReqUnderground:           reqUnderground,
			UnlockedUnderground:      unlockedUnderground,
			ReqCapstoneFloorID:       reqCapstoneFloorID,
			ReqCapstoneCode:          reqCapstoneCode,
			ReqCapstoneLevel:         reqCapstoneLevel,
			CurCapstoneLevel:         curCapstoneLevel,
			ReqB10Level:              reqCapstoneLevel,
			CurB10Level:              curCapstoneLevel,
			ReqTotalUndergroundLevel: reqTotalUndergroundLevel,
			CurTotalUndergroundLevel: totalUndergroundLevel,
			EraCostMult:              math.Round(eraCostMult*100) / 100,
			AscendRewardCores:        ascendRewardCores,
			CritChancePct:            critChancePct,
			Relics:                   relicList,
		},
		Streak: BunkerStreakView{
			Current:          bunker.Streak.Current,
			Best:             bunker.Streak.Best,
			TotalCheckins:    bunker.Streak.TotalCheckins,
			LastDay:          bunker.Streak.LastDay,
			MonthlyMedals:    bunker.Streak.MonthlyMedals,
			NextMilestoneDay: int(math.Ceil(float64(bunker.Streak.TotalCheckins+1)/30.0)) * 30,
		},
		Season: BunkerSeasonView{
			MonthKey:         bunker.Season.MonthKey,
			XP:               bunker.Season.XP,
			Level:            seasonLevel,
			MaxLevel:         BunkerSeasonMaxLevel,
			XPPerLevel:       BunkerSeasonXPPerLevel,
			CurrentLevelXP:   seasonCurXP,
			CompletedSeasons: bunker.Season.CompletedSeasons,
			ClaimableCount:   claimableSeason,
			Rewards:          seasonRewards,
		},
		Expeditions: BunkerExpeditionsView{
			MaxSlots:   maxExpSlots,
			Active:     activeExps,
			ReadyCount: readyExpCount,
			Catalog:    expCatalogView,
		},
		Achievements: BunkerAchievementsView{
			List:           achievements,
			ClaimedCount:   len(bunker.ClaimedAchievements),
			TotalCount:     len(BunkerAchievementCatalog),
			ClaimableCount: claimableAch,
		},
		AdvisorVIPID:     advisorID,
		VIPGiftCost:      BunkerVIPGiftCost,
		VIPGiftsToday:    extra.VIPGiftsToday,
		MaxDailyVIPGifts: BunkerMaxDailyVIPGifts,
		Fever: BunkerFeverView{
			Active:              feverActive,
			Until:               feverUntil,
			RemainingSec:        feverRemSec,
			Multiplier:          math.Round(feverMult*100) / 100,
			DrillPending:        bunker.FeverDrillPending && bunker.FeverDrillExpiresAt > nowMs,
			DrillExpiresAt:      bunker.FeverDrillExpiresAt,
			StressTestsToday:    extra.StressTestsToday,
			MaxDailyStressTests: BunkerMaxDailyStressTests,
			FreeAvailable:       extra.StressTestsToday == 0,
			NextCost:            stressNextCost,
		},
		ChipSets:  chipSets,
		Synergies: synergies,
		Alchemy: BunkerAlchemyView{
			BrewsToday:        extra.AlchemyToday,
			MaxDailyBrews:     maxDailyAlchemy,
			FreeAvailable:     alchemyNextCost == 0 && extra.AlchemyToday < maxDailyAlchemy,
			NextCost:          alchemyNextCost,
			ActiveBuffUntil:   activeAlchemyBuffUntil,
			ActiveBuffPct:     activeAlchemyBuffPct,
			DiscoveredCount:   alchemyDiscovered,
			TotalRecipes:      len(BunkerAlchemyRecipeCatalog),
			CodexBonusPct:     alchemyCodexPct + alchemyMasterPct,
			MasterBonusActive: alchemyMasterActive,
			TriedCombos:       triedCombosCopy,
			Recipes:           alchemyRecipes,
		},
		Wonder: BunkerWonderView{
			WeekKey:             weekKey,
			Progress:            wonderProgress,
			MyContributed:       myWonderContributed,
			ContributesToday:    extra.WonderContribsToday,
			MaxDailyContributes: BunkerMaxDailyWonderContribs,
			ContributeCost:      BunkerWonderContributeCost,
			GlobalYieldPct:      wonderYieldPct,
			Tiers:               wonderTiers,
		},
		Social: BunkerSocialView{
			HelpsToday:         len(helpedTargets),
			MaxDailyHelps:      BunkerMaxDailyNeighborHelps,
			HelpedTargetsToday: helpedTargets,
			RecentLogs:         bunker.NeighborLogs,
		},
		NightOwlActive: nightOwlActive,
	}

	bonuses := bunkerComputedBonuses{
		EventPointsBonus:   eventPointsBonus,
		OverclockChipBonus: ocChipBonusRounded,
		OverclockTotalMult: ocTotalMult,
		EraCostMult:        eraCostMult,
		VIPBonusPct:        vipBonusPct,
		TechGachaLuck:      techGachaLuck,
		DrillingDiscount:   drillingDiscount,
		CritChancePct:      critChancePct,
		ExpDurationMult:    expDurMult,
		ExpRewardMult:      expRewMult,
		RelicDrillLv:       relicDrillLv,
		AdvisorID:          advisorID,
		FeverMult:          feverMult,
		SSRPityCap:         ssrPityCap,
		SocialMult:         socialMult,
		SeasonXPMult:       seasonXPMult,
		CollectFlatBonus:   collectFlatBonus,
		MaxDailyAlchemy:    maxDailyAlchemy,
	}
	return view, bonuses
}

func bunkerAddPoints(rec *BunkerUserRecord, amount int64) {
	if amount <= 0 {
		return
	}
	rec.GamePoints += amount
	rec.Blob.Bunker.Stats.LifetimePoints += amount
}

func bunkerAddSeasonXP(rec *BunkerUserRecord, xp int) {
	if xp <= 0 {
		return
	}
	mult := 1.0
	if rec.Blob.Bunker.AdvisorVIPID == "kmei" {
		mult = 1.2
	}
	delta := int(math.Round(float64(xp) * mult))
	if delta <= 0 {
		return
	}
	rec.Blob.Bunker.Season.XP = min(BunkerSeasonMaxLevel*BunkerSeasonXPPerLevel, rec.Blob.Bunker.Season.XP+delta)
}

func synthesizeNeighborBunker(targetUserID, targetName string, nowMs int64) (string, *BunkerCoreState) {
	seedStr := targetUserID
	if seedStr == "" {
		seedStr = "101"
	}
	var hash uint32
	for i := 0; i < len(seedStr); i++ {
		hash = hash*31 + uint32(seedStr[i])
	}
	depth := 4 + int(hash%5) // B4..B8
	b := defaultBunkerCoreState(nowMs)
	b.Era = 1 + int(hash%2)
	b.AdvisorVIPID = BunkerAISquadCatalog[int(hash)%len(BunkerAISquadCatalog)].ID
	for idx, f := range BunkerFloorCatalog {
		if idx <= depth {
			lv := 5
			if idx > 0 {
				lv = max(3, 11-idx+int(hash%3))
			}
			b.Floors[f.ID] = &BunkerFloorSave{Unlocked: true, Level: min(12, lv), Chips: []string{"copper_turbo"}}
		}
	}
	for idx := 0; idx < 5 && idx < len(BunkerCrewCatalog); idx++ {
		c := BunkerCrewCatalog[idx]
		b.Crew[c.ID] = &BunkerCrewSave{
			Stars:         2 + (idx % 3),
			Shards:        0,
			AssignedFloor: fmt.Sprintf("b%d", min(depth, idx+1)),
		}
	}
	name := strings.TrimSpace(targetName)
	if name == "" {
		suffix := seedStr
		if len(suffix) > 4 {
			suffix = suffix[len(suffix)-4:]
		}
		name = "极客堡主 " + suffix
	}
	return name, b
}

// PostgreSQL persistence helpers.

func bunkerLockKey(actorKey string) string {
	return "bunker:actor:" + actorKey
}

func loadBunkerProfileTx(ctx context.Context, db *dbent.Client, actorKey string, nowMs int64) (*BunkerUserRecord, bool, error) {
	var (
		userID      sql.NullInt64
		displayName string
		gamePoints  int64
		allTimeBest int
		weekKey     string
		weekBest    int
		stateRaw    []byte
	)
	err := pointsOne(ctx, db, `
		SELECT user_id, display_name, game_points, all_time_best, week_key, week_best, state_json
		FROM game_bunker_profiles
		WHERE actor_key = $1
	`, []any{actorKey}, &userID, &displayName, &gamePoints, &allTimeBest, &weekKey, &weekBest, &stateRaw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	blob := &BunkerUserBlob{}
	if len(stateRaw) > 0 {
		if uErr := json.Unmarshal(stateRaw, blob); uErr != nil {
			return nil, false, uErr
		}
	}
	blob = normalizeBunkerUserBlob(blob, nowMs)
	uid := int64(0)
	if userID.Valid && userID.Int64 > 0 {
		uid = userID.Int64
	} else {
		uid = parseBunkerUserIDFromKey(actorKey)
	}
	rec := &BunkerUserRecord{
		ActorKey:    actorKey,
		UserID:      uid,
		DisplayName: displayName,
		GamePoints:  bunkerMax64(int64(0), gamePoints),
		AllTimeBest: max(0, allTimeBest),
		WeekKey:     weekKey,
		WeekBest:    max(0, weekBest),
		Blob:        blob,
	}
	rec.Squished = squishLegacyBunkerRecord(rec)
	return rec, true, nil
}

func ensureBunkerProfileTx(ctx context.Context, db *dbent.Client, actor BunkerActor, now time.Time) (*BunkerUserRecord, error) {
	nowMs := now.UnixMilli()
	rec, found, err := loadBunkerProfileTx(ctx, db, actor.Key, nowMs)
	if err != nil {
		return nil, err
	}
	rawName := actor.DisplayName
	if actor.UserID > 0 && strings.TrimSpace(rawName) == "" {
		var uname string
		if pointsOne(ctx, db, `SELECT COALESCE(username, '') FROM users WHERE id=$1`, []any{actor.UserID}, &uname) == nil && uname != "" {
			rawName = uname
		}
	}
	display := sanitizeBunkerDisplayName(rawName, actor.Key, actor.UserID)
	if !found {
		rec = &BunkerUserRecord{
			ActorKey:    actor.Key,
			UserID:      actor.UserID,
			DisplayName: display,
			GamePoints:  80,
			Blob:        normalizeBunkerUserBlob(nil, nowMs),
		}
		return rec, nil
	}
	if actor.UserID > 0 && rec.UserID == 0 {
		rec.UserID = actor.UserID
	}
	if display != "" && (rec.DisplayName == "" || strings.Contains(rec.DisplayName, "@") || rawName != "") {
		rec.DisplayName = display
	}
	return rec, nil
}

func saveBunkerProfileTx(ctx context.Context, db *dbent.Client, rec *BunkerUserRecord, now time.Time) error {
	metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	stateBytes, err := json.Marshal(rec.Blob)
	if err != nil {
		return err
	}
	var uidArg any
	if rec.UserID > 0 {
		var exists bool
		if pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1)`, []any{rec.UserID}, &exists) == nil && exists {
			uidArg = rec.UserID
		}
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO game_bunker_profiles(
			actor_key, user_id, display_name, game_points,
			era, prosperity, total_level, deepest_code,
			all_time_best, week_key, week_best, state_json, updated_at
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,NOW())
		ON CONFLICT(actor_key) DO UPDATE SET
			user_id = COALESCE(EXCLUDED.user_id, game_bunker_profiles.user_id),
			display_name = EXCLUDED.display_name,
			game_points = EXCLUDED.game_points,
			era = EXCLUDED.era,
			prosperity = EXCLUDED.prosperity,
			total_level = EXCLUDED.total_level,
			deepest_code = EXCLUDED.deepest_code,
			all_time_best = EXCLUDED.all_time_best,
			week_key = EXCLUDED.week_key,
			week_best = EXCLUDED.week_best,
			state_json = EXCLUDED.state_json,
			updated_at = NOW()
	`,
		rec.ActorKey, uidArg, rec.DisplayName, bunkerMax64(int64(0), rec.GamePoints),
		metrics.Prestige.Era, metrics.Prosperity, metrics.TotalLevel, metrics.DeepestCode,
		max(0, rec.AllTimeBest), rec.WeekKey, max(0, rec.WeekBest), string(stateBytes),
	)
	return err
}

func loadBunkerStationKudosTx(ctx context.Context, db *dbent.Client) (map[string]int64, error) {
	out := make(map[string]int64)
	var raw []byte
	err := pointsOne(ctx, db, `SELECT value_json FROM game_bunker_globals WHERE key=$1`, []any{bunkerGlobalKeyStationKudos}, &raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &out)
	}
	return out, nil
}

func saveBunkerStationKudosTx(ctx context.Context, db *dbent.Client, kudos map[string]int64) error {
	raw, err := json.Marshal(kudos)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO game_bunker_globals(key, value_json, updated_at)
		VALUES($1, $2::jsonb, NOW())
		ON CONFLICT(key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()
	`, bunkerGlobalKeyStationKudos, string(raw))
	return err
}

func loadBunkerWeeklyWonderTx(ctx context.Context, db *dbent.Client, weekKey string) (*BunkerWeeklyWonderState, error) {
	ww := &BunkerWeeklyWonderState{
		WeekKey:      weekKey,
		Contributors: map[string]int64{},
	}
	var raw []byte
	err := pointsOne(ctx, db, `SELECT value_json FROM game_bunker_globals WHERE key=$1`, []any{bunkerGlobalKeyWeeklyWonder}, &raw)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if len(raw) > 0 {
		var parsed BunkerWeeklyWonderState
		if json.Unmarshal(raw, &parsed) == nil && parsed.WeekKey == weekKey {
			if parsed.Contributors == nil {
				parsed.Contributors = map[string]int64{}
			}
			return &parsed, nil
		}
	}
	return ww, nil
}

func saveBunkerWeeklyWonderTx(ctx context.Context, db *dbent.Client, ww *BunkerWeeklyWonderState) error {
	if ww.Contributors == nil {
		ww.Contributors = map[string]int64{}
	}
	raw, err := json.Marshal(ww)
	if err != nil {
		return err
	}
	_, err = db.ExecContext(ctx, `
		INSERT INTO game_bunker_globals(key, value_json, updated_at)
		VALUES($1, $2::jsonb, NOW())
		ON CONFLICT(key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = NOW()
	`, bunkerGlobalKeyWeeklyWonder, string(raw))
	return err
}

func findStoredNeighborKeyTx(ctx context.Context, db *dbent.Client, rawTarget string) (string, error) {
	t := strings.TrimSpace(rawTarget)
	if t == "" {
		return "", nil
	}
	candidates := []string{t}
	if !strings.HasPrefix(t, "u:") && !strings.HasPrefix(t, "g:") {
		candidates = append(candidates, "u:"+t, "g:"+t)
	}
	for _, c := range candidates {
		var found string
		err := pointsOne(ctx, db, `SELECT actor_key FROM game_bunker_profiles WHERE actor_key=$1`, []any{c}, &found)
		if err == nil && found != "" {
			return found, nil
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return "", err
		}
	}
	return "", nil
}

func readBunkerLeaderboardTx(ctx context.Context, db *dbent.Client, currentKey string) ([]BunkerLeaderboardRow, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT actor_key, display_name, deepest_code, total_level, prosperity, era,
		       COALESCE((state_json->'bunker'->>'coreOverdriveRank')::int, 0) AS overdrive_rank
		FROM game_bunker_profiles
		ORDER BY era DESC, prosperity DESC, total_level DESC, actor_key ASC
		LIMIT 10
	`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := make([]BunkerLeaderboardRow, 0, 10)
	rank := 1
	for rows.Next() {
		var key, name, deepest string
		var totalLv, prosp, era, odRank int
		if err := rows.Scan(&key, &name, &deepest, &totalLv, &prosp, &era, &odRank); err != nil {
			return nil, err
		}
		out = append(out, BunkerLeaderboardRow{
			Rank:              rank,
			UserID:            formatBunkerLeaderboardUserID(key),
			Name:              sanitizeBunkerDisplayName(name, key, parseBunkerUserIDFromKey(key)),
			DeepestCode:       deepest,
			TotalLevel:        totalLv,
			Prosperity:        prosp,
			Era:               era,
			CoreOverdriveRank: odRank,
			Self:              key == currentKey,
		})
		rank++
	}
	return out, rows.Err()
}

func readBunkerPracticeLeaderboardTx(ctx context.Context, db *dbent.Client, weekKey, currentKey string) ([]BunkerPracticeRow, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT actor_key, display_name, week_best
		FROM game_bunker_profiles
		WHERE week_key = $1 AND week_best > 0
		ORDER BY week_best DESC, updated_at ASC, actor_key ASC
		LIMIT 8
	`, weekKey)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := make([]BunkerPracticeRow, 0, 8)
	rank := 1
	for rows.Next() {
		var key, name string
		var score int
		if err := rows.Scan(&key, &name, &score); err != nil {
			return nil, err
		}
		out = append(out, BunkerPracticeRow{
			Rank:   rank,
			UserID: formatBunkerLeaderboardUserID(key),
			Name:   sanitizeBunkerDisplayName(name, key, parseBunkerUserIDFromKey(key)),
			Score:  score,
			Self:   key == currentKey,
		})
		rank++
	}
	return out, rows.Err()
}

func buildBunkerViewTx(ctx context.Context, db *dbent.Client, rec *BunkerUserRecord, now time.Time, tokens BunkerTokenContext) (*BunkerView, error) {
	day := bunkerShanghaiDayKey(now)
	weekKey := bunkerShanghaiWeekKey(now)
	daily := ensureBunkerDaily(rec.Blob, day)

	ww, err := loadBunkerWeeklyWonderTx(ctx, db, weekKey)
	if err != nil {
		return nil, err
	}
	kudosMap, err := loadBunkerStationKudosTx(ctx, db)
	if err != nil {
		return nil, err
	}
	stationCross := computeStationCrossBonuses(rec.Blob.Station, now)
	colonyCross := computeColonyCrossBonuses(rec.Blob.Colony, now)
	galaxyCross := computeGalaxyCrossBonuses(rec.Blob, now)
	colonyCross.BunkerYieldPct += galaxyCross.GlobalYieldPct
	colonyCross.StarshipYieldPct += galaxyCross.GlobalYieldPct
	colonyCross.StationYieldPct += galaxyCross.GlobalYieldPct
	colonyCross.OfflineBonusHours += galaxyCross.OfflineBonusHrs
	colonyCross.OpsSpeedPct = galaxyCross.BuildSpeedPct
	var curStarDust, curOrbitAlloy, curHelium3 int64
	if rec.Blob.Starship != nil {
		curStarDust = rec.Blob.Starship.StarDust
	}
	if rec.Blob.Station != nil {
		curOrbitAlloy = rec.Blob.Station.OrbitAlloy
	}
	if rec.Blob.Colony != nil {
		curHelium3 = rec.Blob.Colony.Helium3
	}
	extra := bunkerExtraCtx{
		StressTestsToday:         daily.StressTestCount,
		AlchemyToday:             daily.AlchemyCount,
		VIPGiftsToday:            daily.VIPGiftCount,
		WonderContribsToday:      daily.WonderContribCount,
		AirdropClaimsToday:       daily.AirdropClaimsToday,
		TicketExchangesToday:     daily.TicketExchangesToday,
		HelpedTargetsToday:       daily.NeighborHelps,
		WonderProgress:           ww.TotalContributed + bunkerComputeWonderTokenBoost(tokens.StationWeeklyTokens),
		MyWonderContributed:      ww.Contributors[rec.ActorKey],
		PersonalWeeklyTokens:     tokens.PersonalWeeklyTokens,
		PersonalLifetimeTokens:   tokens.PersonalLifetimeTokens,
		ActiveModels:             tokens.ActiveModels,
		StarshipBunkerBonusPct:   starshipBunkerBonusPct(rec.Blob.Starship, rec.Blob.Bunker),
		StationBunkerBonusPct:    stationCross.BunkerYieldPct,
		StationOfflineBonusHours: stationCross.OfflineBonusHours,
		ColonyBunkerBonusPct:     colonyCross.BunkerYieldPct,
		ColonyOfflineBonusHours:  colonyCross.OfflineBonusHours,
		GalaxyOpsSpeedPct:        galaxyCross.BuildSpeedPct,
		GamePoints:               rec.GamePoints,
		StarDust:                 curStarDust,
		OrbitAlloy:               curOrbitAlloy,
		Helium3:                  curHelium3,
		BuildQueue:               rec.Blob.BuildQueue,
	}
	metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, weekKey, extra)
	metrics.EngineeringQueue = computeEngineeringQueueView(rec.Blob, daily, now)
	lb, err := readBunkerLeaderboardTx(ctx, db, rec.ActorKey)
	if err != nil {
		return nil, err
	}
	// If the caller hasn't been persisted yet (first read), include them in the computed leaderboard preview.
	selfInLB := false
	for _, r := range lb {
		if r.Self {
			selfInLB = true
			break
		}
	}
	if !selfInLB && len(lb) < 10 {
		lb = append(lb, BunkerLeaderboardRow{
			Rank:              len(lb) + 1,
			UserID:            formatBunkerLeaderboardUserID(rec.ActorKey),
			Name:              rec.DisplayName,
			DeepestCode:       metrics.DeepestCode,
			TotalLevel:        metrics.TotalLevel,
			Prosperity:        metrics.Prosperity,
			Era:               metrics.Prestige.Era,
			CoreOverdriveRank: metrics.CoreOverdrive.Rank,
			Self:              true,
		})
		sort.SliceStable(lb, func(i, j int) bool {
			if lb[i].Era != lb[j].Era {
				return lb[i].Era > lb[j].Era
			}
			if lb[i].Prosperity != lb[j].Prosperity {
				return lb[i].Prosperity > lb[j].Prosperity
			}
			return lb[i].TotalLevel > lb[j].TotalLevel
		})
		for i := range lb {
			lb[i].Rank = i + 1
		}
	}
	metrics.Leaderboard = lb

	practiceLB, err := readBunkerPracticeLeaderboardTx(ctx, db, weekKey, rec.ActorKey)
	if err != nil {
		return nil, err
	}

	quests := []DailyQuestItem{
		{Key: "checkin", Label: "每日开堡签到", Description: "连签逐日递增 + 1 扭蛋币 + 120 经验，同步触发站内签到积分", RewardPoints: 15, Done: daily.Checkin},
		{Key: "bunker_upgrade", Label: "建设升级一层", Description: "升级任意楼层或向下开挖（+10 词元币 + 45 经验）", RewardPoints: 10, Done: daily.UpgradesToday > 0},
		{Key: "practice_clear", Label: "极限压测抢修", Description: fmt.Sprintf("参与 30 秒压测救火达 %d 分（+15 词元币 + %d 站内积分）", PracticePassScoreThreshold, PracticeQuestRewardPoints), RewardPoints: 15, Done: daily.PracticeClear},
		{Key: "boss_poke", Label: "汇报牛老板", Description: fmt.Sprintf("点击 B1 牛老板互动满 %d 次（+5 词元币 + %d 站内积分）", BossPokeHitsThreshold, BossPokeQuestRewardPoints), RewardPoints: 5, Done: daily.BossPoke},
		{Key: "kudos_give", Label: "请同站喝咖啡", Description: fmt.Sprintf("给榜上大佬送一杯冰红茶（+5 词元币 + %d 站内积分）", KudosQuestRewardPoints), RewardPoints: 5, Done: daily.KudosGive},
	}
	completed := 0
	for _, q := range quests {
		if q.Done {
			completed++
		}
	}

	var kudosTarget any
	if daily.KudosTarget != "" {
		kudosTarget = string(daily.KudosTarget)
	}
	myWeekBest := 0
	if rec.WeekKey == weekKey {
		myWeekBest = rec.WeekBest
	}

	var sitePts *int64
	var siteCheckedIn *bool
	if rec.UserID > 0 {
		var accID string
		if pointsOne(ctx, db, `SELECT id FROM user_points_accounts WHERE user_id=$1`, []any{rec.UserID}, &accID) == nil && accID != "" {
			if bal, bErr := pointsBalance(ctx, db, accID); bErr == nil {
				sitePts = &bal
			}
			var ck bool
			if pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM user_points_checkins WHERE account_id=$1 AND day=$2::date)`, []any{accID, day}, &ck) == nil {
				siteCheckedIn = &ck
			}
		}
	}

	unlockedDecor := append([]string{}, rec.Blob.UnlockedDecor...)
	equippedDecor := bunkerDefaultEquippedDecor()
	for k, v := range rec.Blob.EquippedDecor {
		equippedDecor[k] = v
	}

	return &BunkerView{
		Day:                 day,
		WeekKey:             weekKey,
		GamePoints:          rec.GamePoints,
		SitePoints:          sitePts,
		SiteCheckedIn:       siteCheckedIn,
		Quests:              quests,
		CompletedQuestCount: completed,
		TotalQuestCount:     len(quests),
		MyPracticeBest:      rec.AllTimeBest,
		MyPracticeWeekBest:  myWeekBest,
		PracticeLeaderboard: practiceLB,
		KudosGivenToday:     daily.KudosGive,
		KudosTargetUserID:   kudosTarget,
		StationKudos:        kudosMap,
		EventsHandledToday:  daily.EventsHandled,
		MaxDailyEvents:      BunkerMaxDailyEvents,
		Decor: BunkerDecorView{
			Catalog:  BunkerDecorCatalog,
			Unlocked: unlockedDecor,
			Equipped: equippedDecor,
		},
		Bunker: metrics,
		Starship: computeStarshipView(rec.Blob.Starship, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue, stationCrossBonuses{
			BunkerYieldPct:    stationCross.BunkerYieldPct + colonyCross.BunkerYieldPct,
			StarshipYieldPct:  stationCross.StarshipYieldPct + colonyCross.StarshipYieldPct,
			StarshipVoyagePct: stationCross.StarshipVoyagePct,
			OfflineBonusHours: stationCross.OfflineBonusHours + colonyCross.OfflineBonusHours,
			OpsSpeedPct:       galaxyCross.BuildSpeedPct,
		}),
		Station: computeStationView(rec.Blob.Station, rec.Blob.Starship, rec.Blob.Colony, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue, colonyCross),
		Colony:  computeColonyView(rec.Blob.Colony, rec.Blob.Station, rec.Blob.Starship, rec.Blob.Bunker, metrics, now, rec.Blob.BuildQueue),
		Galaxy:  buildGalaxyView(rec.Blob, now),
	}, nil
}

// ImportBunkerEngagementJSON idempotently imports a legacy /opt/game/data/engagement.json
// snapshot into PostgreSQL (game_bunker_profiles & game_bunker_globals). Existing rows
// are preserved so re-runs never overwrite newer player progress.
func (s *UsageService) ImportBunkerEngagementJSON(ctx context.Context, rawJSON []byte) (int, error) {
	if s == nil || s.entClient == nil {
		return 0, infraerrors.ServiceUnavailable("bunker_unavailable", "地堡存储暂未就绪")
	}
	var snap bunkerLegacySnapshotJSON
	if err := json.Unmarshal(rawJSON, &snap); err != nil {
		return 0, fmt.Errorf("parse engagement.json: %w", err)
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	imported := 0
	err := s.pointsTransactionForKeys(ctx, []string{"bunker:global:import", "bunker:global:kudos", "bunker:global:wonder"}, func(db *dbent.Client) error {
		if !tableExistsTx(ctx, db, "game_bunker_profiles") {
			return fmt.Errorf("game_bunker_profiles table does not exist")
		}
		for actorKey, u := range snap.Users {
			key := strings.TrimSpace(actorKey)
			if key == "" || len(key) > 64 {
				continue
			}
			var existing string
			if err := pointsOne(ctx, db, `SELECT actor_key FROM game_bunker_profiles WHERE actor_key=$1`, []any{key}, &existing); err == nil && existing != "" {
				continue
			}
			uid := parseBunkerUserIDFromKey(key)
			blob := normalizeBunkerUserBlob(&BunkerUserBlob{
				Daily:         u.Daily,
				UnlockedDecor: u.UnlockedDecor,
				EquippedDecor: u.EquippedDecor,
				Bunker:        u.Bunker,
			}, nowMs)
			rec := &BunkerUserRecord{
				ActorKey:    key,
				UserID:      uid,
				DisplayName: sanitizeBunkerDisplayName(u.Name, key, uid),
				GamePoints:  bunkerMax64(int64(0), u.GamePoints),
				AllTimeBest: max(0, u.AllTimeBest),
				WeekKey:     u.WeekKey,
				WeekBest:    max(0, u.WeekBest),
				Blob:        blob,
			}
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return fmt.Errorf("import profile %s: %w", key, err)
			}
			imported++
		}

		if len(snap.StationKudos) > 0 {
			curKudos, err := loadBunkerStationKudosTx(ctx, db)
			if err != nil {
				return err
			}
			changed := false
			for k, v := range snap.StationKudos {
				if v > curKudos[k] {
					curKudos[k] = v
					changed = true
				}
			}
			if changed {
				if err := saveBunkerStationKudosTx(ctx, db, curKudos); err != nil {
					return err
				}
			}
		}

		if snap.WeeklyWonder != nil && snap.WeeklyWonder.WeekKey != "" {
			curWW, err := loadBunkerWeeklyWonderTx(ctx, db, snap.WeeklyWonder.WeekKey)
			if err != nil {
				return err
			}
			if curWW.TotalContributed == 0 && snap.WeeklyWonder.TotalContributed > 0 {
				if err := saveBunkerWeeklyWonderTx(ctx, db, snap.WeeklyWonder); err != nil {
					return err
				}
			}
		}

		meta, _ := json.Marshal(map[string]any{
			"importedAt": now.UTC().Format(time.RFC3339),
			"count":      imported,
		})
		_, err := db.ExecContext(ctx, `
			INSERT INTO game_bunker_globals(key, value_json, updated_at)
			VALUES($1, $2::jsonb, NOW())
			ON CONFLICT(key) DO NOTHING
		`, bunkerGlobalKeyLegacyImport, string(meta))
		return err
	})
	return imported, err
}

// BootstrapBunkerImportFromEnv checks OHLAO_GAME_BUNKER_IMPORT_FILE (or /app/data/engagement-import.json)
// once on startup and performs an idempotent import if not already marked imported.
func (s *UsageService) BootstrapBunkerImportFromEnv(ctx context.Context) (int, error) {
	if s == nil || s.entClient == nil {
		return 0, nil
	}
	filePath := strings.TrimSpace(os.Getenv("OHLAO_GAME_BUNKER_IMPORT_FILE"))
	if filePath == "" {
		filePath = "/app/data/engagement-import.json"
	}
	raw, err := os.ReadFile(filePath) //nolint:gosec // operator-configured bootstrap file path from trusted server env OHLAO_GAME_BUNKER_IMPORT_FILE
	if err != nil {
		if os.IsNotExist(err) {
			return 0, nil
		}
		return 0, err
	}
	var marker string
	if pointsOne(ctx, s.entClient, `SELECT key FROM game_bunker_globals WHERE key=$1`, []any{bunkerGlobalKeyLegacyImport}, &marker) == nil && marker != "" {
		return 0, nil
	}
	return s.ImportBunkerEngagementJSON(ctx, raw)
}

func bunkerModelStatusRank(statusText string, activeNow bool) int {
	if activeNow || statusText == "热敲中" {
		return 3
	}
	if statusText == "今日活跃" {
		return 2
	}
	return 1
}

// bunkerDeduplicateActiveModelsByVIP enforces strict 1-character-per-VIP semantics on M1:
// multiple model variants mapped to the same AI Squad character (e.g. gpt-6.1/6.2/6.3 -> hajimi)
// are aggregated into a single representative entry summing tokens/requests and annotating `+N`.
func bunkerDeduplicateActiveModelsByVIP(raw []BunkerActiveModel, limit int) []BunkerActiveModel {
	if len(raw) == 0 {
		return []BunkerActiveModel{}
	}
	type aggEntry struct {
		item       BunkerActiveModel
		primaryRaw string
		modelSet   map[string]bool
		order      int
	}
	byVIP := make(map[string]*aggEntry, len(raw))
	ordered := make([]*aggEntry, 0, len(raw))

	for _, am := range raw {
		modelName := strings.TrimSpace(am.Model)
		vipID := strings.TrimSpace(am.VIPID)
		if vipID == "" && modelName != "" {
			def, fam := ResolveModelSquadVIP(modelName)
			vipID = def.ID
			am.VIPID = def.ID
			if am.VIPName == "" {
				am.VIPName = def.Name
			}
			if am.VIPTitle == "" {
				am.VIPTitle = def.Title
			}
			if am.AccentColor == "" {
				am.AccentColor = def.AccentColor
			}
			if am.SpriteIndex == 0 {
				am.SpriteIndex = def.SpriteIndex
			}
			if am.Family == "" {
				am.Family = fam
			}
		}
		if vipID == "" {
			continue
		}
		shortBase := strings.TrimSpace(am.DisplayName)
		if shortBase == "" && modelName != "" {
			shortBase = bunkerShortModelDisplayName(modelName)
		}
		if existing, ok := byVIP[vipID]; ok {
			existing.item.Tokens24h += bunkerMax64(int64(0), am.Tokens24h)
			existing.item.Tokens7d += bunkerMax64(int64(0), am.Tokens7d)
			existing.item.Requests24h += bunkerMax64(int64(0), am.Requests24h)
			if am.LastUsedAt > existing.item.LastUsedAt {
				existing.item.LastUsedAt = am.LastUsedAt
			}
			if am.ActiveNow && !existing.item.ActiveNow && modelName != "" {
				existing.item.Model = modelName
				existing.primaryRaw = shortBase
			}
			if am.ActiveNow {
				existing.item.ActiveNow = true
			}
			if bunkerModelStatusRank(am.StatusText, am.ActiveNow) > bunkerModelStatusRank(existing.item.StatusText, existing.item.ActiveNow) {
				existing.item.StatusText = am.StatusText
			}
			if existing.item.ActiveNow {
				existing.item.StatusText = "热敲中"
			} else if existing.item.Tokens24h > 0 || existing.item.Requests24h > 0 {
				existing.item.StatusText = "今日活跃"
			}
			if modelName != "" && !existing.modelSet[modelName] {
				existing.modelSet[modelName] = true
				existing.item.Models = append(existing.item.Models, modelName)
			}
			continue
		}

		copyItem := am
		copyItem.Model = modelName
		copyItem.VIPID = vipID
		copyItem.Tokens24h = bunkerMax64(int64(0), am.Tokens24h)
		copyItem.Tokens7d = bunkerMax64(int64(0), am.Tokens7d)
		copyItem.Requests24h = bunkerMax64(int64(0), am.Requests24h)
		mSet := make(map[string]bool, 4)
		modelsList := make([]string, 0, 4)
		if len(am.Models) > 0 {
			for _, m := range am.Models {
				m = strings.TrimSpace(m)
				if m != "" && !mSet[m] {
					mSet[m] = true
					modelsList = append(modelsList, m)
				}
			}
		}
		if modelName != "" && !mSet[modelName] {
			mSet[modelName] = true
			modelsList = append(modelsList, modelName)
		}
		copyItem.Models = modelsList
		e := &aggEntry{
			item:       copyItem,
			primaryRaw: shortBase,
			modelSet:   mSet,
			order:      len(ordered),
		}
		byVIP[vipID] = e
		ordered = append(ordered, e)
	}

	sort.SliceStable(ordered, func(i, j int) bool {
		a, b := ordered[i].item, ordered[j].item
		if a.ActiveNow != b.ActiveNow {
			return a.ActiveNow
		}
		if a.Tokens24h != b.Tokens24h {
			return a.Tokens24h > b.Tokens24h
		}
		if a.Tokens7d != b.Tokens7d {
			return a.Tokens7d > b.Tokens7d
		}
		return ordered[i].order < ordered[j].order
	})

	if limit > 0 && len(ordered) > limit {
		ordered = ordered[:limit]
	}

	out := make([]BunkerActiveModel, 0, len(ordered))
	for _, e := range ordered {
		item := e.item
		cnt := len(item.Models)
		if cnt <= 0 && item.Model != "" {
			cnt = 1
		}
		item.ModelCount = cnt
		base := e.primaryRaw
		if base == "" {
			base = bunkerShortModelDisplayName(item.Model)
		}
		if cnt > 1 {
			suffix := fmt.Sprintf(" +%d", cnt-1)
			maxBase := 17 - len(suffix)
			if maxBase < 6 {
				maxBase = 6
			}
			if len(base) > maxBase {
				base = base[:maxBase-1] + "…"
			}
			item.DisplayName = base + suffix
		} else {
			item.DisplayName = base
		}
		out = append(out, item)
	}
	return out
}
