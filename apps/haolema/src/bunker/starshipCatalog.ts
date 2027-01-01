import { AFFINITY_THRESHOLDS, AI_SQUAD_CATALOG } from "./catalog";
import type {
  StarshipDeckDef,
  StarshipDeckId,
  StarshipRouteDef,
  StarshipRouteId,
  StarshipSeatDef,
  StarshipState,
} from "./types";

export const STARSHIP_LAUNCH_COST = 3600;
export const STARSHIP_UNLOCK_MIN_UNDERGROUND = 6;
export const STARSHIP_MAX_DECK_LEVEL = 10;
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
    baseUpgrade: 600,
    yieldPerLevel: 6,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "航速增压",
    effectTagEn: "Warp Speed",
  },
  {
    id: "observatory",
    code: "S2",
    name: "星图观测舱",
    nameEn: "Astrometrics",
    subtitle: "实时联动 Sub2API 算力超频，航线积分收益 +4%/级",
    subtitleEn: "Live Sub2API telemetry link, +4% voyage yield/Lv",
    section: "upper",
    bayIndex: 1,
    artBase: "b13",
    unlockCost: 1800,
    baseUpgrade: 900,
    yieldPerLevel: 8,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "航线增益",
    effectTagEn: "Route Boost",
  },
  {
    id: "bridge",
    code: "S3",
    name: "星舰舰桥",
    nameEn: "Command Bridge",
    subtitle: "全舰神经中枢，统领天团驻舰 6 席并放大全舰产出 +3%/级",
    subtitleEn: "Central command deck for 6 AI Bridge Officers, +3% ship yield/Lv",
    section: "upper",
    bayIndex: 2,
    artBase: "b10",
    unlockCost: 0,
    baseUpgrade: 750,
    yieldPerLevel: 6,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "驻舰统御",
    effectTagEn: "Command",
  },
  {
    id: "cargo_bay",
    code: "S4",
    name: "量子货舱",
    nameEn: "Quantum Cargo",
    subtitle: "扩展星舰独立离线蓄能上限 +1.5h/级，承接星际商贸收益",
    subtitleEn: "Extends Starship offline cap +1.5h/Lv & freight income",
    section: "lower",
    bayIndex: 0,
    artBase: "b11",
    unlockCost: 3600,
    baseUpgrade: 1350,
    yieldPerLevel: 11,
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
    unlockCost: 6800,
    baseUpgrade: 2100,
    yieldPerLevel: 15,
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
    unlockCost: 12000,
    baseUpgrade: 3200,
    yieldPerLevel: 20,
    maxLevel: STARSHIP_MAX_DECK_LEVEL,
    effectTag: "深空舰载",
    effectTagEn: "Frontier Bay",
  },
] as const;

export const STARSHIP_SEAT_CATALOG: readonly StarshipSeatDef[] = [
  {
    index: 0,
    id: "captain",
    role: "舰长席",
    roleEn: "Captain",
    deckId: "bridge",
    bonusLabel: "S3 · 星舰产速 +12%（羁绊再增）",
    bonusEn: "S3 · +12% Starship yield (+bond)",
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
    bonusLabel: "S1 · 星舰 +8% · 反哺地堡 +5%",
    bonusEn: "S1 · +8% Ship · +5% Bunker yield",
  },
  {
    index: 3,
    id: "comms",
    role: "通讯官",
    roleEn: "Comms Officer",
    deckId: "hangar",
    bonusLabel: "S6 · 航线积分 +12% · 掉率加成",
    bonusEn: "S6 · +12% Voyage pts & drop bonus",
  },
  {
    index: 4,
    id: "quartermaster",
    role: "货舱官",
    roleEn: "Quartermaster",
    deckId: "cargo_bay",
    bonusLabel: "S4 · 星舰 +8% · 离线蓄能 +2h",
    bonusEn: "S4 · +8% Ship · +2h offline cap",
  },
  {
    index: 5,
    id: "botanist",
    role: "生态官",
    roleEn: "Bio-Officer",
    deckId: "hydroponics",
    bonusLabel: "S5 · 全舰 +6% · 反哺地堡 +4%",
    bonusEn: "S5 · +6% Ship · +4% Bunker yield",
  },
] as const;

export const STARSHIP_ROUTE_CATALOG: readonly StarshipRouteDef[] = [
  {
    id: "moon_relay",
    name: "近地星链巡航",
    nameEn: "Lunar Relay Run",
    subtitle: "10 分钟轻航线 · 稳定补充积分与扭蛋币",
    subtitleEn: "10m patrol · steady points & ticket chance",
    durationSec: 600,
    basePoints: 45,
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
    basePoints: 140,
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
    basePoints: 380,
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
  decks: Record<StarshipDeckId, { unlocked: boolean; level: number }>;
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
    decks,
    seats: ["", "", "", "", "", ""],
    lastCollectAt: 0,
    activeVoyage: null,
    voyagesCompleted: 0,
    totalStarshipPoints: 0,
  };
}

export function starshipDeckUpgradeCost(def: StarshipDeckDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseUpgrade * Math.pow(1.48, Math.max(0, curLevel - 1)));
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
): number {
  if (!st?.launched) return 0;
  let total = 0;
  const eng = st.seats?.[2] || "";
  if (eng && AI_SQUAD_CATALOG.some((v) => v.id === eng)) {
    total += 5 + affinityTier(vipAffinity[eng] || 0);
  }
  const bio = st.seats?.[5] || "";
  if (bio && AI_SQUAD_CATALOG.some((v) => v.id === bio)) {
    total += 4 + affinityTier(vipAffinity[bio] || 0);
  }
  return total;
}

export function computeLocalStarshipView(params: {
  raw?: LocalStarshipSave;
  curUnderground: number;
  era: number;
  points: number;
  overclockMult: number;
  vipsMet: Record<string, number>;
  vipAffinity: Record<string, number>;
  nowMs?: number;
}): StarshipState {
  const nowMs = params.nowMs ?? Date.now();
  const base = defaultLocalStarshipSave();
  const st: LocalStarshipSave = params.raw
    ? {
        ...base,
        ...params.raw,
        decks: { ...base.decks, ...(params.raw.decks ?? {}) },
        seats: [
          params.raw.seats?.[0] ?? "",
          params.raw.seats?.[1] ?? "",
          params.raw.seats?.[2] ?? "",
          params.raw.seats?.[3] ?? "",
          params.raw.seats?.[4] ?? "",
          params.raw.seats?.[5] ?? "",
        ],
      }
    : base;

  const reqMet = params.curUnderground >= STARSHIP_UNLOCK_MIN_UNDERGROUND || params.era >= 2;
  const canLaunch = !st.launched && reqMet && params.points >= STARSHIP_LAUNCH_COST;
  const unlockHint = reqMet
    ? `条件已满足 · 投入 ${STARSHIP_LAUNCH_COST} 积分启航独立星舰基地`
    : `掘通地堡 ${STARSHIP_UNLOCK_MIN_UNDERGROUND} 层（或纪元 II）并投入 ${STARSHIP_LAUNCH_COST} 积分即可启航`;

  const deckLv = (id: StarshipDeckId) => (st.decks[id]?.unlocked ? Math.max(1, st.decks[id].level) : 0);
  const bridgeLv = deckLv("bridge");
  const warpLv = deckLv("warp_core");
  const obsLv = deckLv("observatory");
  const cargoLv = deckLv("cargo_bay");
  const hydroLv = deckLv("hydroponics");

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
    let effectText = "";
    if (sdef.id === "captain") {
      captainYieldPct = 12 + tier * 2;
      effectText = `全舰产速 +${captainYieldPct}%`;
    } else if (sdef.id === "navigator") {
      navigatorSpeedPct = 10 + tier * 2;
      effectText = `航线耗时 -${navigatorSpeedPct}%`;
    } else if (sdef.id === "engineer") {
      engineerShipPct = 8 + tier * 2;
      engineerBunkerPct = 5 + tier;
      effectText = `星舰 +${engineerShipPct}% · 反哺地堡 +${engineerBunkerPct}%`;
    } else if (sdef.id === "comms") {
      commsVoyagePct = 12 + tier * 3;
      effectText = `航线积分 +${commsVoyagePct}%`;
    } else if (sdef.id === "quartermaster") {
      quartermasterShipPct = 8 + tier * 2;
      quartermasterOfflineH = 2.0 + tier * 0.5;
      effectText = `星舰 +${quartermasterShipPct}% · 蓄能 +${quartermasterOfflineH.toFixed(1)}h`;
    } else {
      botanistShipPct = 6 + tier * 2;
      botanistBunkerPct = 4 + tier;
      effectText = `星舰 +${botanistShipPct}% · 反哺地堡 +${botanistBunkerPct}%`;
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
      effectText,
    };
  });

  const fullCrewSynergyActive = seatedCount === STARSHIP_SEAT_COUNT;
  const squadCrewSynergyActive = seatedCount >= 4 && !fullCrewSynergyActive;
  const hydroSynergy = seatedCount > 0 && hydroLv > 0 ? seatedCount * hydroLv * 2 : 0;
  const bonusPct =
    bridgeLv * 3 +
    captainYieldPct +
    engineerShipPct +
    quartermasterShipPct +
    botanistShipPct +
    hydroSynergy +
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
    return {
      ...ddef,
      unlocked,
      level,
      nextUpgradeCost: unlocked ? starshipDeckUpgradeCost(ddef, level) : null,
      effectiveYield: Math.round(deckBase * (1 + bonusPct / 100) * ocMult),
    };
  });

  const hourlyYield = st.launched ? Math.round(baseHourlyYield * (1 + bonusPct / 100) * ocMult) : 0;
  const offlineCapHours = STARSHIP_BASE_OFFLINE_HOURS + cargoLv * 1.5 + quartermasterOfflineH;
  const elapsedH =
    st.launched && st.lastCollectAt > 0
      ? Math.min(offlineCapHours, Math.max(0, (nowMs - st.lastCollectAt) / 3600000))
      : 0;
  const pendingCollect = st.launched && hourlyYield > 0 ? Math.floor(hourlyYield * elapsedH) : 0;

  const durMult = Math.max(0.45, 1 - warpLv * 0.03 - navigatorSpeedPct / 100);
  const voyagePtsPct =
    obsLv * 4 +
    commsVoyagePct +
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
      effectivePoints: Math.round(rdef.basePoints * (1 + voyagePtsPct / 100)),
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
    activeVoyage = {
      id: av.id,
      routeId: av.routeId,
      routeName: rd?.name ?? av.routeId,
      startedAt: av.startedAt,
      endsAt: av.endsAt,
      remainingSec: Math.ceil(remMs / 1000),
      progressPct: pct,
      ready: remMs <= 0,
    };
  }

  return {
    launched: st.launched,
    canLaunch,
    launchCost: STARSHIP_LAUNCH_COST,
    reqUnderground: STARSHIP_UNLOCK_MIN_UNDERGROUND,
    curUnderground: params.curUnderground,
    unlockHint,
    decks,
    unlockedDeckCount,
    totalDecks: STARSHIP_DECK_CATALOG.length,
    totalDeckLevel,
    seats,
    seatedCount,
    fullCrewSynergyActive,
    bunkerSynergyBonusPct: engineerBunkerPct + botanistBunkerPct,
    baseHourlyYield,
    hourlyYield,
    bonusPct,
    offlineCapHours,
    pendingCollect,
    routes,
    activeVoyage,
    voyagesCompleted: st.voyagesCompleted,
    totalStarshipPoints: st.totalStarshipPoints,
  };
}
