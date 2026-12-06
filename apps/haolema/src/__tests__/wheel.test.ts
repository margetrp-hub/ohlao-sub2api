import { describe, expect, it } from "vitest";
import {
  buildWheelSegments,
  FALLBACK_WHEEL_SEGMENTS,
  formatWheelPrizeCopy,
  resolveSegmentTones,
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

  it("extracts concise non-truncated prize copy and colors odd 5-segment rings without adjacent collisions", () => {
    const liveFive: LotteryPrizePublic[] = [
      { id: "p1", label: "谢谢参与", detail: "积攒好运，下一发更欧", kind: "empty", value: 0, probabilityPercent: 45, dailyStock: 0 },
      { id: "p2", label: "30 积分回血", detail: "返还 30 账户积分", kind: "points", value: 30, probabilityPercent: 30, dailyStock: 0 },
      { id: "p3", label: "$0.20 额度", detail: "实时到账账户余额 $0.20", kind: "balance", value: 0.2, probabilityPercent: 18, dailyStock: 0 },
      { id: "p4", label: "$1.00 额度", detail: "实时到账账户余额 $1.00", kind: "balance", value: 1, probabilityPercent: 6, dailyStock: 0 },
      { id: "p5", label: "$5.00 锦鲤额度", detail: "实时到账账户余额 $5.00", kind: "balance", value: 5, probabilityPercent: 1, dailyStock: 0 },
    ];
    const segs = buildWheelSegments(liveFive);
    const copies = segs.map(formatWheelPrizeCopy);
    expect(copies).toEqual([
      { headline: "谢谢参与", caption: "下次更欧" },
      { headline: "+30", caption: "积分回血" },
      { headline: "$0.20", caption: "实时额度" },
      { headline: "$1.00", caption: "实时额度" },
      { headline: "$5.00", caption: "锦鲤额度" },
    ]);
    for (const c of copies) {
      expect(c.headline).not.toContain("…");
      expect(c.caption).not.toContain("…");
    }

    // 验证全普通无头奖的奇数 5 扇区首尾和相邻扇区无同色
    const oddPlain = resolveSegmentTones(5, [false, false, false, false, false]);
    expect(oddPlain).toHaveLength(5);
    for (let i = 0; i < oddPlain.length; i += 1) {
      const next = oddPlain[(i + 1) % oddPlain.length];
      expect(oddPlain[i]).not.toBe(next);
    }

    // 验证包含头奖时的 5 扇区分色
    const oddWithJackpot = resolveSegmentTones(
      5,
      segs.map((s) => s.highlight),
    );
    expect(oddWithJackpot[4]).toBe("jackpot");
    for (let i = 0; i < oddWithJackpot.length; i += 1) {
      const next = oddWithJackpot[(i + 1) % oddWithJackpot.length];
      if (oddWithJackpot[i] !== "jackpot" && next !== "jackpot") {
        expect(oddWithJackpot[i]).not.toBe(next);
      }
    }
  });
});
