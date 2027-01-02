package service

import (
	"context"
	"fmt"
	"math"
	randv2 "math/rand/v2"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

// ==================== Haolema 2.0 Stage 1 Constants ====================

const (
	BunkerFreeFinishThresholdSec  = 300    // <= 5 min remaining can be finished FREE
	BunkerTokenSpeedupPer100KSec  = 300    // 100K real Sub2API tokens -> +5 min engineering speedup
	BunkerTokenSpeedupDailyCapSec = 10800  // 180 min (3h) max speedup earned per day from real tokens
	BunkerTokenSpeedupPoolCapSec  = 36000  // 10h max stored engineering speedup pool
	BunkerTicketExchangeDailyCap  = 2      // max 2 Gacha Tickets / day exchangeable with TokenCoins
	BunkerCrewMaxStars            = 6      // 1* -> 6* EX Awakening
	BunkerCrewMaxLevel            = 60     // Lv.1 -> Lv.60 currency training
	BunkerCrewSynthShardsR        = 15     // R crew shard synthesis target
	BunkerCrewSynthShardsSR       = 30     // SR crew shard synthesis target (no direct TokenCoin buy)
	BunkerCrewSynthShardsSSR      = 60     // SSR crew shard synthesis target (no direct TokenCoin buy)
	BunkerChipMaxLevel            = 15     // Lv.1..15 (Lv.5/10 breakthrough, Lv.15 UR ascension)
	BunkerChipDismantleDustR      = int64(15)
	BunkerChipDismantleDustSR     = int64(45)
	BunkerChipDismantleDustSSR    = int64(150)
	BunkerVIPMaxRank              = 4      // 0:见习, 1:核心, 2:首席, 3:传奇, 4:执政官
	BunkerVIPMaxCombatLevel       = 50     // 10 levels per rank
	BunkerVIPModelXPDailyCap      = 120    // max daily real-model XP per VIP
	BunkerVIPModelTokensPerXP     = int64(25000)
	BunkerMaxBuildDurationSec     = 57600  // 16h hard ceiling for brisk long-term cadence
)

var (
	bunkerTicketExchangeCosts = []int64{150, 300}
	bunkerStarPromoBadges     = []int{0, 0, 2, 5, 10, 18}
	bunkerStarXenoGenes       = []int64{0, 0, 0, 0, 60, 160}
	bunkerStarCoresReq        = []int{0, 0, 0, 0, 0, 2}
	bunkerChipDustCosts       = []int64{0, 30, 45, 65, 90, 120, 150, 185, 225, 270, 320, 370, 420, 480, 560}
	bunkerVIPRankBeacons      = []int{2, 5, 10, 18}
	bunkerVIPRankXenoGenes    = []int64{0, 0, 0, 100}
	bunkerVIPRankStarCores    = []int{0, 0, 1, 2}
	bunkerVIPRankTitles       = []string{"见习", "核心", "首席", "传奇", "执政官"}
	bunkerVIPRankTitlesEn     = []string{"Trainee", "Core", "Chief", "Legend", "Exarch"}
	bunkerCrewStarGrades      = []string{"C", "B", "A", "S", "SS", "SSS", "EX"}
	bunkerCrewLevelCaps       = []int{0, 20, 30, 40, 50, 55, 60}
)

// ==================== Persisted 2.0 Structures ====================

// BunkerMaterialsSave stores cross-base cultivation & strategic materials across all 4 realms.
type BunkerMaterialsSave struct {
	ChipDust         int64 `json:"chipDust"`
	PromoBadges      int   `json:"promoBadges"`
	LatticeCores     int   `json:"latticeCores"`
	ComputeBeacons   int   `json:"computeBeacons"`
	HullPlates       int   `json:"hullPlates"`
	StarCharts       int   `json:"starCharts"`
	ColonyPods       int   `json:"colonyPods"`
	CryoCrystals     int64 `json:"cryoCrystals"`
	XenoGenes        int64 `json:"xenoGenes"`
	AntimatterAlloy  int64 `json:"antimatterAlloy"`
	NebulaCapacitors int64 `json:"nebulaCapacitors"`
	GaiaCores        int64 `json:"gaiaCores"`
}

// BuildJobSave represents an active server-authoritative construction / research job in any realm.
type BuildJobSave struct {
	ID          string `json:"id"`
	Realm       string `json:"realm"`    // "bunker" | "starship" | "station" | "colony"
	Kind        string `json:"kind"`     // "unlock" | "upgrade" | "tech" | "system" | "research" | "directive"
	TargetID    string `json:"targetId"` // floorId / deckId / moduleId / outpostId / techId / etc.
	TargetName  string `json:"targetName"`
	TargetLevel int    `json:"targetLevel"`
	StartedAt   int64  `json:"startedAt"`
	EndsAt      int64  `json:"endsAt"`
	TotalSec    int    `json:"totalSec"`
}

// FoundryJobSave represents a timed crafting job in the Orbital Space Station Foundry.
type FoundryJobSave struct {
	ID         string `json:"id"`
	RecipeID   string `json:"recipeId"`
	RecipeName string `json:"recipeName"`
	StartedAt  int64  `json:"startedAt"`
	EndsAt     int64  `json:"endsAt"`
	TotalSec   int    `json:"totalSec"`
	CrewBonus  bool   `json:"crewBonus,omitempty"`
}

// ==================== API View Structures ====================

type BuildJobView struct {
	ID           string `json:"id"`
	Realm        string `json:"realm"`
	Kind         string `json:"kind"`
	TargetID     string `json:"targetId"`
	TargetName   string `json:"targetName"`
	TargetLevel  int    `json:"targetLevel"`
	StartedAt    int64  `json:"startedAt"`
	EndsAt       int64  `json:"endsAt"`
	TotalSec     int    `json:"totalSec"`
	RemainingSec int    `json:"remainingSec"`
	ProgressPct  int    `json:"progressPct"`
	FreeFinish   bool   `json:"freeFinish"`
	Ready        bool   `json:"ready"`
}

type RealmQueueCapView struct {
	Used int `json:"used"`
	Max  int `json:"max"`
}

type EngineeringQueueView struct {
	Jobs                  []BuildJobView               `json:"jobs"`
	Caps                  map[string]RealmQueueCapView `json:"caps"`
	SpeedupSeconds        int                          `json:"speedupSeconds"`
	SpeedupPoolCapSec     int                          `json:"speedupPoolCapSec"`
	SpeedupDailyEarnedSec int                          `json:"speedupDailyEarnedSec"`
	SpeedupDailyCapSec    int                          `json:"speedupDailyCapSec"`
	FreeFinishThreshold   int                          `json:"freeFinishThresholdSec"`
	BuildSpeedBonusPct    int                          `json:"buildSpeedBonusPct"`
}

type CrewStarReqView struct {
	Shards      int   `json:"shards"`
	PromoBadges int   `json:"promoBadges"`
	XenoGenes   int64 `json:"xenoGenes"`
	StarCores   int   `json:"starCores"`
}

type CrewTrainReqView struct {
	TargetLevel int   `json:"targetLevel"`
	Points      int64 `json:"points"`
	StarDust    int64 `json:"starDust,omitempty"`
	OrbitAlloy  int64 `json:"orbitAlloy,omitempty"`
	Helium3     int64 `json:"helium3,omitempty"`
	IsMilestone bool  `json:"isMilestone,omitempty"`
	NextGainPct int   `json:"nextGainPct"`
}

type ChipUpgradeReqView struct {
	Dust           int64 `json:"dust"`
	Duplicates     int   `json:"duplicates"`
	LatticeCores   int   `json:"latticeCores"`
	CryoCrystals   int64 `json:"cryoCrystals"`
	StarCores      int   `json:"starCores"`
	IsBreakthrough bool  `json:"isBreakthrough"`
	TargetTierTag  string `json:"targetTierTag,omitempty"`
}

type VIPBreakthroughReqView struct {
	ComputeBeacons int    `json:"computeBeacons"`
	XenoGenes      int64  `json:"xenoGenes"`
	StarCores      int    `json:"starCores"`
	NextRankTitle  string `json:"nextRankTitle"`
	NextRankEn     string `json:"nextRankTitleEn"`
}

// ==================== Station Timed Foundry Catalog ====================

type StationFoundryRecipeDef struct {
	ID                   string `json:"id"`
	Name                 string `json:"name"`
	NameEn               string `json:"nameEn"`
	Subtitle             string `json:"subtitle"`
	SubtitleEn           string `json:"subtitleEn"`
	DurationSec          int    `json:"durationSec"`
	CostPoints           int64  `json:"costPoints,omitempty"`
	CostStarDust         int64  `json:"costStarDust,omitempty"`
	CostOrbitAlloy       int64  `json:"costOrbitAlloy,omitempty"`
	CostHelium3          int64  `json:"costHelium3,omitempty"`
	CostGaiaCores        int64  `json:"costGaiaCores,omitempty"`
	OutputMaterial       string `json:"outputMaterial"`
	OutputQty            int    `json:"outputQty"`
	OutputLabel          string `json:"outputLabel"`
	OutputLabelEn        string `json:"outputLabelEn"`
	RequiredModuleID     string `json:"requiredModuleId"`
	RequiredModuleLevel  int    `json:"requiredModuleLevel"`
}

type StationFoundryRecipeView struct {
	StationFoundryRecipeDef
	EffectiveDurationSec int    `json:"effectiveDurationSec"`
	Unlocked             bool   `json:"unlocked"`
	CanCraft             bool   `json:"canCraft"`
	LockReason           string `json:"lockReason,omitempty"`
}

type FoundryJobView struct {
	ID            string `json:"id"`
	RecipeID      string `json:"recipeId"`
	RecipeName    string `json:"recipeName"`
	OutputLabel   string `json:"outputLabel"`
	StartedAt     int64  `json:"startedAt"`
	EndsAt        int64  `json:"endsAt"`
	TotalSec      int    `json:"totalSec"`
	RemainingSec  int    `json:"remainingSec"`
	ProgressPct   int    `json:"progressPct"`
	FreeFinish    bool   `json:"freeFinish"`
	Ready         bool   `json:"ready"`
	CrewBonus     bool   `json:"crewBonus"`
}

var StationFoundryCatalog = []StationFoundryRecipeDef{
	{
		ID: "craft_promo_badge", Name: "轨道精材锻造", NameEn: "Forge Orbit Forgings",
		Subtitle: "小马 3★+ 升星、芯片突破、星舰升阶与星球登陆通用精材（需 O1 对接星港）",
		SubtitleEn: "Universal forging for Crew 3★+, Chip breakthroughs, Hull tiers & Conquest (Req O1)",
		DurationSec: 4500, CostPoints: 180, CostOrbitAlloy: 120,
		OutputMaterial: "promoBadges", OutputQty: 2, OutputLabel: "轨道精材 ×2", OutputLabelEn: "Orbit Forgings ×2",
		RequiredModuleID: "docking_port", RequiredModuleLevel: 1,
	},
	{
		ID: "craft_xeno_serum", Name: "异星源质提纯", NameEn: "Refine Xeno Essence",
		Subtitle: "微重力凝结异星源质，用于芯片 UR、小马 5★/6★、天团执政官与高阶星舰（需 O4 晶圆厂）",
		SubtitleEn: "Refines Xeno Essence for UR Chips, 5★/6★ Crew, Exarch & Hull III–IV (Req O4)",
		DurationSec: 10800, CostOrbitAlloy: 220, CostHelium3: 160,
		OutputMaterial: "xenoGenes", OutputQty: 30, OutputLabel: "异星源质 ×30", OutputLabelEn: "Xeno Essence ×30",
		RequiredModuleID: "wafer_foundry", RequiredModuleLevel: 1,
	},
	{
		ID: "craft_gaia_singularity", Name: "盖亚奇点熔核", NameEn: "Transmute Gaia Core",
		Subtitle: "将 P6 盖亚源核提纯为奇点星核 ×1 + 扭蛋币 ×2，终局永动核心（需 O6 主控环）",
		SubtitleEn: "Transmutes P6 Gaia Cores into 1 Star Core + 2 Gacha Tickets (Req O6)",
		DurationSec: 7200, CostOrbitAlloy: 240, CostGaiaCores: 2,
		OutputMaterial: "starCores", OutputQty: 1, OutputLabel: "奇点星核 ×1 + 2 扭蛋币", OutputLabelEn: "1 Star Core + 2 Tickets",
		RequiredModuleID: "command_ring", RequiredModuleLevel: 1,
	},
}

func stationFoundryRecipeByID(id string) (StationFoundryRecipeDef, bool) {
	for _, r := range StationFoundryCatalog {
		if r.ID == id {
			return r, true
		}
	}
	return StationFoundryRecipeDef{}, false
}

// foldLegacyMaterials idempotently consolidates retired material buckets into the 5 canonical
// strategic materials (chipDust, promoBadges, computeBeacons, xenoGenes, gaiaCores) with zero loss.
func foldLegacyMaterials(m *BunkerMaterialsSave) {
	if m == nil {
		return
	}
	if m.ChipDust < 0 {
		m.ChipDust = 0
	}
	if m.PromoBadges < 0 {
		m.PromoBadges = 0
	}
	if m.ComputeBeacons < 0 {
		m.ComputeBeacons = 0
	}
	if m.XenoGenes < 0 {
		m.XenoGenes = 0
	}
	if m.GaiaCores < 0 {
		m.GaiaCores = 0
	}
	if m.LatticeCores > 0 {
		m.PromoBadges += m.LatticeCores
	}
	if m.HullPlates > 0 {
		m.PromoBadges += m.HullPlates
	}
	if m.ColonyPods > 0 {
		m.PromoBadges += m.ColonyPods
	}
	if m.StarCharts > 0 {
		m.ComputeBeacons += m.StarCharts
	}
	if m.CryoCrystals > 0 {
		m.XenoGenes += m.CryoCrystals
	}
	if m.AntimatterAlloy > 0 {
		m.XenoGenes += m.AntimatterAlloy
	}
	if m.NebulaCapacitors > 0 {
		m.XenoGenes += m.NebulaCapacitors
	}
	m.LatticeCores = 0
	m.HullPlates = 0
	m.ColonyPods = 0
	m.StarCharts = 0
	m.CryoCrystals = 0
	m.AntimatterAlloy = 0
	m.NebulaCapacitors = 0
}

// ==================== Crew 6* Passives & Helpers ====================

type crewPassive2Spec struct {
	Label         string
	LabelEn       string
	BuildSpeedPct int
	GlobalYield   int
	CritPct       int
	OfflineHours  float64
	M1BonusPct    int
}

var bunkerCrewPassive2Map = map[string]crewPassive2Spec{
	"wrench_qiang":     {Label: "工坊与远征耗时 -4%", LabelEn: "Foundry & mission time -4%", BuildSpeedPct: 4},
	"tea_ju":           {Label: "全堡产速 +3% · 离线 +1h", LabelEn: "Global +3% · Offline +1h", GlobalYield: 3, OfflineHours: 1},
	"drill_zhuang":     {Label: "工坊与远征耗时 -5%", LabelEn: "Foundry & mission time -5%", BuildSpeedPct: 5},
	"code_xiaoma":      {Label: "M1 敲码产速 +12%", LabelEn: "M1 live coding +12%", M1BonusPct: 12},
	"model_broker":     {Label: "M1 敲码产速 +15%", LabelEn: "M1 live coding +15%", M1BonusPct: 15},
	"cryo_chen":        {Label: "收菜暴击率 +4%", LabelEn: "Collect crit +4%", CritPct: 4},
	"alch_laoma":       {Label: "全堡全局产速 +5%", LabelEn: "Global yield +5%", GlobalYield: 5},
	"vault_guard":      {Label: "全堡全局产速 +6%", LabelEn: "Global yield +6%", GlobalYield: 6},
	"tensor_sage":      {Label: "收菜暴击率 +5% · 产速 +4%", LabelEn: "Crit +5% · Global +4%", CritPct: 5, GlobalYield: 4},
	"dyson_chief":      {Label: "全文明离线蓄能 +2h", LabelEn: "All realms offline +2h", OfflineHours: 2},
	"star_admiral":     {Label: "全文明四基地产速 +5%", LabelEn: "All 4 realms yield +5%", GlobalYield: 5},
	"photon_rider":     {Label: "工坊与远征耗时 -5%", LabelEn: "Foundry & mission time -5%", BuildSpeedPct: 5},
	"antimatter_smith": {Label: "全堡产速 +6% · 工坊远征 -3%", LabelEn: "Global +6% · Ops -3%", GlobalYield: 6, BuildSpeedPct: 3},
	"warp_pilot":       {Label: "全堡全局产速 +7%", LabelEn: "Global yield +7%", GlobalYield: 7},
	"string_weaver":    {Label: "全堡全局产速 +8%", LabelEn: "Global yield +8%", GlobalYield: 8},
	"singularity_king": {Label: "工坊远征 -6% & 全堡产速 +8%", LabelEn: "Ops -6% & Global +8%", BuildSpeedPct: 6, GlobalYield: 8},
}

func bunkerCrewSynthShards(rarity string) int {
	switch rarity {
	case "SSR":
		return BunkerCrewSynthShardsSSR
	case "SR":
		return BunkerCrewSynthShardsSR
	default:
		return BunkerCrewSynthShardsR
	}
}

func bunkerCrewEffectiveRarity(baseRarity string, stars int) string {
	if stars < 5 {
		return baseRarity
	}
	switch baseRarity {
	case "R":
		return "SR"
	case "SR":
		return "SSR"
	case "SSR":
		return "UR"
	default:
		return baseRarity
	}
}

func bunkerCrewGradeForStars(stars int) string {
	if stars < 0 {
		stars = 0
	}
	if stars >= len(bunkerCrewStarGrades) {
		stars = len(bunkerCrewStarGrades) - 1
	}
	return bunkerCrewStarGrades[stars]
}

func bunkerCrewNextStarReq(stars int) *CrewStarReqView {
	if stars < 1 || stars >= BunkerCrewMaxStars {
		return nil
	}
	return &CrewStarReqView{
		Shards:      bunkerStarShards[stars],
		PromoBadges: bunkerStarPromoBadges[stars],
		XenoGenes:   bunkerStarXenoGenes[stars],
		StarCores:   bunkerStarCoresReq[stars],
	}
}

func bunkerCrewLevelCap(stars int) int {
	if stars < 1 {
		return bunkerCrewLevelCaps[1]
	}
	if stars >= len(bunkerCrewLevelCaps) {
		return BunkerCrewMaxLevel
	}
	return bunkerCrewLevelCaps[stars]
}

func bunkerCrewLevelMult(level int) float64 {
	if level < 1 {
		level = 1
	}
	if level > BunkerCrewMaxLevel {
		level = BunkerCrewMaxLevel
	}
	return 1.0 + float64(level-1)*0.02 + float64(level/10)*0.06
}

func bunkerCrewNextTrainReq(level int, stars int) *CrewTrainReqView {
	lv := max(1, min(BunkerCrewMaxLevel, level))
	capLv := bunkerCrewLevelCap(stars)
	if lv >= capLv || lv >= BunkerCrewMaxLevel {
		return nil
	}
	target := lv + 1
	pts := int64(math.Round(35.0 * math.Pow(1.075, float64(lv-1))))
	var dust, alloy, he3 int64
	switch {
	case lv >= 50:
		he3 = 40 + int64(lv-50)*12
	case lv >= 40:
		alloy = 35 + int64(lv-40)*10
	case lv >= 30:
		dust = 25 + int64(lv-30)*8
	}
	isMs := target%10 == 0
	gainPct := 2
	if isMs {
		gainPct = 8
	}
	return &CrewTrainReqView{
		TargetLevel: target,
		Points:      pts,
		StarDust:    dust,
		OrbitAlloy:  alloy,
		Helium3:     he3,
		IsMilestone: isMs,
		NextGainPct: gainPct,
	}
}

func bunkerOpsSpeedBonusPct(blob *BunkerUserBlob, now time.Time) int {
	if blob == nil {
		return 0
	}
	pct := bunkerBuildSpeedBonusPct(blob.Bunker) + computeGalaxyCrossBonuses(blob, now).BuildSpeedPct
	if pct > 40 {
		pct = 40
	}
	return pct
}

// ==================== Chip Lv.15 / Dust / Sub-Stats / UR Helpers ====================

type chipSubStatSpec struct {
	Sub1Label     string
	Sub1LabelEn   string
	Sub2Label     string
	Sub2LabelEn   string
	Sub1FloorPct  int
	Sub1BuildPct  int
	Sub1CritPct   int
	Sub2GlobalPct int
	Sub2ResPct    int
	Sub2OfflineH  float64
}

func bunkerChipSubStatsForDef(def BunkerChipDef) chipSubStatSpec {
	switch def.SetID {
	case "cryo":
		return chipSubStatSpec{
			Sub1Label: "Lv.5 副词条：暴击率 +3%", Sub1LabelEn: "Lv.5 Sub: Crit +3%",
			Sub2Label: "Lv.10 副词条：全堡产速 +5%", Sub2LabelEn: "Lv.10 Sub: Global +5%",
			Sub1CritPct: 3, Sub2GlobalPct: 5,
		}
	case "slacker":
		return chipSubStatSpec{
			Sub1Label: "Lv.5 副词条：工坊与远征耗时 -3%", Sub1LabelEn: "Lv.5 Sub: Foundry & mission time -3%",
			Sub2Label: "Lv.10 副词条：离线蓄能 +2h", Sub2LabelEn: "Lv.10 Sub: Offline +2h",
			Sub1BuildPct: 3, Sub2OfflineH: 2.0,
		}
	default: // singularity
		return chipSubStatSpec{
			Sub1Label: "Lv.5 副词条：本层产速 +8%", Sub1LabelEn: "Lv.5 Sub: Floor +8%",
			Sub2Label: "Lv.10 副词条：小马共鸣 +6%", Sub2LabelEn: "Lv.10 Sub: Crew sync +6%",
			Sub1FloorPct: 8, Sub2ResPct: 6,
		}
	}
}

func bunkerChipGrade(rarity string, level int) string {
	if level >= BunkerChipMaxLevel {
		return "UR"
	}
	if level >= 12 {
		return "SSS"
	}
	if level >= 10 {
		return "SS"
	}
	if level >= 5 {
		return "S"
	}
	if level >= 3 || rarity == "SSR" {
		return "A"
	}
	if rarity == "SR" {
		return "B"
	}
	return "C"
}

func bunkerChipDismantleDust(rarity string) int64 {
	switch rarity {
	case "SSR":
		return BunkerChipDismantleDustSSR
	case "SR":
		return BunkerChipDismantleDustSR
	default:
		return BunkerChipDismantleDustR
	}
}

func bunkerChipNextUpgradeReq(level int) *ChipUpgradeReqView {
	if level < 1 || level >= BunkerChipMaxLevel {
		return nil
	}
	dust := bunkerChipDustCosts[level]
	req := &ChipUpgradeReqView{Dust: dust}
	switch level {
	case 4: // Lv.4 -> Lv.5 breakthrough (unlocks Sub-Stat #1)
		req.Duplicates = 1
		req.LatticeCores = 2
		req.IsBreakthrough = true
		req.TargetTierTag = "S 突破 · 解锁副词条 1"
	case 9: // Lv.9 -> Lv.10 breakthrough (unlocks Sub-Stat #2)
		req.Duplicates = 2
		req.LatticeCores = 6
		req.IsBreakthrough = true
		req.TargetTierTag = "SS 突破 · 解锁副词条 2"
	case 14: // Lv.14 -> Lv.15 UR Ascension!
		req.Duplicates = 3
		req.CryoCrystals = 120
		req.StarCores = 1
		req.IsBreakthrough = true
		req.TargetTierTag = "UR 传奇重铸 · 全堡跨层光环"
	}
	return req
}

func bunkerChipScaleV2(level int) float64 {
	if level < 1 {
		level = 1
	}
	if level > BunkerChipMaxLevel {
		level = BunkerChipMaxLevel
	}
	base := 1.0 + float64(level-1)*0.11
	if level >= 5 {
		base += 0.08
	}
	if level >= 10 {
		base += 0.12
	}
	if level >= 15 {
		base += 0.25
	}
	return math.Round(base*100) / 100
}

// ==================== AI Squad Combat Level & Rank Helpers ====================

func bunkerVIPCombatLevelCap(rank int) int {
	r := max(0, min(BunkerVIPMaxRank, rank))
	return (r + 1) * 10
}

// bunkerVIPCombatLevelFromXP computes current combat level (capped at current rank ceiling)
// and progress toward the next level.
func bunkerVIPCombatLevelFromXP(xp int, rank int) (level int, curXP int, nextXP int, atRankCap bool) {
	capLv := bunkerVIPCombatLevelCap(rank)
	if xp < 0 {
		xp = 0
	}
	lv := 1
	rem := xp
	for lv < capLv {
		need := 40 + (lv-1)*18
		if rem < need {
			return lv, rem, need, false
		}
		rem -= need
		lv++
	}
	needCap := 40 + (capLv-1)*18
	if rem > needCap {
		rem = needCap
	}
	return capLv, rem, needCap, rank < BunkerVIPMaxRank
}

func bunkerVIPRankTitle(rank int) (string, string) {
	r := max(0, min(BunkerVIPMaxRank, rank))
	return bunkerVIPRankTitles[r], bunkerVIPRankTitlesEn[r]
}

func bunkerVIPBreakthroughReq(rank int) *VIPBreakthroughReqView {
	if rank < 0 || rank >= BunkerVIPMaxRank {
		return nil
	}
	zh, en := bunkerVIPRankTitle(rank + 1)
	return &VIPBreakthroughReqView{
		ComputeBeacons: bunkerVIPRankBeacons[rank],
		XenoGenes:      bunkerVIPRankXenoGenes[rank],
		StarCores:      bunkerVIPRankStarCores[rank],
		NextRankTitle:  zh,
		NextRankEn:     en,
	}
}

// ==================== Brisk Long-Term Build Duration Curves (30s .. 16h cap) ====================

func bunkerBuildSpeedBonusPct(b *BunkerCoreState) int {
	if b == nil {
		return 0
	}
	pct := 0
	// Crew 3*+ build speed passives
	for cid, cr := range b.Crew {
		if cr == nil || cr.Stars < 3 {
			continue
		}
		if spec, ok := bunkerCrewPassive2Map[cid]; ok {
			pct += spec.BuildSpeedPct
		}
	}
	// Chip Lv.5 slacker sub-stat build speed (deduped)
	seen := map[string]bool{}
	for _, f := range BunkerFloorCatalog {
		if f.ID == "surface" {
			continue
		}
		fs := b.Floors[f.ID]
		if fs == nil || !fs.Unlocked {
			continue
		}
		for _, cid := range fs.Chips {
			if seen[cid] {
				continue
			}
			cdef, ok := bunkerFindChip(cid)
			crec := b.Chips[cid]
			if !ok || crec == nil || crec.Count <= 0 || crec.Level < 5 {
				continue
			}
			seen[cid] = true
			pct += bunkerChipSubStatsForDef(cdef).Sub1BuildPct
		}
	}
	if pct > 30 {
		pct = 30
	}
	return pct
}

func applyBuildSpeedDiscount(rawSec int, speedPct int) int {
	if rawSec <= 30 {
		return max(30, rawSec)
	}
	eff := int(math.Round(float64(rawSec) * (1.0 - float64(min(30, max(0, speedPct)))/100.0)))
	if eff < 30 {
		eff = 30
	}
	if eff > BunkerMaxBuildDurationSec {
		eff = BunkerMaxBuildDurationSec
	}
	return eff
}

func bunkerFloorBuildDurationSec(floorIdx int, targetLevel int, isUnlock bool, speedPct int) int {
	// Instant brisk progression: upgrade & excavation wait timers removed.
	_, _, _, _ = floorIdx, targetLevel, isUnlock, speedPct
	return 0
}

func bunkerTechBuildDurationSec(targetLevel int, speedPct int) int {
	_, _ = targetLevel, speedPct
	return 0
}

func starshipBuildDurationSec(bayRank int, targetLevel int, isUnlock bool, speedPct int) int {
	_, _, _, _ = bayRank, targetLevel, isUnlock, speedPct
	return 0
}

func starshipSystemBuildDurationSec(targetLevel int, speedPct int) int {
	_, _ = targetLevel, speedPct
	return 0
}

func stationBuildDurationSec(bayRank int, targetLevel int, isUnlock bool, speedPct int) int {
	_, _, _, _ = bayRank, targetLevel, isUnlock, speedPct
	return 0
}

func stationResearchBuildDurationSec(targetLevel int, speedPct int) int {
	_, _ = targetLevel, speedPct
	return 0
}

func colonyBuildDurationSec(bayRank int, targetLevel int, isUnlock bool, speedPct int) int {
	_, _, _, _ = bayRank, targetLevel, isUnlock, speedPct
	return 0
}

func colonyDirectiveBuildDurationSec(targetLevel int, speedPct int) int {
	_, _ = targetLevel, speedPct
	return 0
}

// ==================== Queue Capacity & Settlement ====================

func realmQueueMaxSlots(blob *BunkerUserBlob, realm string) int {
	if blob == nil {
		return 1
	}
	switch realm {
	case "bunker":
		if blob.Bunker != nil && (blob.Bunker.Era >= 2 || blob.Bunker.Tech["drilling"] >= 5) {
			return 3
		}
		return 2
	case "starship":
		if blob.Starship != nil {
			hullSlots := starshipHullClassDef(max(1, blob.Starship.HullTier)).QueueSlots
			unlocked := 0
			for _, d := range blob.Starship.Decks {
				if d != nil && d.Unlocked {
					unlocked++
				}
			}
			legacySlots := 1
			if unlocked >= 5 {
				legacySlots = 2
			}
			return max(hullSlots, legacySlots)
		}
		return 1
	case "station":
		if blob.Station != nil && blob.Station.Modules["command_ring"] != nil && blob.Station.Modules["command_ring"].Level >= 3 {
			return 2
		}
		return 1
	case "colony":
		if blob.Colony != nil && blob.Colony.Outposts["geo_reactor"] != nil && blob.Colony.Outposts["geo_reactor"].Level >= 3 {
			return 2
		}
		return 1
	default:
		return 1
	}
}

func stationFoundryMaxSlots(st *StationCoreState) int {
	if st != nil && st.Modules["wafer_foundry"] != nil && st.Modules["wafer_foundry"].Level >= 3 {
		return 3
	}
	return 2
}

func findActiveBuildJob(blob *BunkerUserBlob, realm, kind, targetID string) *BuildJobSave {
	if blob == nil {
		return nil
	}
	for i := range blob.BuildQueue {
		j := &blob.BuildQueue[i]
		if j.Realm == realm && j.TargetID == targetID && (kind == "" || j.Kind == kind) {
			return j
		}
	}
	return nil
}

func countRealmActiveJobs(blob *BunkerUserBlob, realm string) int {
	if blob == nil {
		return 0
	}
	n := 0
	for _, j := range blob.BuildQueue {
		if j.Realm == realm {
			n++
		}
	}
	return n
}

func toBuildJobView(j BuildJobSave, nowMs int64) BuildJobView {
	remMs := j.EndsAt - nowMs
	if remMs < 0 {
		remMs = 0
	}
	remSec := int((remMs + 999) / 1000)
	totalSec := max(1, j.TotalSec)
	elapsedSec := max(0, totalSec-remSec)
	pct := min(100, int(math.Round(float64(elapsedSec)/float64(totalSec)*100.0)))
	if remSec == 0 {
		pct = 100
	}
	return BuildJobView{
		ID:           j.ID,
		Realm:        j.Realm,
		Kind:         j.Kind,
		TargetID:     j.TargetID,
		TargetName:   j.TargetName,
		TargetLevel:  j.TargetLevel,
		StartedAt:    j.StartedAt,
		EndsAt:       j.EndsAt,
		TotalSec:     totalSec,
		RemainingSec: remSec,
		ProgressPct:  pct,
		FreeFinish:   remSec > 0 && remSec <= BunkerFreeFinishThresholdSec,
		Ready:        remSec == 0,
	}
}

func computeEngineeringQueueView(blob *BunkerUserBlob, daily *BunkerDailySave, now time.Time) EngineeringQueueView {
	nowMs := now.UnixMilli()
	jobs := make([]BuildJobView, 0, len(blob.BuildQueue))
	used := map[string]int{"bunker": 0, "starship": 0, "station": 0, "colony": 0}
	for _, j := range blob.BuildQueue {
		used[j.Realm]++
		jobs = append(jobs, toBuildJobView(j, nowMs))
	}
	caps := map[string]RealmQueueCapView{
		"bunker":   {Used: used["bunker"], Max: realmQueueMaxSlots(blob, "bunker")},
		"starship": {Used: used["starship"], Max: realmQueueMaxSlots(blob, "starship")},
		"station":  {Used: used["station"], Max: realmQueueMaxSlots(blob, "station")},
		"colony":   {Used: used["colony"], Max: realmQueueMaxSlots(blob, "colony")},
	}
	speedupSec := 0
	if blob != nil && blob.Bunker != nil {
		speedupSec = max(0, blob.Bunker.SpeedupSeconds)
	}
	earnedToday := 0
	if daily != nil {
		earnedToday = max(0, daily.SpeedupTokensEarnedSec)
	}
	return EngineeringQueueView{
		Jobs:                  jobs,
		Caps:                  caps,
		SpeedupSeconds:        speedupSec,
		SpeedupPoolCapSec:     BunkerTokenSpeedupPoolCapSec,
		SpeedupDailyEarnedSec: earnedToday,
		SpeedupDailyCapSec:    BunkerTokenSpeedupDailyCapSec,
		FreeFinishThreshold:   BunkerFreeFinishThresholdSec,
		BuildSpeedBonusPct:    min(40, bunkerBuildSpeedBonusPct(blob.Bunker)+computeGalaxyCrossBonuses(blob, now).BuildSpeedPct),
	}
}

// settleCompletedBuildJobsTx auto-completes every legacy queued build job across all 4 realms
// immediately (upgrade wait timers were removed so stuck legacy queues resolve cleanly on load).
func settleCompletedBuildJobsTx(ctx context.Context, db *dbent.Client, actor BunkerActor, rec *BunkerUserRecord, now time.Time) int {
	if rec == nil || rec.Blob == nil || len(rec.Blob.BuildQueue) == 0 {
		return 0
	}
	day := bunkerShanghaiDayKey(now)
	daily := ensureBunkerDaily(rec.Blob, day)
	completed := 0
	for _, j := range rec.Blob.BuildQueue {
		completed++
		applyCompletedBuildJobTx(ctx, db, actor, rec, daily, j, now)
	}
	if completed > 0 {
		rec.Blob.BuildQueue = nil
	}
	return completed
}

func applyImmediateBuildJobTx(ctx context.Context, db *dbent.Client, actor BunkerActor, rec *BunkerUserRecord, j BuildJobSave, now time.Time) int64 {
	day := bunkerShanghaiDayKey(now)
	daily := ensureBunkerDaily(rec.Blob, day)
	return applyCompletedBuildJobTx(ctx, db, actor, rec, daily, j, now)
}

func applyCompletedBuildJobTx(ctx context.Context, db *dbent.Client, actor BunkerActor, rec *BunkerUserRecord, daily *BunkerDailySave, j BuildJobSave, now time.Time) int64 {
	b := rec.Blob.Bunker
	var sitePointsAwarded int64
	switch j.Realm {
	case "bunker":
		switch j.Kind {
		case "unlock":
			if fdef, _, ok := bunkerFindFloor(j.TargetID); ok {
				if cur := b.Floors[fdef.ID]; cur == nil || !cur.Unlocked {
					b.Floors[fdef.ID] = &BunkerFloorSave{Unlocked: true, Level: 1, Chips: []string{}}
					b.Stats.TotalUpgrades++
					if daily.UpgradesToday == 0 {
						bunkerAddPoints(rec, 10)
						bunkerAddSeasonXP(rec, 45)
					}
					daily.UpgradesToday++
					bunkerAddSeasonXP(rec, 25)
					if db != nil {
						switch fdef.ID {
						case "b5":
							if awarded, _ := bunkerAwardOneTimeSiteMilestoneTx(ctx, db, actor, rec, "unlock_b5", BunkerSiteMilestoneB5Points, "地堡首次掘穿 B5 液氮实验室里程碑奖励"); awarded > 0 {
								sitePointsAwarded += awarded
							}
						case "b10":
							if awarded, _ := bunkerAwardOneTimeSiteMilestoneTx(ctx, db, actor, rec, "unlock_b10", BunkerSiteMilestoneB10Points, "地堡首次掘穿 B10 星际中继母舰港里程碑奖励"); awarded > 0 {
								sitePointsAwarded += awarded
							}
						}
					}
				}
			}
		case "upgrade":
			if fdef, _, ok := bunkerFindFloor(j.TargetID); ok {
				cur := b.Floors[fdef.ID]
				maxLv := bunkerFloorMaxLevelForEra(fdef.MaxLevel, b.Era)
				if cur != nil && cur.Unlocked && cur.Level < maxLv {
					cur.Level = min(maxLv, max(cur.Level+1, j.TargetLevel))
					b.Stats.TotalUpgrades++
					if daily.UpgradesToday == 0 {
						bunkerAddPoints(rec, 10)
						bunkerAddSeasonXP(rec, 45)
					}
					daily.UpgradesToday++
					bunkerAddSeasonXP(rec, 15)
				}
			}
		case "tech":
			if tdef, ok := bunkerFindTech(j.TargetID); ok {
				cur := b.Tech[tdef.ID]
				if cur < tdef.MaxLevel {
					b.Tech[tdef.ID] = min(tdef.MaxLevel, max(cur+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 15)
				}
			}
		}
	case "starship":
		st := normalizeStarshipCoreState(rec.Blob.Starship, now.UnixMilli())
		switch j.Kind {
		case "unlock":
			if ddef, ok := starshipDeckDefByID(j.TargetID); ok {
				if cur := st.Decks[ddef.ID]; cur == nil || !cur.Unlocked {
					st.Decks[ddef.ID] = &StarshipDeckSave{Unlocked: true, Level: 1}
					bunkerAddSeasonXP(rec, 35)
				}
			}
		case "upgrade":
			if ddef, ok := starshipDeckDefByID(j.TargetID); ok {
				if cur := st.Decks[ddef.ID]; cur != nil && cur.Unlocked && cur.Level < ddef.MaxLevel {
					cur.Level = min(ddef.MaxLevel, max(cur.Level+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 25)
				}
			}
		case "system":
			if sdef, ok := starshipSystemDefByID(j.TargetID); ok {
				cur := st.Systems[sdef.ID]
				if cur < sdef.MaxLevel {
					st.Systems[sdef.ID] = min(sdef.MaxLevel, max(cur+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 30)
				}
			}
		}
		rec.Blob.Starship = st
	case "station":
		st := normalizeStationCoreState(rec.Blob.Station, now)
		switch j.Kind {
		case "unlock":
			if mdef, ok := stationModuleDefByID(j.TargetID); ok {
				if cur := st.Modules[mdef.ID]; cur == nil || !cur.Unlocked {
					st.Modules[mdef.ID] = &StationModuleSave{Unlocked: true, Level: 1}
					bunkerAddSeasonXP(rec, 35)
				}
			}
		case "upgrade":
			if mdef, ok := stationModuleDefByID(j.TargetID); ok {
				if cur := st.Modules[mdef.ID]; cur != nil && cur.Unlocked && cur.Level < mdef.MaxLevel {
					cur.Level = min(mdef.MaxLevel, max(cur.Level+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 25)
				}
			}
		case "research":
			if rdef, ok := stationResearchDefByID(j.TargetID); ok {
				cur := st.Research[rdef.ID]
				if cur < rdef.MaxLevel {
					st.Research[rdef.ID] = min(rdef.MaxLevel, max(cur+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 30)
				}
			}
		}
		rec.Blob.Station = st
	case "colony":
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		switch j.Kind {
		case "unlock":
			if odef, ok := colonyOutpostDefByID(j.TargetID); ok {
				if cur := col.Outposts[odef.ID]; cur == nil || !cur.Unlocked {
					col.Outposts[odef.ID] = &ColonyOutpostSave{Unlocked: true, Level: 1}
					bunkerAddSeasonXP(rec, 45)
				}
			}
		case "upgrade":
			if odef, ok := colonyOutpostDefByID(j.TargetID); ok {
				if cur := col.Outposts[odef.ID]; cur != nil && cur.Unlocked && cur.Level < odef.MaxLevel {
					cur.Level = min(odef.MaxLevel, max(cur.Level+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 35)
				}
			}
		case "directive":
			if ddef, ok := colonyDirectiveDefByID(j.TargetID); ok {
				cur := col.Directives[ddef.ID]
				if cur < ddef.MaxLevel {
					col.Directives[ddef.ID] = min(ddef.MaxLevel, max(cur+1, j.TargetLevel))
					bunkerAddSeasonXP(rec, 40)
				}
			}
		case "planet_clear", "planet_place", "planet_upgrade":
			applyPlanetBuildJobCompletion(rec, j)
		}
		rec.Blob.Colony = col
	}
	return sitePointsAwarded
}

// ==================== Sub2API Real Token Speedup & VIP Model Combat XP Sync ====================

// syncSub2APIRealtimeProgress translates incremental real Sub2API token usage into:
// 1. Engineering Speedup Seconds (100K tokens = 5m, capped at 180m/day)
// 2. AI Squad real combat XP for each active model family (25K tokens = 1 XP, capped at 120 XP/VIP/day)
// Returns true if state changed and should be persisted.
func syncSub2APIRealtimeProgress(rec *BunkerUserRecord, tokens BunkerTokenContext, now time.Time) bool {
	if rec == nil || rec.Blob == nil || rec.Blob.Bunker == nil {
		return false
	}
	b := rec.Blob.Bunker
	daily := ensureBunkerDaily(rec.Blob, bunkerShanghaiDayKey(now))
	changed := false

	// 1. Engineering Speedup pool from personal lifetime Sub2API tokens
	lifetime := bunkerMax64(0, tokens.PersonalLifetimeTokens)
	if lifetime > 0 {
		if !b.SpeedupBaselineInit {
			// Initialize baseline cleanly & grant welcome 15m bonus if user already has Sub2API usage
			b.SpeedupBaselineInit = true
			b.LastSpeedupTokens = lifetime
			if b.SpeedupSeconds < 900 {
				b.SpeedupSeconds = min(BunkerTokenSpeedupPoolCapSec, b.SpeedupSeconds+900)
			}
			changed = true
		} else if lifetime > b.LastSpeedupTokens {
			delta := lifetime - b.LastSpeedupTokens
			blocks := delta / 100_000
			if blocks > 0 {
				remainDaily := max(0, BunkerTokenSpeedupDailyCapSec-daily.SpeedupTokensEarnedSec)
				rawAdd := int(min(int64(remainDaily), blocks*int64(BunkerTokenSpeedupPer100KSec)))
				b.LastSpeedupTokens += blocks * 100_000
				if rawAdd > 0 {
					daily.SpeedupTokensEarnedSec += rawAdd
					b.SpeedupSeconds = min(BunkerTokenSpeedupPoolCapSec, b.SpeedupSeconds+rawAdd)
				}
				changed = true
			}
		}
	}

	// 2. AI Squad real combat XP from live Sub2API active models
	if len(tokens.ActiveModels) > 0 {
		if b.VIPCombatXP == nil {
			b.VIPCombatXP = map[string]int{}
		}
		if b.LastModelSyncTokens == nil {
			b.LastModelSyncTokens = map[string]int64{}
		}
		if daily.VIPModelXPAdded == nil {
			daily.VIPModelXPAdded = map[string]int{}
		}
		// Aggregate 24h tokens per mapped VIP
		vipTokens := map[string]int64{}
		for _, am := range tokens.ActiveModels {
			vipID := am.VIPID
			if vipID == "" {
				vipID, _ = MapModelToSquadVIP(am.Model)
			}
			if vipID == "" {
				continue
			}
			t := am.Tokens24h
			if t <= 0 {
				t = am.Tokens7d / 7
			}
			if t > 0 {
				vipTokens[vipID] += t
			}
		}
		for vipID, cur24h := range vipTokens {
			prev := b.LastModelSyncTokens[vipID]
			// Handle rolling 24h window reset gracefully
			delta := cur24h - prev
			if cur24h < prev {
				delta = cur24h
			}
			if delta >= BunkerVIPModelTokensPerXP {
				xpUnits := int(delta / BunkerVIPModelTokensPerXP)
				remainCap := max(0, BunkerVIPModelXPDailyCap-daily.VIPModelXPAdded[vipID])
				addXP := min(remainCap, xpUnits)
				b.LastModelSyncTokens[vipID] = cur24h
				if addXP > 0 {
					b.VIPCombatXP[vipID] += addXP
					daily.VIPModelXPAdded[vipID] += addXP
					// Automatically mark VIP as met when you actively call their model!
					if b.VIPsMet[vipID] == 0 {
						b.VIPsMet[vipID] = 1
					}
					changed = true
				}
			}
		}
	}
	return changed
}

// ==================== V2 / Economy v4 Non-Destructive Material Migration ====================

// seedV4MaterialsIfNeeded runs idempotently once on existing pre-v4 saves so players transition
// smoothly into Haolema 2.0 with fair starter cultivation materials proportional to their progress.
func seedV4MaterialsIfNeeded(rec *BunkerUserRecord) bool {
	if rec == nil || rec.Blob == nil || rec.Blob.Bunker == nil {
		return false
	}
	b := rec.Blob.Bunker
	if b.V2MaterialsSeeded {
		return false
	}
	b.V2MaterialsSeeded = true
	if b.EconomyVersion < BunkerEconomyVersion {
		b.EconomyVersion = BunkerEconomyVersion
	}

	unlockedUG := countBunkerDiggableUnlocked(b)
	totalLv := 0
	for _, f := range BunkerFloorCatalog {
		if fs := b.Floors[f.ID]; fs != nil && fs.Unlocked {
			totalLv += fs.Level
		}
	}
	chipsOwned := 0
	for _, ch := range b.Chips {
		if ch != nil && ch.Count > 0 {
			chipsOwned++
		}
	}
	vipsMet := 0
	for _, cnt := range b.VIPsMet {
		if cnt > 0 {
			vipsMet++
		}
	}

	// Brand-new account vs established player
	isVeteran := unlockedUG > 2 || b.Era > 1 || totalLv > 6 || (rec.Blob.Starship != nil && rec.Blob.Starship.Launched)
	if isVeteran {
		b.Materials.ChipDust += int64(min(600, max(80, chipsOwned*25+totalLv*3)))
		b.Materials.PromoBadges += min(22, max(4, b.Era*4+unlockedUG/2))
		b.Materials.ComputeBeacons += min(10, max(2, vipsMet+b.Era))
		b.SpeedupSeconds = min(BunkerTokenSpeedupPoolCapSec, max(b.SpeedupSeconds, 1800)) // 30m welcome speedup
		if rec.Blob.Colony != nil && rec.Blob.Colony.Launched {
			b.Materials.XenoGenes += 80
		}
	} else {
		if b.Materials.ChipDust < 40 {
			b.Materials.ChipDust = 40
		}
		if b.SpeedupSeconds < 600 {
			b.SpeedupSeconds = 600 // 10m starter speedup
		}
	}

	// Seed initial VIP combat XP from existing affinity so veteran bond work carries forward!
	if b.VIPCombatXP == nil {
		b.VIPCombatXP = map[string]int{}
	}
	for vipID, aff := range b.VIPAffinity {
		if aff > 0 && b.VIPCombatXP[vipID] == 0 {
			b.VIPCombatXP[vipID] = min(400, aff)
		}
	}
	return true
}

// ==================== Haolema 2.0 Stage 1 Action Endpoints ====================

// BunkerSpeedupJob applies either Free <=5m Instant Finish or Sub2API Real Token Engineering Speedup
// to any active build job (across all 4 realms) OR any active Space Station Foundry crafting job.
func (s *UsageService) BunkerSpeedupJob(ctx context.Context, actor BunkerActor, jobID string, mode string, seconds int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	jobID = strings.TrimSpace(jobID)
	mode = strings.ToLower(strings.TrimSpace(mode))
	if mode == "" {
		mode = "auto"
	}
	if jobID == "" {
		return nil, bunkerBadRequest("invalid_job", "请指定要加速的工程或锻造任务")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		syncSub2APIRealtimeProgress(rec, actor.tokenContext(0), now)

		// Locate job in BuildQueue, Station FoundryQueue, Galaxy ActiveConquest, Starship ActiveVoyage, or Bunker Expeditions
		var (
			buildIdx      = -1
			foundryIdx    = -1
			expIdx        = -1
			conquestMatch = false
			voyageMatch   = false
			endsAt        int64
			targetName    string
		)
		for i := range rec.Blob.BuildQueue {
			if rec.Blob.BuildQueue[i].ID == jobID {
				buildIdx = i
				endsAt = rec.Blob.BuildQueue[i].EndsAt
				targetName = rec.Blob.BuildQueue[i].TargetName
				break
			}
		}
		if buildIdx < 0 && rec.Blob.Station != nil {
			for i := range rec.Blob.Station.FoundryQueue {
				if rec.Blob.Station.FoundryQueue[i].ID == jobID {
					foundryIdx = i
					endsAt = rec.Blob.Station.FoundryQueue[i].EndsAt
					targetName = rec.Blob.Station.FoundryQueue[i].RecipeName
					break
				}
			}
		}
		if buildIdx < 0 && foundryIdx < 0 && rec.Blob.Galaxy != nil && rec.Blob.Galaxy.ActiveConquest != nil && rec.Blob.Galaxy.ActiveConquest.ID == jobID {
			conquestMatch = true
			endsAt = rec.Blob.Galaxy.ActiveConquest.EndsAt
			targetName = "星域远征占领"
			if pdef, ok := galaxyPlanetDefByID(rec.Blob.Galaxy.ActiveConquest.PlanetID); ok {
				targetName = fmt.Sprintf("星域占领 · %s %s", pdef.Code, pdef.Name)
			}
		}
		if buildIdx < 0 && foundryIdx < 0 && !conquestMatch && rec.Blob.Starship != nil && rec.Blob.Starship.ActiveVoyage != nil &&
			(rec.Blob.Starship.ActiveVoyage.ID == jobID || jobID == "starship_voyage") {
			voyageMatch = true
			endsAt = rec.Blob.Starship.ActiveVoyage.EndsAt
			targetName = "星舰深空航线"
			if rdef, ok := starshipRouteDefByID(rec.Blob.Starship.ActiveVoyage.RouteID); ok {
				targetName = fmt.Sprintf("星舰航线 · %s", rdef.Name)
			}
		}
		if buildIdx < 0 && foundryIdx < 0 && !conquestMatch && !voyageMatch && rec.Blob.Bunker != nil {
			for i := range rec.Blob.Bunker.Expeditions {
				if rec.Blob.Bunker.Expeditions[i].ID == jobID {
					expIdx = i
					endsAt = rec.Blob.Bunker.Expeditions[i].EndsAt
					targetName = "小马远征"
					if mDef, ok := bunkerFindExpedition(rec.Blob.Bunker.Expeditions[i].MissionID); ok {
						targetName = fmt.Sprintf("小马远征 · %s", mDef.Name)
					}
					break
				}
			}
		}
		if buildIdx < 0 && foundryIdx < 0 && !conquestMatch && !voyageMatch && expIdx < 0 {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"completed": true, "alreadyDone": true, "engagement": view}
			return nil
		}

		remSec := int((maxInt64(0, endsAt-nowMs) + 999) / 1000)
		usedFree := false
		spentSpeedupSec := 0
		finished := false

		if remSec <= BunkerFreeFinishThresholdSec {
			// Free instant finish!
			usedFree = true
			finished = true
			endsAt = nowMs
		} else {
			if mode == "free" {
				return bunkerBadRequest("not_free_yet", fmt.Sprintf("剩余 %d 分 %d 秒，进入 5 分钟内方可免费秒完", remSec/60, remSec%60))
			}
			pool := rec.Blob.Bunker.SpeedupSeconds
			if pool <= 0 {
				return bunkerBadRequest("no_speedup_pool", "当前暂无可用的算力加速时长（在 Sub2API 调用模型每 100K Token 自动累积 +5 分钟）")
			}
			// Spend only what's needed to reach free-finish threshold (or full finish), so tokens are never wasted!
			needToFree := max(1, remSec-BunkerFreeFinishThresholdSec)
			applySec := pool
			if seconds > 0 && seconds < applySec {
				applySec = seconds
			}
			if applySec >= needToFree {
				spentSpeedupSec = needToFree
				endsAt = nowMs
				usedFree = true
				finished = true
			} else {
				spentSpeedupSec = applySec
				endsAt -= int64(applySec) * 1000
				if endsAt <= nowMs {
					endsAt = nowMs
					finished = true
				}
			}
			rec.Blob.Bunker.SpeedupSeconds -= spentSpeedupSec
		}

		if buildIdx >= 0 {
			rec.Blob.BuildQueue[buildIdx].EndsAt = endsAt
			if finished {
				settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
			}
		} else if foundryIdx >= 0 {
			rec.Blob.Station.FoundryQueue[foundryIdx].EndsAt = endsAt
		} else if conquestMatch && rec.Blob.Galaxy != nil && rec.Blob.Galaxy.ActiveConquest != nil {
			rec.Blob.Galaxy.ActiveConquest.EndsAt = endsAt
		} else if voyageMatch && rec.Blob.Starship != nil && rec.Blob.Starship.ActiveVoyage != nil {
			rec.Blob.Starship.ActiveVoyage.EndsAt = endsAt
		} else if expIdx >= 0 && rec.Blob.Bunker != nil && expIdx < len(rec.Blob.Bunker.Expeditions) {
			rec.Blob.Bunker.Expeditions[expIdx].EndsAt = endsAt
		}

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"jobId":           jobID,
			"targetName":      targetName,
			"usedFree":        usedFree,
			"spentSpeedupSec": spentSpeedupSec,
			"completed":       finished,
			"remainingPool":   rec.Blob.Bunker.SpeedupSeconds,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

// BunkerSyncQueues settles any completed construction jobs and syncs Sub2API token progress.
func (s *UsageService) BunkerSyncQueues(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settled := settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		synced := syncSub2APIRealtimeProgress(rec, actor.tokenContext(0), now)
		if settled > 0 || synced || rec.Squished {
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"settledCount": settled,
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

// BunkerExchangeGachaTicket exchanges TokenCoins for at most 2 Gacha Tickets per day (150 / 300 TC).
func (s *UsageService) BunkerExchangeGachaTicket(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		if daily.TicketExchangesToday >= BunkerTicketExchangeDailyCap {
			return bunkerBadRequest("ticket_exchange_cap", fmt.Sprintf("今日词元币换取扭蛋币已达上限（%d/%d），明日重置", daily.TicketExchangesToday, BunkerTicketExchangeDailyCap))
		}
		cost := bunkerTicketExchangeCosts[min(len(bunkerTicketExchangeCosts)-1, daily.TicketExchangesToday)]
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，兑换第 %d 枚扭蛋币需 %d 词元币", daily.TicketExchangesToday+1, cost))
		}
		rec.GamePoints -= cost
		rec.Blob.Bunker.Gacha.Tickets++
		daily.TicketExchangesToday++
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"exchanged":      true,
			"cost":           cost,
			"exchangedToday": daily.TicketExchangesToday,
			"tickets":        rec.Blob.Bunker.Gacha.Tickets,
			"balance":        rec.GamePoints,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

// BunkerDismantleChip dismantles surplus duplicate chip copies (keeping >= 1 copy) into ChipDust.
// When chipID == "" (or batch == true), dismantles all surplus copies across the inventory.
func (s *UsageService) BunkerDismantleChip(ctx context.Context, actor BunkerActor, chipID string, batchAll bool) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	chipID = strings.TrimSpace(chipID)
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		totalChips := 0
		totalDust := int64(0)
		dismantleOne := func(def BunkerChipDef, countToBreak int) {
			cRec := rec.Blob.Bunker.Chips[def.ID]
			if cRec == nil || cRec.Count <= 1 {
				return
			}
			surplus := cRec.Count - 1
			take := surplus
			if countToBreak > 0 && countToBreak < take {
				take = countToBreak
			}
			cRec.Count -= take
			totalChips += take
			totalDust += int64(take) * bunkerChipDismantleDust(def.Rarity)
		}

		if batchAll || chipID == "" {
			for _, def := range BunkerChipCatalog {
				dismantleOne(def, 0)
			}
		} else {
			def, ok := bunkerFindChip(chipID)
			if !ok {
				return bunkerBadRequest("unknown_chip", "未知芯片")
			}
			dismantleOne(def, 1)
		}

		if totalChips == 0 {
			return bunkerBadRequest("no_surplus_chips", "暂无可分解的富余芯片（每种芯片至少会保留 1 枚本体）")
		}
		rec.Blob.Bunker.Materials.ChipDust += totalDust
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"dismantledCount": totalChips,
			"gainedDust":      totalDust,
			"chipDust":        rec.Blob.Bunker.Materials.ChipDust,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

// BunkerBreakthroughVIP promotes an AI Squad member to the next rank (见习→核心→首席→传奇→执政官)
// once they reach their current rank's combat level ceiling.
func (s *UsageService) BunkerBreakthroughVIP(ctx context.Context, actor BunkerActor, vipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindVIP(strings.TrimSpace(vipID))
	if !ok {
		return nil, bunkerBadRequest("unknown_vip", "未知 AI 天团角色")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		b := rec.Blob.Bunker
		if b.VIPRank == nil {
			b.VIPRank = map[string]int{}
		}
		if b.VIPCombatXP == nil {
			b.VIPCombatXP = map[string]int{}
		}
		rank := b.VIPRank[def.ID]
		if rank >= BunkerVIPMaxRank {
			return bunkerBadRequest("vip_max_rank", fmt.Sprintf("%s 已晋升至最高位阶「执政官」", def.Name))
		}
		lv, _, _, atCap := bunkerVIPCombatLevelFromXP(b.VIPCombatXP[def.ID], rank)
		if !atCap {
			capLv := bunkerVIPCombatLevelCap(rank)
			return bunkerBadRequest("vip_level_not_ready", fmt.Sprintf("%s 需先达到 Lv.%d 才可位阶突破（当前 Lv.%d，调用对应模型或投喂饮品可涨实战经验）", def.Name, capLv, lv))
		}
		req := bunkerVIPBreakthroughReq(rank)
		if b.Materials.ComputeBeacons < req.ComputeBeacons {
			return bunkerBadRequest("insufficient_beacons", fmt.Sprintf("算力信标不足，需 %d 枚（星舰深空航线掉落）", req.ComputeBeacons))
		}
		if b.Materials.XenoGenes < req.XenoGenes {
			return bunkerBadRequest("insufficient_xeno_genes", fmt.Sprintf("星际基因不足，需 %d 份（太空站工坊培育 / P3 星球开采）", req.XenoGenes))
		}
		if b.StarCores < req.StarCores {
			return bunkerBadRequest("insufficient_star_cores", fmt.Sprintf("奇点星核不足，需 %d 枚", req.StarCores))
		}
		b.Materials.ComputeBeacons -= req.ComputeBeacons
		b.Materials.XenoGenes -= req.XenoGenes
		b.StarCores -= req.StarCores
		b.VIPRank[def.ID] = rank + 1
		bunkerAddSeasonXP(rec, 60)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		newTitle, _ := bunkerVIPRankTitle(rank + 1)
		out = map[string]any{
			"vipId":        def.ID,
			"newRank":      rank + 1,
			"newRankTitle": newTitle,
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

// ==================== Space Station Timed Foundry & Cross-Base Crew Dispatch ====================

func (s *UsageService) StationStartFoundry(ctx context.Context, actor BunkerActor, recipeID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	rdef, ok := stationFoundryRecipeByID(strings.TrimSpace(recipeID))
	if !ok {
		return nil, bunkerBadRequest("invalid_recipe", "未知的轨道工坊配方")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		ship := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		mod := st.Modules[rdef.RequiredModuleID]
		if mod == nil || !mod.Unlocked || mod.Level < rdef.RequiredModuleLevel {
			mName := rdef.RequiredModuleID
			if mdef, mOK := stationModuleDefByID(rdef.RequiredModuleID); mOK {
				mName = fmt.Sprintf("%s %s", mdef.Code, mdef.Name)
			}
			return bunkerBadRequest("foundry_recipe_locked", fmt.Sprintf("需先将 %s 升至 Lv.%d 解锁该配方", mName, rdef.RequiredModuleLevel))
		}
		maxSlots := stationFoundryMaxSlots(st)
		if len(st.FoundryQueue) >= maxSlots {
			return bunkerBadRequest("foundry_queue_full", fmt.Sprintf("轨道工坊制造线已满（%d/%d），请待完工领取或升级 O4 扩充产线", len(st.FoundryQueue), maxSlots))
		}
		if rec.GamePoints < rdef.CostPoints {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，需 %d 词元币", rdef.CostPoints))
		}
		if ship.StarDust < rdef.CostStarDust {
			return bunkerBadRequest("insufficient_stardust", fmt.Sprintf("曲率星尘不足，需 %d 星尘", rdef.CostStarDust))
		}
		if st.OrbitAlloy < rdef.CostOrbitAlloy {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，需 %d 晶圆", rdef.CostOrbitAlloy))
		}
		if col.Helium3 < rdef.CostHelium3 {
			return bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，需 %d 氦-3", rdef.CostHelium3))
		}
		if rdef.CostGaiaCores > 0 && rec.Blob.Bunker.Materials.GaiaCores < rdef.CostGaiaCores {
			return bunkerBadRequest("insufficient_gaia_cores", fmt.Sprintf("盖亚源核不足，需 %d 枚（P6 盖亚母星产出）", rdef.CostGaiaCores))
		}

		rec.GamePoints -= rdef.CostPoints
		ship.StarDust -= rdef.CostStarDust
		st.OrbitAlloy -= rdef.CostOrbitAlloy
		col.Helium3 -= rdef.CostHelium3
		rec.Blob.Bunker.Materials.GaiaCores -= rdef.CostGaiaCores

		hasCrewBonus := stationHasValid4StarCrew(st, rec.Blob.Bunker)
		durSec := rdef.DurationSec
		if hasCrewBonus {
			durSec = int(math.Round(float64(durSec) * 0.85))
		}
		// O4 Wafer Foundry also shaves -2%/Lv off crafting duration (up to -20%)
		if o4 := st.Modules["wafer_foundry"]; o4 != nil && o4.Unlocked {
			o4Red := min(20, o4.Level*2)
			durSec = int(math.Round(float64(durSec) * (1.0 - float64(o4Red)/100.0)))
		}
		// Repurposed ops speed bonus (Crew 3* passives + Slacker chip Lv.5 + P5/XenoLab empire bonus)
		if opsRed := bunkerOpsSpeedBonusPct(rec.Blob, now); opsRed > 0 {
			durSec = int(math.Round(float64(durSec) * (1.0 - float64(opsRed)/100.0)))
		}
		durSec = max(300, durSec)

		job := FoundryJobSave{
			ID:         fmt.Sprintf("fnd_%d_%d", nowMs, len(st.FoundryQueue)+1),
			RecipeID:   rdef.ID,
			RecipeName: rdef.Name,
			StartedAt:  nowMs,
			EndsAt:     nowMs + int64(durSec)*1000,
			TotalSec:   durSec,
			CrewBonus:  hasCrewBonus,
		}
		st.FoundryQueue = append(st.FoundryQueue, job)
		rec.Blob.Starship = ship
		rec.Blob.Station = st
		rec.Blob.Colony = col

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"started":    true,
			"jobId":      job.ID,
			"recipeId":   rdef.ID,
			"endsAt":     job.EndsAt,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationClaimFoundry(ctx context.Context, actor BunkerActor, jobID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	jobID = strings.TrimSpace(jobID)
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		keep := make([]FoundryJobSave, 0, len(st.FoundryQueue))
		claimed := 0
		doubled := 0
		rewardsSummary := make([]string, 0, 3)

		for _, job := range st.FoundryQueue {
			if (jobID != "" && job.ID != jobID) || job.EndsAt > nowMs {
				keep = append(keep, job)
				continue
			}
			rdef, ok := stationFoundryRecipeByID(job.RecipeID)
			if !ok {
				// Graceful claim for legacy in-flight Foundry jobs after 12->5 material consolidation
				switch job.RecipeID {
				case "craft_lattice_core", "craft_hull_plate", "craft_colony_pod":
					rdef = StationFoundryRecipeDef{Name: "轨道精材", OutputMaterial: "promoBadges", OutputQty: 1}
					ok = true
				case "craft_cryo_extract":
					rdef = StationFoundryRecipeDef{Name: "异星源质", OutputMaterial: "xenoGenes", OutputQty: 25}
					ok = true
				}
			}
			if !ok {
				continue
			}
			qty := rdef.OutputQty
			if job.CrewBonus && randv2.Float64() < 0.15 {
				qty *= 2
				doubled++
			}
			if rdef.OutputMaterial == "starCores" {
				rec.Blob.Bunker.StarCores += qty
				rec.Blob.Bunker.TotalStarCoresEarned += qty
				rec.Blob.Bunker.Gacha.Tickets += qty * 2
				rewardsSummary = append(rewardsSummary, fmt.Sprintf("奇点星核 +%d · 扭蛋币 +%d", qty, qty*2))
			} else {
				grantBunkerMaterial(&rec.Blob.Bunker.Materials, rdef.OutputMaterial, qty)
				rewardsSummary = append(rewardsSummary, fmt.Sprintf("%s +%d", rdef.Name, qty))
			}
			claimed++
			bunkerAddSeasonXP(rec, 30)
		}
		if claimed == 0 {
			return bunkerBadRequest("foundry_not_ready", "当前暂无已完工的轨道工坊产物可领取")
		}
		st.FoundryQueue = keep
		st.OrdersCompleted += claimed
		rec.Blob.Station = st
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"claimedCount": claimed,
			"doubledCount": doubled,
			"summary":      strings.Join(rewardsSummary, " · "),
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationAssignCrew(ctx context.Context, actor BunkerActor, crewID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	crewID = strings.TrimSpace(crewID)
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		if crewID == "" {
			st.AssignedCrewID = ""
		} else {
			cdef, ok := bunkerFindCrew(crewID)
			if !ok {
				return bunkerBadRequest("unknown_crew", "未知小马角色")
			}
			cRec := rec.Blob.Bunker.Crew[crewID]
			if cRec == nil {
				return bunkerBadRequest("crew_not_owned", "尚未拥有该小马")
			}
			if cRec.Stars < 4 {
				return bunkerBadRequest("crew_star_required", fmt.Sprintf("需将 %s 升至 4★ 才可解锁跨基地外派资格（当前 %d★）", cdef.Name, cRec.Stars))
			}
			st.AssignedCrewID = crewID
		}
		rec.Blob.Station = st
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"assignedCrewId": st.AssignedCrewID,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

func stationHasValid4StarCrew(st *StationCoreState, b *BunkerCoreState) bool {
	if st == nil || b == nil || st.AssignedCrewID == "" {
		return false
	}
	cr := b.Crew[st.AssignedCrewID]
	return cr != nil && cr.Stars >= 4
}

func grantBunkerMaterial(m *BunkerMaterialsSave, key string, qty int) {
	if m == nil || qty <= 0 {
		return
	}
	switch key {
	case "chipDust":
		m.ChipDust += int64(qty)
	case "promoBadges", "latticeCores", "hullPlates", "colonyPods":
		m.PromoBadges += qty
	case "computeBeacons", "starCharts":
		m.ComputeBeacons += qty
	case "xenoGenes", "cryoCrystals", "antimatterAlloy", "nebulaCapacitors":
		m.XenoGenes += int64(qty)
	case "gaiaCores":
		m.GaiaCores += int64(qty)
	}
}

// bunkerAwakenedCrewAuraPct returns the permanent all-4-realm global yield aura (+5% per 6* EX awakened crew, capped at +40%).
func bunkerAwakenedCrewAuraPct(b *BunkerCoreState) int {
	if b == nil {
		return 0
	}
	pct := 0
	for _, cr := range b.Crew {
		if cr != nil && cr.Stars >= 6 {
			pct += 5
		}
	}
	if pct > 40 {
		pct = 40
	}
	return pct
}

// BunkerTrainCrew trains an owned crew member up by 1..10 levels using TokenCoins (Lv.1-30) and
// cross-realm currencies (Lv.31-40 StarDust, Lv.41-50 OrbitAlloy, Lv.51-60 Helium-3), capped by Star rank.
func (s *UsageService) BunkerTrainCrew(ctx context.Context, actor BunkerActor, crewID string, steps int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindCrew(strings.TrimSpace(crewID))
	if !ok {
		return nil, bunkerBadRequest("unknown_crew", "未知小马角色")
	}
	if steps < 1 {
		steps = 1
	}
	if steps > 10 {
		steps = 10
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		crewRec := rec.Blob.Bunker.Crew[def.ID]
		if crewRec == nil {
			return bunkerBadRequest("crew_not_owned", "请先招募或合成该小马")
		}
		stars := max(1, min(BunkerCrewMaxStars, crewRec.Stars))
		lv := max(1, min(BunkerCrewMaxLevel, crewRec.Level))
		capLv := bunkerCrewLevelCap(stars)
		if lv >= BunkerCrewMaxLevel {
			return bunkerBadRequest("crew_max_level", fmt.Sprintf("%s 已达满级 Lv.%d", def.Name, BunkerCrewMaxLevel))
		}
		if lv >= capLv {
			return bunkerBadRequest("crew_star_cap", fmt.Sprintf("%s 当前 %d★ 等级上限为 Lv.%d，升至 %d★ 后可继续特训", def.Name, stars, capLv, stars+1))
		}

		ship := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)

		trained := 0
		var spentPts, spentDust, spentAlloy, spentHe3 int64
		crossedMilestone := false
		milestoneLevel := 0
		var stopErr error

		for i := 0; i < steps; i++ {
			req := bunkerCrewNextTrainReq(lv, stars)
			if req == nil {
				break
			}
			if rec.GamePoints < req.Points {
				stopErr = bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，特训至 Lv.%d 需 %d 词元币", req.TargetLevel, req.Points))
				break
			}
			if req.StarDust > 0 && ship.StarDust < req.StarDust {
				stopErr = bunkerBadRequest("insufficient_stardust", fmt.Sprintf("曲率星尘不足，Lv.%d 需 %d 星尘（前往星舰收取或巡航获取）", req.TargetLevel, req.StarDust))
				break
			}
			if req.OrbitAlloy > 0 && st.OrbitAlloy < req.OrbitAlloy {
				stopErr = bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，Lv.%d 需 %d 晶圆（前往太空站收取获取）", req.TargetLevel, req.OrbitAlloy))
				break
			}
			if req.Helium3 > 0 && col.Helium3 < req.Helium3 {
				stopErr = bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，Lv.%d 需 %d 氦-3（前往殖民地/星球开采获取）", req.TargetLevel, req.Helium3))
				break
			}
			rec.GamePoints -= req.Points
			ship.StarDust -= req.StarDust
			st.OrbitAlloy -= req.OrbitAlloy
			col.Helium3 -= req.Helium3
			spentPts += req.Points
			spentDust += req.StarDust
			spentAlloy += req.OrbitAlloy
			spentHe3 += req.Helium3
			lv = req.TargetLevel
			trained++
			if req.IsMilestone {
				crossedMilestone = true
				milestoneLevel = lv
			}
		}
		if trained == 0 {
			if stopErr != nil {
				return stopErr
			}
			return bunkerBadRequest("crew_star_cap", fmt.Sprintf("%s 已达当前星级上限 Lv.%d", def.Name, capLv))
		}
		crewRec.Level = lv
		if spentDust > 0 {
			rec.Blob.Starship = ship
		}
		if spentAlloy > 0 {
			rec.Blob.Station = st
		}
		if spentHe3 > 0 {
			rec.Blob.Colony = col
		}
		xpGain := trained * 6
		if crossedMilestone {
			xpGain += 20
		}
		bunkerAddSeasonXP(rec, xpGain)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"crewId":           def.ID,
			"crewName":         def.Name,
			"trainedLevels":    trained,
			"newLevel":         lv,
			"levelCap":         capLv,
			"crossedMilestone": crossedMilestone,
			"milestoneLevel":   milestoneLevel,
			"spentPoints":      spentPts,
			"spentStarDust":    spentDust,
			"spentOrbitAlloy":  spentAlloy,
			"spentHelium3":     spentHe3,
			"balance":          rec.GamePoints,
			"engagement":       view,
		}
		return nil
	})
	return out, err
}

// BunkerEmpireCollectAll atomically collects pending idle yield across all 4 realms (Bunker, Starship,
// Space Station, Colony) and all conquered Galaxy planets in a single transaction.
func (s *UsageService) BunkerEmpireCollectAll(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		tCtx := actor.tokenContext(0)
		weekKey := bunkerShanghaiWeekKey(now)
		stationCross := computeStationCrossBonuses(rec.Blob.Station, now)
		colonyCross := computeColonyCrossBonuses(rec.Blob.Colony, now)
		galaxyCross := computeGalaxyCrossBonuses(rec.Blob, now)
		colonyCross.BunkerYieldPct += galaxyCross.GlobalYieldPct
		colonyCross.StarshipYieldPct += galaxyCross.GlobalYieldPct
		colonyCross.StationYieldPct += galaxyCross.GlobalYieldPct
		colonyCross.OfflineBonusHours += galaxyCross.OfflineBonusHrs

		// 1. Bunker idle yield (with flat collect bonus & crit chance)
		metrics, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, weekKey, bunkerExtraCtx{
			PersonalWeeklyTokens:     tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens:   tCtx.PersonalLifetimeTokens,
			StarshipBunkerBonusPct:   starshipBunkerBonusPct(rec.Blob.Starship, rec.Blob.Bunker),
			StationBunkerBonusPct:    stationCross.BunkerYieldPct,
			StationOfflineBonusHours: stationCross.OfflineBonusHours,
			ColonyBunkerBonusPct:     colonyCross.BunkerYieldPct,
			ColonyOfflineBonusHours:  colonyCross.OfflineBonusHours,
		})
		bunkerPts := metrics.PendingCollect
		bunkerCrit := false
		sources := 0
		if bunkerPts > 0 {
			bunkerPts += bonuses.CollectFlatBonus
			if randv2.Float64()*100 < float64(bonuses.CritChancePct) {
				bunkerCrit = true
				bunkerPts = int64(math.Round(float64(bunkerPts) * 1.5))
			}
			bunkerAddPoints(rec, bunkerPts)
			rec.Blob.Bunker.LastCollectAt = nowMs
			sources++
		}

		// 2. Starship StarDust
		var gotDust int64
		ship := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if ship.Launched {
			sv := computeStarshipView(ship, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue, stationCrossBonuses{
				BunkerYieldPct:    stationCross.BunkerYieldPct + colonyCross.BunkerYieldPct,
				StarshipYieldPct:  stationCross.StarshipYieldPct + colonyCross.StarshipYieldPct,
				StarshipVoyagePct: stationCross.StarshipVoyagePct,
				OfflineBonusHours: stationCross.OfflineBonusHours + colonyCross.OfflineBonusHours,
				OpsSpeedPct:       galaxyCross.BuildSpeedPct,
			})
			if sv.PendingCollect > 0 {
				gotDust = sv.PendingCollect
				ship.StarDust += gotDust
				ship.TotalStarDustEarned += gotDust
				ship.LastCollectAt = nowMs
				rec.Blob.Starship = ship
				sources++
			}
		}

		// 3. Space Station OrbitAlloy
		var gotAlloy int64
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if st.Launched {
			colonyCross.OpsSpeedPct = galaxyCross.BuildSpeedPct
			stv := computeStationView(st, ship, rec.Blob.Colony, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue, colonyCross)
			if stv.PendingCollect > 0 {
				gotAlloy = stv.PendingCollect
				st.OrbitAlloy += gotAlloy
				st.TotalOrbitAlloyEarned += gotAlloy
				st.LastCollectAt = nowMs
				rec.Blob.Station = st
				sources++
			}
		}

		// 4. Colony Helium-3
		var gotColHe3 int64
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if col.Launched {
			cv := computeColonyView(col, st, ship, rec.Blob.Bunker, metrics, now, rec.Blob.BuildQueue)
			if cv.PendingCollect > 0 {
				gotColHe3 = cv.PendingCollect
				col.Helium3 += gotColHe3
				col.TotalHelium3Earned += gotColHe3
				col.LastCollectAt = nowMs
				rec.Blob.Colony = col
				sources++
			}
		}

		// 5. All Conquered Galaxy Planets (Helium-3 + Specialty Materials)
		var gotPlanetHe3, gotPlanetSpec int64
		planetsCollected := 0
		specBreakdown := map[string]int64{}
		if rec.Blob.Galaxy != nil {
			for _, pdef := range GalaxyPlanetCatalog {
				ps := rec.Blob.Galaxy.Planets[pdef.ID]
				if ps == nil || !ps.Conquered {
					continue
				}
				pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, nowMs)
				if pv.PendingHe3 > 0 {
					col.Helium3 += pv.PendingHe3
					col.TotalHelium3Earned += pv.PendingHe3
					gotPlanetHe3 += pv.PendingHe3
				}
				if pv.PendingSpec > 0 {
					grantPlanetSpecialtyMaterial(rec.Blob, pdef.SpecialtyMaterial, pv.PendingSpec)
					gotPlanetSpec += pv.PendingSpec
					specBreakdown[pdef.SpecialtyName] += pv.PendingSpec
				}
				if pv.PendingHe3 > 0 || pv.PendingSpec > 0 {
					ps.LastCollectAt = nowMs
					planetsCollected++
				}
			}
			if planetsCollected > 0 {
				rec.Blob.Colony = col
				sources++
			}
		}

		if sources > 0 {
			bunkerAddSeasonXP(rec, min(80, sources*20))
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"sourcesCollected": sources,
			"bunkerPoints":     bunkerPts,
			"bunkerCrit":       bunkerCrit,
			"starDust":         gotDust,
			"orbitAlloy":       gotAlloy,
			"colonyHe3":        gotColHe3,
			"planetHe3":        gotPlanetHe3,
			"planetSpec":       gotPlanetSpec,
			"planetsCollected": planetsCollected,
			"specBreakdown":    specBreakdown,
			"balance":          rec.GamePoints,
			"engagement":       view,
		}
		return nil
	})
	return out, err
}
