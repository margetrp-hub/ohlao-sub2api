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
	ColonyLaunchStarDustCost     = int64(1600)
	ColonyLaunchOrbitAlloyCost   = int64(1000)
	ColonyReqStationTotalLevel   = 12
	ColonyReqStationUnlocked     = 4
	ColonyReqColonySurveyLevel   = 3
	ColonyStarterHelium3         = int64(350)
	ColonyMaxOutpostLevel        = 10
	ColonyMaxDirectiveLevel      = 10
	ColonyBaseOfflineHours       = 12.0
	ColonyMaxStationSupplyBonus  = 60 // +2% per Station total module level, capped at +60%
)

type ColonyOutpostDef struct {
	ID            string `json:"id"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	NameEn        string `json:"nameEn"`
	Subtitle      string `json:"subtitle"`
	SubtitleEn    string `json:"subtitleEn"`
	Section       string `json:"section"` // "upper" | "lower"
	BayIndex      int    `json:"bayIndex"`
	ArtFile       string `json:"artFile"` // bunker-aaa/colony-c*.webp
	UnlockCost    int64  `json:"unlockCost"`    // Helium-3
	BaseUpgrade   int64  `json:"baseUpgrade"`   // Helium-3
	YieldPerLevel int64  `json:"yieldPerLevel"` // Helium-3 / hr / Lv
	MaxLevel      int    `json:"maxLevel"`
	EffectTag     string `json:"effectTag"`
	EffectTagEn   string `json:"effectTagEn"`
}

type ColonyDirectiveDef struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	NameEn    string  `json:"nameEn"`
	Desc      string  `json:"desc"`
	DescEn    string  `json:"descEn"`
	MaxLevel  int     `json:"maxLevel"`
	BaseCost  int64   `json:"baseCost"` // Helium-3
	CostMult  float64 `json:"costMult"`
	EffectTag string  `json:"effectTag"`
	EffectEn  string  `json:"effectEn"`
}

type ColonyShipmentDef struct {
	ID                string `json:"id"`
	Name              string `json:"name"`
	NameEn            string `json:"nameEn"`
	Subtitle          string `json:"subtitle"`
	SubtitleEn        string `json:"subtitleEn"`
	CostOrbitAlloy    int64  `json:"costOrbitAlloy,omitempty"`
	CostHelium3       int64  `json:"costHelium3,omitempty"`
	RewardHelium3     int64  `json:"rewardHelium3,omitempty"`
	RewardPoints      int64  `json:"rewardPoints,omitempty"`
	RewardStarDust    int64  `json:"rewardStarDust,omitempty"`
	RewardTickets     int    `json:"rewardTickets,omitempty"`
	RewardShards      int    `json:"rewardShards,omitempty"`
	RewardStarCores   int    `json:"rewardStarCores,omitempty"`
	LimitPeriod       string `json:"limitPeriod"` // "daily" | "weekly"
	MaxRuns           int    `json:"maxRuns"`
	RequiredOutpostID string `json:"requiredOutpostId"`
}

type ColonyStageDef struct {
	Stage              int     `json:"stage"`
	MinPct             int     `json:"minPct"`
	Name               string  `json:"name"`
	NameEn             string  `json:"nameEn"`
	GlobalYieldPct     int     `json:"globalYieldPct"`
	GlobalOfflineHours float64 `json:"globalOfflineHours"`
	ArtFile            string  `json:"artFile"`
}

var ColonyStageCatalog = []ColonyStageDef{
	{Stage: 0, MinPct: 0, Name: "赤岩荒原", NameEn: "Red Dust Frontier", GlobalYieldPct: 0, GlobalOfflineHours: 0, ArtFile: "colony-planet-s0.webp"},
	{Stage: 1, MinPct: 25, Name: "极光大气", NameEn: "Aurora Atmosphere", GlobalYieldPct: 6, GlobalOfflineHours: 0, ArtFile: "colony-planet-s1.webp"},
	{Stage: 2, MinPct: 55, Name: "蓝海绿洲", NameEn: "Azure Oasis", GlobalYieldPct: 14, GlobalOfflineHours: 2.0, ArtFile: "colony-planet-s2.webp"},
	{Stage: 3, MinPct: 85, Name: "盖亚星城", NameEn: "Gaia Paradise", GlobalYieldPct: 25, GlobalOfflineHours: 4.0, ArtFile: "colony-planet-s3.webp"},
}

var ColonyOutpostCatalog = []ColonyOutpostDef{
	{
		ID: "helium_extractor", Code: "C1", Name: "氦-3 钻井站", NameEn: "Helium-3 Extractor",
		Subtitle: "深层开采行星氦-3 矿层，每点太空站总级额外提升 +2% 产能（上限 +60%）",
		SubtitleEn: "Deep-core Helium-3 drill: +2% yield per Station total module level (cap +60%)",
		Section: "upper", BayIndex: 0, ArtFile: "colony-c1.webp", UnlockCost: 0, BaseUpgrade: 160, YieldPerLevel: 12, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "天梯补给", EffectTagEn: "Orbit Sync",
	},
	{
		ID: "bio_dome", Code: "C2", Name: "生态穹顶舱", NameEn: "Geodesic Bio-Dome",
		Subtitle: "培育外星微生态循环，每级提供 +3% 氦-3 产速与 +4% 生态改造度",
		SubtitleEn: "Cultivates alien biosphere: +3%/Lv Helium-3 yield & +4%/Lv Terraforming",
		Section: "upper", BayIndex: 1, ArtFile: "colony-c2.webp", UnlockCost: 0, BaseUpgrade: 185, YieldPerLevel: 13, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "生态穹顶", EffectTagEn: "Biosphere",
	},
	{
		ID: "geo_reactor", Code: "C3", Name: "地热聚变堆", NameEn: "Geothermal Reactor",
		Subtitle: "接入 Sub2API 个人算力超频，并扩展殖民地离线蓄能 +1.0h/级",
		SubtitleEn: "Links live Sub2API Overclock & adds +1.0h/Lv Colony offline cap",
		Section: "upper", BayIndex: 2, ArtFile: "colony-c3.webp", UnlockCost: 320, BaseUpgrade: 260, YieldPerLevel: 18, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "超频地热", EffectTagEn: "Geo-Link",
	},
	{
		ID: "atmo_tower", Code: "C4", Name: "大气改造塔", NameEn: "Atmo Processor",
		Subtitle: "释放电离大气催化行星生态演化 +5%/级，并提升天梯货运产出 +6%/级",
		SubtitleEn: "Ionized terraforming +5%/Lv & boosts Space Elevator shipments +6%/Lv",
		Section: "lower", BayIndex: 0, ArtFile: "colony-c4.webp", UnlockCost: 650, BaseUpgrade: 370, YieldPerLevel: 24, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "生态改造", EffectTagEn: "Terraform+",
	},
	{
		ID: "xenolab", Code: "C5", Name: "异星研究所", NameEn: "Xenobiology Lab",
		Subtitle: "解锁高阶氦-3 分红与盖亚星核货运，永久反哺前三基地产速 +2%/级",
		SubtitleEn: "Unlocks high-tier Elevator Shipments & +2%/Lv Bunker, Ship & Station yield",
		Section: "lower", BayIndex: 1, ArtFile: "colony-c5.webp", UnlockCost: 1200, BaseUpgrade: 520, YieldPerLevel: 32, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "天梯货运", EffectTagEn: "Xeno-Trade",
	},
	{
		ID: "space_elevator", Code: "C6", Name: "轨道天梯港", NameEn: "Space Elevator",
		Subtitle: "宏伟行星天梯锚点，永久反哺地堡/星舰/太空站产速 +3%/级并激活天际光柱",
		SubtitleEn: "Grand orbital tether: +3%/Lv Bunker, Starship & Station + sky-beam",
		Section: "lower", BayIndex: 2, ArtFile: "colony-c6.webp", UnlockCost: 2100, BaseUpgrade: 740, YieldPerLevel: 42, MaxLevel: ColonyMaxOutpostLevel,
		EffectTag: "四域反哺", EffectTagEn: "Quad-Synergy",
	},
}

var ColonyDirectiveCatalog = []ColonyDirectiveDef{
	{
		ID: "magnetosphere", Name: "人工磁场护盾", NameEn: "Magnetosphere Shield",
		Desc: "抵御恒星风并稳固大气，全域四基地产速 +2%/级、生态改造度 +2%/级",
		DescEn: "+2%/Lv yield across all 4 realms & +2%/Lv Terraforming",
		MaxLevel: ColonyMaxDirectiveLevel, BaseCost: 240, CostMult: 1.48,
		EffectTag: "四域+2% 生态+2%/级", EffectEn: "All+2% Terra+2%/Lv",
	},
	{
		ID: "cryo_pipeline", Name: "天梯氦-3 输运管", NameEn: "Elevator Cryo-Line",
		Desc: "高效回输高纯度氦-3，太空站晶圆 +5%/级、殖民地氦-3 产速 +6%/级",
		DescEn: "+5%/Lv Station Orbit Alloy & +6%/Lv Colony Helium-3 yield",
		MaxLevel: ColonyMaxDirectiveLevel, BaseCost: 260, CostMult: 1.46,
		EffectTag: "晶圆+5% 氦3+6%/级", EffectEn: "Alloy+5% He3+6%/Lv",
	},
	{
		ID: "deep_biosphere", Name: "深层生物圈循环", NameEn: "Deep Biosphere Loop",
		Desc: "反哺地下地堡词元币 +3%/级、星舰星尘 +4%/级，并推进生态改造度 +2%/级",
		DescEn: "+3%/Lv Bunker TC, +4%/Lv Starship StarDust & +2%/Lv Terraforming",
		MaxLevel: ColonyMaxDirectiveLevel, BaseCost: 280, CostMult: 1.48,
		EffectTag: "地堡+3% 星舰+4%/级", EffectEn: "Bunker+3% Ship+4%/Lv",
	},
	{
		ID: "gaia_archive", Name: "盖亚文明档案馆", NameEn: "Gaia Archive",
		Desc: "四基地离线蓄能上限同步 +1.0 小时/级，并提升殖民地氦-3 产速 +8%/级",
		DescEn: "+1.0h/Lv offline cap across all 4 realms & +8%/Lv Colony Helium-3",
		MaxLevel: ColonyMaxDirectiveLevel, BaseCost: 320, CostMult: 1.50,
		EffectTag: "四域蓄能+1h 氦3+8%/级", EffectEn: "Cap+1h He3+8%/Lv",
	},
}

var ColonyShipmentCatalog = []ColonyShipmentDef{
	{
		ID: "orbital_alloy_drop", Name: "轨道晶圆补给", NameEn: "Orbital Alloy Drop",
		Subtitle: "空投太空站轨道晶圆换取启动氦-3（每日限 3 次）",
		SubtitleEn: "Drop Station Orbit Alloy for refined Helium-3 canisters (3/day)",
		CostOrbitAlloy: 450, RewardHelium3: 210, LimitPeriod: "daily", MaxRuns: 3, RequiredOutpostID: "helium_extractor",
	},
	{
		ID: "helium_dividend", Name: "氦-3 能量分红", NameEn: "Helium-3 Energy Dividend",
		Subtitle: "通过轨道天梯回输地堡词元币、星尘与扭蛋币（需 C5，每日限 2 次）",
		SubtitleEn: "Beam Helium-3 energy back as TC + StarDust + 1 Ticket (C5, 2/day)",
		CostHelium3: 420, RewardPoints: 650, RewardStarDust: 380, RewardTickets: 1, LimitPeriod: "daily", MaxRuns: 2, RequiredOutpostID: "xenolab",
	},
	{
		ID: "gaia_singularity", Name: "盖亚奇点结晶", NameEn: "Gaia Singularity Core",
		Subtitle: "氦-3 与晶圆提纯 2 星核 + 3 碎片 + 20 超导冰晶 + 20 星际基因（需 C5，每周限 2 次）",
		SubtitleEn: "Fuse Helium-3 + Orbit Alloy into 2 Star Cores + 3 Shards + 20 Cryo + 20 Xeno (C5, 2/wk)",
		CostHelium3: 1100, CostOrbitAlloy: 500, RewardStarCores: 2, RewardShards: 3, LimitPeriod: "weekly", MaxRuns: 2, RequiredOutpostID: "xenolab",
	},
}

// Persisted Planetary Colony state inside game_bunker_profiles.state_json (zero DB schema change).

type ColonyOutpostSave struct {
	Unlocked bool `json:"unlocked"`
	Level    int  `json:"level"`
}

type ColonyCoreState struct {
	Launched              bool                          `json:"launched"`
	LaunchedAt            int64                         `json:"launchedAt,omitempty"`
	Helium3               int64                         `json:"helium3"`
	TotalHelium3Earned    int64                         `json:"totalHelium3Earned,omitempty"`
	Outposts              map[string]*ColonyOutpostSave `json:"outposts,omitempty"`
	Directives            map[string]int                `json:"directives,omitempty"`
	LastCollectAt         int64                         `json:"lastCollectAt,omitempty"`
	ShipmentDayKey        string                        `json:"shipmentDayKey,omitempty"`
	ShipmentDailyCounts   map[string]int                `json:"shipmentDailyCounts,omitempty"`
	ShipmentWeekKey       string                        `json:"shipmentWeekKey,omitempty"`
	ShipmentWeeklyCounts  map[string]int                `json:"shipmentWeeklyCounts,omitempty"`
	ShipmentsCompleted    int                           `json:"shipmentsCompleted,omitempty"`
}

type ColonyOutpostView struct {
	ColonyOutpostDef
	Unlocked        bool          `json:"unlocked"`
	Level           int           `json:"level"`
	NextUpgradeCost *int64        `json:"nextUpgradeCost"`
	EffectiveYield  int64         `json:"effectiveYield"`
	ActiveJob       *BuildJobView `json:"activeJob,omitempty"`
	NextBuildSec    int           `json:"nextBuildSec,omitempty"`
}

type ColonyDirectiveView struct {
	ColonyDirectiveDef
	Level        int           `json:"level"`
	NextCost     *int64        `json:"nextCost"`
	ActiveJob    *BuildJobView `json:"activeJob,omitempty"`
	NextBuildSec int           `json:"nextBuildSec,omitempty"`
}

type ColonyShipmentView struct {
	ColonyShipmentDef
	EffectiveRewardHelium3  int64  `json:"effectiveRewardHelium3"`
	EffectiveRewardPoints   int64  `json:"effectiveRewardPoints"`
	EffectiveRewardStarDust int64  `json:"effectiveRewardStarDust"`
	RunsUsed                int    `json:"runsUsed"`
	RemainingRuns           int    `json:"remainingRuns"`
	Unlocked                bool   `json:"unlocked"`
	CanRun                  bool   `json:"canRun"`
	LockReason              string `json:"lockReason,omitempty"`
}

type ColonyView struct {
	Launched              bool                  `json:"launched"`
	CanLaunch             bool                  `json:"canLaunch"`
	LaunchStarDustCost    int64                 `json:"launchStarDustCost"`
	LaunchOrbitAlloyCost  int64                 `json:"launchOrbitAlloyCost"`
	ReqStationTotalLevel  int                   `json:"reqStationTotalLevel"`
	ReqStationUnlocked    int                   `json:"reqStationUnlocked"`
	ReqColonySurveyLevel  int                   `json:"reqColonySurveyLevel"`
	CurStationTotalLevel  int                   `json:"curStationTotalLevel"`
	CurStationUnlocked    int                   `json:"curStationUnlocked"`
	CurColonySurveyLevel  int                   `json:"curColonySurveyLevel"`
	UnlockHint            string                `json:"unlockHint"`
	Helium3               int64                 `json:"helium3"`
	TotalHelium3Earned    int64                 `json:"totalHelium3Earned"`
	TerraformingPct       int                   `json:"terraformingPct"`
	EcoStage              int                   `json:"ecoStage"`
	EcoStageName          string                `json:"ecoStageName"`
	EcoStageNameEn        string                `json:"ecoStageNameEn"`
	EcoStageArtFile       string                `json:"ecoStageArtFile"`
	EcoGlobalYieldPct     int                   `json:"ecoGlobalYieldPct"`
	EcoGlobalOfflineHours float64               `json:"ecoGlobalOfflineHours"`
	NextStagePct          *int                  `json:"nextStagePct"`
	NextStageName         string                `json:"nextStageName,omitempty"`
	NextStageNameEn       string                `json:"nextStageNameEn,omitempty"`
	Outposts              []ColonyOutpostView   `json:"outposts"`
	UnlockedOutpostCount  int                   `json:"unlockedOutpostCount"`
	TotalOutposts         int                   `json:"totalOutposts"`
	TotalOutpostLevel     int                   `json:"totalOutpostLevel"`
	Directives            []ColonyDirectiveView `json:"directives"`
	Shipments             []ColonyShipmentView  `json:"shipments"`
	ShipmentsCompleted    int                   `json:"shipmentsCompleted"`
	StationSupplyBonusPct int                   `json:"stationSupplyBonusPct"`
	BunkerSynergyPct      int                   `json:"bunkerSynergyPct"`
	StarshipSynergyPct    int                   `json:"starshipSynergyPct"`
	StationSynergyPct     int                   `json:"stationSynergyPct"`
	OfflineBonusHours     float64               `json:"offlineBonusHours"`
	BaseHourlyYield       int64                 `json:"baseHourlyYield"`
	HourlyYield           int64                 `json:"hourlyYield"`
	BonusPct              int                   `json:"bonusPct"`
	OfflineCapHours       float64               `json:"offlineCapHours"`
	PendingCollect        int64                 `json:"pendingCollect"`
}

func defaultColonyCoreState() *ColonyCoreState {
	outposts := make(map[string]*ColonyOutpostSave, len(ColonyOutpostCatalog))
	for _, o := range ColonyOutpostCatalog {
		open := o.ID == "helium_extractor" || o.ID == "bio_dome"
		lv := 0
		if open {
			lv = 1
		}
		outposts[o.ID] = &ColonyOutpostSave{Unlocked: open, Level: lv}
	}
	dirs := make(map[string]int, len(ColonyDirectiveCatalog))
	for _, d := range ColonyDirectiveCatalog {
		dirs[d.ID] = 0
	}
	return &ColonyCoreState{
		Outposts:             outposts,
		Directives:           dirs,
		ShipmentDailyCounts:  map[string]int{},
		ShipmentWeeklyCounts: map[string]int{},
	}
}

func normalizeColonyCoreState(raw *ColonyCoreState, now time.Time) *ColonyCoreState {
	out := defaultColonyCoreState()
	nowMs := now.UnixMilli()
	dayKey := bunkerShanghaiDayKey(now)
	weekKey := bunkerShanghaiWeekKey(now)
	out.ShipmentDayKey = dayKey
	out.ShipmentWeekKey = weekKey
	if raw == nil {
		return out
	}
	out.Launched = raw.Launched
	out.LaunchedAt = raw.LaunchedAt
	out.Helium3 = maxInt64(0, raw.Helium3)
	out.TotalHelium3Earned = maxInt64(0, raw.TotalHelium3Earned)
	out.LastCollectAt = raw.LastCollectAt
	out.ShipmentsCompleted = maxInt(0, raw.ShipmentsCompleted)

	for _, o := range ColonyOutpostCatalog {
		prev := raw.Outposts[o.ID]
		if prev == nil {
			continue
		}
		lv := prev.Level
		if prev.Unlocked && lv < 1 {
			lv = 1
		}
		if !prev.Unlocked {
			lv = 0
		}
		if lv > o.MaxLevel {
			lv = o.MaxLevel
		}
		out.Outposts[o.ID] = &ColonyOutpostSave{Unlocked: prev.Unlocked, Level: lv}
	}
	if out.Launched {
		for _, starter := range []string{"helium_extractor", "bio_dome"} {
			if out.Outposts[starter] == nil || !out.Outposts[starter].Unlocked {
				out.Outposts[starter] = &ColonyOutpostSave{Unlocked: true, Level: 1}
			}
		}
		if out.LastCollectAt <= 0 {
			out.LastCollectAt = nowMs
		}
	}
	for _, d := range ColonyDirectiveCatalog {
		lv := raw.Directives[d.ID]
		if lv < 0 {
			lv = 0
		}
		if lv > d.MaxLevel {
			lv = d.MaxLevel
		}
		out.Directives[d.ID] = lv
	}
	if raw.ShipmentDayKey == dayKey {
		for k, v := range raw.ShipmentDailyCounts {
			if v > 0 {
				out.ShipmentDailyCounts[k] = v
			}
		}
	}
	if raw.ShipmentWeekKey == weekKey {
		for k, v := range raw.ShipmentWeeklyCounts {
			if v > 0 {
				out.ShipmentWeeklyCounts[k] = v
			}
		}
	}
	return out
}

func colonyOutpostDefByID(id string) (ColonyOutpostDef, bool) {
	for _, o := range ColonyOutpostCatalog {
		if o.ID == id {
			return o, true
		}
	}
	return ColonyOutpostDef{}, false
}

func colonyDirectiveDefByID(id string) (ColonyDirectiveDef, bool) {
	for _, d := range ColonyDirectiveCatalog {
		if d.ID == id {
			return d, true
		}
	}
	return ColonyDirectiveDef{}, false
}

func colonyShipmentDefByID(id string) (ColonyShipmentDef, bool) {
	for _, s := range ColonyShipmentCatalog {
		if s.ID == id {
			return s, true
		}
	}
	return ColonyShipmentDef{}, false
}

func colonyOutpostUpgradeCost(def ColonyOutpostDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	cost := int64(math.Round(float64(def.BaseUpgrade) * math.Pow(1.45, float64(maxInt(0, curLevel-1)))))
	return &cost
}

func colonyDirectiveNextCost(def ColonyDirectiveDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	cost := int64(math.Round(float64(def.BaseCost) * math.Pow(def.CostMult, float64(maxInt(0, curLevel)))))
	return &cost
}

func colonyTerraformingAndStage(st *ColonyCoreState) (int, ColonyStageDef, *ColonyStageDef) {
	if !st.Launched {
		next := ColonyStageCatalog[1]
		return 0, ColonyStageCatalog[0], &next
	}
	outLv := func(id string) int {
		if o := st.Outposts[id]; o != nil && o.Unlocked {
			return o.Level
		}
		return 0
	}
	unlocked := 0
	for _, o := range ColonyOutpostCatalog {
		if outLv(o.ID) > 0 {
			unlocked++
		}
	}
	pct := min(100, outLv("bio_dome")*4+outLv("atmo_tower")*5+(st.Directives["magnetosphere"]+st.Directives["deep_biosphere"])*2+unlocked*2)
	cur := ColonyStageCatalog[0]
	var next *ColonyStageDef
	for i := range ColonyStageCatalog {
		if pct >= ColonyStageCatalog[i].MinPct {
			cur = ColonyStageCatalog[i]
			if i+1 < len(ColonyStageCatalog) {
				cand := ColonyStageCatalog[i+1]
				next = &cand
			} else {
				next = nil
			}
		}
	}
	return pct, cur, next
}

// Cross-base bonuses exported from Planetary Colony into Bunker, Starship & Space Station.

type colonyCrossBonuses struct {
	BunkerYieldPct    int
	StarshipYieldPct  int
	StationYieldPct   int
	OfflineBonusHours float64
}

func computeColonyCrossBonuses(raw *ColonyCoreState, now time.Time) colonyCrossBonuses {
	st := normalizeColonyCoreState(raw, now)
	if !st.Launched {
		return colonyCrossBonuses{}
	}
	_, ecoStage, _ := colonyTerraformingAndStage(st)
	outLv := func(id string) int {
		if o := st.Outposts[id]; o != nil && o.Unlocked {
			return o.Level
		}
		return 0
	}
	xenoLv := outLv("xenolab")
	elevLv := outLv("space_elevator")
	magLv := st.Directives["magnetosphere"]
	cryoLv := st.Directives["cryo_pipeline"]
	bioLoopLv := st.Directives["deep_biosphere"]
	gaiaLv := st.Directives["gaia_archive"]

	shared := ecoStage.GlobalYieldPct + xenoLv*2 + elevLv*3 + magLv*2
	return colonyCrossBonuses{
		BunkerYieldPct:    shared + bioLoopLv*3,
		StarshipYieldPct:  shared + bioLoopLv*4,
		StationYieldPct:   shared + cryoLv*5,
		OfflineBonusHours: ecoStage.GlobalOfflineHours + float64(gaiaLv)*1.0,
	}
}

func computeColonyView(raw *ColonyCoreState, stationRaw *StationCoreState, shipRaw *StarshipCoreState, bunkerRaw *BunkerCoreState, metrics BunkerMetricsView, now time.Time, buildQueue []BuildJobSave) ColonyView {
	nowMs := now.UnixMilli()
	st := normalizeColonyCoreState(raw, now)
	station := normalizeStationCoreState(stationRaw, now)
	ship := normalizeStarshipCoreState(shipRaw, nowMs)
	buildSpeedPct := bunkerBuildSpeedBonusPct(bunkerRaw)
	colonyJobs := map[string]*BuildJobView{}
	for _, bj := range buildQueue {
		if bj.Realm == "colony" {
			v := toBuildJobView(bj, nowMs)
			colonyJobs[bj.Kind+":"+bj.TargetID] = &v
		}
	}

	stationUnlocked := 0
	stationTotalLv := 0
	surveyLv := 0
	if station.Launched {
		for _, m := range StationModuleCatalog {
			if ms := station.Modules[m.ID]; ms != nil && ms.Unlocked {
				stationUnlocked++
				stationTotalLv += ms.Level
			}
		}
		surveyLv = station.Research["colony_survey"]
	}
	reqMet := station.Launched && (stationTotalLv >= ColonyReqStationTotalLevel || stationUnlocked >= ColonyReqStationUnlocked || surveyLv >= ColonyReqColonySurveyLevel)
	canLaunch := !st.Launched && reqMet && ship.StarDust >= ColonyLaunchStarDustCost && station.OrbitAlloy >= ColonyLaunchOrbitAlloyCost

	unlockHint := fmt.Sprintf(
		"太空站建成且总级 ≥ %d（或解锁 %d 模块 / 殖民测绘 Lv.%d），投入 %d 星尘 + %d 轨道晶圆即可开拓行星殖民地",
		ColonyReqStationTotalLevel, ColonyReqStationUnlocked, ColonyReqColonySurveyLevel, ColonyLaunchStarDustCost, ColonyLaunchOrbitAlloyCost,
	)
	if reqMet && !st.Launched {
		unlockHint = fmt.Sprintf("殖民航标已锁定 · 投入 %d 星尘 + %d 轨道晶圆降落建立殖民地（赠 %d 氦-3）", ColonyLaunchStarDustCost, ColonyLaunchOrbitAlloyCost, ColonyStarterHelium3)
	}

	terraPct, ecoStage, nextStage := colonyTerraformingAndStage(st)

	outLv := func(id string) int {
		if o := st.Outposts[id]; o != nil && o.Unlocked {
			return o.Level
		}
		return 0
	}
	bioLv := outLv("bio_dome")
	geoLv := outLv("geo_reactor")
	atmoLv := outLv("atmo_tower")
	magLv := st.Directives["magnetosphere"]
	cryoLv := st.Directives["cryo_pipeline"]
	gaiaLv := st.Directives["gaia_archive"]

	stationSupplyBonus := min(ColonyMaxStationSupplyBonus, stationTotalLv*2)
	if !st.Launched {
		stationSupplyBonus = 0
	}
	bonusPct := stationSupplyBonus + bioLv*3 + ecoStage.GlobalYieldPct + magLv*2 + cryoLv*6 + gaiaLv*8 + bunkerAwakenedCrewAuraPct(bunkerRaw)
	ocMult := 1.0
	if geoLv > 0 && metrics.Overclock.TotalMultiplier > 1.0 {
		ocMult = 1.0 + (metrics.Overclock.TotalMultiplier-1.0)*math.Min(1.0, 0.4+float64(geoLv)*0.06)
	}

	outposts := make([]ColonyOutpostView, 0, len(ColonyOutpostCatalog))
	var baseHourly int64
	unlockedCount := 0
	totalOutpostLv := 0
	for outIdx, odef := range ColonyOutpostCatalog {
		rec := st.Outposts[odef.ID]
		unlocked := rec != nil && rec.Unlocked
		lv := 0
		if unlocked {
			lv = rec.Level
			unlockedCount++
			totalOutpostLv += lv
		}
		outBase := int64(lv) * odef.YieldPerLevel
		baseHourly += outBase
		eff := int64(math.Round(float64(outBase) * (1.0 + float64(bonusPct)/100.0) * ocMult))
		var nextCost *int64
		if unlocked {
			nextCost = colonyOutpostUpgradeCost(odef, lv)
		}
		activeJob := colonyJobs["upgrade:"+odef.ID]
		if activeJob == nil {
			activeJob = colonyJobs["unlock:"+odef.ID]
		}
		nextBuildSec := 0
		if !unlocked {
			nextBuildSec = colonyBuildDurationSec(outIdx, 1, true, buildSpeedPct)
		} else if lv < odef.MaxLevel {
			nextBuildSec = colonyBuildDurationSec(outIdx, lv+1, false, buildSpeedPct)
		}
		outposts = append(outposts, ColonyOutpostView{
			ColonyOutpostDef: odef,
			Unlocked:         unlocked,
			Level:            lv,
			NextUpgradeCost:  nextCost,
			EffectiveYield:   eff,
			ActiveJob:        activeJob,
			NextBuildSec:     nextBuildSec,
		})
	}

	var hourlyYield int64
	if st.Launched {
		hourlyYield = int64(math.Round(float64(baseHourly) * (1.0 + float64(bonusPct)/100.0) * ocMult))
	}
	cross := computeColonyCrossBonuses(st, now)
	offlineCapHours := ColonyBaseOfflineHours + float64(geoLv)*1.0 + cross.OfflineBonusHours
	var pendingCollect int64
	if st.Launched && st.LastCollectAt > 0 && hourlyYield > 0 {
		elapsedH := float64(nowMs-st.LastCollectAt) / 3600000.0
		if elapsedH > offlineCapHours {
			elapsedH = offlineCapHours
		}
		if elapsedH > 0 {
			pendingCollect = int64(math.Floor(float64(hourlyYield) * elapsedH))
		}
	}

	shipBoostPct := atmoLv * 6
	shipments := make([]ColonyShipmentView, 0, len(ColonyShipmentCatalog))
	for _, sdef := range ColonyShipmentCatalog {
		used := st.ShipmentDailyCounts[sdef.ID]
		if sdef.LimitPeriod == "weekly" {
			used = st.ShipmentWeeklyCounts[sdef.ID]
		}
		rem := maxInt(0, sdef.MaxRuns-used)
		unlocked := st.Launched && outLv(sdef.RequiredOutpostID) > 0
		effHe3 := int64(math.Round(float64(sdef.RewardHelium3) * (1.0 + float64(shipBoostPct)/100.0)))
		effPts := int64(math.Round(float64(sdef.RewardPoints) * (1.0 + float64(shipBoostPct)/100.0)))
		effDust := int64(math.Round(float64(sdef.RewardStarDust) * (1.0 + float64(shipBoostPct)/100.0)))
		lockReason := ""
		if !st.Launched {
			lockReason = "需先建立行星殖民地"
		} else if !unlocked {
			if od, ok := colonyOutpostDefByID(sdef.RequiredOutpostID); ok {
				lockReason = fmt.Sprintf("需先启用 %s %s", od.Code, od.Name)
			} else {
				lockReason = "前哨未启用"
			}
		} else if rem <= 0 {
			if sdef.LimitPeriod == "weekly" {
				lockReason = "本周额度已满"
			} else {
				lockReason = "今日额度已满"
			}
		}
		affordable := station.OrbitAlloy >= sdef.CostOrbitAlloy && st.Helium3 >= sdef.CostHelium3
		shipments = append(shipments, ColonyShipmentView{
			ColonyShipmentDef:       sdef,
			EffectiveRewardHelium3:  effHe3,
			EffectiveRewardPoints:   effPts,
			EffectiveRewardStarDust: effDust,
			RunsUsed:                used,
			RemainingRuns:           rem,
			Unlocked:                unlocked,
			CanRun:                  unlocked && rem > 0 && affordable,
			LockReason:              lockReason,
		})
	}

	directives := make([]ColonyDirectiveView, 0, len(ColonyDirectiveCatalog))
	for _, ddef := range ColonyDirectiveCatalog {
		lv := st.Directives[ddef.ID]
		nextSec := 0
		if lv < ddef.MaxLevel {
			nextSec = colonyDirectiveBuildDurationSec(lv+1, buildSpeedPct)
		}
		directives = append(directives, ColonyDirectiveView{
			ColonyDirectiveDef: ddef,
			Level:              lv,
			NextCost:           colonyDirectiveNextCost(ddef, lv),
			ActiveJob:          colonyJobs["directive:"+ddef.ID],
			NextBuildSec:       nextSec,
		})
	}

	var nextStagePct *int
	nextStageName := ""
	nextStageNameEn := ""
	if nextStage != nil {
		p := nextStage.MinPct
		nextStagePct = &p
		nextStageName = nextStage.Name
		nextStageNameEn = nextStage.NameEn
	}

	return ColonyView{
		Launched:              st.Launched,
		CanLaunch:             canLaunch,
		LaunchStarDustCost:    ColonyLaunchStarDustCost,
		LaunchOrbitAlloyCost:  ColonyLaunchOrbitAlloyCost,
		ReqStationTotalLevel:  ColonyReqStationTotalLevel,
		ReqStationUnlocked:    ColonyReqStationUnlocked,
		ReqColonySurveyLevel:  ColonyReqColonySurveyLevel,
		CurStationTotalLevel:  stationTotalLv,
		CurStationUnlocked:    stationUnlocked,
		CurColonySurveyLevel:  surveyLv,
		UnlockHint:            unlockHint,
		Helium3:               st.Helium3,
		TotalHelium3Earned:    st.TotalHelium3Earned,
		TerraformingPct:       terraPct,
		EcoStage:              ecoStage.Stage,
		EcoStageName:          ecoStage.Name,
		EcoStageNameEn:        ecoStage.NameEn,
		EcoStageArtFile:       ecoStage.ArtFile,
		EcoGlobalYieldPct:     ecoStage.GlobalYieldPct,
		EcoGlobalOfflineHours: ecoStage.GlobalOfflineHours,
		NextStagePct:          nextStagePct,
		NextStageName:         nextStageName,
		NextStageNameEn:       nextStageNameEn,
		Outposts:              outposts,
		UnlockedOutpostCount:  unlockedCount,
		TotalOutposts:         len(ColonyOutpostCatalog),
		TotalOutpostLevel:     totalOutpostLv,
		Directives:            directives,
		Shipments:             shipments,
		ShipmentsCompleted:    st.ShipmentsCompleted,
		StationSupplyBonusPct: stationSupplyBonus,
		BunkerSynergyPct:      cross.BunkerYieldPct,
		StarshipSynergyPct:    cross.StarshipYieldPct,
		StationSynergyPct:     cross.StationYieldPct,
		OfflineBonusHours:     cross.OfflineBonusHours,
		BaseHourlyYield:       baseHourly,
		HourlyYield:           hourlyYield,
		BonusPct:              bonusPct,
		OfflineCapHours:       offlineCapHours,
		PendingCollect:        pendingCollect,
	}
}

// ==================== Planetary Colony Mutation Endpoints ====================

func (s *UsageService) ColonyLaunch(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		station := normalizeStationCoreState(rec.Blob.Station, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if col.Launched {
			return bunkerBadRequest("colony_already_launched", "行星殖民地已建立，无需重复降落")
		}
		stationUnlocked := 0
		stationTotalLv := 0
		surveyLv := 0
		if station.Launched {
			for _, m := range StationModuleCatalog {
				if ms := station.Modules[m.ID]; ms != nil && ms.Unlocked {
					stationUnlocked++
					stationTotalLv += ms.Level
				}
			}
			surveyLv = station.Research["colony_survey"]
		}
		if !station.Launched || (stationTotalLv < ColonyReqStationTotalLevel && stationUnlocked < ColonyReqStationUnlocked && surveyLv < ColonyReqColonySurveyLevel) {
			return bunkerBadRequest("colony_locked", fmt.Sprintf("需先建成太空站并达总级 ≥ %d（或解锁 %d 模块 / 殖民测绘 Lv.%d）", ColonyReqStationTotalLevel, ColonyReqStationUnlocked, ColonyReqColonySurveyLevel))
		}
		if ship.StarDust < ColonyLaunchStarDustCost {
			return bunkerBadRequest("insufficient_stardust", fmt.Sprintf("曲率星尘不足，建立殖民地需 %d 星尘", ColonyLaunchStarDustCost))
		}
		if station.OrbitAlloy < ColonyLaunchOrbitAlloyCost {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，建立殖民地需 %d 晶圆", ColonyLaunchOrbitAlloyCost))
		}
		ship.StarDust -= ColonyLaunchStarDustCost
		station.OrbitAlloy -= ColonyLaunchOrbitAlloyCost
		col.Launched = true
		col.LaunchedAt = nowMs
		col.LastCollectAt = nowMs
		col.Helium3 += ColonyStarterHelium3
		col.TotalHelium3Earned += ColonyStarterHelium3
		col.Outposts["helium_extractor"] = &ColonyOutpostSave{Unlocked: true, Level: 1}
		col.Outposts["bio_dome"] = &ColonyOutpostSave{Unlocked: true, Level: 1}
		rec.Blob.Starship = ship
		rec.Blob.Station = station
		rec.Blob.Colony = col
		bunkerAddSeasonXP(rec, 120)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"launched":       true,
			"starterHelium3": ColonyStarterHelium3,
			"helium3":        col.Helium3,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ColonyUnlockOutpost(ctx context.Context, actor BunkerActor, outpostID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := colonyOutpostDefByID(strings.TrimSpace(outpostID))
	if !ok {
		return nil, bunkerBadRequest("invalid_outpost", "无效的殖民地前哨")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !col.Launched {
			return bunkerBadRequest("colony_not_launched", "请先建立行星殖民地")
		}
		if slot := col.Outposts[def.ID]; slot != nil && slot.Unlocked {
			return bunkerBadRequest("outpost_already_unlocked", "该前哨已启用")
		}
		if findActiveBuildJob(rec.Blob, "colony", "", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在施工中", def.Code, def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "colony")
		if countRealmActiveJobs(rec.Blob, "colony") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("行星工程队已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		if col.Helium3 < def.UnlockCost {
			return bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，启用 %s 需 %d 氦-3", def.Name, def.UnlockCost))
		}
		col.Helium3 -= def.UnlockCost
		rec.Blob.Colony = col
		bayRank := def.BayIndex
		if def.Section == "lower" {
			bayRank += 3
		}
		nowMs := now.UnixMilli()
		durSec := colonyBuildDurationSec(bayRank, 1, true, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_c_%s_%d", def.ID, nowMs),
			Realm:       "colony",
			Kind:        "unlock",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s %s", def.Code, def.Name),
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
			"outpostId":  def.ID,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"cost":       def.UnlockCost,
			"helium3":    col.Helium3,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ColonyUpgradeOutpost(ctx context.Context, actor BunkerActor, outpostID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := colonyOutpostDefByID(strings.TrimSpace(outpostID))
	if !ok {
		return nil, bunkerBadRequest("invalid_outpost", "无效的殖民地前哨")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !col.Launched {
			return bunkerBadRequest("colony_not_launched", "请先建立行星殖民地")
		}
		slot := col.Outposts[def.ID]
		if slot == nil || !slot.Unlocked {
			return bunkerBadRequest("outpost_locked", "请先启用该前哨")
		}
		costPtr := colonyOutpostUpgradeCost(def, slot.Level)
		if costPtr == nil {
			return bunkerBadRequest("outpost_max_level", "该前哨已升至满级")
		}
		if findActiveBuildJob(rec.Blob, "colony", "", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在施工中", def.Code, def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "colony")
		if countRealmActiveJobs(rec.Blob, "colony") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("行星工程队已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		cost := *costPtr
		if col.Helium3 < cost {
			return bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，升级 %s 需 %d 氦-3", def.Name, cost))
		}
		col.Helium3 -= cost
		rec.Blob.Colony = col
		bayRank := def.BayIndex
		if def.Section == "lower" {
			bayRank += 3
		}
		nowMs := now.UnixMilli()
		targetLv := slot.Level + 1
		durSec := colonyBuildDurationSec(bayRank, targetLv, false, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_c_%s_%d", def.ID, nowMs),
			Realm:       "colony",
			Kind:        "upgrade",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s %s → Lv.%d", def.Code, def.Name, targetLv),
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
			"outpostId":  def.ID,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"targetLv":   targetLv,
			"cost":       cost,
			"helium3":    col.Helium3,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ColonyCollectYield(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !col.Launched {
			return bunkerBadRequest("colony_not_launched", "请先建立行星殖民地")
		}
		rec.Blob.Colony = col
		curView, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		collected := curView.Colony.PendingCollect
		if collected > 0 {
			col.Helium3 += collected
			col.TotalHelium3Earned += collected
			col.LastCollectAt = now.UnixMilli()
			rec.Blob.Colony = col
			bunkerAddSeasonXP(rec, 30)
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"collected":  collected,
			"helium3":    col.Helium3,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ColonyRunShipment(ctx context.Context, actor BunkerActor, shipmentID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := colonyShipmentDefByID(strings.TrimSpace(shipmentID))
	if !ok {
		return nil, bunkerBadRequest("invalid_shipment", "无效的天梯货运单")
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
		station := normalizeStationCoreState(rec.Blob.Station, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !col.Launched {
			return bunkerBadRequest("colony_not_launched", "请先建立行星殖民地")
		}
		rec.Blob.Starship = ship
		rec.Blob.Station = station
		rec.Blob.Colony = col
		curView, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		var sv *ColonyShipmentView
		for i := range curView.Colony.Shipments {
			if curView.Colony.Shipments[i].ID == def.ID {
				sv = &curView.Colony.Shipments[i]
				break
			}
		}
		if sv == nil || !sv.Unlocked {
			msg := "货运条件未满足"
			if sv != nil && sv.LockReason != "" {
				msg = sv.LockReason
			}
			return bunkerBadRequest("shipment_locked", msg)
		}
		if sv.RemainingRuns <= 0 {
			return bunkerBadRequest("shipment_limit_reached", sv.LockReason)
		}
		if def.CostOrbitAlloy > 0 && station.OrbitAlloy < def.CostOrbitAlloy {
			return bunkerBadRequest("insufficient_orbit_alloy", fmt.Sprintf("轨道晶圆不足，需 %d 晶圆", def.CostOrbitAlloy))
		}
		if def.CostHelium3 > 0 && col.Helium3 < def.CostHelium3 {
			return bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，需 %d 氦-3", def.CostHelium3))
		}
		station.OrbitAlloy -= def.CostOrbitAlloy
		col.Helium3 -= def.CostHelium3

		rewardHe3 := sv.EffectiveRewardHelium3
		rewardPts := sv.EffectiveRewardPoints
		rewardDust := sv.EffectiveRewardStarDust
		if rewardHe3 > 0 {
			col.Helium3 += rewardHe3
			col.TotalHelium3Earned += rewardHe3
		}
		if rewardPts > 0 {
			rec.GamePoints += rewardPts
			rec.Blob.Bunker.Stats.LifetimePoints += rewardPts
		}
		if rewardDust > 0 {
			ship.StarDust += rewardDust
			ship.TotalStarDustEarned += rewardDust
		}
		if def.RewardTickets > 0 {
			rec.Blob.Bunker.Gacha.Tickets += def.RewardTickets
		}
		if def.RewardShards > 0 {
			var targetCrew string
			for cid := range rec.Blob.Bunker.Crew {
				targetCrew = cid
				break
			}
			if targetCrew != "" && rec.Blob.Bunker.Crew[targetCrew] != nil {
				rec.Blob.Bunker.Crew[targetCrew].Shards += def.RewardShards
			}
		}
		if def.RewardStarCores > 0 {
			rec.Blob.Bunker.StarCores += def.RewardStarCores
			rec.Blob.Bunker.TotalStarCoresEarned += def.RewardStarCores
		}
		if def.ID == "gaia_singularity" {
			rec.Blob.Bunker.Materials.CryoCrystals += 20
			rec.Blob.Bunker.Materials.XenoGenes += 20
		}
		if def.LimitPeriod == "weekly" {
			col.ShipmentWeeklyCounts[def.ID]++
		} else {
			col.ShipmentDailyCounts[def.ID]++
		}
		col.ShipmentsCompleted++
		rec.Blob.Starship = ship
		rec.Blob.Station = station
		rec.Blob.Colony = col
		bunkerAddSeasonXP(rec, 35)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"shipmentId":      def.ID,
			"rewardHelium3":   rewardHe3,
			"rewardPoints":    rewardPts,
			"rewardStarDust":  rewardDust,
			"rewardTickets":   def.RewardTickets,
			"rewardShards":    def.RewardShards,
			"rewardStarCores": def.RewardStarCores,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) ColonyUpgradeDirective(ctx context.Context, actor BunkerActor, directiveID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := colonyDirectiveDefByID(strings.TrimSpace(directiveID))
	if !ok {
		return nil, bunkerBadRequest("invalid_directive", "无效的行星生态改造法令")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		col := normalizeColonyCoreState(rec.Blob.Colony, now)
		if !col.Launched {
			return bunkerBadRequest("colony_not_launched", "请先建立行星殖民地")
		}
		curLv := col.Directives[def.ID]
		costPtr := colonyDirectiveNextCost(def, curLv)
		if costPtr == nil {
			return bunkerBadRequest("directive_max_level", "该生态法令已达满级")
		}
		if findActiveBuildJob(rec.Blob, "colony", "directive", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s 正在推进施工中", def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "colony")
		if countRealmActiveJobs(rec.Blob, "colony") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("行星工程队已满（%d/%d），请待竣工或使用算力加速", maxCap, maxCap))
		}
		cost := *costPtr
		if col.Helium3 < cost {
			return bunkerBadRequest("insufficient_helium3", fmt.Sprintf("氦-3 不足，推进 %s 需 %d 氦-3", def.Name, cost))
		}
		col.Helium3 -= cost
		rec.Blob.Colony = col
		nowMs := now.UnixMilli()
		targetLv := curLv + 1
		durSec := colonyDirectiveBuildDurationSec(targetLv, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_cd_%s_%d", def.ID, nowMs),
			Realm:       "colony",
			Kind:        "directive",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s → Lv.%d", def.Name, targetLv),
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
			"directiveId": def.ID,
			"queued":      true,
			"job":         toBuildJobView(job, nowMs),
			"targetLv":    targetLv,
			"cost":        cost,
			"helium3":     col.Helium3,
			"engagement":  view,
		}
		return nil
	})
	return out, err
}
