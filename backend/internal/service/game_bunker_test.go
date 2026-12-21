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

	require.Equal(t, 3, metrics.UnlockedCount)
	require.Equal(t, len(BunkerFloorCatalog), metrics.TotalFloors)
	require.Equal(t, 3, metrics.TotalLevel)
	require.Equal(t, "B2", metrics.DeepestCode)
	require.Equal(t, 295, metrics.Prosperity) // 3*40 + 3*35 + 2*25 + 1*20
	require.Equal(t, 8.0, metrics.OfflineCapHours)
	require.False(t, metrics.NightOwlActive)
	require.Equal(t, 5, metrics.Wonder.GlobalYieldPct)
	require.True(t, metrics.Wonder.Tiers[0].Claimable)
	require.Greater(t, metrics.HourlyYield, metrics.BaseHourlyYield)
	require.Equal(t, 30, bonuses.SSRPityCap)

	// Night owl window (02:00 Asia/Shanghai = 18:00 UTC previous day)
	nightNow := time.Date(2026, 12, 20, 18, 0, 0, 0, time.UTC)
	nightMetrics, _ := computeBunkerMetrics(raw, nightNow, bunkerShanghaiWeekKey(nightNow), bunkerExtraCtx{})
	require.True(t, nightMetrics.NightOwlActive)
	require.Greater(t, nightMetrics.HourlyYield, metrics.HourlyYield)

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
	require.Equal(t, 25, synBonuses.CritChancePct) // 2*5 + 15 (cryo 2pc)
	require.True(t, synergyMetrics.ChipSets[0].Tier2Active)
	require.True(t, synergyMetrics.Synergies[0].Active)
	require.Equal(t, "b2", synergyMetrics.Synergies[0].ActiveFloor)
	require.InDelta(t, 0.18, synBonuses.DrillingDiscount, 1e-6) // 4*0.03 + 3*0.02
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

	// Normalized core state preserves Era 2 max level cap (10 + 5 = 15) and floors.
	norm := normalizeBunkerCoreState(u1.Bunker, time.Now().UnixMilli())
	require.Equal(t, 2, norm.Era)
	require.Equal(t, 14, norm.StarCores)
	require.True(t, norm.Floors["b5"].Unlocked)
	require.Equal(t, 2, norm.Floors["b5"].Level)
	require.False(t, norm.Floors["b6"].Unlocked)
	require.Equal(t, 15, bunkerFloorMaxLevelForEra(10, norm.Era))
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
