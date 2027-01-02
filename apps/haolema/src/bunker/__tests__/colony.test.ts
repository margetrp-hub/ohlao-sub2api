import { describe, expect, it } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import {
  COLONY_DIRECTIVE_CATALOG,
  COLONY_LAUNCH_ORBIT_ALLOY_COST,
  COLONY_LAUNCH_STARDUST_COST,
  COLONY_OUTPOST_CATALOG,
  COLONY_SHIPMENT_CATALOG,
  COLONY_STAGE_CATALOG,
  COLONY_STARTER_HELIUM3,
  colonyDirectiveNextCost,
  colonyOutpostUpgradeCost,
} from "../colonyCatalog";

describe("Independent Planetary Colony Realm (Helium-3 + Ecological Evolution + Quad-Base Synergy)", () => {
  it("defines 6 outposts, 4 directives, 3 shipments, and 4 eco stages with monotonic Helium-3 costs", () => {
    expect(COLONY_OUTPOST_CATALOG).toHaveLength(6);
    expect(COLONY_DIRECTIVE_CATALOG).toHaveLength(4);
    expect(COLONY_SHIPMENT_CATALOG).toHaveLength(3);
    expect(COLONY_STAGE_CATALOG).toHaveLength(4);

    for (const op of COLONY_OUTPOST_CATALOG) {
      let prev = 0;
      for (let lv = 1; lv < op.maxLevel; lv += 1) {
        const cost = colonyOutpostUpgradeCost(op, lv);
        expect(cost).not.toBeNull();
        expect(cost!).toBeGreaterThan(prev);
        prev = cost!;
      }
      expect(colonyOutpostUpgradeCost(op, op.maxLevel)).toBeNull();
    }

    for (const dir of COLONY_DIRECTIVE_CATALOG) {
      let prev = 0;
      for (let lv = 0; lv < dir.maxLevel; lv += 1) {
        const cost = colonyDirectiveNextCost(dir, lv);
        expect(cost).not.toBeNull();
        expect(cost!).toBeGreaterThan(prev);
        prev = cost!;
      }
      expect(colonyDirectiveNextCost(dir, dir.maxLevel)).toBeNull();
    }
  });

  it("supports end-to-end Colony landing (StarDust + OrbitAlloy -> Helium-3), outposts, shipments, directives, eco stages & quad-base buffs", async () => {
    const gw = new BunkerGatewayClient();
    const landingPad = await gw.seedDemoColony({ launched: false });
    expect(landingPad.colony?.launched).toBe(false);
    expect(landingPad.colony?.canLaunch).toBe(true);

    const dustBefore = landingPad.starship!.starDust;
    const alloyBefore = landingPad.station!.orbitAlloy;
    const ptsBefore = landingPad.points;
    const launch = await gw.launchColony();
    expect(launch.ok).toBe(true);
    expect(launch.data.colony?.launched).toBe(true);
    expect(launch.data.colony?.helium3).toBe(COLONY_STARTER_HELIUM3);
    expect(launch.data.starship!.starDust).toBe(dustBefore - COLONY_LAUNCH_STARDUST_COST);
    expect(launch.data.station!.orbitAlloy).toBe(alloyBefore - COLONY_LAUNCH_ORBIT_ALLOY_COST);
    expect(launch.data.points).toBe(ptsBefore); // Pure space-economy founding!

    // Unlock C3 Geothermal Reactor using Helium-3 (320) -> 30 remaining, instant unlock (0s wait)
    const unlockC3 = await gw.unlockColonyOutpost("geo_reactor");
    expect(unlockC3.ok).toBe(true);
    expect(unlockC3.data.colony?.outposts.find((o) => o.id === "geo_reactor")?.unlocked).toBe(true);
    expect(unlockC3.data.colony?.outposts.find((o) => o.id === "geo_reactor")?.activeJob).toBeNull();
    expect(unlockC3.data.colony?.helium3).toBe(COLONY_STARTER_HELIUM3 - 320);

    // Run OrbitAlloy -> Helium-3 supply drop 3x (daily cap)
    for (let i = 0; i < 3; i += 1) {
      const drop = await gw.runColonyShipment("orbital_alloy_drop");
      expect(drop.ok).toBe(true);
      expect(drop.rewardHelium3).toBeGreaterThanOrEqual(210);
    }
    const capped = await gw.runColonyShipment("orbital_alloy_drop");
    expect(capped.ok).toBe(false);

    // Ecological stage evolution progression S0 -> S1 -> S2 -> S3 & Quad-Base synergy export
    const s0 = await gw.seedDemoColony({ launched: true, ecoStage: 0 });
    expect(s0.colony?.ecoStage).toBe(0);

    const s1 = await gw.seedDemoColony({ launched: true, ecoStage: 1 });
    expect(s1.colony?.ecoStage).toBe(1);
    expect(s1.colony?.ecoGlobalYieldPct).toBe(6);

    const s2 = await gw.seedDemoColony({ launched: true, ecoStage: 2 });
    expect(s2.colony?.ecoStage).toBe(2);
    expect(s2.colony?.ecoGlobalYieldPct).toBe(14);
    expect(s2.colony?.bunkerSynergyPct).toBeGreaterThan(20);
    expect(s2.colony?.stationSynergyPct).toBeGreaterThan(20);

    const s3 = await gw.seedDemoColony({ launched: true, ecoStage: 3 });
    expect(s3.colony?.ecoStage).toBe(3);
    expect(s3.colony?.terraformingPct).toBeGreaterThanOrEqual(85);
    expect(s3.colony?.ecoGlobalYieldPct).toBe(25);
    expect(s3.colony?.offlineBonusHours).toBeGreaterThanOrEqual(9);

    // Instant directive upgrade & collect Helium-3
    const prevDirLv = s3.colony?.directives.find((d) => d.id === "gaia_archive")?.level ?? 0;
    const upDir = await gw.upgradeColonyDirective("gaia_archive");
    expect(upDir.ok).toBe(true);
    expect(upDir.data.colony?.directives.find((d) => d.id === "gaia_archive")?.level).toBe(prevDirLv + 1);
    expect(upDir.data.colony?.directives.find((d) => d.id === "gaia_archive")?.activeJob).toBeNull();

    const col = await gw.collectColonyYield();
    expect(col.ok).toBe(true);
    expect(col.collected).toBeGreaterThan(0);
  });
});
