import { CREW_CATALOG, FREE_FINISH_THRESHOLD_SEC } from "./catalog";
import type {
  BuildJobState,
  FoundryJobState,
  StationFoundryRecipeDef,
  StationFoundryRecipeState,
  StationModuleDef,
  StationModuleId,
  StationOrderDef,
  StationOrderId,
  StationResearchDef,
  StationResearchId,
  StationState,
} from "./types";
import { STARSHIP_DECK_CATALOG, type LocalStarshipSave, normalizeLocalStarshipSave } from "./starshipCatalog";
import {
  type LocalBuildJobSave,
  stationBuildDurationSec,
  stationResearchBuildDurationSec,
  toBuildJobView,
} from "./v2Helpers";

export const STATION_LAUNCH_POINTS_COST = 2400;
export const STATION_LAUNCH_STARDUST_COST = 1200;
export const STATION_REQ_STARSHIP_TOTAL_LEVEL = 12;
export const STATION_REQ_STARSHIP_UNLOCKED = 4;
export const STATION_STARTER_ORBIT_ALLOY = 300;
export const STATION_MAX_MODULE_LEVEL = 10;
export const STATION_MAX_RESEARCH_LEVEL = 10;
export const STATION_BASE_OFFLINE_HOURS = 10.0;
export const STATION_MAX_FLEET_DOCKING_BONUS = 60;

export const STATION_MODULE_CATALOG: readonly StationModuleDef[] = [
  {
    id: "docking_port",
    code: "O1",
    name: "对接星港",
    nameEn: "Orbital Docking Port",
    subtitle: "停泊星舰舰队，每点星舰总级提供 +2% 太空站晶圆吞吐（上限 +60%）",
    subtitleEn: "Docks your Starship fleet: +2% Station yield per Starship total level (cap +60%)",
    section: "upper",
    bayIndex: 0,
    artFile: "station-o1.webp",
    unlockCost: 0,
    baseUpgrade: 150,
    yieldPerLevel: 10,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "舰队吞吐",
    effectTagEn: "Fleet Sync",
  },
  {
    id: "solar_ring",
    code: "O2",
    name: "光帆发电环",
    nameEn: "Solar Sail Ring",
    subtitle: "捕获恒星轨道辐射能，全局提升太空站轨道晶圆产速 +3%/级",
    subtitleEn: "Harvests orbital solar flux, +3%/Lv global Orbit Alloy output",
    section: "upper",
    bayIndex: 1,
    artFile: "station-o2.webp",
    unlockCost: 0,
    baseUpgrade: 170,
    yieldPerLevel: 11,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "光帆产能",
    effectTagEn: "Solar Flux",
  },
  {
    id: "quantum_relay",
    code: "O3",
    name: "量子中继塔",
    nameEn: "Quantum Relay Spire",
    subtitle: "接入 Sub2API 个人算力超频，并扩展太空站离线蓄能 +0.8h/级",
    subtitleEn: "Links live Sub2API Overclock & adds +0.8h/Lv Station offline cap",
    section: "upper",
    bayIndex: 2,
    artFile: "station-o3.webp",
    unlockCost: 280,
    baseUpgrade: 240,
    yieldPerLevel: 15,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "超频中继",
    effectTagEn: "Relay Link",
  },
  {
    id: "wafer_foundry",
    code: "O4",
    name: "零重力晶圆厂",
    nameEn: "Zero-G Wafer Foundry",
    subtitle: "微重力精炼高纯度晶圆，星港精炼订单产出 +5%/级",
    subtitleEn: "Microgravity wafer fabrication, +5%/Lv Starport refining order yield",
    section: "lower",
    bayIndex: 0,
    artFile: "station-o4.webp",
    unlockCost: 580,
    baseUpgrade: 340,
    yieldPerLevel: 21,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "精炼增效",
    effectTagEn: "Refinery+",
  },
  {
    id: "trade_exchange",
    code: "O5",
    name: "星际交易所",
    nameEn: "Interstellar Exchange",
    subtitle: "开通高阶星港补给与奇点星核提纯订单，打通跨基地稀缺资源循环",
    subtitleEn: "Unlocks high-tier Starport Supply & Star Core Purification orders",
    section: "lower",
    bayIndex: 1,
    artFile: "station-o5.webp",
    unlockCost: 1100,
    baseUpgrade: 480,
    yieldPerLevel: 28,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "高阶订单",
    effectTagEn: "Exchange",
  },
  {
    id: "command_ring",
    code: "O6",
    name: "主控星环厅",
    nameEn: "Grand Command Ring",
    subtitle: "星环总控中枢，每级永久反哺地堡词元币 +2% 与星舰星尘 +3%",
    subtitleEn: "Orbital command nexus: +2%/Lv Bunker TC & +3%/Lv Starship StarDust",
    section: "lower",
    bayIndex: 2,
    artFile: "station-o6.webp",
    unlockCost: 1950,
    baseUpgrade: 680,
    yieldPerLevel: 36,
    maxLevel: STATION_MAX_MODULE_LEVEL,
    effectTag: "双域反哺",
    effectTagEn: "Tri-Synergy",
  },
] as const;

export const STATION_ORDER_CATALOG: readonly StationOrderDef[] = [
  {
    id: "refine_compute",
    name: "算力微晶订单",
    nameEn: "Compute Wafer Order",
    subtitle: "将富余地堡词元币精炼为轨道晶圆（每日限 3 次）",
    subtitleEn: "Refine surplus Bunker TC into Orbit Alloy (3/day)",
    costPoints: 600,
    rewardOrbitAlloy: 120,
    limitPeriod: "daily",
    maxRuns: 3,
    requiredModuleId: "docking_port",
  },
  {
    id: "extract_stardust",
    name: "星尘萃取订单",
    nameEn: "StarDust Extraction",
    subtitle: "萃取星舰曲率星尘，高效率合成轨道晶圆（每日限 3 次）",
    subtitleEn: "Extract Starship StarDust into high-yield Orbit Alloy (3/day)",
    costStarDust: 450,
    rewardOrbitAlloy: 220,
    limitPeriod: "daily",
    maxRuns: 3,
    requiredModuleId: "docking_port",
  },
  {
    id: "starport_supply",
    name: "星港补给空投",
    nameEn: "Starport Supply Drop",
    subtitle: "用轨道晶圆换取扭蛋币与随机小马碎片（需 O5，每日限 2 次）",
    subtitleEn: "Trade Orbit Alloy for 2 Gacha Tickets + 2 Crew Shards (O5, 2/day)",
    costOrbitAlloy: 380,
    rewardTickets: 2,
    rewardShards: 2,
    limitPeriod: "daily",
    maxRuns: 2,
    requiredModuleId: "trade_exchange",
  },
  {
    id: "core_purify",
    name: "奇点星核提纯",
    nameEn: "Star Core Purification",
    subtitle: "轨道晶圆 + 星尘联合提纯 1 枚星核（需 O5，每周限 2 次）",
    subtitleEn: "Purify Orbit Alloy + StarDust into 1 Star Core (O5, 2/week)",
    costOrbitAlloy: 900,
    costStarDust: 600,
    rewardStarCores: 1,
    limitPeriod: "weekly",
    maxRuns: 2,
    requiredModuleId: "trade_exchange",
  },
] as const;

export const STATION_RESEARCH_CATALOG: readonly StationResearchDef[] = [
  {
    id: "orbital_battery",
    name: "轨道蓄能网络",
    nameEn: "Orbital Battery Grid",
    desc: "地堡、星舰与太空站三基地离线蓄能上限同步 +1.0 小时/级",
    descEn: "+1.0h/Lv offline storage cap across Bunker, Starship & Station",
    maxLevel: STATION_MAX_RESEARCH_LEVEL,
    baseCost: 220,
    costMult: 1.46,
    effectTag: "三域蓄能 +1h/级",
    effectEn: "+1h/Lv All Bases",
  },
  {
    id: "cross_resonance",
    name: "跨星域产速共振",
    nameEn: "Cross-Realm Resonance",
    desc: "永久反哺地下地堡产速 +3%/级，并提升星舰星尘产速 +4%/级",
    descEn: "+3%/Lv Bunker Points & +4%/Lv Starship StarDust yield",
    maxLevel: STATION_MAX_RESEARCH_LEVEL,
    baseCost: 260,
    costMult: 1.48,
    effectTag: "地堡+3% 星舰+4%/级",
    effectEn: "Bunker+3% Ship+4%/Lv",
  },
  {
    id: "logistics_ai",
    name: "深空物流导航",
    nameEn: "Deep-Space Logistics AI",
    desc: "星舰曲率航线耗时 -2%/级，太空站精炼订单晶圆产出 +6%/级",
    descEn: "-2%/Lv Starship voyage time & +6%/Lv Station refining output",
    maxLevel: STATION_MAX_RESEARCH_LEVEL,
    baseCost: 240,
    costMult: 1.46,
    effectTag: "航速+2% 订单+6%/级",
    effectEn: "Warp+2% Orders+6%/Lv",
  },
  {
    id: "colony_survey",
    name: "殖民先遣测绘",
    nameEn: "Colony Survey Protocol",
    desc: "提升太空站晶圆产速 +8%/级，并累积「星际殖民地」先遣测绘进度",
    descEn: "+8%/Lv Station Orbit Alloy & advances Planetary Colony readiness",
    maxLevel: STATION_MAX_RESEARCH_LEVEL,
    baseCost: 300,
    costMult: 1.5,
    effectTag: "晶圆+8% 殖民测绘",
    effectEn: "Alloy+8% Colony Prep",
  },
] as const;

export const STATION_FOUNDRY_CATALOG: readonly StationFoundryRecipeDef[] = [
  {
    id: "craft_promo_badge",
    name: "晋升徽章锻造",
    nameEn: "Forge Promo Badge",
    subtitle: "小马 3★→6★ 升星与品质晋升核心凭证（需 O1 对接星港）",
    subtitleEn: "Essential emblem for Crew 3★→6★ star-up & promotion (Req O1)",
    durationSec: 5400,
    costPoints: 180,
    costOrbitAlloy: 120,
    outputMaterial: "promoBadges",
    outputQty: 1,
    outputLabel: "晋升徽章 ×1",
    outputLabelEn: "Promo Badge ×1",
    requiredModuleId: "docking_port",
    requiredModuleLevel: 1,
  },
  {
    id: "craft_lattice_core",
    name: "晶格核心烧结",
    nameEn: "Sinter Lattice Core",
    subtitle: "芯片 Lv.5 / Lv.10 升阶与副词条解锁必备（需 O4 晶圆厂）",
    subtitleEn: "Required for Chip Lv.5 / Lv.10 breakthrough & sub-stats (Req O4)",
    durationSec: 7200,
    costStarDust: 160,
    costOrbitAlloy: 140,
    outputMaterial: "latticeCores",
    outputQty: 1,
    outputLabel: "晶格核心 ×1",
    outputLabelEn: "Lattice Core ×1",
    requiredModuleId: "wafer_foundry",
    requiredModuleLevel: 1,
  },
  {
    id: "craft_hull_plate",
    name: "星舰装甲板轧制",
    nameEn: "Roll Hull Plate",
    subtitle: "星舰无畏/方舟跨阶船体改装核心装甲（需 O4 晶圆厂 Lv.2）",
    subtitleEn: "Reinforced armor plates for Starship hull tier evolution (Req O4 Lv.2)",
    durationSec: 10800,
    costStarDust: 240,
    costOrbitAlloy: 200,
    outputMaterial: "hullPlates",
    outputQty: 1,
    outputLabel: "星舰装甲板 ×1",
    outputLabelEn: "Hull Plate ×1",
    requiredModuleId: "wafer_foundry",
    requiredModuleLevel: 2,
  },
  {
    id: "craft_colony_pod",
    name: "拓荒登陆舱总装",
    nameEn: "Assemble Colony Pod",
    subtitle: "发起星域策略远征占领新星球的必备登陆舱（需 O5 交易所）",
    subtitleEn: "Orbital lander required to conquer new planets (Req O5)",
    durationSec: 21600,
    costPoints: 320,
    costStarDust: 240,
    costOrbitAlloy: 260,
    costHelium3: 160,
    outputMaterial: "colonyPods",
    outputQty: 1,
    outputLabel: "拓荒登陆舱 ×1",
    outputLabelEn: "Colony Pod ×1",
    requiredModuleId: "trade_exchange",
    requiredModuleLevel: 1,
  },
  {
    id: "craft_cryo_extract",
    name: "超导冰晶提纯",
    nameEn: "Refine Cryo Crystals",
    subtitle: "先遣微重力凝结，用于芯片 Lv.15 UR 终极重铸（需 O5 交易所 Lv.2）",
    subtitleEn: "Microgravity cryo distillation for Chip UR ascension (Req O5 Lv.2)",
    durationSec: 14400,
    costOrbitAlloy: 220,
    costHelium3: 180,
    outputMaterial: "cryoCrystals",
    outputQty: 25,
    outputLabel: "超导冰晶 ×25",
    outputLabelEn: "Cryo Crystals ×25",
    requiredModuleId: "trade_exchange",
    requiredModuleLevel: 2,
  },
  {
    id: "craft_xeno_serum",
    name: "星际基因培养",
    nameEn: "Culture Xeno Genes",
    subtitle: "轨道生物舱定向培育，用于小马 5★/6★ 与天团执政官觉醒（需 O6 主控环）",
    subtitleEn: "Orbital bio-culture for Crew 5★/6★ & Squad Exarch awakening (Req O6)",
    durationSec: 14400,
    costOrbitAlloy: 240,
    costHelium3: 200,
    outputMaterial: "xenoGenes",
    outputQty: 25,
    outputLabel: "星际基因 ×25",
    outputLabelEn: "Xeno Genes ×25",
    requiredModuleId: "command_ring",
    requiredModuleLevel: 1,
  },
] as const;

export interface LocalFoundryJobSave {
  id: string;
  recipeId: StationFoundryRecipeDef["id"];
  recipeName: string;
  startedAt: number;
  endsAt: number;
  totalSec: number;
  crewBonus?: boolean;
}

export interface LocalStationSave {
  launched: boolean;
  launchedAt: number;
  orbitAlloy: number;
  totalOrbitAlloyEarned: number;
  modules: Record<StationModuleId, { unlocked: boolean; level: number }>;
  research: Record<StationResearchId, number>;
  lastCollectAt: number;
  orderDayKey: string;
  orderDailyCounts: Record<string, number>;
  orderWeekKey: string;
  orderWeeklyCounts: Record<string, number>;
  ordersCompleted: number;
  foundryQueue?: LocalFoundryJobSave[];
  assignedCrewId?: string;
}

export function defaultLocalStationSave(): LocalStationSave {
  const modules = {} as Record<StationModuleId, { unlocked: boolean; level: number }>;
  for (const m of STATION_MODULE_CATALOG) {
    const open = m.id === "docking_port" || m.id === "solar_ring";
    modules[m.id] = { unlocked: open, level: open ? 1 : 0 };
  }
  return {
    launched: false,
    launchedAt: 0,
    orbitAlloy: 0,
    totalOrbitAlloyEarned: 0,
    modules,
    research: { orbital_battery: 0, cross_resonance: 0, logistics_ai: 0, colony_survey: 0 },
    lastCollectAt: 0,
    orderDayKey: "",
    orderDailyCounts: {},
    orderWeekKey: "",
    orderWeeklyCounts: {},
    ordersCompleted: 0,
  };
}

export function stationModuleUpgradeCost(def: StationModuleDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseUpgrade * Math.pow(1.44, Math.max(0, curLevel - 1)));
}

export function stationResearchNextCost(def: StationResearchDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * Math.pow(def.costMult, Math.max(0, curLevel)));
}

export interface LocalStationCrossBonuses {
  bunkerYieldPct: number;
  starshipYieldPct: number;
  starshipVoyagePct: number;
  offlineBonusHours: number;
}

export function computeLocalStationCrossBonuses(raw?: LocalStationSave): LocalStationCrossBonuses {
  if (!raw?.launched) {
    return { bunkerYieldPct: 0, starshipYieldPct: 0, starshipVoyagePct: 0, offlineBonusHours: 0 };
  }
  const cmdLv = raw.modules?.command_ring?.unlocked ? Math.max(1, raw.modules.command_ring.level) : 0;
  const battLv = raw.research?.orbital_battery ?? 0;
  const resLv = raw.research?.cross_resonance ?? 0;
  const logLv = raw.research?.logistics_ai ?? 0;
  return {
    bunkerYieldPct: cmdLv * 2 + resLv * 3,
    starshipYieldPct: cmdLv * 3 + resLv * 4,
    starshipVoyagePct: logLv * 2,
    offlineBonusHours: battLv * 1.0,
  };
}

export function computeLocalStationView(params: {
  raw?: LocalStationSave;
  starshipRaw?: LocalStarshipSave;
  points: number;
  overclockMult: number;
  dayKey: string;
  weekKey: string;
  colonyYieldPct?: number;
  colonyOfflineBonusHours?: number;
  awakenedAuraPct?: number;
  buildSpeedPct?: number;
  buildQueue?: LocalBuildJobSave[];
  helium3?: number;
  crewStars?: Record<string, number>;
  nowMs?: number;
}): StationState {
  const nowMs = params.nowMs ?? Date.now();
  const colonyYieldPct = params.colonyYieldPct ?? 0;
  const colonyOfflineH = params.colonyOfflineBonusHours ?? 0;
  const awakenedAuraPct = params.awakenedAuraPct ?? 0;
  const buildSpeedPct = params.buildSpeedPct ?? 0;
  const helium3 = params.helium3 ?? 0;
  const stationJobs: Record<string, BuildJobState> = {};
  for (const j of params.buildQueue ?? []) {
    if (j.realm === "station") {
      stationJobs[`${j.kind}:${j.targetId}`] = toBuildJobView(j, nowMs);
    }
  }
  const base = defaultLocalStationSave();
  const st: LocalStationSave = params.raw
    ? {
        ...base,
        ...params.raw,
        orbitAlloy: Math.max(0, params.raw.orbitAlloy ?? 0),
        totalOrbitAlloyEarned: Math.max(0, params.raw.totalOrbitAlloyEarned ?? 0),
        modules: { ...base.modules, ...(params.raw.modules ?? {}) },
        research: { ...base.research, ...(params.raw.research ?? {}) },
        orderDailyCounts: params.raw.orderDayKey === params.dayKey ? { ...(params.raw.orderDailyCounts ?? {}) } : {},
        orderWeeklyCounts: params.raw.orderWeekKey === params.weekKey ? { ...(params.raw.orderWeeklyCounts ?? {}) } : {},
      }
    : base;

  const ship = normalizeLocalStarshipSave(params.starshipRaw);
  let shipUnlocked = 0;
  let shipTotalLv = 0;
  if (ship.launched) {
    for (const d of STARSHIP_DECK_CATALOG) {
      if (ship.decks[d.id]?.unlocked) {
        shipUnlocked += 1;
        shipTotalLv += Math.max(1, ship.decks[d.id].level);
      }
    }
  }
  const reqMet =
    ship.launched && (shipTotalLv >= STATION_REQ_STARSHIP_TOTAL_LEVEL || shipUnlocked >= STATION_REQ_STARSHIP_UNLOCKED);
  const canLaunch =
    !st.launched && reqMet && params.points >= STATION_LAUNCH_POINTS_COST && ship.starDust >= STATION_LAUNCH_STARDUST_COST;
  const unlockHint = reqMet
    ? `星舰舰队已就绪 · 投入 ${STATION_LAUNCH_POINTS_COST} 词元币 + ${STATION_LAUNCH_STARDUST_COST} 星尘启动轨道太空站`
    : `星舰启航且舱室总级 ≥ ${STATION_REQ_STARSHIP_TOTAL_LEVEL}（或解锁 ${STATION_REQ_STARSHIP_UNLOCKED} 舱），投入 ${STATION_LAUNCH_POINTS_COST} 词元币 + ${STATION_LAUNCH_STARDUST_COST} 星尘即可建站`;

  const modLv = (id: StationModuleId) => (st.modules[id]?.unlocked ? Math.max(1, st.modules[id].level) : 0);
  const solarLv = modLv("solar_ring");
  const relayLv = modLv("quantum_relay");
  const foundryLv = modLv("wafer_foundry");
  const cmdLv = modLv("command_ring");
  const surveyLv = st.research.colony_survey ?? 0;
  const logLv = st.research.logistics_ai ?? 0;

  const fleetDockingBonusPct = st.launched ? Math.min(STATION_MAX_FLEET_DOCKING_BONUS, shipTotalLv * 2) : 0;
  const bonusPct = fleetDockingBonusPct + solarLv * 3 + surveyLv * 8 + colonyYieldPct + awakenedAuraPct;
  const ocMult =
    relayLv > 0 && params.overclockMult > 1
      ? 1 + (params.overclockMult - 1) * Math.min(1, 0.4 + relayLv * 0.06)
      : 1;

  let baseHourlyYield = 0;
  let unlockedModuleCount = 0;
  let totalModuleLevel = 0;
  const modules = STATION_MODULE_CATALOG.map((mdef, idx) => {
    const rec = st.modules[mdef.id];
    const unlocked = Boolean(rec?.unlocked);
    const level = unlocked ? Math.max(1, rec.level) : 0;
    if (unlocked) {
      unlockedModuleCount += 1;
      totalModuleLevel += level;
    }
    const modBase = level * mdef.yieldPerLevel;
    baseHourlyYield += modBase;
    const activeJob = stationJobs[`upgrade:${mdef.id}`] ?? stationJobs[`unlock:${mdef.id}`] ?? null;
    const nextBuildSec = !unlocked
      ? stationBuildDurationSec(idx, 1, true, buildSpeedPct)
      : level < mdef.maxLevel
        ? stationBuildDurationSec(idx, level + 1, false, buildSpeedPct)
        : 0;
    return {
      ...mdef,
      unlocked,
      level,
      nextUpgradeCost: unlocked ? stationModuleUpgradeCost(mdef, level) : null,
      effectiveYield: Math.round(modBase * (1 + bonusPct / 100) * ocMult),
      activeJob,
      nextBuildSec,
    };
  });

  const hourlyYield = st.launched ? Math.round(baseHourlyYield * (1 + bonusPct / 100) * ocMult) : 0;
  const cross = computeLocalStationCrossBonuses(st);
  const offlineCapHours = STATION_BASE_OFFLINE_HOURS + relayLv * 0.8 + cross.offlineBonusHours + colonyOfflineH;
  const elapsedH =
    st.launched && st.lastCollectAt > 0
      ? Math.min(offlineCapHours, Math.max(0, (nowMs - st.lastCollectAt) / 3600000))
      : 0;
  const pendingCollect = st.launched && hourlyYield > 0 ? Math.floor(hourlyYield * elapsedH) : 0;

  const orderBoostPct = foundryLv * 5 + logLv * 6;
  const orders = STATION_ORDER_CATALOG.map((odef) => {
    const used = odef.limitPeriod === "weekly" ? st.orderWeeklyCounts[odef.id] || 0 : st.orderDailyCounts[odef.id] || 0;
    const remainingRuns = Math.max(0, odef.maxRuns - used);
    const unlocked = st.launched && modLv(odef.requiredModuleId) > 0;
    const effectiveRewardOrbitAlloy = odef.rewardOrbitAlloy
      ? Math.round(odef.rewardOrbitAlloy * (1 + orderBoostPct / 100))
      : 0;
    let lockReason = "";
    if (!st.launched) lockReason = "需先建成太空站";
    else if (!unlocked) {
      const md = STATION_MODULE_CATALOG.find((m) => m.id === odef.requiredModuleId);
      lockReason = md ? `需先解锁 ${md.code} ${md.name}` : "模块未解锁";
    } else if (remainingRuns <= 0) {
      lockReason = odef.limitPeriod === "weekly" ? "本周额度已满" : "今日额度已满";
    }
    const affordable =
      params.points >= (odef.costPoints ?? 0) &&
      ship.starDust >= (odef.costStarDust ?? 0) &&
      st.orbitAlloy >= (odef.costOrbitAlloy ?? 0);
    return {
      ...odef,
      effectiveRewardOrbitAlloy,
      runsUsed: used,
      remainingRuns,
      unlocked,
      canRun: unlocked && remainingRuns > 0 && affordable,
      lockReason: lockReason || undefined,
    };
  });

  const research = STATION_RESEARCH_CATALOG.map((rdef) => {
    const lv = st.research[rdef.id] ?? 0;
    const activeJob = stationJobs[`research:${rdef.id}`] ?? null;
    const nextBuildSec = lv < rdef.maxLevel ? stationResearchBuildDurationSec(lv + 1, buildSpeedPct) : 0;
    return {
      ...rdef,
      level: lv,
      nextCost: stationResearchNextCost(rdef, lv),
      activeJob,
      nextBuildSec,
    };
  });

  const foundryMaxSlots = foundryLv >= 3 ? 3 : 2;
  const rawCrewId = st.assignedCrewId || "";
  const hasCrewBonus = Boolean(rawCrewId && (params.crewStars?.[rawCrewId] ?? 0) >= 4);
  const assignedCrewId = hasCrewBonus ? rawCrewId : "";
  const assignedCrewName = hasCrewBonus ? (CREW_CATALOG.find((c) => c.id === assignedCrewId)?.name ?? "") : "";
  const rawFoundryQueue = st.foundryQueue ?? [];
  const foundryQueue: FoundryJobState[] = rawFoundryQueue.map((fj) => {
    const remMs = Math.max(0, fj.endsAt - nowMs);
    const remSec = Math.ceil(remMs / 1000);
    const totalSec = Math.max(1, fj.totalSec);
    const pct = remSec === 0 ? 100 : Math.min(100, Math.round((Math.max(0, totalSec - remSec) / totalSec) * 100));
    const rd = STATION_FOUNDRY_CATALOG.find((r) => r.id === fj.recipeId);
    return {
      id: fj.id,
      recipeId: fj.recipeId,
      recipeName: fj.recipeName,
      outputLabel: rd?.outputLabel ?? fj.recipeName,
      startedAt: fj.startedAt,
      endsAt: fj.endsAt,
      totalSec,
      remainingSec: remSec,
      progressPct: pct,
      freeFinish: remSec > 0 && remSec <= FREE_FINISH_THRESHOLD_SEC,
      ready: remSec === 0,
      crewBonus: Boolean(fj.crewBonus),
    };
  });
  const o4Red = Math.min(20, foundryLv * 2);
  const foundryRecipes: StationFoundryRecipeState[] = STATION_FOUNDRY_CATALOG.map((fdef) => {
    const reqLv = modLv(fdef.requiredModuleId);
    const unlocked = st.launched && reqLv >= fdef.requiredModuleLevel;
    let lockReason = "";
    if (!st.launched) lockReason = "需先建成太空站";
    else if (!unlocked) {
      const md = STATION_MODULE_CATALOG.find((m) => m.id === fdef.requiredModuleId);
      lockReason = md ? `需 ${md.code} ${md.name} Lv.${fdef.requiredModuleLevel}` : "模块未满足等级";
    } else if (rawFoundryQueue.length >= foundryMaxSlots) {
      lockReason = "工坊产线已满";
    }
    let effDur = fdef.durationSec;
    if (hasCrewBonus) effDur = Math.round(effDur * 0.85);
    if (o4Red > 0) effDur = Math.round(effDur * (1 - o4Red / 100));
    effDur = Math.max(300, effDur);
    const affordable =
      params.points >= (fdef.costPoints ?? 0) &&
      ship.starDust >= (fdef.costStarDust ?? 0) &&
      st.orbitAlloy >= (fdef.costOrbitAlloy ?? 0) &&
      helium3 >= (fdef.costHelium3 ?? 0);
    return {
      ...fdef,
      effectiveDurationSec: effDur,
      unlocked,
      canCraft: unlocked && rawFoundryQueue.length < foundryMaxSlots && affordable,
      lockReason: lockReason || undefined,
    };
  });

  const colonyReadinessPct = st.launched ? Math.min(100, surveyLv * 10 + cmdLv * 2) : 0;
  const powerCap = st.launched ? 14 + Math.max(1, solarLv) * 4 : 16;
  let powerUsed = 0;
  if (st.launched) {
    for (const m of modules) {
      if (m.id !== "solar_ring" && m.unlocked) powerUsed += 2 + Math.max(1, m.level);
    }
  }

  return {
    launched: st.launched,
    canLaunch,
    launchPointsCost: STATION_LAUNCH_POINTS_COST,
    launchStarDustCost: STATION_LAUNCH_STARDUST_COST,
    reqStarshipTotalLevel: STATION_REQ_STARSHIP_TOTAL_LEVEL,
    reqStarshipUnlocked: STATION_REQ_STARSHIP_UNLOCKED,
    curStarshipTotalLevel: shipTotalLv,
    curStarshipUnlocked: shipUnlocked,
    unlockHint,
    orbitAlloy: st.orbitAlloy,
    totalOrbitAlloyEarned: st.totalOrbitAlloyEarned,
    modules,
    unlockedModuleCount,
    totalModules: STATION_MODULE_CATALOG.length,
    totalModuleLevel,
    orders,
    ordersCompleted: st.ordersCompleted,
    research,
    foundryQueue,
    foundryMaxSlots,
    foundryRecipes,
    assignedCrewId,
    assignedCrewName,
    fleetDockingBonusPct,
    bunkerSynergyBonusPct: cross.bunkerYieldPct,
    starshipSynergyPct: cross.starshipYieldPct,
    offlineBonusHours: cross.offlineBonusHours,
    colonyReadinessPct,
    baseHourlyYield,
    hourlyYield,
    bonusPct,
    offlineCapHours,
    pendingCollect,
    powerUsed,
    powerCap,
  };
}
