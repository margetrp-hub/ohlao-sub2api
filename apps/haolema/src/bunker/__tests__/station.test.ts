import { describe, expect, it } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import {
  STATION_LAUNCH_POINTS_COST,
  STATION_LAUNCH_STARDUST_COST,
  STATION_MODULE_CATALOG,
  STATION_ORDER_CATALOG,
  STATION_RESEARCH_CATALOG,
  STATION_STARTER_ORBIT_ALLOY,
  stationModuleUpgradeCost,
  stationResearchNextCost,
} from "../stationCatalog";

describe("Independent Orbital Space Station Realm & Cross-Base Multi-Currency Economy", () => {
  it("defines 6 modules, 4 refining orders, and 4 orbital researches with monotonic OrbitAlloy costs", () => {
    expect(STATION_MODULE_CATALOG).toHaveLength(6);
    expect(STATION_ORDER_CATALOG).toHaveLength(4);
    expect(STATION_RESEARCH_CATALOG).toHaveLength(4);

    for (const mod of STATION_MODULE_CATALOG) {
      let prev = 0;
      for (let lv = 1; lv < mod.maxLevel; lv += 1) {
        const cost = stationModuleUpgradeCost(mod, lv);
        expect(cost).not.toBeNull();
        expect(cost!).toBeGreaterThan(prev);
        prev = cost!;
      }
      expect(stationModuleUpgradeCost(mod, mod.maxLevel)).toBeNull();
    }

    for (const res of STATION_RESEARCH_CATALOG) {
      let prev = 0;
      for (let lv = 0; lv < res.maxLevel; lv += 1) {
        const cost = stationResearchNextCost(res, lv);
        expect(cost).not.toBeNull();
        expect(cost!).toBeGreaterThan(prev);
        prev = cost!;
      }
      expect(stationResearchNextCost(res, res.maxLevel)).toBeNull();
    }
  });

  it("supports end-to-end Station launch (Points + StarDust -> OrbitAlloy), modules, orders with daily caps, and cross-base research", async () => {
    const gw = new BunkerGatewayClient();
    const drydock = await gw.seedDemoStation({ launched: false });
    expect(drydock.station?.launched).toBe(false);
    expect(drydock.station?.canLaunch).toBe(true);

    const ptsBefore = drydock.points;
    const dustBefore = drydock.starship!.starDust;
    const launch = await gw.launchStation();
    expect(launch.ok).toBe(true);
    expect(launch.data.station?.launched).toBe(true);
    expect(launch.data.station?.orbitAlloy).toBe(STATION_STARTER_ORBIT_ALLOY);
    expect(launch.data.points).toBe(ptsBefore - STATION_LAUNCH_POINTS_COST);
    expect(launch.data.starship!.starDust).toBe(dustBefore - STATION_LAUNCH_STARDUST_COST);

    // Unlock O3 Quantum Relay using OrbitAlloy (280) -> 20 left, instant unlock (0s wait)
    const unlockO3 = await gw.unlockStationModule("quantum_relay");
    expect(unlockO3.ok).toBe(true);
    expect(unlockO3.data.station?.modules.find((m) => m.id === "quantum_relay")?.unlocked).toBe(true);
    expect(unlockO3.data.station?.modules.find((m) => m.id === "quantum_relay")?.activeJob).toBeNull();
    expect(unlockO3.data.station?.orbitAlloy).toBe(STATION_STARTER_ORBIT_ALLOY - 280);

    // Run Points -> OrbitAlloy refining order 3x (daily cap)
    for (let i = 0; i < 3; i += 1) {
      const ord = await gw.runStationOrder("refine_compute");
      expect(ord.ok).toBe(true);
      expect(ord.rewardOrbitAlloy).toBeGreaterThanOrEqual(120);
    }
    const capped = await gw.runStationOrder("refine_compute");
    expect(capped.ok).toBe(false);

    // Seed full station & instant Orbital Battery research upgrade (0s wait)
    const full = await gw.seedDemoStation({ launched: true });
    expect(full.station!.bunkerSynergyBonusPct).toBeGreaterThan(0);
    expect(full.station!.starshipSynergyPct).toBeGreaterThan(0);
    expect(full.station!.pendingCollect).toBeGreaterThan(0);
    const prevResLv = full.station!.research.find((r) => r.id === "orbital_battery")!.level;
    const resUp = await gw.upgradeStationResearch("orbital_battery");
    expect(resUp.ok).toBe(true);
    expect(resUp.data.station?.research.find((r) => r.id === "orbital_battery")?.level).toBe(prevResLv + 1);
    expect(resUp.data.station?.research.find((r) => r.id === "orbital_battery")?.activeJob).toBeNull();

    const col = await gw.collectStationYield();
    expect(col.ok).toBe(true);
    expect(col.collected).toBeGreaterThan(0);
  });
});
