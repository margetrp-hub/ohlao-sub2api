import { describe, expect, it } from "vitest";
import { randomCheerPhrase, randomPokePhrase } from "../data/workerPhrases";
import { computeNetbarLayout, WORLD } from "../engine/netbar/manifest";
import {
  computeAdaptiveHallMetrics,
  fitCanvasLabel,
  type LabelMeasureContext,
} from "../engine/netbar/NetbarCanvas";

describe("computeNetbarLayout widescreen zero-letterbox logic", () => {
  it("fills standard 4:3 viewports using native 1280x960 composition", () => {
    const layout = computeNetbarLayout(1280, 960);
    expect(layout.viewW).toBe(1280);
    expect(layout.viewH).toBe(960);
    expect(layout.offsetX).toBe(0);
    expect(layout.compactT).toBe(0);
    expect(layout.slots).toHaveLength(10);
  });

  it("eliminates horizontal black bars on 1600x900 desktop stage while keeping all 10 stations inside bounds", () => {
    // 1600x900 desktop Bento stage width/height is roughly 1234x654
    const layout = computeNetbarLayout(1234, 654);
    expect(layout.viewW).toBe(1280);
    expect(layout.viewH).toBe(678);
    expect(layout.offsetX).toBe(0);
    expect(Math.abs(layout.scaleX - layout.scaleY)).toBeLessThan(0.005);

    const frontStations = layout.slots.filter((s) => s.row === "front");
    const backStations = layout.slots.filter((s) => s.row === "back");
    expect(backStations).toHaveLength(5);
    expect(frontStations).toHaveLength(5);

    for (const s of layout.slots) {
      const top = s.y + 78 * s.scale;
      const bottom = s.y + 1128 * s.scale;
      expect(top).toBeGreaterThan(220); // never overlaps neon sign / cow boss bar
      expect(bottom).toBeLessThan(layout.viewH); // bottom podium stays unclipped
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x + 1206 * s.scale).toBeLessThanOrEqual(WORLD.width);
    }
  });

  it("extends side wings symmetrically on ultrawide screens (21:9)", () => {
    const layout = computeNetbarLayout(2100, 700);
    expect(layout.viewH).toBe(636);
    expect(layout.viewW).toBeGreaterThan(1280);
    expect(layout.offsetX).toBeGreaterThan(0);
    expect(Math.round(layout.scaleX * layout.viewW)).toBe(2100);
    expect(Math.round(layout.scaleY * layout.viewH)).toBe(700);
  });
});

describe("NetbarCanvas adaptive hall metrics & desk nameplate fitting", () => {
  it("expands hall width dynamically on widescreen ratios to match viewport with zero black bars", () => {
    const regular = computeAdaptiveHallMetrics(1280 / 840);
    expect(regular.hallWidth).toBe(1280);
    expect(regular.hallHeight).toBe(840);
    expect(regular.extraX).toBe(0);

    const wide169 = computeAdaptiveHallMetrics(1920 / 1080);
    expect(wide169.hallWidth).toBeGreaterThan(1280);
    expect(wide169.slots).toHaveLength(10);
    expect(Math.abs(wide169.hallWidth / wide169.hallHeight - 1920 / 1080)).toBeLessThan(0.03);

    const ultra219 = computeAdaptiveHallMetrics(2100 / 900);
    expect(ultra219.hallWidth).toBeLessThanOrEqual(1560);
    expect(ultra219.extraX).toBeGreaterThan(0);
    for (const slot of ultra219.slots) {
      expect(slot.x).toBeGreaterThanOrEqual(0);
      expect(slot.x + 1254 * slot.scale).toBeLessThanOrEqual(ultra219.hallWidth);
    }
  });

  it("renders full player labels like 玩家 272 and 玩家 1089 without false ellipsis truncation", () => {
    const fakeCtx: LabelMeasureContext = {
      font: "600 44px sans-serif",
      measureText(text: string) {
        const match = /(\d+)px/.exec(this.font);
        const px = match ? Number(match[1]) : 44;
        let width = 0;
        for (const ch of text) {
          width += /[\x00-\x7f]/.test(ch) ? px * 0.56 : px * 0.96;
        }
        return { width };
      },
    };

    const short = fitCanvasLabel(fakeCtx, "玩家 272", 326, 44, 28);
    expect(short.text).toBe("玩家 272");
    expect(short.fontPx).toBe(44);

    const medium = fitCanvasLabel(fakeCtx, "玩家 1089", 326, 44, 28);
    expect(medium.text).toBe("玩家 1089");
    expect(medium.fontPx).toBe(44);

    const twelveChars = fitCanvasLabel(fakeCtx, "凌晨三点算力不掉线冲锋队", 326, 44, 28);
    expect(twelveChars.fontPx).toBe(28);
    expect(twelveChars.text).toBe("凌晨三点算力不掉线冲锋队");

    const ultraLongName = fitCanvasLabel(fakeCtx, "凌晨三点半依然坚持全速冲榜的算力特攻队", 326, 44, 28);
    expect(ultraLongName.fontPx).toBe(28);
    expect(ultraLongName.text.endsWith("…")).toBe(true);
  });

  it("produces lively horse poke and cheer reaction phrases across modes and combos", () => {
    for (const mode of ["working", "overdrive", "gaming", "sleep"] as const) {
      expect(randomPokePhrase(mode, false, 1, () => 0.1).length).toBeGreaterThan(2);
    }
    const comboLine = randomPokePhrase("working", false, 5, () => 0);
    expect(comboLine.length).toBeGreaterThan(2);
    expect(comboLine).toMatch(/连戳|手速|连击/);
    expect(randomCheerPhrase(() => 0).length).toBeGreaterThan(2);
  });
});
