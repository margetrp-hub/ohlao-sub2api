import { describe, expect, it } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import {
  STARSHIP_DECK_CATALOG,
  STARSHIP_LAUNCH_COST,
  STARSHIP_ROUTE_CATALOG,
  STARSHIP_SEAT_CATALOG,
  computeLocalStarshipBunkerBonus,
  computeLocalStarshipView,
  defaultLocalStarshipSave,
  starshipDeckUpgradeCost,
} from "../starshipCatalog";

describe("Independent Starship Realm Catalog & Cross-Base Synergy", () => {
  it("defines 6 decks, 6 1-to-1 bridge seats, and 3 warp routes with monotonic upgrade costs", () => {
    expect(STARSHIP_DECK_CATALOG).toHaveLength(6);
    expect(STARSHIP_SEAT_CATALOG).toHaveLength(6);
    expect(STARSHIP_ROUTE_CATALOG).toHaveLength(3);
    expect(new Set(STARSHIP_SEAT_CATALOG.map((s) => s.deckId)).size).toBe(6);

    for (const deck of STARSHIP_DECK_CATALOG) {
      let prev = 0;
      for (let lv = 1; lv < deck.maxLevel; lv += 1) {
        const cost = starshipDeckUpgradeCost(deck, lv);
        expect(cost).not.toBeNull();
        expect(cost!).toBeGreaterThan(prev);
        prev = cost!;
      }
      expect(starshipDeckUpgradeCost(deck, deck.maxLevel)).toBeNull();
    }
  });

  it("enforces launch gate, 6-seat full-crew synergy, Engineer+Botanist Bunker cross-buff, Quartermaster offline cap, and legacy 4-seat compat", () => {
    const nowMs = Date.now();
    const raw = defaultLocalStarshipSave();

    // Locked when underground < 4 & era 1
    const locked = computeLocalStarshipView({
      raw,
      curUnderground: 2,
      era: 1,
      points: 1000,
      overclockMult: 1.5,
      vipsMet: {},
      vipAffinity: {},
      nowMs,
    });
    expect(locked.launched).toBe(false);
    expect(locked.canLaunch).toBe(false);
    expect(locked.hourlyYield).toBe(0);

    // Unlockable at 6 underground strata (B1-B6) + enough points
    const ready = computeLocalStarshipView({
      raw,
      curUnderground: 6,
      era: 1,
      points: STARSHIP_LAUNCH_COST,
      overclockMult: 1.35,
      vipsMet: {},
      vipAffinity: {},
      nowMs,
    });
    expect(ready.canLaunch).toBe(true);

    // Legacy 4-seat save loads seamlessly with 4/6 squad synergy (not full 6/6)
    const legacy4 = {
      ...raw,
      launched: true,
      lastCollectAt: nowMs - 2 * 3600_000,
      decks: {
        ...raw.decks,
        observatory: { unlocked: true, level: 3 },
        hangar: { unlocked: true, level: 2 },
      },
      seats: ["hajimi", "cmei", "gmei", "doubao"] as unknown as [string, string, string, string, string, string],
    };
    const squad4View = computeLocalStarshipView({
      raw: legacy4,
      curUnderground: 4,
      era: 1,
      points: 500,
      overclockMult: 1.5,
      vipsMet: { hajimi: 1, gmei: 2 },
      vipAffinity: { gmei: 60, hajimi: 30 },
      nowMs,
    });
    expect(squad4View.seatedCount).toBe(4);
    expect(squad4View.fullCrewSynergyActive).toBe(false);

    // Launched with all 6 Bridge Officers (1 per bay S1-S6) + 2 hours elapsed offline
    raw.launched = true;
    raw.lastCollectAt = nowMs - 2 * 3600_000;
    raw.decks.observatory = { unlocked: true, level: 3 };
    raw.decks.cargo_bay = { unlocked: true, level: 2 };
    raw.decks.hydroponics = { unlocked: true, level: 2 };
    raw.decks.hangar = { unlocked: true, level: 2 };
    raw.seats = ["hajimi", "cmei", "gmei", "doubao", "dafeiyu", "luna-lab"];
    const vipAffinity = { gmei: 60, hajimi: 30, "luna-lab": 60 };

    const bunkerBonus = computeLocalStarshipBunkerBonus(raw, vipAffinity);
    expect(bunkerBonus).toBeGreaterThanOrEqual(13); // Engineer (5+>=2) + Botanist (4+>=2)

    const launched = computeLocalStarshipView({
      raw,
      curUnderground: 4,
      era: 1,
      points: 500,
      overclockMult: 1.5,
      vipsMet: { hajimi: 1, gmei: 2 },
      vipAffinity,
      nowMs,
    });
    expect(launched.launched).toBe(true);
    expect(launched.seatedCount).toBe(6);
    expect(launched.fullCrewSynergyActive).toBe(true);
    expect(launched.bunkerSynergyBonusPct).toBe(bunkerBonus);
    expect(launched.offlineCapHours).toBeGreaterThanOrEqual(13.0); // 8 base + 3 cargo + >=2 quartermaster
    expect(launched.hourlyYield).toBeGreaterThan(squad4View.hourlyYield);
    expect(launched.pendingCollect).toBeGreaterThanOrEqual(launched.hourlyYield * 2 - 1);
    expect(launched.routes.every((r) => r.unlocked)).toBe(true);
  });

  it("supports demo end-to-end launch (starter StarDust), deck unlock/upgrade, Hull Systems, seats, and voyage claim", async () => {
    const gw = new BunkerGatewayClient();
    const drydock = gw.seedDemoStarship({ launched: false });
    expect(drydock.starship?.launched).toBe(false);
    expect(drydock.starship?.canLaunch).toBe(true);

    const launchRes = await gw.launchStarship();
    expect(launchRes.ok).toBe(true);
    expect(launchRes.data.starship?.launched).toBe(true);
    expect(launchRes.data.starship?.starDust).toBe(400);

    // Unlock S2 Observatory using StarDust (320) -> 80 remaining, queued in 2.0 build queue
    const unlockObs = await gw.unlockStarshipDeck("observatory");
    expect(unlockObs.ok).toBe(true);
    const obsJob = unlockObs.data.starship?.decks.find((d) => d.id === "observatory")?.activeJob;
    expect(obsJob).toBeTruthy();
    expect(unlockObs.data.starship?.starDust).toBe(80);
    // Speedup completes the queued deck unlock
    const finishObs = await gw.speedupJob(obsJob!.id, "speedup");
    expect(finishObs.ok).toBe(true);
    // If more time remains than demo 1800s pool, seed V2 or settle via speedup
    const seeded = gw.seedDemoV2();
    const beforeDust = seeded.starship!.starDust;
    // Clear existing starship demo job first to enqueue warp_core upgrade
    const existingShipJob = seeded.bunker.engineeringQueue?.jobs.find((j) => j.realm === "starship");
    if (existingShipJob) await gw.speedupJob(existingShipJob.id, "speedup");
    const upWarp = await gw.upgradeStarshipDeck("warp_core");
    expect(upWarp.ok).toBe(true);
    const warpJob = upWarp.data.starship?.decks.find((d) => d.id === "warp_core")?.activeJob;
    expect(warpJob).toBeTruthy();
    expect(upWarp.data.starship!.starDust).toBeLessThan(beforeDust);

    const sysBefore = upWarp.data.starship!.systems.find((s) => s.id === "thruster_tuning")!.level;
    const upSys = await gw.upgradeStarshipSystem("thruster_tuning");
    expect(upSys.ok).toBe(true);
    expect(upSys.data.starship!.systems.find((s) => s.id === "thruster_tuning")!.activeJob).toBeTruthy();
    expect(sysBefore).toBeGreaterThanOrEqual(0);

    // Seat mutual exclusion test across all 6 seats: assign hajimi to seat 0, move to seat 5 (Botanist)
    await gw.assignStarshipSeat(0, "hajimi");
    const moved = await gw.assignStarshipSeat(5, "hajimi");
    expect(moved.ok).toBe(true);
    expect(moved.data.starship?.seats[0].vipId).toBe("");
    expect(moved.data.starship?.seats[5].vipId).toBe("hajimi");
    expect(moved.data.starship?.bunkerSynergyBonusPct).toBeGreaterThanOrEqual(4);

    // Start & claim ready voyage via seeded ready state (rewards StarDust + Bonus Points)
    const readyData = gw.seedDemoStarship({ launched: true, warping: true, readyToClaim: true });
    expect(readyData.starship?.activeVoyage?.ready).toBe(true);
    const claimed = await gw.claimStarshipVoyage();
    expect(claimed.ok).toBe(true);
    expect(claimed.starDust).toBeGreaterThan(0);
    expect(claimed.points).toBeGreaterThan(0);
    expect(claimed.data.starship?.activeVoyage).toBeNull();
    expect(claimed.data.starship?.voyagesCompleted).toBeGreaterThanOrEqual(3);
  });
});
