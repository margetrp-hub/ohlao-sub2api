import { describe, expect, it } from "vitest";
import { formatTokens, normalizePeriod, normalizeTab, normalizeTheme } from "../core/runtime";

describe("runtime helpers", () => {
  it("normalizes theme, tab, and period with safe defaults", () => {
    expect(normalizeTheme("PEARL")).toBe("pearl");
    expect(normalizeTheme("ocean")).toBe("ocean");
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("invalid")).toBe("light");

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
});
