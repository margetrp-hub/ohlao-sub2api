import { AFFINITY_THRESHOLDS, AI_SQUAD_CATALOG, VIP_MAX_RANK } from "./catalog";
import type {
  BuildJobState,
  StarshipDeckDef,
  StarshipDeckId,
  StarshipRouteDef,
  StarshipRouteId,
  StarshipSeatDef,
  StarshipState,
  StarshipSystemDef,
  StarshipSystemId,
} from "./types";
import {
  type LocalBuildJobSave,
  starshipBuildDurationSec,
  starshipSystemBuildDurationSec,
  toBuildJobView,
  vipRankTitle,
} from "./v2Helpers";

export const STARSHIP_LAUNCH_COST = 3600;
export const STARSHIP_STARTER_STARDUST = 400;
export const STARSHIP_UNLOCK_MIN_UNDERGROUND = 6;
export const STARSHIP_MAX_DECK_LEVEL = 10;
export const STARSHIP_MAX_SYSTEM_LEVEL = 10;
export const STARSHIP_BASE_OFFLINE_HOURS = 8.0;
export const STARSHIP_SEAT_COUNT = 6;
export const STARSHIP_SQUAD_CREW_YIELD_PCT = 12;
export const STARSHIP_SQUAD_CREW_VOYAGE_PCT = 8;
export const STARSHIP_FULL_CREW_YIELD_PCT = 20;
export const STARSHIP_FULL_CREW_VOYAGE_PCT = 15;

export const STARSHIP_DECK_CATALOG: readonly StarshipDeckDef[] = [
  {
    id: "warp_core",
    code: "S1",
    name: "曲率引擎舱",
    nameEn: "Warp Core",
    subtitle: "舰尾双发等离子主推，缩短星际航线耗时 -3%/级",
    subtitleEn: "Twin stern plasma thrusters, -3% voyage time/Lv",
    section: "upper",
    bayIndex: 0,
    artBase: "b12",
    unlockCost: 0,
    baseUpgrade: 180,
    yieldPerLevel: 12,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "航速增压",
    effectTagEn: "Warp Speed",
  },
  {
    id: "observatory",
    code: "S2",
    name: "星图观测舱",
    nameEn: "Astrometrics",
    subtitle: "实时联动 Sub2API 算力超频，航线星尘与积分收益 +4%/级",
    subtitleEn: "Live Sub2API telemetry link, +4% voyage yield/Lv",
    section: "upper",
    bayIndex: 1,
    artBase: "b13",
    unlockCost: 320,
    baseUpgrade: 240,
    yieldPerLevel: 16,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "航线增益",
    effectTagEn: "Route Boost",
  },
  {
    id: "bridge",
    code: "S3",
    name: "星舰舰桥",
    nameEn: "Command Bridge",
    subtitle: "全舰神经中枢，统领天团驻舰 6 席并放大全舰星尘产出 +3%/级",
    subtitleEn: "Central command deck for 6 AI Bridge Officers, +3% StarDust/Lv",
    section: "upper",
    bayIndex: 2,
    artBase: "b10",
    unlockCost: 0,
    baseUpgrade: 210,
    yieldPerLevel: 12,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "驻舰统御",
    effectTagEn: "Command",
  },
  {
    id: "cargo_bay",
    code: "S4",
    name: "量子货舱",
    nameEn: "Quantum Cargo",
    subtitle: "扩展星舰独立离线蓄能上限 +1.5h/级，承接星尘储运收益",
    subtitleEn: "Extends Starship offline cap +1.5h/Lv & StarDust haul",
    section: "lower",
    bayIndex: 0,
    artBase: "b11",
    unlockCost: 680,
    baseUpgrade: 340,
    yieldPerLevel: 22,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "离线扩容",
    effectTagEn: "Offline Cap",
  },
  {
    id: "hydroponics",
    code: "S5",
    name: "生态休整舱",
    nameEn: "Bio-Lounge",
    subtitle: "强化天团驻舰 6 席共鸣倍率 +4%/级，维系长航士气",
    subtitleEn: "Amplifies 6-seat Bridge Officer synergy +4%/Lv",
    section: "lower",
    bayIndex: 1,
    artBase: "b14",
    unlockCost: 1250,
    baseUpgrade: 480,
    yieldPerLevel: 28,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "天团共鸣",
    effectTagEn: "Crew Synergy",
  },
  {
    id: "hangar",
    code: "S6",
    name: "星港机库",
    nameEn: "Shuttle Hangar",
    subtitle: "解锁深空高额拓荒航线，派遣穿梭机编队巡航",
    subtitleEn: "Unlocks deep-space frontier routes & orbital shuttle wings",
    section: "lower",
    bayIndex: 2,
    artBase: "b15",
    unlockCost: 2200,
    baseUpgrade: 680,
    yieldPerLevel: 36,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "深空舰载",
    effectTagEn: "Frontier Bay",
  },
] as const;

export const STARSHIP_SYSTEM_CATALOG: readonly StarshipSystemDef[] = [
  {
    id: "thruster_tuning",
    name: "曲率喷口增压",
    nameEn: "Thruster Overdrive",
    desc: "全舰星尘产速 +8%/级，同时缩短深空航线耗时 -2%/级",
    descEn: "+8%/Lv Starship StarDust yield & -2%/Lv voyage duration",
    maxLevel: STARSHIP_MAX_SYSTEM_LEVEL,
    baseCost: 260,
    costMult: 1.48,
    effectTag: "星尘+8% 航速+2%/级",
    effectEn: "Dust+8% Warp+2%/Lv",
  },
  {
    id: "bridge_matrix",
    name: "舰桥指挥矩阵",
    nameEn: "Bridge Neural Matrix",
    desc: "放大天团驻舰 6 席产速加成 +6%/级，并额外反哺地下地堡 +1%/级",
    descEn: "+6%/Lv Bridge Officer power & +1%/Lv Bunker yield synergy",
    maxLevel: STARSHIP_MAX_SYSTEM_LEVEL,
    baseCost: 320,
    costMult: 1.5,
    effectTag: "驻舰+6% 地堡+1%/级",
    effectEn: "Crew+6% Bunker+1%/Lv",
  },
  {
    id: "cargo_expansion",
    name: "深空货舱扩容",
    nameEn: "Deep-Space Hold",
    desc: "星舰独立离线蓄能上限 +1.5h/级，曲率航线星尘与补贴收益 +6%/级",
    descEn: "+1.5h/Lv Starship offline cap & +6%/Lv voyage loot",
    maxLevel: STARSHIP_MAX_SYSTEM_LEVEL,
    baseCost: 290,
    costMult: 1.46,
    effectTag: "蓄能+1.5h 航线+6%/级",
    effectEn: "Cap+1.5h Loot+6%/Lv",
  },
] as const;

export const STARSHIP_SEAT_CATALOG: readonly StarshipSeatDef[] = [
  {
    index: 0,
    id: "captain",
    role: "舰长席",
    roleEn: "Captain",
    deckId: "bridge",
    bonusLabel: "S3 · 星舰星尘 +12%（羁绊再增）",
    bonusEn: "S3 · +12% StarDust (+bond)",
  },
  {
    index: 1,
    id: "navigator",
    role: "领航官",
    roleEn: "Navigator",
    deckId: "observatory",
    bonusLabel: "S2 · 星际航线耗时 -10%",
    bonusEn: "S2 · -10% Voyage duration",
  },
  {
    index: 2,
    id: "engineer",
    role: "轮机长",
    roleEn: "Chief Engineer",
    deckId: "warp_core",
    bonusLabel: "S1 · 星尘 +8% · 反哺地堡 +5%",
    bonusEn: "S1 · +8% Dust · +5% Bunker yield",
  },
  {
    index: 3,
    id: "comms",
    role: "通讯官",
    roleEn: "Comms Officer",
    deckId: "hangar",
    bonusLabel: "S6 · 航线收益 +12% · 掉率加成",
    bonusEn: "S6 · +12% Voyage loot & drop bonus",
  },
  {
    index: 4,
    id: "quartermaster",
    role: "货舱官",
    roleEn: "Quartermaster",
    deckId: "cargo_bay",
    bonusLabel: "S4 · 星尘 +8% · 离线蓄能 +2h",
    bonusEn: "S4 · +8% Dust · +2h offline cap",
  },
  {
    index: 5,
    id: "botanist",
    role: "生态官",
    roleEn: "Bio-Officer",
    deckId: "hydroponics",
    bonusLabel: "S5 · 全舰 +6% · 反哺地堡 +4%",
    bonusEn: "S5 · +6% Dust · +4% Bunker yield",
  },
] as const;

export const STARSHIP_ROUTE_CATALOG: readonly StarshipRouteDef[] = [
  {
    id: "moon_relay",
    name: "近地星链巡航",
    nameEn: "Lunar Relay Run",
    subtitle: "10 分钟轻航线 · 稳定回收星尘与扭蛋币",
    subtitleEn: "10m patrol · steady StarDust & ticket chance",
    durationSec: 600,
    baseStarDust: 65,
    basePoints: 35,
    ticketChance: 0.25,
    shardChance: 0.35,
    starCoreChance: 0,
    requiredDeckId: "bridge",
    requiredSeats: 0,
  },
  {
    id: "mars_corridor",
    name: "火星算力货运",
    nameEn: "Mars Compute Freight",
    subtitle: "30 分钟中程航线 · 需解锁 S2 星图观测舱",
    subtitleEn: "30m freight · requires S2 Astrometrics",
    durationSec: 1800,
    baseStarDust: 190,
    basePoints: 95,
    ticketChance: 0.5,
    shardChance: 0.55,
    starCoreChance: 0.05,
    requiredDeckId: "observatory",
    requiredSeats: 1,
  },
  {
    id: "nebula_frontier",
    name: "猎户星云拓荒",
    nameEn: "Orion Nebula Frontier",
    subtitle: "90 分钟深空拓荒 · 需 S6 星港机库且驻舰 ≥2 席 · 概率出星核",
    subtitleEn: "90m frontier · requires S6 Hangar & 2+ officers · Star Core chance",
    durationSec: 5400,
    baseStarDust: 520,
    basePoints: 240,
    ticketChance: 1.0,
    shardChance: 0.8,
    starCoreChance: 0.2,
    requiredDeckId: "hangar",
    requiredSeats: 2,
  },
] as const;

export interface LocalStarshipSave {
  launched: boolean;
  launchedAt: number;
  hullTier?: number;
  starDust: number;
  starDustSeeded?: boolean;
  totalStarDustEarned?: number;
  decks: Record<StarshipDeckId, { unlocked: boolean; level: number }>;
  systems?: Record<StarshipSystemId, number>;
  seats: [string, string, string, string, string, string];
  lastCollectAt: number;
  activeVoyage: { id: string; routeId: StarshipRouteId; startedAt: number; endsAt: number } | null;
  voyagesCompleted: number;
  totalStarshipPoints: number;
}

export function defaultLocalStarshipSave(): LocalStarshipSave {
  const decks = {} as Record<StarshipDeckId, { unlocked: boolean; level: number }>;
  for (const d of STARSHIP_DECK_CATALOG) {
    const open = d.id === "bridge" || d.id === "warp_core";
    decks[d.id] = { unlocked: open, level: open ? 1 : 0 };
  }
  return {
    launched: false,
    launchedAt: 0,
    hullTier: 1,
    starDust: 0,
    starDustSeeded: false,
    totalStarDustEarned: 0,
    decks,
    systems: { thruster_tuning: 0, bridge_matrix: 0, cargo_expansion: 0 },
    seats: ["", "", "", "", "", ""],
    lastCollectAt: 0,
    activeVoyage: null,
    voyagesCompleted: 0,
    totalStarshipPoints: 0,
  };
}

export function starshipDeckUpgradeCost(def: StarshipDeckDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseUpgrade * Math.pow(1.42, Math.max(0, curLevel - 1)));
}

export function starshipSystemNextCost(def: StarshipSystemDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * Math.pow(def.costMult, Math.max(0, curLevel)));
}

function affinityTier(aff = 0): number {
  let tier = 0;
  for (const th of AFFINITY_THRESHOLDS) {
    if (aff >= th) tier += 1;
  }
  return tier;
}

export function computeLocalStarshipBunkerBonus(
  st: LocalStarshipSave | undefined,
  vipAffinity: Record<string, number>,
  vipRank?: Record<string, number>,
): number {
  if (!st?.launched) return 0;
  let total = st.systems?.bridge_matrix ?? 0;
  const eng = st.seats?.[2] || "";
  if (eng && AI_SQUAD_CATALOG.some((v) => v.id === eng)) {
    const rMult = 1 + Math.max(0, Math.min(VIP_MAX_RANK, vipRank?.[eng] ?? 0)) * 0.15;
    total += Math.round((5 + affinityTier(vipAffinity[eng] || 0)) * rMult);
  }
  const bio = st.seats?.[5] || "";
  if (bio && AI_SQUAD_CATALOG.some((v) => v.id === bio)) {
    const rMult = 1 + Math.max(0, Math.min(VIP_MAX_RANK, vipRank?.[bio] ?? 0)) * 0.15;
    total += Math.round((4 + affinityTier(vipAffinity[bio] || 0)) * rMult);
  }
  return total;
}

export function normalizeLocalStarshipSave(raw?: LocalStarshipSave): LocalStarshipSave {
  const base = defaultLocalStarshipSave();
  if (!raw) return base;
  const st: LocalStarshipSave = {
    ...base,
    ...raw,
    hullTier: Math.max(1, Math.min(4, raw.hullTier ?? 1)),
    starDust: Math.max(0, raw.starDust ?? 0),
    totalStarDustEarned: Math.max(0, raw.totalStarDustEarned ?? 0),
    decks: { ...base.decks, ...(raw.decks ?? {}) },
    systems: { ...base.systems!, ...(raw.systems ?? {}) },
    seats: [
      raw.seats?.[0] ?? "",
      raw.seats?.[1] ?? "",
      raw.seats?.[2] ?? "",
      raw.seats?.[3] ?? "",
      raw.seats?.[4] ?? "",
      raw.seats?.[5] ?? "",
    ],
  };
  if (st.launched && !st.starDustSeeded) {
    let totalLv = 0;
    for (const d of STARSHIP_DECK_CATALOG) {
      if (st.decks[d.id]?.unlocked) totalLv += Math.max(1, st.decks[d.id].level);
    }
    const seed = 500 + totalLv * 90;
    st.starDust += seed;
    st.totalStarDustEarned = (st.totalStarDustEarned ?? 0) + seed;
    st.starDustSeeded = true;
  }
  return st;
}

export function computeLocalStarshipView(params: {
  raw?: LocalStarshipSave;
  curUnderground: number;
  era: number;
  points: number;
  overclockMult: number;
  vipsMet: Record<string, number>;
  vipAffinity: Record<string, number>;
  vipRank?: Record<string, number>;
  stationYieldPct?: number;
  stationVoyagePct?: number;
  stationOfflineBonusHours?: number;
  awakenedAuraPct?: number;
  buildSpeedPct?: number;
  buildQueue?: LocalBuildJobSave[];
  materials?: import("./types").BunkerMaterialsState;
  starCores?: number;
  hullClasses?: readonly import("./types").StarshipHullClassDef[];
  nowMs?: number;
}): StarshipState {
  const nowMs = params.nowMs ?? Date.now();
  const st = normalizeLocalStarshipSave(params.raw);
  const stationYieldPct = params.stationYieldPct ?? 0;
  const stationVoyagePct = params.stationVoyagePct ?? 0;
  const stationOfflineH = params.stationOfflineBonusHours ?? 0;
  const awakenedAuraPct = params.awakenedAuraPct ?? 0;
  const buildSpeedPct = params.buildSpeedPct ?? 0;
  const shipJobs: Record<string, BuildJobState> = {};
  for (const j of params.buildQueue ?? []) {
    if (j.realm === "starship") {
      shipJobs[`${j.kind}:${j.targetId}`] = toBuildJobView(j, nowMs);
    }
  }

  const reqMet = params.curUnderground >= STARSHIP_UNLOCK_MIN_UNDERGROUND || params.era >= 2;
  const canLaunch = !st.launched && reqMet && params.points >= STARSHIP_LAUNCH_COST;
  const unlockHint = reqMet
    ? `条件已满足 · 投入 ${STARSHIP_LAUNCH_COST} 词元币启航星舰（赠 ${STARSHIP_STARTER_STARDUST} 起步星尘）`
    : `掘通地堡 ${STARSHIP_UNLOCK_MIN_UNDERGROUND} 层（或纪元 II）并投入 ${STARSHIP_LAUNCH_COST} 词元币即可启航（附赠 ${STARSHIP_STARTER_STARDUST} 起步星尘）`;

  const deckLv = (id: StarshipDeckId) => (st.decks[id]?.unlocked ? Math.max(1, st.decks[id].level) : 0);
  const bridgeLv = deckLv("bridge");
  const warpLv = deckLv("warp_core");
  const obsLv = deckLv("observatory");
  const cargoLv = deckLv("cargo_bay");
  const hydroLv = deckLv("hydroponics");
  const thrusterSysLv = st.systems?.thruster_tuning ?? 0;
  const matrixSysLv = st.systems?.bridge_matrix ?? 0;
  const cargoSysLv = st.systems?.cargo_expansion ?? 0;

  let seatedCount = 0;
  let captainYieldPct = 0;
  let navigatorSpeedPct = 0;
  let engineerShipPct = 0;
  let engineerBunkerPct = 0;
  let commsVoyagePct = 0;
  let quartermasterShipPct = 0;
  let quartermasterOfflineH = 0;
  let botanistShipPct = 0;
  let botanistBunkerPct = 0;

  const seats = STARSHIP_SEAT_CATALOG.map((sdef, idx) => {
    const vid = st.seats[idx] || "";
    const vdef = AI_SQUAD_CATALOG.find((v) => v.id === vid);
    if (!vdef) {
      return {
        ...sdef,
        vipId: "",
        vipName: "",
        vipTitle: "",
        accentColor: "",
        met: false,
        affinity: 0,
        affinityTier: 0,
        effectText: "",
      };
    }
    seatedCount += 1;
    const aff = params.vipAffinity[vdef.id] || 0;
    const tier = affinityTier(aff);
    const rank = Math.max(0, Math.min(VIP_MAX_RANK, params.vipRank?.[vdef.id] ?? 0));
    const rTitle = vipRankTitle(rank).zh;
    const rankMult = 1 + rank * 0.15;
    let effectText = "";
    if (sdef.id === "captain") {
      captainYieldPct = Math.round((12 + tier * 2) * rankMult);
      effectText = `全舰星尘 +${captainYieldPct}%`;
    } else if (sdef.id === "navigator") {
      navigatorSpeedPct = Math.min(30, Math.round((10 + tier * 2) * rankMult));
      effectText = `航线耗时 -${navigatorSpeedPct}%`;
    } else if (sdef.id === "engineer") {
      engineerShipPct = Math.round((8 + tier * 2) * rankMult);
      engineerBunkerPct = Math.round((5 + tier) * rankMult);
      effectText = `星尘 +${engineerShipPct}% · 反哺地堡 +${engineerBunkerPct}%`;
    } else if (sdef.id === "comms") {
      commsVoyagePct = Math.round((12 + tier * 3) * rankMult);
      effectText = `航线收益 +${commsVoyagePct}%`;
    } else if (sdef.id === "quartermaster") {
      quartermasterShipPct = Math.round((8 + tier * 2) * rankMult);
      quartermasterOfflineH = 2.0 + tier * 0.5 + rank * 0.5;
      effectText = `星尘 +${quartermasterShipPct}% · 蓄能 +${quartermasterOfflineH.toFixed(1)}h`;
    } else {
      botanistShipPct = Math.round((6 + tier * 2) * rankMult);
      botanistBunkerPct = Math.round((4 + tier) * rankMult);
      effectText = `星尘 +${botanistShipPct}% · 反哺地堡 +${botanistBunkerPct}%`;
    }
    return {
      ...sdef,
      vipId: vdef.id,
      vipName: vdef.name,
      vipTitle: vdef.title,
      accentColor: vdef.accentColor,
      met: (params.vipsMet[vdef.id] || 0) > 0,
      affinity: aff,
      affinityTier: tier,
      rank,
      rankTitle: rTitle,
      effectText,
    };
  });

  const fullCrewSynergyActive = seatedCount === STARSHIP_SEAT_COUNT;
  const squadCrewSynergyActive = seatedCount >= 4 && !fullCrewSynergyActive;
  const hydroSynergy = seatedCount > 0 && hydroLv > 0 ? seatedCount * hydroLv * 2 : 0;
  const seatYieldSum = captainYieldPct + engineerShipPct + quartermasterShipPct + botanistShipPct;
  const matrixCrewBoost = Math.round(seatYieldSum * matrixSysLv * 0.06);

  const hullTier = Math.max(1, Math.min(4, st.hullTier ?? 1));
  const hullYieldTable = [0, 15, 30, 50];
  const hullPowerBonusTable = [0, 6, 14, 24];
  const hullFleetBonusTable = [120, 260, 440, 700];
  const hullNamesZh = ["一阶 · 护卫舰", "二阶 · 巡洋舰", "三阶 · 无畏舰", "四阶 · 星际方舟"];
  const hullNamesEn = ["Tier I · Frigate", "Tier II · Cruiser", "Tier III · Dreadnought", "Tier IV · Interstellar Ark"];
  const hullYieldBonusPct = hullYieldTable[hullTier - 1] ?? 0;

  const bonusPct =
    bridgeLv * 3 +
    seatYieldSum +
    matrixCrewBoost +
    hydroSynergy +
    thrusterSysLv * 8 +
    hullYieldBonusPct +
    stationYieldPct +
    awakenedAuraPct +
    (fullCrewSynergyActive
      ? STARSHIP_FULL_CREW_YIELD_PCT
      : squadCrewSynergyActive
        ? STARSHIP_SQUAD_CREW_YIELD_PCT
        : 0);

  const ocMult =
    obsLv > 0 && params.overclockMult > 1
      ? 1 + (params.overclockMult - 1) * Math.min(1, 0.4 + obsLv * 0.06)
      : 1;

  let baseHourlyYield = 0;
  let unlockedDeckCount = 0;
  let totalDeckLevel = 0;
  const decks = STARSHIP_DECK_CATALOG.map((ddef) => {
    const rec = st.decks[ddef.id];
    const unlocked = Boolean(rec?.unlocked);
    const level = unlocked ? Math.max(1, rec.level) : 0;
    if (unlocked) {
      unlockedDeckCount += 1;
      totalDeckLevel += level;
    }
    const deckBase = level * ddef.yieldPerLevel;
    baseHourlyYield += deckBase;
    const bayRank = ddef.bayIndex + (ddef.section === "lower" ? 3 : 0);
    const activeJob = shipJobs[`upgrade:${ddef.id}`] ?? shipJobs[`unlock:${ddef.id}`] ?? null;
    const nextBuildSec = !unlocked
      ? starshipBuildDurationSec(bayRank, 1, true, buildSpeedPct)
      : level < ddef.maxLevel
        ? starshipBuildDurationSec(bayRank, level + 1, false, buildSpeedPct)
        : 0;
    return {
      ...ddef,
      unlocked,
      level,
      nextUpgradeCost: unlocked ? starshipDeckUpgradeCost(ddef, level) : null,
      effectiveYield: Math.round(deckBase * (1 + bonusPct / 100) * ocMult),
      activeJob,
      nextBuildSec,
    };
  });

  const systems = STARSHIP_SYSTEM_CATALOG.map((sdef) => {
    const lv = st.systems?.[sdef.id] ?? 0;
    const activeJob = shipJobs[`system:${sdef.id}`] ?? null;
    const nextBuildSec = lv < sdef.maxLevel ? starshipSystemBuildDurationSec(lv + 1, buildSpeedPct) : 0;
    return {
      ...sdef,
      level: lv,
      nextCost: starshipSystemNextCost(sdef, lv),
      activeJob,
      nextBuildSec,
    };
  });

  const hourlyYield = st.launched ? Math.round(baseHourlyYield * (1 + bonusPct / 100) * ocMult) : 0;
  const offlineCapHours =
    STARSHIP_BASE_OFFLINE_HOURS + cargoLv * 1.5 + cargoSysLv * 1.5 + quartermasterOfflineH + stationOfflineH;
  const elapsedH =
    st.launched && st.lastCollectAt > 0
      ? Math.min(offlineCapHours, Math.max(0, (nowMs - st.lastCollectAt) / 3600000))
      : 0;
  const pendingCollect = st.launched && hourlyYield > 0 ? Math.floor(hourlyYield * elapsedH) : 0;

  const opsSpeedPct = Math.min(40, Math.max(0, buildSpeedPct));
  const durMult = Math.max(
    0.4,
    1 - warpLv * 0.03 - thrusterSysLv * 0.02 - stationVoyagePct / 100 - navigatorSpeedPct / 100 - opsSpeedPct / 100,
  );
  const voyageBoostPct =
    obsLv * 4 +
    commsVoyagePct +
    cargoSysLv * 6 +
    (fullCrewSynergyActive
      ? STARSHIP_FULL_CREW_VOYAGE_PCT
      : squadCrewSynergyActive
        ? STARSHIP_SQUAD_CREW_VOYAGE_PCT
        : 0);

  const routes = STARSHIP_ROUTE_CATALOG.map((rdef) => {
    const deckReady = st.launched && deckLv(rdef.requiredDeckId) > 0;
    const seatsReady = seatedCount >= rdef.requiredSeats;
    let lockReason = "";
    if (!st.launched) {
      lockReason = "需先启航星舰";
    } else if (!deckReady) {
      const dd = STARSHIP_DECK_CATALOG.find((d) => d.id === rdef.requiredDeckId);
      lockReason = dd ? `需先解锁 ${dd.code} ${dd.name}` : "舱室未解锁";
    } else if (!seatsReady) {
      lockReason = `需至少驻舰 ${rdef.requiredSeats} 名天团成员`;
    }
    return {
      ...rdef,
      effectiveDurationSec: Math.max(60, Math.round(rdef.durationSec * durMult)),
      effectiveStarDust: Math.round(rdef.baseStarDust * (1 + voyageBoostPct / 100)),
      effectivePoints: Math.round(rdef.basePoints * (1 + voyageBoostPct / 100)),
      unlocked: deckReady && seatsReady,
      lockReason: lockReason || undefined,
    };
  });

  let activeVoyage = null;
  if (st.launched && st.activeVoyage) {
    const av = st.activeVoyage;
    const rd = STARSHIP_ROUTE_CATALOG.find((r) => r.id === av.routeId);
    const remMs = Math.max(0, av.endsAt - nowMs);
    const totalMs = Math.max(1, av.endsAt - av.startedAt);
    const pct = Math.min(100, Math.max(0, Math.round(((nowMs - av.startedAt) * 100) / totalMs)));
    const remSec = Math.ceil(remMs / 1000);
    activeVoyage = {
      id: av.id,
      routeId: av.routeId,
      routeName: rd?.name ?? av.routeId,
      startedAt: av.startedAt,
      endsAt: av.endsAt,
      remainingSec: remSec,
      progressPct: pct,
      freeFinish: remSec > 0 && remSec <= 300,
      ready: remMs <= 0,
    };
  }

  const powerCap = st.launched ? 14 + Math.max(1, warpLv) * 4 + (hullPowerBonusTable[hullTier - 1] ?? 0) : 16;
  let powerUsed = 0;
  if (st.launched) {
    for (const d of decks) {
      if (d.id !== "warp_core" && d.unlocked) powerUsed += 2 + Math.max(1, d.level);
    }
  }
  const totalSysLv = Object.values(st.systems ?? {}).reduce((a, b) => a + Math.max(0, b || 0), 0);
  const fleetPower = st.launched ? (hullFleetBonusTable[hullTier - 1] ?? 120) + totalDeckLevel * 8 + totalSysLv * 12 : 0;
  const nextHullClass = params.hullClasses && hullTier < 4 ? params.hullClasses[hullTier] ?? null : null;
  const mats = params.materials;
  const needXeno = nextHullClass
    ? nextHullClass.costCryoCrystals + nextHullClass.costXenoGenes + nextHullClass.costAntimatterAlloy + nextHullClass.costNebulaCapacitors
    : 0;
  const canAscendHull = Boolean(
    st.launched &&
      nextHullClass &&
      totalDeckLevel >= nextHullClass.reqTotalDeckLevel &&
      st.starDust >= nextHullClass.costStarDust &&
      mats &&
      mats.promoBadges >= nextHullClass.costHullPlates &&
      mats.xenoGenes >= needXeno &&
      (params.starCores ?? 0) >= nextHullClass.costStarCores,
  );

  return {
    launched: st.launched,
    canLaunch,
    launchCost: STARSHIP_LAUNCH_COST,
    starterStarDust: STARSHIP_STARTER_STARDUST,
    reqUnderground: STARSHIP_UNLOCK_MIN_UNDERGROUND,
    curUnderground: params.curUnderground,
    unlockHint,
    starDust: st.starDust,
    totalStarDustEarned: st.totalStarDustEarned ?? 0,
    decks,
    systems,
    unlockedDeckCount,
    totalDecks: STARSHIP_DECK_CATALOG.length,
    totalDeckLevel,
    seats,
    seatedCount,
    fullCrewSynergyActive,
    bunkerSynergyBonusPct: engineerBunkerPct + botanistBunkerPct + matrixSysLv,
    stationSynergyBonusPct: stationYieldPct,
    baseHourlyYield,
    hourlyYield,
    bonusPct,
    offlineCapHours,
    pendingCollect,
    routes,
    activeVoyage,
    voyagesCompleted: st.voyagesCompleted,
    totalStarshipPoints: st.totalStarshipPoints,
    hullTier,
    hullName: hullNamesZh[hullTier - 1] ?? hullNamesZh[0],
    hullNameEn: hullNamesEn[hullTier - 1] ?? hullNamesEn[0],
    hullYieldBonusPct,
    nextHullClass,
    canAscendHull,
    powerUsed,
    powerCap,
    fleetPower,
  };
}
