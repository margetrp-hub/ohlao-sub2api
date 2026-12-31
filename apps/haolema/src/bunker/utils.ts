import { getFloorVisualTier, getVisualTierLabel } from "./BunkerCanvas";
import { floorMilestoneMultiplier } from "./catalog";
import type { BunkerAppData, BunkerFloorState } from "./types";

export type ActivePanel = "none" | "build" | "crew" | "gacha" | "ranking" | "quests" | "codex";
export type BuildTab = "floors" | "tech" | "alchemy" | "prestige";
export type CrewTab = "roster" | "chips" | "vips" | "expeditions";
export type RankTab = "tokens" | "practice" | "bunker" | "wonder" | "milestones";
export type QuestTab = "daily" | "season" | "achievements";
export type CodexTab = "overclock" | "chips" | "collection" | "poster";

export type PowerRankTier = "C" | "B" | "A" | "S" | "SS" | "SSS" | "EX";

export interface PowerRankInfo {
  tier: PowerRankTier;
  score: number;
  nextTier: PowerRankTier | null;
  nextScore: number;
  progressPct: number;
  missingScore: number;
}

export interface BunkerCultivationSummary {
  overall: PowerRankInfo;
  pillars: {
    infra: PowerRankInfo & { detailZh: string; detailEn: string };
    crew: PowerRankInfo & { detailZh: string; detailEn: string };
    chips: PowerRankInfo & { detailZh: string; detailEn: string };
    squad: PowerRankInfo & { detailZh: string; detailEn: string };
  };
  weakestPillar: "infra" | "crew" | "chips" | "squad";
}

export const POWER_RANK_ORDER: readonly PowerRankTier[] = ["C", "B", "A", "S", "SS", "SSS", "EX"];

const OVERALL_THRESHOLDS: ReadonlyArray<{ tier: PowerRankTier; min: number }> = [
  { tier: "C", min: 0 },
  { tier: "B", min: 380 },
  { tier: "A", min: 850 },
  { tier: "S", min: 1450 },
  { tier: "SS", min: 2150 },
  { tier: "SSS", min: 2900 },
  { tier: "EX", min: 3550 },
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
  if (level >= 25) return { tier: "SSS", nextTier: null, nextLevel: null, pct: 100 };
  if (level >= 20) return { tier: "SS", nextTier: "SSS", nextLevel: 25, pct: Math.round(((level - 20) / 5) * 100) };
  if (level >= 15) return { tier: "S", nextTier: "SS", nextLevel: 20, pct: Math.round(((level - 15) / 5) * 100) };
  if (level >= 10) return { tier: "A", nextTier: "S", nextLevel: 15, pct: Math.round(((level - 10) / 5) * 100) };
  if (level >= 5) return { tier: "B", nextTier: "A", nextLevel: 10, pct: Math.round(((level - 5) / 5) * 100) };
  return { tier: "C", nextTier: "B", nextLevel: 5, pct: Math.round((level / 5) * 100) };
}

export function crewRankForStars(stars: number, owned: boolean): PowerRankTier {
  if (!owned || stars <= 0) return "C";
  if (stars >= 5) return "SSS";
  if (stars === 4) return "SS";
  if (stars === 3) return "S";
  if (stars === 2) return "A";
  return "B";
}

export function chipRankForItem(rarity: "R" | "SR" | "SSR", level: number, owned: boolean): PowerRankTier {
  if (!owned) return "C";
  if (rarity === "SSR") return level >= 4 ? "SSS" : "SS";
  if (rarity === "SR") return level >= 3 ? "S" : "A";
  return level >= 3 ? "B" : "C";
}

export function vipRankForAffinity(affinityLevel: number): PowerRankTier {
  if (affinityLevel >= 10) return "SSS";
  if (affinityLevel >= 7) return "SS";
  if (affinityLevel >= 5) return "S";
  if (affinityLevel >= 3) return "A";
  if (affinityLevel >= 1) return "B";
  return "C";
}

export function computeBunkerCultivationSummary(data: BunkerAppData): BunkerCultivationSummary {
  const b = data.bunker;
  const unlockedFloors = b.floors.filter((f) => f.unlocked && f.id !== "surface");
  const totalFloorLv = unlockedFloors.reduce((s, f) => s + f.level, 0);
  const techLv = b.tech.reduce((s, tc) => s + tc.level, 0);
  const techMax = Math.max(1, b.tech.reduce((s, tc) => s + tc.maxLevel, 0));
  const infraScore = Math.min(
    1000,
    unlockedFloors.length * 22 + totalFloorLv * 2.4 + (b.prestige.era - 1) * 95 + techLv * 3.8 + (b.coreOverdrive?.rank ?? 0) * 6,
  );

  const ownedCrew = b.crew.filter((c) => c.owned);
  const totalStars = ownedCrew.reduce((s, c) => s + c.stars, 0);
  const activeSyns = b.synergies.filter((s) => s.active).length;
  const crewScore = Math.min(1000, ownedCrew.length * 26 + totalStars * 11 + activeSyns * 55);

  const ownedChips = b.chips.filter((c) => c.owned);
  const chipLvSum = ownedChips.reduce((s, c) => s + c.level, 0);
  const equippedSlots = unlockedFloors.reduce((s, f) => s + f.equippedChipIds.length, 0);
  const activeSetTiers = b.chipSets.reduce((s, cs) => s + (cs.tier4Active ? 2 : cs.tier2Active ? 1 : 0), 0);
  const chipScore = Math.min(1000, ownedChips.length * 24 + chipLvSum * 10 + equippedSlots * 14 + activeSetTiers * 65);

  const totalAff = b.vips.reduce((s, v) => s + v.affinityLevel, 0);
  const relicLv = b.prestige.relics.reduce((s, r) => s + r.level, 0);
  const squadScore = Math.min(
    1000,
    totalAff * 8 + (b.advisorVipId ? 85 : 0) + relicLv * 5.5 + b.alchemy.discoveredCount * 18 + (b.activeModels?.length ?? 0) * 28,
  );

  const infra = {
    ...evalRankTrack(infraScore, PILLAR_THRESHOLDS),
    detailZh: `${b.deepestCode} · 科技 ${techLv}/${techMax}`,
    detailEn: `${b.deepestCode} · Tech ${techLv}/${techMax}`,
  };
  const crew = {
    ...evalRankTrack(crewScore, PILLAR_THRESHOLDS),
    detailZh: `${ownedCrew.length}/${b.crew.length} 员 · ${activeSyns} 羁绊`,
    detailEn: `${ownedCrew.length}/${b.crew.length} Crew · ${activeSyns} Bonds`,
  };
  const chips = {
    ...evalRankTrack(chipScore, PILLAR_THRESHOLDS),
    detailZh: `${equippedSlots} 槽已装 · ${b.chipSets.filter((c) => c.tier2Active).length} 套装`,
    detailEn: `${equippedSlots} Slotted · ${b.chipSets.filter((c) => c.tier2Active).length} Sets`,
  };
  const squad = {
    ...evalRankTrack(squadScore, PILLAR_THRESHOLDS),
    detailZh: `羁绊 ${totalAff} · 圣物 ${relicLv}`,
    detailEn: `Bond ${totalAff} · Relics ${relicLv}`,
  };

  const overall = evalRankTrack(infraScore + crewScore + chipScore + squadScore, OVERALL_THRESHOLDS);
  const pairs: Array<["infra" | "crew" | "chips" | "squad", number]> = [
    ["infra", infraScore],
    ["crew", crewScore],
    ["chips", chipScore],
    ["squad", squadScore],
  ];
  pairs.sort((a, bPair) => a[1] - bPair[1]);

  return { overall, pillars: { infra, crew, chips, squad }, weakestPillar: pairs[0][0] };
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
    body: "你是本座地下算力地堡的总控堡主！地堡 24 小时自动挂机产出游戏积分，用于向下开挖 B1 到 B10、招募 3A 小马船员、抽扭蛋与收集官方 AI 天团。游戏积分与真实网关钱包严格隔离，放心畅玩。",
    tip: "电脑端支持滚轮上下逛楼层、鼠标拖拽平移；手机端支持单指任意滑动与双指捏合缩放。",
    position: "bottom",
  },
  {
    title: "第 1 步：先收第一桶离线产出",
    body: "地堡哪怕离线也会持续蓄能（升级科技与星核圣物最高可扩至 48 小时）。点击右上角高亮的「收取产出」按钮，立刻把已蓄积的积分收入囊中！",
    tip: "点击场景里冒出的冰红茶、液冷泄压、撸橘猫或矿脉气泡，也能随时领额外积分。",
    target: "[data-collect-idle]",
    position: "bottom",
  },
  {
    title: "第 2 步：向下开挖与 5 级阶段跃迁",
    body: "点击底部「建设」即可开挖新楼层（B1~B15，随纪元逐步深掘）和研发 6 大地堡科技。每层升到 Lv.5、Lv.10、Lv.15 都会触发阶段产速跃迁；发育成熟后还能在「纪元飞升」解锁全新地面地标与更深地层！",
    tip: "直接点击画面里的任意楼层，也能呼出快捷操作卡片，随时插装楼层增益芯片。",
    target: '[data-dock="build"]',
    position: "top",
  },
  {
    title: "第 3 步：小马养成、芯片重铸与 AI 天团",
    body: "点击底部「养成」可查看 C→EX 战力评级，将 16 位 3A 小马派驻专精楼层（M1 + B1~B15）、一键插装与重铸芯片套装，还能派出地心远征或邀请官方 AI 天团坐电梯来串门送礼。",
    tip: "B3 扭蛋机支持 10 抽 SR 保底与 30 抽 SSR 保底，每日签到和远征都会白送免费扭蛋币。",
    target: '[data-dock="crew"]',
    position: "top",
  },
  {
    title: "第 4 步：每天 1 分钟正反馈闭环",
    body: "点击底部「任务」完成每日连签（满 30 天颁授永久全勤勋章），所有操作都会推进 30 级免费「月度赛季通行证」和 24 项永久产速「终身成就」。平时使用 API 消耗的 Token 还会自动激活顶部青色超频倍率！",
    tip: "如果在内嵌窗口里觉得画面偏小，点右上角「大屏」按钮即可一键全屏或独立大窗畅玩。随时可点右上角「?」重看本教程。",
    target: '[data-dock="quests"]',
    position: "top",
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
  const nextLocked = b.floors.find((f) => !f.unlocked && !f.eraLocked && (f.minEra ?? 1) <= era);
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
    if (f.unlocked && f.nextUpgradeCost !== null && f.level < f.maxLevel) {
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
    if (tc.nextCost !== null) {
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
