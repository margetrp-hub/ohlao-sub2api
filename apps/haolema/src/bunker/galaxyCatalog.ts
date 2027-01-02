import { AI_SQUAD_CATALOG, AFFINITY_THRESHOLDS, CREW_CATALOG, FREE_FINISH_THRESHOLD_SEC, VIP_MAX_RANK } from "./catalog";
import type { LocalColonySave } from "./colonyCatalog";
import { STARSHIP_DECK_CATALOG, type LocalStarshipSave } from "./starshipCatalog";
import { STATION_MODULE_CATALOG, type LocalStationSave } from "./stationCatalog";
import type {
  BunkerMaterialsState,
  GalaxyConquestState,
  GalaxyPlanetDef,
  GalaxyPlanetId,
  GalaxyState,
  PlanetBiome,
  PlanetBuildingDef,
  PlanetBuildingId,
  PlanetPlacementState,
  PlanetState,
  PlanetSynergyLink,
  PlanetTileState,
  StarshipHullClassDef,
} from "./types";
import {
  MAX_BUILD_DURATION_SEC,
  applyBuildSpeedDiscount,
  toBuildJobView,
  vipCombatLevelFromXp,
  type LocalBuildJobSave,
} from "./v2Helpers";

// ==================== Haolema 2.0 Stage 2 Constants ====================

export const STARSHIP_MAX_HULL_TIER = 4;

export const PLANET_GRID_COLS = 7;
export const PLANET_GRID_ROWS = 5;

export const PLANET_MAX_BUILDING_LEVEL = 10;
export const PLANET_BASE_OFFLINE_HOURS = 12.0;
export const PLANET_OBSTACLE_CLEAR_SEC = 900;
export const PLANET_OBSTACLE_CLEAR_COST = 80;
export const PLANET_WONDER_MIN_CMD_LEVEL = 4;
export const PLANET_REFINERY_MIN_CMD_LEVEL = 2;
export const PLANET_POWER_AURA_PCT = 15;
export const PLANET_OASIS_AURA_PCT = 30;
export const PLANET_LOGISTICS_AURA_PCT = 25;
export const PLANET_WONDER_AURA_PCT = 20;
export const PLANET_RICH_VEIN_BONUS_PCT = 50;
export const PLANET_GEO_RIFT_POWER_PCT = 40;

// ==================== Starship 4-Tier Hull Class Ascension ====================

export const STARSHIP_HULL_CLASS_CATALOG: readonly StarshipHullClassDef[] = [
  {
    tier: 1,
    name: "一阶 · 护卫舰",
    nameEn: "Tier I · Frigate",
    subtitle: "初始深空勘测舰体，支持轨道航线与基础供电",
    subtitleEn: "Starter deep-space hull for orbital voyages",
    reqTotalDeckLevel: 0,
    costStarDust: 0,
    costHullPlates: 0,
    costCryoCrystals: 0,
    costXenoGenes: 0,
    costAntimatterAlloy: 0,
    costNebulaCapacitors: 0,
    costStarCores: 0,
    yieldBonusPct: 0,
    fleetPowerBonus: 120,
    queueSlots: 1,
    powerCapBonus: 0,
  },
  {
    tier: 2,
    name: "二阶 · 巡洋舰",
    nameEn: "Tier II · Cruiser",
    subtitle: "电力 +6 · 全舰产速 +15% · 解锁 P1–P3 星域占领",
    subtitleEn: "Power +6 · Yield +15% · Unlocks P1–P3 conquest",
    reqTotalDeckLevel: 12,
    costStarDust: 1200,
    costHullPlates: 4,
    costCryoCrystals: 0,
    costXenoGenes: 0,
    costAntimatterAlloy: 0,
    costNebulaCapacitors: 0,
    costStarCores: 0,
    yieldBonusPct: 15,
    fleetPowerBonus: 260,
    queueSlots: 2,
    powerCapBonus: 6,
  },
  {
    tier: 3,
    name: "三阶 · 无畏舰",
    nameEn: "Tier III · Dreadnought",
    subtitle: "重装跃迁主力舰 · 电力 +14 · 解锁 P4/P5 高危星域占领",
    subtitleEn: "Heavy battleship · Power +14 · Unlocks P4/P5 conquest",
    reqTotalDeckLevel: 24,
    costStarDust: 3000,
    costHullPlates: 10,
    costCryoCrystals: 0,
    costXenoGenes: 160,
    costAntimatterAlloy: 0,
    costNebulaCapacitors: 0,
    costStarCores: 2,
    yieldBonusPct: 30,
    fleetPowerBonus: 440,
    queueSlots: 2,
    powerCapBonus: 14,
  },
  {
    tier: 4,
    name: "四阶 · 星际方舟",
    nameEn: "Tier IV · Interstellar Ark",
    subtitle: "终极文明母舰 · 电力 +24 · 产速 +50% · 解锁 P6 盖亚母星征服",
    subtitleEn: "Apex arkship · Power +24 · +50% Yield · Unlocks P6 Gaia",
    reqTotalDeckLevel: 40,
    costStarDust: 6500,
    costHullPlates: 18,
    costCryoCrystals: 0,
    costXenoGenes: 180,
    costAntimatterAlloy: 0,
    costNebulaCapacitors: 0,
    costStarCores: 4,
    yieldBonusPct: 50,
    fleetPowerBonus: 700,
    queueSlots: 3,
    powerCapBonus: 24,
  },
] as const;

export function starshipHullClassDef(tier: number): StarshipHullClassDef {
  const t = Math.max(1, Math.min(STARSHIP_MAX_HULL_TIER, Math.floor(tier || 1)));
  return STARSHIP_HULL_CLASS_CATALOG[t - 1];
}

export function computeLocalStarshipPowerLoad(st?: LocalStarshipSave): { used: number; cap: number } {
  if (!st?.launched) return { used: 0, cap: 16 };
  const hull = starshipHullClassDef(st.hullTier ?? 1);
  const warpLv = st.decks?.warp_core?.unlocked ? Math.max(1, st.decks.warp_core.level) : 1;
  const cap = 14 + warpLv * 4 + hull.powerCapBonus;
  let used = 0;
  for (const ddef of STARSHIP_DECK_CATALOG) {
    if (ddef.id === "warp_core") continue;
    const d = st.decks?.[ddef.id];
    if (d?.unlocked) used += 2 + Math.max(1, d.level);
  }
  return { used, cap };
}

export function computeLocalStationPowerLoad(st?: LocalStationSave): { used: number; cap: number } {
  if (!st?.launched) return { used: 0, cap: 16 };
  const solarLv = st.modules?.solar_ring?.unlocked ? Math.max(1, st.modules.solar_ring.level) : 1;
  const cap = 14 + solarLv * 4;
  let used = 0;
  for (const mdef of STATION_MODULE_CATALOG) {
    if (mdef.id === "solar_ring") continue;
    const m = st.modules?.[mdef.id];
    if (m?.unlocked) used += 2 + Math.max(1, m.level);
  }
  return { used, cap };
}

// ==================== 6-Planet Galaxy & 9-Building Catalogs ====================

export const GALAXY_PLANET_CATALOG: readonly GalaxyPlanetDef[] = [
  {
    id: "p1_crimson",
    code: "P1",
    name: "绯红矿星",
    nameEn: "Crimson Ore World",
    subtitle: "富含氦-3 聚变矿脉的赤岩近地行星，帝国深空能源起点",
    subtitleEn: "Helium-3 rich iron-oxide world — foundation of deep-space fuel",
    biome: "crimson",
    accentColor: "#f59e0b",
    artFile: "planet-p1-crimson.webp",
    mapX: 14,
    mapY: 58,
    reqHullTier: 2,
    reqStationSurveyLv: 3,
    surveyChartsCost: 0,
    conquestPodsCost: 1,
    reqFleetPower: 180,
    reqPowerGrade: "A",
    conquestDurationSec: 28800,
    specialtyMaterial: "helium3",
    specialtyName: "高纯氦-3",
    specialtyNameEn: "Pure Helium-3",
    wonderName: "赤穹聚变方尖碑",
    wonderNameEn: "Crimson Fusion Obelisk",
    firstClearTickets: 3,
    firstClearShards: 15,
    firstClearStarCores: 0,
    firstClearSpecialty: 0,
    firstClearHelium3: 350,
  },
  {
    id: "p2_cryo",
    code: "P2",
    name: "极寒冰卫",
    nameEn: "Cryo Moon",
    subtitle: "绝对零度冰川裂谷，孕育芯片 UR 终极重铸核心「超导冰晶」",
    subtitleEn: "Sub-zero glacier moon yielding Cryo Crystals for UR Chip ascension",
    biome: "cryo",
    accentColor: "#38bdf8",
    artFile: "planet-p2-cryo.webp",
    mapX: 30,
    mapY: 28,
    prevPlanetId: "p1_crimson",
    reqHullTier: 2,
    reqStationSurveyLv: 0,
    surveyChartsCost: 3,
    conquestPodsCost: 2,
    reqFleetPower: 320,
    reqPowerGrade: "S",
    conquestDurationSec: 36000,
    specialtyMaterial: "cryoCrystals",
    specialtyName: "超导冰晶",
    specialtyNameEn: "Cryo Crystals",
    wonderName: "绝对零度共振尖塔",
    wonderNameEn: "Absolute-Zero Spire",
    firstClearTickets: 4,
    firstClearShards: 20,
    firstClearStarCores: 0,
    firstClearSpecialty: 80,
    firstClearHelium3: 250,
  },
  {
    id: "p3_spore",
    code: "P3",
    name: "翠玉孢子星",
    nameEn: "Jade Spore World",
    subtitle: "荧光菌林生态星，产出小马 5★/6★ 与天团觉醒必需「星际基因」",
    subtitleEn: "Bioluminescent biosphere harvesting Xeno Genes for 6★ & Exarch awakening",
    biome: "spore",
    accentColor: "#34d399",
    artFile: "planet-p3-spore.webp",
    mapX: 47,
    mapY: 64,
    prevPlanetId: "p2_cryo",
    reqHullTier: 2,
    reqStationSurveyLv: 0,
    surveyChartsCost: 5,
    conquestPodsCost: 3,
    reqFleetPower: 480,
    reqPowerGrade: "SS",
    conquestDurationSec: 43200,
    specialtyMaterial: "xenoGenes",
    specialtyName: "星际基因",
    specialtyNameEn: "Xeno Genes",
    wonderName: "荧光世界树圣殿",
    wonderNameEn: "Luminous World-Tree",
    firstClearTickets: 5,
    firstClearShards: 25,
    firstClearStarCores: 1,
    firstClearSpecialty: 80,
    firstClearHelium3: 300,
  },
  {
    id: "p4_forge",
    code: "P4",
    name: "熔岩锻造星",
    nameEn: "Molten Forge World",
    subtitle: "地幔岩浆与轨道磁环锻造星舰方舟核心「反物质合金」",
    subtitleEn: "Volcanic forge world smelting Antimatter Alloy for Interstellar Ark",
    biome: "forge",
    accentColor: "#fb7185",
    artFile: "planet-p4-forge.webp",
    mapX: 63,
    mapY: 28,
    prevPlanetId: "p3_spore",
    reqHullTier: 3,
    reqStationSurveyLv: 0,
    surveyChartsCost: 6,
    conquestPodsCost: 4,
    reqFleetPower: 680,
    reqPowerGrade: "SSS",
    conquestDurationSec: 50400,
    specialtyMaterial: "antimatterAlloy",
    specialtyName: "反物质合金",
    specialtyNameEn: "Antimatter Alloy",
    wonderName: "恒星磁约束锻炉",
    wonderNameEn: "Stellar Mag-Forge",
    firstClearTickets: 6,
    firstClearShards: 30,
    firstClearStarCores: 1,
    firstClearSpecialty: 60,
    firstClearHelium3: 400,
  },
  {
    id: "p5_nebula",
    code: "P5",
    name: "气态氦海港",
    nameEn: "Gas Giant Nebula Port",
    subtitle: "云端浮空采气星环，盛产巨量氦-3 与全文明提速「星云电容」",
    subtitleEn: "Floating cloud harbors harvesting massive He-3 & Nebula Capacitors",
    biome: "nebula",
    accentColor: "#a78bfa",
    artFile: "planet-p5-nebula.webp",
    mapX: 77,
    mapY: 62,
    prevPlanetId: "p4_forge",
    reqHullTier: 3,
    reqStationSurveyLv: 0,
    surveyChartsCost: 8,
    conquestPodsCost: 5,
    reqFleetPower: 860,
    reqPowerGrade: "SSS+",
    conquestDurationSec: 50400,
    specialtyMaterial: "nebulaCapacitors",
    specialtyName: "星云电容",
    specialtyNameEn: "Nebula Capacitors",
    wonderName: "苍穹雷暴超容环",
    wonderNameEn: "Tempest Capacitor Ring",
    firstClearTickets: 6,
    firstClearShards: 30,
    firstClearStarCores: 1,
    firstClearSpecialty: 50,
    firstClearHelium3: 600,
  },
  {
    id: "p6_gaia",
    code: "P6",
    name: "盖亚奇点母星",
    nameEn: "Gaia Singularity Homeworld",
    subtitle: "黄金圣环加冕的终极母星，开采终局奇观核心「盖亚源核」",
    subtitleEn: "Crowned golden ecumenopolis yielding endgame Gaia Cores",
    biome: "gaia",
    accentColor: "#fbbf24",
    artFile: "planet-p6-gaia.webp",
    mapX: 90,
    mapY: 34,
    prevPlanetId: "p5_nebula",
    reqHullTier: 4,
    reqStationSurveyLv: 0,
    surveyChartsCost: 10,
    conquestPodsCost: 6,
    reqFleetPower: 1120,
    reqPowerGrade: "EX",
    conquestDurationSec: 57600,
    specialtyMaterial: "gaiaCores",
    specialtyName: "盖亚源核",
    specialtyNameEn: "Gaia Cores",
    wonderName: "永恒盖亚奇点圣环",
    wonderNameEn: "Eternal Gaia Halo",
    firstClearTickets: 10,
    firstClearShards: 40,
    firstClearStarCores: 3,
    firstClearSpecialty: 10,
    firstClearHelium3: 900,
  },
] as const;

export const PLANET_BUILDING_CATALOG: readonly PlanetBuildingDef[] = [
  {
    id: "command_hub",
    name: "先遣指挥舱",
    nameEn: "Command Hub",
    subtitle: "星球核心：提升建筑与电力上限、Lv.4 解锁奇观并承载行星总督",
    subtitleEn: "Planet core: expands building & power cap, Lv.4 unlocks Wonder & Governor",
    footprintW: 1,
    footprintH: 1,
    maxCount: 1,
    maxLevel: 10,
    reqCmdLevel: 1,
    powerDelta: 8,
    powerPerLevel: 2,
    buildCostHe3: 0,
    buildCostAlloy: 0,
    baseUpgradeHe3: 180,
    baseBuildSec: 900,
    he3PerLevel: 8,
    specPerLevel: 0,
    ecoPerLevel: 2,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    interiorArtFile: "colony-base.webp",
    spriteFile: "bld-command-hub.webp",
    accentColor: "#f5c451",
    canDemolish: false,
  },
  {
    id: "geo_reactor",
    name: "地热反应堆",
    nameEn: "Geo Reactor",
    subtitle: "撑起全星电力上限 · 拍在地热裂隙 +40% 电力 · 周围 3×3 供能 +15%",
    subtitleEn: "Raises power cap · +40% on Geo Rift · 3×3 power aura +15%",
    footprintW: 1,
    footprintH: 1,
    maxCount: 3,
    maxLevel: 10,
    reqCmdLevel: 1,
    powerDelta: 10,
    powerPerLevel: 4,
    buildCostHe3: 110,
    buildCostAlloy: 0,
    baseUpgradeHe3: 140,
    baseBuildSec: 1200,
    he3PerLevel: 0,
    specPerLevel: 0,
    ecoPerLevel: 0,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    preferredTile: "geo_rift",
    interiorArtFile: "colony-c3.webp",
    spriteFile: "bld-geo-reactor.webp",
    accentColor: "#38bdf8",
    canDemolish: true,
  },
  {
    id: "helium_drill",
    name: "氦-3 钻井",
    nameEn: "Helium-3 Drill",
    subtitle: "主力开采氦-3 · 拍在氦-3 矿脉 +50% · 紧邻发射井 +25%",
    subtitleEn: "Mines Helium-3 · +50% on He-3 Vein · +25% next to Launch Pad",
    footprintW: 1,
    footprintH: 1,
    maxCount: 3,
    maxLevel: 10,
    reqCmdLevel: 1,
    powerDelta: -3,
    powerPerLevel: 0,
    buildCostHe3: 120,
    buildCostAlloy: 0,
    baseUpgradeHe3: 150,
    baseBuildSec: 1500,
    he3PerLevel: 18,
    specPerLevel: 0,
    ecoPerLevel: 0,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    preferredTile: "he3_vein",
    interiorArtFile: "colony-c1.webp",
    spriteFile: "bld-helium-drill.webp",
    accentColor: "#f59e0b",
    canDemolish: true,
  },
  {
    id: "specialty_refinery",
    name: "特产精炼厂",
    nameEn: "Specialty Refinery",
    subtitle: "开采本星独占异星特产 · 拍在特产矿脉 +50% · 紧邻发射井 +25%",
    subtitleEn: "Extracts planet specialty · +50% on Spec Vein · +25% next to Launch Pad",
    footprintW: 1,
    footprintH: 1,
    maxCount: 2,
    maxLevel: 10,
    reqCmdLevel: PLANET_REFINERY_MIN_CMD_LEVEL,
    powerDelta: -5,
    powerPerLevel: 0,
    buildCostHe3: 220,
    buildCostAlloy: 120,
    baseUpgradeHe3: 240,
    baseBuildSec: 2700,
    he3PerLevel: 0,
    specPerLevel: 5,
    ecoPerLevel: 0,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    preferredTile: "spec_vein",
    interiorArtFile: "colony-c5.webp",
    spriteFile: "bld-specialty-refinery.webp",
    accentColor: "#c084fc",
    canDemolish: true,
  },
  {
    id: "bio_dome",
    name: "生态穹顶",
    nameEn: "Bio-Dome",
    subtitle: "推动行星生态演进 · 紧邻大气改造塔触发「绿洲共振 +30%」",
    subtitleEn: "Boosts terraforming · +30% Oasis Resonance next to Atmo Tower",
    footprintW: 1,
    footprintH: 1,
    maxCount: 3,
    maxLevel: 10,
    reqCmdLevel: 1,
    powerDelta: -3,
    powerPerLevel: 0,
    buildCostHe3: 130,
    buildCostAlloy: 0,
    baseUpgradeHe3: 160,
    baseBuildSec: 1800,
    he3PerLevel: 6,
    specPerLevel: 0,
    ecoPerLevel: 10,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    interiorArtFile: "colony-c2.webp",
    spriteFile: "bld-bio-dome.webp",
    accentColor: "#34d399",
    canDemolish: true,
  },
  {
    id: "atmo_tower",
    name: "大气改造塔",
    nameEn: "Atmo Tower",
    subtitle: "强力推进生态演化 S0→S3 · 与生态穹顶相邻共振 +30%",
    subtitleEn: "Accelerates S0→S3 evolution · +30% Oasis Resonance with Bio-Dome",
    footprintW: 1,
    footprintH: 1,
    maxCount: 2,
    maxLevel: 10,
    reqCmdLevel: 2,
    powerDelta: -4,
    powerPerLevel: 0,
    buildCostHe3: 210,
    buildCostAlloy: 0,
    baseUpgradeHe3: 220,
    baseBuildSec: 2400,
    he3PerLevel: 0,
    specPerLevel: 0,
    ecoPerLevel: 14,
    buildSpeedPerLv: 0,
    globalYieldLv: 0,
    interiorArtFile: "colony-c4.webp",
    spriteFile: "bld-atmo-tower.webp",
    accentColor: "#2dd4bf",
    canDemolish: true,
  },
  {
    id: "xeno_lab",
    name: "外星科研所",
    nameEn: "Xeno Research Lab",
    subtitle: "全帝国工坊与远征提速 +4%/级 · 全文明四基地产速 +2%/级",
    subtitleEn: "Empire foundry & mission speed +4%/lv · All-4-Realm yield +2%/lv",
    footprintW: 1,
    footprintH: 1,
    maxCount: 2,
    maxLevel: 10,
    reqCmdLevel: 2,
    powerDelta: -4,
    powerPerLevel: 0,
    buildCostHe3: 260,
    buildCostAlloy: 100,
    baseUpgradeHe3: 260,
    baseBuildSec: 3000,
    he3PerLevel: 0,
    specPerLevel: 0,
    ecoPerLevel: 0,
    buildSpeedPerLv: 4,
    globalYieldLv: 2,
    interiorArtFile: "colony-c5.webp",
    spriteFile: "bld-xeno-lab.webp",
    accentColor: "#60a5fa",
    canDemolish: true,
  },
  {
    id: "launch_pad",
    name: "太空发射井",
    nameEn: "Orbital Launch Pad",
    subtitle: "紧邻的氦-3 钻井与特产精炼厂触发「直运工业簇 +25%」",
    subtitleEn: "Adjacent Drills & Refineries gain +25% Direct Logistics yield",
    footprintW: 1,
    footprintH: 1,
    maxCount: 1,
    maxLevel: 10,
    reqCmdLevel: 3,
    powerDelta: -5,
    powerPerLevel: 0,
    buildCostHe3: 320,
    buildCostAlloy: 160,
    baseUpgradeHe3: 300,
    baseBuildSec: 3600,
    he3PerLevel: 10,
    specPerLevel: 0,
    ecoPerLevel: 0,
    buildSpeedPerLv: 0,
    globalYieldLv: 2,
    interiorArtFile: "colony-c6.webp",
    spriteFile: "bld-launch-pad.webp",
    accentColor: "#fb923c",
    canDemolish: true,
  },
  {
    id: "planet_wonder",
    name: "行星奇观 (2×2)",
    nameEn: "Planetary Wonder (2×2)",
    subtitle: "占 2×2 黄金地段 · 四周相邻建筑全产出 +20% · 全文明永久光环 +6%/级",
    subtitleEn: "2×2 landmark · Adjacent buildings +20% · Empire yield +6%/lv",
    footprintW: 2,
    footprintH: 2,
    maxCount: 1,
    maxLevel: 5,
    reqCmdLevel: PLANET_WONDER_MIN_CMD_LEVEL,
    powerDelta: -8,
    powerPerLevel: 0,
    buildCostHe3: 900,
    buildCostAlloy: 450,
    baseUpgradeHe3: 850,
    baseBuildSec: 10800,
    he3PerLevel: 0,
    specPerLevel: 0,
    ecoPerLevel: 18,
    buildSpeedPerLv: 0,
    globalYieldLv: 6,
    interiorArtFile: "colony-base.webp",
    spriteFile: "bld-planet-wonder.webp",
    accentColor: "#fde047",
    canDemolish: true,
  },
] as const;

export function planetBuildingDefById(id: string): PlanetBuildingDef | undefined {
  return PLANET_BUILDING_CATALOG.find((b) => b.id === id);
}

export function galaxyPlanetDefById(id: string): GalaxyPlanetDef | undefined {
  return GALAXY_PLANET_CATALOG.find((p) => p.id === id);
}

// ==================== Deterministic 7x5 Planet Terrain ====================

export interface PlanetTileSpec {
  x: number;
  y: number;
  terrain: "plain" | "he3_vein" | "geo_rift" | "spec_vein";
  obstacle: "" | "rock" | "crystal" | "ruins";
}

export function planetTileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function planetTerrainLayout(planetId: string): PlanetTileSpec[] {
  const seedShift = Math.max(
    0,
    GALAXY_PLANET_CATALOG.findIndex((p) => p.id === planetId),
  );
  const he3Sets: [number, number][][] = [
    [[4, 2], [1, 3]],
    [[2, 3], [5, 1]],
    [[4, 1], [1, 2]],
    [[5, 2], [2, 3]],
    [[4, 2], [2, 1]],
    [[5, 3], [1, 1]],
  ];
  const geoSets: [number, number][][] = [
    [[2, 2], [5, 3]],
    [[3, 1], [5, 3]],
    [[2, 2], [4, 3]],
    [[2, 1], [4, 3]],
    [[3, 3], [5, 1]],
    [[2, 2], [4, 1]],
  ];
  const specSets: [number, number][][] = [
    [[5, 1], [1, 1]],
    [[1, 1], [6, 2]],
    [[5, 2], [1, 3]],
    [[1, 2], [6, 3]],
    [[1, 1], [6, 2]],
    [[1, 3], [6, 1]],
  ];
  const obsSets: [number, number, "rock" | "crystal" | "ruins"][][] = [
    [[0, 0, "rock"], [6, 0, "crystal"], [0, 4, "ruins"], [6, 4, "rock"], [1, 0, "rock"], [5, 4, "crystal"], [0, 2, "ruins"], [6, 2, "rock"]],
    [[0, 0, "crystal"], [6, 0, "crystal"], [0, 4, "rock"], [6, 4, "ruins"], [2, 0, "crystal"], [4, 4, "rock"], [0, 3, "crystal"], [6, 3, "ruins"]],
    [[0, 0, "ruins"], [6, 0, "rock"], [0, 4, "crystal"], [6, 4, "ruins"], [1, 0, "crystal"], [5, 0, "ruins"], [0, 2, "rock"], [6, 3, "crystal"]],
    [[0, 0, "rock"], [6, 0, "rock"], [0, 4, "crystal"], [6, 4, "rock"], [3, 0, "ruins"], [3, 4, "rock"], [0, 1, "rock"], [5, 4, "crystal"]],
    [[0, 0, "crystal"], [6, 0, "ruins"], [0, 4, "crystal"], [6, 4, "ruins"], [2, 0, "rock"], [4, 0, "crystal"], [0, 3, "ruins"], [6, 1, "crystal"]],
    [[0, 0, "ruins"], [6, 0, "ruins"], [0, 4, "ruins"], [6, 4, "crystal"], [1, 4, "ruins"], [5, 0, "crystal"], [0, 1, "ruins"], [6, 3, "ruins"]],
  ];
  const idx = seedShift % he3Sets.length;
  const inSet = (arr: [number, number][], x: number, y: number) => arr.some(([px, py]) => px === x && py === y);
  const obsAt = (x: number, y: number): "" | "rock" | "crystal" | "ruins" => {
    const found = obsSets[idx].find(([ox, oy]) => ox === x && oy === y);
    return found ? found[2] : "";
  };
  const tiles: PlanetTileSpec[] = [];
  for (let y = 0; y < PLANET_GRID_ROWS; y++) {
    for (let x = 0; x < PLANET_GRID_COLS; x++) {
      let terrain: PlanetTileSpec["terrain"] = "plain";
      if (inSet(he3Sets[idx], x, y)) terrain = "he3_vein";
      else if (inSet(geoSets[idx], x, y)) terrain = "geo_rift";
      else if (inSet(specSets[idx], x, y)) terrain = "spec_vein";
      const obstacle = x === 3 && y === 2 ? "" : obsAt(x, y);
      tiles.push({ x, y, terrain, obstacle });
    }
  }
  return tiles;
}

// ==================== Local Save Structures & Normalization ====================

export interface LocalPlanetPlacementSave {
  instanceId: string;
  buildingId: PlanetBuildingId;
  x: number;
  y: number;
  level: number;
  flipped?: boolean;
  underBuild?: boolean;
}

export interface LocalPlanetSave {
  planetId: GalaxyPlanetId;
  surveyed: boolean;
  conquered: boolean;
  conqueredAt?: number;
  governorKind?: "" | "vip" | "crew";
  governorId?: string;
  placements: LocalPlanetPlacementSave[];
  clearedObstacles: string[];
  lastCollectAt: number;
}

export interface LocalGalaxyConquestSave {
  id: string;
  planetId: GalaxyPlanetId;
  leadVipId: string;
  vanguardCrewIds: string[];
  fleetPower: number;
  startedAt: number;
  endsAt: number;
  totalSec: number;
}

export interface LocalGalaxySave {
  planets: Record<GalaxyPlanetId, LocalPlanetSave>;
  activeConquest: LocalGalaxyConquestSave | null;
  legacyMigrated?: boolean;
}

export function defaultPlanetPlacements(planetId: string): LocalPlanetPlacementSave[] {
  return [
    { instanceId: `${planetId}_hub`, buildingId: "command_hub", x: 3, y: 2, level: 1 },
  ];
}

export function defaultLocalGalaxySave(): LocalGalaxySave {
  const planets = {} as Record<GalaxyPlanetId, LocalPlanetSave>;
  for (const p of GALAXY_PLANET_CATALOG) {
    planets[p.id] = {
      planetId: p.id,
      surveyed: p.id === "p1_crimson",
      conquered: false,
      placements: [],
      clearedObstacles: [],
      lastCollectAt: 0,
    };
  }
  return { planets, activeConquest: null, legacyMigrated: false };
}

export function normalizeLocalGalaxySave(
  raw: LocalGalaxySave | undefined,
  colony: LocalColonySave | undefined,
  nowMs: number,
): LocalGalaxySave {
  const base = defaultLocalGalaxySave();
  const out: LocalGalaxySave = {
    planets: base.planets,
    activeConquest: raw?.activeConquest ?? null,
    legacyMigrated: Boolean(raw?.legacyMigrated),
  };
  if (raw?.planets) {
    for (const p of GALAXY_PLANET_CATALOG) {
      const prev = raw.planets[p.id];
      if (!prev) continue;
      out.planets[p.id] = {
        planetId: p.id,
        surveyed: Boolean(prev.surveyed || prev.conquered || p.id === "p1_crimson"),
        conquered: Boolean(prev.conquered),
        conqueredAt: prev.conqueredAt,
        governorKind: prev.governorKind ?? "",
        governorId: prev.governorId ?? "",
        placements: Array.isArray(prev.placements) ? prev.placements.map((pl) => ({ ...pl })) : [],
        clearedObstacles: Array.isArray(prev.clearedObstacles) ? [...prev.clearedObstacles] : [],
        lastCollectAt: prev.lastCollectAt || (prev.conquered ? nowMs : 0),
      };
      if (out.planets[p.id].conquered && out.planets[p.id].placements.length === 0) {
        out.planets[p.id].placements = defaultPlanetPlacements(p.id);
      }
    }
  }
  if (!out.legacyMigrated && colony?.launched) {
    out.legacyMigrated = true;
    const p1 = out.planets.p1_crimson;
    if (!p1.conquered) {
      p1.surveyed = true;
      p1.conquered = true;
      p1.conqueredAt = colony.launchedAt || nowMs;
      p1.lastCollectAt = colony.lastCollectAt || nowMs;
      const pls: LocalPlanetPlacementSave[] = [
        { instanceId: "p1_crimson_hub", buildingId: "command_hub", x: 3, y: 2, level: 2 },
      ];
      const mapping: Array<[keyof LocalColonySave["outposts"], PlanetBuildingId, number, number]> = [
        ["geo_reactor", "geo_reactor", 2, 2],
        ["helium_extractor", "helium_drill", 4, 2],
        ["bio_dome", "bio_dome", 3, 1],
        ["atmo_tower", "atmo_tower", 4, 1],
        ["xenolab", "xeno_lab", 2, 1],
        ["space_elevator", "launch_pad", 4, 3],
      ];
      for (const [oldId, newId, gx, gy] of mapping) {
        const o = colony.outposts?.[oldId];
        if (o?.unlocked) {
          pls.push({
            instanceId: `p1_mig_${newId}`,
            buildingId: newId,
            x: gx,
            y: gy,
            level: Math.max(1, Math.min(PLANET_MAX_BUILDING_LEVEL, o.level)),
          });
        }
      }
      p1.placements = pls;
    }
  }
  return out;
}

// ==================== Fleet Power, Building Costs & Adjacency Engine ====================

export function fleetPowerGrade(power: number): string {
  if (power >= 1120) return "EX";
  if (power >= 860) return "SSS+";
  if (power >= 680) return "SSS";
  if (power >= 480) return "SS";
  if (power >= 320) return "S";
  if (power >= 180) return "A";
  if (power >= 120) return "B";
  return "C";
}

function affinityTierLocal(aff = 0): number {
  let tier = 0;
  for (const th of AFFINITY_THRESHOLDS) {
    if (aff >= th) tier += 1;
  }
  return tier;
}

export function computeLocalBaseFleetPower(ship?: LocalStarshipSave): number {
  if (!ship?.launched) return 0;
  const hull = starshipHullClassDef(ship.hullTier ?? 1);
  let totalDeckLv = 0;
  for (const d of STARSHIP_DECK_CATALOG) {
    const rec = ship.decks?.[d.id];
    if (rec?.unlocked) totalDeckLv += Math.max(1, rec.level);
  }
  let totalSysLv = 0;
  if (ship.systems) {
    for (const lv of Object.values(ship.systems)) totalSysLv += Math.max(0, lv || 0);
  }
  return hull.fleetPowerBonus + totalDeckLv * 8 + totalSysLv * 12;
}

export function computeLocalSquadFleetPower(params: {
  ship?: LocalStarshipSave;
  leadVipId: string;
  vanguardCrewIds: string[];
  vipRank?: Record<string, number>;
  vipCombatXp?: Record<string, number>;
  vipAffinity?: Record<string, number>;
  crew?: Record<string, { stars: number; level?: number }>;
}): number {
  let power = computeLocalBaseFleetPower(params.ship);
  if (params.leadVipId) {
    const rank = Math.max(0, Math.min(VIP_MAX_RANK, params.vipRank?.[params.leadVipId] ?? 0));
    const { level: cLv } = vipCombatLevelFromXp(params.vipCombatXp?.[params.leadVipId] ?? 0, rank);
    const affTier = affinityTierLocal(params.vipAffinity?.[params.leadVipId] ?? 0);
    power += 35 + cLv * 4 + rank * 45 + affTier * 8;
  }
  const seen = new Set<string>();
  let count = 0;
  for (const cid of params.vanguardCrewIds) {
    if (!cid || seen.has(cid) || count >= 2) continue;
    seen.add(cid);
    const cr = params.crew?.[cid];
    if (cr) {
      const mult = cr.stars >= 4 ? 1.5 : 1.0;
      const lv = Math.max(1, Math.min(60, Math.trunc(cr.level ?? 1)));
      power += Math.round(Math.max(1, cr.stars) * 18 * mult) + lv * 2 + Math.floor(lv / 10) * 6;
      count += 1;
    }
  }
  return power;
}

export function planetBuildingUpgradeCostHe3(def: PlanetBuildingDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseUpgradeHe3 * Math.pow(1.42, Math.max(0, curLevel - 1)));
}

export function planetBuildingBuildDurationSec(
  _def: PlanetBuildingDef,
  _targetLevel: number,
  _isPlace: boolean,
  _speedPct: number,
): number {
  return 0;
}

export function footprintAdjacent(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  for (let x1 = ax; x1 < ax + aw; x1++) {
    for (let y1 = ay; y1 < ay + ah; y1++) {
      for (let x2 = bx; x2 < bx + bw; x2++) {
        for (let y2 = by; y2 < by + bh; y2++) {
          if (Math.abs(x1 - x2) + Math.abs(y1 - y2) === 1) return true;
        }
      }
    }
  }
  return false;
}

export function footprintWithinChebyshev1(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  for (let x1 = ax; x1 < ax + aw; x1++) {
    for (let y1 = ay; y1 < ay + ah; y1++) {
      for (let x2 = bx; x2 < bx + bw; x2++) {
        for (let y2 = by; y2 < by + bh; y2++) {
          if (Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1) return true;
        }
      }
    }
  }
  return false;
}

export function planetEcoStageForScore(score: number): { stage: number; name: string } {
  if (score >= 120) return { stage: 3, name: "盖亚星城" };
  if (score >= 70) return { stage: 2, name: "蓝海绿洲" };
  if (score >= 30) return { stage: 1, name: "极光大气" };
  return { stage: 0, name: "荒芜前哨" };
}

export function planetQueueMaxForSave(ps?: LocalPlanetSave): number {
  if (!ps?.conquered) return 1;
  return ps.placements.some((pl) => pl.buildingId === "command_hub" && pl.level >= 4 && !pl.underBuild) ? 2 : 1;
}

export function planetCanPlaceFootprint(
  pv: PlanetState,
  x: number,
  y: number,
  w: number,
  h: number,
  ignoreInstanceId = "",
): string {
  if (x < 0 || y < 0 || x + w > PLANET_GRID_COLS || y + h > PLANET_GRID_ROWS) {
    return "目标坐标超出 7×5 星球建造边界";
  }
  const tileMap = new Map<string, PlanetTileState>();
  for (const t of pv.tiles) tileMap.set(planetTileKey(t.x, t.y), t);
  for (let dx = 0; dx < w; dx++) {
    for (let dy = 0; dy < h; dy++) {
      const t = tileMap.get(planetTileKey(x + dx, y + dy));
      if (!t) return "无效地块坐标";
      if (t.obstacle) return "目标地块存在障碍物，请先消耗氦-3 一键清理";
      if (t.occupiedBy && t.occupiedBy !== ignoreInstanceId) return "目标地块已被其他建筑占用";
    }
  }
  return "";
}

/** Preview live adjacency synergy tags & bonus if placing `buildingId` at (x, y) */
export function previewPlacementSynergies(
  pv: PlanetState,
  buildingId: PlanetBuildingId,
  x: number,
  y: number,
  ignoreInstanceId = "",
): { richVein: boolean; bonusPct: number; tags: string[] } {
  const bdef = planetBuildingDefById(buildingId);
  if (!bdef) return { richVein: false, bonusPct: 0, tags: [] };
  const tile = pv.tiles.find((t) => t.x === x && t.y === y);
  const richVein = Boolean(bdef.preferredTile && tile?.terrain === bdef.preferredTile);
  let bonusPct = 0;
  const tags: string[] = [];
  if (richVein) {
    if (bdef.id === "geo_reactor") {
      tags.push("🔥 裂隙电 +40%");
    } else {
      bonusPct += PLANET_RICH_VEIN_BONUS_PCT;
      tags.push("💎 富矿 +50%");
    }
  }
  let hasPower = false;
  let hasOasis = false;
  let hasLog = false;
  let hasWonder = false;
  for (const other of pv.placements) {
    if (other.instanceId === ignoreInstanceId || other.underBuild) continue;
    const odef = planetBuildingDefById(other.buildingId);
    if (!odef) continue;
    if (
      odef.id === "geo_reactor" &&
      !hasPower &&
      (bdef.he3PerLevel > 0 || bdef.specPerLevel > 0 || bdef.ecoPerLevel > 0) &&
      footprintWithinChebyshev1(other.x, other.y, other.w, other.h, x, y, bdef.footprintW, bdef.footprintH)
    ) {
      hasPower = true;
      bonusPct += PLANET_POWER_AURA_PCT;
      tags.push("⚡ 供能圈 +15%");
    }
    if (
      ((bdef.id === "bio_dome" && odef.id === "atmo_tower") ||
        (bdef.id === "atmo_tower" && odef.id === "bio_dome")) &&
      !hasOasis &&
      footprintAdjacent(x, y, bdef.footprintW, bdef.footprintH, other.x, other.y, other.w, other.h)
    ) {
      hasOasis = true;
      bonusPct += PLANET_OASIS_AURA_PCT;
      tags.push("🌿 绿洲共振 +30%");
    }
    if (
      odef.id === "launch_pad" &&
      !hasLog &&
      (bdef.id === "helium_drill" || bdef.id === "specialty_refinery") &&
      footprintAdjacent(x, y, bdef.footprintW, bdef.footprintH, other.x, other.y, other.w, other.h)
    ) {
      hasLog = true;
      bonusPct += PLANET_LOGISTICS_AURA_PCT;
      tags.push("🚀 直运簇 +25%");
    }
    if (
      odef.id === "planet_wonder" &&
      !hasWonder &&
      footprintAdjacent(x, y, bdef.footprintW, bdef.footprintH, other.x, other.y, other.w, other.h)
    ) {
      hasWonder = true;
      bonusPct += PLANET_WONDER_AURA_PCT;
      tags.push("✨ 奇观朝圣 +20%");
    }
  }
  return { richVein, bonusPct, tags };
}

export interface LocalGalaxyCrossBonuses {
  globalYieldPct: number;
  buildSpeedPct: number;
  offlineBonusHrs: number;
}

export function buildConquestBattleLogs(pdef: GalaxyPlanetDef, leadName: string, pct: number): string[] {
  const logs = [`【启航】${leadName} 率领护航编队点火跃迁，突破 ${pdef.code} ${pdef.name} 外围小行星带。`];
  if (pct >= 33) {
    logs.push(`【轨道压制】轨道扫描完成，锁定 ${pdef.specialtyName} 主富矿脉与平坦着陆坐标 (3,2)。`);
  }
  if (pct >= 66) {
    logs.push("【空降突破】拓荒登陆舱成功穿越大气层，先遣指挥舱龙骨锚定地表！");
  }
  if (pct >= 100) {
    logs.push(`【全面占领】${pdef.code} ${pdef.name} 已肃清着陆区，等待总控官插旗宣誓并开启首通宝箱！`);
  }
  return logs;
}

export function computeLocalGalaxyView(params: {
  raw?: LocalGalaxySave;
  colony?: LocalColonySave;
  starship?: LocalStarshipSave;
  station?: LocalStationSave;
  materials: BunkerMaterialsState;
  vipRank?: Record<string, number>;
  crew?: Record<string, { stars: number }>;
  bunkerBuildSpeedPct?: number;
  buildQueue?: LocalBuildJobSave[];
  nowMs?: number;
}): { galaxy: GalaxyState; cross: LocalGalaxyCrossBonuses } {
  const nowMs = params.nowMs ?? Date.now();
  const st = normalizeLocalGalaxySave(params.raw, params.colony, nowMs);
  const shipLaunched = Boolean(params.starship?.launched);
  const hullTier = Math.max(1, Math.min(STARSHIP_MAX_HULL_TIER, params.starship?.hullTier ?? 1));
  const surveyLv = params.station?.launched ? (params.station.research?.colony_survey ?? 0) : 0;
  const baseBuildSpeed = params.bunkerBuildSpeedPct ?? 0;

  const planets: PlanetState[] = [];
  let conqueredCount = 0;
  let totalPendingHe3 = 0;
  let totalPendingSpec = 0;
  let empireYieldExport = 0;
  let empireBuildSpeedPct = 0;
  let empireOfflineHours = 0;

  for (const pdef of GALAXY_PLANET_CATALOG) {
    const ps = st.planets[pdef.id];
    const layout = planetTerrainLayout(pdef.id);
    const cleared = new Set(ps?.clearedObstacles ?? []);
    const terrainByKey = new Map<string, PlanetTileSpec>();
    for (const t of layout) terrainByKey.set(planetTileKey(t.x, t.y), t);

    const placeJobs: Record<string, ReturnType<typeof toBuildJobView>> = {};
    const clearJobs: Record<string, ReturnType<typeof toBuildJobView>> = {};
    let queueUsed = 0;
    const prefix = `${pdef.id}:`;
    for (const bj of params.buildQueue ?? []) {
      if (bj.realm !== "colony" || !bj.targetId.startsWith(prefix)) continue;
      queueUsed += 1;
      const sub = bj.targetId.slice(prefix.length);
      const jv = toBuildJobView(bj, nowMs);
      if (bj.kind === "planet_clear") clearJobs[sub] = jv;
      else placeJobs[sub] = jv;
    }

    let govKind: "" | "vip" | "crew" = "";
    let govId = "";
    let govName = "";
    let govBonusPct = 0;
    if (ps?.conquered && ps.governorId) {
      if (ps.governorKind === "vip") {
        const vd = AI_SQUAD_CATALOG.find((v) => v.id === ps.governorId);
        if (vd) {
          govKind = "vip";
          govId = vd.id;
          govName = vd.name;
          const rank = Math.max(0, Math.min(VIP_MAX_RANK, params.vipRank?.[vd.id] ?? 0));
          govBonusPct = 10 + rank * 6;
        }
      } else if (ps.governorKind === "crew") {
        const cd = CREW_CATALOG.find((c) => c.id === ps.governorId);
        const cr = params.crew?.[ps.governorId];
        if (cd && cr && cr.stars >= 4) {
          govKind = "crew";
          govId = cd.id;
          govName = cd.name;
          govBonusPct = 8 + (cr.stars - 3) * 4;
        }
      }
    }

    let cmdLv = 1;
    let powerUsed = 0;
    let powerCap = 0;
    let planetBuildSpeed = baseBuildSpeed;
    let globalYieldExport = 0;
    let ecoScore = 0;
    const placements = ps?.conquered ? ps.placements : [];
    const occupiedBy: Record<string, string> = {};

    for (const pl of placements) {
      const bdef = planetBuildingDefById(pl.buildingId);
      if (!bdef) continue;
      for (let dx = 0; dx < bdef.footprintW; dx++) {
        for (let dy = 0; dy < bdef.footprintH; dy++) {
          occupiedBy[planetTileKey(pl.x + dx, pl.y + dy)] = pl.instanceId;
        }
      }
      if (pl.buildingId === "command_hub" && !pl.underBuild) cmdLv = Math.max(1, pl.level);
      if (!pl.underBuild) {
        if (bdef.buildSpeedPerLv > 0) planetBuildSpeed += bdef.buildSpeedPerLv * pl.level;
        if (bdef.globalYieldLv > 0) globalYieldExport += bdef.globalYieldLv * pl.level;
      }
    }
    planetBuildSpeed = Math.min(40, planetBuildSpeed);

    const synergyLinks: PlanetSynergyLink[] = [];
    const placeViews: PlanetPlacementState[] = [];
    let totalHe3Hourly = 0;
    let totalSpecHourly = 0;

    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i];
      const bdef = planetBuildingDefById(pl.buildingId);
      if (!bdef) continue;
      const lv = Math.max(1, pl.level);
      const tile = terrainByKey.get(planetTileKey(pl.x, pl.y));
      const richActive = Boolean(bdef.preferredTile && tile?.terrain === bdef.preferredTile);

      let pDelta = bdef.powerDelta;
      if (bdef.powerDelta > 0) {
        pDelta = bdef.powerDelta + Math.max(0, lv - 1) * bdef.powerPerLevel;
        if (richActive && bdef.id === "geo_reactor") {
          pDelta = Math.round(pDelta * (1 + PLANET_GEO_RIFT_POWER_PCT / 100));
        }
        if (!pl.underBuild) powerCap += pDelta;
      } else if (bdef.powerDelta < 0 && !pl.underBuild) {
        powerUsed += -bdef.powerDelta;
      }

      let adjPct = 0;
      const tags: string[] = [];
      let hasPower = false;
      let hasOasis = false;
      let hasLog = false;
      let hasWonder = false;

      if (!pl.underBuild) {
        for (let j = 0; j < placements.length; j++) {
          if (i === j || placements[j].underBuild) continue;
          const other = placements[j];
          const odef = planetBuildingDefById(other.buildingId);
          if (!odef) continue;

          if (
            odef.id === "geo_reactor" &&
            !hasPower &&
            (bdef.he3PerLevel > 0 || bdef.specPerLevel > 0 || bdef.ecoPerLevel > 0) &&
            footprintWithinChebyshev1(other.x, other.y, odef.footprintW, odef.footprintH, pl.x, pl.y, bdef.footprintW, bdef.footprintH)
          ) {
            hasPower = true;
            adjPct += PLANET_POWER_AURA_PCT;
            tags.push("⚡ 供能圈 +15%");
            synergyLinks.push({ kind: "power", fromInstId: other.instanceId, toInstId: pl.instanceId, bonusPct: PLANET_POWER_AURA_PCT });
          }
          if (
            ((bdef.id === "bio_dome" && odef.id === "atmo_tower") ||
              (bdef.id === "atmo_tower" && odef.id === "bio_dome")) &&
            !hasOasis &&
            footprintAdjacent(pl.x, pl.y, bdef.footprintW, bdef.footprintH, other.x, other.y, odef.footprintW, odef.footprintH)
          ) {
            hasOasis = true;
            adjPct += PLANET_OASIS_AURA_PCT;
            tags.push("🌿 绿洲共振 +30%");
            if (bdef.id === "bio_dome") {
              synergyLinks.push({ kind: "oasis", fromInstId: pl.instanceId, toInstId: other.instanceId, bonusPct: PLANET_OASIS_AURA_PCT });
            }
          }
          if (
            odef.id === "launch_pad" &&
            !hasLog &&
            (bdef.id === "helium_drill" || bdef.id === "specialty_refinery") &&
            footprintAdjacent(pl.x, pl.y, bdef.footprintW, bdef.footprintH, other.x, other.y, odef.footprintW, odef.footprintH)
          ) {
            hasLog = true;
            adjPct += PLANET_LOGISTICS_AURA_PCT;
            tags.push("🚀 直运簇 +25%");
            synergyLinks.push({ kind: "logistics", fromInstId: other.instanceId, toInstId: pl.instanceId, bonusPct: PLANET_LOGISTICS_AURA_PCT });
          }
          if (
            odef.id === "planet_wonder" &&
            !hasWonder &&
            footprintAdjacent(pl.x, pl.y, bdef.footprintW, bdef.footprintH, other.x, other.y, odef.footprintW, odef.footprintH)
          ) {
            hasWonder = true;
            adjPct += PLANET_WONDER_AURA_PCT;
            tags.push("✨ 奇观朝圣 +20%");
            synergyLinks.push({ kind: "wonder", fromInstId: other.instanceId, toInstId: pl.instanceId, bonusPct: PLANET_WONDER_AURA_PCT });
          }
        }
      }

      let richMult = 1.0;
      if (richActive && (bdef.id === "helium_drill" || bdef.id === "specialty_refinery")) {
        richMult = 1 + PLANET_RICH_VEIN_BONUS_PCT / 100;
        tags.unshift("💎 富矿 +50%");
      } else if (richActive && bdef.id === "geo_reactor") {
        tags.unshift("🔥 裂隙电 +40%");
      }

      const totalMult = richMult * (1 + (adjPct + govBonusPct) / 100);
      let he3H = 0;
      let specH = 0;
      let ecoB = 0;
      if (!pl.underBuild) {
        if (bdef.he3PerLevel > 0) he3H = Math.round(bdef.he3PerLevel * lv * totalMult);
        if (bdef.specPerLevel > 0) {
          if (pdef.specialtyMaterial === "helium3") {
            he3H += Math.round(bdef.specPerLevel * 4 * lv * totalMult);
          } else {
            specH = Math.round(bdef.specPerLevel * lv * totalMult);
          }
        }
        if (bdef.ecoPerLevel > 0) ecoB = Math.round(bdef.ecoPerLevel * lv * (1 + adjPct / 100));
      }
      totalHe3Hourly += he3H;
      totalSpecHourly += specH;
      ecoScore += ecoB;

      const nextUpgradeHe3 = !pl.underBuild && lv < bdef.maxLevel ? planetBuildingUpgradeCostHe3(bdef, lv) : null;
      const nextBuildSec = !pl.underBuild && lv < bdef.maxLevel ? planetBuildingBuildDurationSec(bdef, lv + 1, false, planetBuildSpeed) : 0;

      placeViews.push({
        instanceId: pl.instanceId,
        buildingId: pl.buildingId,
        x: pl.x,
        y: pl.y,
        w: bdef.footprintW,
        h: bdef.footprintH,
        level: lv,
        flipped: Boolean(pl.flipped),
        underBuild: Boolean(pl.underBuild),
        richVeinActive: richActive,
        adjacencyPct: adjPct,
        synergyTags: tags,
        he3Hourly: he3H,
        specHourly: specH,
        ecoScore: ecoB,
        powerDelta: pDelta,
        nextUpgradeHe3,
        nextBuildSec,
        activeJob: placeJobs[pl.instanceId] ?? null,
      });
    }

    const { stage: ecoStage, name: ecoStageName } = planetEcoStageForScore(ecoScore);
    if (ps?.conquered) globalYieldExport += ecoStage * 3;

    const clearSec = 0;
    const tileViews: PlanetTileState[] = layout.map((t) => {
      const k = planetTileKey(t.x, t.y);
      const obs = cleared.has(k) ? "" : t.obstacle;
      return {
        x: t.x,
        y: t.y,
        terrain: t.terrain,
        obstacle: obs,
        clearJob: clearJobs[k] ?? null,
        clearCost: obs ? PLANET_OBSTACLE_CLEAR_COST : 0,
        clearSec: obs ? clearSec : 0,
        occupiedBy: occupiedBy[k] ?? "",
      };
    });

    const offCapH = PLANET_BASE_OFFLINE_HOURS + ecoStage * 1.5;
    let pendingHe3 = 0;
    let pendingSpec = 0;
    if (ps?.conquered && ps.lastCollectAt > 0) {
      const elapsedH = Math.min(offCapH, Math.max(0, (nowMs - ps.lastCollectAt) / 3600000));
      pendingHe3 = Math.floor(totalHe3Hourly * elapsedH);
      pendingSpec = Math.floor(totalSpecHourly * elapsedH);
    }

    const surveyed = Boolean(ps?.surveyed);
    const conquered = Boolean(ps?.conquered);
    const prevConquered = !pdef.prevPlanetId || Boolean(st.planets[pdef.prevPlanetId]?.conquered);
    let lockReason = "";
    if (!shipLaunched) {
      lockReason = "需先启航独立星舰";
    } else if (!prevConquered) {
      const prevDef = galaxyPlanetDefById(pdef.prevPlanetId ?? "");
      lockReason = prevDef ? `需先占领 ${prevDef.code} ${prevDef.name}` : "需先占领前置星球";
    } else if (hullTier < pdef.reqHullTier) {
      lockReason = `需星舰升阶至「${starshipHullClassDef(pdef.reqHullTier).name}」`;
    } else if (pdef.reqStationSurveyLv > 0 && surveyLv < pdef.reqStationSurveyLv) {
      lockReason = `需太空站殖民测绘 Lv.${pdef.reqStationSurveyLv}（当前 Lv.${surveyLv}）`;
    }

    const canSurvey = !surveyed && !conquered && prevConquered && shipLaunched && params.materials.computeBeacons >= pdef.surveyChartsCost;
    const canConquer = surveyed && !conquered && !lockReason && !st.activeConquest && params.materials.promoBadges >= pdef.conquestPodsCost;

    if (conquered) {
      conqueredCount += 1;
      totalPendingHe3 += pendingHe3;
      totalPendingSpec += pendingSpec;
      empireYieldExport += globalYieldExport;
      empireOfflineHours += ecoStage * 0.5;
      if (planetBuildSpeed > 0) empireBuildSpeedPct += Math.min(20, planetBuildSpeed);
      if (pdef.id === "p5_nebula") empireBuildSpeedPct += 8;
    }

    planets.push({
      ...pdef,
      surveyed,
      conquered,
      canSurvey,
      canConquer,
      lockReason: lockReason || undefined,
      governorKind: govKind || undefined,
      governorId: govId || undefined,
      governorName: govName || undefined,
      governorBonusPct: govBonusPct,
      commandLevel: cmdLv,
      buildingCap: 8 + cmdLv * 2,
      queueUsed,
      queueMax: planetQueueMaxForSave(ps),
      powerUsed,
      powerCap,
      ecoScore,
      ecoStage,
      ecoStageName,
      he3Hourly: totalHe3Hourly,
      specHourly: totalSpecHourly,
      pendingHe3,
      pendingSpec,
      offlineCapHours: offCapH,
      buildSpeedBonusPct: planetBuildSpeed,
      globalYieldExport,
      tiles: tileViews,
      placements: placeViews,
      synergyLinks,
    });
  }

  let activeConquest: GalaxyConquestState | null = null;
  if (st.activeConquest) {
    const ac = st.activeConquest;
    const pdef = galaxyPlanetDefById(ac.planetId);
    const vd = AI_SQUAD_CATALOG.find((v) => v.id === ac.leadVipId);
    const remMs = Math.max(0, ac.endsAt - nowMs);
    const remSec = Math.ceil(remMs / 1000);
    const totalSec = Math.max(1, ac.totalSec);
    const pct = remSec === 0 ? 100 : Math.min(100, Math.round(((totalSec - remSec) / totalSec) * 100));
    activeConquest = {
      id: ac.id,
      planetId: ac.planetId,
      planetName: pdef ? `${pdef.code} ${pdef.name}` : ac.planetId,
      leadVipId: ac.leadVipId,
      leadVipName: vd?.name ?? ac.leadVipId,
      vanguardCrewIds: ac.vanguardCrewIds ?? [],
      fleetPower: ac.fleetPower,
      startedAt: ac.startedAt,
      endsAt: ac.endsAt,
      totalSec,
      remainingSec: remSec,
      progressPct: pct,
      freeFinish: remSec > 0 && remSec <= FREE_FINISH_THRESHOLD_SEC,
      ready: remSec === 0,
      battleLogs: pdef ? buildConquestBattleLogs(pdef, vd?.name ?? ac.leadVipId, pct) : [],
    };
  }

  const baseFleetPower = computeLocalBaseFleetPower(params.starship);
  return {
    galaxy: {
      planets,
      conqueredCount,
      totalPlanets: GALAXY_PLANET_CATALOG.length,
      baseFleetPower,
      baseFleetPowerGrade: fleetPowerGrade(baseFleetPower),
      activeConquest,
      totalPendingHe3,
      totalPendingSpec,
      empireYieldExport,
      empireBuildSpeedPct,
      empireOfflineHours,
      buildingCatalog: [...PLANET_BUILDING_CATALOG],
    },
    cross: {
      globalYieldPct: empireYieldExport,
      buildSpeedPct: empireBuildSpeedPct,
      offlineBonusHrs: empireOfflineHours,
    },
  };
}

export const BIOME_PALETTES: Record<
  PlanetBiome,
  { bgTop: string; bgBot: string; tileFill: string; tileAlt: string; tileStroke: string; rimGlow: string }
> = {
  crimson: {
    bgTop: "#1a0e0a",
    bgBot: "#0d0807",
    tileFill: "#3d2219",
    tileAlt: "#331c15",
    tileStroke: "rgba(245, 158, 11, 0.28)",
    rimGlow: "rgba(245, 158, 11, 0.22)",
  },
  cryo: {
    bgTop: "#091523",
    bgBot: "#060c14",
    tileFill: "#1a334a",
    tileAlt: "#152b3f",
    tileStroke: "rgba(56, 189, 248, 0.30)",
    rimGlow: "rgba(56, 189, 248, 0.24)",
  },
  spore: {
    bgTop: "#081c17",
    bgBot: "#050f0d",
    tileFill: "#183930",
    tileAlt: "#132f28",
    tileStroke: "rgba(52, 211, 153, 0.30)",
    rimGlow: "rgba(52, 211, 153, 0.24)",
  },
  forge: {
    bgTop: "#1e0c10",
    bgBot: "#0e0608",
    tileFill: "#3c1d22",
    tileAlt: "#31161b",
    tileStroke: "rgba(251, 113, 133, 0.30)",
    rimGlow: "rgba(251, 113, 133, 0.24)",
  },
  nebula: {
    bgTop: "#130f26",
    bgBot: "#080712",
    tileFill: "#28224a",
    tileAlt: "#211c3e",
    tileStroke: "rgba(167, 139, 250, 0.30)",
    rimGlow: "rgba(167, 139, 250, 0.24)",
  },
  gaia: {
    bgTop: "#181409",
    bgBot: "#0b0a06",
    tileFill: "#362e18",
    tileAlt: "#2d2614",
    tileStroke: "rgba(251, 191, 36, 0.34)",
    rimGlow: "rgba(251, 191, 36, 0.28)",
  },
};
