import { afterEach, describe, expect, it, vi } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import { crewRankForStars } from "../utils";
import { foldLegacyMaterials } from "../v2Helpers";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Haolema 2.0 Stage 1 progression, build queue, cultivation & foundry", () => {
  it("enforces TokenCoin naming, instant zero-wait upgrades, legacy queue auto-settlement, and Foundry speedup", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = await gw.seedDemoV2();
    expect(seeded.pointsLabel).toBe("词元币");

    // Any legacy buildQueue jobs are immediately auto-settled on load (0 stuck build timers!)
    expect(seeded.bunker.engineeringQueue?.jobs.length ?? 0).toBe(0);

    // Floor & tech upgrades apply immediately with 0s wait
    const prevB3Lv = seeded.bunker.floors.find((f) => f.id === "b3")!.level;
    const upB3 = await gw.upgradeFloor("b3");
    expect(upB3.ok).toBe(true);
    expect(upB3.data.bunker.floors.find((f) => f.id === "b3")!.level).toBe(prevB3Lv + 1);
    expect(upB3.data.bunker.floors.find((f) => f.id === "b3")!.activeJob).toBeNull();

    // Sub2API compute speedup still accelerates timed Station Foundry crafting
    const activeFoundryJob = upB3.data.station?.foundryQueue?.find((j) => !j.ready);
    expect(activeFoundryJob).toBeTruthy();
    const poolBefore = upB3.data.bunker.engineeringQueue!.speedupSeconds;
    const boostRes = await gw.speedupJob(activeFoundryJob!.id, "speedup");
    expect(boostRes.ok).toBe(true);
    expect(boostRes.data.bunker.engineeringQueue!.speedupSeconds).toBeLessThanOrEqual(poolBefore);
  });

  it("enforces Ticket-only Gacha and daily capped 150/300 TokenCoin exchange", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = await gw.seedDemoV2();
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
    const seeded = await gw.seedDemoV2();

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

  it("supports Stage A Crew Lv.1..60 currency training, Token speedup on expeditions/voyages, and 4-Realm Empire Collect All", async () => {
    const gw = new BunkerGatewayClient();
    const seeded = await gw.seedDemoV2();

    // 1. Crew Lv.1 -> Lv.10 milestone training boosts powerPct and deducts TokenCoins
    const w0 = seeded.bunker.crew.find((c) => c.id === "wrench_qiang")!;
    expect(w0.level).toBe(1);
    const pts0 = seeded.points;
    const t1 = await gw.trainCrew("wrench_qiang", 5);
    expect(t1.ok).toBe(true);
    expect(t1.trainedLevels).toBe(5);
    expect(t1.newLevel).toBe(6);
    expect(t1.data.points).toBeLessThan(pts0);

    const t2 = await gw.trainCrew("wrench_qiang", 4);
    expect(t2.ok).toBe(true);
    expect(t2.newLevel).toBe(10);
    expect(t2.crossedMilestone).toBe(true);
    expect(t2.milestoneLevel).toBe(10);
    const w10 = t2.data.bunker.crew.find((c) => c.id === "wrench_qiang")!;
    expect(w10.powerPct).toBeGreaterThan(w0.powerPct);

    // 2. Token speedup pool accelerates active Bunker Expedition
    const expStart = await gw.startExpedition("exp_2h", "wrench_qiang");
    expect(expStart.ok).toBe(true);
    const activeExp = expStart.data.bunker.expeditions.active[0];
    expect(activeExp).toBeTruthy();
    const poolBefore = expStart.data.bunker.engineeringQueue!.speedupSeconds;
    const expBoost = await gw.speedupJob(activeExp.id, "speedup");
    expect(expBoost.ok).toBe(true);
    expect(expBoost.data.bunker.engineeringQueue!.speedupSeconds).toBeLessThanOrEqual(poolBefore);

    // 3. 4-Realm + Galaxy Planets atomic Empire Collect All
    const emp = await gw.empireCollectAll();
    expect(emp.ok).toBe(true);
    expect(emp.sourcesCollected).toBeGreaterThanOrEqual(2);
    expect(emp.bunkerPoints + emp.starDust + emp.orbitAlloy + emp.colonyHe3 + emp.planetHe3).toBeGreaterThan(0);
  });

  it("folds legacy 12 materials 1:1 into 5 canonical materials and closes GaiaCores endgame loop", async () => {
    const folded = foldLegacyMaterials({
      chipDust: 100,
      promoBadges: 5,
      latticeCores: 4,
      hullPlates: 3,
      colonyPods: 2,
      computeBeacons: 6,
      starCharts: 7,
      cryoCrystals: 20,
      xenoGenes: 30,
      antimatterAlloy: 40,
      nebulaCapacitors: 50,
      gaiaCores: 65,
    });
    expect(folded.chipDust).toBe(100);
    expect(folded.promoBadges).toBe(14);
    expect(folded.computeBeacons).toBe(13);
    expect(folded.xenoGenes).toBe(140);
    expect(folded.gaiaCores).toBe(65);
    expect(folded.latticeCores).toBe(0);
    expect(folded.hullPlates).toBe(0);
    expect(folded.colonyPods).toBe(0);
    expect(folded.starCharts).toBe(0);
    expect(folded.cryoCrystals).toBe(0);
    expect(folded.antimatterAlloy).toBe(0);
    expect(folded.nebulaCapacitors).toBe(0);

    // Station Foundry compressed to 3 canonical recipes including endgame craft_gaia_singularity
    const gw = new BunkerGatewayClient();
    const seeded = await gw.seedDemoV2();
    const recipes = seeded.station?.foundryRecipes ?? [];
    expect(recipes).toHaveLength(3);
    const gaiaRecipe = recipes.find((r) => r.id === "craft_gaia_singularity");
    expect(gaiaRecipe).toBeTruthy();
    expect(gaiaRecipe?.costGaiaCores).toBe(2);

    // Clear 1 slot by claiming the ready job, then start craft_gaia_singularity
    const cl = await gw.claimStationFoundry("");
    expect(cl.ok).toBe(true);
    const coresBefore = cl.data.bunker.prestige.starCores;
    const tixBefore = cl.data.bunker.gacha.tickets;
    const startGaia = await gw.startStationFoundry("craft_gaia_singularity");
    expect(startGaia.ok).toBe(true);
    expect(startGaia.data.bunker.materials?.gaiaCores).toBe(63);
    const gaiaJob = startGaia.data.station?.foundryQueue?.find((j) => j.recipeId === "craft_gaia_singularity");
    expect(gaiaJob).toBeTruthy();

    // Speedup & claim -> yields +1 Star Core & +2 Gacha Tickets (or 2x on 4★ crit!)
    await gw.speedupJob(gaiaJob!.id, "speedup");
    const sp2 = await gw.speedupJob(gaiaJob!.id, "free");
    expect(sp2.ok).toBe(true);
    const clGaia = await gw.claimStationFoundry(gaiaJob!.id);
    expect(clGaia.ok).toBe(true);
    expect(clGaia.data.bunker.prestige.starCores).toBeGreaterThanOrEqual(coresBefore + 1);
    expect(clGaia.data.bunker.gacha.tickets).toBeGreaterThanOrEqual(tixBefore + 2);
  });
});
