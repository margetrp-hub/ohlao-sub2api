import { afterEach, describe, expect, it, vi } from "vitest";

// BunkerGatewayClient local/demo fallback: no backend, corrupted saves and
// legacy (pre-economy-v2) saves must all degrade to a playable local bunker
// instead of crashing or resurrecting inflated balances.

function installWindow(href: string, seed: Record<string, string> = {}) {
  const store = new Map(Object.entries(seed));
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  vi.stubGlobal("window", {
    localStorage,
    location: { href, origin: new URL(href).origin },
    addEventListener: () => undefined,
  });
  return store;
}

async function freshClient() {
  vi.resetModules();
  const mod = await import("../gatewayClient");
  return new mod.BunkerGatewayClient();
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("gateway demo fallback", () => {
  it("?demo=1 discovers demo mode without touching the network", async () => {
    installWindow("http://localhost/game/?demo=1");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const client = await freshClient();
    const caps = await client.discover();
    expect(caps.mode).toBe("demo");
    expect(caps.live).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("unreachable backend falls back to demo capabilities", async () => {
    installWindow("http://localhost/game/");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const client = await freshClient();
    const caps = await client.discover();
    expect(caps.mode).toBe("demo");
    expect(caps.features.bunker).toBe(true);
  });

  it("local bunker data has all 17 floors, backend crew prices and season rewards", async () => {
    installWindow("http://localhost/game/?demo=1");
    const client = await freshClient();
    await client.discover();
    const data = await client.fetchBunker();
    expect(data.bunker.floors).toHaveLength(17);
    expect(data.bunker.floors.filter((f) => f.unlocked).map((f) => f.id)).toEqual(
      expect.arrayContaining(["surface", "m1", "b1", "b2"]),
    );
    const admiral = data.bunker.crew.find((c) => c.id === "star_admiral");
    expect(admiral?.recruitCost).toBe(3400);
    const lv10 = data.bunker.season.rewards.find((r) => r.level === 10);
    expect(lv10?.points).toBe(105);
    expect(data.points).toBeGreaterThan(0);
  });

  it("demo ranking is self-consistent", async () => {
    installWindow("http://localhost/game/?demo=1");
    const client = await freshClient();
    await client.discover();
    const rank = await client.fetchRanking("week");
    expect(rank.live).toBe(false);
    expect(rank.players).toHaveLength(10);
    expect(rank.players[0].title).toBe("本周卷王");
    expect(rank.totalTokens).toBe(rank.players.reduce((s, p) => s + p.tokens, 0));
    expect(rank.players.filter((p) => p.self)).toHaveLength(1);
  });

  it("local checkin awards once and is idempotent the same day", async () => {
    installWindow("http://localhost/game/?demo=1");
    const client = await freshClient();
    await client.discover();
    const first = await client.checkin();
    expect(first.alreadyDone).toBe(false);
    expect(first.awarded).toBe(15);
    const second = await client.checkin();
    expect(second.alreadyDone).toBe(true);
    expect(second.awarded).toBe(0);
  });
});

describe("gateway save normalization", () => {
  it("corrupted localStorage JSON falls back to defaults", async () => {
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: "{not json!!" });
    const client = await freshClient();
    const data = await client.fetchBunker();
    expect(data.bunker.floors).toHaveLength(17);
    expect(data.points).toBe(95);
  });

  it("legacy pre-v2 save balances are squished, not carried over inflated", async () => {
    const legacy = JSON.stringify({
      day: "2020-01-01",
      points: 1_000_000,
      starCores: 500,
      totalStarCoresEarned: 500,
      vipInvites: 100,
      gacha: { tickets: 500, totalRolls: 0, pitySr: 0, pitySsr: 0 },
      economyVersion: 1,
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: legacy });
    const client = await freshClient();
    const data = await client.fetchBunker();
    // squish: 5000 + sqrt(995000)*40 ≈ 44900, hard-capped well below 1,000,000
    expect(data.points).toBeLessThan(60_000);
    expect(data.points).toBeGreaterThan(5_000);
  });

  it("era-locked floors in a tampered save are re-locked", async () => {
    const tampered = JSON.stringify({
      era: 1,
      economyVersion: 2,
      floors: { b15: { unlocked: true, level: 10, chips: [] } },
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: tampered });
    const client = await freshClient();
    const data = await client.fetchBunker();
    const b15 = data.bunker.floors.find((f) => f.id === "b15");
    expect(b15?.unlocked).toBe(false);
    expect(b15?.level).toBe(0);
  });
});
