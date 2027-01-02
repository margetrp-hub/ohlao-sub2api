package service

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestMapModelToSquadVIP(t *testing.T) {
	cases := []struct {
		model  string
		vipID  string
		family string
	}{
		{"claude-sonnet-4-5", "cmei", "Claude"},
		{"gemini-2.5-pro", "gmei", "Gemini"},
		{"deepseek-r1", "dafeiyu", "DeepSeek"},
		{"gpt-5-codex", "hajimi", "OpenAI GPT"},
		{"o3-mini", "hajimi", "OpenAI GPT"},
		{"kimi-k2", "kmei", "Kimi / Qwen"},
		{"qwen3-coder", "kmei", "Kimi / Qwen"},
		{"doubao-seed-1.6", "doubao", "豆包"},
		{"minimax-m2", "xiaoman", "MiniMax"},
		{"grok-4", "luna-lab", "Grok / Llama"},
		{"unknown-custom-model", "", ""},
	}
	for _, tc := range cases {
		vip, fam := MapModelToSquadVIP(tc.model)
		require.Equal(t, tc.vipID, vip, "model=%s", tc.model)
		require.Equal(t, tc.family, fam, "model=%s", tc.model)
	}
}

func TestComputeBunkerMetrics_DefaultAndSynergies(t *testing.T) {
	now := time.Date(2026, 12, 21, 7, 0, 0, 0, time.UTC) // 15:00 Asia/Shanghai (not night owl)
	raw := defaultBunkerCoreState(now.UnixMilli())
	metrics, bonuses := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		WonderProgress:      3000,
		MyWonderContributed: 200,
	})

	require.Equal(t, 4, metrics.UnlockedCount) // surface, m1, b1, b2
	require.Equal(t, len(BunkerFloorCatalog), metrics.TotalFloors)
	require.Equal(t, 4, metrics.TotalLevel)
	require.Equal(t, "B2", metrics.DeepestCode)
	require.Equal(t, 370, metrics.Prosperity) // 4*40 + 4*35 + 2*25 + 1*20
	require.Equal(t, 8.0, metrics.OfflineCapHours)
	require.False(t, metrics.NightOwlActive)
	require.Equal(t, 3, metrics.Wonder.GlobalYieldPct)
	require.True(t, metrics.Wonder.Tiers[0].Claimable)
	require.Greater(t, metrics.HourlyYield, metrics.BaseHourlyYield)
	require.Equal(t, 30, bonuses.SSRPityCap)
	require.Equal(t, BunkerGachaSRPityCap, metrics.Gacha.PitySrCap)
	require.Equal(t, BunkerGachaSSRPityCap, metrics.Gacha.PitySsrCap)
	require.Equal(t, int64(BunkerGachaFiftyCost), metrics.Gacha.FiftyCost)
	require.Equal(t, int64(BunkerGachaHundredCost), metrics.Gacha.HundredCost)
	require.Equal(t, BunkerVIPMaxBatchInvite, metrics.Rules.VIPMaxBatchInvite)
	require.Equal(t, int64(500_000), metrics.TokenAirdrop.TokensPerCrate)
	require.Equal(t, BunkerSiteMilestoneB10Points, metrics.Rules.SiteMilestoneB10Points)

	// Night owl window (02:00 Asia/Shanghai = 18:00 UTC previous day)
	nightNow := time.Date(2026, 12, 20, 18, 0, 0, 0, time.UTC)
	nightMetrics, _ := computeBunkerMetrics(raw, nightNow, bunkerShanghaiWeekKey(nightNow), bunkerExtraCtx{})
	require.True(t, nightMetrics.NightOwlActive)
	require.Greater(t, nightMetrics.RawBonusPct, metrics.RawBonusPct)

	// Verify 2pc cryo chip set + crew duo synergy + advisor passives
	raw.Floors["b2"].Level = 7 // unlocks 3 slots
	raw.Floors["b2"].Chips = []string{"copper_turbo", "cryo_matrix"}
	raw.Chips["cryo_matrix"] = &BunkerChipSave{Count: 1, Level: 2}
	raw.Crew["cryo_chen"] = &BunkerCrewSave{Stars: 2, Shards: 0, AssignedFloor: "b2"}
	raw.AdvisorVIPID = "hajimi"
	raw.VIPAffinity["hajimi"] = 250
	raw.Relics["relic_crit"] = 2
	raw.Relics["relic_drill"] = 3
	raw.Tech["drilling"] = 4

	synergyMetrics, synBonuses := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.Equal(t, "hajimi", synergyMetrics.AdvisorVIPID)
	require.Equal(t, 24, synBonuses.SSRPityCap)
	require.Equal(t, BunkerGachaHajimiSSRPityCap, synergyMetrics.Gacha.PitySsrCap)
	require.Equal(t, 9, synBonuses.CritChancePct) // 2*2 + 5 (cryo 2pc)
	require.True(t, synergyMetrics.ChipSets[0].Tier2Active)
	require.True(t, synergyMetrics.Synergies[0].Active)
	require.Equal(t, "b2", synergyMetrics.Synergies[0].ActiveFloor)
	// Shared synergy resonance: cryo_chen (B5 specialty) gets full resonance when paired with wrench_qiang on B2!
	for _, c := range synergyMetrics.Crew {
		if c.ID == "cryo_chen" {
			require.True(t, c.Resonating)
		}
	}
	require.InDelta(t, 0.11, synBonuses.DrillingDiscount, 1e-6) // 4*0.02 + 3*0.01

	// Global chip duplicate anti-explosion check: equipping singularity_amp & quantum_core on multiple floors
	// must NOT stack their global overclock/globalPct bonuses per floor!
	raw.Chips["singularity_amp"] = &BunkerChipSave{Count: 5, Level: 5}
	raw.Chips["quantum_core"] = &BunkerChipSave{Count: 5, Level: 5}
	raw.Floors["b1"].Level = 7
	raw.Floors["b1"].Chips = []string{"singularity_amp", "quantum_core"}
	raw.Floors["b2"].Chips = []string{"singularity_amp", "quantum_core"}
	dupM, dupB := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.LessOrEqual(t, dupB.OverclockChipBonus, 0.15)
	require.LessOrEqual(t, dupM.OverclockChipBonus, 0.15)
	require.LessOrEqual(t, dupB.VIPBonusPct, 100)
}

func TestBunkerAntiInflationStrictAscensionOverclockAndEndgame(t *testing.T) {
	now := time.Date(2026, 12, 30, 6, 0, 0, 0, time.UTC)
	raw := defaultBunkerCoreState(now.UnixMilli())

	// 1. Real server-side token overclock actually boosts HourlyYield & PendingCollect.
	baseM, _ := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		PersonalWeeklyTokens:   0,
		PersonalLifetimeTokens: 0,
	})
	ocM, _ := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		PersonalWeeklyTokens:   50_000_000, // 1.18x tier
		PersonalLifetimeTokens: 2_200_000,  // >= 2 welcome crates (capped at 2)
	})
	require.InDelta(t, 1.0, baseM.Overclock.TotalMultiplier, 1e-6)
	require.InDelta(t, 1.18, ocM.Overclock.TotalMultiplier, 1e-6)
	require.Greater(t, ocM.HourlyYield, baseM.HourlyYield)
	require.Greater(t, ocM.PendingCollect, baseM.PendingCollect)
	require.Equal(t, 2, ocM.TokenAirdrop.ClaimableCrates)
	require.True(t, ocM.TokenAirdrop.Ready)

	// 2. Strict ascension gate & Era-gated B11-B15 strata:
	// In Era 1, B11-B15 MUST stay EraLocked even if mutated in raw state, and B10 Lv.5 MUST NOT allow ascension!
	for _, f := range BunkerFloorCatalog {
		raw.Floors[f.ID] = &BunkerFloorSave{Unlocked: true, Level: 5, Chips: []string{}}
	}
	midM, _ := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.False(t, midM.Prestige.CanAscend, "must not ascend when B10 is only Lv.5 and total underground level < 70")
	require.False(t, midM.CoreOverdrive.Unlocked, "core overdrive requires B10 Lv.10")
	require.Equal(t, "B10", midM.Prestige.ReqCapstoneCode)
	require.Equal(t, 10, midM.Prestige.ReqUnderground)
	require.Equal(t, []string{"B11 光子超导阵列", "B12 反物质引力井"}, midM.Prestige.NextEraNewFloors)
	for _, fl := range midM.Floors {
		if fl.ID == "b11" || fl.ID == "b12" || fl.ID == "b15" {
			require.True(t, fl.EraLocked, "floor %s must be EraLocked in Era 1", fl.ID)
			require.False(t, fl.Unlocked, "floor %s must not be unlocked in Era 1", fl.ID)
		}
	}

	// 3. Maxing B10 to Lv.10 unlocks Core Overdrive, and meeting all 4 criteria unlocks Ascension.
	for _, f := range BunkerFloorCatalog {
		lv := 7
		if f.ID == "b10" {
			lv = 10
		}
		raw.Floors[f.ID] = &BunkerFloorSave{Unlocked: true, Level: lv, Chips: []string{}}
	}
	for _, c := range BunkerCrewCatalog {
		raw.Crew[c.ID] = &BunkerCrewSave{Stars: 3, Shards: 0}
	}
	fullM, _ := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.True(t, fullM.CoreOverdrive.Unlocked)
	require.Equal(t, 10, fullM.Prestige.CurB10Level)
	require.Equal(t, 73, fullM.Prestige.CurTotalUndergroundLevel)
	require.True(t, fullM.Prestige.CanAscend)

	// 4. Era 2 unlocks B11 & B12 (raising capstone to B12 Lv.15), keeps B13-B15 locked, and applies compressed cost scaling + strict soft-cap.
	raw.Era = 2
	raw.StarCores = 100
	raw.Relics["relic_singularity"] = 20 // +80% plus starCore +60% pushes rawBonusPct > 100% so soft-cap engages
	era2M, era2B := computeBunkerMetrics(raw, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.InDelta(t, 1.45, era2B.EraCostMult, 1e-6)
	require.LessOrEqual(t, bunkerStarCoreBonusPct(100), 60)
	require.Greater(t, era2M.RawBonusPct, 60)
	require.Less(t, era2M.EffectiveBonusPct, era2M.RawBonusPct)
	require.LessOrEqual(t, era2M.EffectiveBonusPct, 160)

	// 4a. Verify bounded convex post-Lv.10 & Core Overdrive compression (no multi-billion explosion!)
	b15Def, _, _ := bunkerFindFloor("b15")
	require.Less(t, bunkerFloorUpgradeCostForLevel(b15Def, 34), int64(7_000_000))
	require.Less(t, bunkerCoreOverdriveCost(50), int64(500_000))

	// 4a-bis. Verify one-time EconomyVersion v3 save squish compresses inflated legacy hoards cleanly & idempotently!
	whale := &BunkerUserRecord{
		ActorKey:   "u:999",
		GamePoints: 5_000_000,
		Blob: &BunkerUserBlob{
			Bunker: &BunkerCoreState{
				EconomyVersion:       2,
				StarCores:            1121,
				TotalStarCoresEarned: 1200,
				VIPInvites:           674,
				Gacha:                BunkerGachaSave{Tickets: 800},
				Stats:                BunkerStatsSave{LifetimePoints: 356_000_000},
				Chips:                map[string]*BunkerChipSave{"copper_turbo": {Count: 999, Level: 5}},
				Crew:                 map[string]*BunkerCrewSave{"wrench_qiang": {Stars: 5, Shards: 500}},
			},
		},
	}
	require.True(t, squishLegacyBunkerRecord(whale))
	require.Equal(t, BunkerEconomyVersion, whale.Blob.Bunker.EconomyVersion)
	require.Equal(t, int64(40000), whale.GamePoints)
	require.Equal(t, 40, whale.Blob.Bunker.StarCores)
	require.Equal(t, 60, whale.Blob.Bunker.Gacha.Tickets)
	require.Equal(t, 40, whale.Blob.Bunker.VIPInvites)
	require.Equal(t, 50, whale.Blob.Bunker.Chips["copper_turbo"].Count)
	require.Equal(t, 50, whale.Blob.Bunker.Crew["wrench_qiang"].Shards)
	// Running squish a second time MUST be a no-op (idempotent!)
	require.False(t, squishLegacyBunkerRecord(whale))
	require.Equal(t, int64(40000), whale.GamePoints)
	require.Equal(t, "B12", era2M.Prestige.ReqCapstoneCode)
	require.Equal(t, 12, era2M.Prestige.ReqUnderground)
	require.Equal(t, 15, era2M.Prestige.ReqCapstoneLevel)
	require.Equal(t, []string{"B13 曲率空间算力穹顶"}, era2M.Prestige.NextEraNewFloors)
	require.False(t, era2M.Prestige.CanAscend, "Era 2 requires B12 Lv.15 and 126 underground levels")
	for _, fl := range era2M.Floors {
		if fl.ID == "b11" || fl.ID == "b12" {
			require.False(t, fl.EraLocked, "floor %s must open in Era 2", fl.ID)
		}
		if fl.ID == "b13" || fl.ID == "b14" || fl.ID == "b15" {
			require.True(t, fl.EraLocked, "floor %s must remain EraLocked in Era 2", fl.ID)
		}
	}

	// 4b. Active Sub2API Models map to matching AI Squad characters and boost M1 Live Coding Floor yield!
	cmeiDef, cmeiFam := ResolveModelSquadVIP("claude-sonnet-4-5")
	require.Equal(t, "cmei", cmeiDef.ID)
	require.Equal(t, "Claude", cmeiFam)
	customDef, _ := ResolveModelSquadVIP("my-custom-vllm")
	require.Equal(t, "xiaoman", customDef.ID)
	m1Base := defaultBunkerCoreState(now.UnixMilli())
	m1NoModels, _ := computeBunkerMetrics(m1Base, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	m1WithModels, _ := computeBunkerMetrics(m1Base, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		ActiveModels: []BunkerActiveModel{
			{Model: "claude-sonnet-4-5", DisplayName: "claude-sonnet-4-5", VIPID: "cmei", VIPName: "C 妹", SpriteIndex: 1, AccentColor: "#c97b63", ActiveNow: true},
			{Model: "gpt-5-codex", DisplayName: "gpt-5-codex", VIPID: "hajimi", VIPName: "哈吉米", SpriteIndex: 0, AccentColor: "#ff70a6", ActiveNow: true},
			{Model: "gemini-2.5-pro", DisplayName: "gemini-2.5-pro", VIPID: "gmei", VIPName: "G 妹", SpriteIndex: 2, AccentColor: "#5b8def", ActiveNow: false},
		},
	})
	require.Equal(t, 25, m1WithModels.ModelHubBonusPct) // 3*5 + 2*5
	require.Len(t, m1WithModels.ActiveModels, 3)
	require.Greater(t, m1WithModels.Floors[1].EffectiveYield, m1NoModels.Floors[1].EffectiveYield)

	// 4b-2. Strict 1-character-per-VIP deduplication: 3 GPT + 2 Grok variants merge into 2 unique characters (hajimi + luna-lab).
	m1MultiSameVIP, _ := computeBunkerMetrics(m1Base, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		ActiveModels: []BunkerActiveModel{
			{Model: "gpt-6.2-sol", DisplayName: "gpt-6.2-sol", VIPID: "hajimi", VIPName: "哈吉米", Tokens24h: 1000, Tokens7d: 5000, Requests24h: 10, ActiveNow: true, StatusText: "热敲中"},
			{Model: "gpt-6.3-astra", DisplayName: "gpt-6.3-astra", VIPID: "hajimi", VIPName: "哈吉米", Tokens24h: 600, Tokens7d: 2000, Requests24h: 5, ActiveNow: false, StatusText: "本周在岗"},
			{Model: "gpt-6.1-sol", DisplayName: "gpt-6.1-sol", VIPID: "hajimi", VIPName: "哈吉米", Tokens24h: 200, Tokens7d: 1000, Requests24h: 2, ActiveNow: false, StatusText: "本周在岗"},
			{Model: "grok-4.7-build-01", DisplayName: "grok-4.7-build-01", VIPID: "luna-lab", VIPName: "红后", Tokens24h: 400, Tokens7d: 1500, Requests24h: 4, ActiveNow: false, StatusText: "今日活跃"},
			{Model: "grok-4.6", DisplayName: "grok-4.6", VIPID: "luna-lab", VIPName: "红后", Tokens24h: 100, Tokens7d: 900, Requests24h: 1, ActiveNow: false, StatusText: "本周在岗"},
		},
	})
	require.Len(t, m1MultiSameVIP.ActiveModels, 2)
	require.Equal(t, "hajimi", m1MultiSameVIP.ActiveModels[0].VIPID)
	require.Equal(t, 3, m1MultiSameVIP.ActiveModels[0].ModelCount)
	require.Equal(t, int64(1800), m1MultiSameVIP.ActiveModels[0].Tokens24h)
	require.Equal(t, int64(8000), m1MultiSameVIP.ActiveModels[0].Tokens7d)
	require.Contains(t, m1MultiSameVIP.ActiveModels[0].DisplayName, "+2")
	require.Equal(t, "luna-lab", m1MultiSameVIP.ActiveModels[1].VIPID)
	require.Equal(t, 2, m1MultiSameVIP.ActiveModels[1].ModelCount)
	require.Equal(t, int64(500), m1MultiSameVIP.ActiveModels[1].Tokens24h)
	require.Contains(t, m1MultiSameVIP.ActiveModels[1].DisplayName, "+1")

	// 4c. Gacha 50-pull batch spec (100 normalizes cleanly to 50 under v2.0 ticket-only cap) and reward aggregation.
	c50, u50, _ := bunkerGachaBatchSpec(50)
	c100, u100, _ := bunkerGachaBatchSpec(100)
	require.Equal(t, 50, c50)
	require.Equal(t, int64(104), u50)
	require.Equal(t, 50, c100)
	require.Equal(t, int64(104), u100)
	grp, sum := bunkerAggregateGachaRewards([]BunkerGachaRewardItem{
		{Kind: "chip", ID: "copper_turbo", Name: "铜管", Rarity: "R"},
		{Kind: "chip", ID: "copper_turbo", Name: "铜管", Rarity: "R"},
		{Kind: "chip", ID: "gold_prism", Name: "黄金", Rarity: "SSR", IsNew: true},
	})
	require.Equal(t, 3, sum.TotalCount)
	require.Equal(t, 1, sum.SSRCount)
	require.Equal(t, 2, sum.RCount)
	require.Equal(t, 1, sum.NewCount)
	require.Len(t, grp, 2)
	require.Equal(t, "SSR", grp[0].Rarity)
	require.Equal(t, 2, grp[1].Count)

	// 5. All 8 alchemy pills are deterministically reachable across the 18 knob combos.
	seen := map[string]bool{}
	for _, temp := range []string{"strict", "balanced", "wild"} {
		for _, ctxMode := range []string{"32k", "128k", "2m"} {
			for _, batch := range []string{"steady", "overclock"} {
				p, highSota := bunkerAlchemyPrimaryFormula(temp, ctxMode, batch)
				seen[p] = true
				if highSota {
					seen["pill_sota"] = true
				}
			}
		}
	}
	require.Len(t, seen, len(BunkerAlchemyRecipeCatalog))

	// 6. Stress drill grading table scales cleanly from B (1.15x) to SSS (1.60x).
	require.Equal(t, "B", bunkerStressGradeForScore(120).Grade)
	require.Equal(t, "A", bunkerStressGradeForScore(350).Grade)
	require.Equal(t, "S", bunkerStressGradeForScore(720).Grade)
	require.Equal(t, "SS", bunkerStressGradeForScore(1180).Grade)
	require.Equal(t, "SSS", bunkerStressGradeForScore(1650).Grade)
	require.InDelta(t, 1.60, bunkerStressGradeForScore(1650).FeverMult, 1e-6)
}

func TestBunkerLegacyEngagementJSONParseAndMasking(t *testing.T) {
	legacy := `{
	  "users": {
	    "u:1": {
	      "name": "admin@secret.example.com",
	      "gamePoints": 578,
	      "allTimeBest": 1200,
	      "weekKey": "2026-W52",
	      "weekBest": 900,
	      "daily": {
	        "2026-12-21": {
	          "checkin": true,
	          "kudos_give": true,
	          "kudosTarget": 232,
	          "eventsHandled": 4,
	          "neighborHelps": ["232"]
	        }
	      },
	      "unlockedDecor": ["orange_cat", "gold_trophy"],
	      "equippedDecor": {"pet": "orange_cat", "trophy": "gold_trophy"},
	      "bunker": {
	        "era": 2,
	        "starCores": 14,
	        "totalStarCoresEarned": 20,
	        "floors": {
	          "surface": {"unlocked": true, "level": 5, "chips": []},
	          "b1": {"unlocked": true, "level": 6, "chips": ["copper_turbo"]},
	          "b2": {"unlocked": true, "level": 5, "chips": ["copper_turbo"]},
	          "b3": {"unlocked": true, "level": 4, "chips": []},
	          "b4": {"unlocked": true, "level": 3, "chips": []},
	          "b5": {"unlocked": true, "level": 2, "chips": []}
	        },
	        "crew": {
	          "wrench_qiang": {"stars": 3, "shards": 1, "assignedFloor": "b2"}
	        },
	        "chips": {
	          "copper_turbo": {"count": 4, "level": 3}
	        },
	        "gacha": {"tickets": 5, "totalRolls": 12, "pitySr": 2, "pitySsr": 12}
	      }
	    }
	  },
	  "stationKudos": {"232": 1, "u:609": 1},
	  "weeklyWonder": {"weekKey": "2026-W52", "totalContributed": 200, "contributors": {"u:1": 200}}
	}`

	var snap bunkerLegacySnapshotJSON
	require.NoError(t, json.Unmarshal([]byte(legacy), &snap))
	u1, ok := snap.Users["u:1"]
	require.True(t, ok)
	require.Equal(t, int64(578), u1.GamePoints)
	require.Equal(t, bunkerFlexString("232"), u1.Daily["2026-12-21"].KudosTarget)
	require.Equal(t, 2, u1.Bunker.Era)
	require.Equal(t, 14, u1.Bunker.StarCores)
	require.Equal(t, int64(200), snap.WeeklyWonder.TotalContributed)

	// Emails must be stripped from public leaderboard display names.
	masked := sanitizeBunkerDisplayName(u1.Name, "u:1", 1)
	require.NotContains(t, masked, "@")
	require.Equal(t, "玩家 1", masked)

	// Normalized core state preserves Era 2 max level cap (10 + 5 = 15), auto-unlocks M1, and preserves floors.
	norm := normalizeBunkerCoreState(u1.Bunker, time.Now().UnixMilli())
	require.Equal(t, 2, norm.Era)
	require.Equal(t, 14, norm.StarCores)
	require.True(t, norm.Floors["m1"].Unlocked)
	require.Equal(t, 1, norm.Floors["m1"].Level)
	require.True(t, norm.Floors["b5"].Unlocked)
	require.Equal(t, 2, norm.Floors["b5"].Level)
	require.False(t, norm.Floors["b6"].Unlocked)
	require.Equal(t, 15, bunkerFloorMaxLevelForEra(10, norm.Era))
}

func TestBunkerAutoEquipChipsAndAutoAssignCrew(t *testing.T) {
	nowMs := time.Now().UnixMilli()
	core := defaultBunkerCoreState(nowMs)
	core.Floors["b1"] = &BunkerFloorSave{Unlocked: true, Level: 5}
	core.Floors["b2"] = &BunkerFloorSave{Unlocked: true, Level: 5}
	core.Floors["b3"] = &BunkerFloorSave{Unlocked: true, Level: 5}
	core.Floors["b4"] = &BunkerFloorSave{Unlocked: true, Level: 8}
	core.Chips["gold_prism"] = &BunkerChipSave{Count: 4, Level: 3}
	core.Chips["shield_429"] = &BunkerChipSave{Count: 5, Level: 3} // global-unique
	core.Chips["cryo_matrix"] = &BunkerChipSave{Count: 3, Level: 2}
	core.Chips["copper_turbo"] = &BunkerChipSave{Count: 4, Level: 2}

	// Single-floor auto-equip fills all slots on B4 cleanly
	changedOne, equippedOne := bunkerAutoEquipChipsForCore(core, "b4")
	require.Equal(t, 1, changedOne)
	require.GreaterOrEqual(t, equippedOne, 2)
	require.Len(t, core.Floors["b4"].Chips, equippedOne)

	// Whole-bunker auto-equip fills unlocked strata without duplicating global-unique chips across floors
	changedAll, equippedAll := bunkerAutoEquipChipsForCore(core, "")
	require.GreaterOrEqual(t, changedAll, 3)
	require.GreaterOrEqual(t, equippedAll, 6)
	shieldCount := 0
	for fid, f := range core.Floors {
		if fid == "surface" || !f.Unlocked {
			continue
		}
		for _, cid := range f.Chips {
			if cid == "shield_429" {
				shieldCount++
			}
		}
	}
	require.LessOrEqual(t, shieldCount, 1, "global-unique chip must be equipped at most once across bunker")

	// Auto-assign crew prioritizes Synergy pair (wrench_qiang + cryo_chen) on the same floor
	core.Crew["wrench_qiang"] = &BunkerCrewSave{Stars: 3}
	core.Crew["cryo_chen"] = &BunkerCrewSave{Stars: 3}
	core.Crew["code_xiaoma"] = &BunkerCrewSave{Stars: 2}
	assigned, synergies := bunkerAutoAssignCrewForCore(core)
	require.Equal(t, len(core.Crew), assigned)
	require.GreaterOrEqual(t, synergies, 1)
	require.NotEmpty(t, core.Crew["wrench_qiang"].AssignedFloor)
	require.Equal(t, core.Crew["wrench_qiang"].AssignedFloor, core.Crew["cryo_chen"].AssignedFloor)
}

func TestGameSnapshotGuestMode(t *testing.T) {
	r := &gameRepoStub{}
	s := NewGameService(&UsageService{usageRepo: r})
	snap, err := s.Snapshot(context.Background(), 0, "week", 10)
	require.NoError(t, err)
	require.Equal(t, int64(999), snap.TotalTokens)
	require.Len(t, snap.Users, 2)
	require.Zero(t, snap.CurrentUser.UserID)
	require.False(t, snap.CurrentUser.Listed)
	require.False(t, snap.CurrentUser.InTop)
}

func TestStarshipIndependentRealmMetricsAndCrossBaseSynergy(t *testing.T) {
	now := time.Date(2026, 12, 31, 4, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()
	bunker := defaultBunkerCoreState(nowMs)
	metrics, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	svLocked := computeStarshipView(nil, bunker, metrics, 500, now, nil)
	require.False(t, svLocked.Launched)
	require.False(t, svLocked.CanLaunch)
	require.Equal(t, 2, svLocked.CurUnderground)
	require.Equal(t, StarshipUnlockMinUnderground, svLocked.ReqUnderground)

	bunker.Floors["b3"] = &BunkerFloorSave{Unlocked: true, Level: 1}
	bunker.Floors["b4"] = &BunkerFloorSave{Unlocked: true, Level: 1}
	bunker.Floors["b5"] = &BunkerFloorSave{Unlocked: true, Level: 1}
	bunker.Floors["b6"] = &BunkerFloorSave{Unlocked: true, Level: 1}
	svReady := computeStarshipView(nil, bunker, metrics, StarshipLaunchCost, now, nil)
	require.True(t, svReady.CanLaunch)

	// Verify legacy 4-seat JSON unmarshals seamlessly into 6-seat array
	var legacySt StarshipCoreState
	require.NoError(t, json.Unmarshal([]byte(`{"launched":true,"seats":["hajimi","cmei","gmei","doubao"]}`), &legacySt))
	require.Equal(t, [6]string{"hajimi", "cmei", "gmei", "doubao", "", ""}, legacySt.Seats)

	st := normalizeStarshipCoreState(&StarshipCoreState{
		Launched:      true,
		LaunchedAt:    nowMs - 3*3600*1000,
		LastCollectAt: nowMs - 2*3600*1000,
		Seats:         [6]string{"hajimi", "cmei", "gmei", "doubao", "dafeiyu", "luna-lab"},
	}, nowMs)
	st.Decks["observatory"] = &StarshipDeckSave{Unlocked: true, Level: 2}
	st.Decks["cargo_bay"] = &StarshipDeckSave{Unlocked: true, Level: 2}
	bunker.VIPAffinity["gmei"] = 250
	bunker.VIPAffinity["luna-lab"] = 120
	crossBonus := starshipBunkerBonusPct(st, bunker)
	require.GreaterOrEqual(t, crossBonus, 11)

	mBase, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	mBuffed, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{StarshipBunkerBonusPct: crossBonus})
	require.Greater(t, mBuffed.RawBonusPct, mBase.RawBonusPct)

	sv := computeStarshipView(st, bunker, mBuffed, 400, now, nil)
	require.True(t, sv.Launched)
	require.Equal(t, 6, sv.SeatedCount)
	require.True(t, sv.FullCrewSynergyActive)
	require.Equal(t, crossBonus, sv.BunkerSynergyBonusPct)
	require.Greater(t, sv.HourlyYield, sv.BaseHourlyYield)
	require.Equal(t, 13.5, sv.OfflineCapHours) // 8 base + 3 cargo Lv.2 + 2.5 quartermaster (tier 1)
	require.Equal(t, sv.HourlyYield*2, sv.PendingCollect)
	require.True(t, sv.Routes[0].Unlocked)
	require.True(t, sv.Routes[1].Unlocked)
	require.False(t, sv.Routes[2].Unlocked)

	blob := normalizeBunkerUserBlob(&BunkerUserBlob{Bunker: bunker, Starship: st}, nowMs)
	rawBytes, err := json.Marshal(blob)
	require.NoError(t, err)
	var restored BunkerUserBlob
	require.NoError(t, json.Unmarshal(rawBytes, &restored))
	require.NotNil(t, restored.Starship)
	require.True(t, restored.Starship.Launched)
	require.True(t, restored.Starship.StarDustSeeded)
	require.GreaterOrEqual(t, restored.Starship.StarDust, int64(500))
	require.Equal(t, [6]string{"hajimi", "cmei", "gmei", "doubao", "dafeiyu", "luna-lab"}, restored.Starship.Seats)
}

func TestStationMultiCurrencyAndCrossBaseSynergy(t *testing.T) {
	now := time.Date(2027, 1, 1, 12, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()
	bunker := defaultBunkerCoreState(nowMs)

	// 1. Starship not launched -> Station cannot launch
	metrics, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	stLocked := computeStationView(nil, nil, nil, bunker, metrics, 5000, now, nil)
	require.False(t, stLocked.Launched)
	require.False(t, stLocked.CanLaunch)

	// 2. Starship launched with total deck Lv >= 12 and sufficient Points + StarDust -> Station ready
	ship := normalizeStarshipCoreState(&StarshipCoreState{
		Launched:       true,
		LaunchedAt:     nowMs - 2*3600*1000,
		LastCollectAt:  nowMs - 3600*1000,
		StarDust:       2000,
		StarDustSeeded: true,
		Systems:        map[string]int{"thruster_tuning": 2, "bridge_matrix": 2, "cargo_expansion": 1},
	}, nowMs)
	ship.Decks["warp_core"] = &StarshipDeckSave{Unlocked: true, Level: 6}
	ship.Decks["bridge"] = &StarshipDeckSave{Unlocked: true, Level: 4}
	ship.Decks["observatory"] = &StarshipDeckSave{Unlocked: true, Level: 3}
	stReady := computeStationView(nil, ship, nil, bunker, metrics, StationLaunchPointsCost, now, nil)
	require.True(t, stReady.CanLaunch)
	require.Equal(t, 13, stReady.CurStarshipTotalLevel)

	// 3. Active Space Station exports cross-base yield & offline cap into BOTH Bunker and Starship
	station := normalizeStationCoreState(&StationCoreState{
		Launched:      true,
		LaunchedAt:    nowMs - 4*3600*1000,
		LastCollectAt: nowMs - 2*3600*1000,
		OrbitAlloy:    1200,
		Research:      map[string]int{"orbital_battery": 3, "cross_resonance": 2, "logistics_ai": 2, "colony_survey": 2},
	}, now)
	station.Modules["command_ring"] = &StationModuleSave{Unlocked: true, Level: 2}
	station.Modules["trade_exchange"] = &StationModuleSave{Unlocked: true, Level: 1}
	station.Modules["wafer_foundry"] = &StationModuleSave{Unlocked: true, Level: 2}

	cross := computeStationCrossBonuses(station, now)
	require.Equal(t, 10, cross.BunkerYieldPct)   // cmd Lv2*2 + cross_resonance Lv2*3
	require.Equal(t, 14, cross.StarshipYieldPct) // cmd Lv2*3 + cross_resonance Lv2*4
	require.Equal(t, 4, cross.StarshipVoyagePct) // logistics_ai Lv2*2
	require.Equal(t, 3.0, cross.OfflineBonusHours)

	mWithStation, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
		StationBunkerBonusPct:    cross.BunkerYieldPct,
		StationOfflineBonusHours: cross.OfflineBonusHours,
	})
	require.Equal(t, 11.0, mWithStation.OfflineCapHours) // 8.0 base + 3.0 orbital_battery
	require.Greater(t, mWithStation.RawBonusPct, metrics.RawBonusPct)

	shipWithStation := computeStarshipView(ship, bunker, mWithStation, 3000, now, nil, cross)
	require.Equal(t, 14, shipWithStation.StationSynergyBonusPct)
	require.Equal(t, 12.5, shipWithStation.OfflineCapHours) // 8 base + 1.5 cargo_expansion Lv1 + 3.0 orbital_battery

	sv := computeStationView(station, ship, nil, bunker, mWithStation, 3000, now, nil)
	require.True(t, sv.Launched)
	require.Equal(t, 26, sv.FleetDockingBonusPct) // 13 ship levels * 2%
	require.Equal(t, sv.HourlyYield*2, sv.PendingCollect)
	require.Equal(t, 24, sv.ColonyReadinessPct) // survey 2*10 + cmd 2*2
	require.Len(t, sv.Orders, 4)
	require.True(t, sv.Orders[0].CanRun) // refine_compute
	require.True(t, sv.Orders[2].CanRun) // starport_supply (O5 unlocked, 1200 >= 380)
	require.True(t, sv.Orders[3].CanRun) // core_purify (O5 unlocked, 1200 >= 900 & 2000 >= 600)
}

func TestColonyMultiCurrencyEcoEvolutionAndQuadBaseSynergy(t *testing.T) {
	now := time.Date(2027, 1, 1, 14, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()
	bunker := defaultBunkerCoreState(nowMs)
	metrics, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})

	// 1. Space Station not launched -> Colony locked
	colLocked := computeColonyView(nil, nil, nil, bunker, metrics, now, nil)
	require.False(t, colLocked.Launched)
	require.False(t, colLocked.CanLaunch)
	require.Equal(t, 0, colLocked.EcoStage)
	require.Equal(t, 0, colLocked.TerraformingPct)

	// 2. Station launched (survey Lv.3) + enough StarDust & OrbitAlloy -> Colony ready
	ship := normalizeStarshipCoreState(&StarshipCoreState{
		Launched: true, StarDust: 2400, StarDustSeeded: true,
	}, nowMs)
	station := normalizeStationCoreState(&StationCoreState{
		Launched: true, OrbitAlloy: 1500,
		Research: map[string]int{"colony_survey": 3},
	}, now)
	station.Modules["docking_port"] = &StationModuleSave{Unlocked: true, Level: 4}
	station.Modules["solar_ring"] = &StationModuleSave{Unlocked: true, Level: 4}
	station.Modules["quantum_relay"] = &StationModuleSave{Unlocked: true, Level: 3}
	station.Modules["wafer_foundry"] = &StationModuleSave{Unlocked: true, Level: 3}

	colReady := computeColonyView(nil, station, ship, bunker, metrics, now, nil)
	require.True(t, colReady.CanLaunch)
	require.Equal(t, 14, colReady.CurStationTotalLevel)

	// 3. Launched Colony reaching Eco Stage 2 (Azure Oasis, >= 55%) exports Quad-Base yield & offline cap!
	colony := normalizeColonyCoreState(&ColonyCoreState{
		Launched:      true,
		LaunchedAt:    nowMs - 5*3600*1000,
		LastCollectAt: nowMs - 2*3600*1000,
		Helium3:       1600,
		Directives:    map[string]int{"magnetosphere": 3, "cryo_pipeline": 2, "deep_biosphere": 2, "gaia_archive": 2},
	}, now)
	colony.Outposts["helium_extractor"] = &ColonyOutpostSave{Unlocked: true, Level: 4}
	colony.Outposts["bio_dome"] = &ColonyOutpostSave{Unlocked: true, Level: 6}     // +24%
	colony.Outposts["atmo_tower"] = &ColonyOutpostSave{Unlocked: true, Level: 5}   // +25%
	colony.Outposts["xenolab"] = &ColonyOutpostSave{Unlocked: true, Level: 2}      // +4%
	colony.Outposts["space_elevator"] = &ColonyOutpostSave{Unlocked: true, Level: 2} // +6%
	// TerraformingPct = 6*4 + 5*5 + (3+2)*2 + 5*2 = 24 + 25 + 10 + 10 = 69% -> Stage 2 (Azure Oasis: +14% global, +2h offline)

	cross := computeColonyCrossBonuses(colony, now)
	// shared = 14 (Stage 2) + 4 (xeno) + 6 (elev) + 6 (mag) = 30
	require.Equal(t, 36, cross.BunkerYieldPct)   // 30 + deep_biosphere 2*3
	require.Equal(t, 38, cross.StarshipYieldPct) // 30 + deep_biosphere 2*4
	require.Equal(t, 40, cross.StationYieldPct)  // 30 + cryo_pipeline 2*5
	require.Equal(t, 4.0, cross.OfflineBonusHours) // 2.0 (Stage 2) + 2.0 (gaia_archive Lv2)

	stationBuffed := computeStationView(station, ship, colony, bunker, metrics, 3000, now, nil, cross)
	stationBase := computeStationView(station, ship, colony, bunker, metrics, 3000, now, nil)
	require.Greater(t, stationBuffed.HourlyYield, stationBase.HourlyYield)
	require.Equal(t, stationBase.OfflineCapHours+4.0, stationBuffed.OfflineCapHours)

	cv := computeColonyView(colony, station, ship, bunker, metrics, now, nil)
	require.True(t, cv.Launched)
	require.Equal(t, 69, cv.TerraformingPct)
	require.Equal(t, 2, cv.EcoStage)
	require.Equal(t, "蓝海绿洲", cv.EcoStageName)
	require.Equal(t, 28, cv.StationSupplyBonusPct) // 14 station lv * 2%
	require.Equal(t, cv.HourlyYield*2, cv.PendingCollect)
	require.Len(t, cv.Shipments, 3)
	require.True(t, cv.Shipments[0].CanRun) // orbital_alloy_drop (1500 >= 450)
	require.True(t, cv.Shipments[1].CanRun) // helium_dividend (C5 unlocked, 1600 >= 420)
	require.True(t, cv.Shipments[2].CanRun) // gaia_singularity (C5 unlocked, 1600 >= 1100 & 1500 >= 500)
}

func TestHaolema20Stage1CultivationBuildQueueAndFoundry(t *testing.T) {
	now := time.Date(2027, 1, 1, 15, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()

	// 1. Legacy v3 save migrates idempotently to v4 with non-destructive starter materials
	legacy := &BunkerUserRecord{
		ActorKey:   "u:77",
		GamePoints: 2500,
		Blob: normalizeBunkerUserBlob(&BunkerUserBlob{
			Bunker: &BunkerCoreState{
				EconomyVersion: 3,
				Era:            2,
				Floors: map[string]*BunkerFloorSave{
					"surface": {Unlocked: true, Level: 4},
					"m1":      {Unlocked: true, Level: 4},
					"b1":      {Unlocked: true, Level: 6},
					"b2":      {Unlocked: true, Level: 6},
					"b3":      {Unlocked: true, Level: 5},
					"b4":      {Unlocked: true, Level: 5},
				},
				Crew: map[string]*BunkerCrewSave{
					"wrench_qiang": {Stars: 3, Shards: 20, AssignedFloor: "b2"},
					"tea_ju":       {Stars: 6, Shards: 0, AssignedFloor: "b1"},
				},
				Chips: map[string]*BunkerChipSave{
					"copper_turbo": {Count: 5, Level: 15},
				},
				VIPAffinity: map[string]int{"cmei": 200},
			},
		}, nowMs),
	}
	require.True(t, squishLegacyBunkerRecord(legacy))
	require.Equal(t, BunkerEconomyVersion, legacy.Blob.Bunker.EconomyVersion)
	require.True(t, legacy.Blob.Bunker.V2MaterialsSeeded)
	require.Greater(t, legacy.Blob.Bunker.Materials.ChipDust, int64(0))
	require.Greater(t, legacy.Blob.Bunker.Materials.PromoBadges, 0)
	require.Greater(t, legacy.Blob.Bunker.Materials.ComputeBeacons, 0)
	require.GreaterOrEqual(t, legacy.Blob.Bunker.SpeedupSeconds, 1800)
	// Idempotent second run
	require.False(t, squishLegacyBunkerRecord(legacy))

	// 2. Sub2API real token sync -> speedup pool + AI Squad real combat XP
	tCtx := BunkerTokenContext{
		PersonalLifetimeTokens: 1_500_000,
		ActiveModels: []BunkerActiveModel{
			{Model: "claude-opus-4-6", VIPID: "cmei", Tokens24h: 500_000, ActiveNow: true},
		},
	}
	require.True(t, syncSub2APIRealtimeProgress(legacy, tCtx, now))
	require.GreaterOrEqual(t, legacy.Blob.Bunker.VIPCombatXP["cmei"], 20)
	// Incremental 200K more tokens -> +10m (600s) engineering speedup
	tCtx.PersonalLifetimeTokens = 1_700_000
	beforePool := legacy.Blob.Bunker.SpeedupSeconds
	require.True(t, syncSub2APIRealtimeProgress(legacy, tCtx, now))
	require.Equal(t, beforePool+600, legacy.Blob.Bunker.SpeedupSeconds)

	// 3. Crew 6* EX awakening aura + Chip Lv.15 UR + Ticket-only Gacha view
	legacy.Blob.Bunker.CrewShards["cryo_chen"] = 30
	metrics, _ := computeBunkerMetrics(legacy.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.Equal(t, 5, metrics.AwakenedAuraPct) // 1 awakened 6* crew -> +5% all realms
	require.True(t, metrics.Gacha.TicketOnly)
	require.Equal(t, BunkerTicketExchangeDailyCap, metrics.Gacha.ExchangeCap)
	var foundCryo, foundTea bool
	for _, cr := range metrics.Crew {
		if cr.ID == "cryo_chen" {
			foundCryo = true
			require.False(t, cr.Owned)
			require.Equal(t, 30, cr.SynthShards)
			require.True(t, cr.CanSynthesize)
		}
		if cr.ID == "tea_ju" {
			foundTea = true
			require.True(t, cr.Awakened)
			require.Equal(t, "EX", cr.Grade)
			require.Equal(t, "SR", cr.EffectiveRarity) // R promoted at 5* -> SR!
			require.Nil(t, cr.NextStarReq)
		}
	}
	require.True(t, foundCryo && foundTea)
	require.True(t, metrics.Chips[0].IsUR)
	require.Equal(t, "UR", metrics.Chips[0].Grade)
	require.True(t, metrics.Chips[0].SubStat1Unlocked)
	require.True(t, metrics.Chips[0].SubStat2Unlocked)

	// 4. Server-authoritative build queue auto-settlement across realms (0s instant build policy)
	legacy.Blob.BuildQueue = []BuildJobSave{
		{
			ID: "job_done_1", Realm: "bunker", Kind: "upgrade", TargetID: "b1",
			TargetName: "B1 -> Lv.7", TargetLevel: 7,
			StartedAt: nowMs - 600_000, EndsAt: nowMs - 1000, TotalSec: 600,
		},
		{
			ID: "job_active_2", Realm: "bunker", Kind: "unlock", TargetID: "b5",
			TargetName: "B5", TargetLevel: 1,
			StartedAt: nowMs - 60_000, EndsAt: nowMs + 180_000, TotalSec: 240,
		},
	}
	settled := settleCompletedBuildJobsTx(context.Background(), nil, BunkerActor{Key: "u:77"}, legacy, now)
	require.Equal(t, 2, settled)
	require.Equal(t, 7, legacy.Blob.Bunker.Floors["b1"].Level)
	require.True(t, legacy.Blob.Bunker.Floors["b5"].Unlocked)
	require.Empty(t, legacy.Blob.BuildQueue)
	qView := computeEngineeringQueueView(legacy.Blob, ensureBunkerDaily(legacy.Blob, bunkerShanghaiDayKey(now)), now)
	require.Empty(t, qView.Jobs)
	require.Equal(t, 3, qView.Caps["bunker"].Max) // Era 2 expands bunker queue to 3!

	// 5. Build duration brisk long-term ceiling (<= 16h)
	require.LessOrEqual(t, bunkerFloorBuildDurationSec(16, 20, false, 0), BunkerMaxBuildDurationSec)
	require.LessOrEqual(t, starshipBuildDurationSec(5, 10, false, 0), BunkerMaxBuildDurationSec)
	require.LessOrEqual(t, stationBuildDurationSec(5, 10, false, 0), BunkerMaxBuildDurationSec)
	require.LessOrEqual(t, colonyBuildDurationSec(5, 10, false, 0), BunkerMaxBuildDurationSec)

	// 6. Station Timed Foundry recipes & 4*+ cross-base crew dispatch
	station := normalizeStationCoreState(&StationCoreState{
		Launched:       true,
		OrbitAlloy:     800,
		AssignedCrewID: "tea_ju", // 6* >= 4* -> valid cross-base dispatch (-15% crafting time)
	}, now)
	station.Modules["wafer_foundry"] = &StationModuleSave{Unlocked: true, Level: 3}
	sv := computeStationView(station, legacy.Blob.Starship, legacy.Blob.Colony, legacy.Blob.Bunker, metrics, 1000, now, legacy.Blob.BuildQueue)
	require.Equal(t, 3, sv.FoundryMaxSlots) // O4 Lv.3 -> 3 manufacturing lines
	require.Equal(t, "tea_ju", sv.AssignedCrewID)
	require.Len(t, sv.FoundryRecipes, 3)
	require.True(t, sv.FoundryRecipes[0].CanCraft) // craft_promo_badge unlocked & affordable
	require.Less(t, sv.FoundryRecipes[0].EffectiveDurationSec, sv.FoundryRecipes[0].DurationSec)
}

func TestHaolema20Stage2StarshipHullGalaxyConquestAndCityBuilder(t *testing.T) {
	now := time.Date(2026, 12, 31, 18, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()

	// 1. Starship 4-tier Hull Class & Power Load
	ship := normalizeStarshipCoreState(&StarshipCoreState{
		Launched: true,
		HullTier: 2,
		StarDust: 5000,
		Decks: map[string]*StarshipDeckSave{
			"bridge":      {Unlocked: true, Level: 5},
			"warp_core":   {Unlocked: true, Level: 5},
			"observatory": {Unlocked: true, Level: 4},
			"cargo_bay":   {Unlocked: true, Level: 4},
			"hydroponics": {Unlocked: true, Level: 3},
			"hangar":      {Unlocked: true, Level: 3},
		},
		Systems: map[string]int{"thruster_tuning": 2, "bridge_matrix": 2},
	}, nowMs)
	usedP, capP := computeStarshipPowerLoad(ship)
	require.Greater(t, usedP, 0)
	require.GreaterOrEqual(t, capP, usedP)
	require.Equal(t, 2, realmQueueMaxSlots(&BunkerUserBlob{Starship: ship}, "starship"))

	bunker := defaultBunkerCoreState(nowMs)
	bunker.StarCores = 4
	bunker.Materials = BunkerMaterialsSave{
		PromoBadges: 18, ComputeBeacons: 10, XenoGenes: 200,
	}
	bunker.VIPRank = map[string]int{"cmei": 3}
	bunker.VIPCombatXP = map[string]int{"cmei": 2200}
	bunker.VIPAffinity = map[string]int{"cmei": 350}
	bunker.Crew = map[string]*BunkerCrewSave{
		"tea_ju":    {Stars: 6},
		"cryo_chen": {Stars: 4},
	}

	metrics, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	sv := computeStarshipView(ship, bunker, metrics, 2000, now, nil)
	require.Equal(t, 2, sv.HullTier)
	require.Equal(t, 15, sv.HullYieldBonusPct)
	require.NotNil(t, sv.NextHullClass)
	require.Equal(t, 3, sv.NextHullClass.Tier)
	require.True(t, sv.CanAscendHull) // totalDeckLv=24, dust/plates/cryo/xeno/cores all met!
	require.Equal(t, usedP, sv.PowerUsed)
	require.Equal(t, capP, sv.PowerCap)
	require.Greater(t, sv.FleetPower, 400)

	// 2. Station Power Load
	station := normalizeStationCoreState(&StationCoreState{
		Launched: true,
		Modules: map[string]*StationModuleSave{
			"docking_port":  {Unlocked: true, Level: 3},
			"solar_ring":    {Unlocked: true, Level: 3},
			"wafer_foundry": {Unlocked: true, Level: 2},
		},
		Research: map[string]int{"colony_survey": 3},
	}, now)
	stUsed, stCap := computeStationPowerLoad(station)
	require.Equal(t, 9, stUsed)  // (2+3)+(2+2)
	require.Equal(t, 26, stCap)  // 14+3*4
	stView := computeStationView(station, ship, nil, bunker, metrics, 2000, now, nil)
	require.Equal(t, stUsed, stView.PowerUsed)
	require.Equal(t, stCap, stView.PowerCap)

	// 3. Legacy Colony -> P1 non-destructive migration
	legacyColony := normalizeColonyCoreState(&ColonyCoreState{
		Launched:   true,
		LaunchedAt: nowMs - 86400_000,
		Helium3:    600,
		Outposts: map[string]*ColonyOutpostSave{
			"helium_extractor": {Unlocked: true, Level: 3},
			"bio_dome":         {Unlocked: true, Level: 2},
			"geo_reactor":      {Unlocked: true, Level: 2},
			"atmo_tower":       {Unlocked: true, Level: 2},
			"space_elevator":   {Unlocked: true, Level: 1},
		},
	}, now)
	gal := normalizeGalaxyCoreState(nil, legacyColony, nowMs)
	require.True(t, gal.LegacyMigrated)
	p1 := gal.Planets["p1_crimson"]
	require.NotNil(t, p1)
	require.True(t, p1.Conquered)
	require.GreaterOrEqual(t, len(p1.Placements), 6) // hub + 5 migrated outposts

	// 4. All 4 adjacency synergies + rich veins + 2x2 Planet Wonder + Governor
	p1.GovernorKind = "vip"
	p1.GovernorID = "cmei"
	p1.Placements = []PlanetPlacementSave{
		{InstanceID: "p1_hub", BuildingID: "command_hub", X: 3, Y: 2, Level: 4},
		{InstanceID: "p1_geo", BuildingID: "geo_reactor", X: 2, Y: 2, Level: 3},        // geo_rift (+40% power) & 3x3 aura
		{InstanceID: "p1_drill", BuildingID: "helium_drill", X: 4, Y: 2, Level: 3},     // he3_vein (+50%) + adj launch_pad (+25%) + adj hub
		{InstanceID: "p1_pad", BuildingID: "launch_pad", X: 4, Y: 3, Level: 2},         // adj drill
		{InstanceID: "p1_bio", BuildingID: "bio_dome", X: 2, Y: 1, Level: 3},           // in geo 3x3 (+15%) + adj atmo (+30%) + adj wonder (+20%)
		{InstanceID: "p1_atmo", BuildingID: "atmo_tower", X: 3, Y: 1, Level: 3},        // in geo 3x3 (+15%) + adj bio (+30%) + adj wonder (+20%)
		{InstanceID: "p1_wonder", BuildingID: "planet_wonder", X: 2, Y: 3, Level: 1},   // 2x2 at (2,3)-(3,4) adj geo & hub & pad
	}
	p1.LastCollectAt = nowMs - 2*3600_000
	blob := &BunkerUserBlob{Bunker: bunker, Starship: ship, Station: station, Colony: legacyColony, Galaxy: gal}
	gv := buildGalaxyView(blob, now)
	require.Equal(t, 1, gv.ConqueredCount)
	require.Equal(t, 6, gv.TotalPlanets)
	require.Greater(t, gv.TotalPendingHe3, int64(0))
	require.Greater(t, gv.EmpireYieldExport, 0)

	p1v := gv.Planets[0]
	require.Equal(t, 2, p1v.QueueMax) // command_hub Lv.4 -> 2 queues
	require.Equal(t, "cmei", p1v.GovernorID)
	require.Equal(t, 28, p1v.GovernorBonusPct) // 10 + 3*6
	seenKinds := map[string]bool{}
	for _, lk := range p1v.SynergyLinks {
		seenKinds[lk.Kind] = true
	}
	require.True(t, seenKinds["power"], "expected 3x3 power aura link")
	require.True(t, seenKinds["oasis"], "expected bio_dome <-> atmo_tower oasis link")
	require.True(t, seenKinds["logistics"], "expected launch_pad <-> helium_drill logistics link")
	require.True(t, seenKinds["wonder"], "expected 2x2 planet_wonder adjacency link")

	// 2x2 Wonder footprint collision check
	require.NotEmpty(t, planetCanPlaceFootprint(p1v, 2, 2, 2, 2, ""))
	// P2 ready for survey (prev P1 conquered + StarCharts >= 3)
	require.True(t, gv.Planets[1].CanSurvey)

	// 5. Squad Fleet Power calculation + Planet Build Job settlement
	sqPower := computeSquadFleetPower(blob, "cmei", []string{"tea_ju", "cryo_chen"})
	require.Greater(t, sqPower, gv.BaseFleetPower+200)
	require.Equal(t, "SSS", fleetPowerGrade(700))

	rec := &BunkerUserRecord{ActorKey: "u:99", Blob: blob}
	rec.Blob.BuildQueue = []BuildJobSave{
		{
			ID: "pjob_clear", Realm: "colony", Kind: "planet_clear",
			TargetID: "p1_crimson:0,0", TargetName: "清理障碍",
			StartedAt: nowMs - 10_000, EndsAt: nowMs - 1000, TotalSec: 9,
		},
		{
			ID: "pjob_upg", Realm: "colony", Kind: "planet_upgrade",
			TargetID: "p1_crimson:p1_drill", TargetName: "钻井 Lv.4", TargetLevel: 4,
			StartedAt: nowMs - 10_000, EndsAt: nowMs - 1000, TotalSec: 9,
		},
	}
	require.Equal(t, 2, settleCompletedBuildJobsTx(context.Background(), nil, BunkerActor{Key: "u:99"}, rec, now))
	require.Contains(t, rec.Blob.Galaxy.Planets["p1_crimson"].ClearedObstacles, "0,0")
	require.Equal(t, 4, rec.Blob.Galaxy.Planets["p1_crimson"].Placements[2].Level)
}

func TestStageACrewTrainingOpsSpeedAndFleetPower(t *testing.T) {
	now := time.Date(2027, 1, 2, 12, 0, 0, 0, time.UTC)
	nowMs := now.UnixMilli()

	// 1. Star-gated Crew Lv.1..60 caps & currency tiers
	require.Equal(t, 20, bunkerCrewLevelCap(1))
	require.Equal(t, 30, bunkerCrewLevelCap(2))
	require.Equal(t, 40, bunkerCrewLevelCap(3))
	require.Equal(t, 50, bunkerCrewLevelCap(4))
	require.Equal(t, 55, bunkerCrewLevelCap(5))
	require.Equal(t, 60, bunkerCrewLevelCap(6))

	req1 := bunkerCrewNextTrainReq(1, 1)
	require.NotNil(t, req1)
	require.Equal(t, 2, req1.TargetLevel)
	require.Equal(t, int64(35), req1.Points)
	require.Equal(t, int64(0), req1.StarDust)
	require.False(t, req1.IsMilestone)

	// Lv.9 -> Lv.10 milestone leap
	req9 := bunkerCrewNextTrainReq(9, 1)
	require.NotNil(t, req9)
	require.True(t, req9.IsMilestone)
	require.Equal(t, 8, req9.NextGainPct)

	// Capped at 1* Lv.20 until promoted to 2*
	require.Nil(t, bunkerCrewNextTrainReq(20, 1))
	require.NotNil(t, bunkerCrewNextTrainReq(20, 2))

	// Cross-realm currency tiers at Lv.30, Lv.40, Lv.50
	req30 := bunkerCrewNextTrainReq(30, 3)
	require.NotNil(t, req30)
	require.Greater(t, req30.StarDust, int64(0))
	require.Equal(t, int64(0), req30.OrbitAlloy)

	req40 := bunkerCrewNextTrainReq(40, 4)
	require.NotNil(t, req40)
	require.Greater(t, req40.OrbitAlloy, int64(0))
	require.Equal(t, int64(0), req40.Helium3)

	req50 := bunkerCrewNextTrainReq(50, 5)
	require.NotNil(t, req50)
	require.Greater(t, req50.Helium3, int64(0))

	// 2. Crew level boosts both Bunker PowerPct and Galaxy Squad FleetPower
	bunker := defaultBunkerCoreState(nowMs)
	bunker.Floors["b2"].Level = 6
	bunker.Crew["wrench_qiang"] = &BunkerCrewSave{Stars: 3, Level: 1, AssignedFloor: "b2"}
	m1, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{GamePoints: 10000})
	var p1 int
	for _, c := range m1.Crew {
		if c.ID == "wrench_qiang" {
			p1 = c.PowerPct
			require.Equal(t, 1, c.Level)
			require.Equal(t, 40, c.LevelCap)
			require.True(t, c.CanTrain)
		}
	}
	bunker.Crew["wrench_qiang"].Level = 20
	m20, _ := computeBunkerMetrics(bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{GamePoints: 10000})
	var p20 int
	for _, c := range m20.Crew {
		if c.ID == "wrench_qiang" {
			p20 = c.PowerPct
			require.Equal(t, 20, c.Level)
		}
	}
	require.Greater(t, p20, p1)
	require.Greater(t, m20.HourlyYield, m1.HourlyYield)

	// 3. Repurposed ops speed applies to Station Foundry, Starship Voyages, and Bunker Expeditions
	bunkerNoOps := defaultBunkerCoreState(nowMs)
	bunkerWithOps := defaultBunkerCoreState(nowMs)
	bunkerWithOps.Crew["wrench_qiang"].Stars = 3
	bunkerWithOps.Crew["drill_zhuang"] = &BunkerCrewSave{Stars: 3, Level: 1}
	require.Greater(t, bunkerBuildSpeedBonusPct(bunkerWithOps), 0)

	mNoOps, _ := computeBunkerMetrics(bunkerNoOps, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	mWithOps, _ := computeBunkerMetrics(bunkerWithOps, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	require.Less(t, mWithOps.Expeditions.Catalog[0].EffectiveDurationSec, mNoOps.Expeditions.Catalog[0].EffectiveDurationSec)

	st := normalizeStationCoreState(&StationCoreState{Launched: true, OrbitAlloy: 999}, now)
	st.Modules["wafer_foundry"] = &StationModuleSave{Unlocked: true, Level: 1}
	svNoOps := computeStationView(st, nil, nil, bunkerNoOps, mNoOps, 1000, now, nil)
	svWithOps := computeStationView(st, nil, nil, bunkerWithOps, mWithOps, 1000, now, nil)
	require.Less(t, svWithOps.FoundryRecipes[0].EffectiveDurationSec, svNoOps.FoundryRecipes[0].EffectiveDurationSec)

	ship := normalizeStarshipCoreState(&StarshipCoreState{Launched: true}, nowMs)
	shNoOps := computeStarshipView(ship, bunkerNoOps, mNoOps, 1000, now, nil)
	shWithOps := computeStarshipView(ship, bunkerWithOps, mWithOps, 1000, now, nil)
	require.Less(t, shWithOps.Routes[0].EffectiveDurationSec, shNoOps.Routes[0].EffectiveDurationSec)

	// 4. Squad fleet power grows with crew level
	blobLv1 := &BunkerUserBlob{Bunker: bunkerNoOps, Starship: ship}
	bunkerLv40 := defaultBunkerCoreState(nowMs)
	bunkerLv40.Crew["wrench_qiang"].Level = 40
	blobLv40 := &BunkerUserBlob{Bunker: bunkerLv40, Starship: ship}
	require.Greater(t, computeSquadFleetPower(blobLv40, "", []string{"wrench_qiang"}), computeSquadFleetPower(blobLv1, "", []string{"wrench_qiang"}))

	// 5. 12 -> 5 material lossless fold migration
	legacyMats := BunkerMaterialsSave{
		ChipDust: 50, PromoBadges: 2, LatticeCores: 3, HullPlates: 4, ColonyPods: 5,
		ComputeBeacons: 6, StarCharts: 7,
		XenoGenes: 10, CryoCrystals: 20, AntimatterAlloy: 30, NebulaCapacitors: 40,
		GaiaCores: 3,
	}
	foldLegacyMaterials(&legacyMats)
	require.Equal(t, int64(50), legacyMats.ChipDust)
	require.Equal(t, 14, legacyMats.PromoBadges)     // 2+3+4+5
	require.Equal(t, 13, legacyMats.ComputeBeacons)  // 6+7
	require.Equal(t, int64(100), legacyMats.XenoGenes) // 10+20+30+40
	require.Equal(t, int64(3), legacyMats.GaiaCores)
	require.Equal(t, 0, legacyMats.LatticeCores+legacyMats.HullPlates+legacyMats.ColonyPods+legacyMats.StarCharts)
	require.Equal(t, int64(0), legacyMats.CryoCrystals+legacyMats.AntimatterAlloy+legacyMats.NebulaCapacitors)
}
