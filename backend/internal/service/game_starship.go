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

const (
	StarshipLaunchCost             = 360
	StarshipUnlockMinUnderground   = 4 // Dug at least 4 underground strata (e.g. B1-B4) or Era >= 2
	StarshipMaxDeckLevel           = 10
	StarshipBaseOfflineHours       = 8.0
	StarshipSeatCount              = 6
	StarshipSquadCrewBonusYieldPct = 12 // 4+ seated officers synergy
	StarshipSquadCrewVoyagePct     = 8
	StarshipFullCrewBonusYieldPct  = 20 // All 6 rooms staffed (6/6) synergy
	StarshipFullCrewVoyagePct      = 15
)

type StarshipDeckDef struct {
	ID            string `json:"id"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	NameEn        string `json:"nameEn"`
	Subtitle      string `json:"subtitle"`
	SubtitleEn    string `json:"subtitleEn"`
	Section       string `json:"section"` // "upper" | "lower"
	BayIndex      int    `json:"bayIndex"`
	ArtBase       string `json:"artBase"` // reuses verified 3A bunker-aaa/room-*.webp
	UnlockCost    int64  `json:"unlockCost"`
	BaseUpgrade   int64  `json:"baseUpgrade"`
	YieldPerLevel int64  `json:"yieldPerLevel"`
	MaxLevel      int    `json:"maxLevel"`
	EffectTag     string `json:"effectTag"`
	EffectTagEn   string `json:"effectTagEn"`
}

type StarshipSeatDef struct {
	Index      int    `json:"index"`
	ID         string `json:"id"`
	Role       string `json:"role"`
	RoleEn     string `json:"roleEn"`
	DeckID     string `json:"deckId"`
	BonusLabel string `json:"bonusLabel"`
	BonusEn    string `json:"bonusEn"`
}

type StarshipRouteDef struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	NameEn         string  `json:"nameEn"`
	Subtitle       string  `json:"subtitle"`
	SubtitleEn     string  `json:"subtitleEn"`
	DurationSec    int     `json:"durationSec"`
	BasePoints     int64   `json:"basePoints"`
	TicketChance   float64 `json:"ticketChance"`
	ShardChance    float64 `json:"shardChance"`
	StarCoreChance float64 `json:"starCoreChance"`
	RequiredDeckID string  `json:"requiredDeckId"`
	RequiredSeats  int     `json:"requiredSeats"`
}

var StarshipDeckCatalog = []StarshipDeckDef{
	{
		ID: "warp_core", Code: "S1", Name: "曲率引擎舱", NameEn: "Warp Core",
		Subtitle: "舰尾双发等离子主推，缩短星际航线耗时 -3%/级", SubtitleEn: "Twin stern plasma thrusters, -3% voyage time/Lv",
		Section: "upper", BayIndex: 0, ArtBase: "b12", UnlockCost: 0, BaseUpgrade: 120, YieldPerLevel: 18, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "航速增压", EffectTagEn: "Warp Speed",
	},
	{
		ID: "observatory", Code: "S2", Name: "星图观测舱", NameEn: "Astrometrics",
		Subtitle: "实时联动 Sub2API 算力超频，航线积分收益 +4%/级", SubtitleEn: "Live Sub2API telemetry link, +4% voyage yield/Lv",
		Section: "upper", BayIndex: 1, ArtBase: "b13", UnlockCost: 280, BaseUpgrade: 170, YieldPerLevel: 22, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "航线增益", EffectTagEn: "Route Boost",
	},
	{
		ID: "bridge", Code: "S3", Name: "星舰舰桥", NameEn: "Command Bridge",
		Subtitle: "全舰神经中枢，统领天团驻舰 6 席并放大全舰产出 +3%/级", SubtitleEn: "Central command deck for 6 AI Bridge Officers, +3% ship yield/Lv",
		Section: "upper", BayIndex: 2, ArtBase: "b10", UnlockCost: 0, BaseUpgrade: 140, YieldPerLevel: 16, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "驻舰统御", EffectTagEn: "Command",
	},
	{
		ID: "cargo_bay", Code: "S4", Name: "量子货舱", NameEn: "Quantum Cargo",
		Subtitle: "扩展星舰独立离线蓄能上限 +1.5h/级，承接星际商贸收益", SubtitleEn: "Extends Starship offline cap +1.5h/Lv & freight income",
		Section: "lower", BayIndex: 0, ArtBase: "b11", UnlockCost: 520, BaseUpgrade: 240, YieldPerLevel: 28, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "离线扩容", EffectTagEn: "Offline Cap",
	},
	{
		ID: "hydroponics", Code: "S5", Name: "生态休整舱", NameEn: "Bio-Lounge",
		Subtitle: "强化天团驻舰 6 席共鸣倍率 +4%/级，维系长航士气", SubtitleEn: "Amplifies 6-seat Bridge Officer synergy +4%/Lv",
		Section: "lower", BayIndex: 1, ArtBase: "b14", UnlockCost: 880, BaseUpgrade: 340, YieldPerLevel: 36, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "天团共鸣", EffectTagEn: "Crew Synergy",
	},
	{
		ID: "hangar", Code: "S6", Name: "星港机库", NameEn: "Shuttle Hangar",
		Subtitle: "解锁深空高额拓荒航线，派遣穿梭机编队巡航", SubtitleEn: "Unlocks deep-space frontier routes & orbital shuttle wings",
		Section: "lower", BayIndex: 2, ArtBase: "b15", UnlockCost: 1400, BaseUpgrade: 480, YieldPerLevel: 48, MaxLevel: StarshipMaxDeckLevel,
		EffectTag: "深空舰载", EffectTagEn: "Frontier Bay",
	},
}

var StarshipSeatCatalog = []StarshipSeatDef{
	{Index: 0, ID: "captain", Role: "舰长席", RoleEn: "Captain", DeckID: "bridge", BonusLabel: "S3 · 星舰产速 +12%（羁绊再增）", BonusEn: "S3 · +12% Starship yield (+bond)"},
	{Index: 1, ID: "navigator", Role: "领航官", RoleEn: "Navigator", DeckID: "observatory", BonusLabel: "S2 · 星际航线耗时 -10%", BonusEn: "S2 · -10% Voyage duration"},
	{Index: 2, ID: "engineer", Role: "轮机长", RoleEn: "Chief Engineer", DeckID: "warp_core", BonusLabel: "S1 · 星舰 +8% · 反哺地堡 +5%", BonusEn: "S1 · +8% Ship · +5% Bunker yield"},
	{Index: 3, ID: "comms", Role: "通讯官", RoleEn: "Comms Officer", DeckID: "hangar", BonusLabel: "S6 · 航线积分 +12% · 掉率加成", BonusEn: "S6 · +12% Voyage pts & drop bonus"},
	{Index: 4, ID: "quartermaster", Role: "货舱官", RoleEn: "Quartermaster", DeckID: "cargo_bay", BonusLabel: "S4 · 星舰 +8% · 离线蓄能 +2h", BonusEn: "S4 · +8% Ship · +2h offline cap"},
	{Index: 5, ID: "botanist", Role: "生态官", RoleEn: "Bio-Officer", DeckID: "hydroponics", BonusLabel: "S5 · 全舰 +6% · 反哺地堡 +4%", BonusEn: "S5 · +6% Ship · +4% Bunker yield"},
}

var StarshipRouteCatalog = []StarshipRouteDef{
	{
		ID: "moon_relay", Name: "近地星链巡航", NameEn: "Lunar Relay Run",
		Subtitle: "10 分钟轻航线 · 稳定补充积分与扭蛋币", SubtitleEn: "10m patrol · steady points & ticket chance",
		DurationSec: 600, BasePoints: 45, TicketChance: 0.25, ShardChance: 0.35, StarCoreChance: 0.0,
		RequiredDeckID: "bridge", RequiredSeats: 0,
	},
	{
		ID: "mars_corridor", Name: "火星算力货运", NameEn: "Mars Compute Freight",
		Subtitle: "30 分钟中程航线 · 需解锁 S2 星图观测舱", SubtitleEn: "30m freight · requires S2 Astrometrics",
		DurationSec: 1800, BasePoints: 140, TicketChance: 0.50, ShardChance: 0.55, StarCoreChance: 0.05,
		RequiredDeckID: "observatory", RequiredSeats: 1,
	},
	{
		ID: "nebula_frontier", Name: "猎户星云拓荒", NameEn: "Orion Nebula Frontier",
		Subtitle: "90 分钟深空拓荒 · 需 S6 星港机库且驻舰 ≥2 席 · 概率出星核", SubtitleEn: "90m frontier · requires S6 Hangar & 2+ officers · Star Core chance",
		DurationSec: 5400, BasePoints: 380, TicketChance: 1.0, ShardChance: 0.80, StarCoreChance: 0.20,
		RequiredDeckID: "hangar", RequiredSeats: 2,
	},
}

// Persisted Starship state inside game_bunker_profiles.state_json (zero schema migration needed).

type StarshipDeckSave struct {
	Unlocked bool `json:"unlocked"`
	Level    int  `json:"level"`
}

type StarshipVoyageSave struct {
	ID        string `json:"id"`
	RouteID   string `json:"routeId"`
	StartedAt int64  `json:"startedAt"`
	EndsAt    int64  `json:"endsAt"`
}

type StarshipCoreState struct {
	Launched            bool                         `json:"launched"`
	LaunchedAt          int64                        `json:"launchedAt,omitempty"`
	Decks               map[string]*StarshipDeckSave `json:"decks,omitempty"`
	Seats               [StarshipSeatCount]string    `json:"seats,omitempty"`
	LastCollectAt       int64                        `json:"lastCollectAt,omitempty"`
	ActiveVoyage        *StarshipVoyageSave          `json:"activeVoyage,omitempty"`
	VoyagesCompleted    int                          `json:"voyagesCompleted,omitempty"`
	TotalStarshipPoints int64                        `json:"totalStarshipPoints,omitempty"`
}

// API view structs returned under BunkerView.Starship.

type StarshipDeckView struct {
	StarshipDeckDef
	Unlocked        bool   `json:"unlocked"`
	Level           int    `json:"level"`
	NextUpgradeCost *int64 `json:"nextUpgradeCost"`
	EffectiveYield  int64  `json:"effectiveYield"`
}

type StarshipSeatView struct {
	StarshipSeatDef
	VipID        string `json:"vipId"`
	VipName      string `json:"vipName"`
	VipTitle     string `json:"vipTitle"`
	AccentColor  string `json:"accentColor"`
	Met          bool   `json:"met"`
	Affinity     int    `json:"affinity"`
	AffinityTier int    `json:"affinityTier"`
	EffectText   string `json:"effectText"`
}

type StarshipRouteView struct {
	StarshipRouteDef
	EffectiveDurationSec int    `json:"effectiveDurationSec"`
	EffectivePoints      int64  `json:"effectivePoints"`
	Unlocked             bool   `json:"unlocked"`
	LockReason           string `json:"lockReason,omitempty"`
}

type StarshipActiveVoyageView struct {
	ID           string `json:"id"`
	RouteID      string `json:"routeId"`
	RouteName    string `json:"routeName"`
	StartedAt    int64  `json:"startedAt"`
	EndsAt       int64  `json:"endsAt"`
	RemainingSec int    `json:"remainingSec"`
	ProgressPct  int    `json:"progressPct"`
	Ready        bool   `json:"ready"`
}

type StarshipView struct {
	Launched              bool                      `json:"launched"`
	CanLaunch             bool                      `json:"canLaunch"`
	LaunchCost            int64                     `json:"launchCost"`
	ReqUnderground        int                       `json:"reqUnderground"`
	CurUnderground        int                       `json:"curUnderground"`
	UnlockHint            string                    `json:"unlockHint"`
	Decks                 []StarshipDeckView        `json:"decks"`
	UnlockedDeckCount     int                       `json:"unlockedDeckCount"`
	TotalDecks            int                       `json:"totalDecks"`
	TotalDeckLevel        int                       `json:"totalDeckLevel"`
	Seats                 []StarshipSeatView        `json:"seats"`
	SeatedCount           int                       `json:"seatedCount"`
	FullCrewSynergyActive bool                      `json:"fullCrewSynergyActive"`
	BunkerSynergyBonusPct int                       `json:"bunkerSynergyBonusPct"`
	BaseHourlyYield       int64                     `json:"baseHourlyYield"`
	HourlyYield           int64                     `json:"hourlyYield"`
	BonusPct              int                       `json:"bonusPct"`
	OfflineCapHours       float64                   `json:"offlineCapHours"`
	PendingCollect        int64                     `json:"pendingCollect"`
	Routes                []StarshipRouteView       `json:"routes"`
	ActiveVoyage          *StarshipActiveVoyageView `json:"activeVoyage"`
	VoyagesCompleted      int                       `json:"voyagesCompleted"`
	TotalStarshipPoints   int64                     `json:"totalStarshipPoints"`
}

func defaultStarshipCoreState() *StarshipCoreState {
	decks := make(map[string]*StarshipDeckSave, len(StarshipDeckCatalog))
	for _, d := range StarshipDeckCatalog {
		open := d.ID == "bridge" || d.ID == "warp_core"
		lv := 0
		if open {
			lv = 1
		}
		decks[d.ID] = &StarshipDeckSave{Unlocked: open, Level: lv}
	}
	return &StarshipCoreState{
		Launched: false,
		Decks:    decks,
	}
}

func normalizeStarshipCoreState(raw *StarshipCoreState, nowMs int64) *StarshipCoreState {
	def := defaultStarshipCoreState()
	if raw == nil {
		return def
	}
	totalStarshipPts := raw.TotalStarshipPoints
	if totalStarshipPts < 0 {
		totalStarshipPts = 0
	}
	out := &StarshipCoreState{
		Launched:            raw.Launched,
		LaunchedAt:          raw.LaunchedAt,
		Decks:               make(map[string]*StarshipDeckSave, len(StarshipDeckCatalog)),
		Seats:               raw.Seats,
		LastCollectAt:       raw.LastCollectAt,
		ActiveVoyage:        raw.ActiveVoyage,
		VoyagesCompleted:    maxInt(0, raw.VoyagesCompleted),
		TotalStarshipPoints: totalStarshipPts,
	}
	for _, d := range StarshipDeckCatalog {
		prev := raw.Decks[d.ID]
		if prev == nil {
			out.Decks[d.ID] = def.Decks[d.ID]
			continue
		}
		lv := prev.Level
		if prev.Unlocked && lv < 1 {
			lv = 1
		}
		if lv > d.MaxLevel {
			lv = d.MaxLevel
		}
		out.Decks[d.ID] = &StarshipDeckSave{Unlocked: prev.Unlocked, Level: lv}
	}
	// Guarantee starter bridge & warp_core unlocked once launched
	if out.Launched {
		for _, starter := range []string{"bridge", "warp_core"} {
			if out.Decks[starter] == nil || !out.Decks[starter].Unlocked {
				out.Decks[starter] = &StarshipDeckSave{Unlocked: true, Level: 1}
			}
		}
		if out.LastCollectAt <= 0 {
			out.LastCollectAt = nowMs
		}
	}
	// Deduplicate seats & drop unknown vip IDs
	validVIP := make(map[string]bool, len(BunkerAISquadCatalog))
	for _, v := range BunkerAISquadCatalog {
		validVIP[v.ID] = true
	}
	seenVIP := map[string]bool{}
	for i := range out.Seats {
		vid := strings.TrimSpace(out.Seats[i])
		if vid == "" || !validVIP[vid] || seenVIP[vid] {
			out.Seats[i] = ""
			continue
		}
		seenVIP[vid] = true
		out.Seats[i] = vid
	}
	return out
}

func starshipDeckUpgradeCost(def StarshipDeckDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	cost := int64(math.Round(float64(def.BaseUpgrade) * math.Pow(1.42, float64(maxInt(0, curLevel-1)))))
	return &cost
}

func starshipVIPByID(vipID string) (BunkerAISquadDef, bool) {
	for _, v := range BunkerAISquadCatalog {
		if v.ID == vipID {
			return v, true
		}
	}
	return BunkerAISquadDef{}, false
}

func starshipDeckDefByID(deckID string) (StarshipDeckDef, bool) {
	for _, d := range StarshipDeckCatalog {
		if d.ID == deckID {
			return d, true
		}
	}
	return StarshipDeckDef{}, false
}

func starshipRouteDefByID(routeID string) (StarshipRouteDef, bool) {
	for _, r := range StarshipRouteCatalog {
		if r.ID == routeID {
			return r, true
		}
	}
	return StarshipRouteDef{}, false
}

func starshipAffinityTier(aff int) int {
	tier := 0
	for _, th := range bunkerAffinityThresholds {
		if aff >= th {
			tier++
		}
	}
	return tier
}

func starshipBunkerBonusPct(st *StarshipCoreState, bunker *BunkerCoreState) int {
	if st == nil || !st.Launched {
		return 0
	}
	total := 0
	if engVIP := strings.TrimSpace(st.Seats[2]); engVIP != "" {
		if _, ok := starshipVIPByID(engVIP); ok {
			aff := 0
			if bunker != nil {
				aff = bunker.VIPAffinity[engVIP]
			}
			total += 5 + starshipAffinityTier(aff)
		}
	}
	if bioVIP := strings.TrimSpace(st.Seats[5]); bioVIP != "" {
		if _, ok := starshipVIPByID(bioVIP); ok {
			aff := 0
			if bunker != nil {
				aff = bunker.VIPAffinity[bioVIP]
			}
			total += 4 + starshipAffinityTier(aff)
		}
	}
	return total
}

func countBunkerDiggableUnlocked(b *BunkerCoreState) int {
	if b == nil {
		return 0
	}
	n := 0
	for _, f := range BunkerFloorCatalog {
		if f.ID == "surface" || f.IsModelHub {
			continue
		}
		if fl := b.Floors[f.ID]; fl != nil && fl.Unlocked {
			n++
		}
	}
	return n
}

func computeStarshipView(raw *StarshipCoreState, bunker *BunkerCoreState, metrics BunkerMetricsView, gamePoints int64, now time.Time) StarshipView {
	nowMs := now.UnixMilli()
	st := normalizeStarshipCoreState(raw, nowMs)
	curUG := countBunkerDiggableUnlocked(bunker)
	era := 1
	if bunker != nil && bunker.Era > 1 {
		era = bunker.Era
	}
	reqMet := curUG >= StarshipUnlockMinUnderground || era >= 2
	canLaunch := !st.Launched && reqMet && gamePoints >= StarshipLaunchCost
	unlockHint := fmt.Sprintf("掘通地堡 %d 层（或纪元 II）并投入 %d 积分即可启航", StarshipUnlockMinUnderground, StarshipLaunchCost)
	if reqMet && !st.Launched {
		unlockHint = fmt.Sprintf("条件已满足 · 投入 %d 积分启航独立星舰基地", StarshipLaunchCost)
	}

	deckLv := func(id string) int {
		if d := st.Decks[id]; d != nil && d.Unlocked {
			return d.Level
		}
		return 0
	}
	bridgeLv := deckLv("bridge")
	warpLv := deckLv("warp_core")
	obsLv := deckLv("observatory")
	cargoLv := deckLv("cargo_bay")
	hydroLv := deckLv("hydroponics")

	// 6-Room Officer Seats (1-to-1 with S1-S6 decks)
	seats := make([]StarshipSeatView, 0, StarshipSeatCount)
	seatedCount := 0
	captainYieldPct := 0
	navigatorSpeedPct := 0
	engineerShipPct := 0
	engineerBunkerPct := 0
	commsVoyagePct := 0
	quartermasterShipPct := 0
	quartermasterOfflineH := 0.0
	botanistShipPct := 0
	botanistBunkerPct := 0
	for i, sdef := range StarshipSeatCatalog {
		vid := st.Seats[i]
		sv := StarshipSeatView{StarshipSeatDef: sdef}
		if vid != "" {
			if vdef, ok := starshipVIPByID(vid); ok {
				seatedCount++
				aff := 0
				met := false
				if bunker != nil {
					aff = bunker.VIPAffinity[vid]
					met = bunker.VIPsMet[vid] > 0
				}
				tier := starshipAffinityTier(aff)
				sv.VipID = vdef.ID
				sv.VipName = vdef.Name
				sv.VipTitle = vdef.Title
				sv.AccentColor = vdef.AccentColor
				sv.Met = met
				sv.Affinity = aff
				sv.AffinityTier = tier
				switch sdef.ID {
				case "captain":
					captainYieldPct = 12 + tier*2
					sv.EffectText = fmt.Sprintf("全舰产速 +%d%%", captainYieldPct)
				case "navigator":
					navigatorSpeedPct = 10 + tier*2
					sv.EffectText = fmt.Sprintf("航线耗时 -%d%%", navigatorSpeedPct)
				case "engineer":
					engineerShipPct = 8 + tier*2
					engineerBunkerPct = 5 + tier
					sv.EffectText = fmt.Sprintf("星舰 +%d%% · 反哺地堡 +%d%%", engineerShipPct, engineerBunkerPct)
				case "comms":
					commsVoyagePct = 12 + tier*3
					sv.EffectText = fmt.Sprintf("航线积分 +%d%%", commsVoyagePct)
				case "quartermaster":
					quartermasterShipPct = 8 + tier*2
					quartermasterOfflineH = 2.0 + float64(tier)*0.5
					sv.EffectText = fmt.Sprintf("星舰 +%d%% · 蓄能 +%.1fh", quartermasterShipPct, quartermasterOfflineH)
				case "botanist":
					botanistShipPct = 6 + tier*2
					botanistBunkerPct = 4 + tier
					sv.EffectText = fmt.Sprintf("星舰 +%d%% · 反哺地堡 +%d%%", botanistShipPct, botanistBunkerPct)
				}
			}
		}
		seats = append(seats, sv)
	}

	fullCrewSynergy := seatedCount == StarshipSeatCount
	squadSynergy := seatedCount >= 4 && !fullCrewSynergy
	hydroSynergyBonus := 0
	if seatedCount > 0 && hydroLv > 0 {
		hydroSynergyBonus = seatedCount * hydroLv * 2
	}
	bonusPct := bridgeLv*3 + captainYieldPct + engineerShipPct + quartermasterShipPct + botanistShipPct + hydroSynergyBonus
	if fullCrewSynergy {
		bonusPct += StarshipFullCrewBonusYieldPct
	} else if squadSynergy {
		bonusPct += StarshipSquadCrewBonusYieldPct
	}
	// Observatory links live Sub2API Overclock multiplier cleanly into Starship yield
	ocMult := 1.0
	if obsLv > 0 && metrics.Overclock.TotalMultiplier > 1.0 {
		ocMult = 1.0 + (metrics.Overclock.TotalMultiplier-1.0)*math.Min(1.0, 0.4+float64(obsLv)*0.06)
	}

	decks := make([]StarshipDeckView, 0, len(StarshipDeckCatalog))
	var baseYield int64
	unlockedCount := 0
	totalLv := 0
	for _, ddef := range StarshipDeckCatalog {
		ds := st.Decks[ddef.ID]
		unlocked := ds != nil && ds.Unlocked
		lv := 0
		if unlocked {
			lv = ds.Level
			unlockedCount++
			totalLv += lv
		}
		deckBase := int64(lv) * ddef.YieldPerLevel
		baseYield += deckBase
		eff := int64(math.Round(float64(deckBase) * (1.0 + float64(bonusPct)/100.0) * ocMult))
		var nextCost *int64
		if unlocked {
			nextCost = starshipDeckUpgradeCost(ddef, lv)
		}
		decks = append(decks, StarshipDeckView{
			StarshipDeckDef: ddef,
			Unlocked:        unlocked,
			Level:           lv,
			NextUpgradeCost: nextCost,
			EffectiveYield:  eff,
		})
	}

	hourlyYield := int64(math.Round(float64(baseYield) * (1.0 + float64(bonusPct)/100.0) * ocMult))
	if !st.Launched {
		hourlyYield = 0
	}
	offlineCap := StarshipBaseOfflineHours + float64(cargoLv)*1.5 + quartermasterOfflineH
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

	// Routes
	durMult := math.Max(0.45, 1.0-float64(warpLv)*0.03-float64(navigatorSpeedPct)/100.0)
	voyagePtsPct := obsLv*4 + commsVoyagePct
	if fullCrewSynergy {
		voyagePtsPct += StarshipFullCrewVoyagePct
	} else if squadSynergy {
		voyagePtsPct += StarshipSquadCrewVoyagePct
	}
	routes := make([]StarshipRouteView, 0, len(StarshipRouteCatalog))
	for _, rdef := range StarshipRouteCatalog {
		effDur := maxInt(60, int(math.Round(float64(rdef.DurationSec)*durMult)))
		effPts := int64(math.Round(float64(rdef.BasePoints) * (1.0 + float64(voyagePtsPct)/100.0)))
		deckReady := st.Launched && deckLv(rdef.RequiredDeckID) > 0
		seatsReady := seatedCount >= rdef.RequiredSeats
		lockReason := ""
		if !st.Launched {
			lockReason = "需先启航星舰"
		} else if !deckReady {
			if dd, ok := starshipDeckDefByID(rdef.RequiredDeckID); ok {
				lockReason = fmt.Sprintf("需先解锁 %s %s", dd.Code, dd.Name)
			}
		} else if !seatsReady {
			lockReason = fmt.Sprintf("需至少驻舰 %d 名天团成员", rdef.RequiredSeats)
		}
		routes = append(routes, StarshipRouteView{
			StarshipRouteDef:     rdef,
			EffectiveDurationSec: effDur,
			EffectivePoints:      effPts,
			Unlocked:             deckReady && seatsReady,
			LockReason:           lockReason,
		})
	}

	var activeVoyage *StarshipActiveVoyageView
	if st.Launched && st.ActiveVoyage != nil {
		av := st.ActiveVoyage
		routeName := av.RouteID
		if rd, ok := starshipRouteDefByID(av.RouteID); ok {
			routeName = rd.Name
		}
		remMs := av.EndsAt - nowMs
		if remMs < 0 {
			remMs = 0
		}
		totalMs := av.EndsAt - av.StartedAt
		pct := 100
		if totalMs > 0 {
			pct = int(math.Round(float64(nowMs-av.StartedAt) * 100.0 / float64(totalMs)))
			if pct < 0 {
				pct = 0
			}
			if pct > 100 {
				pct = 100
			}
		}
		activeVoyage = &StarshipActiveVoyageView{
			ID:           av.ID,
			RouteID:      av.RouteID,
			RouteName:    routeName,
			StartedAt:    av.StartedAt,
			EndsAt:       av.EndsAt,
			RemainingSec: int(math.Ceil(float64(remMs) / 1000.0)),
			ProgressPct:  pct,
			Ready:        remMs <= 0,
		}
	}

	return StarshipView{
		Launched:              st.Launched,
		CanLaunch:             canLaunch,
		LaunchCost:            StarshipLaunchCost,
		ReqUnderground:        StarshipUnlockMinUnderground,
		CurUnderground:        curUG,
		UnlockHint:            unlockHint,
		Decks:                 decks,
		UnlockedDeckCount:     unlockedCount,
		TotalDecks:            len(StarshipDeckCatalog),
		TotalDeckLevel:        totalLv,
		Seats:                 seats,
		SeatedCount:           seatedCount,
		FullCrewSynergyActive: fullCrewSynergy,
		BunkerSynergyBonusPct: engineerBunkerPct + botanistBunkerPct,
		BaseHourlyYield:       baseYield,
		HourlyYield:           hourlyYield,
		BonusPct:              bonusPct,
		OfflineCapHours:       offlineCap,
		PendingCollect:        pending,
		Routes:                routes,
		ActiveVoyage:          activeVoyage,
		VoyagesCompleted:      st.VoyagesCompleted,
		TotalStarshipPoints:   st.TotalStarshipPoints,
	}
}

// Authoritative Starship action endpoints on *UsageService.

func (s *UsageService) StarshipLaunch(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if st.Launched {
			return bunkerBadRequest("starship_already_launched", "独立星舰已启航，无需重复建造")
		}
		curUG := countBunkerDiggableUnlocked(rec.Blob.Bunker)
		if curUG < StarshipUnlockMinUnderground && rec.Blob.Bunker.Era < 2 {
			return bunkerBadRequest("starship_locked", fmt.Sprintf("需先掘通至少 %d 层地堡或飞升至纪元 II", StarshipUnlockMinUnderground))
		}
		if rec.GamePoints < StarshipLaunchCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，星舰启航需 %d 积分", StarshipLaunchCost))
		}
		rec.GamePoints -= StarshipLaunchCost
		st.Launched = true
		st.LaunchedAt = nowMs
		st.LastCollectAt = nowMs
		for _, starter := range []string{"bridge", "warp_core"} {
			st.Decks[starter] = &StarshipDeckSave{Unlocked: true, Level: 1}
		}
		// Auto-seat up to 2 already-met VIPs (or Chief Advisor) so the bridge feels immediately alive
		if adv := rec.Blob.Bunker.AdvisorVIPID; adv != "" {
			st.Seats[0] = adv
		}
		rec.Blob.Starship = st
		bunkerAddSeasonXP(rec, 80)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"launched":   true,
			"cost":       StarshipLaunchCost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipUnlockDeck(ctx context.Context, actor BunkerActor, deckID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	ddef, ok := starshipDeckDefByID(strings.TrimSpace(deckID))
	if !ok {
		return nil, bunkerBadRequest("invalid_deck", "无效的星舰舱室")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("starship_not_launched", "请先启航建造星舰")
		}
		cur := st.Decks[ddef.ID]
		if cur != nil && cur.Unlocked {
			return bunkerBadRequest("deck_already_unlocked", "该舱室已启用")
		}
		if rec.GamePoints < ddef.UnlockCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，开启 %s 需 %d 积分", ddef.Name, ddef.UnlockCost))
		}
		rec.GamePoints -= ddef.UnlockCost
		st.Decks[ddef.ID] = &StarshipDeckSave{Unlocked: true, Level: 1}
		rec.Blob.Starship = st
		bunkerAddSeasonXP(rec, 35)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"deckId":     ddef.ID,
			"cost":       ddef.UnlockCost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipUpgradeDeck(ctx context.Context, actor BunkerActor, deckID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	ddef, ok := starshipDeckDefByID(strings.TrimSpace(deckID))
	if !ok {
		return nil, bunkerBadRequest("invalid_deck", "无效的星舰舱室")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("starship_not_launched", "请先启航建造星舰")
		}
		cur := st.Decks[ddef.ID]
		if cur == nil || !cur.Unlocked {
			return bunkerBadRequest("deck_locked", "请先启用该星舰舱室")
		}
		nextCost := starshipDeckUpgradeCost(ddef, cur.Level)
		if nextCost == nil {
			return bunkerBadRequest("deck_max_level", "该舱室已升至满级")
		}
		if rec.GamePoints < *nextCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，升级 %s 需 %d 积分", ddef.Name, *nextCost))
		}
		rec.GamePoints -= *nextCost
		cur.Level++
		rec.Blob.Starship = st
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"deckId":     ddef.ID,
			"level":      cur.Level,
			"cost":       *nextCost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipAssignSeat(ctx context.Context, actor BunkerActor, seatIndex int, vipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	if seatIndex < 0 || seatIndex >= StarshipSeatCount {
		return nil, bunkerBadRequest("invalid_seat", fmt.Sprintf("驻舰席位编号必须在 0~%d 之间", StarshipSeatCount-1))
	}
	vipID = strings.TrimSpace(vipID)
	if vipID != "" {
		if _, ok := starshipVIPByID(vipID); !ok {
			return nil, bunkerBadRequest("invalid_vip", "无效的 AI 天团角色")
		}
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("starship_not_launched", "请先启航建造星舰")
		}
		// Ensure mutual exclusivity across the 4 seats
		if vipID != "" {
			for i := range st.Seats {
				if st.Seats[i] == vipID {
					st.Seats[i] = ""
				}
			}
		}
		st.Seats[seatIndex] = vipID
		rec.Blob.Starship = st
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"seatIndex":  seatIndex,
			"vipId":      vipID,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipCollectYield(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("starship_not_launched", "请先启航建造星舰")
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		sv := computeStarshipView(st, rec.Blob.Bunker, metrics, rec.GamePoints, now)
		collected := sv.PendingCollect
		if collected > 0 {
			bunkerAddPoints(rec, collected)
			bunkerAddSeasonXP(rec, 20)
			st.TotalStarshipPoints += collected
			st.LastCollectAt = nowMs
			rec.Blob.Starship = st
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
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipStartVoyage(ctx context.Context, actor BunkerActor, routeID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	rdef, ok := starshipRouteDefByID(strings.TrimSpace(routeID))
	if !ok {
		return nil, bunkerBadRequest("invalid_route", "无效的星际航线")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched {
			return bunkerBadRequest("starship_not_launched", "请先启航建造星舰")
		}
		if st.ActiveVoyage != nil {
			return bunkerBadRequest("voyage_in_progress", "当前星舰正在巡航中，请待返航领取后再出发")
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		sv := computeStarshipView(st, rec.Blob.Bunker, metrics, rec.GamePoints, now)
		var matched *StarshipRouteView
		for i := range sv.Routes {
			if sv.Routes[i].ID == rdef.ID {
				matched = &sv.Routes[i]
				break
			}
		}
		if matched == nil || !matched.Unlocked {
			reason := "航线条件未满足"
			if matched != nil && matched.LockReason != "" {
				reason = matched.LockReason
			}
			return bunkerBadRequest("route_locked", reason)
		}
		st.ActiveVoyage = &StarshipVoyageSave{
			ID:        fmt.Sprintf("voy_%d", nowMs),
			RouteID:   rdef.ID,
			StartedAt: nowMs,
			EndsAt:    nowMs + int64(matched.EffectiveDurationSec)*1000,
		}
		rec.Blob.Starship = st
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"routeId":    rdef.ID,
			"endsAt":     st.ActiveVoyage.EndsAt,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) StarshipClaimVoyage(ctx context.Context, actor BunkerActor) (map[string]any, error) {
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
		st := normalizeStarshipCoreState(rec.Blob.Starship, nowMs)
		if !st.Launched || st.ActiveVoyage == nil {
			return bunkerBadRequest("no_active_voyage", "当前没有可领取的星际航线")
		}
		if nowMs < st.ActiveVoyage.EndsAt {
			return bunkerBadRequest("voyage_not_ready", "星舰尚未返航，请稍后再领取")
		}
		rdef, ok := starshipRouteDefByID(st.ActiveVoyage.RouteID)
		if !ok {
			st.ActiveVoyage = nil
			rec.Blob.Starship = st
			_ = saveBunkerProfileTx(ctx, db, rec, now)
			return bunkerBadRequest("invalid_route", "航线数据异常已重置")
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		sv := computeStarshipView(st, rec.Blob.Bunker, metrics, rec.GamePoints, now)
		pts := rdef.BasePoints
		for _, rv := range sv.Routes {
			if rv.ID == rdef.ID {
				pts = rv.EffectivePoints
				break
			}
		}
		commsDropBonus := 0.0
		if st.Seats[3] != "" {
			commsDropBonus = 0.06
		}
		tickets := 0
		if rdef.TicketChance >= 1.0 || randv2.Float64() < rdef.TicketChance+commsDropBonus {
			tickets = 1
		}
		shards := 0
		shardCrewName := ""
		if randv2.Float64() < rdef.ShardChance+commsDropBonus {
			shards = 1
			shardCrewName = bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
		}
		starCores := 0
		if rdef.StarCoreChance > 0 && randv2.Float64() < rdef.StarCoreChance {
			starCores = 1
			rec.Blob.Bunker.StarCores++
			rec.Blob.Bunker.TotalStarCoresEarned++
		}
		bunkerAddPoints(rec, pts)
		if tickets > 0 {
			rec.Blob.Bunker.Gacha.Tickets += tickets
		}
		bunkerAddSeasonXP(rec, 45)
		st.TotalStarshipPoints += pts
		st.VoyagesCompleted++
		st.ActiveVoyage = nil
		rec.Blob.Starship = st
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"points":        pts,
			"tickets":       tickets,
			"shards":        shards,
			"shardCrewName": shardCrewName,
			"starCores":     starCores,
			"balance":       rec.GamePoints,
			"engagement":    view,
		}
		return nil
	})
	return out, err
}
