import { describe, expect, it } from "vitest";
import { PREPARE_MS, SlackRound } from "../practice/rules";
import { RUNNER_MAX_SCORE, RUNNER_ROUND_MS, TokenRunnerRound } from "../practice/runnerRules";

describe("Dual-mode arcade engines", () => {
  it("claims bonus orb points safely inside SlackRound playing phase", () => {
    const round = new SlackRound(0, [{ warning: 8_000, start: 10_000, end: 12_000 }]);
    const before = round.claimBonus(55, 1_000);
    expect(before.pending).toBe(0);

    const active = round.claimBonus(55, PREPARE_MS + 500);
    expect(active.pending).toBe(55);

    const banked = round.advance(PREPARE_MS + 1_600);
    expect(banked.banked).toBe(55);
    expect(banked.banks).toBe(1);
  });

  it("scores token/ssr pickups with combo multipliers, shield magnet & bomb protection", () => {
    const r = new TokenRunnerRound(0, { autoSpawn: false });
    r.spawnItem({ kind: "token", x: 0.5, y: 0.85 });
    const s1 = r.advance(60);
    expect(s1.score).toBe(20);
    expect(s1.combo).toBe(1);

    // Trigger coffee shield then collide with bomb429 harmlessly
    r.spawnItem({ kind: "coffee", x: 0.5, y: 0.85 });
    const s2 = r.advance(120);
    expect(s2.shieldMs).toBeGreaterThan(4_000);
    expect(s2.score).toBe(55);

    r.spawnItem({ kind: "bomb429", x: 0.5, y: 0.85 });
    const s3 = r.advance(180);
    expect(s3.shieldMs).toBe(0);
    expect(s3.hits).toBe(0);
    expect(s3.score).toBe(55);

    // Without shield, bomb429 resets combo & subtracts up to 60 safely
    r.spawnItem({ kind: "bomb429", x: 0.5, y: 0.85 });
    const s4 = r.advance(240);
    expect(s4.hits).toBe(1);
    expect(s4.combo).toBe(0);
    expect(s4.score).toBe(0);

    const done = r.advance(RUNNER_ROUND_MS + 100);
    expect(done.phase).toBe("finished");
    expect(done.score).toBeLessThanOrEqual(RUNNER_MAX_SCORE);
  });
});
