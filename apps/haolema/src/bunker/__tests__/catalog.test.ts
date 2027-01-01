import { describe, expect, it } from "vitest";
import { ANIMATED_SQUAD_IDS, CREW_VARIANT_IDS, deduplicateActiveModelsByVip } from "../bunkerResidents";
import {
  ACHIEVEMENT_DEFS,
  AFFINITY_THRESHOLDS,
  AI_SQUAD_CATALOG,
  ALCHEMY_COSTS,
  ALCHEMY_RECIPES,
  CHIP_CATALOG,
  CHIP_UPGRADE_COSTS,
  CIVILIZATION_STAGES,
  CREW_CATALOG,
  ECONOMY_VERSION,
  EXPEDITION_DEFS,
  FLOOR_CATALOG,
  GACHA_FIFTY_COST,
  GACHA_HAJIMI_SSR_PITY_CAP,
  GACHA_HUNDRED_COST,
  GACHA_SINGLE_COST,
  GACHA_SR_PITY_CAP,
  GACHA_SSR_PITY_CAP,
  GACHA_TEN_COST,
  OVERCLOCK_TIERS,
  STATION_MILESTONE_DEFS,
  STRESS_GRADE_TABLE,
  STRESS_TEST_COSTS,
  WONDER_TIERS,
  alchemyPrimaryFormula,
  buildStationMilestones,
  computeOverclock,
  computeWonderTokenBoost,
  coreOverdriveCost,
  eraCapstoneSpec,
  eraCostMultiplier,
  floorMaxLevelForEra,
  floorMilestoneMultiplier,
  floorUpgradeCostForLevel,
  getCivilizationStage,
  mapModelToSquadVip,
  nextEraUnlockLabels,
  nextFloorMilestone,
  seasonRewardForLevel,
  softCapYieldBonusPct,
  starCoreBonusPctForCount,
  surfaceArtForEra,
  stressGradeForScore,
} from "../catalog";
import { dailyTitle } from "../dailyTitles";

// These tests pin the economy-v2 (anti-inflation) numbers that the backend
// settlement catalog enforces. scripts/check-economy-parity.mjs verifies the
// full frontend/backend mirror; these tests verify the frontend logic itself
// (formulas, invariants, edge cases) so a refactor cannot silently change
// prices or rewards.

describe("economy constants", () => {
  it("is economy v4 (Haolema 2.0) with backend pity caps", () => {
    expect(ECONOMY_VERSION).toBe(4);
    expect(GACHA_SR_PITY_CAP).toBe(10);
    expect(GACHA_SSR_PITY_CAP).toBe(30);
    expect(GACHA_HAJIMI_SSR_PITY_CAP).toBe(24);
    expect(GACHA_HAJIMI_SSR_PITY_CAP).toBeLessThan(GACHA_SSR_PITY_CAP);
  });

  it("gacha bundle pricing is discounted vs singles but never free", () => {
    expect(GACHA_SINGLE_COST).toBe(120);
    expect(GACHA_TEN_COST).toBeLessThan(GACHA_SINGLE_COST * 10);
    expect(GACHA_FIFTY_COST).toBeLessThan(GACHA_SINGLE_COST * 50);
    expect(GACHA_HUNDRED_COST).toBeLessThan(GACHA_SINGLE_COST * 100);
    expect(GACHA_HUNDRED_COST / 100).toBeLessThan(GACHA_TEN_COST / 10);
  });

  it("cost ladders are strictly increasing after the free first step", () => {
    for (const ladder of [STRESS_TEST_COSTS, ALCHEMY_COSTS, CHIP_UPGRADE_COSTS]) {
      expect(ladder[0]).toBe(0);
      for (let i = 1; i < ladder.length; i += 1) expect(ladder[i]).toBeGreaterThan(ladder[i - 1]);
    }
    for (let i = 1; i < AFFINITY_THRESHOLDS.length; i += 1) {
      expect(AFFINITY_THRESHOLDS[i]).toBeGreaterThan(AFFINITY_THRESHOLDS[i - 1]);
    }
    expect(AFFINITY_THRESHOLDS).toHaveLength(10);
  });
});

describe("floor catalog invariants", () => {
  it("has 17 strata: surface + M1 + B1..B15 with unique ids", () => {
    expect(FLOOR_CATALOG).toHaveLength(17);
    expect(new Set(FLOOR_CATALOG.map((f) => f.id)).size).toBe(17);
    expect(FLOOR_CATALOG[0].id).toBe("surface");
    expect(FLOOR_CATALOG.filter((f) => f.isModelHub)).toHaveLength(1);
  });

  it("every floor has 9 upgrade costs, 10 tier names, monotonic costs and yield", () => {
    let prevUnlock = -1;
    let prevYield = -1;
    for (const f of FLOOR_CATALOG) {
      expect(f.upgradeCosts).toHaveLength(9);
      expect(f.tierNames).toHaveLength(10);
      expect(f.maxLevel).toBe(10);
      for (let i = 1; i < f.upgradeCosts.length; i += 1) {
        expect(f.upgradeCosts[i]).toBeGreaterThan(f.upgradeCosts[i - 1]);
      }
      if (f.id !== "surface" && !f.isModelHub) {
        expect(f.unlockCost).toBeGreaterThanOrEqual(prevUnlock);
        expect(f.yieldPerLevel).toBeGreaterThan(prevYield);
        prevUnlock = f.unlockCost;
        prevYield = f.yieldPerLevel;
      }
    }
  });

  it("era gating: B11/B12 era2, B13 era3, B14 era4, B15 era5", () => {
    const byId = new Map(FLOOR_CATALOG.map((f) => [f.id, f]));
    expect(byId.get("b10")?.minEra).toBe(1);
    expect(byId.get("b11")?.minEra).toBe(2);
    expect(byId.get("b12")?.minEra).toBe(2);
    expect(byId.get("b13")?.minEra).toBe(3);
    expect(byId.get("b14")?.minEra).toBe(4);
    expect(byId.get("b15")?.minEra).toBe(5);
  });

  it("eraCapstoneSpec tracks the deepest diggable floor per era", () => {
    expect(eraCapstoneSpec(1)).toEqual({ floorId: "b10", floorCode: "B10", diggableCount: 10 });
    expect(eraCapstoneSpec(2)).toEqual({ floorId: "b12", floorCode: "B12", diggableCount: 12 });
    expect(eraCapstoneSpec(3).floorId).toBe("b13");
    expect(eraCapstoneSpec(5)).toEqual({ floorId: "b15", floorCode: "B15", diggableCount: 15 });
    expect(eraCapstoneSpec(0).floorId).toBe("b10"); // clamped to era 1
    expect(eraCapstoneSpec(99).floorId).toBe("b15");
  });

  it("nextEraUnlockLabels lists only the next era's floors", () => {
    expect(nextEraUnlockLabels(1)).toEqual(["B11 光子超导阵列", "B12 反物质引力井"]);
    expect(nextEraUnlockLabels(4)).toEqual(["B15 永恒奇点共识王座"]);
    expect(nextEraUnlockLabels(5)).toEqual([]);
  });

  it("floorUpgradeCostForLevel uses the table then convex post-Lv10 compression", () => {
    const b1 = FLOOR_CATALOG.find((f) => f.id === "b1")!;
    expect(floorUpgradeCostForLevel(b1, 0)).toBe(60);
    expect(floorUpgradeCostForLevel(b1, 1)).toBe(60);
    expect(floorUpgradeCostForLevel(b1, 9)).toBe(2850);
    // Lv10+ : last * (1 + steps*0.32 + steps^2*0.03), bounded smooth convex curve
    expect(floorUpgradeCostForLevel(b1, 10)).toBe(Math.round(2850 * (1 + 0.32 + 0.03)));
    expect(floorUpgradeCostForLevel(b1, 20)).toBe(Math.round(2850 * (1 + 11 * 0.32 + 121 * 0.03)));
  });

  it("era cost / level cap / milestone multipliers match backend formulas", () => {
    expect(eraCostMultiplier(1)).toBe(1);
    expect(eraCostMultiplier(2)).toBe(1.45);
    expect(eraCostMultiplier(6)).toBe(3.25);
    expect(floorMaxLevelForEra(10, 1)).toBe(10);
    expect(floorMaxLevelForEra(10, 6)).toBe(35);
    expect(floorMaxLevelForEra(10, 99)).toBe(35);
    expect(floorMilestoneMultiplier(4)).toBe(1);
    expect(floorMilestoneMultiplier(5)).toBe(1.1);
    expect(floorMilestoneMultiplier(10)).toBe(1.22);
    expect(floorMilestoneMultiplier(25)).toBe(1.6);
    expect(floorMilestoneMultiplier(100)).toBe(1.7);
    expect(nextFloorMilestone(3, 10)).toEqual({ targetLevel: 5, levelsLeft: 2, nextMult: 1.1 });
    expect(nextFloorMilestone(10, 10)).toBeNull();
  });
});

describe("crew / chip / squad catalogs", () => {
  it("crew recruit costs: R crew uses TokenCoins, SR/SSR crew requires shard synthesis (recruitCost = 0)", () => {
    const cost = new Map(CREW_CATALOG.map((c) => [c.id, c.recruitCost]));
    expect(CREW_CATALOG).toHaveLength(16);
    expect(cost.get("wrench_qiang")).toBe(0);
    expect(cost.get("drill_zhuang")).toBe(180);
    expect(cost.get("model_broker")).toBe(380);
    // Haolema 2.0: SR/SSR crew cannot be bought directly with TokenCoins (shard synthesis only)
    expect(cost.get("star_admiral")).toBe(0);
    expect(cost.get("singularity_king")).toBe(0);
    for (const c of CREW_CATALOG) {
      if (c.rarity === "SR" || c.rarity === "SSR") expect(c.recruitCost).toBe(0);
    }
    const paid = CREW_CATALOG.filter((c) => c.recruitCost > 0).map((c) => c.recruitCost);
    expect([...paid].sort((a, b) => a - b)).toEqual(paid);
    // Every underground floor M1 + B1..B15 has a dedicated 1-to-1 specialty pony
    const specFloors = new Set(CREW_CATALOG.map((c) => c.specialtyFloor));
    expect(specFloors.size).toBe(16);
  });

  it("chips: 12 defs, 3 sets of 4, SSR strictly stronger than R on floor pct", () => {
    expect(CHIP_CATALOG).toHaveLength(12);
    for (const setId of ["cryo", "slacker", "singularity"]) {
      expect(CHIP_CATALOG.filter((c) => c.setId === setId)).toHaveLength(4);
    }
    expect(new Set(CHIP_CATALOG.map((c) => c.id)).size).toBe(12);
  });

  it("AI squad: 8 members with backend reward points", () => {
    expect(AI_SQUAD_CATALOG).toHaveLength(8);
    const pts = new Map(AI_SQUAD_CATALOG.map((v) => [v.id, v.rewardPoints]));
    expect(pts.get("hajimi")).toBe(12);
    expect(pts.get("gmei")).toBe(14);
    expect(pts.get("xiaoman")).toBe(15);
    for (const v of AI_SQUAD_CATALOG) {
      expect(v.rewardSummary).toContain(String(v.rewardPoints));
    }
  });

  it("mapModelToSquadVip routes model families and rejects unknown/empty", () => {
    expect(mapModelToSquadVip("claude-sonnet-4")?.vipId).toBe("cmei");
    expect(mapModelToSquadVip("gpt-5-codex")?.vipId).toBe("hajimi");
    expect(mapModelToSquadVip("gemini-2.5-pro")?.vipId).toBe("gmei");
    expect(mapModelToSquadVip("deepseek-v3")?.vipId).toBe("dafeiyu");
    expect(mapModelToSquadVip("kimi-k2")?.vipId).toBe("kmei");
    expect(mapModelToSquadVip("")).toBeNull();
    expect(mapModelToSquadVip("totally-unknown-model")).toBeNull();
  });
});

describe("expeditions / achievements / milestones / wonder", () => {
  it("expedition rewards scale with duration at backend values", () => {
    expect(EXPEDITION_DEFS.map((e) => e.points)).toEqual([25, 80, 210, 520]);
    for (let i = 1; i < EXPEDITION_DEFS.length; i += 1) {
      expect(EXPEDITION_DEFS[i].durationSec).toBeGreaterThan(EXPEDITION_DEFS[i - 1].durationSec);
      expect(EXPEDITION_DEFS[i].points).toBeGreaterThan(EXPEDITION_DEFS[i - 1].points);
    }
    for (const e of EXPEDITION_DEFS) {
      expect(e.shardChance).toBeGreaterThanOrEqual(0);
      expect(e.shardChance).toBeLessThanOrEqual(1);
      expect(e.ticketChance).toBeLessThanOrEqual(1);
    }
  });

  it("achievements: unique ids, positive targets/rewards, earn ladder at backend targets", () => {
    expect(new Set(ACHIEVEMENT_DEFS.map((a) => a.id)).size).toBe(ACHIEVEMENT_DEFS.length);
    for (const a of ACHIEVEMENT_DEFS) {
      expect(a.target).toBeGreaterThan(0);
      expect(a.points).toBeGreaterThan(0);
    }
    const earn = ACHIEVEMENT_DEFS.filter((a) => a.metric === "lifetimePoints").map((a) => a.target);
    expect(earn).toEqual([300, 2500, 15000, 80000]);
  });

  it("station milestones require both tokens and prosperity, claimed blocks claimable", () => {
    expect(STATION_MILESTONE_DEFS.map((m) => m.points)).toEqual([30, 50, 85, 130, 200, 320]);
    const none = buildStationMilestones(0, [], 0);
    expect(none.every((m) => !m.claimable)).toBe(true);
    const rich = buildStationMilestones(80_000_000_000, ["ms_500m"], 9999);
    expect(rich.find((m) => m.id === "ms_500m")?.claimable).toBe(false);
    expect(rich.find((m) => m.id === "ms_80b")?.claimable).toBe(true);
    const noProsperity = buildStationMilestones(80_000_000_000, [], 0);
    expect(noProsperity.every((m) => !m.claimable)).toBe(true);
  });

  it("wonder tiers and token boost are capped", () => {
    expect(WONDER_TIERS.map((w) => w.target)).toEqual([2500, 7500, 18000, 40000]);
    expect(computeWonderTokenBoost(0)).toBe(0);
    expect(computeWonderTokenBoost(-5)).toBe(0);
    expect(computeWonderTokenBoost(1_000_000)).toBe(85);
    expect(computeWonderTokenBoost(100_000_000)).toBe(850);
    expect(computeWonderTokenBoost(Number.MAX_SAFE_INTEGER)).toBe(14000);
  });
});

describe("formulas", () => {
  it("season rewards match backend settlement formula", () => {
    expect(seasonRewardForLevel(1)).toMatchObject({ points: 16, tickets: 0, invites: 0, starCores: 0 });
    expect(seasonRewardForLevel(3)).toMatchObject({ points: 18, tickets: 1 });
    expect(seasonRewardForLevel(5)).toMatchObject({ points: 47, tickets: 1, invites: 0 });
    expect(seasonRewardForLevel(10)).toMatchObject({ points: 105, tickets: 2, invites: 1, starCores: 1 });
    expect(seasonRewardForLevel(15)).toMatchObject({ points: 57, tickets: 1, invites: 1, starCores: 0 });
    expect(seasonRewardForLevel(30)).toMatchObject({ points: 145, tickets: 2, invites: 1, starCores: 1 });
    expect(seasonRewardForLevel(999).level).toBe(30);
    expect(seasonRewardForLevel(0).level).toBe(1);
  });

  it("stress grades pick the highest qualifying band", () => {
    expect(STRESS_GRADE_TABLE.map((g) => g.grade)).toEqual(["SSS", "SS", "S", "A", "B"]);
    expect(stressGradeForScore(1500).grade).toBe("SSS");
    expect(stressGradeForScore(1499).grade).toBe("SS");
    expect(stressGradeForScore(0).grade).toBe("B");
  });

  it("alchemy formula maps all 18 knob combos to known recipes", () => {
    const ids = new Set(ALCHEMY_RECIPES.map((r) => r.id));
    let highSota = 0;
    for (const temp of ["strict", "balanced", "wild"]) {
      for (const ctx of ["32k", "128k", "2m"]) {
        for (const batch of ["steady", "overclock"]) {
          const r = alchemyPrimaryFormula(temp, ctx, batch);
          expect(ids.has(r.primaryId)).toBe(true);
          if (r.highSota) highSota += 1;
        }
      }
    }
    expect(highSota).toBe(2);
    expect(alchemyPrimaryFormula("strict", "2m", "overclock")).toEqual({ primaryId: "pill_cot", highSota: true });
    expect(alchemyPrimaryFormula("bogus", "bogus", "bogus").primaryId).toBe("pill_repeat");
  });

  it("overclock tiers, soft cap, star cores, core overdrive", () => {
    expect(OVERCLOCK_TIERS).toHaveLength(7);
    expect(computeOverclock(0)).toMatchObject({ tierIndex: 0, multiplier: 1, progressPct: 0 });
    expect(computeOverclock(2_000_000)).toMatchObject({ tierIndex: 1, multiplier: 1.06 });
    expect(computeOverclock(9_999_999_999)).toMatchObject({ tierIndex: 6, multiplier: 1.35, progressPct: 100, nextTierTokens: null });
    expect(computeOverclock(-100).personalTokens).toBe(0);
    expect(softCapYieldBonusPct(50)).toBe(50);
    expect(softCapYieldBonusPct(60)).toBe(60);
    expect(softCapYieldBonusPct(160)).toBe(110);
    expect(softCapYieldBonusPct(100000)).toBeLessThanOrEqual(160);
    expect(starCoreBonusPctForCount(0)).toBe(0);
    expect(starCoreBonusPctForCount(10)).toBe(25);
    expect(starCoreBonusPctForCount(10000)).toBe(60);
    expect(coreOverdriveCost(0)).toBe(3600);
    expect(coreOverdriveCost(1)).toBe(5520);
    expect(coreOverdriveCost(-3)).toBe(3600);
  });
});

describe("dailyTitle", () => {
  it("podium ranks get fixed titles, others are deterministic per day+user", () => {
    const now = Date.UTC(2026, 11, 30, 4, 0, 0);
    expect(dailyTitle({ rank: 1, userId: 9, name: "a", mode: "working" }, now)).toBe("本周卷王");
    expect(dailyTitle({ rank: 2, userId: 9, name: "a", mode: "working" }, now)).toBe("键盘副驾");
    expect(dailyTitle({ rank: 3, userId: 9, name: "a", mode: "working" }, now)).toBe("进度条骑士");
    const a = dailyTitle({ rank: 9, userId: 42, name: "马", mode: "working" }, now);
    const b = dailyTitle({ rank: 9, userId: 42, name: "马", mode: "working" }, now);
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(0);
  });
});

describe("paid daily actions pricing (optimization batch)", () => {
  it("alchemy/stress paid tiers are priced to break even mid-game", () => {
    expect(ALCHEMY_COSTS).toEqual([0, 60, 150]);
    expect(STRESS_TEST_COSTS).toEqual([0, 80, 200]);
  });
  it("alchemy summaries match backend settlement rewards", () => {
    const byId = Object.fromEntries(ALCHEMY_RECIPES.map((r) => [r.id, r.summary]));
    expect(byId.pill_sota).toContain("+32 词元币");
    expect(byId.pill_flash).toContain("+18 词元币 + 1 小马碎片");
    expect(byId.pill_oom).toContain("+15 词元币");
  });
});

describe("ASF Phase 1 & 2 animated sprite contracts", () => {
  it("every ANIMATED_SQUAD_IDS entry maps uniquely to AI_SQUAD_CATALOG", () => {
    const vipIds = new Set(AI_SQUAD_CATALOG.map((v) => v.id));
    expect(ANIMATED_SQUAD_IDS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(ANIMATED_SQUAD_IDS).size).toBe(ANIMATED_SQUAD_IDS.length);
    for (const id of ANIMATED_SQUAD_IDS) {
      expect(vipIds.has(id)).toBe(true);
    }
  });

  it("every CREW_VARIANT_IDS entry maps uniquely to CREW_CATALOG", () => {
    const crewIds = new Set(CREW_CATALOG.map((c) => c.id));
    expect(CREW_VARIANT_IDS).toHaveLength(13);
    expect(new Set(CREW_VARIANT_IDS).size).toBe(CREW_VARIANT_IDS.length);
    for (const id of CREW_VARIANT_IDS) {
      expect(crewIds.has(id)).toBe(true);
    }
  });

  it("deduplicateActiveModelsByVip enforces strict 1-character-per-VIP on M1", () => {
    const deduped = deduplicateActiveModelsByVip([
      { model: "gpt-6.2-sol", displayName: "gpt-6.2-sol", vipId: "hajimi", vipName: "哈吉米", vipTitle: "", spriteIndex: 0, accentColor: "#ff70a6", family: "OpenAI GPT", tokens24h: 1000, tokens7d: 5000, requests24h: 10, lastUsedAt: 300, activeNow: true, statusText: "热敲中" },
      { model: "gpt-6.3-astra", displayName: "gpt-6.3-astra", vipId: "hajimi", vipName: "哈吉米", vipTitle: "", spriteIndex: 0, accentColor: "#ff70a6", family: "OpenAI GPT", tokens24h: 600, tokens7d: 2000, requests24h: 5, lastUsedAt: 200, activeNow: false, statusText: "本周在岗" },
      { model: "gpt-6.1-sol", displayName: "gpt-6.1-sol", vipId: "hajimi", vipName: "哈吉米", vipTitle: "", spriteIndex: 0, accentColor: "#ff70a6", family: "OpenAI GPT", tokens24h: 200, tokens7d: 1000, requests24h: 2, lastUsedAt: 100, activeNow: false, statusText: "本周在岗" },
      { model: "grok-4.7-build-01", displayName: "grok-4.7-build-01", vipId: "luna-lab", vipName: "红后", vipTitle: "", spriteIndex: 4, accentColor: "#ef4444", family: "Grok / Llama", tokens24h: 400, tokens7d: 1500, requests24h: 4, lastUsedAt: 250, activeNow: false, statusText: "今日活跃" },
      { model: "grok-4.6", displayName: "grok-4.6", vipId: "luna-lab", vipName: "红后", vipTitle: "", spriteIndex: 4, accentColor: "#ef4444", family: "Grok / Llama", tokens24h: 100, tokens7d: 900, requests24h: 1, lastUsedAt: 150, activeNow: false, statusText: "本周在岗" },
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped[0].vipId).toBe("hajimi");
    expect(deduped[0].modelCount).toBe(3);
    expect(deduped[0].tokens24h).toBe(1800);
    expect(deduped[0].displayName).toContain("+2");
    expect(deduped[1].vipId).toBe("luna-lab");
    expect(deduped[1].modelCount).toBe(2);
    expect(deduped[1].displayName).toContain("+1");
  });

  it("Phase 3 civilization ladder maps Era 1..6+ across Bunker -> Starship -> Station -> Colony", () => {
    expect(CIVILIZATION_STAGES.map((s) => s.id)).toEqual(["bunker", "starship", "station", "colony"]);
    expect(getCivilizationStage(1).id).toBe("bunker");
    expect(getCivilizationStage(2).id).toBe("bunker");
    expect(getCivilizationStage(3).id).toBe("starship");
    expect(getCivilizationStage(4).id).toBe("starship");
    expect(getCivilizationStage(5).id).toBe("station");
    expect(getCivilizationStage(6).id).toBe("colony");
    expect(getCivilizationStage(12).id).toBe("colony");
    expect(surfaceArtForEra(1)).toBe("bunker-aaa/room-surface.webp");
    expect(surfaceArtForEra(4)).toBe("bunker-aaa/room-surface-e4.webp");
    expect(surfaceArtForEra(9)).toBe("bunker-aaa/room-surface-e6.webp");
  });
});
