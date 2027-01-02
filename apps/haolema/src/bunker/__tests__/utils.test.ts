import { describe, expect, it } from "vitest";
import {
  POWER_RANK_ORDER,
  chipRankForItem,
  computeEmpireProgress,
  computeTrackableGoals,
  crewRankForStars,
  floorRankForLevel,
  fmtDuration,
  fmtTokens,
  vipRankForAffinity,
} from "../utils";

describe("power rank helpers (C -> EX cultivation)", () => {
  it("rank order is C..EX", () => {
    expect(POWER_RANK_ORDER).toEqual(["C", "B", "A", "S", "SS", "SSS", "EX"]);
  });

  it("floor rank follows 5-level bands and locked floors stay C", () => {
    expect(floorRankForLevel(0, false)).toMatchObject({ tier: "C", nextTier: "B", nextLevel: 5, pct: 0 });
    expect(floorRankForLevel(1, true)).toMatchObject({ tier: "C", pct: 20 });
    expect(floorRankForLevel(5, true)).toMatchObject({ tier: "B", nextTier: "A" });
    expect(floorRankForLevel(10, true).tier).toBe("A");
    expect(floorRankForLevel(15, true).tier).toBe("S");
    expect(floorRankForLevel(20, true).tier).toBe("SS");
    expect(floorRankForLevel(25, true)).toMatchObject({ tier: "SSS", nextTier: "EX", nextLevel: 30, pct: 0 });
    expect(floorRankForLevel(30, true)).toMatchObject({ tier: "EX", nextTier: null, pct: 100 });
    expect(floorRankForLevel(35, true).tier).toBe("EX");
  });

  it("crew/chip/vip ranks respect ownership and rarity", () => {
    expect(crewRankForStars(5, false)).toBe("C");
    expect(crewRankForStars(1, true)).toBe("B");
    expect(crewRankForStars(5, true)).toBe("SSS");
    expect(chipRankForItem("SSR", 5, false)).toBe("C");
    expect(chipRankForItem("SSR", 3, true)).toBe("SS");
    expect(chipRankForItem("SSR", 4, true)).toBe("SSS");
    expect(chipRankForItem("R", 2, true)).toBe("C");
    expect(chipRankForItem("R", 3, true)).toBe("B");
    expect(vipRankForAffinity(0)).toBe("C");
    expect(vipRankForAffinity(1)).toBe("B");
    expect(vipRankForAffinity(10)).toBe("SSS");
  });
});

describe("formatters", () => {
  it("fmtTokens scales K/M/B", () => {
    expect(fmtTokens(0)).toBe("0");
    expect(fmtTokens(999)).toBe("999");
    expect(fmtTokens(1500)).toBe("1.5K");
    expect(fmtTokens(2_496_500)).toBe("2.50M");
    expect(fmtTokens(1_500_000_000)).toBe("1.50B");
  });

  it("fmtDuration pads minutes/seconds and clamps negatives", () => {
    expect(fmtDuration(0)).toBe("0分00秒");
    expect(fmtDuration(65)).toBe("1分05秒");
    expect(fmtDuration(3661)).toBe("1时01分");
    expect(fmtDuration(-10)).toBe("0分00秒");
  });
});

import { computeNextGoal } from "../utils";
import type { BunkerAppData } from "../types";

describe("computeNextGoal (next-goal strip)", () => {
  const base = {
    points: 50,
    bunker: {
      pendingCollect: 30,
      hourlyYield: 60,
      prestige: { era: 1 },
      floors: [
        { id: "b1", code: "B1", name: "指挥大厅", unlocked: true, level: 1, maxLevel: 10, nextUpgradeCost: 70, discountedUnlockCost: 0, minEra: 1 },
        { id: "b3", code: "B3", name: "茶水层", unlocked: false, level: 0, maxLevel: 10, nextUpgradeCost: null, discountedUnlockCost: 80, minEra: 1 },
        { id: "b11", code: "B11", name: "光子层", unlocked: false, level: 0, maxLevel: 10, nextUpgradeCost: null, discountedUnlockCost: 6800, minEra: 2 },
      ],
      crew: [{ id: "drill_zhuang", name: "钻头大壮", owned: false, recruitCost: 100 }],
      tech: [{ id: "battery", name: "离线蓄能电池", level: 0, nextCost: 50 }],
    },
  } as unknown as BunkerAppData;

  it("counts pending collect toward affordability and picks nearest goal", () => {
    const goal = computeNextGoal(base);
    // 可用 = 50+30=80：研发 50 与升级 70、开挖 80 均可负担，差额同为 0 时取最便宜
    expect(goal?.kind).toBe("tech");
    expect(goal?.missing).toBe(0);
    expect(goal?.etaMinutes).toBe(0);
  });

  it("reports missing points and ETA from hourly yield", () => {
    const poor = { ...base, points: 0, bunker: { ...base.bunker, pendingCollect: 0 } } as unknown as BunkerAppData;
    const goal = computeNextGoal(poor);
    expect(goal?.kind).toBe("tech");
    expect(goal?.missing).toBe(50);
    expect(goal?.etaMinutes).toBe(50);
  });

  it("computes 6-stage Empire progression across Bunker -> Ascension -> Starship -> Station -> Galaxy -> Singularity", () => {
    const early = {
      bunker: {
        deepestCode: "B3",
        prestige: { era: 1, curTotalUndergroundLevel: 10, reqTotalUndergroundLevel: 70 },
        floors: [
          { id: "surface", unlocked: true, level: 2 },
          { id: "m1", unlocked: true, level: 2 },
          { id: "b1", unlocked: true, level: 3 },
          { id: "b2", unlocked: true, level: 3 },
          { id: "b3", unlocked: true, level: 2 },
        ],
        crew: [],
        chips: [],
      },
    } as unknown as BunkerAppData;
    const p1 = computeEmpireProgress(early);
    expect(p1.stages).toHaveLength(6);
    expect(p1.currentStage.id).toBe("stage_1_bunker");
    expect(p1.completedCount).toBe(0);

    const late = {
      bunker: {
        deepestCode: "B15",
        prestige: { era: 4, curTotalUndergroundLevel: 180, reqTotalUndergroundLevel: 120 },
        floors: Array.from({ length: 15 }, (_, i) => ({ id: `b${i + 1}`, unlocked: true, level: 12 })),
        crew: [{ id: "tea_ju", owned: true, stars: 6 }],
        chips: [{ id: "gold_prism", owned: true, level: 15 }],
      },
      starship: { launched: true, hullTier: 4, seatedCount: 6, decks: Array.from({ length: 6 }, () => ({ unlocked: true, level: 6 })) },
      station: { launched: true, unlockedModuleCount: 6, colonyReadinessPct: 100 },
      galaxy: { conqueredCount: 6, totalPlanets: 6, planets: [{ id: "p6_gaia", conquered: true }] },
    } as unknown as BunkerAppData;
    const p6 = computeEmpireProgress(late);
    expect(p6.completedCount).toBe(6);
    expect(p6.overallPct).toBe(100);
    expect(p6.currentStage.id).toBe("stage_6_singularity");
  });

  it("computes trackable goals with exact missing material breakdowns and jump keys", () => {
    const sample = {
      points: 1200,
      bunker: {
        prosperity: 400,
        prestige: {
          era: 2,
          starCores: 1,
          canAscend: false,
          unlockedUnderground: 8,
          reqUnderground: 10,
          reqCapstoneCode: "B12",
          curCapstoneLevel: 4,
          reqCapstoneLevel: 6,
          reqB10Level: 6,
          curB10Level: 6,
          curTotalUndergroundLevel: 60,
          reqTotalUndergroundLevel: 85,
          reqProsperity: 900,
        },
        floors: [
          { id: "b9", code: "B9", name: "深层机房", unlocked: false, eraLocked: false, minEra: 1, discountedUnlockCost: 3500 },
        ],
        materials: {
          chipDust: 20,
          promoBadges: 3,
          computeBeacons: 2,
          xenoGenes: 40,
          gaiaCores: 1,
        },
        crew: [
          {
            id: "tea_ju",
            name: "奶茶橘猫",
            owned: true,
            stars: 5,
            shards: 45,
            nextStarReq: { shards: 60, promoBadges: 6, xenoGenes: 50, starCores: 2 },
          },
        ],
        chips: [
          {
            id: "gold_prism",
            name: "金棱芯片",
            owned: true,
            count: 2,
            level: 14,
            equippedOn: [{ floorId: "b1", slotIndex: 0 }],
            nextUpgradeReq: { dust: 80, duplicates: 1, latticeCores: 5, cryoCrystals: 30, starCores: 2, isBreakthrough: true, targetTierTag: "UR" },
          },
        ],
      },
      starship: {
        launched: true,
        hullTier: 2,
        totalDeckLevel: 14,
        starDust: 1800,
        canAscendHull: false,
        nextHullClass: {
          tier: 3,
          name: "指挥舰",
          nameEn: "Command Cruiser",
          reqTotalDeckLevel: 20,
          costStarDust: 2400,
          costHullPlates: 10,
          costCryoCrystals: 0,
          costXenoGenes: 160,
          costAntimatterAlloy: 0,
          costNebulaCapacitors: 0,
          costStarCores: 3,
        },
      },
      station: {
        launched: true,
        orbitAlloy: 150,
        modules: [{ id: "command_ring", unlocked: true }],
        research: [{ id: "colony_survey", level: 2 }],
        foundryRecipes: [
          { id: "craft_gaia_singularity", costOrbitAlloy: 240, costGaiaCores: 2, canCraft: false },
        ],
      },
      galaxy: {
        baseFleetPower: 5200,
        planets: [
          { id: "p1_crimson", code: "P1", name: "赤岩矿星", nameEn: "Crimson", surveyed: true, conquered: true },
          {
            id: "p2_cryo",
            code: "P2",
            name: "极寒冰月",
            nameEn: "Cryo Moon",
            prevPlanetId: "p1_crimson",
            surveyed: false,
            conquered: false,
            canSurvey: false,
            reqHullTier: 2,
            reqStationSurveyLv: 1,
            surveyChartsCost: 5,
            conquestPodsCost: 2,
            reqFleetPower: 6000,
          },
        ],
      },
    } as unknown as BunkerAppData;

    const goals = computeTrackableGoals(sample);
    const ids = goals.map((g) => g.id);
    expect(ids).toEqual([
      "dig:b9",
      "ascend:era3",
      "starship:hull:3",
      "station:gaia_forge",
      "galaxy:survey:p2_cryo",
      "crew:tea_ju",
      "chip:gold_prism",
    ]);

    const hullGoal = goals.find((g) => g.id === "starship:hull:3")!;
    expect(hullGoal.ready).toBe(false);
    expect(hullGoal.requirements.find((r) => r.id === "hull_promo")).toMatchObject({ current: 3, target: 10, done: false, matKey: "promoBadges" });
    expect(hullGoal.requirements.find((r) => r.id === "hull_xeno")).toMatchObject({ current: 40, target: 160, done: false, matKey: "xenoGenes" });

    const surveyGoal = goals.find((g) => g.id === "galaxy:survey:p2_cryo")!;
    expect(surveyGoal.requirements.find((r) => r.id === "p_beacon")).toMatchObject({ current: 2, target: 5, done: false, matKey: "computeBeacons" });
    expect(surveyGoal.requirements.find((r) => r.id === "p_hull")?.done).toBe(true);

    const gaiaGoal = goals.find((g) => g.id === "station:gaia_forge")!;
    expect(gaiaGoal.requirements.find((r) => r.id === "gaia_core")).toMatchObject({ current: 1, target: 2, done: false, matKey: "gaiaCores" });
  });
});
