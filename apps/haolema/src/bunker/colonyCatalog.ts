import type {
  BuildJobState,
  ColonyDirectiveDef,
  ColonyDirectiveId,
  ColonyOutpostDef,
  ColonyOutpostId,
  ColonyShipmentDef,
  ColonyShipmentId,
  ColonyStageDef,
  ColonyState,
} from "./types";
import { normalizeLocalStarshipSave, type LocalStarshipSave } from "./starshipCatalog";
import { STATION_MODULE_CATALOG, defaultLocalStationSave, type LocalStationSave } from "./stationCatalog";
import {
  type LocalBuildJobSave,
  colonyBuildDurationSec,
  colonyDirectiveBuildDurationSec,
  toBuildJobView,
} from "./v2Helpers";

export const COLONY_LAUNCH_STARDUST_COST = 1600;
export const COLONY_LAUNCH_ORBIT_ALLOY_COST = 1000;
export const COLONY_REQ_STATION_TOTAL_LEVEL = 12;
export const COLONY_REQ_STATION_UNLOCKED = 4;
export const COLONY_REQ_COLONY_SURVEY_LEVEL = 3;
export const COLONY_STARTER_HELIUM3 = 350;
export const COLONY_MAX_OUTPOST_LEVEL = 10;
export const COLONY_MAX_DIRECTIVE_LEVEL = 10;
export const COLONY_BASE_OFFLINE_HOURS = 12.0;
export const COLONY_MAX_STATION_SUPPLY_BONUS = 60;

export const COLONY_STAGE_CATALOG: readonly ColonyStageDef[] = [
  { stage: 0, minPct: 0, name: "赤岩荒原", nameEn: "Red Dust Frontier", globalYieldPct: 0, globalOfflineHours: 0, artFile: "colony-planet-s0.webp" },
  { stage: 1, minPct: 25, name: "极光大气", nameEn: "Aurora Atmosphere", globalYieldPct: 6, globalOfflineHours: 0, artFile: "colony-planet-s1.webp" },
  { stage: 2, minPct: 55, name: "蓝海绿洲", nameEn: "Azure Oasis", globalYieldPct: 14, globalOfflineHours: 2.0, artFile: "colony-planet-s2.webp" },
  { stage: 3, minPct: 85, name: "盖亚星城", nameEn: "Gaia Paradise", globalYieldPct: 25, globalOfflineHours: 4.0, artFile: "colony-planet-s3.webp" },
] as const;

export const COLONY_OUTPOST_CATALOG: readonly ColonyOutpostDef[] = [
  {
    id: "helium_extractor",
    code: "C1",
    name: "氦-3 钻井站",
    nameEn: "Helium-3 Extractor",
    subtitle: "深层开采行星氦-3 矿层，每点太空站总级额外提升 +2% 产能（上限 +60%）",
    subtitleEn: "Deep-core Helium-3 drill: +2% yield per Station total module level (cap +60%)",
    section: "upper",
    bayIndex: 0,
    artFile: "colony-c1.webp",
    unlockCost: 0,
    baseUpgrade: 160,
    yieldPerLevel: 12,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "天梯补给",
    effectTagEn: "Orbit Sync",
  },
  {
    id: "bio_dome",
    code: "C2",
    name: "生态穹顶舱",
    nameEn: "Geodesic Bio-Dome",
    subtitle: "培育外星微生态循环，每级提供 +3% 氦-3 产速与 +4% 生态改造度",
    subtitleEn: "Cultivates alien biosphere: +3%/Lv Helium-3 yield & +4%/Lv Terraforming",
    section: "upper",
    bayIndex: 1,
    artFile: "colony-c2.webp",
    unlockCost: 0,
    baseUpgrade: 185,
    yieldPerLevel: 13,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "生态穹顶",
    effectTagEn: "Biosphere",
  },
  {
    id: "geo_reactor",
    code: "C3",
    name: "地热聚变堆",
    nameEn: "Geothermal Reactor",
    subtitle: "接入 Sub2API 个人算力超频，并扩展殖民地离线蓄能 +1.0h/级",
    subtitleEn: "Links live Sub2API Overclock & adds +1.0h/Lv Colony offline cap",
    section: "upper",
    bayIndex: 2,
    artFile: "colony-c3.webp",
    unlockCost: 320,
    baseUpgrade: 260,
    yieldPerLevel: 18,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "超频地热",
    effectTagEn: "Geo-Link",
  },
  {
    id: "atmo_tower",
    code: "C4",
    name: "大气改造塔",
    nameEn: "Atmo Processor",
    subtitle: "释放电离大气催化行星生态演化 +5%/级，并提升天梯货运产出 +6%/级",
    subtitleEn: "Ionized terraforming +5%/Lv & boosts Space Elevator shipments +6%/Lv",
    section: "lower",
    bayIndex: 0,
    artFile: "colony-c4.webp",
    unlockCost: 650,
    baseUpgrade: 370,
    yieldPerLevel: 24,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "生态改造",
    effectTagEn: "Terraform+",
  },
  {
    id: "xenolab",
    code: "C5",
    name: "异星研究所",
    nameEn: "Xenobiology Lab",
    subtitle: "解锁高阶氦-3 分红与盖亚星核货运，永久反哺前三基地产速 +2%/级",
    subtitleEn: "Unlocks high-tier Elevator Shipments & +2%/Lv Bunker, Ship & Station yield",
    section: "lower",
    bayIndex: 1,
    artFile: "colony-c5.webp",
    unlockCost: 1200,
    baseUpgrade: 520,
    yieldPerLevel: 32,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "天梯货运",
    effectTagEn: "Xeno-Trade",
  },
  {
    id: "space_elevator",
    code: "C6",
    name: "轨道天梯港",
    nameEn: "Space Elevator",
    subtitle: "宏伟行星天梯锚点，永久反哺地堡/星舰/太空站产速 +3%/级并激活天际光柱",
    subtitleEn: "Grand orbital tether: +3%/Lv Bunker, Starship & Station + sky-beam",
    section: "lower",
    bayIndex: 2,
    artFile: "colony-c6.webp",
    unlockCost: 2100,
    baseUpgrade: 740,
    yieldPerLevel: 42,
    maxLevel: COLONY_MAX_OUTPOST_LEVEL,
    effectTag: "四域反哺",
    effectTagEn: "Quad-Synergy",
  },
] as const;

export const COLONY_DIRECTIVE_CATALOG: readonly ColonyDirectiveDef[] = [
  {
    id: "magnetosphere",
    name: "人工磁场护盾",
    nameEn: "Magnetosphere Shield",
    desc: "抵御恒星风并稳固大气，全域四基地产速 +2%/级、生态改造度 +2%/级",
    descEn: "+2%/Lv yield across all 4 realms & +2%/Lv Terraforming",
    maxLevel: COLONY_MAX_DIRECTIVE_LEVEL,
    baseCost: 240,
    costMult: 1.48,
    effectTag: "四域+2% 生态+2%/级",
    effectEn: "All+2% Terra+2%/Lv",
  },
  {
    id: "cryo_pipeline",
    name: "天梯氦-3 输运管",
    nameEn: "Elevator Cryo-Line",
    desc: "高效回输高纯度氦-3，太空站晶圆 +5%/级、殖民地氦-3 产速 +6%/级",
    descEn: "+5%/Lv Station Orbit Alloy & +6%/Lv Colony Helium-3 yield",
    maxLevel: COLONY_MAX_DIRECTIVE_LEVEL,
    baseCost: 260,
    costMult: 1.46,
    effectTag: "晶圆+5% 氦3+6%/级",
    effectEn: "Alloy+5% He3+6%/Lv",
  },
  {
    id: "deep_biosphere",
    name: "深层生物圈循环",
    nameEn: "Deep Biosphere Loop",
    desc: "反哺地下地堡词元币 +3%/级、星舰星尘 +4%/级，并推进生态改造度 +2%/级",
    descEn: "+3%/Lv Bunker TC, +4%/Lv Starship StarDust & +2%/Lv Terraforming",
    maxLevel: COLONY_MAX_DIRECTIVE_LEVEL,
    baseCost: 280,
    costMult: 1.48,
    effectTag: "地堡+3% 星舰+4%/级",
    effectEn: "Bunker+3% Ship+4%/Lv",
  },
  {
    id: "gaia_archive",
    name: "盖亚文明档案馆",
    nameEn: "Gaia Archive",
    desc: "四基地离线蓄能上限同步 +1.0 小时/级，并提升殖民地氦-3 产速 +8%/级",
    descEn: "+1.0h/Lv offline cap across all 4 realms & +8%/Lv Colony Helium-3",
    maxLevel: COLONY_MAX_DIRECTIVE_LEVEL,
    baseCost: 320,
    costMult: 1.5,
    effectTag: "四域蓄能+1h 氦3+8%/级",
    effectEn: "Cap+1h He3+8%/Lv",
  },
] as const;

export const COLONY_SHIPMENT_CATALOG: readonly ColonyShipmentDef[] = [
  {
    id: "orbital_alloy_drop",
    name: "轨道晶圆补给",
    nameEn: "Orbital Alloy Drop",
    subtitle: "空投太空站轨道晶圆换取启动氦-3（每日限 3 次）",
    subtitleEn: "Drop Station Orbit Alloy for refined Helium-3 canisters (3/day)",
    costOrbitAlloy: 450,
    rewardHelium3: 210,
    limitPeriod: "daily",
    maxRuns: 3,
    requiredOutpostId: "helium_extractor",
  },
  {
    id: "helium_dividend",
    name: "氦-3 能量分红",
    nameEn: "Helium-3 Energy Dividend",
    subtitle: "通过轨道天梯回输地堡词元币、星尘与扭蛋币（需 C5，每日限 2 次）",
    subtitleEn: "Beam Helium-3 energy back as TC + StarDust + 1 Ticket (C5, 2/day)",
    costHelium3: 420,
    rewardPoints: 650,
    rewardStarDust: 380,
    rewardTickets: 1,
    limitPeriod: "daily",
    maxRuns: 2,
    requiredOutpostId: "xenolab",
  },
  {
    id: "gaia_singularity",
    name: "盖亚奇点结晶",
    nameEn: "Gaia Singularity Core",
    subtitle: "氦-3 与晶圆提纯 2 星核 + 3 碎片 + 20 超导冰晶 + 20 星际基因（需 C5，每周限 2 次）",
    subtitleEn: "Fuse Helium-3 + Orbit Alloy into 2 Star Cores + 3 Shards + 20 Cryo + 20 Xeno (C5, 2/wk)",
    costHelium3: 1100,
    costOrbitAlloy: 500,
    rewardStarCores: 2,
    rewardShards: 3,
    limitPeriod: "weekly",
    maxRuns: 2,
    requiredOutpostId: "xenolab",
  },
] as const;

export interface LocalColonySave {
  launched: boolean;
  launchedAt: number;
  helium3: number;
  totalHelium3Earned: number;
  outposts: Record<ColonyOutpostId, { unlocked: boolean; level: number }>;
  directives: Record<ColonyDirectiveId, number>;
  lastCollectAt: number;
  shipmentDayKey: string;
  shipmentDailyCounts: Record<string, number>;
  shipmentWeekKey: string;
  shipmentWeeklyCounts: Record<string, number>;
  shipmentsCompleted: number;
}

export function defaultLocalColonySave(): LocalColonySave {
  const outposts = {} as Record<ColonyOutpostId, { unlocked: boolean; level: number }>;
  for (const o of COLONY_OUTPOST_CATALOG) {
    const open = o.id === "helium_extractor" || o.id === "bio_dome";
    outposts[o.id] = { unlocked: open, level: open ? 1 : 0 };
  }
  return {
    launched: false,
    launchedAt: 0,
    helium3: 0,
    totalHelium3Earned: 0,
    outposts,
    directives: { magnetosphere: 0, cryo_pipeline: 0, deep_biosphere: 0, gaia_archive: 0 },
    lastCollectAt: 0,
    shipmentDayKey: "",
    shipmentDailyCounts: {},
    shipmentWeekKey: "",
    shipmentWeeklyCounts: {},
    shipmentsCompleted: 0,
  };
}

export function colonyOutpostUpgradeCost(def: ColonyOutpostDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseUpgrade * Math.pow(1.45, Math.max(0, curLevel - 1)));
}

export function colonyDirectiveNextCost(def: ColonyDirectiveDef, curLevel: number): number | null {
  if (curLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * Math.pow(def.costMult, Math.max(0, curLevel)));
}

export function computeColonyTerraformingStage(raw?: LocalColonySave): {
  pct: number;
  cur: ColonyStageDef;
  next: ColonyStageDef | null;
} {
  if (!raw?.launched) {
    return { pct: 0, cur: COLONY_STAGE_CATALOG[0], next: COLONY_STAGE_CATALOG[1] };
  }
  const outLv = (id: ColonyOutpostId) => (raw.outposts?.[id]?.unlocked ? Math.max(1, raw.outposts[id].level) : 0);
  let unlocked = 0;
  for (const o of COLONY_OUTPOST_CATALOG) {
    if (outLv(o.id) > 0) unlocked += 1;
  }
  const magLv = raw.directives?.magnetosphere ?? 0;
  const bioLoopLv = raw.directives?.deep_biosphere ?? 0;
  const pct = Math.min(100, outLv("bio_dome") * 4 + outLv("atmo_tower") * 5 + (magLv + bioLoopLv) * 2 + unlocked * 2);
  let cur = COLONY_STAGE_CATALOG[0];
  let next: ColonyStageDef | null = COLONY_STAGE_CATALOG[1];
  for (let i = 0; i < COLONY_STAGE_CATALOG.length; i += 1) {
    if (pct >= COLONY_STAGE_CATALOG[i].minPct) {
      cur = COLONY_STAGE_CATALOG[i];
      next = i + 1 < COLONY_STAGE_CATALOG.length ? COLONY_STAGE_CATALOG[i + 1] : null;
    }
  }
  return { pct, cur, next };
}

export interface LocalColonyCrossBonuses {
  bunkerYieldPct: number;
  starshipYieldPct: number;
  stationYieldPct: number;
  offlineBonusHours: number;
}

export function computeLocalColonyCrossBonuses(raw?: LocalColonySave): LocalColonyCrossBonuses {
  if (!raw?.launched) {
    return { bunkerYieldPct: 0, starshipYieldPct: 0, stationYieldPct: 0, offlineBonusHours: 0 };
  }
  const { cur: ecoStage } = computeColonyTerraformingStage(raw);
  const outLv = (id: ColonyOutpostId) => (raw.outposts?.[id]?.unlocked ? Math.max(1, raw.outposts[id].level) : 0);
  const xenoLv = outLv("xenolab");
  const elevLv = outLv("space_elevator");
  const magLv = raw.directives?.magnetosphere ?? 0;
  const cryoLv = raw.directives?.cryo_pipeline ?? 0;
  const bioLoopLv = raw.directives?.deep_biosphere ?? 0;
  const gaiaLv = raw.directives?.gaia_archive ?? 0;

  const shared = ecoStage.globalYieldPct + xenoLv * 2 + elevLv * 3 + magLv * 2;
  return {
    bunkerYieldPct: shared + bioLoopLv * 3,
    starshipYieldPct: shared + bioLoopLv * 4,
    stationYieldPct: shared + cryoLv * 5,
    offlineBonusHours: ecoStage.globalOfflineHours + gaiaLv * 1.0,
  };
}

export function computeLocalColonyView(params: {
  raw?: LocalColonySave;
  stationRaw?: LocalStationSave;
  starshipRaw?: LocalStarshipSave;
  overclockMult: number;
  dayKey: string;
  weekKey: string;
  awakenedAuraPct?: number;
  buildSpeedPct?: number;
  buildQueue?: LocalBuildJobSave[];
  nowMs?: number;
}): ColonyState {
  const nowMs = params.nowMs ?? Date.now();
  const awakenedAuraPct = params.awakenedAuraPct ?? 0;
  const buildSpeedPct = params.buildSpeedPct ?? 0;
  const colonyJobs: Record<string, BuildJobState> = {};
  for (const j of params.buildQueue ?? []) {
    if (j.realm === "colony") {
      colonyJobs[`${j.kind}:${j.targetId}`] = toBuildJobView(j, nowMs);
    }
  }
  const base = defaultLocalColonySave();
  const col: LocalColonySave = params.raw
    ? {
        ...base,
        ...params.raw,
        helium3: Math.max(0, params.raw.helium3 ?? 0),
        totalHelium3Earned: Math.max(0, params.raw.totalHelium3Earned ?? 0),
        outposts: { ...base.outposts, ...(params.raw.outposts ?? {}) },
        directives: { ...base.directives, ...(params.raw.directives ?? {}) },
        shipmentDailyCounts: params.raw.shipmentDayKey === params.dayKey ? { ...(params.raw.shipmentDailyCounts ?? {}) } : {},
        shipmentWeeklyCounts: params.raw.shipmentWeekKey === params.weekKey ? { ...(params.raw.shipmentWeeklyCounts ?? {}) } : {},
      }
    : base;

  const stBase = defaultLocalStationSave();
  const station: LocalStationSave = params.stationRaw
    ? {
        ...stBase,
        ...params.stationRaw,
        orbitAlloy: Math.max(0, params.stationRaw.orbitAlloy ?? 0),
        modules: { ...stBase.modules, ...(params.stationRaw.modules ?? {}) },
        research: { ...stBase.research, ...(params.stationRaw.research ?? {}) },
      }
    : stBase;
  const ship = normalizeLocalStarshipSave(params.starshipRaw);

  let stationUnlocked = 0;
  let stationTotalLv = 0;
  let surveyLv = 0;
  if (station.launched) {
    for (const m of STATION_MODULE_CATALOG) {
      if (station.modules[m.id]?.unlocked) {
        stationUnlocked += 1;
        stationTotalLv += Math.max(1, station.modules[m.id].level);
      }
    }
    surveyLv = station.research.colony_survey ?? 0;
  }
  const reqMet =
    station.launched &&
    (stationTotalLv >= COLONY_REQ_STATION_TOTAL_LEVEL ||
      stationUnlocked >= COLONY_REQ_STATION_UNLOCKED ||
      surveyLv >= COLONY_REQ_COLONY_SURVEY_LEVEL);
  const canLaunch =
    !col.launched &&
    reqMet &&
    ship.starDust >= COLONY_LAUNCH_STARDUST_COST &&
    station.orbitAlloy >= COLONY_LAUNCH_ORBIT_ALLOY_COST;
  const unlockHint = reqMet
    ? `殖民航标已锁定 · 投入 ${COLONY_LAUNCH_STARDUST_COST} 星尘 + ${COLONY_LAUNCH_ORBIT_ALLOY_COST} 轨道晶圆降落建立殖民地（赠 ${COLONY_STARTER_HELIUM3} 氦-3）`
    : `太空站建成且总级 ≥ ${COLONY_REQ_STATION_TOTAL_LEVEL}（或解锁 ${COLONY_REQ_STATION_UNLOCKED} 模块 / 殖民测绘 Lv.${COLONY_REQ_COLONY_SURVEY_LEVEL}），投入 ${COLONY_LAUNCH_STARDUST_COST} 星尘 + ${COLONY_LAUNCH_ORBIT_ALLOY_COST} 轨道晶圆即可开拓行星殖民地`;

  const { pct: terraformingPct, cur: ecoStage, next: nextStage } = computeColonyTerraformingStage(col);
  const outLv = (id: ColonyOutpostId) => (col.outposts[id]?.unlocked ? Math.max(1, col.outposts[id].level) : 0);
  const bioLv = outLv("bio_dome");
  const geoLv = outLv("geo_reactor");
  const atmoLv = outLv("atmo_tower");
  const magLv = col.directives.magnetosphere ?? 0;
  const cryoLv = col.directives.cryo_pipeline ?? 0;
  const gaiaLv = col.directives.gaia_archive ?? 0;

  const stationSupplyBonusPct = col.launched ? Math.min(COLONY_MAX_STATION_SUPPLY_BONUS, stationTotalLv * 2) : 0;
  const bonusPct =
    stationSupplyBonusPct + bioLv * 3 + ecoStage.globalYieldPct + magLv * 2 + cryoLv * 6 + gaiaLv * 8 + awakenedAuraPct;
  const ocMult =
    geoLv > 0 && params.overclockMult > 1
      ? 1 + (params.overclockMult - 1) * Math.min(1, 0.4 + geoLv * 0.06)
      : 1;

  let baseHourlyYield = 0;
  let unlockedOutpostCount = 0;
  let totalOutpostLevel = 0;
  const outposts = COLONY_OUTPOST_CATALOG.map((odef, idx) => {
    const rec = col.outposts[odef.id];
    const unlocked = Boolean(rec?.unlocked);
    const level = unlocked ? Math.max(1, rec.level) : 0;
    if (unlocked) {
      unlockedOutpostCount += 1;
      totalOutpostLevel += level;
    }
    const outBase = level * odef.yieldPerLevel;
    baseHourlyYield += outBase;
    const activeJob = colonyJobs[`upgrade:${odef.id}`] ?? colonyJobs[`unlock:${odef.id}`] ?? null;
    const nextBuildSec = !unlocked
      ? colonyBuildDurationSec(idx, 1, true, buildSpeedPct)
      : level < odef.maxLevel
        ? colonyBuildDurationSec(idx, level + 1, false, buildSpeedPct)
        : 0;
    return {
      ...odef,
      unlocked,
      level,
      nextUpgradeCost: unlocked ? colonyOutpostUpgradeCost(odef, level) : null,
      effectiveYield: Math.round(outBase * (1 + bonusPct / 100) * ocMult),
      activeJob,
      nextBuildSec,
    };
  });

  const hourlyYield = col.launched ? Math.round(baseHourlyYield * (1 + bonusPct / 100) * ocMult) : 0;
  const cross = computeLocalColonyCrossBonuses(col);
  const offlineCapHours = COLONY_BASE_OFFLINE_HOURS + geoLv * 1.0 + cross.offlineBonusHours;
  const elapsedH =
    col.launched && col.lastCollectAt > 0
      ? Math.min(offlineCapHours, Math.max(0, (nowMs - col.lastCollectAt) / 3600000))
      : 0;
  const pendingCollect = col.launched && hourlyYield > 0 ? Math.floor(hourlyYield * elapsedH) : 0;

  const shipBoostPct = atmoLv * 6;
  const shipments = COLONY_SHIPMENT_CATALOG.map((sdef) => {
    const used = sdef.limitPeriod === "weekly" ? col.shipmentWeeklyCounts[sdef.id] || 0 : col.shipmentDailyCounts[sdef.id] || 0;
    const remainingRuns = Math.max(0, sdef.maxRuns - used);
    const unlocked = col.launched && outLv(sdef.requiredOutpostId) > 0;
    const effectiveRewardHelium3 = sdef.rewardHelium3 ? Math.round(sdef.rewardHelium3 * (1 + shipBoostPct / 100)) : 0;
    const effectiveRewardPoints = sdef.rewardPoints ? Math.round(sdef.rewardPoints * (1 + shipBoostPct / 100)) : 0;
    const effectiveRewardStarDust = sdef.rewardStarDust ? Math.round(sdef.rewardStarDust * (1 + shipBoostPct / 100)) : 0;
    let lockReason = "";
    if (!col.launched) lockReason = "需先建立行星殖民地";
    else if (!unlocked) {
      const od = COLONY_OUTPOST_CATALOG.find((o) => o.id === sdef.requiredOutpostId);
      lockReason = od ? `需先启用 ${od.code} ${od.name}` : "前哨未启用";
    } else if (remainingRuns <= 0) {
      lockReason = sdef.limitPeriod === "weekly" ? "本周额度已满" : "今日额度已满";
    }
    const affordable =
      station.orbitAlloy >= (sdef.costOrbitAlloy ?? 0) && col.helium3 >= (sdef.costHelium3 ?? 0);
    return {
      ...sdef,
      effectiveRewardHelium3,
      effectiveRewardPoints,
      effectiveRewardStarDust,
      runsUsed: used,
      remainingRuns,
      unlocked,
      canRun: unlocked && remainingRuns > 0 && affordable,
      lockReason: lockReason || undefined,
    };
  });

  const directives = COLONY_DIRECTIVE_CATALOG.map((ddef) => {
    const lv = col.directives[ddef.id] ?? 0;
    const activeJob = colonyJobs[`directive:${ddef.id}`] ?? null;
    const nextBuildSec = lv < ddef.maxLevel ? colonyDirectiveBuildDurationSec(lv + 1, buildSpeedPct) : 0;
    return {
      ...ddef,
      level: lv,
      nextCost: colonyDirectiveNextCost(ddef, lv),
      activeJob,
      nextBuildSec,
    };
  });

  return {
    launched: col.launched,
    canLaunch,
    launchStarDustCost: COLONY_LAUNCH_STARDUST_COST,
    launchOrbitAlloyCost: COLONY_LAUNCH_ORBIT_ALLOY_COST,
    reqStationTotalLevel: COLONY_REQ_STATION_TOTAL_LEVEL,
    reqStationUnlocked: COLONY_REQ_STATION_UNLOCKED,
    reqColonySurveyLevel: COLONY_REQ_COLONY_SURVEY_LEVEL,
    curStationTotalLevel: stationTotalLv,
    curStationUnlocked: stationUnlocked,
    curColonySurveyLevel: surveyLv,
    unlockHint,
    helium3: col.helium3,
    totalHelium3Earned: col.totalHelium3Earned,
    terraformingPct,
    ecoStage: ecoStage.stage,
    ecoStageName: ecoStage.name,
    ecoStageNameEn: ecoStage.nameEn,
    ecoStageArtFile: ecoStage.artFile,
    ecoGlobalYieldPct: ecoStage.globalYieldPct,
    ecoGlobalOfflineHours: ecoStage.globalOfflineHours,
    nextStagePct: nextStage ? nextStage.minPct : null,
    nextStageName: nextStage?.name,
    nextStageNameEn: nextStage?.nameEn,
    outposts,
    unlockedOutpostCount,
    totalOutposts: COLONY_OUTPOST_CATALOG.length,
    totalOutpostLevel,
    directives,
    shipments,
    shipmentsCompleted: col.shipmentsCompleted,
    stationSupplyBonusPct,
    bunkerSynergyPct: cross.bunkerYieldPct,
    starshipSynergyPct: cross.starshipYieldPct,
    stationSynergyPct: cross.stationYieldPct,
    offlineBonusHours: cross.offlineBonusHours,
    baseHourlyYield,
    hourlyYield,
    bonusPct,
    offlineCapHours,
    pendingCollect,
  };
}
