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
    expect(admiral?.recruitCost).toBe(0); // 2.0: SSR acquired via shard synthesis
    expect(admiral?.synthShards).toBe(60);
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

  it("legacy pre-v3 save balances are squished, not carried over inflated", async () => {
    const legacy = JSON.stringify({
      day: "2020-01-01",
      points: 1_000_000,
      starCores: 500,
      totalStarCoresEarned: 500,
      vipInvites: 100,
      gacha: { tickets: 500, totalRolls: 0, pitySr: 0, pitySsr: 0 },
      economyVersion: 2,
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: legacy });
    const client = await freshClient();
    const data = await client.fetchBunker();
    // v3 squish: 6000 + sqrt(994000)*32 ≈ 37904, capped <= 40,000; starCores <= 40
    expect(data.points).toBeLessThanOrEqual(40_000);
    expect(data.points).toBeGreaterThan(6_000);
    expect(data.bunker.prestige.starCores).toBeLessThanOrEqual(40);
  });

  it("enforces v3 exploit guards: B6 alchemy gate, daily VIP invite cap (10), and weekly SSR forge cap (3)", async () => {
    const seed = JSON.stringify({
      economyVersion: 3,
      era: 1,
      points: 20_000,
      vipInvites: 25,
      chips: { gold_prism: { count: 25, level: 1 } },
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: seed });
    const client = await freshClient();
    await client.discover();

    // B6 not unlocked -> Alchemy must reject
    const lockedAlch = await client.brewAlchemy({ temp: "balanced", context: "128k", batch: "steady" });
    expect(lockedAlch.ok).toBe(false);

    // VIP invite daily cap = 10
    const inv1 = await client.greetAiVip("cmei", true, false, 15);
    expect(inv1.ok).toBe(true);
    expect(inv1.invitedCount).toBe(10);
    const inv2 = await client.greetAiVip("cmei", true, false, 1);
    expect(inv2.ok).toBe(false);

    // SSR -> StarCore forge: 4 surplus per core, capped at 3/week
    const batchForge = await client.forgeChipsBatch({ includeSsr: true });
    expect(batchForge.ok).toBe(true);
    expect(batchForge.forgedCount).toBe(3);
    const blockedForge = await client.forgeChip("gold_prism");
    expect(blockedForge.ok).toBe(false);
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

describe("gateway gameplay parity paths (doubao x1.25, expedition claim, ascension, 10-pull pity)", () => {
  it("doubao advisor multiplies checkin and neighbor-help points by exactly 1.25x", async () => {
    const seed = JSON.stringify({
      economyVersion: 2,
      era: 1,
      points: 500,
      advisorVipId: "doubao",
      vipAffinity: { doubao: 200 },
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: seed });
    const client = await freshClient();
    await client.discover();
    const chk = await client.checkin();
    expect(chk.alreadyDone).toBe(false);
    // Day-1 base 15 * 1.25 = 18.75 -> 19
    expect(chk.awarded).toBe(19);

    const help = await client.helpNeighbor("neighbor-1", "隔壁老王");
    expect(help.ok).toBe(true);
    // Neighbor help base 18 * 1.25 = 22.5 -> 23 (verified by net points delta)
    expect(help.data.points).toBe(500 + 19 + 23);
  });

  it("expedition start and claim pays out loot and frees active slot", async () => {
    const now = Date.now();
    const seed = JSON.stringify({
      economyVersion: 2,
      era: 1,
      points: 200,
      crew: { wrench_qiang: { stars: 5, shards: 0, assignedFloor: "b2" } },
      expeditions: [
        {
          id: "exp-ready-1",
          missionId: "exp_15m",
          crewId: "wrench_qiang",
          startedAt: now - 3600_000,
          endsAt: now - 1000,
        },
      ],
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: seed });
    const client = await freshClient();
    await client.discover();
    const before = await client.fetchBunker();
    expect(before.bunker.expeditions.readyCount).toBe(1);

    const claimed = await client.claimExpedition("exp-ready-1");
    expect(claimed.ok).toBe(true);
    expect(claimed.data.points).toBeGreaterThan(200);
    expect(claimed.data.bunker.expeditions.active).toHaveLength(0);
    expect(claimed.data.bunker.expeditions.readyCount).toBe(0);
  });

  it("ascension succeeds once all 4 gates pass, opens B11-B12, resets floors, and retains crew/chips/tech/relics", async () => {
    const floors: Record<string, { unlocked: boolean; level: number; chips: string[] }> = {
      surface: { unlocked: true, level: 5, chips: [] },
      m1: { unlocked: true, level: 5, chips: [] },
    };
    for (let i = 1; i <= 10; i++) {
      floors[`b${i}`] = { unlocked: true, level: i === 10 ? 10 : 7, chips: [] };
    }
    const seed = JSON.stringify({
      economyVersion: 2,
      era: 1,
      points: 5000,
      starCores: 10,
      totalStarCoresEarned: 10,
      coreOverdriveRank: 3,
      floors,
      crew: {
        wrench_qiang: { stars: 5, shards: 3, assignedFloor: "b2" },
        tea_ju: { stars: 4, shards: 2, assignedFloor: "b3" },
        drill_zhuang: { stars: 4, shards: 1, assignedFloor: "b4" },
        code_xiaoma: { stars: 3, shards: 0, assignedFloor: "b1" },
        cryo_chen: { stars: 3, shards: 0, assignedFloor: "b5" },
        alch_laoma: { stars: 3, shards: 0, assignedFloor: "b6" },
        vault_guard: { stars: 3, shards: 0, assignedFloor: "b7" },
        tensor_sage: { stars: 3, shards: 0, assignedFloor: "b8" },
        dyson_chief: { stars: 3, shards: 0, assignedFloor: "b9" },
        star_admiral: { stars: 3, shards: 0, assignedFloor: "b10" },
      },
      chips: { gold_prism: { count: 2, level: 4 } },
      tech: { drilling: 5 },
      relics: { relic_drill: 2 },
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: seed });
    const client = await freshClient();
    await client.discover();
    const before = await client.fetchBunker();
    expect(before.bunker.prestige.canAscend).toBe(true);

    const asc = await client.ascendBunker();
    expect(asc.ok).toBe(true);
    expect(asc.data.bunker.prestige.era).toBe(2);
    expect(asc.data.bunker.prestige.starCores).toBeGreaterThan(10);
    // Floor levels reset to starter state; B11 & B12 unlock from Era Seal
    expect(asc.data.bunker.floors.find((f) => f.id === "b10")?.unlocked).toBe(false);
    expect(asc.data.bunker.floors.find((f) => f.id === "b11")?.eraLocked).toBe(false);
    expect(asc.data.bunker.floors.find((f) => f.id === "b12")?.eraLocked).toBe(false);
    expect(asc.data.bunker.floors.find((f) => f.id === "b13")?.eraLocked).toBe(true);
    // Crew stars, chips, tech, relics, and coreOverdrive persist 100%
    expect(asc.data.bunker.crew.find((c) => c.id === "wrench_qiang")?.stars).toBe(5);
    expect(asc.data.bunker.chips.find((c) => c.id === "gold_prism")?.level).toBe(4);
    expect(asc.data.bunker.tech.find((t) => t.id === "drilling")?.level).toBe(5);
    expect(asc.data.bunker.prestige.relics.find((r) => r.id === "relic_drill")?.level).toBe(2);
    expect(asc.data.bunker.coreOverdrive?.rank).toBe(3);
  });

  it("10-pull gacha guarantees at least 1 SR/SSR and 30-pull guarantees SSR", async () => {
    const seed = JSON.stringify({
      economyVersion: 2,
      era: 1,
      points: 10_000,
      gacha: { tickets: 50, totalRolls: 0, pitySr: 0, pitySsr: 0 },
    });
    installWindow("http://localhost/game/?demo=1", { oh_haolema_bunker_v4: seed });
    const client = await freshClient();
    await client.discover();
    // Force worst-case RNG (0.9999) so ONLY pity can trigger SR/SSR!
    vi.spyOn(Math, "random").mockReturnValue(0.9999);

    const ten = await client.rollGacha(10);
    expect(ten.ok).toBe(true);
    expect(ten.rewards).toHaveLength(10);
    expect(ten.rewards.some((r) => r.rarity === "SR" || r.rarity === "SSR")).toBe(true);

    // 20 more pulls (total 30) MUST trigger SSR pity even under worst-case RNG
    const r2 = await client.rollGacha(10);
    const r3 = await client.rollGacha(10);
    expect([...ten.rewards, ...r2.rewards, ...r3.rewards].some((r) => r.rarity === "SSR")).toBe(true);
  });
});
