import { describe, expect, it } from "vitest";
import { computeNetbarLayout, WORLD } from "../engine/netbar/manifest";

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
