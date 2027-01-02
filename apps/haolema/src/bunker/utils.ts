import { getFloorVisualTier, getVisualTierLabel } from "./BunkerCanvas";
import { floorMilestoneMultiplier } from "./catalog";
import type { ActiveRealm, BunkerAppData, BunkerFloorState, GalaxyPlanetId } from "./types";

export type ActivePanel = "none" | "build" | "crew" | "gacha" | "ranking" | "quests" | "codex";
export type BuildTab = "floors" | "tech" | "alchemy" | "prestige";
export type CrewTab = "roster" | "chips" | "vips" | "expeditions";
export type RankTab = "tokens" | "practice" | "bunker" | "wonder" | "milestones";
export type QuestTab = "daily" | "season" | "achievements";
export type CodexTab = "overclock" | "collection" | "poster";

export type PowerRankTier = "C" | "B" | "A" | "S" | "SS" | "SSS" | "EX";

export interface PowerRankInfo {
  tier: PowerRankTier;
  score: number;
  nextTier: PowerRankTier | null;
  nextScore: number;
  progressPct: number;
  missingScore: number;
}

export interface EmpireStageMilestone {
  id: string;
  stageNum: number;
  code: string;
  nameZh: string;
  nameEn: string;
  realm: "bunker" | "starship" | "station" | "colony";
  accent: "gold" | "cyan" | "emerald" | "amber" | "violet";
  done: boolean;
  progressPct: number;
  summaryZh: string;
  summaryEn: string;
  nextHintZh: string;
  nextHintEn: string;
}

export interface EmpireProgressSummary {
  currentStage: EmpireStageMilestone;
  completedCount: number;
  totalStages: number;
  overallPct: number;
  stages: EmpireStageMilestone[];
}

export interface BunkerCultivationSummary {
  overall: PowerRankInfo;
  pillars: {
    infra: PowerRankInfo & { detailZh: string; detailEn: string };
    crew: PowerRankInfo & { detailZh: string; detailEn: string };
    chips: PowerRankInfo & { detailZh: string; detailEn: string };
    squad: PowerRankInfo & { detailZh: string; detailEn: string };
    empire: PowerRankInfo & { detailZh: string; detailEn: string };
  };
  weakestPillar: "infra" | "crew" | "chips" | "squad" | "empire";
}

export const POWER_RANK_ORDER: readonly PowerRankTier[] = ["C", "B", "A", "S", "SS", "SSS", "EX"];

const OVERALL_THRESHOLDS: ReadonlyArray<{ tier: PowerRankTier; min: number }> = [
  { tier: "C", min: 0 },
  { tier: "B", min: 450 },
  { tier: "A", min: 1050 },
  { tier: "S", min: 1850 },
  { tier: "SS", min: 2750 },
  { tier: "SSS", min: 3750 },
  { tier: "EX", min: 4650 },
];

const PILLAR_THRESHOLDS: ReadonlyArray<{ tier: PowerRankTier; min: number }> = [
  { tier: "C", min: 0 },
  { tier: "B", min: 120 },
  { tier: "A", min: 260 },
  { tier: "S", min: 440 },
  { tier: "SS", min: 640 },
  { tier: "SSS", min: 820 },
  { tier: "EX", min: 950 },
];

function evalRankTrack(score: number, track: ReadonlyArray<{ tier: PowerRankTier; min: number }>): PowerRankInfo {
  const s = Math.max(0, Math.round(score));
  let idx = 0;
  for (let i = track.length - 1; i >= 0; i -= 1) {
    if (s >= track[i].min) {
      idx = i;
      break;
    }
  }
  const cur = track[idx];
  const next = track[idx + 1] ?? null;
  if (!next) {
    return { tier: cur.tier, score: s, nextTier: null, nextScore: cur.min, progressPct: 100, missingScore: 0 };
  }
  const span = Math.max(1, next.min - cur.min);
  const pct = Math.max(0, Math.min(100, Math.round(((s - cur.min) / span) * 100)));
  return {
    tier: cur.tier,
    score: s,
    nextTier: next.tier,
    nextScore: next.min,
    progressPct: pct,
    missingScore: Math.max(0, next.min - s),
  };
}

export function floorRankForLevel(level: number, unlocked: boolean): {
  tier: PowerRankTier;
  nextTier: PowerRankTier | null;
  nextLevel: number | null;
  pct: number;
} {
  if (!unlocked || level <= 0) return { tier: "C", nextTier: "B", nextLevel: 5, pct: 0 };
  if (level >= 30) return { tier: "EX", nextTier: null, nextLevel: null, pct: 100 };
  if (level >= 25) return { tier: "SSS", nextTier: "EX", nextLevel: 30, pct: Math.round(((level - 25) / 5) * 100) };
  if (level >= 20) return { tier: "SS", nextTier: "SSS", nextLevel: 25, pct: Math.round(((level - 20) / 5) * 100) };
  if (level >= 15) return { tier: "S", nextTier: "SS", nextLevel: 20, pct: Math.round(((level - 15) / 5) * 100) };
  if (level >= 10) return { tier: "A", nextTier: "S", nextLevel: 15, pct: Math.round(((level - 10) / 5) * 100) };
  if (level >= 5) return { tier: "B", nextTier: "A", nextLevel: 10, pct: Math.round(((level - 5) / 5) * 100) };
  return { tier: "C", nextTier: "B", nextLevel: 5, pct: Math.round((level / 5) * 100) };
}

export function crewRankForStars(stars: number, owned: boolean): PowerRankTier {
  if (!owned || stars <= 0) return "C";
  if (stars >= 6) return "EX";
  if (stars === 5) return "SSS";
  if (stars === 4) return "SS";
  if (stars === 3) return "S";
  if (stars === 2) return "A";
  return "B";
}

export function chipRankForItem(rarity: "R" | "SR" | "SSR", level: number, owned: boolean): PowerRankTier {
  if (!owned) return "C";
  if (level >= 15) return "EX";
  if (level >= 12) return "SSS";
  if (level >= 10) return "SS";
  if (level >= 5) return "S";
  if (rarity === "SSR") return level >= 4 ? "SSS" : "SS";
  if (rarity === "SR") return level >= 3 ? "S" : "A";
  return level >= 3 ? "B" : "C";
}

export function vipRankForAffinity(affinityLevel: number, combatRank = 0): PowerRankTier {
  if (combatRank >= 4) return "EX";
  if (combatRank >= 3 || affinityLevel >= 10) return "SSS";
  if (combatRank >= 2 || affinityLevel >= 7) return "SS";
  if (combatRank >= 1 || affinityLevel >= 5) return "S";
  if (affinityLevel >= 3) return "A";
  if (affinityLevel >= 1) return "B";
  return "C";
}

export function computeEmpireProgress(data: BunkerAppData): EmpireProgressSummary {
  const b = data.bunker;
  const ship = data.starship;
  const st = data.station;
  const gal = data.galaxy;
  const era = Math.max(1, b.prestige.era || 1);
  const undergroundUnlocked = b.floors.filter((f) => f.unlocked && f.id !== "surface" && f.id !== "m1").length;
  const hullTier = ship?.launched ? Math.max(1, ship.hullTier ?? 1) : 0;
  const shipDecks = ship?.launched ? ship.decks.filter((d) => d.unlocked).length : 0;
  const stationMods = st?.launched ? st.unlockedModuleCount : 0;
  const conquered = gal?.conqueredCount ?? 0;
  const totalPlanets = gal?.totalPlanets ?? 6;
  const p6Conquered = Boolean(gal?.planets.find((p) => p.id === "p6_gaia")?.conquered);
  const awakenedCrew = b.crew.filter((c) => c.owned && c.stars >= 6).length;
  const urChips = b.chips.filter((c) => c.owned && c.level >= 15).length;

  const s1Done = undergroundUnlocked >= 6 || Boolean(ship?.launched) || era >= 2;
  const s1Pct = s1Done ? 100 : Math.min(99, Math.round((undergroundUnlocked / 6) * 100));

  const s2Done = era >= 2;
  const s2Pct = s2Done
    ? 100
    : Math.min(
        99,
        Math.round(
          (Math.min(10, undergroundUnlocked) / 10) * 60 +
            Math.min(1, b.prestige.curTotalUndergroundLevel / Math.max(1, b.prestige.reqTotalUndergroundLevel)) * 40,
        ),
      );

  const s3Done = Boolean(ship?.launched) && (hullTier >= 2 || shipDecks >= 5 || Boolean(st?.launched));
  const s3Pct = s3Done
    ? 100
    : !ship?.launched
      ? Math.min(50, Math.round((undergroundUnlocked / 6) * 50))
      : Math.min(99, 50 + Math.round((shipDecks / 6) * 50));

  const s4Done = Boolean(st?.launched) && (stationMods >= 4 || conquered >= 1);
  const s4Pct = s4Done
    ? 100
    : !st?.launched
      ? ship?.launched
        ? 30
        : 0
      : Math.min(99, 35 + Math.round((stationMods / 4) * 65));

  const s5Done = conquered >= 3 && hullTier >= 3;
  const s5Pct = s5Done
    ? 100
    : Math.min(99, Math.round((Math.min(3, conquered) / 3) * 70 + (Math.min(3, hullTier) / 3) * 30));

  const s6Done = p6Conquered && (hullTier >= 4 || era >= 4);
  const s6Pct = s6Done
    ? 100
    : Math.min(
        99,
        Math.round(
          (Math.min(totalPlanets, conquered) / Math.max(1, totalPlanets)) * 55 +
            (Math.min(4, hullTier) / 4) * 20 +
            (Math.min(4, era) / 4) * 15 +
            (Math.min(2, awakenedCrew + urChips) / 2) * 10,
        ),
      );

  const stages: EmpireStageMilestone[] = [
    {
      id: "stage_1_bunker",
      stageNum: 1,
      code: "I",
      nameZh: "地堡初建",
      nameEn: "Bunker Genesis",
      realm: "bunker",
      accent: "gold",
      done: s1Done,
      progressPct: s1Pct,
      summaryZh: `地下 ${undergroundUnlocked}/6 层 · ${b.deepestCode}`,
      summaryEn: `Depth ${undergroundUnlocked}/6 · ${b.deepestCode}`,
      nextHintZh: "开挖至 B6 炼丹房，激活星舰干船坞",
      nextHintEn: "Dig down to B6 Alchemy to prep Starship",
    },
    {
      id: "stage_2_ascend",
      stageNum: 2,
      code: "II",
      nameZh: "地心飞升",
      nameEn: "Era Ascension",
      realm: "bunker",
      accent: "gold",
      done: s2Done,
      progressPct: s2Pct,
      summaryZh: `纪元 ${era} · 地下 ${undergroundUnlocked}/15 层`,
      summaryEn: `Era ${era} · ${undergroundUnlocked}/15 Strata`,
      nextHintZh: "达成首次纪元飞升，解锁 B11~B15 深层与地表进化",
      nextHintEn: "Complete Era II Ascension to unlock B11–B15",
    },
    {
      id: "stage_3_starship",
      stageNum: 3,
      code: "III",
      nameZh: "星舰启航",
      nameEn: "Starship Fleet",
      realm: "starship",
      accent: "cyan",
      done: s3Done,
      progressPct: s3Pct,
      summaryZh: ship?.launched ? `T${hullTier} 舰体 · ${shipDecks}/6 舱 · ${ship.seatedCount}/6 席` : "尚未点火启航",
      summaryEn: ship?.launched ? `Tier ${hullTier} · ${shipDecks}/6 Decks` : "In Drydock",
      nextHintZh: ship?.launched ? "扩建星舰舱室并晋升二阶探索舰" : "前往星舰基地点火启航 OH-STARSHIP",
      nextHintEn: ship?.launched ? "Expand decks & ascend to Hull Tier II" : "Launch OH-STARSHIP 01",
    },
    {
      id: "stage_4_station",
      stageNum: 4,
      code: "IV",
      nameZh: "轨道工坊",
      nameEn: "Orbital Hub",
      realm: "station",
      accent: "emerald",
      done: s4Done,
      progressPct: s4Pct,
      summaryZh: st?.launched ? `${stationMods}/6 环模块 · 测绘 ${st.colonyReadinessPct}%` : "待合拢星环",
      summaryEn: st?.launched ? `${stationMods}/6 Modules · Survey ${st.colonyReadinessPct}%` : "Not Built",
      nextHintZh: st?.launched ? "启用 4 座轨道模块并启动工坊锻造精材" : "攒齐晶圆启动资本，合拢太空站星环",
      nextHintEn: st?.launched ? "Unlock 4 modules & run Foundry" : "Build OH-STATION 01",
    },
    {
      id: "stage_5_galaxy",
      stageNum: 5,
      code: "V",
      nameZh: "星域开拓",
      nameEn: "Star Conquest",
      realm: "colony",
      accent: "amber",
      done: s5Done,
      progressPct: s5Pct,
      summaryZh: `已占 ${conquered}/${totalPlanets} 星 · T${Math.max(1, hullTier)} 舰体`,
      summaryEn: `${conquered}/${totalPlanets} Planets · Hull T${Math.max(1, hullTier)}`,
      nextHintZh: "攻占 3 颗异星并升至三阶指挥舰，拉满 7×5 城建共鸣",
      nextHintEn: "Conquer 3 planets & reach Hull Tier III",
    },
    {
      id: "stage_6_singularity",
      stageNum: 6,
      code: "VI",
      nameZh: "奇点霸主",
      nameEn: "Singularity Apex",
      realm: "colony",
      accent: "violet",
      done: s6Done,
      progressPct: s6Pct,
      summaryZh: p6Conquered
        ? `P6 盖亚已占 · 纪元 ${era} · 觉醒 ${awakenedCrew} / UR ${urChips}`
        : `目标 P6 盖亚母星 (${conquered}/${totalPlanets}) · 纪元 ${era}`,
      summaryEn: p6Conquered
        ? `P6 Gaia Secured · Era ${era} · EX ${awakenedCrew} / UR ${urChips}`
        : `Target P6 Gaia (${conquered}/${totalPlanets}) · Era ${era}`,
      nextHintZh: p6Conquered ? "O6 盖亚熔核永动 + 冲刺全员 6★ EX 与全套 UR 芯片" : "晋升四阶星际方舟，远征占领终极 P6 盖亚母星",
      nextHintEn: p6Conquered ? "Run O6 Gaia Singularity + max EX Crew & UR Chips" : "Ascend to Hull IV & conquer P6 Gaia",
    },
  ];

  const completedCount = stages.filter((s) => s.done).length;
  const firstIncomplete = stages.find((s) => !s.done);
  const currentStage = firstIncomplete ?? stages[stages.length - 1];
  const overallPct = Math.round(stages.reduce((acc, s) => acc + s.progressPct, 0) / stages.length);

  return {
    currentStage,
    completedCount,
    totalStages: stages.length,
    overallPct,
    stages,
  };
}

export function computeBunkerCultivationSummary(data: BunkerAppData): BunkerCultivationSummary {
  const b = data.bunker;
  const unlockedFloors = b.floors.filter((f) => f.unlocked && f.id !== "surface");
  const totalFloorLv = unlockedFloors.reduce((s, f) => s + f.level, 0);
  const techLv = b.tech.reduce((s, tc) => s + tc.level, 0);
  const techMax = Math.max(1, b.tech.reduce((s, tc) => s + tc.maxLevel, 0));
  const era = Math.max(1, b.prestige.era || 1);
  const infraScore = Math.min(
    1000,
    unlockedFloors.length * 16 + totalFloorLv * 1.45 + (era - 1) * 90 + techLv * 3.2 + (b.coreOverdrive?.rank ?? 0) * 5,
  );

  const ownedCrew = b.crew.filter((c) => c.owned);
  const totalStars = ownedCrew.reduce((s, c) => s + c.stars, 0);
  const totalCrewLevels = ownedCrew.reduce((s, c) => s + Math.max(0, (c.level ?? 1) - 1), 0);
  const awakenedCount = ownedCrew.filter((c) => c.stars >= 6).length;
  const activeSyns = b.synergies.filter((s) => s.active).length;
  const crewScore = Math.min(
    1000,
    ownedCrew.length * 18 + totalStars * 9 + totalCrewLevels * 1.6 + awakenedCount * 35 + activeSyns * 38,
  );

  const ownedChips = b.chips.filter((c) => c.owned);
  const chipLvSum = ownedChips.reduce((s, c) => s + c.level, 0);
  const urCount = ownedChips.filter((c) => c.level >= 15).length;
  const equippedSlots = unlockedFloors.reduce((s, f) => s + f.equippedChipIds.length, 0);
  const activeSetTiers = b.chipSets.reduce((s, cs) => s + (cs.tier4Active ? 2 : cs.tier2Active ? 1 : 0), 0);
  const chipScore = Math.min(
    1000,
    ownedChips.length * 18 + chipLvSum * 6.5 + urCount * 32 + equippedSlots * 10 + activeSetTiers * 48,
  );

  const totalAff = b.vips.reduce((s, v) => s + v.affinityLevel, 0);
  const totalVipRank = b.vips.reduce((s, v) => s + (v.rank ?? 0), 0);
  const relicLv = b.prestige.relics.reduce((s, r) => s + r.level, 0);
  const squadScore = Math.min(
    1000,
    totalAff * 6.5 + totalVipRank * 26 + (b.advisorVipId ? 65 : 0) + relicLv * 4.5 + b.alchemy.discoveredCount * 14 + (b.activeModels?.length ?? 0) * 20,
  );

  const ship = data.starship;
  const st = data.station;
  const gal = data.galaxy;
  const shipLv = ship?.launched ? ship.decks.reduce((s, d) => s + (d.unlocked ? d.level : 0), 0) : 0;
  const shipHull = ship?.launched ? Math.max(1, ship.hullTier ?? 1) : 0;
  const stLv = st?.launched ? st.modules.reduce((s, m) => s + (m.unlocked ? m.level : 0), 0) : 0;
  const conquered = gal?.conqueredCount ?? 0;
  const planetBlds = gal ? gal.planets.reduce((s, p) => s + (p.conquered ? p.placements.length : 0), 0) : 0;
  const empireScore = Math.min(
    1000,
    (ship?.launched ? 90 : 0) +
      Math.max(0, shipHull - 1) * 85 +
      shipLv * 3.5 +
      (st?.launched ? 90 : 0) +
      stLv * 3.5 +
      conquered * 65 +
      planetBlds * 5,
  );

  const infra = {
    ...evalRankTrack(infraScore, PILLAR_THRESHOLDS),
    detailZh: `纪元 ${era} · ${b.deepestCode} · 科技 ${techLv}/${techMax}`,
    detailEn: `Era ${era} · ${b.deepestCode} · Tech ${techLv}/${techMax}`,
  };
  const crew = {
    ...evalRankTrack(crewScore, PILLAR_THRESHOLDS),
    detailZh: `${ownedCrew.length}/${b.crew.length} 员 · 特训 +${totalCrewLevels} · ${activeSyns} 羁绊`,
    detailEn: `${ownedCrew.length}/${b.crew.length} Crew · Lv +${totalCrewLevels} · ${activeSyns} Bonds`,
  };
  const chips = {
    ...evalRankTrack(chipScore, PILLAR_THRESHOLDS),
    detailZh: `${equippedSlots} 槽 · UR ${urCount} · ${b.chipSets.filter((c) => c.tier2Active).length} 套装`,
    detailEn: `${equippedSlots} Slotted · ${urCount} UR · ${b.chipSets.filter((c) => c.tier2Active).length} Sets`,
  };
  const squad = {
    ...evalRankTrack(squadScore, PILLAR_THRESHOLDS),
    detailZh: `羁绊 ${totalAff} · 阶位 +${totalVipRank} · 圣物 ${relicLv}`,
    detailEn: `Bond ${totalAff} · Rank +${totalVipRank} · Relics ${relicLv}`,
  };
  const empire = {
    ...evalRankTrack(empireScore, PILLAR_THRESHOLDS),
    detailZh: ship?.launched
      ? `T${shipHull} 舰 · 站 ${st?.launched ? `${st.unlockedModuleCount}/6` : "待建"} · ${conquered}/${gal?.totalPlanets ?? 6} 星`
      : "尚未开启星舰与轨道基地",
    detailEn: ship?.launched
      ? `Hull T${shipHull} · Stn ${st?.launched ? `${st.unlockedModuleCount}/6` : "0/6"} · ${conquered}/${gal?.totalPlanets ?? 6} Pln`
      : "Space Realms Locked",
  };

  const overall = evalRankTrack(infraScore + crewScore + chipScore + squadScore + empireScore, OVERALL_THRESHOLDS);
  const pairs: Array<["infra" | "crew" | "chips" | "squad" | "empire", number]> = [
    ["infra", infraScore],
    ["crew", crewScore],
    ["chips", chipScore],
    ["squad", squadScore],
    ["empire", empireScore],
  ];
  pairs.sort((a, bPair) => a[1] - bPair[1]);

  return { overall, pillars: { infra, crew, chips, squad, empire }, weakestPillar: pairs[0][0] };
}

export interface BunkerNativeHostProps {
  nativeEmbedded?: boolean;
  assetBase?: string;
  skipDocumentTitle?: boolean;
  theme?: "light" | "dark";
  locale?: "zh-CN" | "en";
  onBalanceUpdated?: () => void;
  onNavigate?: (path: string) => void;
}

export interface BunkerRulesResolved {
  bossPokeHits: number;
  practicePassScore: number;
  stressMaxScore: number;
  vipMaxBatchInvite: number;
  siteMilestoneB5Points: number;
  siteMilestoneB10Points: number;
  siteMilestoneAscendPoints: number;
  siteMilestoneAlchemyPoints: number;
}

export interface TutorialStep {
  title: string;
  body: string;
  tip: string;
  target?: string;
  position: "top" | "bottom";
}

export const TUTORIAL_KEY = "oh_haolema_tutorial_v1";

export const MODE_LABELS: Record<string, string> = {
  "sub2api-embedded": "站内实时",
  sub2api: "站内实时",
  newapi: "网关实时",
  demo: "演示模式",
};

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: "欢迎入驻 3A 算力地堡",
    body: "你是本座地下算力地堡的总控堡主！地堡 24 小时自动挂机产出词元币，用于向下开挖 B1 到 B15、研发科技、打造星舰与太空站。游戏词元币与真实网关钱包严格隔离，放心畅玩。",
    tip: "支持滚轮/拖拽逛楼层，手机端支持单指滑动与双指缩放。",
    position: "bottom",
  },
  {
    title: "先收第一桶离线产出",
    body: "地堡哪怕离线也会持续蓄能（升级科技与星核圣物最高可扩至 48 小时）。点击右上角高亮的「收取」按钮，立刻把已蓄积的词元币收入囊中！",
    tip: "点击场景里冒出的冰红茶、液冷泄压、撸橘猫或矿脉气泡，也能随时领额外词元币。",
    target: "[data-collect-idle]",
    position: "top",
  },
  {
    title: "即时建设、5 级跃迁与纪元飞升",
    body: "点击下方高亮的「建设」即可零等待开挖新楼层与研发科技。楼层每升 5 级触发外观与产速质变；集齐前置条件即可飞升新纪元，解锁更深地层与地表建筑进化！",
    tip: "直接点击画面里的任意楼层，也能呼出右侧快捷卡片一键升级与插装芯片。",
    target: '[data-dock="build"]',
    position: "bottom",
  },
  {
    title: "小马 Lv.60 特训、芯片 UR 与天团位阶",
    body: "点击下方「养成」可查看 C→EX 战力评级：直接用词元币及四基地货币特训小马（Lv.1~60）、碎片合成并晋升 6★ EX 觉醒、分解多余芯片换粉尘突破至 Lv.15 UR，还能靠真实调用模型累积 AI 天团实战经验。",
    tip: "点击顶部材料胶囊或缺料标签可一键直达产出基地；B3 扭蛋机限定使用扭蛋币，10 抽保底 SR、30 抽保底 SSR。",
    target: '[data-dock="crew"]',
    position: "bottom",
  },
  {
    title: "多基地一键巡收与算力加速池",
    body: "启航星舰（星尘）、建造太空站（轨道晶圆与工坊制造）与开拓星域星球（氦-3 与 7×5 城建）后，顶栏支持「全域巡收」一键收齐四基地；日常 Sub2API 调用 Token 攒出的算力加速池可一键加速工坊锻造、航线与远征！",
    tip: "按快捷键 1~6 可秒开各面板，按 [ / ] 可在四大基地之间快速曲率切换。",
    target: '[data-dock="quests"]',
    position: "bottom",
  },
];

export function fmtTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}时${String(m).padStart(2, "0")}分`;
  return `${m}分${String(r).padStart(2, "0")}秒`;
}

export function previewFloorUpgrade(f: BunkerFloorState): {
  deltaYield: number;
  nextMult: number;
  hitsMilestone: boolean;
  nextVisualLabel: string;
} {
  const curLv = Math.max(1, f.level);
  const nextLv = curLv + 1;
  const curMult = f.milestoneMult ?? floorMilestoneMultiplier(curLv);
  const nextMult = floorMilestoneMultiplier(nextLv);
  const hitsMilestone = nextMult > curMult;
  const curBase = curLv * f.yieldPerLevel * curMult;
  const nextBase = nextLv * f.yieldPerLevel * nextMult;
  const bonusRatio = curBase > 0 ? Math.max(1, f.effectiveYield / curBase) : 1;
  const nextEff = Math.max(f.effectiveYield + 1, Math.round(nextBase * bonusRatio));
  const curTier = getFloorVisualTier(f.id, curLv);
  const nextTier = getFloorVisualTier(f.id, nextLv);
  const nextVisualLabel = nextTier > curTier && f.id !== "surface" ? getVisualTierLabel(nextTier) : "";
  return { deltaYield: nextEff - f.effectiveYield, nextMult, hitsMilestone, nextVisualLabel };
}

export function getQuestClaimCounts(data: BunkerAppData): {
  daily: number;
  season: number;
  achievements: number;
  total: number;
} {
  const b = data.bunker;
  const daily = data.quests.find((q) => q.key === "checkin")?.done ? 0 : 1;
  const season = b.season.rewards.filter((r) => r.claimable && !r.claimed).length;
  const achievements = b.achievements.list.filter((a) => a.claimable && !a.claimed).length;
  return { daily, season, achievements, total: daily + season + achievements };
}

export interface NextGoal {
  kind: "dig" | "upgrade" | "recruit" | "tech";
  labelZh: string;
  labelEn: string;
  cost: number;
  /** 还差多少积分（已把待收取产出算进可用余额） */
  missing: number;
  /** 按当前时产估算还需分钟数；可立即达成或无产出时为 0/null */
  etaMinutes: number | null;
  panel: ActivePanel;
}

/**
 * 下一目标：开挖/升级/招募/科技里离玩家最近的一个（差额最小优先，
 * 已可负担的排最前）。给 HUD 目标条用，让玩家随时知道下一步差多少、约多久。
 */
export function computeNextGoal(data: BunkerAppData): NextGoal | null {
  const b = data.bunker;
  const available = data.points + Math.max(0, b.pendingCollect ?? 0);
  const candidates: Array<Omit<NextGoal, "missing" | "etaMinutes">> = [];
  const era = b.prestige?.era ?? 1;
  const nextLocked = b.floors.find((f) => !f.unlocked && !f.eraLocked && !f.activeJob && (f.minEra ?? 1) <= era);
  if (nextLocked) {
    candidates.push({
      kind: "dig",
      labelZh: `开挖 ${nextLocked.code} ${nextLocked.name}`,
      labelEn: `Dig ${nextLocked.code} ${nextLocked.name}`,
      cost: nextLocked.discountedUnlockCost,
      panel: "build",
    });
  }
  for (const f of b.floors) {
    if (f.unlocked && !f.activeJob && f.nextUpgradeCost !== null && f.level < f.maxLevel) {
      candidates.push({
        kind: "upgrade",
        labelZh: `升级 ${f.code} 至 Lv.${f.level + 1}`,
        labelEn: `Upgrade ${f.code} to Lv.${f.level + 1}`,
        cost: f.nextUpgradeCost,
        panel: "build",
      });
    }
  }
  for (const c of b.crew) {
    if (!c.owned && c.recruitCost > 0) {
      candidates.push({
        kind: "recruit",
        labelZh: `招募 ${c.name}`,
        labelEn: `Recruit ${c.name}`,
        cost: c.recruitCost,
        panel: "crew",
      });
    }
  }
  for (const tc of b.tech) {
    if (!tc.activeJob && tc.nextCost !== null) {
      candidates.push({
        kind: "tech",
        labelZh: `研发 ${tc.name} Lv.${tc.level + 1}`,
        labelEn: `Research ${tc.name} Lv.${tc.level + 1}`,
        cost: tc.nextCost,
        panel: "build",
      });
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((x, y) => Math.max(0, x.cost - available) - Math.max(0, y.cost - available) || x.cost - y.cost);
  const best = candidates[0];
  const missing = Math.max(0, best.cost - available);
  const hourly = Math.max(0, b.hourlyYield ?? 0);
  const etaMinutes = missing === 0 ? 0 : hourly > 0 ? Math.ceil((missing / hourly) * 60) : null;
  return { ...best, missing, etaMinutes };
}

export const PINNED_GOAL_KEY = "oh_haolema_pinned_goal_v1";
export const GOAL_COLLAPSED_KEY = "oh_haolema_goal_collapsed_v1";

export interface GoalRequirement {
  id: string;
  labelZh: string;
  labelEn: string;
  current: number;
  target: number;
  done: boolean;
  matKey?: string;
}

export interface TrackableGoal {
  id: string;
  categoryZh: string;
  categoryEn: string;
  titleZh: string;
  titleEn: string;
  progressPct: number;
  ready: boolean;
  accent: "gold" | "cyan" | "emerald" | "amber" | "violet";
  actionRealm: ActiveRealm;
  actionPanel?: ActivePanel;
  actionSubTab?: string;
  actionPlanetId?: GalaxyPlanetId;
  actionLabelZh: string;
  actionLabelEn: string;
  requirements: GoalRequirement[];
}

function finalizeGoal(
  base: Omit<TrackableGoal, "progressPct" | "ready">,
): TrackableGoal {
  const reqs = base.requirements;
  const ready = reqs.length > 0 && reqs.every((r) => r.done);
  const avg =
    reqs.length === 0
      ? 100
      : Math.round(
          (reqs.reduce((sum, r) => sum + (r.done ? 1 : Math.min(1, Math.max(0, r.current) / Math.max(1, r.target))), 0) /
            reqs.length) *
            100,
        );
  return {
    ...base,
    ready,
    progressPct: ready ? 100 : Math.min(99, avg),
  };
}

function makeReq(
  id: string,
  labelZh: string,
  labelEn: string,
  current: number,
  target: number,
  matKey?: string,
  overrideDone?: boolean,
): GoalRequirement {
  const safeCur = Math.max(0, Math.floor(current));
  const safeTarget = Math.max(1, Math.floor(target));
  return {
    id,
    labelZh,
    labelEn,
    current: safeCur,
    target: safeTarget,
    done: overrideDone ?? safeCur >= safeTarget,
    matKey,
  };
}

/**
 * 构建可由玩家自主固定/切换的「跨四基地追踪目标清单」，
 * 每一项都展开精确的前置条件与缺口材料（绑定 matKey 支持一键直达产出地）。
 */
export function computeTrackableGoals(data: BunkerAppData): TrackableGoal[] {
  const goals: TrackableGoal[] = [];
  const b = data.bunker;
  const mats = b.materials;
  const era = Math.max(1, b.prestige?.era ?? 1);
  const ship = data.starship;
  const st = data.station;
  const gal = data.galaxy;

  // 1. 地堡下一可开挖楼层
  const nextLocked = b.floors.find(
    (f) => !f.unlocked && !f.eraLocked && (f.minEra ?? 1) <= era,
  );
  if (nextLocked) {
    goals.push(
      finalizeGoal({
        id: `dig:${nextLocked.id}`,
        categoryZh: "地堡开挖",
        categoryEn: "Dig Floor",
        titleZh: `开挖 ${nextLocked.code} ${nextLocked.name}`,
        titleEn: `Dig ${nextLocked.code} ${nextLocked.name}`,
        accent: "gold",
        actionRealm: "bunker",
        actionPanel: "build",
        actionSubTab: "floors",
        actionLabelZh: "前往开挖",
        actionLabelEn: "Go Dig",
        requirements: [
          makeReq("points", "词元币", "Token Coins", data.points, nextLocked.discountedUnlockCost, "points"),
        ],
      }),
    );
  }

  // 2. 下一纪元飞升
  if (b.prestige) {
    const p = b.prestige;
    const capCode = p.reqCapstoneCode ?? "B10";
    const curCapLv = p.curCapstoneLevel ?? p.curB10Level;
    const reqCapLv = p.reqCapstoneLevel ?? p.reqB10Level;
    const nextEraTitleZh = p.nextEraTitle
      ? p.nextEraTitle.includes("纪元")
        ? `飞升 · ${p.nextEraTitle}`
        : `飞升纪元 ${era + 1} · ${p.nextEraTitle}`
      : `飞升纪元 ${era + 1}`;
    goals.push(
      finalizeGoal({
        id: `ascend:era${era + 1}`,
        categoryZh: "纪元飞升",
        categoryEn: "Ascension",
        titleZh: nextEraTitleZh,
        titleEn: `Ascend to Era ${era + 1}`,
        accent: "gold",
        actionRealm: "bunker",
        actionPanel: "build",
        actionSubTab: "prestige",
        actionLabelZh: p.canAscend ? "立即飞升" : "查看飞升",
        actionLabelEn: p.canAscend ? "Ascend Now" : "View Gates",
        requirements: [
          makeReq("underground", "地下楼层数", "Underground Floors", p.unlockedUnderground, p.reqUnderground),
          makeReq("capstone", `${capCode} 楼层等级`, `${capCode} Floor Level`, curCapLv, reqCapLv),
          makeReq("total_lv", "地下总等级", "Total Strata Lv", p.curTotalUndergroundLevel, p.reqTotalUndergroundLevel),
          makeReq("prosperity", "地堡繁荣度", "Bunker Prosperity", b.prosperity, p.reqProsperity),
        ],
      }),
    );
  }

  // 3. 独立星舰启航 / 舰体升阶
  if (ship) {
    if (!ship.launched) {
      const floorGateMet = ship.curUnderground >= ship.reqUnderground || era >= 2;
      goals.push(
        finalizeGoal({
          id: "starship:launch",
          categoryZh: "星舰启航",
          categoryEn: "Starship",
          titleZh: "点火启航独立星舰 OH-STARSHIP",
          titleEn: "Launch OH-STARSHIP 01",
          accent: "cyan",
          actionRealm: "starship",
          actionLabelZh: ship.canLaunch ? "立即启航" : "前往星舰",
          actionLabelEn: ship.canLaunch ? "Launch Now" : "Go Starship",
          requirements: [
            makeReq("ship_floors", "地下开挖层数", "Bunker Floors", ship.curUnderground, ship.reqUnderground, undefined, floorGateMet),
            makeReq("ship_tc", "词元币", "Token Coins", data.points, ship.launchCost, "points"),
          ],
        }),
      );
    } else if (ship.nextHullClass) {
      const next = ship.nextHullClass;
      const xenoNeed =
        next.costCryoCrystals +
        next.costXenoGenes +
        next.costAntimatterAlloy +
        next.costNebulaCapacitors;
      const reqs: GoalRequirement[] = [
        makeReq("hull_lv", "星舰舱室总级", "Total Deck Lv", ship.totalDeckLevel, next.reqTotalDeckLevel),
      ];
      if (next.costStarDust > 0) {
        reqs.push(makeReq("hull_dust", "曲率星尘", "StarDust", ship.starDust, next.costStarDust, "starDust"));
      }
      if (next.costHullPlates > 0) {
        reqs.push(makeReq("hull_promo", "轨道精材", "Orbital Alloy Parts", mats?.promoBadges ?? 0, next.costHullPlates, "promoBadges"));
      }
      if (xenoNeed > 0) {
        reqs.push(makeReq("hull_xeno", "异星源质", "Xeno Essence", mats?.xenoGenes ?? 0, xenoNeed, "xenoGenes"));
      }
      if (next.costStarCores > 0) {
        reqs.push(makeReq("hull_core", "奇点星核", "Star Cores", b.prestige?.starCores ?? 0, next.costStarCores, "starCores"));
      }
      goals.push(
        finalizeGoal({
          id: `starship:hull:${next.tier}`,
          categoryZh: "舰体升阶",
          categoryEn: "Hull Tier",
          titleZh: `星舰晋升 T${next.tier} ${next.name}`,
          titleEn: `Hull Tier ${next.tier} · ${next.nameEn}`,
          accent: "cyan",
          actionRealm: "starship",
          actionSubTab: "decks",
          actionLabelZh: ship.canAscendHull ? "立即升阶" : "前往星舰",
          actionLabelEn: ship.canAscendHull ? "Ascend Hull" : "Go Starship",
          requirements: reqs,
        }),
      );
    }
  }

  // 4. 轨道太空站建造 / O6 盖亚奇点熔核
  if (st) {
    if (!st.launched) {
      const fleetMet =
        st.curStarshipTotalLevel >= st.reqStarshipTotalLevel ||
        st.curStarshipUnlocked >= st.reqStarshipUnlocked;
      goals.push(
        finalizeGoal({
          id: "station:launch",
          categoryZh: "轨道建站",
          categoryEn: "Station",
          titleZh: "合拢轨道太空站 OH-STATION",
          titleEn: "Build OH-STATION 01",
          accent: "emerald",
          actionRealm: "station",
          actionLabelZh: st.canLaunch ? "立即建站" : "前往太空站",
          actionLabelEn: st.canLaunch ? "Build Now" : "Go Station",
          requirements: [
            makeReq("st_fleet", "星舰舱室总级", "Starship Deck Lv", st.curStarshipTotalLevel, st.reqStarshipTotalLevel, undefined, fleetMet),
            makeReq("st_tc", "词元币", "Token Coins", data.points, st.launchPointsCost, "points"),
            makeReq("st_dust", "曲率星尘", "StarDust", ship?.starDust ?? 0, st.launchStarDustCost, "starDust"),
          ],
        }),
      );
    } else {
      const gaiaRecipe = st.foundryRecipes?.find((r) => r.id === "craft_gaia_singularity");
      const o6Unlocked = Boolean(st.modules.find((m) => m.id === "command_ring")?.unlocked);
      const p6Conquered = Boolean(gal?.planets.find((p) => p.id === "p6_gaia")?.conquered);
      if (gaiaRecipe && (o6Unlocked || p6Conquered || (mats?.gaiaCores ?? 0) > 0)) {
        const reqs: GoalRequirement[] = [
          makeReq("o6_ring", "O6 主控环", "O6 Command Ring", o6Unlocked ? 1 : 0, 1),
        ];
        if ((gaiaRecipe.costOrbitAlloy ?? 0) > 0) {
          reqs.push(makeReq("gaia_alloy", "轨道晶圆", "Orbit Alloy", st.orbitAlloy, gaiaRecipe.costOrbitAlloy ?? 240, "orbitAlloy"));
        }
        if ((gaiaRecipe.costGaiaCores ?? 0) > 0) {
          reqs.push(makeReq("gaia_core", "盖亚源核", "Gaia Cores", mats?.gaiaCores ?? 0, gaiaRecipe.costGaiaCores ?? 2, "gaiaCores"));
        }
        goals.push(
          finalizeGoal({
            id: "station:gaia_forge",
            categoryZh: "终局熔核",
            categoryEn: "O6 Forge",
            titleZh: "O6 盖亚奇点熔核（产星核+扭蛋币）",
            titleEn: "O6 Gaia Singularity Forge",
            accent: "violet",
            actionRealm: "station",
            actionSubTab: "foundry",
            actionLabelZh: gaiaRecipe.canCraft ? "立即熔核" : "前往工坊",
            actionLabelEn: gaiaRecipe.canCraft ? "Forge Now" : "Go Foundry",
            requirements: reqs,
          }),
        );
      }
    }
  }

  // 5. 星域下一目标星球（勘探 / 远征攻占）
  if (gal && gal.planets.length > 0) {
    const conqueredSet = new Set(gal.planets.filter((p) => p.conquered).map((p) => p.id));
    const nextPlanet = gal.planets.find(
      (p) => !p.conquered && (!p.prevPlanetId || conqueredSet.has(p.prevPlanetId)),
    );
    if (nextPlanet) {
      const curHullTier = ship?.launched ? Math.max(1, ship.hullTier ?? 1) : 0;
      const curSurveyLv = st?.launched
        ? (st.research.find((r) => r.id === "colony_survey")?.level ?? 0)
        : 0;
      if (!nextPlanet.surveyed) {
        const reqs: GoalRequirement[] = [];
        if (nextPlanet.reqHullTier > 0) {
          reqs.push(makeReq("p_hull", "星舰舰体阶位", "Starship Hull Tier", curHullTier, nextPlanet.reqHullTier));
        }
        if (nextPlanet.reqStationSurveyLv > 0) {
          reqs.push(makeReq("p_survey", "太空站殖民测绘", "Station Survey Lv", curSurveyLv, nextPlanet.reqStationSurveyLv));
        }
        if (nextPlanet.surveyChartsCost > 0) {
          reqs.push(makeReq("p_beacon", "深空航标", "Deep-Space Beacons", mats?.computeBeacons ?? 0, nextPlanet.surveyChartsCost, "computeBeacons"));
        }
        goals.push(
          finalizeGoal({
            id: `galaxy:survey:${nextPlanet.id}`,
            categoryZh: "星域勘探",
            categoryEn: "Survey",
            titleZh: `勘探 ${nextPlanet.code} ${nextPlanet.name}`,
            titleEn: `Survey ${nextPlanet.code} ${nextPlanet.nameEn}`,
            accent: "amber",
            actionRealm: "colony",
            actionPlanetId: nextPlanet.id,
            actionLabelZh: nextPlanet.canSurvey ? "立即勘探" : "查看星图",
            actionLabelEn: nextPlanet.canSurvey ? "Survey Now" : "Star Map",
            requirements: reqs,
          }),
        );
      } else {
        const reqs: GoalRequirement[] = [
          makeReq("p_power", "远征舰队战力", "Fleet Power", gal.baseFleetPower, nextPlanet.reqFleetPower),
        ];
        if (nextPlanet.conquestPodsCost > 0) {
          reqs.push(makeReq("p_promo", "轨道精材", "Orbital Alloy Parts", mats?.promoBadges ?? 0, nextPlanet.conquestPodsCost, "promoBadges"));
        }
        goals.push(
          finalizeGoal({
            id: `galaxy:conquer:${nextPlanet.id}`,
            categoryZh: "星域攻占",
            categoryEn: "Conquest",
            titleZh: `远征攻占 ${nextPlanet.code} ${nextPlanet.name}`,
            titleEn: `Conquer ${nextPlanet.code} ${nextPlanet.nameEn}`,
            accent: "amber",
            actionRealm: "colony",
            actionPlanetId: nextPlanet.id,
            actionLabelZh: nextPlanet.canConquer ? "发兵攻占" : "备战星图",
            actionLabelEn: nextPlanet.canConquer ? "Launch Fleet" : "Prep Fleet",
            requirements: reqs,
          }),
        );
      }
    }
  }

  // 6. 最接近升星或觉醒的小马养成目标
  const crewCandidates = b.crew
    .filter((c) => c.owned && c.nextStarReq)
    .map((c) => {
      const req = c.nextStarReq!;
      const reqs: GoalRequirement[] = [
        makeReq("c_shards", `${c.name}碎片`, "Crew Shards", c.shards, req.shards),
      ];
      if (req.promoBadges > 0) {
        reqs.push(makeReq("c_promo", "轨道精材", "Orbital Alloy Parts", mats?.promoBadges ?? 0, req.promoBadges, "promoBadges"));
      }
      if (req.xenoGenes > 0) {
        reqs.push(makeReq("c_xeno", "异星源质", "Xeno Essence", mats?.xenoGenes ?? 0, req.xenoGenes, "xenoGenes"));
      }
      if (req.starCores > 0) {
        reqs.push(makeReq("c_core", "奇点星核", "Star Cores", b.prestige?.starCores ?? 0, req.starCores, "starCores"));
      }
      const nextStar = c.stars + 1;
      const g = finalizeGoal({
        id: `crew:${c.id}`,
        categoryZh: nextStar >= 6 ? "EX 觉醒" : "小马升星",
        categoryEn: nextStar >= 6 ? "EX Awaken" : "Crew Star",
        titleZh: `${c.name} 晋升 ${nextStar}★${nextStar >= 6 ? " EX" : ""}`,
        titleEn: `${c.name} -> ${nextStar}★${nextStar >= 6 ? " EX" : ""}`,
        accent: nextStar >= 6 ? "violet" : "gold",
        actionRealm: "bunker",
        actionPanel: "crew",
        actionSubTab: "roster",
        actionLabelZh: "前往升星",
        actionLabelEn: "Upgrade Crew",
        requirements: reqs,
      });
      return { goal: g, priority: (g.ready ? 200 : 0) + (nextStar >= 6 ? 25 : 0) + g.progressPct };
    })
    .sort((a, bItem) => bItem.priority - a.priority);
  if (crewCandidates.length > 0) {
    goals.push(crewCandidates[0].goal);
  }

  // 7. 最接近突破或强化的已装备芯片目标
  const chipCandidates = b.chips
    .filter((ch) => ch.owned && ch.nextUpgradeReq)
    .map((ch) => {
      const uReq = ch.nextUpgradeReq!;
      const reqs: GoalRequirement[] = [
        makeReq("ch_dust", "芯片粉尘", "Chip Dust", mats?.chipDust ?? 0, uReq.dust, "chipDust"),
      ];
      if (uReq.duplicates > 0) {
        reqs.push(makeReq("ch_dup", "同名芯片副本", "Duplicate Copies", Math.max(0, ch.count - 1), uReq.duplicates));
      }
      if (uReq.latticeCores > 0) {
        reqs.push(makeReq("ch_promo", "轨道精材", "Orbital Alloy Parts", mats?.promoBadges ?? 0, uReq.latticeCores, "promoBadges"));
      }
      if (uReq.cryoCrystals > 0) {
        reqs.push(makeReq("ch_xeno", "异星源质", "Xeno Essence", mats?.xenoGenes ?? 0, uReq.cryoCrystals, "xenoGenes"));
      }
      if (uReq.starCores > 0) {
        reqs.push(makeReq("ch_core", "奇点星核", "Star Cores", b.prestige?.starCores ?? 0, uReq.starCores, "starCores"));
      }
      const nextLv = ch.level + 1;
      const g = finalizeGoal({
        id: `chip:${ch.id}`,
        categoryZh: uReq.isBreakthrough ? "芯片突破" : "芯片强化",
        categoryEn: uReq.isBreakthrough ? "Chip Break" : "Chip Upgrade",
        titleZh: `${ch.name} Lv.${nextLv}${uReq.targetTierTag ? ` (${uReq.targetTierTag})` : ""}`,
        titleEn: `${ch.name} Lv.${nextLv}${uReq.targetTierTag ? ` (${uReq.targetTierTag})` : ""}`,
        accent: nextLv >= 15 ? "violet" : "cyan",
        actionRealm: "bunker",
        actionPanel: "crew",
        actionSubTab: "chips",
        actionLabelZh: "前往芯片",
        actionLabelEn: "Go Chips",
        requirements: reqs,
      });
      return {
        goal: g,
        priority:
          (g.ready ? 200 : 0) +
          (ch.equippedOn.length > 0 ? 30 : 0) +
          (uReq.isBreakthrough ? 20 : 0) +
          g.progressPct,
      };
    })
    .sort((a, bItem) => bItem.priority - a.priority);
  if (chipCandidates.length > 0) {
    goals.push(chipCandidates[0].goal);
  }

  return goals;
}
