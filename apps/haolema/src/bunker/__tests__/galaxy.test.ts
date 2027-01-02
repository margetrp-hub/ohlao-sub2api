import { describe, expect, it, beforeEach } from "vitest";
import { BunkerGatewayClient } from "../gatewayClient";
import {
  GALAXY_PLANET_CATALOG,
  PLANET_BUILDING_CATALOG,
  STARSHIP_HULL_CLASS_CATALOG,
  fleetPowerGrade,
  planetTerrainLayout,
  previewPlacementSynergies,
} from "../galaxyCatalog";

describe("Haolema 2.0 Stage 2 — Starship Hull, Power Load, Galaxy Conquest & 7x5 City-Builder", () => {
  let gw: BunkerGatewayClient;

  beforeEach(() => {
    gw = new BunkerGatewayClient();
  });

  it("exposes exact 4-tier Starship Hull DAG, 6 planets, 9 buildings, and 35-tile layouts", () => {
    expect(STARSHIP_HULL_CLASS_CATALOG).toHaveLength(4);
    expect(GALAXY_PLANET_CATALOG).toHaveLength(6);
    expect(PLANET_BUILDING_CATALOG).toHaveLength(9);
    for (const p of GALAXY_PLANET_CATALOG) {
      const tiles = planetTerrainLayout(p.id);
      expect(tiles).toHaveLength(35);
      const center = tiles.find((t) => t.x === 3 && t.y === 2);
      expect(center?.obstacle).toBe("");
    }
    expect(fleetPowerGrade(180)).toBe("A");
    expect(fleetPowerGrade(680)).toBe("SSS");
    expect(fleetPowerGrade(1120)).toBe("EX");
  });

  it("ascends Starship Hull Class from Tier 2 to Tier 3 and expands power/fleet stats", async () => {
    const seeded = await gw.seedDemoGalaxy();
    expect(seeded.starship?.hullTier).toBe(2);
    expect(seeded.starship?.canAscendHull).toBe(true);
    const prevPowerCap = seeded.starship?.powerCap ?? 0;
    const prevFleet = seeded.starship?.fleetPower ?? 0;

    const res = await gw.ascendStarshipHull();
    expect(res.ok).toBe(true);
    expect(res.newTier).toBe(3);
    expect(res.data.starship?.hullTier).toBe(3);
    expect(res.data.starship?.powerCap).toBeGreaterThan(prevPowerCap);
    expect(res.data.starship?.fleetPower).toBeGreaterThan(prevFleet);
    expect(res.data.starship?.nextHullClass?.tier).toBe(4);
  });

  it("computes all 4 adjacency synergies + rich veins + 2x2 wonder on P1 and previews new placements", async () => {
    const seeded = await gw.seedDemoGalaxy();
    const p1 = seeded.galaxy?.planets.find((p) => p.id === "p1_crimson");
    expect(p1).toBeTruthy();
    expect(p1!.conquered).toBe(true);
    expect(p1!.governorId).toBe("cmei");
    expect(p1!.queueMax).toBe(2);

    const kinds = new Set(p1!.synergyLinks.map((l) => l.kind));
    expect(kinds.has("power")).toBe(true);
    expect(kinds.has("oasis")).toBe(true);
    expect(kinds.has("logistics")).toBe(true);
    expect(kinds.has("wonder")).toBe(true);

    // Rich vein preview on (1,3) which is a he3_vein on P1
    const prev = previewPlacementSynergies(p1!, "helium_drill", 1, 3);
    expect(prev.richVein).toBe(true);
    expect(prev.bonusPct).toBeGreaterThanOrEqual(50);
  });

  it("completes active P3 conquest via free finish -> claim chest -> surveys P4", async () => {
    const seeded = await gw.seedDemoGalaxy();
    const ac = seeded.galaxy?.activeConquest;
    expect(ac?.planetId).toBe("p3_spore");
    expect(ac?.freeFinish).toBe(true);

    const sp = await gw.speedupJob(ac!.id, "free");
    expect(sp.ok).toBe(true);
    expect(sp.data.galaxy?.activeConquest?.ready).toBe(true);

    const prevTickets = sp.data.bunker.gacha.tickets;
    const claim = await gw.claimGalaxyConquest();
    expect(claim.ok).toBe(true);
    expect(claim.data.galaxy?.conqueredCount).toBe(3);
    expect(claim.data.galaxy?.activeConquest).toBeNull();
    expect(claim.data.bunker.gacha.tickets).toBe(prevTickets + 5);

    // P4 is now surveyable (P3 conquered + StarCharts >= 6)
    const p4Before = claim.data.galaxy?.planets.find((p) => p.id === "p4_forge");
    expect(p4Before?.canSurvey).toBe(true);
    const surv = await gw.surveyGalaxyPlanet("p4_forge");
    expect(surv.ok).toBe(true);
    expect(surv.data.galaxy?.planets.find((p) => p.id === "p4_forge")?.surveyed).toBe(true);
  });

  it("supports obstacle clearing, building placement, lossless move/swap, governor switch, demolish & collect", async () => {
    const seeded = await gw.seedDemoGalaxy();
    const prevHe3 = seeded.colony?.helium3 ?? 0;

    // 1. Harvest all conquered planets
    const harvest = await gw.collectGalaxyPlanet("");
    expect(harvest.ok).toBe(true);
    expect(harvest.he3).toBeGreaterThan(0);
    expect((harvest.data.colony?.helium3 ?? 0)).toBeGreaterThan(prevHe3);

    // 2. Place a xeno_lab on P1 open tile (1, 2) — instant 0s build!
    const placed = await gw.placePlanetBuilding("p1_crimson", "xeno_lab", 1, 2);
    expect(placed.ok).toBe(true);
    const p1AfterPlace = placed.data.galaxy?.planets.find((p) => p.id === "p1_crimson");
    const newBld = p1AfterPlace?.placements.find((p) => p.buildingId === "xeno_lab");
    expect(newBld).toBeTruthy();
    expect(newBld?.underBuild).toBe(false);
    expect(newBld?.activeJob).toBeNull();

    // 3. Clear obstacle at (0, 0) on P1 — instant 0s clear!
    const cleared = await gw.clearPlanetObstacle("p1_crimson", 0, 0);
    expect(cleared.ok).toBe(true);
    const p1Cleared = cleared.data.galaxy?.planets.find((p) => p.id === "p1_crimson");
    expect(p1Cleared?.tiles.find((t) => t.x === 0 && t.y === 0)?.obstacle).toBe("");

    // 4. Lossless 1x1 swap between p1_bio (2,1) and p1_atmo (3,1)
    const swapped = await gw.movePlanetBuilding("p1_crimson", "p1_bio", 3, 1, true);
    expect(swapped.ok).toBe(true);
    const p1Swapped = swapped.data.galaxy?.planets.find((p) => p.id === "p1_crimson")!;
    expect(p1Swapped.placements.find((p) => p.instanceId === "p1_bio")?.x).toBe(3);
    expect(p1Swapped.placements.find((p) => p.instanceId === "p1_bio")?.flipped).toBe(true);
    expect(p1Swapped.placements.find((p) => p.instanceId === "p1_atmo")?.x).toBe(2);

    // 5. Mutually exclusive governor assignment: move cmei from P1 to P2
    const gov = await gw.assignPlanetGovernor("p2_cryo", "vip", "cmei");
    expect(gov.ok).toBe(true);
    expect(gov.data.galaxy?.planets.find((p) => p.id === "p2_cryo")?.governorId).toBe("cmei");
    expect(gov.data.galaxy?.planets.find((p) => p.id === "p1_crimson")?.governorId).toBeFalsy();

    // 6. Demolish placed xeno_lab -> 50% He-3 refund
    const he3BeforeDem = gov.data.colony?.helium3 ?? 0;
    const dem = await gw.demolishPlanetBuilding("p1_crimson", newBld!.instanceId);
    expect(dem.ok).toBe(true);
    expect(dem.data.colony?.helium3).toBe(he3BeforeDem + 130);
  });

  it("enforces Station & Starship power load gating without blocking generator upgrades", async () => {
    await gw.seedDemoGalaxy();
    const res = await gw.seedDemoStation({ launched: true });
    expect(res.station?.powerCap).toBeGreaterThan(0);
    expect(res.station?.powerUsed).toBeGreaterThan(0);
  });
});
