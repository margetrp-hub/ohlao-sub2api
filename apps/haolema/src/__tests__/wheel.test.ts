import { describe, expect, it } from "vitest";
import {
  buildWheelSegments,
  FALLBACK_WHEEL_SEGMENTS,
  resolveTargetSegmentIndex,
} from "../engine/wheel/LuckyWheelCanvas";
import type { LotteryDrawnPrize, LotteryPrizePublic } from "../types";

describe("LuckyWheelCanvas prize mapping", () => {
  it("falls back to preview segments when backend prizes are empty", () => {
    expect(buildWheelSegments([])).toEqual(FALLBACK_WHEEL_SEGMENTS);
    expect(buildWheelSegments(null)).toEqual(FALLBACK_WHEEL_SEGMENTS);
  });

  it("maps backend lottery prizes and resolves highest-value target index", () => {
    const prizes: LotteryPrizePublic[] = [
      { id: "p_empty", label: "谢谢参与", detail: "再接再厉", kind: "empty", value: 0, probabilityPercent: 50, dailyStock: 0 },
      { id: "p_pts", label: "+150 积分", detail: "积分回血", kind: "points", value: 150, probabilityPercent: 30, dailyStock: 0 },
      { id: "p_bal1", label: "$1.00", detail: "账户余额", kind: "balance", value: 1, probabilityPercent: 15, dailyStock: 10 },
      { id: "p_bal5", label: "$5.00", detail: "头奖余额", kind: "balance", value: 5, probabilityPercent: 5, dailyStock: 2 },
    ];

    const segs = buildWheelSegments(prizes);
    expect(segs).toHaveLength(4);
    expect(segs[3].highlight).toBe(true);
    expect(segs[0].highlight).toBe(false);

    const results: LotteryDrawnPrize[] = [
      { id: "p_empty", label: "谢谢参与", detail: "", kind: "empty", value: 0, grantStatus: "ok" },
      { id: "p_pts", label: "+150 积分", detail: "", kind: "points", value: 150, grantStatus: "ok" },
      { id: "p_bal5", label: "$5.00", detail: "", kind: "balance", value: 5, grantStatus: "ok" },
    ];
    expect(resolveTargetSegmentIndex(segs, results)).toBe(3);

    const ptsOnly: LotteryDrawnPrize[] = [
      { id: "p_empty", label: "谢谢参与", detail: "", kind: "empty", value: 0, grantStatus: "ok" },
      { id: "p_pts", label: "+150 积分", detail: "", kind: "points", value: 150, grantStatus: "ok" },
    ];
    expect(resolveTargetSegmentIndex(segs, ptsOnly)).toBe(1);
  });
});
