import { afterEach, describe, expect, it, vi } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import { crewRankForStars } from "../utils";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Haolema 2.0 Stage 1 progression, build queue, cultivation & foundry", () => {
  it("enforces TokenCoin naming, <=5m free finish, and Sub2API compute speedup", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = gw.seedDemoV2();
    expect(seeded.pointsLabel).toBe("词元币");

    const bunkerJob = seeded.bunker.engineeringQueue?.jobs.find((j) => j.realm === "bunker");
    expect(bunkerJob?.freeFinish).toBe(true);
    const prevB3Lv = seeded.bunker.floors.find((f) => f.id === "b3")!.level;

    // Free finish <= 5m job immediately settles the floor upgrade
    const freeRes = await gw.speedupJob(bunkerJob!.id, "free");
    expect(freeRes.ok).toBe(true);
    expect(freeRes.completed).toBe(true);
    expect(freeRes.data.bunker.floors.find((f) => f.id === "b3")!.level).toBe(prevB3Lv + 1);

    // Compute speedup finishes the long Starship job and consumes speedup pool
    const shipJob = freeRes.data.bunker.engineeringQueue?.jobs.find((j) => j.realm === "starship");
    expect(shipJob).toBeTruthy();
    expect(shipJob?.freeFinish).toBe(false);
    const poolBefore = freeRes.data.bunker.engineeringQueue!.speedupSeconds;
    const boostRes = await gw.speedupJob(shipJob!.id, "speedup");
    expect(boostRes.ok).toBe(true);
    expect(boostRes.completed).toBe(true);
    expect(boostRes.data.bunker.engineeringQueue!.speedupSeconds).toBeLessThan(poolBefore);
  });

  it("enforces Ticket-only Gacha and daily capped 150/300 TokenCoin exchange", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = gw.seedDemoV2();
    const pts0 = seeded.points;
    const tix0 = seeded.bunker.gacha.tickets;

    // Exchange 1: 150 TC -> +1 ticket
    const ex1 = await gw.exchangeGachaTicket();
    expect(ex1.ok).toBe(true);
    expect(ex1.data.points).toBe(pts0 - 150);
    expect(ex1.data.bunker.gacha.tickets).toBe(tix0 + 1);

    // Exchange 2: 300 TC -> +1 ticket
    const ex2 = await gw.exchangeGachaTicket();
    expect(ex2.ok).toBe(true);
    expect(ex2.data.points).toBe(pts0 - 450);
    expect(ex2.data.bunker.gacha.tickets).toBe(tix0 + 2);

    // Exchange 3 blocked by daily cap (2/2)
    const ex3 = await gw.exchangeGachaTicket();
    expect(ex3.ok).toBe(false);

    // Attempting 50-pull with < 50 tickets fails even with ample TokenCoins
    const blockedRoll = await gw.rollGacha(50);
    expect(blockedRoll.ok).toBe(false);
  });

  it("supports SR/SSR shard synthesis, 6★ EX crew awakening, Chip Dust/UR ascension, VIP rank breakthrough, and Station Timed Foundry", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = gw.seedDemoV2();

    // 1. SSR Crew Shard Synthesis (tensor_sage seeded with 60 shards)
    const synth = await gw.recruitCrew("tensor_sage");
    expect(synth.ok).toBe(true);
    expect(synth.data.bunker.crew.find((c) => c.id === "tensor_sage")?.owned).toBe(true);

    // 2. Crew 5★ -> 6★ EX Awakening (tea_ju seeded at 5★ + 130 shards + materials)
    const awaken = await gw.starUpCrew("tea_ju");
    expect(awaken.ok).toBe(true);
    const tea = awaken.data.bunker.crew.find((c) => c.id === "tea_ju")!;
    expect(tea.stars).toBe(6);
    expect(tea.awakened).toBe(true);
    expect(crewRankForStars(6, true)).toBe("EX");
    expect(awaken.data.bunker.awakenedAuraPct).toBeGreaterThanOrEqual(5);

    // 3. Chip Dismantle -> ChipDust & Lv.14 -> Lv.15 UR Ascension
    const dustBefore = awaken.data.bunker.materials!.chipDust;
    const dis = await gw.dismantleChip("copper_turbo", false);
    expect(dis.ok).toBe(true);
    expect(dis.gainDust).toBe(15);
    expect(dis.data.bunker.materials!.chipDust).toBe(dustBefore + 15);

    const urUp = await gw.upgradeChip("gold_prism");
    expect(urUp.ok).toBe(true);
    const prism = urUp.data.bunker.chips.find((c) => c.id === "gold_prism")!;
    expect(prism.level).toBe(15);
    expect(prism.isUr).toBe(true);
    expect(prism.grade).toBe("UR");

    // 4. AI Squad Rank Breakthrough (cmei at Rank 0 Lv.10 cap -> Rank 1 核心)
    const bt = await gw.breakthroughVip("cmei");
    expect(bt.ok).toBe(true);
    const cmei = bt.data.bunker.vips.find((v) => v.id === "cmei")!;
    expect(cmei.rank).toBe(1);
    expect(cmei.rankTitle).toBe("核心");

    // 5. Station Timed Foundry: claim ready job, assign 4★+ crew, start new craft
    const badgesBefore = bt.data.bunker.materials!.promoBadges;
    const claimF = await gw.claimStationFoundry("");
    expect(claimF.ok).toBe(true);
    expect(claimF.claimedCount).toBe(1);
    expect(claimF.data.bunker.materials!.promoBadges).toBeGreaterThan(badgesBefore);

    const assign = await gw.assignStationCrew("tea_ju");
    expect(assign.ok).toBe(true);
    expect(assign.data.station?.assignedCrewId).toBe("tea_ju");

    const startF = await gw.startStationFoundry("craft_promo_badge");
    expect(startF.ok).toBe(true);
    expect(startF.data.station?.foundryQueue?.length).toBeGreaterThanOrEqual(2);
  });
});
