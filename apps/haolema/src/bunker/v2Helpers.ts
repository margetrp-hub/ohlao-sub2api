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
  Rarity,
  VipBreakthroughReq,
} from "./types";

export const STAR_SHARDS_V2 = [0, 15, 30, 50, 80, 120] as const;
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
  wrench_qiang: { label: "全堡施工耗时 -4%", labelEn: "Bunker build time -4%", buildSpeedPct: 4 },
  tea_ju: { label: "全堡产速 +3% · 离线 +1h", labelEn: "Global +3% · Offline +1h", globalYield: 3, offlineHours: 1 },
  drill_zhuang: { label: "全堡施工耗时 -5%", labelEn: "Bunker build time -5%", buildSpeedPct: 5 },
  code_xiaoma: { label: "M1 敲码产速 +12%", labelEn: "M1 live coding +12%", m1BonusPct: 12 },
  model_broker: { label: "M1 敲码产速 +15%", labelEn: "M1 live coding +15%", m1BonusPct: 15 },
  cryo_chen: { label: "收菜暴击率 +4%", labelEn: "Collect crit +4%", critPct: 4 },
  alch_laoma: { label: "全堡全局产速 +5%", labelEn: "Global yield +5%", globalYield: 5 },
  vault_guard: { label: "全堡全局产速 +6%", labelEn: "Global yield +6%", globalYield: 6 },
  tensor_sage: { label: "收菜暴击率 +5% · 产速 +4%", labelEn: "Crit +5% · Global +4%", critPct: 5, globalYield: 4 },
  dyson_chief: { label: "全文明离线蓄能 +2h", labelEn: "All realms offline +2h", offlineHours: 2 },
  star_admiral: { label: "全文明四基地产速 +5%", labelEn: "All 4 realms yield +5%", globalYield: 5 },
  photon_rider: { label: "全堡施工耗时 -5%", labelEn: "Build time -5%", buildSpeedPct: 5 },
  antimatter_smith: { label: "全堡产速 +6% · 施工 -3%", labelEn: "Global +6% · Build -3%", globalYield: 6, buildSpeedPct: 3 },
  warp_pilot: { label: "全堡全局产速 +7%", labelEn: "Global yield +7%", globalYield: 7 },
  string_weaver: { label: "全堡全局产速 +8%", labelEn: "Global yield +8%", globalYield: 8 },
  singularity_king: { label: "全文明施工 -6% & 产速 +8%", labelEn: "Build -6% & Global +8%", buildSpeedPct: 6, globalYield: 8 },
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
      sub1Label: "Lv.5 副词条：施工耗时 -3%",
      sub1LabelEn: "Lv.5 Sub: Build time -3%",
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
  return applySpeedDiscount(rawSec, speedPct);
}

function applySpeedDiscount(rawSec: number, speedPct: number): number {
  if (rawSec <= 30) return Math.max(30, rawSec);
  const eff = Math.round(rawSec * (1 - Math.min(30, Math.max(0, speedPct)) / 100));
  return Math.max(30, Math.min(MAX_BUILD_DURATION_SEC, eff));
}

export function bunkerFloorBuildDurationSec(floorIdx: number, targetLevel: number, isUnlock: boolean, speedPct: number): number {
  let raw = 60;
  if (isUnlock) {
    if (floorIdx <= 4) raw = 180;
    else if (floorIdx === 5) raw = 1800;
    else if (floorIdx === 6) raw = 3600;
    else if (floorIdx === 7) raw = 7200;
    else if (floorIdx === 8) raw = 10800;
    else if (floorIdx === 9) raw = 16200;
    else if (floorIdx === 10) raw = 21600;
    else if (floorIdx === 11) raw = 28800;
    else raw = Math.min(43200, 28800 + (floorIdx - 11) * 3600);
  } else {
    const lv = Math.max(2, targetLevel);
    if (floorIdx <= 4 && lv <= 3) raw = 45 * (lv - 1) + floorIdx * 45;
    else if (floorIdx <= 8 && lv <= 6) raw = 900 + floorIdx * 450 + (lv - 2) * 1650;
    else raw = Math.min(43200, 5400 + floorIdx * 900 + (lv - 2) * 2700);
  }
  return applySpeedDiscount(raw, speedPct);
}

export function bunkerTechBuildDurationSec(targetLevel: number, speedPct: number): number {
  const table = [300, 900, 2400, 4800, 9000, 14400, 21600, 27000, 32400, 36000];
  const raw = table[Math.min(table.length - 1, Math.max(0, targetLevel - 1))];
  return applySpeedDiscount(raw, speedPct);
}

export function starshipBuildDurationSec(bayRank: number, targetLevel: number, isUnlock: boolean, speedPct: number): number {
  let raw: number;
  if (isUnlock) {
    const table = [1800, 3600, 5400, 9000, 14400, 21600];
    raw = table[Math.min(table.length - 1, Math.max(0, bayRank))];
  } else {
    raw = Math.min(50400, 2400 + bayRank * 1200 + (Math.max(2, targetLevel) - 2) * 4800);
  }
  return applySpeedDiscount(raw, speedPct);
}

export function starshipSystemBuildDurationSec(targetLevel: number, speedPct: number): number {
  return applySpeedDiscount(Math.min(36000, 1800 + Math.max(0, targetLevel - 1) * 3600), speedPct);
}

export function stationBuildDurationSec(bayRank: number, targetLevel: number, isUnlock: boolean, speedPct: number): number {
  let raw: number;
  if (isUnlock) {
    const table = [2700, 4500, 7200, 10800, 16200, 21600];
    raw = table[Math.min(table.length - 1, Math.max(0, bayRank))];
  } else {
    raw = Math.min(50400, 3600 + bayRank * 1500 + (Math.max(2, targetLevel) - 2) * 5100);
  }
  return applySpeedDiscount(raw, speedPct);
}

export function stationResearchBuildDurationSec(targetLevel: number, speedPct: number): number {
  return applySpeedDiscount(Math.min(36000, 2400 + Math.max(0, targetLevel - 1) * 3600), speedPct);
}

export function colonyBuildDurationSec(bayRank: number, targetLevel: number, isUnlock: boolean, speedPct: number): number {
  let raw: number;
  if (isUnlock) {
    const table = [3600, 5400, 9000, 12600, 18000, 21600];
    raw = table[Math.min(table.length - 1, Math.max(0, bayRank))];
  } else {
    raw = Math.min(50400, 3600 + bayRank * 1800 + (Math.max(2, targetLevel) - 2) * 5400);
  }
  return applySpeedDiscount(raw, speedPct);
}

export function colonyDirectiveBuildDurationSec(targetLevel: number, speedPct: number): number {
  return applySpeedDiscount(Math.min(43200, 3600 + Math.max(0, targetLevel - 1) * 4200), speedPct);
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
