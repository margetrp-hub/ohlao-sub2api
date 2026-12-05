import { describe, expect, it } from "vitest";
import { BANK_MS, PREPARE_MS, RECOVERY_MS, ROUND_MS, SlackRound } from "../practice/rules";

describe("SlackRound rules", () => {
  const inspections = [{ warning: 5_000, start: 6_500, end: 8_000 }];

  it("banks pending slack earnings safely after switching back to work", () => {
    const start = 1_000;
    const round = new SlackRound(start, inspections);
    round.setSlacking(true, start + PREPARE_MS + 100);
    const snap = round.advance(start + PREPARE_MS + 2_100);
    expect(snap.slacking).toBe(true);
    expect(snap.pending).toBeGreaterThan(0);

    round.setSlacking(false, start + PREPARE_MS + 2_100);
    const bankedSnap = round.advance(start + PREPARE_MS + 2_100 + BANK_MS);
    expect(bankedSnap.pending).toBe(0);
    expect(bankedSnap.banked).toBeGreaterThan(0);
    expect(bankedSnap.banks).toBe(1);
  });

  it("catches slacking during boss inspection and triggers recovery lock", () => {
    const start = 0;
    const round = new SlackRound(start, inspections);
    round.setSlacking(true, PREPARE_MS + 4_000);
    const caught = round.advance(PREPARE_MS + 6_600);
    expect(caught.catches).toBe(1);
    expect(caught.slacking).toBe(false);
    expect(caught.pending).toBe(0);
    expect(caught.lost).toBeGreaterThan(0);
    expect(caught.recovery).toBe(RECOVERY_MS - 100);

    const finished = round.advance(PREPARE_MS + ROUND_MS);
    expect(finished.phase).toBe("finished");
    expect(finished.valid).toBe(false);
  });
});
