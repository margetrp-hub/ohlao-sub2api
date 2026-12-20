import { describe, expect, it } from "vitest";
import {
  ALLOWED_GAME_ROUTES,
  formatTokens,
  normalizePalette,
  normalizePeriod,
  normalizeTab,
  normalizeTheme,
} from "../core/runtime";
import { formatLotteryReason } from "../views/LotteryView";

describe("runtime helpers", () => {
  it("normalizes theme, tab, and period with safe defaults", () => {
    expect(normalizeTheme("PEARL")).toBe("pearl");
    expect(normalizeTheme("pearl")).toBe("pearl");
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("invalid")).toBe("light");

    for (const p of [
      "black-gold",
      "liquid-glass",
      "wasteland-industrial",
      "neutral-black",
      "vermilion",
      "mineral",
      "cobalt",
      "iris",
    ]) {
      expect(normalizePalette(p)).toBe(p);
    }
    expect(normalizePalette("unknown-palette")).toBe("black-gold");

    expect(normalizeTab("lottery")).toBe("lottery");
    expect(normalizeTab("workstation")).toBe("workstation");
    expect(normalizeTab("unknown")).toBe("office");

    expect(normalizePeriod("today")).toBe("today");
    expect(normalizePeriod("month")).toBe("month");
    expect(normalizePeriod("other")).toBe("week");
  });

  it("formats token numbers compactly", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(840)).toBe("840");
    expect(formatTokens(12_500)).toBe("12.5k");
    expect(formatTokens(2_400_000)).toBe("2.4M");
  });

  it("formats lottery disabled and backend reason codes cleanly in Chinese", () => {
    expect(formatLotteryReason("lottery_disabled")).toContain("试玩休眠");
    expect(formatLotteryReason("daily_limit_reached")).toContain("上限");
    expect(formatLotteryReason("some_unknown_code")).toContain("试玩休眠");
    expect(formatLotteryReason("今日全站奖池已达预算上限")).toBe("今日全站奖池已达预算上限");
    expect(formatLotteryReason("")).toContain("试玩休眠");
  });

  it("includes /login in ALLOWED_GAME_ROUTES for logged-out CTA navigation", () => {
    expect(ALLOWED_GAME_ROUTES.has("/login")).toBe(true);
    expect(ALLOWED_GAME_ROUTES.has("/studio")).toBe(true);
    expect(ALLOWED_GAME_ROUTES.has("/purchase")).toBe(true);
  });
});
