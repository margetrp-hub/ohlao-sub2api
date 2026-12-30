import { describe, expect, it } from "vitest";
import {
  POWER_RANK_ORDER,
  chipRankForItem,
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
    expect(floorRankForLevel(25, true)).toMatchObject({ tier: "SSS", nextTier: null, pct: 100 });
    expect(floorRankForLevel(35, true).tier).toBe("SSS");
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
});
