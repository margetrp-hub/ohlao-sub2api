package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

const (
	StationLaunchPointsCost       = int64(2400)
	StationLaunchStarDustCost     = int64(1200)
	StationReqStarshipTotalLevel  = 12
	StationReqStarshipUnlocked    = 4
	StationStarterOrbitAlloy      = int64(300)
	StationMaxModuleLevel         = 10
	StationMaxResearchLevel       = 10
	StationBaseOfflineHours       = 10.0
	StationMaxFleetDockingBonus   = 60 // +2% per Starship total deck level, capped at +60%
)

type StationModuleDef struct {
	ID            string `json:"id"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	NameEn        string `json:"nameEn"`
	Subtitle      string `json:"subtitle"`
	SubtitleEn    string `json:"subtitleEn"`
	Section       string `json:"section"` // "upper" | "lower"
	BayIndex      int    `json:"bayIndex"`
	ArtFile       string `json:"artFile"` // bunker-aaa/station-o*.webp
	UnlockCost    int64  `json:"unlockCost"`
	BaseUpgrade   int64  `json:"baseUpgrade"`
	YieldPerLevel int64  `json:"yieldPerLevel"`
	MaxLevel      int    `json:"maxLevel"`
	EffectTag     string `json:"effectTag"`
	EffectTagEn   string `json:"effectTagEn"`
}

type StationOrderDef struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	NameEn           string `json:"nameEn"`
	Subtitle         string `json:"subtitle"`
	SubtitleEn       string `json:"subtitleEn"`
	CostPoints       int64  `json:"costPoints,omitempty"`
	CostStarDust     int64  `json:"costStarDust,omitempty"`
	CostOrbitAlloy   int64  `json:"costOrbitAlloy,omitempty"`
	RewardOrbitAlloy int64  `json:"rewardOrbitAlloy,omitempty"`
	RewardTickets    int    `json:"rewardTickets,omitempty"`
	RewardShards     int    `json:"rewardShards,omitempty"`
	RewardStarCores  int    `json:"rewardStarCores,omitempty"`
	LimitPeriod      string `json:"limitPeriod"` // "daily" | "weekly"
	MaxRuns          int    `json:"maxRuns"`
	RequiredModuleID string `json:"requiredModuleId"`
}

type StationResearchDef struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	NameEn     string  `json:"nameEn"`
	Desc       string  `json:"desc"`
	DescEn     string  `json:"descEn"`
	MaxLevel   int     `json:"maxLevel"`
	BaseCost   int64   `json:"baseCost"`
	CostMult   float64 `json:"costMult"`
	EffectTag  string  `json:"effectTag"`
	EffectEn   string  `json:"effectEn"`
}

var StationModuleCatalog = []StationModuleDef{
	{
		ID: "docking_port", Code: "O1", Name: "对接星港", NameEn: "Orbital Docking Port",
		Subtitle: "停泊星舰舰队，每点星舰总级提供 +2% 太空站晶圆吞吐（上限 +60%）",
		SubtitleEn: "Docks your Starship fleet: +2% Station yield per Starship total level (cap +60%)",
		Section: "upper", BayIndex: 0, ArtFile: "station-o1.webp", UnlockCost: 0, BaseUpgrade: 150, YieldPerLevel: 10, MaxLevel: StationMaxModuleLevel,
		EffectTag: "舰队吞吐", EffectTagEn: "Fleet Sync",
	},
	{
		ID: "solar_ring", Code: "O2", Name: "光帆发电环", NameEn: "Solar Sail Ring",
		Subtitle: "捕获恒星轨道辐射能，全局提升太空站轨道晶圆产速 +3%/级",
		SubtitleEn: "Harvests orbital solar flux, +3%/Lv global Orbit Alloy output",
		Section: "upper", BayIndex: 1, ArtFile: "station-o2.webp", UnlockCost: 0, BaseUpgrade: 170, YieldPerLevel: 11, MaxLevel: StationMaxModuleLevel,
		EffectTag: "光帆产能", EffectTagEn: "Solar Flux",
	},
	{
		ID: "quantum_relay", Code: "O3", Name: "量子中继塔", NameEn: "Quantum Relay Spire",
		Subtitle: "接入 Sub2API 个人算力超频，并扩展太空站离线蓄能 +0.8h/级",
		SubtitleEn: "Links live Sub2API Overclock & adds +0.8h/Lv Station offline cap",
		Section: "upper", BayIndex: 2, ArtFile: "station-o3.webp", UnlockCost: 280, BaseUpgrade: 240, YieldPerLevel: 15, MaxLevel: StationMaxModuleLevel,
		EffectTag: "超频中继", EffectTagEn: "Relay Link",
	},
	{
		ID: "wafer_foundry", Code: "O4", Name: "零重力晶圆厂", NameEn: "Zero-G Wafer Foundry",
		Subtitle: "微重力精炼高纯度晶圆，星港精炼订单产出 +5%/级",
		SubtitleEn: "Microgravity wafer fabrication, +5%/Lv Starport refining order yield",
		Section: "lower", BayIndex: 0, ArtFile: "station-o4.webp", UnlockCost: 580, BaseUpgrade: 340, YieldPerLevel: 21, MaxLevel: StationMaxModuleLevel,
		EffectTag: "精炼增效", EffectTagEn: "Refinery+",
	},
	{
		ID: "trade_exchange", Code: "O5", Name: "星际交易所", NameEn: "Interstellar Exchange",
		Subtitle: "开通高阶星港补给与奇点星核提纯订单，打通跨基地稀缺资源循环",
		SubtitleEn: "Unlocks high-tier Starport Supply & Star Core Purification orders",
		Section: "lower", BayIndex: 1, ArtFile: "station-o5.webp", UnlockCost: 1100, BaseUpgrade: 480, YieldPerLevel: 28, MaxLevel: StationMaxModuleLevel,
		EffectTag: "高阶订单", EffectTagEn: "Exchange",
	},
	{
		ID: "command_ring", Code: "O6", Name: "主控星环厅", NameEn: "Grand Command Ring",
		Subtitle: "星环总控中枢，每级永久反哺地堡词元币 +2% 与星舰星尘 +3%",
		SubtitleEn: "Orbital command nexus: +2%/Lv Bunker TC & +3%/Lv Starship StarDust",
		Section: "lower", BayIndex: 2, ArtFile: "station-o6.webp", UnlockCost: 1950, BaseUpgrade: 680, YieldPerLevel: 36, MaxLevel: StationMaxModuleLevel,
		EffectTag: "双域反哺", EffectTagEn: "Tri-Synergy",
	},
}

var StationOrderCatalog = []StationOrderDef{
	{
		ID: "refine_compute", Name: "算力微晶订单", NameEn: "Compute Wafer Order",
		Subtitle: "将富余地堡词元币精炼为轨道晶圆（每日限 3 次）",
		SubtitleEn: "Refine surplus Bunker TC into Orbit Alloy (3/day)",
		CostPoints: 600, RewardOrbitAlloy: 120, LimitPeriod: "daily", MaxRuns: 3, RequiredModuleID: "docking_port",
	},
	{
		ID: "extract_stardust", Name: "星尘萃取订单", NameEn: "StarDust Extraction",
		Subtitle: "萃取星舰曲率星尘，高效率合成轨道晶圆（每日限 3 次）",
		SubtitleEn: "Extract Starship StarDust into high-yield Orbit Alloy (3/day)",
		CostStarDust: 450, RewardOrbitAlloy: 220, LimitPeriod: "daily", MaxRuns: 3, RequiredModuleID: "docking_port",
	},
	{
		ID: "starport_supply", Name: "星港补给空投", NameEn: "Starport Supply Drop",
		Subtitle: "用轨道晶圆换取扭蛋币与随机小马碎片（需 O5，每日限 2 次）",
		SubtitleEn: "Trade Orbit Alloy for 2 Gacha Tickets + 2 Crew Shards (O5, 2/day)",
		CostOrbitAlloy: 380, RewardTickets: 2, RewardShards: 2, LimitPeriod: "daily", MaxRuns: 2, RequiredModuleID: "trade_exchange",
	},
	{
		ID: "core_purify", Name: "奇点星核提纯", NameEn: "Star Core Purification",
		Subtitle: "轨道晶圆 + 星尘联合提纯 1 枚星核（需 O5，每周限 2 次）",
		SubtitleEn: "Purify Orbit Alloy + StarDust into 1 Star Core (O5, 2/week)",
		CostOrbitAlloy: 900, CostStarDust: 600, RewardStarCores: 1, LimitPeriod: "weekly", MaxRuns: 2, RequiredModuleID: "trade_exchange",
	},
}

var StationResearchCatalog = []StationResearchDef{
	{
		ID: "orbital_battery", Name: "轨道蓄能网络", NameEn: "Orbital Battery Grid",
		Desc: "地堡、星舰与太空站三基地离线蓄能上限同步 +1.0 小时/级",
		DescEn: "+1.0h/Lv offline storage cap across Bunker, Starship & Station",
		MaxLevel: StationMaxResearchLevel, BaseCost: 220, CostMult: 1.46,
		EffectTag: "三域蓄能 +1h/级", EffectEn: "+1h/Lv All Bases",
	},
	{
		ID: "cross_resonance", Name: "跨星域产速共振", NameEn: "Cross-Realm Resonance",
		Desc: "永久反哺地下地堡产速 +3%/级，并提升星舰星尘产速 +4%/级",
		DescEn: "+3%/Lv Bunker Points & +4%/Lv Starship StarDust yield",
		MaxLevel: StationMaxResearchLevel, BaseCost: 260, CostMult: 1.48,
		EffectTag: "地堡+3% 星舰+4%/级", EffectEn: "Bunker+3% Ship+4%/Lv",
	},
	{
		ID: "logistics_ai", Name: "深空物流导航", NameEn: "Deep-Space Logistics AI",
		Desc: "星舰曲率航线耗时 -2%/级，太空站精炼订单晶圆产出 +6%/级",
		DescEn: "-2%/Lv Starship voyage time & +6%/Lv Station refining output",
		MaxLevel: StationMaxResearchLevel, BaseCost: 240, CostMult: 1.46,
		EffectTag: "航速+2% 订单+6%/级", EffectEn: "Warp+2% Orders+6%/Lv",
	},
	{
		ID: "colony_survey", Name: "殖民先遣测绘", NameEn: "Colony Survey Protocol",
		Desc: "提升太空站晶圆产速 +8%/级，并累积「星际殖民地」先遣测绘进度",
		DescEn: "+8%/Lv Station Orbit Alloy & advances Planetary Colony readiness",
		MaxLevel: StationMaxResearchLevel, BaseCost: 300, CostMult: 1.50,
		EffectTag: "晶圆+8% 殖民测绘", EffectEn: "Alloy+8% Colony Prep",
	},
}

// Persisted Orbital Station state inside game_bunker_profiles.state_json (zero DB schema change).

type StationModuleSave struct {
	Unlocked bool `json:"unlocked"`
	Level    int  `json:"level"`
}

type StationCoreState struct {
	Launched               bool                          `json:"launched"`
	LaunchedAt             int64                         `json:"launchedAt,omitempty"`
	OrbitAlloy             int64                         `json:"orbitAlloy"`
	TotalOrbitAlloyEarned  int64                         `json:"totalOrbitAlloyEarned,omitempty"`
	Modules                map[string]*StationModuleSave `json:"modules,omitempty"`
	Research               map[string]int                `json:"research,omitempty"`
	LastCollectAt          int64                         `json:"lastCollectAt,omitempty"`
	OrderDayKey            string                        `json:"orderDayKey,omitempty"`
	OrderDailyCounts       map[string]int                `json:"orderDailyCounts,omitempty"`
	OrderWeekKey           string                        `json:"orderWeekKey,omitempty"`
	OrderWeeklyCounts      map[string]int                `json:"orderWeeklyCounts,omitempty"`
	OrdersCompleted        int                           `json:"ordersCompleted,omitempty"`
	FoundryQueue           []FoundryJobSave              `json:"foundryQueue,omitempty"`
	AssignedCrewID         string                        `json:"assignedCrewId,omitempty"`
}

type StationModuleView struct {
	StationModuleDef
	Unlocked        bool          `json:"unlocked"`
	Level           int           `json:"level"`
	NextUpgradeCost *int64        `json:"nextUpgradeCost"`
	EffectiveYield  int64         `json:"effectiveYield"`
	ActiveJob       *BuildJobView `json:"activeJob,omitempty"`
	NextBuildSec    int           `json:"nextBuildSec,omitempty"`
}

type StationOrderView struct {
	StationOrderDef
	EffectiveRewardOrbitAlloy int64  `json:"effectiveRewardOrbitAlloy"`
	RunsUsed                  int    `json:"runsUsed"`
	RemainingRuns             int    `json:"remainingRuns"`
	Unlocked                  bool   `json:"unlocked"`
	CanRun                    bool   `json:"canRun"`
	LockReason                string `json:"lockReason,omitempty"`
}

type StationResearchView struct {
	StationResearchDef
	Level        int           `json:"level"`
	NextCost     *int64        `json:"nextCost"`
	ActiveJob    *BuildJobView `json:"activeJob,omitempty"`
	NextBuildSec int           `json:"nextBuildSec,omitempty"`
}

type StationView struct {
	Launched              bool                       `json:"launched"`
	CanLaunch             bool                       `json:"canLaunch"`
	LaunchPointsCost      int64                      `json:"launchPointsCost"`
	LaunchStarDustCost    int64                      `json:"launchStarDustCost"`
	ReqStarshipTotalLevel int                        `json:"reqStarshipTotalLevel"`
	ReqStarshipUnlocked   int                        `json:"reqStarshipUnlocked"`
	CurStarshipTotalLevel int                        `json:"curStarshipTotalLevel"`
	CurStarshipUnlocked   int                        `json:"curStarshipUnlocked"`
	UnlockHint            string                     `json:"unlockHint"`
	OrbitAlloy            int64                      `json:"orbitAlloy"`
	TotalOrbitAlloyEarned int64                      `json:"totalOrbitAlloyEarned"`
	Modules               []StationModuleView        `json:"modules"`
	UnlockedModuleCount   int                        `json:"unlockedModuleCount"`
	TotalModules          int                        `json:"totalModules"`
	TotalModuleLevel      int                        `json:"totalModuleLevel"`
	Orders                []StationOrderView         `json:"orders"`
	OrdersCompleted       int                        `json:"ordersCompleted"`
	Research              []StationResearchView      `json:"research"`
	FoundryQueue          []FoundryJobView           `json:"foundryQueue"`
	FoundryMaxSlots       int                        `json:"foundryMaxSlots"`
	FoundryRecipes        []StationFoundryRecipeView `json:"foundryRecipes"`
	AssignedCrewID        string                     `json:"assignedCrewId"`
	AssignedCrewName      string                     `json:"assignedCrewName"`
	FleetDockingBonusPct  int                        `json:"fleetDockingBonusPct"`
	BunkerSynergyBonusPct int                        `json:"bunkerSynergyBonusPct"`
	StarshipSynergyPct    int                        `json:"starshipSynergyPct"`
	OfflineBonusHours     float64                    `json:"offlineBonusHours"`
	ColonyReadinessPct    int                        `json:"colonyReadinessPct"`
	BaseHourlyYield       int64                      `json:"baseHourlyYield"`
	HourlyYield           int64                      `json:"hourlyYield"`
	BonusPct              int                        `json:"bonusPct"`
	OfflineCapHours       float64                    `json:"offlineCapHours"`
	PendingCollect        int64                      `json:"pendingCollect"`
	PowerUsed             int                        `json:"powerUsed"`
	PowerCap              int                        `json:"powerCap"`
}

func defaultStationCoreState() *StationCoreState {
	mods := make(map[string]*StationModuleSave, len(StationModuleCatalog))
	for _, m := range StationModuleCatalog {
		open := m.ID == "docking_port" || m.ID == "solar_ring"
		lv := 0
		if open {
			lv = 1
		}
		mods[m.ID] = &StationModuleSave{Unlocked: open, Level: lv}
	}
	res := make(map[string]int, len(StationResearchCatalog))
	for _, r := range StationResearchCatalog {
		res[r.ID] = 0
	}
	return &StationCoreState{
		Launched:          false,
		Modules:           mods,
		Research:          res,
		OrderDailyCounts:  map[string]int{},
		OrderWeeklyCounts: map[string]int{},
	}
}

func normalizeStationCoreState(raw *StationCoreState, now time.Time) *StationCoreState {
	def := defaultStationCoreState()
	if raw == nil {
		return def
	}
	nowMs := now.UnixMilli()
	dayKey := bunkerShanghaiDayKey(now)
	weekKey := bunkerShanghaiWeekKey(now)

	out := &StationCoreState{
		Launched:              raw.Launched,
		LaunchedAt:            raw.LaunchedAt,
		OrbitAlloy:            maxInt64(0, raw.OrbitAlloy),
		TotalOrbitAlloyEarned: maxInt64(0, raw.TotalOrbitAlloyEarned),
		Modules:               make(map[string]*StationModuleSave, len(StationModuleCatalog)),
		Research:              make(map[string]int, len(StationResearchCatalog)),
		LastCollectAt:         raw.LastCollectAt,
		OrderDayKey:           dayKey,
		OrderDailyCounts:      map[string]int{},
		OrderWeekKey:          weekKey,
		OrderWeeklyCounts:     map[string]int{},
		OrdersCompleted:       maxInt(0, raw.OrdersCompleted),
		FoundryQueue:          append([]FoundryJobSave{}, raw.FoundryQueue...),
		AssignedCrewID:        strings.TrimSpace(raw.AssignedCrewID),
	}
	for _, m := range StationModuleCatalog {
		prev := raw.Modules[m.ID]
		if prev == nil {
			out.Modules[m.ID] = def.Modules[m.ID]
			continue
		}
		lv := prev.Level
		if prev.Unlocked && lv < 1 {
			lv = 1
		}
		if lv > m.MaxLevel {
			lv = m.MaxLevel
		}
		out.Modules[m.ID] = &StationModuleSave{Unlocked: prev.Unlocked, Level: lv}
	}
	if out.Launched {
		for _, starter := range []string{"docking_port", "solar_ring"} {
			if out.Modules[starter] == nil || !out.Modules[starter].Unlocked {
				out.Modules[starter] = &StationModuleSave{Unlocked: true, Level: 1}
			}
		}
		if out.LastCollectAt <= 0 {
			out.LastCollectAt = nowMs
		}
	}
	for _, r := range StationResearchCatalog {
		lv := raw.Research[r.ID]
		if lv < 0 {
			lv = 0
		}
		if lv > r.MaxLevel {
			lv = r.MaxLevel
		}
		out.Research[r.ID] = lv
	}
	if raw.OrderDayKey == dayKey {
		for k, v := range raw.OrderDailyCounts {
			if v > 0 {
				out.OrderDailyCounts[k] = v
			}
		}
	}
	if raw.OrderWeekKey == weekKey {
		for k, v := range raw.OrderWeeklyCounts {
			if v > 0 {
				out.OrderWeeklyCounts[k] = v
			}
		}
	}
	return out
}

func stationModuleDefByID(id string) (StationModuleDef, bool) {
	for _, m := range StationModuleCatalog {
		if m.ID == id {
			return m, true
		}
	}
	return StationModuleDef{}, false
}

func stationOrderDefByID(id string) (StationOrderDef, bool) {
	for _, o := range StationOrderCatalog {
		if o.ID == id {
			return o, true
		}
	}
	return StationOrderDef{}, false
}

func stationResearchDefByID(id string) (StationResearchDef, bool) {
	for _, r := range StationResearchCatalog {
		if r.ID == id {
			return r, true
		}
	}
	return StationResearchDef{}, false
}

func stationModuleUpgradeCost(def StationModuleDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	cost := int64(math.Round(float64(def.BaseUpgrade) * math.Pow(1.44, float64(maxInt(0, curLevel-1)))))
	return &cost
}

func stationResearchNextCost(def StationResearchDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	cost := int64(math.Round(float64(def.BaseCost) * math.Pow(def.CostMult, float64(maxInt(0, curLevel)))))
	return &cost
}

// Cross-base bonuses exported from Space Station into Bunker & Starship.

type stationCrossBonuses struct {
	BunkerYieldPct    int
	StarshipYieldPct  int
	StarshipVoyagePct int
	OfflineBonusHours float64
}

func computeStationCrossBonuses(raw *StationCoreState, now time.Time) stationCrossBonuses {
	st := normalizeStationCoreState(raw, now)
	if !st.Launched {
		return stationCrossBonuses{}
	}
	cmdLv := 0
	if m := st.Modules["command_ring"]; m != nil && m.Unlocked {
		cmdLv = m.Level
	}
	battLv := st.Research["orbital_battery"]
	resLv := st.Research["cross_resonance"]
	logLv := st.Research["logistics_ai"]
	return stationCrossBonuses{
		BunkerYieldPct:    cmdLv*2 + resLv*3,
		StarshipYieldPct:  cmdLv*3 + resLv*4,
		StarshipVoyagePct: logLv * 2,
		OfflineBonusHours: float64(battLv) * 1.0,
	}
}

func computeStationView(raw *StationCoreState, shipRaw *StarshipCoreState, colRaw *ColonyCoreState, bunkerRaw *BunkerCoreState, metrics BunkerMetricsView, gamePoints int64, now time.Time, buildQueue []BuildJobSave, colonyBonus ...colonyCrossBonuses) StationView {
	var colCross colonyCrossBonuses
	if len(colonyBonus) > 0 {
		colCross = colonyBonus[0]
	}
	nowMs := now.UnixMilli()
	st := normalizeStationCoreState(raw, now)
	ship := normalizeStarshipCoreState(shipRaw, nowMs)
	col := normalizeColonyCoreState(colRaw, now)
	buildSpeedPct := bunkerBuildSpeedBonusPct(bunkerRaw)
	stationJobs := map[string]*BuildJobView{}
	for _, bj := range buildQueue {
		if bj.Realm == "station" {
			v := toBuildJobView(bj, nowMs)
			stationJobs[bj.Kind+":"+bj.TargetID] = &v
		}
	}

	shipUnlocked := 0
	shipTotalLv := 0
	if ship.Launched {
		for _, d := range StarshipDeckCatalog {
			if ds := ship.Decks[d.ID]; ds != nil && ds.Unlocked {
				shipUnlocked++
				shipTotalLv += ds.Level
			}
		}
	}
	reqMet := ship.Launched && (shipTotalLv >= StationReqStarshipTotalLevel || shipUnlocked >= StationReqStarshipUnlocked)
	canLaunch := !st.Launched && reqMet && gamePoints >= StationLaunchPointsCost && ship.StarDust >= StationLaunchStarDustCost

	unlockHint := fmt.Sprintf(
		"星舰启航且舱室总级 ≥ %d（或解锁 %d 舱），投入 %d 词元币 + %d 星尘即可建站",
		StationReqStarshipTotalLevel, StationReqStarshipUnlocked, StationLaunchPointsCost, StationLaunchStarDustCost,
	)
	if reqMet && !st.Launched {
		unlockHint = fmt.Sprintf("星舰舰队已就绪 · 投入 %d 词元币 + %d 星尘启动轨道太空站", StationLaunchPointsCost, StationLaunchStarDustCost)
	}

	modLv := func(id string) int {
		if m := st.Modules[id]; m != nil && m.Unlocked {
			return m.Level
		}
		return 0
	}
	solarLv := modLv("solar_ring")
	relayLv := modLv("quantum_relay")
	foundryLv := modLv("wafer_foundry")
	cmdLv := modLv("command_ring")
	surveyLv := st.Research["colony_survey"]
	logLv := st.Research["logistics_ai"]

	fleetDockBonus := min(StationMaxFleetDockingBonus, shipTotalLv*2)
	if !st.Launched {
		fleetDockBonus = 0
	}
	bonusPct := fleetDockBonus + solarLv*3 + surveyLv*8 + colCross.StationYieldPct + bunkerAwakenedCrewAuraPct(bunkerRaw)
	ocMult := 1.0
	if relayLv > 0 && metrics.Overclock.TotalMultiplier > 1.0 {
		ocMult = 1.0 + (metrics.Overclock.TotalMultiplier-1.0)*math.Min(1.0, 0.4+float64(relayLv)*0.06)
	}

	modules := make([]StationModuleView, 0, len(StationModuleCatalog))
	var baseYield int64
	unlockedCount := 0
	totalModLv := 0
	for modIdx, mdef := range StationModuleCatalog {
		ms := st.Modules[mdef.ID]
		unlocked := ms != nil && ms.Unlocked
		lv := 0
		if unlocked {
			lv = ms.Level
			unlockedCount++
			totalModLv += lv
		}
		modBase := int64(lv) * mdef.YieldPerLevel
		baseYield += modBase
		eff := int64(math.Round(float64(modBase) * (1.0 + float64(bonusPct)/100.0) * ocMult))
		var nextCost *int64
		if unlocked {
			nextCost = stationModuleUpgradeCost(mdef, lv)
		}
		activeJob := stationJobs["upgrade:"+mdef.ID]
		if activeJob == nil {
			activeJob = stationJobs["unlock:"+mdef.ID]
		}
		nextBuildSec := 0
		if !unlocked {
			nextBuildSec = stationBuildDurationSec(modIdx, 1, true, buildSpeedPct)
		} else if lv < mdef.MaxLevel {
			nextBuildSec = stationBuildDurationSec(modIdx, lv+1, false, buildSpeedPct)
		}
		modules = append(modules, StationModuleView{
			StationModuleDef: mdef,
			Unlocked:         unlocked,
			Level:            lv,
			NextUpgradeCost:  nextCost,
			EffectiveYield:   eff,
			ActiveJob:        activeJob,
			NextBuildSec:     nextBuildSec,
		})
	}

	hourlyYield := int64(math.Round(float64(baseYield) * (1.0 + float64(bonusPct)/100.0) * ocMult))
	if !st.Launched {
		hourlyYield = 0
	}
	cross := computeStationCrossBonuses(st, now)
	offlineCap := StationBaseOfflineHours + float64(relayLv)*0.8 + cross.OfflineBonusHours + colCross.OfflineBonusHours
	var pending int64
	if st.Launched && hourlyYield > 0 && st.LastCollectAt > 0 {
		elapsedH := float64(nowMs-st.LastCollectAt) / 3600000.0
		if elapsedH < 0 {
			elapsedH = 0
		}
		if elapsedH > offlineCap {
			elapsedH = offlineCap
		}
		pending = int64(math.Floor(float64(hourlyYield) * elapsedH))
	}

	orderBoostPct := foundryLv*5 + logLv*6
	orders := make([]StationOrderView, 0, len(StationOrderCatalog))
	for _, odef := range StationOrderCatalog {
		used := st.OrderDailyCounts[odef.ID]
		if odef.LimitPeriod == "weekly" {
			used = st.OrderWeeklyCounts[odef.ID]
		}
		rem := maxInt(0, odef.MaxRuns-used)
		modReady := st.Launched && modLv(odef.RequiredModuleID) > 0
		effAlloy := odef.RewardOrbitAlloy
		if effAlloy > 0 {
			effAlloy = int64(math.Round(float64(effAlloy) * (1.0 + float64(orderBoostPct)/100.0)))
		}
		lockReason := ""
		if !st.Launched {
			lockReason = "需先建成太空站"
		} else if !modReady {
			if md, ok := stationModuleDefByID(odef.RequiredModuleID); ok {
				lockReason = fmt.Sprintf("需先解锁 %s %s", md.Code, md.Name)
			}
		} else if rem <= 0 {
			if odef.LimitPeriod == "weekly" {
				lockReason = "本周额度已满"
			} else {
				lockReason = "今日额度已满"
			}
		}
		affordable := gamePoints >= odef.CostPoints && ship.StarDust >= odef.CostStarDust && st.OrbitAlloy >= odef.CostOrbitAlloy
		orders = append(orders, StationOrderView{
			StationOrderDef:           odef,
			EffectiveRewardOrbitAlloy: effAlloy,
			RunsUsed:                  used,
			RemainingRuns:             rem,
			Unlocked:                  modReady,
			CanRun:                    modReady && rem > 0 && affordable,
			LockReason:                lockReason,
		})
	}

	research := make([]StationResearchView, 0, len(StationResearchCatalog))
	for _, rdef := range StationResearchCatalog {
		lv := st.Research[rdef.ID]
		nextSec := 0
		if lv < rdef.MaxLevel {
			nextSec = stationResearchBuildDurationSec(lv+1, buildSpeedPct)
		}
		research = append(research, StationResearchView{
			StationResearchDef: rdef,
			Level:              lv,
			NextCost:           stationResearchNextCost(rdef, lv),
			ActiveJob:          stationJobs["research:"+rdef.ID],
			NextBuildSec:       nextSec,
		})
	}

	// Timed Foundry Manufacturing Queue & Recipes
	foundryMaxSlots := stationFoundryMaxSlots(st)
	hasCrewBonus := stationHasValid4StarCrew(st, bunkerRaw)
	assignedCrewID := ""
	assignedCrewName := ""
	if hasCrewBonus {
		assignedCrewID = st.AssignedCrewID
		if cd, ok := bunkerFindCrew(assignedCrewID); ok {
			assignedCrewName = cd.Name
		}
	}
	foundryQueue := make([]FoundryJobView, 0, len(st.FoundryQueue))
	for _, fj := range st.FoundryQueue {
		remMs := maxInt64(0, fj.EndsAt-nowMs)
		remSec := int((remMs + 999) / 1000)
		totSec := max(1, fj.TotalSec)
		pct := min(100, int(math.Round(float64(max(0, totSec-remSec))/float64(totSec)*100.0)))
		if remSec == 0 {
			pct = 100
		}
		outLabel := fj.RecipeName
		if rd, ok := stationFoundryRecipeByID(fj.RecipeID); ok {
			outLabel = rd.OutputLabel
		}
		foundryQueue = append(foundryQueue, FoundryJobView{
			ID:           fj.ID,
			RecipeID:     fj.RecipeID,
			RecipeName:   fj.RecipeName,
			OutputLabel:  outLabel,
			StartedAt:    fj.StartedAt,
			EndsAt:       fj.EndsAt,
			TotalSec:     totSec,
			RemainingSec: remSec,
			ProgressPct:  pct,
			FreeFinish:   remSec > 0 && remSec <= BunkerFreeFinishThresholdSec,
			Ready:        remSec == 0,
			CrewBonus:    fj.CrewBonus,
		})
	}
	o4Red := min(20, foundryLv*2)
	foundryRecipes := make([]StationFoundryRecipeView, 0, len(StationFoundryCatalog))
	for _, fdef := range StationFoundryCatalog {
		reqLv := modLv(fdef.RequiredModuleID)
		unlocked := st.Launched && reqLv >= fdef.RequiredModuleLevel
		lockReason := ""
		if !st.Launched {
			lockReason = "需先建成太空站"
		} else if !unlocked {
			if md, ok := stationModuleDefByID(fdef.RequiredModuleID); ok {
				lockReason = fmt.Sprintf("需 %s %s Lv.%d", md.Code, md.Name, fdef.RequiredModuleLevel)
			}
		} else if len(st.FoundryQueue) >= foundryMaxSlots {
			lockReason = "工坊产线已满"
		}
		effDur := fdef.DurationSec
		if hasCrewBonus {
			effDur = int(math.Round(float64(effDur) * 0.85))
		}
		if o4Red > 0 {
			effDur = int(math.Round(float64(effDur) * (1.0 - float64(o4Red)/100.0)))
		}
		effDur = max(300, effDur)
		affordable := gamePoints >= fdef.CostPoints && ship.StarDust >= fdef.CostStarDust && st.OrbitAlloy >= fdef.CostOrbitAlloy && col.Helium3 >= fdef.CostHelium3
		foundryRecipes = append(foundryRecipes, StationFoundryRecipeView{
			StationFoundryRecipeDef: fdef,
			EffectiveDurationSec:    effDur,
			Unlocked:                unlocked,
			CanCraft:                unlocked && len(st.FoundryQueue) < foundryMaxSlots && affordable,
			LockReason:              lockReason,
		})
	}

	colonyReadiness := min(100, surveyLv*10+cmdLv*2)
	if !st.Launched {
		colonyReadiness = 0
	}

	powerUsed, powerCap := computeStationPowerLoad(st)

	return StationView{
		Launched:              st.Launched,
		CanLaunch:             canLaunch,
		LaunchPointsCost:      StationLaunchPointsCost,
		LaunchStarDustCost:    StationLaunchStarDustCost,
		ReqStarshipTotalLevel: StationReqStarshipTotalLevel,
		ReqStarshipUnlocked:   StationReqStarshipUnlocked,
		CurStarshipTotalLevel: shipTotalLv,
		CurStarshipUnlocked:   shipUnlocked,
		UnlockHint:            unlockHint,
		OrbitAlloy:            st.OrbitAlloy,
		TotalOrbitAlloyEarned: st.TotalOrbitAlloyEarned,
		Modules:               modules,
		UnlockedModuleCount:   unlockedCount,
		TotalModules:          len(StationModuleCatalog),
		TotalModuleLevel:      totalModLv,
		Orders:                orders,
		OrdersCompleted:       st.OrdersCompleted,
		Research:              research,
		FoundryQueue:          foundryQueue,
		FoundryMaxSlots:       foundryMaxSlots,
		FoundryRecipes:        foundryRecipes,
		AssignedCrewID:        assignedCrewID,
		AssignedCrewName:      assignedCrewName,
		FleetDockingBonusPct:  fleetDockBonus,
		BunkerSynergyBonusPct: cross.BunkerYieldPct,
		StarshipSynergyPct:    cross.StarshipYieldPct,
		OfflineBonusHours:     cross.OfflineBonusHours,
		ColonyReadinessPct:    colonyReadiness,
		BaseHourlyYield:       baseYield,
		HourlyYield:           hourlyYield,
		BonusPct:              bonusPct,
		OfflineCapHours:       offlineCap,
		PendingCollect:        pending,
		PowerUsed:             powerUsed,
		PowerCap:              powerCap,
	}
}

// Authoritative Orbital Space Station endpoints on *UsageService.

func (s *UsageService) StationLaunch(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		ship := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if st.Launched {
			return bunkerBadRequest("station_already_launched", "轨道太空站已建成运行")
		}
		shipUnlocked := 0
		shipTotalLv := 0
		if ship.Launched {
			for _, d := range StarshipDeckCatalog {
				if ds := ship.Decks[d.ID]; ds != nil && ds.Unlocked {
					shipUnlocked++
					shipTotalLv += ds.Level
				}
			}
		}
		if !ship.Launched || (shipTotalLv < StationReqStarshipTotalLevel && shipUnlocked < StationReqStarshipUnlocked) {
			return bunkerBadRequest("station_locked", fmt.Sprintf("需先启航星舰并达成舱室总级 ≥ %d（或解锁 %d 舱）", StationReqStarshipTotalLevel, StationReqStarshipUnlocked))
		}
		if rec.GamePoints < StationLaunchPointsCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("地堡词元币不足，建站需 %d 词元币", StationLaunchPointsCost))
		}
		if ship.StarDust < StationLaunchStarDustCost {
			return bunkerBadRequest("insufficient_stardust", fmt.Sprintf("星舰星尘不足，建站需 %d 星尘", StationLaunchStarDustCost))
		}
		rec.GamePoints -= StationLaunchPointsCost
		ship.StarDust -= StationLaunchStarDustCost
		st.Launched = true
		st.LaunchedAt = nowMs
		st.LastCollectAt = nowMs
		st.OrbitAlloy += StationStarterOrbitAlloy
		st.TotalOrbitAlloyEarned += StationStarterOrbitAlloy
		for _, starter := range []string{"docking_port", "solar_ring"} {
			st.Modules[starter] = &StationModuleSave{Unlocked: true, Level: 1}
		}
		rec.Blob.Starship = ship
		rec.Blob.Station = st
		bunkerAddSeasonXP(rec, 100)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"launched":          true,
			"costPoints":        StationLaunchPointsCost,
			"costStarDust":      StationLaunchStarDustCost,
			"starterOrbitAlloy": StationStarterOrbitAlloy,
			"balance":           rec.GamePoints,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationUnlockModule(ctx context.Context, actor BunkerActor, moduleID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	mdef, ok := stationModuleDefByID(strings.TrimSpace(moduleID))
	if !ok {
		return nil, bunkerBadRequest("invalid_module", "无效的太空站模块")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		cur := st.Modules[mdef.ID]
		if cur != nil && cur.Unlocked {
			return bunkerBadRequest("module_already_unlocked", "该太空站模块已启用")
		}
		if findActiveBuildJob(rec.Blob, "station", "", mdef.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在施工中", mdef.Code, mdef.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "station")
		if countRealmActiveJobs(rec.Blob, "station") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("太空站建造队列已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		if st.OrbitAlloy < mdef.UnlockCost {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，开启 %s 需 %d 晶圆", mdef.Name, mdef.UnlockCost))
		}
		if mdef.ID != "solar_ring" {
			used, cap := computeStationPowerLoad(st)
			if used+3 > cap {
				return bunkerBadRequest("power_overload", fmt.Sprintf("太空站能源负载不足（%d/%d，开启需 +3⚡），请先升级 O2 太阳能环阵扩容", used, cap))
			}
		}
		st.OrbitAlloy -= mdef.UnlockCost
		rec.Blob.Station = st
		bayRank := mdef.BayIndex
		if mdef.Section == "lower" {
			bayRank += 3
		}
		nowMs := now.UnixMilli()
		durSec := stationBuildDurationSec(bayRank, 1, true, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_o_%s_%d", mdef.ID, nowMs),
			Realm:       "station",
			Kind:        "unlock",
			TargetID:    mdef.ID,
			TargetName:  fmt.Sprintf("%s %s", mdef.Code, mdef.Name),
			TargetLevel: 1,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"moduleId":   mdef.ID,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"cost":       mdef.UnlockCost,
			"orbitAlloy": st.OrbitAlloy,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationUpgradeModule(ctx context.Context, actor BunkerActor, moduleID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	mdef, ok := stationModuleDefByID(strings.TrimSpace(moduleID))
	if !ok {
		return nil, bunkerBadRequest("invalid_module", "无效的太空站模块")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		cur := st.Modules[mdef.ID]
		if cur == nil || !cur.Unlocked {
			return bunkerBadRequest("module_locked", "请先开启该太空站模块")
		}
		nextCost := stationModuleUpgradeCost(mdef, cur.Level)
		if nextCost == nil {
			return bunkerBadRequest("module_max_level", "该模块已升至满级")
		}
		if findActiveBuildJob(rec.Blob, "station", "", mdef.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在施工中", mdef.Code, mdef.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "station")
		if countRealmActiveJobs(rec.Blob, "station") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("太空站建造队列已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		if st.OrbitAlloy < *nextCost {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，升级 %s 需 %d 晶圆", mdef.Name, *nextCost))
		}
		if mdef.ID != "solar_ring" {
			used, cap := computeStationPowerLoad(st)
			if used+1 > cap {
				return bunkerBadRequest("power_overload", fmt.Sprintf("太空站能源负载不足（%d/%d，升级需 +1⚡），请先升级 O2 太阳能环阵扩容", used, cap))
			}
		}
		st.OrbitAlloy -= *nextCost
		rec.Blob.Station = st
		bayRank := mdef.BayIndex
		if mdef.Section == "lower" {
			bayRank += 3
		}
		nowMs := now.UnixMilli()
		targetLv := cur.Level + 1
		durSec := stationBuildDurationSec(bayRank, targetLv, false, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_o_%s_%d", mdef.ID, nowMs),
			Realm:       "station",
			Kind:        "upgrade",
			TargetID:    mdef.ID,
			TargetName:  fmt.Sprintf("%s %s → Lv.%d", mdef.Code, mdef.Name, targetLv),
			TargetLevel: targetLv,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"moduleId":   mdef.ID,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"targetLv":   targetLv,
			"cost":       *nextCost,
			"orbitAlloy": st.OrbitAlloy,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationCollectYield(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		sv := computeStationView(st, rec.Blob.Starship, rec.Blob.Colony, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue)
		collected := sv.PendingCollect
		if collected > 0 {
			st.OrbitAlloy += collected
			st.TotalOrbitAlloyEarned += collected
			st.LastCollectAt = nowMs
			rec.Blob.Station = st
			bunkerAddSeasonXP(rec, 20)
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"collected":  collected,
			"orbitAlloy": st.OrbitAlloy,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationRunOrder(ctx context.Context, actor BunkerActor, orderID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	odef, ok := stationOrderDefByID(strings.TrimSpace(orderID))
	if !ok {
		return nil, bunkerBadRequest("invalid_order", "无效的星港精炼订单")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStationCoreState(rec.Blob.Station, now)
		ship := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		sv := computeStationView(st, ship, rec.Blob.Colony, rec.Blob.Bunker, metrics, rec.GamePoints, now, rec.Blob.BuildQueue)
		var matched *StationOrderView
		for i := range sv.Orders {
			if sv.Orders[i].ID == odef.ID {
				matched = &sv.Orders[i]
				break
			}
		}
		if matched == nil || !matched.Unlocked {
			reason := "订单模块尚未解锁"
			if matched != nil && matched.LockReason != "" {
				reason = matched.LockReason
			}
			return bunkerBadRequest("order_locked", reason)
		}
		if matched.RemainingRuns <= 0 {
			return bunkerBadRequest("order_limit_reached", matched.LockReason)
		}
		if rec.GamePoints < odef.CostPoints {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，需 %d 词元币", odef.CostPoints))
		}
		if ship.StarDust < odef.CostStarDust {
			return bunkerBadRequest("insufficient_stardust", fmt.Sprintf("星舰星尘不足，需 %d 星尘", odef.CostStarDust))
		}
		if st.OrbitAlloy < odef.CostOrbitAlloy {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，需 %d 晶圆", odef.CostOrbitAlloy))
		}

		rec.GamePoints -= odef.CostPoints
		ship.StarDust -= odef.CostStarDust
		st.OrbitAlloy -= odef.CostOrbitAlloy

		awardedAlloy := matched.EffectiveRewardOrbitAlloy
		if awardedAlloy > 0 {
			st.OrbitAlloy += awardedAlloy
			st.TotalOrbitAlloyEarned += awardedAlloy
		}
		if odef.RewardTickets > 0 {
			rec.Blob.Bunker.Gacha.Tickets += odef.RewardTickets
		}
		shardCrewNames := make([]string, 0, odef.RewardShards)
		for i := 0; i < odef.RewardShards; i++ {
			if name := bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker); name != "" {
				shardCrewNames = append(shardCrewNames, name)
			}
		}
		if odef.RewardStarCores > 0 {
			rec.Blob.Bunker.StarCores += odef.RewardStarCores
			rec.Blob.Bunker.TotalStarCoresEarned += odef.RewardStarCores
		}
		if odef.LimitPeriod == "weekly" {
			st.OrderWeeklyCounts[odef.ID]++
		} else {
			st.OrderDailyCounts[odef.ID]++
		}
		st.OrdersCompleted++
		rec.Blob.Starship = ship
		rec.Blob.Station = st
		bunkerAddSeasonXP(rec, 30)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"orderId":        odef.ID,
			"orbitAlloyGain": awardedAlloy,
			"tickets":        odef.RewardTickets,
			"shards":         odef.RewardShards,
			"shardCrewNames": shardCrewNames,
			"starCores":      odef.RewardStarCores,
			"orbitAlloy":     st.OrbitAlloy,
			"starDust":       ship.StarDust,
			"balance":        rec.GamePoints,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StationUpgradeResearch(ctx context.Context, actor BunkerActor, researchID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	rdef, ok := stationResearchDefByID(strings.TrimSpace(researchID))
	if !ok {
		return nil, bunkerBadRequest("invalid_research", "无效的轨道科研项目")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		st := normalizeStationCoreState(rec.Blob.Station, now)
		if !st.Launched {
			return bunkerBadRequest("station_not_launched", "请先建成轨道太空站")
		}
		curLv := st.Research[rdef.ID]
		nextCost := stationResearchNextCost(rdef, curLv)
		if nextCost == nil {
			return bunkerBadRequest("research_max_level", "该轨道科研已达满级")
		}
		if findActiveBuildJob(rec.Blob, "station", "research", rdef.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s 正在研发中", rdef.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "station")
		if countRealmActiveJobs(rec.Blob, "station") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("太空站建造队列已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		if st.OrbitAlloy < *nextCost {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，研发 %s 需 %d 晶圆", rdef.Name, *nextCost))
		}
		st.OrbitAlloy -= *nextCost
		rec.Blob.Station = st
		nowMs := now.UnixMilli()
		targetLv := curLv + 1
		durSec := stationResearchBuildDurationSec(targetLv, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_or_%s_%d", rdef.ID, nowMs),
			Realm:       "station",
			Kind:        "research",
			TargetID:    rdef.ID,
			TargetName:  fmt.Sprintf("%s → Lv.%d", rdef.Name, targetLv),
			TargetLevel: targetLv,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"researchId": rdef.ID,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"targetLv":   targetLv,
			"cost":       *nextCost,
			"orbitAlloy": st.OrbitAlloy,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
