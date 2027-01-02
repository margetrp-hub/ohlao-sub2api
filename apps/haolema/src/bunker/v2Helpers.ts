import {
  CHIP_DISMANTLE_DUST,
  CHIP_DUST_COSTS,
  CHIP_MAX_LEVEL,
  CREW_MAX_STARS,
  CREW_SYNTH_SHARDS_R,
  CREW_SYNTH_SHARDS_SR,
  CREW_SYNTH_SHARDS_SSR,
  FREE_FINISH_THRESHOLD_SEC,
  STAR_CORES_REQ,
  STAR_PROMO_BADGES,
  STAR_XENO_GENES,
  VIP_MAX_RANK,
  VIP_RANK_BEACONS,
  VIP_RANK_STAR_CORES,
  VIP_RANK_TITLES,
  VIP_RANK_TITLES_EN,
  VIP_RANK_XENO_GENES,
} from "./catalog";
import type {
  ActiveRealm,
  BuildJobState,
  BunkerMaterialsState,
  ChipDef,
  ChipUpgradeReq,
  CrewStarReq,
  CrewTrainReq,
  Rarity,
  VipBreakthroughReq,
} from "./types";

export const STAR_SHARDS_V2 = [0, 15, 30, 50, 80, 120] as const;
export const CREW_MAX_LEVEL = 60;
export const CREW_LEVEL_CAPS = [0, 20, 30, 40, 50, 55, 60] as const;
export const MAX_BUILD_DURATION_SEC = 57600; // 16h brisk long-term ceiling

export interface LocalBuildJobSave {
  id: string;
  realm: ActiveRealm;
  kind: BuildJobState["kind"];
  targetId: string;
  targetName: string;
  targetLevel: number;
  startedAt: number;
  endsAt: number;
  totalSec: number;
}

export function defaultMaterials(): BunkerMaterialsState {
  return {
    chipDust: 40,
    promoBadges: 0,
    latticeCores: 0,
    computeBeacons: 0,
    hullPlates: 0,
    starCharts: 0,
    colonyPods: 0,
    cryoCrystals: 0,
    xenoGenes: 0,
    antimatterAlloy: 0,
    nebulaCapacitors: 0,
    gaiaCores: 0,
  };
}

/**
 * Idempotently folds retired material buckets into the 5 canonical strategic materials
 * (chipDust, promoBadges=轨道精材, computeBeacons=深空航标, xenoGenes=异星源质, gaiaCores=盖亚源核).
 */
export function foldLegacyMaterials(m: BunkerMaterialsState): BunkerMaterialsState {
  m.chipDust = Math.max(0, m.chipDust || 0);
  m.promoBadges =
    Math.max(0, m.promoBadges || 0) +
    Math.max(0, m.latticeCores || 0) +
    Math.max(0, m.hullPlates || 0) +
    Math.max(0, m.colonyPods || 0);
  m.computeBeacons = Math.max(0, m.computeBeacons || 0) + Math.max(0, m.starCharts || 0);
  m.xenoGenes =
    Math.max(0, m.xenoGenes || 0) +
    Math.max(0, m.cryoCrystals || 0) +
    Math.max(0, m.antimatterAlloy || 0) +
    Math.max(0, m.nebulaCapacitors || 0);
  m.gaiaCores = Math.max(0, m.gaiaCores || 0);
  m.latticeCores = 0;
  m.hullPlates = 0;
  m.colonyPods = 0;
  m.starCharts = 0;
  m.cryoCrystals = 0;
  m.antimatterAlloy = 0;
  m.nebulaCapacitors = 0;
  return m;
}

export interface CrewPassive2Spec {
  label: string;
  labelEn: string;
  buildSpeedPct?: number;
  globalYield?: number;
  critPct?: number;
  offlineHours?: number;
  m1BonusPct?: number;
}

export const CREW_PASSIVE2_MAP: Record<string, CrewPassive2Spec> = {
  wrench_qiang: { label: "工坊与远征耗时 -4%", labelEn: "Foundry & mission time -4%", buildSpeedPct: 4 },
  tea_ju: { label: "全堡产速 +3% · 离线 +1h", labelEn: "Global +3% · Offline +1h", globalYield: 3, offlineHours: 1 },
  drill_zhuang: { label: "工坊与远征耗时 -5%", labelEn: "Foundry & mission time -5%", buildSpeedPct: 5 },
  code_xiaoma: { label: "M1 敲码产速 +12%", labelEn: "M1 live coding +12%", m1BonusPct: 12 },
  model_broker: { label: "M1 敲码产速 +15%", labelEn: "M1 live coding +15%", m1BonusPct: 15 },
  cryo_chen: { label: "收菜暴击率 +4%", labelEn: "Collect crit +4%", critPct: 4 },
  alch_laoma: { label: "全堡全局产速 +5%", labelEn: "Global yield +5%", globalYield: 5 },
  vault_guard: { label: "全堡全局产速 +6%", labelEn: "Global yield +6%", globalYield: 6 },
  tensor_sage: { label: "收菜暴击率 +5% · 产速 +4%", labelEn: "Crit +5% · Global +4%", critPct: 5, globalYield: 4 },
  dyson_chief: { label: "全文明离线蓄能 +2h", labelEn: "All realms offline +2h", offlineHours: 2 },
  star_admiral: { label: "全文明四基地产速 +5%", labelEn: "All 4 realms yield +5%", globalYield: 5 },
  photon_rider: { label: "工坊与远征耗时 -5%", labelEn: "Foundry & mission time -5%", buildSpeedPct: 5 },
  antimatter_smith: { label: "全堡产速 +6% · 工坊远征 -3%", labelEn: "Global +6% · Ops -3%", globalYield: 6, buildSpeedPct: 3 },
  warp_pilot: { label: "全堡全局产速 +7%", labelEn: "Global yield +7%", globalYield: 7 },
  string_weaver: { label: "全堡全局产速 +8%", labelEn: "Global yield +8%", globalYield: 8 },
  singularity_king: { label: "工坊远征 -6% & 全堡产速 +8%", labelEn: "Ops -6% & Global +8%", buildSpeedPct: 6, globalYield: 8 },
};

const CREW_STAR_GRADES = ["C", "B", "A", "S", "SS", "SSS", "EX"] as const;

export function crewSynthShards(rarity: Rarity): number {
  if (rarity === "SSR") return CREW_SYNTH_SHARDS_SSR;
  if (rarity === "SR") return CREW_SYNTH_SHARDS_SR;
  return CREW_SYNTH_SHARDS_R;
}

export function crewEffectiveRarity(base: Rarity, stars: number): string {
  if (stars < 5) return base;
  if (base === "R") return "SR";
  if (base === "SR") return "SSR";
  return "UR";
}

export function crewGradeForStars(stars: number): string {
  const s = Math.max(0, Math.min(CREW_STAR_GRADES.length - 1, Math.trunc(stars)));
  return CREW_STAR_GRADES[s];
}

export function crewNextStarReq(stars: number): CrewStarReq | null {
  if (stars < 1 || stars >= CREW_MAX_STARS) return null;
  return {
    shards: STAR_SHARDS_V2[stars],
    promoBadges: STAR_PROMO_BADGES[stars],
    xenoGenes: STAR_XENO_GENES[stars],
    starCores: STAR_CORES_REQ[stars],
  };
}

export function crewLevelCap(stars: number): number {
  const s = Math.max(1, Math.min(CREW_MAX_STARS, Math.trunc(stars || 1)));
  return CREW_LEVEL_CAPS[s] ?? CREW_MAX_LEVEL;
}

export function crewLevelMult(level: number): number {
  const lv = Math.max(1, Math.min(CREW_MAX_LEVEL, Math.trunc(level || 1)));
  return 1 + (lv - 1) * 0.02 + Math.floor(lv / 10) * 0.06;
}

export function crewNextTrainReq(level: number, stars: number): CrewTrainReq | null {
  const lv = Math.max(1, Math.min(CREW_MAX_LEVEL, Math.trunc(level || 1)));
  const capLv = crewLevelCap(stars);
  if (lv >= capLv || lv >= CREW_MAX_LEVEL) return null;
  const targetLevel = lv + 1;
  const points = Math.round(35 * Math.pow(1.075, lv - 1));
  const starDust = lv >= 30 && lv < 40 ? 25 + (lv - 30) * 8 : 0;
  const orbitAlloy = lv >= 40 && lv < 50 ? 35 + (lv - 40) * 10 : 0;
  const helium3 = lv >= 50 ? 40 + (lv - 50) * 12 : 0;
  const isMilestone = targetLevel % 10 === 0;
  return {
    targetLevel,
    points,
    ...(starDust > 0 ? { starDust } : {}),
    ...(orbitAlloy > 0 ? { orbitAlloy } : {}),
    ...(helium3 > 0 ? { helium3 } : {}),
    isMilestone,
    nextGainPct: isMilestone ? 8 : 2,
  };
}

export function chipSubStatsForDef(def: ChipDef) {
  if (def.setId === "cryo") {
    return {
      sub1Label: "Lv.5 副词条：暴击率 +3%",
      sub1LabelEn: "Lv.5 Sub: Crit +3%",
      sub2Label: "Lv.10 副词条：全堡产速 +5%",
      sub2LabelEn: "Lv.10 Sub: Global +5%",
      sub1FloorPct: 0,
      sub1BuildPct: 0,
      sub1CritPct: 3,
      sub2GlobalPct: 5,
      sub2ResPct: 0,
      sub2OfflineH: 0,
    };
  }
  if (def.setId === "slacker") {
    return {
      sub1Label: "Lv.5 副词条：工坊与远征耗时 -3%",
      sub1LabelEn: "Lv.5 Sub: Foundry & mission time -3%",
      sub2Label: "Lv.10 副词条：离线蓄能 +2h",
      sub2LabelEn: "Lv.10 Sub: Offline +2h",
      sub1FloorPct: 0,
      sub1BuildPct: 3,
      sub1CritPct: 0,
      sub2GlobalPct: 0,
      sub2ResPct: 0,
      sub2OfflineH: 2.0,
    };
  }
  return {
    sub1Label: "Lv.5 副词条：本层产速 +8%",
    sub1LabelEn: "Lv.5 Sub: Floor +8%",
    sub2Label: "Lv.10 副词条：小马共鸣 +6%",
    sub2LabelEn: "Lv.10 Sub: Crew sync +6%",
    sub1FloorPct: 8,
    sub1BuildPct: 0,
    sub1CritPct: 0,
    sub2GlobalPct: 0,
    sub2ResPct: 6,
    sub2OfflineH: 0,
  };
}

export function chipGradeV2(rarity: Rarity, level: number): string {
  if (level >= CHIP_MAX_LEVEL) return "UR";
  if (level >= 12) return "SSS";
  if (level >= 10) return "SS";
  if (level >= 5) return "S";
  if (level >= 3 || rarity === "SSR") return "A";
  if (rarity === "SR") return "B";
  return "C";
}

export function chipDismantleDust(rarity: Rarity): number {
  return CHIP_DISMANTLE_DUST[rarity] ?? 15;
}

export function chipNextUpgradeReq(level: number): ChipUpgradeReq | null {
  if (level < 1 || level >= CHIP_MAX_LEVEL) return null;
  const req: ChipUpgradeReq = {
    dust: CHIP_DUST_COSTS[level] ?? 30,
    duplicates: 0,
    latticeCores: 0,
    cryoCrystals: 0,
    starCores: 0,
    isBreakthrough: false,
  };
  if (level === 4) {
    req.duplicates = 1;
    req.latticeCores = 2;
    req.isBreakthrough = true;
    req.targetTierTag = "S 突破 · 解锁副词条 1";
  } else if (level === 9) {
    req.duplicates = 2;
    req.latticeCores = 6;
    req.isBreakthrough = true;
    req.targetTierTag = "SS 突破 · 解锁副词条 2";
  } else if (level === 14) {
    req.duplicates = 3;
    req.cryoCrystals = 120;
    req.starCores = 1;
    req.isBreakthrough = true;
    req.targetTierTag = "UR 传奇重铸 · 全堡跨层光环";
  }
  return req;
}

export function chipScaleV2(level: number): number {
  const lv = Math.max(1, Math.min(CHIP_MAX_LEVEL, Math.trunc(level)));
  let base = 1.0 + (lv - 1) * 0.11;
  if (lv >= 5) base += 0.08;
  if (lv >= 10) base += 0.12;
  if (lv >= 15) base += 0.25;
  return Number(base.toFixed(2));
}

export function vipCombatLevelCap(rank: number): number {
  const r = Math.max(0, Math.min(VIP_MAX_RANK, Math.trunc(rank)));
  return (r + 1) * 10;
}

export function vipCombatLevelFromXp(xp: number, rank: number): {
  level: number;
  curXp: number;
  nextXp: number;
  atRankCap: boolean;
} {
  const capLv = vipCombatLevelCap(rank);
  let lv = 1;
  let rem = Math.max(0, Math.trunc(xp));
  while (lv < capLv) {
    const need = 40 + (lv - 1) * 18;
    if (rem < need) {
      return { level: lv, curXp: rem, nextXp: need, atRankCap: false };
    }
    rem -= need;
    lv += 1;
  }
  const needCap = 40 + (capLv - 1) * 18;
  return {
    level: capLv,
    curXp: Math.min(rem, needCap),
    nextXp: needCap,
    atRankCap: rank < VIP_MAX_RANK,
  };
}

export function vipRankTitle(rank: number): { zh: string; en: string } {
  const r = Math.max(0, Math.min(VIP_MAX_RANK, Math.trunc(rank)));
  return { zh: VIP_RANK_TITLES[r], en: VIP_RANK_TITLES_EN[r] };
}

export function vipBreakthroughReq(rank: number): VipBreakthroughReq | null {
  if (rank < 0 || rank >= VIP_MAX_RANK) return null;
  const next = vipRankTitle(rank + 1);
  return {
    computeBeacons: VIP_RANK_BEACONS[rank],
    xenoGenes: VIP_RANK_XENO_GENES[rank],
    starCores: VIP_RANK_STAR_CORES[rank],
    nextRankTitle: next.zh,
    nextRankTitleEn: next.en,
  };
}

export function applyBuildSpeedDiscount(rawSec: number, speedPct: number): number {
  if (rawSec <= 30) return Math.max(30, rawSec);
  const eff = Math.round(rawSec * (1 - Math.min(30, Math.max(0, speedPct)) / 100));
  return Math.max(30, Math.min(MAX_BUILD_DURATION_SEC, eff));
}

export function bunkerFloorBuildDurationSec(_floorIdx: number, _targetLevel: number, _isUnlock: boolean, _speedPct: number): number {
  return 0;
}

export function bunkerTechBuildDurationSec(_targetLevel: number, _speedPct: number): number {
  return 0;
}

export function starshipBuildDurationSec(_bayRank: number, _targetLevel: number, _isUnlock: boolean, _speedPct: number): number {
  return 0;
}

export function starshipSystemBuildDurationSec(_targetLevel: number, _speedPct: number): number {
  return 0;
}

export function stationBuildDurationSec(_bayRank: number, _targetLevel: number, _isUnlock: boolean, _speedPct: number): number {
  return 0;
}

export function stationResearchBuildDurationSec(_targetLevel: number, _speedPct: number): number {
  return 0;
}

export function colonyBuildDurationSec(_bayRank: number, _targetLevel: number, _isUnlock: boolean, _speedPct: number): number {
  return 0;
}

export function colonyDirectiveBuildDurationSec(_targetLevel: number, _speedPct: number): number {
  return 0;
}

export function toBuildJobView(j: LocalBuildJobSave, nowMs: number): BuildJobState {
  const remMs = Math.max(0, j.endsAt - nowMs);
  const remSec = Math.ceil(remMs / 1000);
  const totalSec = Math.max(1, j.totalSec);
  const pct = remSec === 0 ? 100 : Math.min(100, Math.round((Math.max(0, totalSec - remSec) / totalSec) * 100));
  return {
    id: j.id,
    realm: j.realm,
    kind: j.kind,
    targetId: j.targetId,
    targetName: j.targetName,
    targetLevel: j.targetLevel,
    startedAt: j.startedAt,
    endsAt: j.endsAt,
    totalSec,
    remainingSec: remSec,
    progressPct: pct,
    freeFinish: remSec > 0 && remSec <= FREE_FINISH_THRESHOLD_SEC,
    ready: remSec === 0,
  };
}

export function fmtCompactDuration(sec: number, isEn = false): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (isEn) {
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return r > 0 && m < 10 ? `${m}m ${r}s` : `${m}m`;
    return `${r}s`;
  }
  if (h > 0) return m > 0 ? `${h}时${m}分` : `${h}小时`;
  if (m > 0) return r > 0 && m < 10 ? `${m}分${r}秒` : `${m}分钟`;
  return `${r}秒`;
}
