package service

import (
	"context"
	"fmt"
	"math"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
)

// ==================== Haolema 2.0 Stage 2 Constants ====================

const (
	StarshipMaxHullTier = 4

	PlanetGridCols = 7
	PlanetGridRows = 5

	PlanetMaxBuildingLevel   = 10
	PlanetBaseOfflineHours   = 12.0
	PlanetObstacleClearSec   = 900  // 15 min brisk clearing
	PlanetObstacleClearCost  = 80   // Helium-3
	PlanetWonderMinCmdLevel  = 4
	PlanetRefineryMinCmdLv   = 2
	PlanetPowerAuraPct       = 15 // geo_reactor 3x3 aura
	PlanetOasisAuraPct       = 30 // bio_dome <-> atmo_tower adjacent
	PlanetLogisticsAuraPct   = 25 // launch_pad <-> drill/refinery adjacent
	PlanetWonderAuraPct      = 20 // 2x2 planet_wonder adjacent
	PlanetRichVeinBonusPct   = 50 // drill on he3_vein / refinery on spec_vein
	PlanetGeoRiftPowerPct    = 40 // geo_reactor on geo_rift
)

// ==================== Starship 4-Tier Hull Class Ascension ====================

type StarshipHullClassDef struct {
	Tier                 int    `json:"tier"`
	Name                 string `json:"name"`
	NameEn               string `json:"nameEn"`
	Subtitle             string `json:"subtitle"`
	SubtitleEn           string `json:"subtitleEn"`
	ReqTotalDeckLevel    int    `json:"reqTotalDeckLevel"`
	CostStarDust         int64  `json:"costStarDust"`
	CostHullPlates       int    `json:"costHullPlates"`
	CostCryoCrystals     int64  `json:"costCryoCrystals"`
	CostXenoGenes        int64  `json:"costXenoGenes"`
	CostAntimatterAlloy  int64  `json:"costAntimatterAlloy"`
	CostNebulaCapacitors int64  `json:"costNebulaCapacitors"`
	CostStarCores        int    `json:"costStarCores"`
	YieldBonusPct        int    `json:"yieldBonusPct"`
	FleetPowerBonus      int    `json:"fleetPowerBonus"`
	QueueSlots           int    `json:"queueSlots"`
	PowerCapBonus        int    `json:"powerCapBonus"`
}

var StarshipHullClassCatalog = []StarshipHullClassDef{
	{
		Tier: 1, Name: "一阶 · 护卫舰", NameEn: "Tier I · Frigate",
		Subtitle: "初始深空勘测舰体，支持轨道航线与 1 条工程臂", SubtitleEn: "Starter deep-space hull with 1 build arm",
		ReqTotalDeckLevel: 0, YieldBonusPct: 0, FleetPowerBonus: 120, QueueSlots: 1, PowerCapBonus: 0,
	},
	{
		Tier: 2, Name: "二阶 · 巡洋舰", NameEn: "Tier II · Cruiser",
		Subtitle: "扩编 2 条工程臂 · 解锁 P1/P2 星域策略远征占领", SubtitleEn: "2 build arms · Unlocks P1/P2 planetary conquest",
		ReqTotalDeckLevel: 12, CostStarDust: 1200, CostHullPlates: 4,
		YieldBonusPct: 15, FleetPowerBonus: 260, QueueSlots: 2, PowerCapBonus: 6,
	},
	{
		Tier: 3, Name: "三阶 · 无畏舰", NameEn: "Tier III · Dreadnought",
		Subtitle: "重装跃迁主力舰 · 解锁 P4/P5 高危星域攻占", SubtitleEn: "Heavy warp battleship · Unlocks P4/P5 conquest",
		ReqTotalDeckLevel: 24, CostStarDust: 3000, CostHullPlates: 10, CostCryoCrystals: 80, CostXenoGenes: 80, CostStarCores: 2,
		YieldBonusPct: 30, FleetPowerBonus: 440, QueueSlots: 2, PowerCapBonus: 14,
	},
	{
		Tier: 4, Name: "四阶 · 星际方舟", NameEn: "Tier IV · Interstellar Ark",
		Subtitle: "终极文明母舰 · 3 条工程臂 · 解锁 P6 盖亚母星征服", SubtitleEn: "Apex arkship · 3 build arms · Unlocks P6 Gaia conquest",
		ReqTotalDeckLevel: 40, CostStarDust: 6500, CostHullPlates: 18, CostAntimatterAlloy: 120, CostNebulaCapacitors: 60, CostStarCores: 4,
		YieldBonusPct: 50, FleetPowerBonus: 700, QueueSlots: 3, PowerCapBonus: 24,
	},
}

func ensureBunkerMaterials(b *BunkerCoreState) *BunkerMaterialsSave {
	if b == nil {
		return &BunkerMaterialsSave{}
	}
	return &b.Materials
}

func starshipHullClassDef(tier int) StarshipHullClassDef {
	t := max(1, min(StarshipMaxHullTier, tier))
	return StarshipHullClassCatalog[t-1]
}

// Starship & Station Power Load calculators (non-destructive for legacy saves)
func computeStarshipPowerLoad(st *StarshipCoreState) (used int, cap int) {
	if st == nil || !st.Launched {
		return 0, 16
	}
	hull := starshipHullClassDef(max(1, st.HullTier))
	warpLv := 1
	if d := st.Decks["warp_core"]; d != nil && d.Unlocked {
		warpLv = max(1, d.Level)
	}
	cap = 14 + warpLv*4 + hull.PowerCapBonus
	for _, ddef := range StarshipDeckCatalog {
		if ddef.ID == "warp_core" {
			continue
		}
		if d := st.Decks[ddef.ID]; d != nil && d.Unlocked {
			used += 2 + max(1, d.Level)
		}
	}
	return used, cap
}

func computeStationPowerLoad(st *StationCoreState) (used int, cap int) {
	if st == nil || !st.Launched {
		return 0, 16
	}
	solarLv := 1
	if m := st.Modules["solar_ring"]; m != nil && m.Unlocked {
		solarLv = max(1, m.Level)
	}
	cap = 14 + solarLv*4
	for _, mdef := range StationModuleCatalog {
		if mdef.ID == "solar_ring" {
			continue
		}
		if m := st.Modules[mdef.ID]; m != nil && m.Unlocked {
			used += 2 + max(1, m.Level)
		}
	}
	return used, cap
}

// ==================== 6-Planet Galaxy & 9-Building City-Builder Catalogs ====================

type GalaxyPlanetDef struct {
	ID                  string `json:"id"`
	Code                string `json:"code"`
	Name                string `json:"name"`
	NameEn              string `json:"nameEn"`
	Subtitle            string `json:"subtitle"`
	SubtitleEn          string `json:"subtitleEn"`
	Biome               string `json:"biome"` // crimson | cryo | spore | forge | nebula | gaia
	AccentColor         string `json:"accentColor"`
	ArtFile             string `json:"artFile"`
	MapX                int    `json:"mapX"` // 0..100 percentage on Galaxy Map
	MapY                int    `json:"mapY"`
	PrevPlanetID        string `json:"prevPlanetId,omitempty"`
	ReqHullTier         int    `json:"reqHullTier"`
	ReqStationSurveyLv  int    `json:"reqStationSurveyLv"`
	SurveyChartsCost    int    `json:"surveyChartsCost"`
	ConquestPodsCost    int    `json:"conquestPodsCost"`
	ReqFleetPower       int    `json:"reqFleetPower"`
	ReqPowerGrade       string `json:"reqPowerGrade"`
	ConquestDurationSec int    `json:"conquestDurationSec"`
	SpecialtyMaterial   string `json:"specialtyMaterial"` // helium3 | cryoCrystals | xenoGenes | antimatterAlloy | nebulaCapacitors | gaiaCores
	SpecialtyName       string `json:"specialtyName"`
	SpecialtyNameEn     string `json:"specialtyNameEn"`
	WonderName          string `json:"wonderName"`
	WonderNameEn        string `json:"wonderNameEn"`
	FirstClearTickets   int    `json:"firstClearTickets"`
	FirstClearShards    int    `json:"firstClearShards"`
	FirstClearStarCores int    `json:"firstClearStarCores"`
	FirstClearSpecialty int64  `json:"firstClearSpecialty"`
	FirstClearHelium3   int64  `json:"firstClearHelium3"`
}

var GalaxyPlanetCatalog = []GalaxyPlanetDef{
	{
		ID: "p1_crimson", Code: "P1", Name: "绯红矿星", NameEn: "Crimson Ore World",
		Subtitle: "富含氦-3 聚变矿脉的赤岩近地行星，帝国深空能源起点", SubtitleEn: "Helium-3 rich iron-oxide world — foundation of deep-space fuel",
		Biome: "crimson", AccentColor: "#f59e0b", ArtFile: "planet-p1-crimson.webp",
		MapX: 14, MapY: 58, ReqHullTier: 2, ReqStationSurveyLv: 3,
		SurveyChartsCost: 0, ConquestPodsCost: 1, ReqFleetPower: 180, ReqPowerGrade: "A", ConquestDurationSec: 28800,
		SpecialtyMaterial: "helium3", SpecialtyName: "高纯氦-3", SpecialtyNameEn: "Pure Helium-3",
		WonderName: "赤穹聚变方尖碑", WonderNameEn: "Crimson Fusion Obelisk",
		FirstClearTickets: 3, FirstClearShards: 15, FirstClearStarCores: 0, FirstClearSpecialty: 0, FirstClearHelium3: 350,
	},
	{
		ID: "p2_cryo", Code: "P2", Name: "极寒冰卫", NameEn: "Cryo Moon",
		Subtitle: "绝对零度冰川裂谷，孕育芯片 UR 终极重铸核心「超导冰晶」", SubtitleEn: "Sub-zero glacier moon yielding Cryo Crystals for UR Chip ascension",
		Biome: "cryo", AccentColor: "#38bdf8", ArtFile: "planet-p2-cryo.webp",
		MapX: 30, MapY: 28, PrevPlanetID: "p1_crimson", ReqHullTier: 2,
		SurveyChartsCost: 3, ConquestPodsCost: 2, ReqFleetPower: 320, ReqPowerGrade: "S", ConquestDurationSec: 36000,
		SpecialtyMaterial: "cryoCrystals", SpecialtyName: "超导冰晶", SpecialtyNameEn: "Cryo Crystals",
		WonderName: "绝对零度共振尖塔", WonderNameEn: "Absolute-Zero Spire",
		FirstClearTickets: 4, FirstClearShards: 20, FirstClearStarCores: 0, FirstClearSpecialty: 80, FirstClearHelium3: 250,
	},
	{
		ID: "p3_spore", Code: "P3", Name: "翠玉孢子星", NameEn: "Jade Spore World",
		Subtitle: "荧光菌林生态星，产出小马 5★/6★ 与天团觉醒必需「星际基因」", SubtitleEn: "Bioluminescent biosphere harvesting Xeno Genes for 6★ & Exarch awakening",
		Biome: "spore", AccentColor: "#34d399", ArtFile: "planet-p3-spore.webp",
		MapX: 47, MapY: 64, PrevPlanetID: "p2_cryo", ReqHullTier: 2,
		SurveyChartsCost: 5, ConquestPodsCost: 3, ReqFleetPower: 480, ReqPowerGrade: "SS", ConquestDurationSec: 43200,
		SpecialtyMaterial: "xenoGenes", SpecialtyName: "星际基因", SpecialtyNameEn: "Xeno Genes",
		WonderName: "荧光世界树圣殿", WonderNameEn: "Luminous World-Tree",
		FirstClearTickets: 5, FirstClearShards: 25, FirstClearStarCores: 1, FirstClearSpecialty: 80, FirstClearHelium3: 300,
	},
	{
		ID: "p4_forge", Code: "P4", Name: "熔岩锻造星", NameEn: "Molten Forge World",
		Subtitle: "地幔岩浆与轨道磁环锻造星舰方舟核心「反物质合金」", SubtitleEn: "Volcanic forge world smelting Antimatter Alloy for Interstellar Ark",
		Biome: "forge", AccentColor: "#fb7185", ArtFile: "planet-p4-forge.webp",
		MapX: 63, MapY: 28, PrevPlanetID: "p3_spore", ReqHullTier: 3,
		SurveyChartsCost: 6, ConquestPodsCost: 4, ReqFleetPower: 680, ReqPowerGrade: "SSS", ConquestDurationSec: 50400,
		SpecialtyMaterial: "antimatterAlloy", SpecialtyName: "反物质合金", SpecialtyNameEn: "Antimatter Alloy",
		WonderName: "恒星磁约束锻炉", WonderNameEn: "Stellar Mag-Forge",
		FirstClearTickets: 6, FirstClearShards: 30, FirstClearStarCores: 1, FirstClearSpecialty: 60, FirstClearHelium3: 400,
	},
	{
		ID: "p5_nebula", Code: "P5", Name: "气态氦海港", NameEn: "Gas Giant Nebula Port",
		Subtitle: "云端浮空采气星环，盛产巨量氦-3 与全文明提速「星云电容」", SubtitleEn: "Floating cloud harbors harvesting massive He-3 & Nebula Capacitors",
		Biome: "nebula", AccentColor: "#a78bfa", ArtFile: "planet-p5-nebula.webp",
		MapX: 77, MapY: 62, PrevPlanetID: "p4_forge", ReqHullTier: 3,
		SurveyChartsCost: 8, ConquestPodsCost: 5, ReqFleetPower: 860, ReqPowerGrade: "SSS+", ConquestDurationSec: 50400,
		SpecialtyMaterial: "nebulaCapacitors", SpecialtyName: "星云电容", SpecialtyNameEn: "Nebula Capacitors",
		WonderName: "苍穹雷暴超容环", WonderNameEn: "Tempest Capacitor Ring",
		FirstClearTickets: 6, FirstClearShards: 30, FirstClearStarCores: 1, FirstClearSpecialty: 50, FirstClearHelium3: 600,
	},
	{
		ID: "p6_gaia", Code: "P6", Name: "盖亚奇点母星", NameEn: "Gaia Singularity Homeworld",
		Subtitle: "黄金圣环加冕的终极母星，开采终局奇观核心「盖亚源核」", SubtitleEn: "Crowned golden ecumenopolis yielding endgame Gaia Cores",
		Biome: "gaia", AccentColor: "#fbbf24", ArtFile: "planet-p6-gaia.webp",
		MapX: 90, MapY: 34, PrevPlanetID: "p5_nebula", ReqHullTier: 4,
		SurveyChartsCost: 10, ConquestPodsCost: 6, ReqFleetPower: 1120, ReqPowerGrade: "EX", ConquestDurationSec: 57600,
		SpecialtyMaterial: "gaiaCores", SpecialtyName: "盖亚源核", SpecialtyNameEn: "Gaia Cores",
		WonderName: "永恒盖亚奇点圣环", WonderNameEn: "Eternal Gaia Halo",
		FirstClearTickets: 10, FirstClearShards: 40, FirstClearStarCores: 3, FirstClearSpecialty: 10, FirstClearHelium3: 900,
	},
}

func galaxyPlanetDefByID(id string) (GalaxyPlanetDef, bool) {
	for _, p := range GalaxyPlanetCatalog {
		if p.ID == id {
			return p, true
		}
	}
	return GalaxyPlanetDef{}, false
}

type PlanetBuildingDef struct {
	ID              string `json:"id"`
	Name            string `json:"name"`
	NameEn          string `json:"nameEn"`
	Subtitle        string `json:"subtitle"`
	SubtitleEn      string `json:"subtitleEn"`
	FootprintW      int    `json:"footprintW"`
	FootprintH      int    `json:"footprintH"`
	MaxCount        int    `json:"maxCount"`
	MaxLevel        int    `json:"maxLevel"`
	ReqCmdLevel     int    `json:"reqCmdLevel"`
	PowerDelta      int    `json:"powerDelta"` // positive = generates, negative = consumes
	PowerPerLevel   int    `json:"powerPerLevel"`
	BuildCostHe3    int64  `json:"buildCostHe3"`
	BuildCostAlloy  int64  `json:"buildCostAlloy"`
	BaseUpgradeHe3  int64  `json:"baseUpgradeHe3"`
	BaseBuildSec    int    `json:"baseBuildSec"`
	He3PerLevel     int64  `json:"he3PerLevel"`
	SpecPerLevel    int64  `json:"specPerLevel"`
	EcoPerLevel     int    `json:"ecoPerLevel"`
	BuildSpeedPerLv int    `json:"buildSpeedPerLv"`
	GlobalYieldLv   int    `json:"globalYieldLv"`
	PreferredTile   string `json:"preferredTile,omitempty"` // geo_rift | he3_vein | spec_vein
	InteriorArtFile string `json:"interiorArtFile"`
	SpriteFile      string `json:"spriteFile"`
	AccentColor     string `json:"accentColor"`
	CanDemolish     bool   `json:"canDemolish"`
}

var PlanetBuildingCatalog = []PlanetBuildingDef{
	{
		ID: "command_hub", Name: "先遣指挥舱", NameEn: "Command Hub",
		Subtitle: "星球核心：提升建筑上限、Lv.4 扩容第 2 工程队并承载行星总督", SubtitleEn: "Planet core: expands building cap, Lv.4 unlocks 2nd queue & Governor",
		FootprintW: 1, FootprintH: 1, MaxCount: 1, MaxLevel: 10, ReqCmdLevel: 1,
		PowerDelta: 8, PowerPerLevel: 2, BuildCostHe3: 0, BaseUpgradeHe3: 180, BaseBuildSec: 900,
		He3PerLevel: 8, EcoPerLevel: 2, InteriorArtFile: "colony-base.webp", SpriteFile: "bld-command-hub.webp",
		AccentColor: "#f5c451", CanDemolish: false,
	},
	{
		ID: "geo_reactor", Name: "地热反应堆", NameEn: "Geo Reactor",
		Subtitle: "撑起全星电力上限 · 拍在地热裂隙 +40% 电力 · 周围 3×3 供能 +15%", SubtitleEn: "Raises power cap · +40% on Geo Rift · 3×3 power aura +15%",
		FootprintW: 1, FootprintH: 1, MaxCount: 3, MaxLevel: 10, ReqCmdLevel: 1,
		PowerDelta: 10, PowerPerLevel: 4, BuildCostHe3: 110, BaseUpgradeHe3: 140, BaseBuildSec: 1200,
		PreferredTile: "geo_rift", InteriorArtFile: "colony-c3.webp", SpriteFile: "bld-geo-reactor.webp",
		AccentColor: "#38bdf8", CanDemolish: true,
	},
	{
		ID: "helium_drill", Name: "氦-3 钻井", NameEn: "Helium-3 Drill",
		Subtitle: "主力开采氦-3 · 拍在氦-3 矿脉 +50% · 紧邻发射井 +25%", SubtitleEn: "Mines Helium-3 · +50% on He-3 Vein · +25% next to Launch Pad",
		FootprintW: 1, FootprintH: 1, MaxCount: 3, MaxLevel: 10, ReqCmdLevel: 1,
		PowerDelta: -3, BuildCostHe3: 120, BaseUpgradeHe3: 150, BaseBuildSec: 1500,
		He3PerLevel: 18, PreferredTile: "he3_vein", InteriorArtFile: "colony-c1.webp", SpriteFile: "bld-helium-drill.webp",
		AccentColor: "#f59e0b", CanDemolish: true,
	},
	{
		ID: "specialty_refinery", Name: "特产精炼厂", NameEn: "Specialty Refinery",
		Subtitle: "开采本星独占异星特产 · 拍在特产矿脉 +50% · 紧邻发射井 +25%", SubtitleEn: "Extracts planet specialty · +50% on Spec Vein · +25% next to Launch Pad",
		FootprintW: 1, FootprintH: 1, MaxCount: 2, MaxLevel: 10, ReqCmdLevel: PlanetRefineryMinCmdLv,
		PowerDelta: -5, BuildCostHe3: 220, BuildCostAlloy: 120, BaseUpgradeHe3: 240, BaseBuildSec: 2700,
		SpecPerLevel: 5, PreferredTile: "spec_vein", InteriorArtFile: "colony-c5.webp", SpriteFile: "bld-specialty-refinery.webp",
		AccentColor: "#c084fc", CanDemolish: true,
	},
	{
		ID: "bio_dome", Name: "生态穹顶", NameEn: "Bio-Dome",
		Subtitle: "推动行星生态演进 · 紧邻大气改造塔触发「绿洲共振 +30%」", SubtitleEn: "Boosts terraforming · +30% Oasis Resonance next to Atmo Tower",
		FootprintW: 1, FootprintH: 1, MaxCount: 3, MaxLevel: 10, ReqCmdLevel: 1,
		PowerDelta: -3, BuildCostHe3: 130, BaseUpgradeHe3: 160, BaseBuildSec: 1800,
		He3PerLevel: 6, EcoPerLevel: 10, InteriorArtFile: "colony-c2.webp", SpriteFile: "bld-bio-dome.webp",
		AccentColor: "#34d399", CanDemolish: true,
	},
	{
		ID: "atmo_tower", Name: "大气改造塔", NameEn: "Atmo Tower",
		Subtitle: "强力推进生态演化 S0→S3 · 与生态穹顶相邻共振 +30%", SubtitleEn: "Accelerates S0→S3 evolution · +30% Oasis Resonance with Bio-Dome",
		FootprintW: 1, FootprintH: 1, MaxCount: 2, MaxLevel: 10, ReqCmdLevel: 2,
		PowerDelta: -4, BuildCostHe3: 210, BaseUpgradeHe3: 220, BaseBuildSec: 2400,
		EcoPerLevel: 14, InteriorArtFile: "colony-c4.webp", SpriteFile: "bld-atmo-tower.webp",
		AccentColor: "#2dd4bf", CanDemolish: true,
	},
	{
		ID: "xeno_lab", Name: "外星科研所", NameEn: "Xeno Research Lab",
		Subtitle: "缩短本星施工耗时 -4%/级 · 全文明四基地产速 +2%/级", SubtitleEn: "Planet build time -4%/lv · All-4-Realm yield +2%/lv",
		FootprintW: 1, FootprintH: 1, MaxCount: 2, MaxLevel: 10, ReqCmdLevel: 2,
		PowerDelta: -4, BuildCostHe3: 260, BuildCostAlloy: 100, BaseUpgradeHe3: 260, BaseBuildSec: 3000,
		BuildSpeedPerLv: 4, GlobalYieldLv: 2, InteriorArtFile: "colony-c5.webp", SpriteFile: "bld-xeno-lab.webp",
		AccentColor: "#60a5fa", CanDemolish: true,
	},
	{
		ID: "launch_pad", Name: "太空发射井", NameEn: "Orbital Launch Pad",
		Subtitle: "紧邻的氦-3 钻井与特产精炼厂触发「直运工业簇 +25%」", SubtitleEn: "Adjacent Drills & Refineries gain +25% Direct Logistics yield",
		FootprintW: 1, FootprintH: 1, MaxCount: 1, MaxLevel: 10, ReqCmdLevel: 3,
		PowerDelta: -5, BuildCostHe3: 320, BuildCostAlloy: 160, BaseUpgradeHe3: 300, BaseBuildSec: 3600,
		He3PerLevel: 10, GlobalYieldLv: 2, InteriorArtFile: "colony-c6.webp", SpriteFile: "bld-launch-pad.webp",
		AccentColor: "#fb923c", CanDemolish: true,
	},
	{
		ID: "planet_wonder", Name: "行星奇观 (2×2)", NameEn: "Planetary Wonder (2×2)",
		Subtitle: "占 2×2 黄金地段 · 四周相邻建筑全产出 +20% · 全文明永久光环 +6%/级", SubtitleEn: "2×2 landmark · Adjacent buildings +20% · Empire yield +6%/lv",
		FootprintW: 2, FootprintH: 2, MaxCount: 1, MaxLevel: 5, ReqCmdLevel: PlanetWonderMinCmdLevel,
		PowerDelta: -8, BuildCostHe3: 900, BuildCostAlloy: 450, BaseUpgradeHe3: 850, BaseBuildSec: 10800,
		EcoPerLevel: 18, GlobalYieldLv: 6, InteriorArtFile: "colony-base.webp", SpriteFile: "bld-planet-wonder.webp",
		AccentColor: "#fde047", CanDemolish: true,
	},
}

func planetBuildingDefByID(id string) (PlanetBuildingDef, bool) {
	for _, b := range PlanetBuildingCatalog {
		if b.ID == id {
			return b, true
		}
	}
	return PlanetBuildingDef{}, false
}

// ==================== Deterministic 7x5 Planet Terrain Layout ====================

type PlanetTileSpec struct {
	X        int    `json:"x"`
	Y        int    `json:"y"`
	Terrain  string `json:"terrain"`  // plain | he3_vein | geo_rift | spec_vein
	Obstacle string `json:"obstacle"` // "" | rock | crystal | ruins
}

func planetTerrainLayout(planetID string) []PlanetTileSpec {
	// Vary coordinates per planet so each planet feels fresh while keeping (3,2) center hub clear
	// and a 2x2 wonder zone clearable nearby.
	seedShift := 0
	for i, p := range GalaxyPlanetCatalog {
		if p.ID == planetID {
			seedShift = i
			break
		}
	}
	tiles := make([]PlanetTileSpec, 0, PlanetGridCols*PlanetGridRows)
	// Rich vein sets per planet index
	type pt struct{ x, y int }
	he3Sets := [][]pt{
		{{4, 2}, {1, 3}},
		{{2, 3}, {5, 1}},
		{{4, 1}, {1, 2}},
		{{5, 2}, {2, 3}},
		{{4, 2}, {2, 1}},
		{{5, 3}, {1, 1}},
	}
	geoSets := [][]pt{
		{{2, 2}, {5, 3}},
		{{3, 1}, {5, 3}},
		{{2, 2}, {4, 3}},
		{{2, 1}, {4, 3}},
		{{3, 3}, {5, 1}},
		{{2, 2}, {4, 1}},
	}
	specSets := [][]pt{
		{{5, 1}, {1, 1}},
		{{1, 1}, {6, 2}},
		{{5, 2}, {1, 3}},
		{{1, 2}, {6, 3}},
		{{1, 1}, {6, 2}},
		{{1, 3}, {6, 1}},
	}
	obsSets := [][]struct {
		x, y int
		kind string
	}{
		{{0, 0, "rock"}, {6, 0, "crystal"}, {0, 4, "ruins"}, {6, 4, "rock"}, {1, 0, "rock"}, {5, 4, "crystal"}, {0, 2, "ruins"}, {6, 2, "rock"}},
		{{0, 0, "crystal"}, {6, 0, "crystal"}, {0, 4, "rock"}, {6, 4, "ruins"}, {2, 0, "crystal"}, {4, 4, "rock"}, {0, 3, "crystal"}, {6, 3, "ruins"}},
		{{0, 0, "ruins"}, {6, 0, "rock"}, {0, 4, "crystal"}, {6, 4, "ruins"}, {1, 0, "crystal"}, {5, 0, "ruins"}, {0, 2, "rock"}, {6, 3, "crystal"}},
		{{0, 0, "rock"}, {6, 0, "rock"}, {0, 4, "crystal"}, {6, 4, "rock"}, {3, 0, "ruins"}, {3, 4, "rock"}, {0, 1, "rock"}, {5, 4, "crystal"}},
		{{0, 0, "crystal"}, {6, 0, "ruins"}, {0, 4, "crystal"}, {6, 4, "ruins"}, {2, 0, "rock"}, {4, 0, "crystal"}, {0, 3, "ruins"}, {6, 1, "crystal"}},
		{{0, 0, "ruins"}, {6, 0, "ruins"}, {0, 4, "ruins"}, {6, 4, "crystal"}, {1, 4, "ruins"}, {5, 0, "crystal"}, {0, 1, "ruins"}, {6, 3, "ruins"}},
	}

	inList := func(pts []pt, x, y int) bool {
		for _, p := range pts {
			if p.x == x && p.y == y {
				return true
			}
		}
		return false
	}
	obsAt := func(x, y int) string {
		for _, o := range obsSets[seedShift%len(obsSets)] {
			if o.x == x && o.y == y {
				return o.kind
			}
		}
		return ""
	}

	for y := 0; y < PlanetGridRows; y++ {
		for x := 0; x < PlanetGridCols; x++ {
			terrain := "plain"
			if inList(he3Sets[seedShift%len(he3Sets)], x, y) {
				terrain = "he3_vein"
			} else if inList(geoSets[seedShift%len(geoSets)], x, y) {
				terrain = "geo_rift"
			} else if inList(specSets[seedShift%len(specSets)], x, y) {
				terrain = "spec_vein"
			}
			obs := ""
			if !(x == 3 && y == 2) {
				obs = obsAt(x, y)
			}
			tiles = append(tiles, PlanetTileSpec{X: x, Y: y, Terrain: terrain, Obstacle: obs})
		}
	}
	return tiles
}

func planetTileKey(x, y int) string {
	return fmt.Sprintf("%d,%d", x, y)
}

// ==================== Persisted Galaxy & Planet Structures ====================

type PlanetPlacementSave struct {
	InstanceID string `json:"instanceId"`
	BuildingID string `json:"buildingId"`
	X          int    `json:"x"`
	Y          int    `json:"y"`
	Level      int    `json:"level"`
	Flipped    bool   `json:"flipped,omitempty"`
	UnderBuild bool   `json:"underBuild,omitempty"` // true while initial construction job is running
}

type PlanetSave struct {
	PlanetID         string                `json:"planetId"`
	Surveyed         bool                  `json:"surveyed"`
	Conquered        bool                  `json:"conquered"`
	ConqueredAt      int64                 `json:"conqueredAt,omitempty"`
	GovernorKind     string                `json:"governorKind,omitempty"` // "vip" | "crew" | ""
	GovernorID       string                `json:"governorId,omitempty"`
	Placements       []PlanetPlacementSave `json:"placements,omitempty"`
	ClearedObstacles []string              `json:"clearedObstacles,omitempty"` // "x,y"
	LastCollectAt    int64                 `json:"lastCollectAt,omitempty"`
}

type GalaxyConquestSave struct {
	ID              string   `json:"id"`
	PlanetID        string   `json:"planetId"`
	LeadVipID       string   `json:"leadVipId"`
	VanguardCrewIDs []string `json:"vanguardCrewIds,omitempty"`
	FleetPower      int      `json:"fleetPower"`
	StartedAt       int64    `json:"startedAt"`
	EndsAt          int64    `json:"endsAt"`
	TotalSec        int      `json:"totalSec"`
}

type GalaxyCoreState struct {
	Planets        map[string]*PlanetSave `json:"planets,omitempty"`
	ActiveConquest *GalaxyConquestSave    `json:"activeConquest,omitempty"`
	LegacyMigrated bool                   `json:"legacyMigrated,omitempty"`
}

// ==================== Galaxy API View Structures ====================

type PlanetSynergyLinkView struct {
	Kind       string `json:"kind"` // power | oasis | logistics | wonder
	FromInstID string `json:"fromInstId"`
	ToInstID   string `json:"toInstId"`
	BonusPct   int    `json:"bonusPct"`
}

type PlanetPlacementView struct {
	InstanceID     string        `json:"instanceId"`
	BuildingID     string        `json:"buildingId"`
	X              int           `json:"x"`
	Y              int           `json:"y"`
	W              int           `json:"w"`
	H              int           `json:"h"`
	Level          int           `json:"level"`
	Flipped        bool          `json:"flipped"`
	UnderBuild     bool          `json:"underBuild"`
	RichVeinActive bool          `json:"richVeinActive"`
	AdjacencyPct   int           `json:"adjacencyPct"`
	SynergyTags    []string      `json:"synergyTags,omitempty"`
	He3Hourly      int64         `json:"he3Hourly"`
	SpecHourly     int64         `json:"specHourly"`
	EcoScore       int           `json:"ecoScore"`
	PowerDelta     int           `json:"powerDelta"`
	NextUpgradeHe3 *int64        `json:"nextUpgradeHe3"`
	NextBuildSec   int           `json:"nextBuildSec,omitempty"`
	ActiveJob      *BuildJobView `json:"activeJob,omitempty"`
}

type PlanetTileView struct {
	X          int           `json:"x"`
	Y          int           `json:"y"`
	Terrain    string        `json:"terrain"`
	Obstacle   string        `json:"obstacle"` // "" if none or cleared
	ClearJob   *BuildJobView `json:"clearJob,omitempty"`
	ClearCost  int64         `json:"clearCost,omitempty"`
	ClearSec   int           `json:"clearSec,omitempty"`
	OccupiedBy string        `json:"occupiedBy,omitempty"`
}

type PlanetView struct {
	GalaxyPlanetDef
	Surveyed            bool                    `json:"surveyed"`
	Conquered           bool                    `json:"conquered"`
	CanSurvey           bool                    `json:"canSurvey"`
	CanConquer          bool                    `json:"canConquer"`
	LockReason          string                  `json:"lockReason,omitempty"`
	GovernorKind        string                  `json:"governorKind,omitempty"`
	GovernorID          string                  `json:"governorId,omitempty"`
	GovernorName        string                  `json:"governorName,omitempty"`
	GovernorBonusPct    int                     `json:"governorBonusPct"`
	CommandLevel        int                     `json:"commandLevel"`
	BuildingCap         int                     `json:"buildingCap"`
	QueueUsed           int                     `json:"queueUsed"`
	QueueMax            int                     `json:"queueMax"`
	PowerUsed           int                     `json:"powerUsed"`
	PowerCap            int                     `json:"powerCap"`
	EcoScore            int                     `json:"ecoScore"`
	EcoStage            int                     `json:"ecoStage"`
	EcoStageName        string                  `json:"ecoStageName"`
	He3Hourly           int64                   `json:"he3Hourly"`
	SpecHourly          int64                   `json:"specHourly"`
	PendingHe3          int64                   `json:"pendingHe3"`
	PendingSpec         int64                   `json:"pendingSpec"`
	OfflineCapHours     float64                 `json:"offlineCapHours"`
	BuildSpeedBonusPct  int                     `json:"buildSpeedBonusPct"`
	GlobalYieldExport   int                     `json:"globalYieldExport"`
	Tiles               []PlanetTileView        `json:"tiles"`
	Placements          []PlanetPlacementView   `json:"placements"`
	SynergyLinks        []PlanetSynergyLinkView `json:"synergyLinks"`
}

type GalaxyConquestView struct {
	ID              string   `json:"id"`
	PlanetID        string   `json:"planetId"`
	PlanetName      string   `json:"planetName"`
	LeadVipID       string   `json:"leadVipId"`
	LeadVipName     string   `json:"leadVipName"`
	VanguardCrewIDs []string `json:"vanguardCrewIds"`
	FleetPower      int      `json:"fleetPower"`
	StartedAt       int64    `json:"startedAt"`
	EndsAt          int64    `json:"endsAt"`
	TotalSec        int      `json:"totalSec"`
	RemainingSec    int      `json:"remainingSec"`
	ProgressPct     int      `json:"progressPct"`
	FreeFinish      bool     `json:"freeFinish"`
	Ready           bool     `json:"ready"`
	BattleLogs      []string `json:"battleLogs"`
}

type GalaxyView struct {
	Planets             []PlanetView        `json:"planets"`
	ConqueredCount      int                 `json:"conqueredCount"`
	TotalPlanets        int                 `json:"totalPlanets"`
	BaseFleetPower      int                 `json:"baseFleetPower"`
	BaseFleetPowerGrade string              `json:"baseFleetPowerGrade"`
	ActiveConquest      *GalaxyConquestView `json:"activeConquest"`
	TotalPendingHe3     int64               `json:"totalPendingHe3"`
	TotalPendingSpec    int64               `json:"totalPendingSpec"`
	EmpireYieldExport   int                 `json:"empireYieldExport"`
	EmpireBuildSpeedPct int                 `json:"empireBuildSpeedPct"`
	EmpireOfflineHours  float64             `json:"empireOfflineHours"`
	BuildingCatalog     []PlanetBuildingDef `json:"buildingCatalog"`
}

// ==================== Normalization & Legacy P1 Migration ====================

func defaultPlanetPlacements(planetID string) []PlanetPlacementSave {
	return []PlanetPlacementSave{
		{
			InstanceID: planetID + "_cmd_0",
			BuildingID: "command_hub",
			X:          3,
			Y:          2,
			Level:      1,
		},
	}
}

func normalizeGalaxyCoreState(raw *GalaxyCoreState, colony *ColonyCoreState, nowMs int64) *GalaxyCoreState {
	st := &GalaxyCoreState{
		Planets: make(map[string]*PlanetSave, len(GalaxyPlanetCatalog)),
	}
	if raw != nil {
		st.LegacyMigrated = raw.LegacyMigrated
		st.ActiveConquest = raw.ActiveConquest
		for k, pv := range raw.Planets {
			if pv == nil {
				continue
			}
			cp := *pv
			cp.Placements = append([]PlanetPlacementSave{}, pv.Placements...)
			cp.ClearedObstacles = append([]string{}, pv.ClearedObstacles...)
			st.Planets[k] = &cp
		}
	}
	for _, pdef := range GalaxyPlanetCatalog {
		if st.Planets[pdef.ID] == nil {
			st.Planets[pdef.ID] = &PlanetSave{
				PlanetID: pdef.ID,
				Surveyed: pdef.SurveyChartsCost == 0,
			}
		}
	}

	// Non-destructive legacy Colony -> P1 Crimson Ore World migration
	if !st.LegacyMigrated && colony != nil && colony.Launched {
		p1 := st.Planets["p1_crimson"]
		p1.Surveyed = true
		if !p1.Conquered {
			p1.Conquered = true
			p1.ConqueredAt = colony.LaunchedAt
			if p1.ConqueredAt <= 0 {
				p1.ConqueredAt = nowMs
			}
			p1.LastCollectAt = colony.LastCollectAt
			if p1.LastCollectAt <= 0 {
				p1.LastCollectAt = nowMs
			}
			// Map unlocked legacy C1..C6 outposts onto optimal P1 tiles
			outLv := func(id string) int {
				if colony.Outposts != nil && colony.Outposts[id] != nil && colony.Outposts[id].Unlocked {
					return max(1, min(PlanetMaxBuildingLevel, colony.Outposts[id].Level))
				}
				return 0
			}
			cmdLv := max(1, min(PlanetMaxBuildingLevel, max(outLv("helium_extractor"), outLv("bio_dome"))))
			placements := []PlanetPlacementSave{
				{InstanceID: "p1_crimson_cmd_0", BuildingID: "command_hub", X: 3, Y: 2, Level: cmdLv},
			}
			if lv := outLv("geo_reactor"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_geo", BuildingID: "geo_reactor", X: 2, Y: 2, Level: lv})
			} else {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_geo", BuildingID: "geo_reactor", X: 2, Y: 2, Level: 1})
			}
			if lv := outLv("helium_extractor"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_he3", BuildingID: "helium_drill", X: 4, Y: 2, Level: lv})
			}
			if lv := outLv("bio_dome"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_bio", BuildingID: "bio_dome", X: 3, Y: 1, Level: lv})
			}
			if lv := outLv("atmo_tower"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_atmo", BuildingID: "atmo_tower", X: 4, Y: 1, Level: lv})
			}
			if lv := outLv("xenolab"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_xeno", BuildingID: "xeno_lab", X: 2, Y: 1, Level: lv})
			}
			if lv := outLv("space_elevator"); lv > 0 {
				placements = append(placements, PlanetPlacementSave{InstanceID: "p1_legacy_pad", BuildingID: "launch_pad", X: 3, Y: 3, Level: lv})
			}
			p1.Placements = placements
		}
		st.LegacyMigrated = true
	}

	// Ensure every conquered planet always has its Command Hub
	for _, pdef := range GalaxyPlanetCatalog {
		ps := st.Planets[pdef.ID]
		if ps.Conquered {
			hasCmd := false
			for _, pl := range ps.Placements {
				if pl.BuildingID == "command_hub" {
					hasCmd = true
					break
				}
			}
			if !hasCmd {
				ps.Placements = append(defaultPlanetPlacements(pdef.ID), ps.Placements...)
			}
			if ps.LastCollectAt <= 0 {
				ps.LastCollectAt = nowMs
			}
		}
	}
	return st
}

// ==================== Fleet Power, Building Costs & Adjacency Engine ====================

func fleetPowerGrade(power int) string {
	switch {
	case power >= 1120:
		return "EX"
	case power >= 860:
		return "SSS+"
	case power >= 680:
		return "SSS"
	case power >= 480:
		return "SS"
	case power >= 320:
		return "S"
	case power >= 180:
		return "A"
	case power >= 120:
		return "B"
	default:
		return "C"
	}
}

func computeBaseFleetPower(blob *BunkerUserBlob) int {
	if blob == nil || blob.Starship == nil || !blob.Starship.Launched {
		return 0
	}
	ship := blob.Starship
	hull := starshipHullClassDef(max(1, ship.HullTier))
	totalDeckLv := 0
	for _, d := range ship.Decks {
		if d != nil && d.Unlocked {
			totalDeckLv += max(1, d.Level)
		}
	}
	totalSysLv := 0
	for _, lv := range ship.Systems {
		totalSysLv += max(0, lv)
	}
	return hull.FleetPowerBonus + totalDeckLv*8 + totalSysLv*12
}

func computeSquadFleetPower(blob *BunkerUserBlob, leadVipID string, vanguardCrewIDs []string) int {
	power := computeBaseFleetPower(blob)
	if blob == nil || blob.Bunker == nil {
		return power
	}
	if leadVipID != "" {
		rank := max(0, min(BunkerVIPMaxRank, blob.Bunker.VIPRank[leadVipID]))
		cLv, _, _, _ := bunkerVIPCombatLevelFromXP(blob.Bunker.VIPCombatXP[leadVipID], rank)
		affTier := starshipAffinityTier(blob.Bunker.VIPAffinity[leadVipID])
		power += 35 + cLv*4 + rank*45 + affTier*8
	}
	seen := map[string]bool{}
	count := 0
	for _, cid := range vanguardCrewIDs {
		if cid == "" || seen[cid] || count >= 2 {
			continue
		}
		seen[cid] = true
		if cr := blob.Bunker.Crew[cid]; cr != nil {
			mult := 1.0
			if cr.Stars >= 4 {
				mult = 1.5
			}
			power += int(math.Round(float64(max(1, cr.Stars)*18) * mult))
			count++
		}
	}
	return power
}

func planetBuildingUpgradeCostHe3(def PlanetBuildingDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	c := int64(math.Round(float64(def.BaseUpgradeHe3) * math.Pow(1.42, float64(max(0, curLevel-1)))))
	return &c
}

func planetBuildingBuildDurationSec(def PlanetBuildingDef, targetLevel int, isPlace bool, speedPct int) int {
	raw := def.BaseBuildSec
	if !isPlace {
		raw = int(math.Round(float64(def.BaseBuildSec) * math.Pow(1.28, float64(max(0, targetLevel-1)))))
	}
	return applyBuildSpeedDiscount(min(BunkerMaxBuildDurationSec, raw), speedPct)
}

func footprintAdjacent(ax, ay, aw, ah, bx, by, bw, bh int) bool {
	// Orthogonal edge adjacency between rectangle A and rectangle B
	for x1 := ax; x1 < ax+aw; x1++ {
		for y1 := ay; y1 < ay+ah; y1++ {
			for x2 := bx; x2 < bx+bw; x2++ {
				for y2 := by; y2 < by+bh; y2++ {
					dx := x1 - x2
					if dx < 0 {
						dx = -dx
					}
					dy := y1 - y2
					if dy < 0 {
						dy = -dy
					}
					if dx+dy == 1 {
						return true
					}
				}
			}
		}
	}
	return false
}

func footprintWithinChebyshev1(ax, ay, aw, ah, bx, by, bw, bh int) bool {
	// 3x3 aura check: any tile of B within Chebyshev distance <= 1 of any tile of A
	for x1 := ax; x1 < ax+aw; x1++ {
		for y1 := ay; y1 < ay+ah; y1++ {
			for x2 := bx; x2 < bx+bw; x2++ {
				for y2 := by; y2 < by+bh; y2++ {
					dx := x1 - x2
					if dx < 0 {
						dx = -dx
					}
					dy := y1 - y2
					if dy < 0 {
						dy = -dy
					}
					if dx <= 1 && dy <= 1 {
						return true
					}
				}
			}
		}
	}
	return false
}

func planetEcoStageForScore(score int) (int, string) {
	switch {
	case score >= 120:
		return 3, "盖亚星城"
	case score >= 70:
		return 2, "蓝海绿洲"
	case score >= 30:
		return 1, "极光大气"
	default:
		return 0, "荒芜前哨"
	}
}

func planetQueueMaxForSave(ps *PlanetSave) int {
	if ps == nil || !ps.Conquered {
		return 1
	}
	for _, pl := range ps.Placements {
		if pl.BuildingID == "command_hub" && pl.Level >= 4 && !pl.UnderBuild {
			return 2
		}
	}
	return 1
}

type GalaxyCrossBonuses struct {
	GlobalYieldPct  int
	BuildSpeedPct   int
	OfflineBonusHrs float64
}

func computePlanetViewAndExport(
	pdef GalaxyPlanetDef,
	ps *PlanetSave,
	blob *BunkerUserBlob,
	nowMs int64,
) (PlanetView, GalaxyCrossBonuses) {
	layout := planetTerrainLayout(pdef.ID)
	cleared := map[string]bool{}
	if ps != nil {
		for _, ck := range ps.ClearedObstacles {
			cleared[ck] = true
		}
	}
	terrainByKey := make(map[string]PlanetTileSpec, len(layout))
	for _, t := range layout {
		terrainByKey[planetTileKey(t.X, t.Y)] = t
	}

	// Collect active jobs for this planet
	placeJobs := map[string]*BuildJobView{}
	clearJobs := map[string]*BuildJobView{}
	queueUsed := 0
	if blob != nil {
		for _, bj := range blob.BuildQueue {
			if bj.Realm != "colony" {
				continue
			}
			prefix := pdef.ID + ":"
			if !strings.HasPrefix(bj.TargetID, prefix) {
				continue
			}
			queueUsed++
			jv := toBuildJobView(bj, nowMs)
			sub := strings.TrimPrefix(bj.TargetID, prefix)
			if bj.Kind == "planet_clear" {
				clearJobs[sub] = &jv
			} else {
				placeJobs[sub] = &jv
			}
		}
	}

	// Governor bonus
	govKind := ""
	govID := ""
	govName := ""
	govBonusPct := 0
	if ps != nil && ps.Conquered && ps.GovernorID != "" && blob != nil && blob.Bunker != nil {
		if ps.GovernorKind == "vip" {
			if vd, ok := bunkerFindVIP(ps.GovernorID); ok {
				govKind = "vip"
				govID = vd.ID
				govName = vd.Name
				rank := max(0, min(BunkerVIPMaxRank, blob.Bunker.VIPRank[vd.ID]))
				govBonusPct = 10 + rank*6
			}
		} else if ps.GovernorKind == "crew" {
			if cd, ok := bunkerFindCrew(ps.GovernorID); ok {
				if cr := blob.Bunker.Crew[cd.ID]; cr != nil && cr.Stars >= 4 {
					govKind = "crew"
					govID = cd.ID
					govName = cd.Name
					govBonusPct = 8 + (cr.Stars-3)*4
				}
			}
		}
	}

	// Precompute command level, power, build speed, and adjacency links
	cmdLv := 1
	powerUsed := 0
	powerCap := 0
	planetBuildSpeed := bunkerBuildSpeedBonusPct(blob.Bunker)
	globalYieldExport := 0
	ecoScore := 0

	placements := []PlanetPlacementSave{}
	if ps != nil && ps.Conquered {
		placements = ps.Placements
	}

	// Map footprint dims & tile occupancy
	occupiedBy := map[string]string{}
	for _, pl := range placements {
		bdef, ok := planetBuildingDefByID(pl.BuildingID)
		if !ok {
			continue
		}
		for dx := 0; dx < bdef.FootprintW; dx++ {
			for dy := 0; dy < bdef.FootprintH; dy++ {
				occupiedBy[planetTileKey(pl.X+dx, pl.Y+dy)] = pl.InstanceID
			}
		}
		if pl.BuildingID == "command_hub" && !pl.UnderBuild {
			cmdLv = max(1, pl.Level)
		}
		if !pl.UnderBuild {
			if bdef.BuildSpeedPerLv > 0 {
				planetBuildSpeed += bdef.BuildSpeedPerLv * pl.Level
			}
			if bdef.GlobalYieldLv > 0 {
				globalYieldExport += bdef.GlobalYieldLv * pl.Level
			}
		}
	}
	planetBuildSpeed = min(40, planetBuildSpeed)

	// Build synergy links and per-building metrics
	synergyLinks := make([]PlanetSynergyLinkView, 0)
	placeViews := make([]PlanetPlacementView, 0, len(placements))
	var totalHe3Hourly, totalSpecHourly int64

	for i, pl := range placements {
		bdef, ok := planetBuildingDefByID(pl.BuildingID)
		if !ok {
			continue
		}
		lv := max(1, pl.Level)
		tile := terrainByKey[planetTileKey(pl.X, pl.Y)]
		richActive := bdef.PreferredTile != "" && tile.Terrain == bdef.PreferredTile

		// Power calc
		pDelta := bdef.PowerDelta
		if bdef.PowerDelta > 0 {
			pDelta = bdef.PowerDelta + max(0, lv-1)*bdef.PowerPerLevel
			if richActive && bdef.ID == "geo_reactor" {
				pDelta = int(math.Round(float64(pDelta) * (1.0 + float64(PlanetGeoRiftPowerPct)/100.0)))
			}
			if !pl.UnderBuild {
				powerCap += pDelta
			}
		} else if bdef.PowerDelta < 0 {
			if !pl.UnderBuild {
				powerUsed += -bdef.PowerDelta
			}
		}

		// Adjacency synergies
		adjPct := 0
		tags := make([]string, 0, 4)
		hasPowerAura := false
		hasOasis := false
		hasLogistics := false
		hasWonder := false

		if !pl.UnderBuild {
			for j, other := range placements {
				if i == j || other.UnderBuild {
					continue
				}
				odef, ok2 := planetBuildingDefByID(other.BuildingID)
				if !ok2 {
					continue
				}
				// 1. Geo Reactor 3x3 Power Aura -> production buildings
				if odef.ID == "geo_reactor" && !hasPowerAura && (bdef.He3PerLevel > 0 || bdef.SpecPerLevel > 0 || bdef.EcoPerLevel > 0) {
					if footprintWithinChebyshev1(other.X, other.Y, odef.FootprintW, odef.FootprintH, pl.X, pl.Y, bdef.FootprintW, bdef.FootprintH) {
						hasPowerAura = true
						adjPct += PlanetPowerAuraPct
						tags = append(tags, "⚡ 供能圈 +15%")
						synergyLinks = append(synergyLinks, PlanetSynergyLinkView{
							Kind: "power", FromInstID: other.InstanceID, ToInstID: pl.InstanceID, BonusPct: PlanetPowerAuraPct,
						})
					}
				}
				// 2. Bio-Dome <-> Atmo Tower Oasis Resonance
				if ((bdef.ID == "bio_dome" && odef.ID == "atmo_tower") || (bdef.ID == "atmo_tower" && odef.ID == "bio_dome")) && !hasOasis {
					if footprintAdjacent(pl.X, pl.Y, bdef.FootprintW, bdef.FootprintH, other.X, other.Y, odef.FootprintW, odef.FootprintH) {
						hasOasis = true
						adjPct += PlanetOasisAuraPct
						tags = append(tags, "🌿 绿洲共振 +30%")
						if bdef.ID == "bio_dome" {
							synergyLinks = append(synergyLinks, PlanetSynergyLinkView{
								Kind: "oasis", FromInstID: pl.InstanceID, ToInstID: other.InstanceID, BonusPct: PlanetOasisAuraPct,
							})
						}
					}
				}
				// 3. Launch Pad <-> Drill/Refinery Direct Logistics
				if odef.ID == "launch_pad" && !hasLogistics && (bdef.ID == "helium_drill" || bdef.ID == "specialty_refinery") {
					if footprintAdjacent(pl.X, pl.Y, bdef.FootprintW, bdef.FootprintH, other.X, other.Y, odef.FootprintW, odef.FootprintH) {
						hasLogistics = true
						adjPct += PlanetLogisticsAuraPct
						tags = append(tags, "🚀 直运簇 +25%")
						synergyLinks = append(synergyLinks, PlanetSynergyLinkView{
							Kind: "logistics", FromInstID: other.InstanceID, ToInstID: pl.InstanceID, BonusPct: PlanetLogisticsAuraPct,
						})
					}
				}
				// 4. 2x2 Planetary Wonder adjacent aura
				if odef.ID == "planet_wonder" && !hasWonder {
					if footprintAdjacent(pl.X, pl.Y, bdef.FootprintW, bdef.FootprintH, other.X, other.Y, odef.FootprintW, odef.FootprintH) {
						hasWonder = true
						adjPct += PlanetWonderAuraPct
						tags = append(tags, "✨ 奇观朝圣 +20%")
						synergyLinks = append(synergyLinks, PlanetSynergyLinkView{
							Kind: "wonder", FromInstID: other.InstanceID, ToInstID: pl.InstanceID, BonusPct: PlanetWonderAuraPct,
						})
					}
				}
			}
		}

		richMult := 1.0
		if richActive && (bdef.ID == "helium_drill" || bdef.ID == "specialty_refinery") {
			richMult = 1.0 + float64(PlanetRichVeinBonusPct)/100.0
			tags = append([]string{"💎 富矿 +50%"}, tags...)
		} else if richActive && bdef.ID == "geo_reactor" {
			tags = append([]string{"🔥 裂隙电 +40%"}, tags...)
		}

		totalMult := richMult * (1.0 + float64(adjPct+govBonusPct)/100.0)
		var he3H, specH int64
		ecoB := 0
		if !pl.UnderBuild {
			if bdef.He3PerLevel > 0 {
				he3H = int64(math.Round(float64(bdef.He3PerLevel*int64(lv)) * totalMult))
			}
			if bdef.SpecPerLevel > 0 {
				if pdef.SpecialtyMaterial == "helium3" {
					he3H += int64(math.Round(float64(bdef.SpecPerLevel*4*int64(lv)) * totalMult))
				} else {
					specH = int64(math.Round(float64(bdef.SpecPerLevel*int64(lv)) * totalMult))
				}
			}
			if bdef.EcoPerLevel > 0 {
				ecoB = int(math.Round(float64(bdef.EcoPerLevel*lv) * (1.0 + float64(adjPct)/100.0)))
			}
		}
		totalHe3Hourly += he3H
		totalSpecHourly += specH
		ecoScore += ecoB

		var nextCost *int64
		nextSec := 0
		if !pl.UnderBuild && lv < bdef.MaxLevel {
			nextCost = planetBuildingUpgradeCostHe3(bdef, lv)
			nextSec = planetBuildingBuildDurationSec(bdef, lv+1, false, planetBuildSpeed)
		}

		placeViews = append(placeViews, PlanetPlacementView{
			InstanceID:     pl.InstanceID,
			BuildingID:     pl.BuildingID,
			X:              pl.X,
			Y:              pl.Y,
			W:              bdef.FootprintW,
			H:              bdef.FootprintH,
			Level:          lv,
			Flipped:        pl.Flipped,
			UnderBuild:     pl.UnderBuild,
			RichVeinActive: richActive,
			AdjacencyPct:   adjPct,
			SynergyTags:    tags,
			He3Hourly:      he3H,
			SpecHourly:     specH,
			EcoScore:       ecoB,
			PowerDelta:     pDelta,
			NextUpgradeHe3: nextCost,
			NextBuildSec:   nextSec,
			ActiveJob:      placeJobs[pl.InstanceID],
		})
	}

	ecoStage, ecoStageName := planetEcoStageForScore(ecoScore)
	ecoGlobalBonus := ecoStage * 3
	if ps != nil && ps.Conquered {
		globalYieldExport += ecoGlobalBonus
	}

	// Build tile views
	tileViews := make([]PlanetTileView, 0, len(layout))
	clearSec := applyBuildSpeedDiscount(PlanetObstacleClearSec, planetBuildSpeed)
	for _, t := range layout {
		k := planetTileKey(t.X, t.Y)
		obs := t.Obstacle
		if cleared[k] {
			obs = ""
		}
		tv := PlanetTileView{
			X:          t.X,
			Y:          t.Y,
			Terrain:    t.Terrain,
			Obstacle:   obs,
			ClearJob:   clearJobs[k],
			OccupiedBy: occupiedBy[k],
		}
		if obs != "" {
			tv.ClearCost = PlanetObstacleClearCost
			tv.ClearSec = clearSec
		}
		tileViews = append(tileViews, tv)
	}

	// Offline pending harvest
	offCapH := PlanetBaseOfflineHours + float64(ecoStage)*1.5
	var pendingHe3, pendingSpec int64
	if ps != nil && ps.Conquered && ps.LastCollectAt > 0 {
		elapsedH := float64(nowMs-ps.LastCollectAt) / 3600000.0
		if elapsedH > offCapH {
			elapsedH = offCapH
		}
		if elapsedH > 0 {
			pendingHe3 = int64(math.Floor(float64(totalHe3Hourly) * elapsedH))
			pendingSpec = int64(math.Floor(float64(totalSpecHourly) * elapsedH))
		}
	}

	// Survey & Conquest readiness gates
	surveyed := ps != nil && ps.Surveyed
	conquered := ps != nil && ps.Conquered
	prevConquered := pdef.PrevPlanetID == ""
	if pdef.PrevPlanetID != "" && blob != nil && blob.Galaxy != nil && blob.Galaxy.Planets[pdef.PrevPlanetID] != nil {
		prevConquered = blob.Galaxy.Planets[pdef.PrevPlanetID].Conquered
	}
	hullTier := 1
	shipLaunched := false
	if blob != nil && blob.Starship != nil {
		shipLaunched = blob.Starship.Launched
		hullTier = max(1, blob.Starship.HullTier)
	}
	surveyLv := 0
	if blob != nil && blob.Station != nil && blob.Station.Launched {
		surveyLv = blob.Station.Research["colony_survey"]
	}
	mats := ensureBunkerMaterials(blob.Bunker)
	hasActiveConquest := blob != nil && blob.Galaxy != nil && blob.Galaxy.ActiveConquest != nil

	lockReason := ""
	if !shipLaunched {
		lockReason = "需先启航独立星舰"
	} else if !prevConquered {
		if prevDef, ok := galaxyPlanetDefByID(pdef.PrevPlanetID); ok {
			lockReason = fmt.Sprintf("需先占领 %s %s", prevDef.Code, prevDef.Name)
		}
	} else if hullTier < pdef.ReqHullTier {
		reqHull := starshipHullClassDef(pdef.ReqHullTier)
		lockReason = fmt.Sprintf("需星舰升阶至「%s」", reqHull.Name)
	} else if pdef.ReqStationSurveyLv > 0 && surveyLv < pdef.ReqStationSurveyLv {
		lockReason = fmt.Sprintf("需太空站殖民测绘 Lv.%d（当前 Lv.%d）", pdef.ReqStationSurveyLv, surveyLv)
	}

	canSurvey := !surveyed && !conquered && prevConquered && shipLaunched && mats.StarCharts >= pdef.SurveyChartsCost
	canConquer := surveyed && !conquered && lockReason == "" && !hasActiveConquest && mats.ColonyPods >= pdef.ConquestPodsCost

	export := GalaxyCrossBonuses{}
	if conquered {
		export.GlobalYieldPct = globalYieldExport
		export.OfflineBonusHrs = float64(ecoStage) * 0.5
		if pdef.ID == "p5_nebula" {
			export.BuildSpeedPct = 8
		}
	}

	return PlanetView{
		GalaxyPlanetDef:    pdef,
		Surveyed:           surveyed,
		Conquered:          conquered,
		CanSurvey:          canSurvey,
		CanConquer:         canConquer,
		LockReason:         lockReason,
		GovernorKind:       govKind,
		GovernorID:         govID,
		GovernorName:       govName,
		GovernorBonusPct:   govBonusPct,
		CommandLevel:       cmdLv,
		BuildingCap:        8 + cmdLv*2,
		QueueUsed:          queueUsed,
		QueueMax:           planetQueueMaxForSave(ps),
		PowerUsed:          powerUsed,
		PowerCap:           powerCap,
		EcoScore:           ecoScore,
		EcoStage:           ecoStage,
		EcoStageName:       ecoStageName,
		He3Hourly:          totalHe3Hourly,
		SpecHourly:         totalSpecHourly,
		PendingHe3:         pendingHe3,
		PendingSpec:        pendingSpec,
		OfflineCapHours:    offCapH,
		BuildSpeedBonusPct: planetBuildSpeed,
		GlobalYieldExport:  globalYieldExport,
		Tiles:              tileViews,
		Placements:         placeViews,
		SynergyLinks:       synergyLinks,
	}, export
}

func computeGalaxyCrossBonuses(blob *BunkerUserBlob, now time.Time) GalaxyCrossBonuses {
	if blob == nil || blob.Galaxy == nil {
		return GalaxyCrossBonuses{}
	}
	nowMs := now.UnixMilli()
	total := GalaxyCrossBonuses{}
	for _, pdef := range GalaxyPlanetCatalog {
		ps := blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			continue
		}
		_, exp := computePlanetViewAndExport(pdef, ps, blob, nowMs)
		total.GlobalYieldPct += exp.GlobalYieldPct
		total.BuildSpeedPct += exp.BuildSpeedPct
		total.OfflineBonusHrs += exp.OfflineBonusHrs
	}
	return total
}

func buildConquestBattleLogs(pdef GalaxyPlanetDef, leadName string, pct int) []string {
	logs := []string{
		fmt.Sprintf("【启航】%s 率领护航编队点火跃迁，突破 %s %s 外围小行星带。", leadName, pdef.Code, pdef.Name),
	}
	if pct >= 33 {
		logs = append(logs, fmt.Sprintf("【轨道压制】轨道扫描完成，锁定 %s 主富矿脉与平坦着陆坐标 (3,2)。", pdef.SpecialtyName))
	}
	if pct >= 66 {
		logs = append(logs, fmt.Sprintf("【空降突破】拓荒登陆舱成功穿越大气层，先遣指挥舱龙骨锚定地表！"))
	}
	if pct >= 100 {
		logs = append(logs, fmt.Sprintf("【全面占领】%s %s 已肃清着陆区，等待总控官插旗宣誓并开启首通宝箱！", pdef.Code, pdef.Name))
	}
	return logs
}

func buildGalaxyView(blob *BunkerUserBlob, now time.Time) GalaxyView {
	nowMs := now.UnixMilli()
	if blob.Galaxy == nil {
		blob.Galaxy = normalizeGalaxyCoreState(nil, blob.Colony, nowMs)
	}
	planets := make([]PlanetView, 0, len(GalaxyPlanetCatalog))
	conquered := 0
	var totalHe3, totalSpec int64
	totalExport := GalaxyCrossBonuses{}

	for _, pdef := range GalaxyPlanetCatalog {
		ps := blob.Galaxy.Planets[pdef.ID]
		pv, exp := computePlanetViewAndExport(pdef, ps, blob, nowMs)
		if pv.Conquered {
			conquered++
			totalHe3 += pv.PendingHe3
			totalSpec += pv.PendingSpec
			totalExport.GlobalYieldPct += exp.GlobalYieldPct
			totalExport.BuildSpeedPct += exp.BuildSpeedPct
			totalExport.OfflineBonusHrs += exp.OfflineBonusHrs
		}
		planets = append(planets, pv)
	}

	var activeConq *GalaxyConquestView
	if ac := blob.Galaxy.ActiveConquest; ac != nil {
		pdef, _ := galaxyPlanetDefByID(ac.PlanetID)
		remMs := maxInt64(0, ac.EndsAt-nowMs)
		remSec := int((remMs + 999) / 1000)
		tot := max(1, ac.TotalSec)
		pct := min(100, int(math.Round(float64(max(0, tot-remSec))/float64(tot)*100.0)))
		if remSec == 0 {
			pct = 100
		}
		leadName := ac.LeadVipID
		if vd, ok := bunkerFindVIP(ac.LeadVipID); ok {
			leadName = vd.Name
		}
		activeConq = &GalaxyConquestView{
			ID:              ac.ID,
			PlanetID:        ac.PlanetID,
			PlanetName:      pdef.Name,
			LeadVipID:       ac.LeadVipID,
			LeadVipName:     leadName,
			VanguardCrewIDs: append([]string{}, ac.VanguardCrewIDs...),
			FleetPower:      ac.FleetPower,
			StartedAt:       ac.StartedAt,
			EndsAt:          ac.EndsAt,
			TotalSec:        tot,
			RemainingSec:    remSec,
			ProgressPct:     pct,
			FreeFinish:      remSec > 0 && remSec <= BunkerFreeFinishThresholdSec,
			Ready:           remSec == 0,
			BattleLogs:      buildConquestBattleLogs(pdef, leadName, pct),
		}
	}

	basePower := computeBaseFleetPower(blob)
	return GalaxyView{
		Planets:             planets,
		ConqueredCount:      conquered,
		TotalPlanets:        len(GalaxyPlanetCatalog),
		BaseFleetPower:      basePower,
		BaseFleetPowerGrade: fleetPowerGrade(basePower),
		ActiveConquest:      activeConq,
		TotalPendingHe3:     totalHe3,
		TotalPendingSpec:    totalSpec,
		EmpireYieldExport:   totalExport.GlobalYieldPct,
		EmpireBuildSpeedPct: totalExport.BuildSpeedPct,
		EmpireOfflineHours:  totalExport.OfflineBonusHrs,
		BuildingCatalog:     PlanetBuildingCatalog,
	}
}

// ==================== Settlement Hook for Planet Build & Obstacle Jobs ====================

func applyPlanetBuildJobCompletion(rec *BunkerUserRecord, j BuildJobSave) bool {
	if rec == nil || rec.Blob == nil || rec.Blob.Galaxy == nil {
		return false
	}
	parts := strings.SplitN(j.TargetID, ":", 2)
	if len(parts) != 2 {
		return false
	}
	planetID, sub := parts[0], parts[1]
	ps := rec.Blob.Galaxy.Planets[planetID]
	if ps == nil || !ps.Conquered {
		return false
	}
	mats := ensureBunkerMaterials(rec.Blob.Bunker)
	switch j.Kind {
	case "planet_clear":
		exists := false
		for _, ck := range ps.ClearedObstacles {
			if ck == sub {
				exists = true
				break
			}
		}
		if !exists {
			ps.ClearedObstacles = append(ps.ClearedObstacles, sub)
		}
		// Clearing obstacle yields bonus ChipDust + Planet Specialty!
		mats.ChipDust += 20
		if pdef, ok := galaxyPlanetDefByID(planetID); ok {
			grantPlanetSpecialtyMaterial(rec.Blob, pdef.SpecialtyMaterial, 8)
		}
		bunkerAddSeasonXP(rec, 20)
		return true
	case "planet_place":
		for i := range ps.Placements {
			if ps.Placements[i].InstanceID == sub {
				ps.Placements[i].UnderBuild = false
				ps.Placements[i].Level = max(1, j.TargetLevel)
				bunkerAddSeasonXP(rec, 30)
				return true
			}
		}
	case "planet_upgrade":
		for i := range ps.Placements {
			if ps.Placements[i].InstanceID == sub {
				ps.Placements[i].UnderBuild = false
				ps.Placements[i].Level = min(PlanetMaxBuildingLevel, max(ps.Placements[i].Level+1, j.TargetLevel))
				bunkerAddSeasonXP(rec, 25)
				return true
			}
		}
	}
	return false
}

func grantPlanetSpecialtyMaterial(blob *BunkerUserBlob, mat string, qty int64) {
	if blob == nil || qty <= 0 {
		return
	}
	mats := ensureBunkerMaterials(blob.Bunker)
	switch mat {
	case "helium3":
		if blob.Colony == nil {
			blob.Colony = normalizeColonyCoreState(nil, time.Now())
		}
		blob.Colony.Helium3 += qty
		blob.Colony.TotalHelium3Earned += qty
	case "cryoCrystals":
		mats.CryoCrystals += qty
	case "xenoGenes":
		mats.XenoGenes += qty
	case "antimatterAlloy":
		mats.AntimatterAlloy += qty
	case "nebulaCapacitors":
		mats.NebulaCapacitors += qty
	case "gaiaCores":
		mats.GaiaCores += qty
	}
}

// ==================== Service Endpoints (Stage 2) ====================

// StarshipAscendHull upgrades the Starship Hull Class from Tier 1 -> 2 -> 3 -> 4.
func (s *UsageService) StarshipAscendHull(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		st := rec.Blob.Starship
		if st == nil || !st.Launched {
			return fmt.Errorf("请先启航建造独立星舰")
		}
		curTier := max(1, st.HullTier)
		if curTier >= StarshipMaxHullTier {
			return fmt.Errorf("星舰已达终极四阶「星际方舟」")
		}
		nextDef := starshipHullClassDef(curTier + 1)
		totalDeckLv := 0
		for _, d := range st.Decks {
			if d != nil && d.Unlocked {
				totalDeckLv += max(1, d.Level)
			}
		}
		if totalDeckLv < nextDef.ReqTotalDeckLevel {
			return fmt.Errorf("需星舰舱室总级 ≥ %d（当前 %d）", nextDef.ReqTotalDeckLevel, totalDeckLv)
		}
		mats := ensureBunkerMaterials(rec.Blob.Bunker)
		if st.StarDust < nextDef.CostStarDust {
			return fmt.Errorf("曲率星尘不足，需 %d 星尘", nextDef.CostStarDust)
		}
		if mats.HullPlates < nextDef.CostHullPlates {
			return fmt.Errorf("星舰装甲板不足，需 %d 块（太空站工坊锻造）", nextDef.CostHullPlates)
		}
		if mats.CryoCrystals < nextDef.CostCryoCrystals {
			return fmt.Errorf("超导冰晶不足，需 %d 份（P2 极寒冰卫产出）", nextDef.CostCryoCrystals)
		}
		if mats.XenoGenes < nextDef.CostXenoGenes {
			return fmt.Errorf("星际基因不足，需 %d 份（P3 翠玉孢子星产出）", nextDef.CostXenoGenes)
		}
		if mats.AntimatterAlloy < nextDef.CostAntimatterAlloy {
			return fmt.Errorf("反物质合金不足，需 %d 份（P4 熔岩锻造星产出）", nextDef.CostAntimatterAlloy)
		}
		if mats.NebulaCapacitors < nextDef.CostNebulaCapacitors {
			return fmt.Errorf("星云电容不足，需 %d 份（P5 气态氦海港产出）", nextDef.CostNebulaCapacitors)
		}
		if rec.Blob.Bunker.StarCores < nextDef.CostStarCores {
			return fmt.Errorf("奇点星核不足，需 %d 枚", nextDef.CostStarCores)
		}

		st.StarDust -= nextDef.CostStarDust
		mats.HullPlates -= nextDef.CostHullPlates
		mats.CryoCrystals -= nextDef.CostCryoCrystals
		mats.XenoGenes -= nextDef.CostXenoGenes
		mats.AntimatterAlloy -= nextDef.CostAntimatterAlloy
		mats.NebulaCapacitors -= nextDef.CostNebulaCapacitors
		rec.Blob.Bunker.StarCores -= nextDef.CostStarCores
		st.HullTier = nextDef.Tier
		bunkerAddSeasonXP(rec, 120)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"newTier":    nextDef.Tier,
			"tierName":   nextDef.Name,
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxySurveyPlanet spends StarCharts to clear planetary fog and reveal tiles.
func (s *UsageService) GalaxySurveyPlanet(ctx context.Context, actor BunkerActor, planetID string) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知目标星球")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if rec.Blob.Starship == nil || !rec.Blob.Starship.Launched {
			return fmt.Errorf("需先启航独立星舰才可进行深空勘测")
		}
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps.Surveyed {
			return fmt.Errorf("%s %s 已完成勘测", pdef.Code, pdef.Name)
		}
		if pdef.PrevPlanetID != "" && !rec.Blob.Galaxy.Planets[pdef.PrevPlanetID].Conquered {
			prevDef, _ := galaxyPlanetDefByID(pdef.PrevPlanetID)
			return fmt.Errorf("需先占领 %s %s", prevDef.Code, prevDef.Name)
		}
		mats := ensureBunkerMaterials(rec.Blob.Bunker)
		if mats.StarCharts < pdef.SurveyChartsCost {
			return fmt.Errorf("深空航图不足，勘测需 %d 份（星舰深空航线获取）", pdef.SurveyChartsCost)
		}
		mats.StarCharts -= pdef.SurveyChartsCost
		ps.Surveyed = true
		bunkerAddSeasonXP(rec, 40)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"planetId":   pdef.ID,
			"planetName": pdef.Name,
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxyStartConquest launches a timed strategic conquest expedition to a surveyed planet.
func (s *UsageService) GalaxyStartConquest(ctx context.Context, actor BunkerActor, planetID, leadVipID string, vanguardCrewIDs []string) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知目标星球")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		if rec.Blob.Starship == nil || !rec.Blob.Starship.Launched {
			return fmt.Errorf("需先启航独立星舰")
		}
		if rec.Blob.Galaxy.ActiveConquest != nil {
			return fmt.Errorf("当前已有正在进行的星域占领远征")
		}
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if !ps.Surveyed {
			return fmt.Errorf("请先消耗深空航图勘测 %s %s", pdef.Code, pdef.Name)
		}
		if ps.Conquered {
			return fmt.Errorf("%s %s 已被占领", pdef.Code, pdef.Name)
		}
		if pdef.PrevPlanetID != "" && !rec.Blob.Galaxy.Planets[pdef.PrevPlanetID].Conquered {
			prevDef, _ := galaxyPlanetDefByID(pdef.PrevPlanetID)
			return fmt.Errorf("需先占领 %s %s", prevDef.Code, prevDef.Name)
		}
		hullTier := max(1, rec.Blob.Starship.HullTier)
		if hullTier < pdef.ReqHullTier {
			reqHull := starshipHullClassDef(pdef.ReqHullTier)
			return fmt.Errorf("需先将星舰升阶至「%s」", reqHull.Name)
		}
		if pdef.ReqStationSurveyLv > 0 {
			svLv := 0
			if rec.Blob.Station != nil && rec.Blob.Station.Launched {
				svLv = rec.Blob.Station.Research["colony_survey"]
			}
			if svLv < pdef.ReqStationSurveyLv {
				return fmt.Errorf("需太空站殖民测绘达 Lv.%d", pdef.ReqStationSurveyLv)
			}
		}
		if leadVipID != "" {
			if _, ok := bunkerFindVIP(leadVipID); !ok {
				return fmt.Errorf("无效的领队 AI 天团角色")
			}
		}
		cleanCrew := make([]string, 0, 2)
		seen := map[string]bool{}
		for _, cid := range vanguardCrewIDs {
			cid = strings.TrimSpace(cid)
			if cid == "" || seen[cid] || len(cleanCrew) >= 2 {
				continue
			}
			if rec.Blob.Bunker.Crew[cid] == nil {
				return fmt.Errorf("所选先锋小马尚未拥有")
			}
			seen[cid] = true
			cleanCrew = append(cleanCrew, cid)
		}
		fleetPower := computeSquadFleetPower(rec.Blob, leadVipID, cleanCrew)
		if fleetPower < pdef.ReqFleetPower {
			return fmt.Errorf("远征战力不足（当前 %d / 需 %d · %s 级），请升阶星舰、突破天团位阶或选派 4★+ 先锋小马", fleetPower, pdef.ReqFleetPower, pdef.ReqPowerGrade)
		}
		mats := ensureBunkerMaterials(rec.Blob.Bunker)
		if mats.ColonyPods < pdef.ConquestPodsCost {
			return fmt.Errorf("拓荒登陆舱不足，需 %d 艘（太空站工坊锻造）", pdef.ConquestPodsCost)
		}
		mats.ColonyPods -= pdef.ConquestPodsCost
		dur := applyBuildSpeedDiscount(pdef.ConquestDurationSec, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		nowMs := now.UnixMilli()
		rec.Blob.Galaxy.ActiveConquest = &GalaxyConquestSave{
			ID:              fmt.Sprintf("conq_%s_%d", pdef.ID, nowMs),
			PlanetID:        pdef.ID,
			LeadVipID:       leadVipID,
			VanguardCrewIDs: cleanCrew,
			FleetPower:      fleetPower,
			StartedAt:       nowMs,
			EndsAt:          nowMs + int64(dur)*1000,
			TotalSec:        dur,
		}

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"planetId":   pdef.ID,
			"duration":   dur,
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxyClaimConquest plants the imperial flag on a completed conquest and grants the First-Clear Chest.
func (s *UsageService) GalaxyClaimConquest(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		ac := rec.Blob.Galaxy.ActiveConquest
		if ac == nil {
			return fmt.Errorf("当前没有进行中的星球占领任务")
		}
		nowMs := now.UnixMilli()
		if ac.EndsAt > nowMs {
			return fmt.Errorf("远征舰队尚未抵达目标星球，请等待或使用算力加速")
		}
		pdef, ok := galaxyPlanetDefByID(ac.PlanetID)
		if !ok {
			rec.Blob.Galaxy.ActiveConquest = nil
			return fmt.Errorf("目标星球数据异常")
		}
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		ps.Surveyed = true
		ps.Conquered = true
		ps.ConqueredAt = nowMs
		ps.LastCollectAt = nowMs
		if len(ps.Placements) == 0 {
			ps.Placements = defaultPlanetPlacements(pdef.ID)
		}
		// Ensure legacy Colony is also marked launched when P1 is conquered so Helium-3 treasury is active
		if rec.Blob.Colony == nil {
			rec.Blob.Colony = normalizeColonyCoreState(nil, now)
		}
		if !rec.Blob.Colony.Launched {
			rec.Blob.Colony.Launched = true
			rec.Blob.Colony.LaunchedAt = nowMs
			rec.Blob.Colony.LastCollectAt = nowMs
		}

		// Grant First-Clear Chest!
		rec.Blob.Bunker.Gacha.Tickets += pdef.FirstClearTickets
		if pdef.FirstClearStarCores > 0 {
			rec.Blob.Bunker.StarCores += pdef.FirstClearStarCores
			rec.Blob.Bunker.TotalStarCoresEarned += pdef.FirstClearStarCores
		}
		if pdef.FirstClearHelium3 > 0 {
			rec.Blob.Colony.Helium3 += pdef.FirstClearHelium3
			rec.Blob.Colony.TotalHelium3Earned += pdef.FirstClearHelium3
		}
		if pdef.FirstClearSpecialty > 0 {
			grantPlanetSpecialtyMaterial(rec.Blob, pdef.SpecialtyMaterial, pdef.FirstClearSpecialty)
		}
		// Grant SSR synthesis shards to first unowned SSR crew (or first owned SSR)
		if pdef.FirstClearShards > 0 {
			if rec.Blob.Bunker.CrewShards == nil {
				rec.Blob.Bunker.CrewShards = map[string]int{}
			}
			targetCrewID := ""
			for _, cd := range BunkerCrewCatalog {
				if cd.Rarity == "SSR" && rec.Blob.Bunker.Crew[cd.ID] == nil {
					targetCrewID = cd.ID
					break
				}
			}
			if targetCrewID != "" {
				rec.Blob.Bunker.CrewShards[targetCrewID] += pdef.FirstClearShards
			} else {
				for _, cd := range BunkerCrewCatalog {
					if cd.Rarity == "SSR" && rec.Blob.Bunker.Crew[cd.ID] != nil {
						rec.Blob.Bunker.Crew[cd.ID].Shards += pdef.FirstClearShards
						break
					}
				}
			}
		}
		bunkerAddSeasonXP(rec, 180)
		rec.Blob.Galaxy.ActiveConquest = nil

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"planetId":   pdef.ID,
			"planetName": pdef.Name,
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxyClearObstacle starts timed obstacle clearing on a conquered planet's 7x5 grid.
func (s *UsageService) GalaxyClearObstacle(ctx context.Context, actor BunkerActor, planetID string, x, y int) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	if x < 0 || x >= PlanetGridCols || y < 0 || y >= PlanetGridRows {
		return nil, fmt.Errorf("无效地块坐标")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("需先占领 %s %s", pdef.Code, pdef.Name)
		}
		pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, now.UnixMilli())
		if pv.QueueUsed >= pv.QueueMax {
			return fmt.Errorf("%s 工程队已满（%d/%d），升级指挥舱 Lv.4 可扩容第 2 队", pdef.Name, pv.QueueUsed, pv.QueueMax)
		}
		key := planetTileKey(x, y)
		hasObs := false
		for _, tv := range pv.Tiles {
			if tv.X == x && tv.Y == y && tv.Obstacle != "" {
				hasObs = true
				break
			}
		}
		if !hasObs {
			return fmt.Errorf("该地块没有障碍物")
		}
		targetID := pdef.ID + ":" + key
		if findActiveBuildJob(rec.Blob, "colony", "planet_clear", targetID) != nil {
			return fmt.Errorf("该障碍物正在清理中")
		}
		if rec.Blob.Colony.Helium3 < PlanetObstacleClearCost {
			return fmt.Errorf("氦-3 不足，清理障碍需 %d 氦-3", PlanetObstacleClearCost)
		}
		rec.Blob.Colony.Helium3 -= PlanetObstacleClearCost
		dur := applyBuildSpeedDiscount(PlanetObstacleClearSec, pv.BuildSpeedBonusPct)
		nowMs := now.UnixMilli()
		job := BuildJobSave{
			ID:          fmt.Sprintf("job_clr_%s_%d", pdef.ID, nowMs),
			Realm:       "colony",
			Kind:        "planet_clear",
			TargetID:    targetID,
			TargetName:  fmt.Sprintf("%s 清障 (%d,%d)", pdef.Code, x, y),
			TargetLevel: 1,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(dur)*1000,
			TotalSec:    dur,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"engagement": view,
		}
		return nil
	})
	return result, err
}

func planetCanPlaceFootprint(pv PlanetView, x, y, w, h int, ignoreInstanceID string) string {
	if x < 0 || y < 0 || x+w > PlanetGridCols || y+h > PlanetGridRows {
		return "超出 7×5 沙盘边界"
	}
	tileByKey := make(map[string]PlanetTileView, len(pv.Tiles))
	for _, t := range pv.Tiles {
		tileByKey[planetTileKey(t.X, t.Y)] = t
	}
	for dx := 0; dx < w; dx++ {
		for dy := 0; dy < h; dy++ {
			t := tileByKey[planetTileKey(x+dx, y+dy)]
			if t.Obstacle != "" {
				return "目标位置有障碍物，请先清理地块"
			}
			if t.OccupiedBy != "" && t.OccupiedBy != ignoreInstanceID {
				return "目标地块已被其他建筑占用"
			}
		}
	}
	return ""
}

// GalaxyPlaceBuilding enqueues a timed building placement on a conquered planet's 7x5 grid.
func (s *UsageService) GalaxyPlaceBuilding(ctx context.Context, actor BunkerActor, planetID, buildingID string, x, y int, flipped bool) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	bdef, ok := planetBuildingDefByID(strings.TrimSpace(buildingID))
	if !ok {
		return nil, fmt.Errorf("未知建筑蓝图")
	}
	if bdef.ID == "command_hub" {
		return nil, fmt.Errorf("每颗星球仅限 1 座先遣指挥舱")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("需先占领 %s %s", pdef.Code, pdef.Name)
		}
		pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, now.UnixMilli())
		if pv.QueueUsed >= pv.QueueMax {
			return fmt.Errorf("%s 工程队已满（%d/%d）", pdef.Name, pv.QueueUsed, pv.QueueMax)
		}
		if pv.CommandLevel < bdef.ReqCmdLevel {
			return fmt.Errorf("需先将先遣指挥舱升至 Lv.%d", bdef.ReqCmdLevel)
		}
		if len(ps.Placements) >= pv.BuildingCap {
			return fmt.Errorf("已达本星建筑总数上限（%d/%d），请升级先遣指挥舱", len(ps.Placements), pv.BuildingCap)
		}
		sameCount := 0
		for _, pl := range ps.Placements {
			if pl.BuildingID == bdef.ID {
				sameCount++
			}
		}
		if sameCount >= bdef.MaxCount {
			return fmt.Errorf("「%s」已达单星建造上限（%d/%d）", bdef.Name, sameCount, bdef.MaxCount)
		}
		if bdef.PowerDelta < 0 && pv.PowerUsed+(-bdef.PowerDelta) > pv.PowerCap {
			return fmt.Errorf("星球电力负载不足（%d/%d，本建筑需 %d），请先建造或升级「地热反应堆」", pv.PowerUsed, pv.PowerCap, -bdef.PowerDelta)
		}
		if reason := planetCanPlaceFootprint(pv, x, y, bdef.FootprintW, bdef.FootprintH, ""); reason != "" {
			return fmt.Errorf("%s", reason)
		}
		if rec.Blob.Colony.Helium3 < bdef.BuildCostHe3 {
			return fmt.Errorf("氦-3 不足，需 %d 氦-3", bdef.BuildCostHe3)
		}
		if bdef.BuildCostAlloy > 0 && rec.Blob.Station.OrbitAlloy < bdef.BuildCostAlloy {
			return fmt.Errorf("轨道晶圆不足，需 %d 晶圆", bdef.BuildCostAlloy)
		}

		rec.Blob.Colony.Helium3 -= bdef.BuildCostHe3
		if bdef.BuildCostAlloy > 0 {
			rec.Blob.Station.OrbitAlloy -= bdef.BuildCostAlloy
		}
		nowMs := now.UnixMilli()
		instID := fmt.Sprintf("%s_%s_%d", pdef.ID, bdef.ID, nowMs)
		ps.Placements = append(ps.Placements, PlanetPlacementSave{
			InstanceID: instID,
			BuildingID: bdef.ID,
			X:          x,
			Y:          y,
			Level:      1,
			Flipped:    flipped,
			UnderBuild: true,
		})
		dur := planetBuildingBuildDurationSec(bdef, 1, true, pv.BuildSpeedBonusPct)
		job := BuildJobSave{
			ID:          fmt.Sprintf("job_plc_%s_%d", pdef.ID, nowMs),
			Realm:       "colony",
			Kind:        "planet_place",
			TargetID:    pdef.ID + ":" + instID,
			TargetName:  fmt.Sprintf("%s %s", pdef.Code, bdef.Name),
			TargetLevel: 1,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(dur)*1000,
			TotalSec:    dur,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"queued":     true,
			"instanceId": instID,
			"job":        toBuildJobView(job, nowMs),
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxyUpgradeBuilding enqueues a timed upgrade for a placed building on a planet.
func (s *UsageService) GalaxyUpgradeBuilding(ctx context.Context, actor BunkerActor, planetID, instanceID string) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("星球尚未占领")
		}
		pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, now.UnixMilli())
		if pv.QueueUsed >= pv.QueueMax {
			return fmt.Errorf("%s 工程队已满（%d/%d）", pdef.Name, pv.QueueUsed, pv.QueueMax)
		}
		var target *PlanetPlacementSave
		for i := range ps.Placements {
			if ps.Placements[i].InstanceID == instanceID {
				target = &ps.Placements[i]
				break
			}
		}
		if target == nil {
			return fmt.Errorf("未找到该建筑")
		}
		if target.UnderBuild {
			return fmt.Errorf("该建筑尚在初始施工中")
		}
		targetID := pdef.ID + ":" + instanceID
		if findActiveBuildJob(rec.Blob, "colony", "", targetID) != nil {
			return fmt.Errorf("该建筑正在升级施工中")
		}
		bdef, ok := planetBuildingDefByID(target.BuildingID)
		if !ok {
			return fmt.Errorf("无效建筑类型")
		}
		cost := planetBuildingUpgradeCostHe3(bdef, target.Level)
		if cost == nil {
			return fmt.Errorf("该建筑已达满级")
		}
		if rec.Blob.Colony.Helium3 < *cost {
			return fmt.Errorf("氦-3 不足，升级需 %d 氦-3", *cost)
		}
		rec.Blob.Colony.Helium3 -= *cost
		nextLv := target.Level + 1
		dur := planetBuildingBuildDurationSec(bdef, nextLv, false, pv.BuildSpeedBonusPct)
		nowMs := now.UnixMilli()
		job := BuildJobSave{
			ID:          fmt.Sprintf("job_upg_%s_%d", pdef.ID, nowMs),
			Realm:       "colony",
			Kind:        "planet_upgrade",
			TargetID:    targetID,
			TargetName:  fmt.Sprintf("%s %s", pdef.Code, bdef.Name),
			TargetLevel: nextLv,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(dur)*1000,
			TotalSec:    dur,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"engagement": view,
		}
		return nil
	})
	return result, err
}

// GalaxyMoveBuilding performs a FREE lossless move/swap/flip in City-Planning Layout Mode.
func (s *UsageService) GalaxyMoveBuilding(ctx context.Context, actor BunkerActor, planetID, instanceID string, x, y int, flipped bool) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("星球尚未占领")
		}
		var target *PlanetPlacementSave
		for i := range ps.Placements {
			if ps.Placements[i].InstanceID == instanceID {
				target = &ps.Placements[i]
				break
			}
		}
		if target == nil {
			return fmt.Errorf("未找到目标建筑")
		}
		bdef, ok := planetBuildingDefByID(target.BuildingID)
		if !ok {
			return fmt.Errorf("无效建筑类型")
		}
		pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, now.UnixMilli())

		// Support direct 1x1 <-> 1x1 swap if target tile is occupied by another 1x1 building!
		if bdef.FootprintW == 1 && bdef.FootprintH == 1 && x >= 0 && x < PlanetGridCols && y >= 0 && y < PlanetGridRows {
			var occupant *PlanetPlacementSave
			for i := range ps.Placements {
				o := &ps.Placements[i]
				if o.InstanceID != instanceID && o.X == x && o.Y == y {
					if odef, ok2 := planetBuildingDefByID(o.BuildingID); ok2 && odef.FootprintW == 1 && odef.FootprintH == 1 {
						occupant = o
					}
					break
				}
			}
			if occupant != nil {
				oldX, oldY := target.X, target.Y
				target.X, target.Y, target.Flipped = x, y, flipped
				occupant.X, occupant.Y = oldX, oldY
				if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
					return err
				}
				view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
				if err != nil {
					return err
				}
				result = map[string]any{"swapped": true, "engagement": view}
				return nil
			}
		}

		if reason := planetCanPlaceFootprint(pv, x, y, bdef.FootprintW, bdef.FootprintH, instanceID); reason != "" {
			return fmt.Errorf("%s", reason)
		}
		target.X = x
		target.Y = y
		target.Flipped = flipped

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{"moved": true, "engagement": view}
		return nil
	})
	return result, err
}

// GalaxyDemolishBuilding removes a placed building (except command_hub) and refunds 50% He-3.
func (s *UsageService) GalaxyDemolishBuilding(ctx context.Context, actor BunkerActor, planetID, instanceID string) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("星球尚未占领")
		}
		idx := -1
		for i := range ps.Placements {
			if ps.Placements[i].InstanceID == instanceID {
				idx = i
				break
			}
		}
		if idx < 0 {
			return fmt.Errorf("未找到目标建筑")
		}
		pl := ps.Placements[idx]
		bdef, ok := planetBuildingDefByID(pl.BuildingID)
		if !ok || !bdef.CanDemolish {
			return fmt.Errorf("先遣指挥舱不可拆除")
		}
		refund := bdef.BuildCostHe3 / 2
		rec.Blob.Colony.Helium3 += refund
		ps.Placements = append(ps.Placements[:idx], ps.Placements[idx+1:]...)
		// Cancel any pending job targeting this building
		targetID := pdef.ID + ":" + instanceID
		kept := make([]BuildJobSave, 0, len(rec.Blob.BuildQueue))
		for _, bj := range rec.Blob.BuildQueue {
			if !(bj.Realm == "colony" && bj.TargetID == targetID) {
				kept = append(kept, bj)
			}
		}
		rec.Blob.BuildQueue = kept

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{"refundHe3": refund, "engagement": view}
		return nil
	})
	return result, err
}

// GalaxyAssignGovernor appoints a mutually exclusive Planetary Governor (AI Squad VIP or 4★+ Crew).
func (s *UsageService) GalaxyAssignGovernor(ctx context.Context, actor BunkerActor, planetID, actorKind, actorID string) (map[string]any, error) {
	pdef, ok := galaxyPlanetDefByID(strings.TrimSpace(planetID))
	if !ok {
		return nil, fmt.Errorf("未知星球")
	}
	actorKind = strings.TrimSpace(actorKind)
	actorID = strings.TrimSpace(actorID)
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		ps := rec.Blob.Galaxy.Planets[pdef.ID]
		if ps == nil || !ps.Conquered {
			return fmt.Errorf("需先占领 %s %s", pdef.Code, pdef.Name)
		}
		if actorID == "" {
			ps.GovernorKind = ""
			ps.GovernorID = ""
		} else {
			if actorKind == "vip" {
				if _, ok := bunkerFindVIP(actorID); !ok {
					return fmt.Errorf("无效的 AI 天团总督")
				}
			} else if actorKind == "crew" {
				cr := rec.Blob.Bunker.Crew[actorID]
				if cr == nil || cr.Stars < 4 {
					return fmt.Errorf("需 4★ 及以上小马才可出任行星总督")
				}
			} else {
				return fmt.Errorf("无效的总督类型")
			}
			// Mutually exclusive across all planets
			for _, other := range rec.Blob.Galaxy.Planets {
				if other != nil && other.PlanetID != pdef.ID && other.GovernorKind == actorKind && other.GovernorID == actorID {
					other.GovernorKind = ""
					other.GovernorID = ""
				}
			}
			ps.GovernorKind = actorKind
			ps.GovernorID = actorID
		}

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{"planetId": pdef.ID, "governorId": actorID, "engagement": view}
		return nil
	})
	return result, err
}

// GalaxyCollectPlanet harvests pending Helium-3 and Specialty Materials for one planet or all planets (planetID == "").
func (s *UsageService) GalaxyCollectPlanet(ctx context.Context, actor BunkerActor, planetID string) (map[string]any, error) {
	planetID = strings.TrimSpace(planetID)
	now := time.Now()
	var result map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		nowMs := now.UnixMilli()
		var gotHe3, gotSpec int64
		specBreakdown := map[string]int64{}

		for _, pdef := range GalaxyPlanetCatalog {
			if planetID != "" && pdef.ID != planetID {
				continue
			}
			ps := rec.Blob.Galaxy.Planets[pdef.ID]
			if ps == nil || !ps.Conquered {
				continue
			}
			pv, _ := computePlanetViewAndExport(pdef, ps, rec.Blob, nowMs)
			if pv.PendingHe3 > 0 {
				rec.Blob.Colony.Helium3 += pv.PendingHe3
				rec.Blob.Colony.TotalHelium3Earned += pv.PendingHe3
				gotHe3 += pv.PendingHe3
			}
			if pv.PendingSpec > 0 {
				grantPlanetSpecialtyMaterial(rec.Blob, pdef.SpecialtyMaterial, pv.PendingSpec)
				gotSpec += pv.PendingSpec
				specBreakdown[pdef.SpecialtyName] += pv.PendingSpec
			}
			if pv.PendingHe3 > 0 || pv.PendingSpec > 0 {
				ps.LastCollectAt = nowMs
			}
		}
		if gotHe3 > 0 || gotSpec > 0 {
			bunkerAddSeasonXP(rec, 25)
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		result = map[string]any{
			"collectedHe3":  gotHe3,
			"collectedSpec": gotSpec,
			"specBreakdown": specBreakdown,
			"engagement":    view,
		}
		return nil
	})
	return result, err
}
