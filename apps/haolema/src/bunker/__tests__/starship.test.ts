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
  it("defines 6 decks, 4 bridge seats, and 3 warp routes with monotonic upgrade costs", () => {
    expect(STARSHIP_DECK_CATALOG).toHaveLength(6);
    expect(STARSHIP_SEAT_CATALOG).toHaveLength(4);
    expect(STARSHIP_ROUTE_CATALOG).toHaveLength(3);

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

  it("enforces launch gate, 4-seat full-crew synergy, Engineer Bunker cross-buff, and independent offline yield", () => {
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

    // Unlockable at 4 underground strata + enough points
    const ready = computeLocalStarshipView({
      raw,
      curUnderground: 4,
      era: 1,
      points: STARSHIP_LAUNCH_COST,
      overclockMult: 1.5,
      vipsMet: {},
      vipAffinity: {},
      nowMs,
    });
    expect(ready.canLaunch).toBe(true);

    // Launched with 4 Bridge Officers + 2 hours elapsed offline
    raw.launched = true;
    raw.lastCollectAt = nowMs - 2 * 3600_000;
    raw.decks.observatory = { unlocked: true, level: 3 };
    raw.decks.hangar = { unlocked: true, level: 2 };
    raw.seats = ["hajimi", "cmei", "gmei", "doubao"];
    const vipAffinity = { gmei: 60, hajimi: 30 };

    const bunkerBonus = computeLocalStarshipBunkerBonus(raw, vipAffinity);
    expect(bunkerBonus).toBeGreaterThanOrEqual(7); // 5 base + >=2 affinity tier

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
    expect(launched.seatedCount).toBe(4);
    expect(launched.fullCrewSynergyActive).toBe(true);
    expect(launched.bunkerSynergyBonusPct).toBe(bunkerBonus);
    expect(launched.hourlyYield).toBeGreaterThan(launched.baseHourlyYield);
    expect(launched.pendingCollect).toBeGreaterThanOrEqual(launched.hourlyYield * 2 - 1);
    expect(launched.routes.every((r) => r.unlocked)).toBe(true);
  });

  it("supports demo end-to-end launch, deck unlock/upgrade, mutual-exclusive seats, collect, and voyage claim", async () => {
    const gw = new BunkerGatewayClient();
    // Seed drydock state with enough depth & points
    const drydock = gw.seedDemoStarship({ launched: false });
    expect(drydock.starship?.launched).toBe(false);
    expect(drydock.starship?.canLaunch).toBe(true);

    const launchRes = await gw.launchStarship();
    expect(launchRes.ok).toBe(true);
    expect(launchRes.data.starship?.launched).toBe(true);

    const unlockObs = await gw.unlockStarshipDeck("observatory");
    expect(unlockObs.ok).toBe(true);
    expect(unlockObs.data.starship?.decks.find((d) => d.id === "observatory")?.unlocked).toBe(true);

    const upWarp = await gw.upgradeStarshipDeck("warp_core");
    expect(upWarp.ok).toBe(true);
    expect(upWarp.data.starship?.decks.find((d) => d.id === "warp_core")?.level).toBe(2);

    // Seat mutual exclusion test: assign hajimi to seat 0, then move hajimi to seat 2
    await gw.assignStarshipSeat(0, "hajimi");
    const moved = await gw.assignStarshipSeat(2, "hajimi");
    expect(moved.ok).toBe(true);
    expect(moved.data.starship?.seats[0].vipId).toBe("");
    expect(moved.data.starship?.seats[2].vipId).toBe("hajimi");
    expect(moved.data.starship?.bunkerSynergyBonusPct).toBeGreaterThanOrEqual(5);

    // Start & claim ready voyage via seeded ready state
    const readyData = gw.seedDemoStarship({ launched: true, warping: true, readyToClaim: true });
    expect(readyData.starship?.activeVoyage?.ready).toBe(true);
    const claimed = await gw.claimStarshipVoyage();
    expect(claimed.ok).toBe(true);
    expect(claimed.points).toBeGreaterThan(0);
    expect(claimed.data.starship?.activeVoyage).toBeNull();
    expect(claimed.data.starship?.voyagesCompleted).toBeGreaterThanOrEqual(3);
  });
});
