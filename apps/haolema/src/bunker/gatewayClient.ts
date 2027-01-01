import { dailyTitle } from "./dailyTitles";
import {
  ACHIEVEMENT_DEFS,
  AFFINITY_THRESHOLDS,
  AIRDROP_MAX_DAILY_CRATES,
  AIRDROP_POINTS_PER_CRATE,
  AIRDROP_TOKENS_PER_CRATE,
  AI_SQUAD_CATALOG,
  ALCHEMY_COSTS,
  ALCHEMY_RECIPES,
  BOSS_POKE_HITS_THRESHOLD,
  CHIP_CATALOG,
  CHIP_DISMANTLE_DUST,
  CHIP_DUST_COSTS,
  CHIP_MAX_LEVEL,
  CHIP_SET_DEFS,
  CHIP_UPGRADE_COSTS,
  CORE_OVERDRIVE_MAX_RANK,
  CREW_CATALOG,
  CREW_MAX_STARS,
  CREW_SYNERGY_DEFS,
  ECONOMY_VERSION,
  ERA_TITLES,
  EXPEDITION_DEFS,
  FLOOR_CATALOG,
  FREE_FINISH_THRESHOLD_SEC,
  TICKET_EXCHANGE_DAILY_CAP,
  TICKET_EXCHANGE_COSTS,
  GACHA_FIFTY_COST,
  GACHA_HAJIMI_SSR_PITY_CAP,
  GACHA_HUNDRED_COST,
  GACHA_SINGLE_COST,
  GACHA_SR_PITY_CAP,
  GACHA_SSR_PITY_CAP,
  GACHA_TEN_COST,
  MAX_DAILY_ALCHEMY,
  MAX_DAILY_EVENTS,
  MAX_DAILY_NEIGHBOR_HELPS,
  MAX_DAILY_STRESS_TESTS,
  MAX_DAILY_VIP_GIFTS,
  MAX_DAILY_VIP_INVITES,
  MAX_DAILY_WONDER_CONTRIBS,
  MAX_WEEKLY_SSR_FORGE_CORES,
  PRACTICE_PASS_SCORE_THRESHOLD,
  RELIC_CATALOG,
  SEASON_MAX_LEVEL,
  SEASON_XP_PER_LEVEL,
  SITE_MILESTONE_ALCHEMY_POINTS,
  SITE_MILESTONE_ASCEND_POINTS,
  SITE_MILESTONE_B10_POINTS,
  SITE_MILESTONE_B5_POINTS,
  TOKEN_SPEEDUP_DAILY_CAP_SEC,
  TOKEN_SPEEDUP_POOL_CAP_SEC,
  STATION_MILESTONE_DEFS,
  STRESS_GRADE_TABLE,
  STRESS_TEST_COSTS,
  TECH_CATALOG,
  VIP_GIFT_COST,
  VIP_MAX_BATCH_INVITE,
  VIP_MAX_RANK,
  WONDER_CONTRIBUTE_COST,
  WONDER_TIERS,
  alchemyPrimaryFormula,
  buildStationMilestones,
  computeOverclock,
  computeWonderTokenBoost,
  coreOverdriveCost,
  eraCapstoneSpec,
  eraCostMultiplier,
  floorMaxLevelForEra,
  floorMilestoneMultiplier,
  floorUpgradeCostForLevel,
  mapModelToSquadVip,
  nextEraUnlockLabels,
  nextFloorMilestone,
  seasonRewardForLevel,
  softCapYieldBonusPct,
  starCoreBonusPctForCount,
  stressGradeForScore,
} from "./catalog";
import {
  STARSHIP_DECK_CATALOG,
  STARSHIP_LAUNCH_COST,
  STARSHIP_ROUTE_CATALOG,
  STARSHIP_SEAT_CATALOG,
  STARSHIP_STARTER_STARDUST,
  STARSHIP_SYSTEM_CATALOG,
  STARSHIP_UNLOCK_MIN_UNDERGROUND,
  computeLocalStarshipBunkerBonus,
  computeLocalStarshipView,
  defaultLocalStarshipSave,
  normalizeLocalStarshipSave,
  starshipDeckUpgradeCost,
  starshipSystemNextCost,
  type LocalStarshipSave,
} from "./starshipCatalog";
import {
  STATION_FOUNDRY_CATALOG,
  STATION_LAUNCH_POINTS_COST,
  STATION_LAUNCH_STARDUST_COST,
  STATION_MODULE_CATALOG,
  STATION_ORDER_CATALOG,
  STATION_REQ_STARSHIP_TOTAL_LEVEL,
  STATION_REQ_STARSHIP_UNLOCKED,
  STATION_RESEARCH_CATALOG,
  STATION_STARTER_ORBIT_ALLOY,
  computeLocalStationCrossBonuses,
  computeLocalStationView,
  defaultLocalStationSave,
  stationModuleUpgradeCost,
  stationResearchNextCost,
  type LocalFoundryJobSave,
  type LocalStationSave,
} from "./stationCatalog";
import {
  COLONY_DIRECTIVE_CATALOG,
  COLONY_LAUNCH_ORBIT_ALLOY_COST,
  COLONY_LAUNCH_STARDUST_COST,
  COLONY_OUTPOST_CATALOG,
  COLONY_REQ_COLONY_SURVEY_LEVEL,
  COLONY_REQ_STATION_TOTAL_LEVEL,
  COLONY_REQ_STATION_UNLOCKED,
  COLONY_SHIPMENT_CATALOG,
  COLONY_STARTER_HELIUM3,
  colonyDirectiveNextCost,
  colonyOutpostUpgradeCost,
  computeLocalColonyCrossBonuses,
  computeLocalColonyView,
  defaultLocalColonySave,
  type LocalColonySave,
} from "./colonyCatalog";
import {
  CREW_PASSIVE2_MAP,
  type LocalBuildJobSave,
  bunkerFloorBuildDurationSec,
  bunkerTechBuildDurationSec,
  chipDismantleDust,
  chipGradeV2,
  chipNextUpgradeReq,
  chipScaleV2,
  chipSubStatsForDef,
  colonyBuildDurationSec,
  colonyDirectiveBuildDurationSec,
  crewEffectiveRarity,
  crewGradeForStars,
  crewNextStarReq,
  crewSynthShards,
  defaultMaterials,
  fmtCompactDuration,
  starshipBuildDurationSec,
  starshipSystemBuildDurationSec,
  stationBuildDurationSec,
  stationResearchBuildDurationSec,
  toBuildJobView,
  vipBreakthroughReq,
  vipCombatLevelCap,
  vipCombatLevelFromXp,
  vipRankTitle,
} from "./v2Helpers";
import {
  GALAXY_PLANET_CATALOG,
  PLANET_BUILDING_CATALOG,
  PLANET_MAX_BUILDING_LEVEL,
  PLANET_OBSTACLE_CLEAR_COST,
  PLANET_OBSTACLE_CLEAR_SEC,
  STARSHIP_HULL_CLASS_CATALOG,
  STARSHIP_MAX_HULL_TIER,
  computeLocalGalaxyView,
  computeLocalSquadFleetPower,
  computeLocalStarshipPowerLoad,
  computeLocalStationPowerLoad,
  defaultPlanetPlacements,
  galaxyPlanetDefById,
  normalizeLocalGalaxySave,
  planetBuildingBuildDurationSec,
  planetBuildingDefById,
  planetBuildingUpgradeCostHe3,
  planetCanPlaceFootprint,
  planetQueueMaxForSave,
  planetTileKey,
  starshipHullClassDef,
  type LocalGalaxySave,
} from "./galaxyCatalog";
import type {
  ActiveModelCoder,
  ActiveRealm,
  BrandRuntimeConfig,
  BuildJobState,
  BunkerAppData,
  BunkerEventKind,
  BunkerFloorState,
  BunkerMaterialsState,
  BunkerPlayer,
  BunkerRankingSnapshot,
  ChipSetId,
  ColonyDirectiveId,
  ColonyOutpostId,
  ColonyShipmentId,
  ColonyState,
  EngineeringQueueState,
  FloorId,
  GachaRewardItem,
  GachaRollCount,
  GachaRollSummary,
  GalaxyPlanetId,
  GalaxyState,
  GatewayCapabilities,
  GatewayMode,
  NeighborBunkerSnapshot,
  PlanetBuildingId,
  Rarity,
  RankingPeriod,
  StarshipDeckId,
  StarshipRouteId,
  StarshipState,
  StarshipSystemId,
  StationFoundryRecipeId,
  StationModuleId,
  StationOrderId,
  StationResearchId,
  StationState,
  UndergroundFloorId,
} from "./types";

type RuntimeConf = {
  apiBase?: string;
  rankingPath?: string;
  pollMs?: number;
  source?: string;
  brand?: {
    emblem?: string;
    title?: string;
    pointsLabel?: string;
  };
};

const EVENT_REWARDS: Record<BunkerEventKind, { points: number; label: string; ticketChance?: number; shardChance?: number }> = {
  steam_vent: { points: 3, label: "液冷铜管泄压散热" },
  feed_coffee: { points: 2, label: "投喂冰红茶提神" },
  mine_crystal: { points: 5, label: "深层采集高能算力晶石" },
  pet_cat: { points: 2, label: "B3 撸沙发招财橘猫" },
  overload_429: { points: 8, label: "镇压 429 洪峰过载", ticketChance: 0.35 },
  crawler_mole: { points: 7, label: "驱逐算力爬虫地鼠", shardChance: 0.45 },
};

function affinityProgressForXp(xp = 0): { level: number; nextXp: number } {
  let lv = 1;
  for (let i = 1; i < AFFINITY_THRESHOLDS.length; i += 1) {
    if (xp >= AFFINITY_THRESHOLDS[i]) lv = i + 1;
  }
  return { level: lv, nextXp: lv < 10 ? AFFINITY_THRESHOLDS[lv] : AFFINITY_THRESHOLDS[9] };
}

function isNightOwlNow(nowMs = Date.now()): boolean {
  const h = new Date(nowMs).getHours();
  return h >= 0 && h < 6;
}

const DEMO_USERS = [
  { userId: 101, name: "马力全开", tokens: 8_884_200, requests: 4120 },
  { userId: 102, name: "深地掘进王", tokens: 5_541_800, requests: 2890 },
  { userId: 103, name: "液冷老工程师", tokens: 3_926_000, requests: 1940 },
  { userId: 104, name: "不睡觉的马", tokens: 2_684_000, requests: 1520 },
  { userId: 105, name: "算力矿主", tokens: 1_842_000, requests: 980 },
  { userId: 106, name: "我的地堡", tokens: 2_496_500, requests: 1140, self: true },
  { userId: 107, name: "冰红茶续命", tokens: 842_100, requests: 530 },
  { userId: 108, name: "街角打工马", tokens: 615_000, requests: 410 },
  { userId: 109, name: "扭蛋欧皇", tokens: 438_900, requests: 295 },
  { userId: 110, name: "佛系养马人", tokens: 294_000, requests: 190 },
];

const STAR_SHARDS = [0, 15, 30, 50, 80, 120];
const LOCAL_KEY = "oh_haolema_bunker_v4";
const GUEST_KEY = "oh_haolema_guest_id";

interface LocalExpedition {
  id: string;
  missionId: string;
  crewId: string;
  startedAt: number;
  endsAt: number;
}

interface LocalBunkerSave {
  day: string;
  weekKey: string;
  points: number;
  checkin: boolean;
  bossPoke: boolean;
  kudosGive: boolean;
  eventsHandled: number;
  upgradesToday: number;
  stationKudos: Record<string, number>;
  floors: Record<string, { unlocked: boolean; level: number; chips: string[] }>;
  crew: Record<string, { stars: number; shards: number; assignedFloor: UndergroundFloorId | "" }>;
  chips: Record<string, { count: number; level: number }>;
  tech: Record<string, number>;
  vipsMet: Record<string, number>;
  gacha: { tickets: number; totalRolls: number; pitySr: number; pitySsr: number };
  vipInvites: number;
  activeVipBuffUntil: number;
  activeVipBuffPct: number;
  claimedMilestones: Record<string, string[]>;
  lastCollectAt: number;
  era: number;
  starCores: number;
  totalStarCoresEarned: number;
  relics: Record<string, number>;
  expeditions: LocalExpedition[];
  streak: { current: number; best: number; totalCheckins: number; lastDay: string; monthlyMedals: number };
  season: { monthKey: string; xp: number; claimedLevels: number[]; completedSeasons: number };
  stats: { lifetimePoints: number; totalUpgrades: number; expeditionsDone: number; eventsTotal: number; vipsTotal: number };
  claimedAchievements: string[];
  vipAffinity: Record<string, number>;
  advisorVipId: string;
  feverUntil: number;
  feverMultiplier: number;
  feverDrillPending: boolean;
  feverDrillExpiresAt: number;
  stressTestsToday: number;
  practiceClear: boolean;
  allTimeBest: number;
  weekBest: number;
  alchemyToday: number;
  vipGiftsToday: number;
  vipInvitesUsedToday: number;
  wonderContribsToday: number;
  airdropClaimsToday: number;
  weeklySsrForgeCores: Record<string, number>;
  alchemyCodex: Record<string, number>;
  alchemyCombos: Record<string, string>;
  alchemyBuffUntil: number;
  alchemyBuffPct: number;
  helpedTargetsToday: string[];
  neighborLogs: string[];
  wonderContributed: number;
  claimedWonderTiers: Record<string, number[]>;
  coreOverdriveRank: number;
  economyVersion: number;
  materials: BunkerMaterialsState;
  crewShards: Record<string, number>;
  vipCombatXp: Record<string, number>;
  vipRank: Record<string, number>;
  speedupSeconds: number;
  speedupDailyEarnedSec: number;
  ticketExchangesToday: number;
  buildQueue: LocalBuildJobSave[];
  v2MaterialsSeeded?: boolean;
  starship?: LocalStarshipSave;
  station?: LocalStationSave;
  colony?: LocalColonySave;
  galaxy?: LocalGalaxySave;
}

function shanghaiDayKey(nowMs = Date.now()): string {
  return new Date(nowMs + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function shanghaiMonthKey(nowMs = Date.now()): string {
  return shanghaiDayKey(nowMs).slice(0, 7);
}

function shanghaiPrevDayKey(nowMs = Date.now()): string {
  return shanghaiDayKey(nowMs - 86400 * 1000);
}

function shanghaiWeekKey(nowMs = Date.now()): string {
  const shifted = new Date(nowMs + 8 * 3600 * 1000);
  const d = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function slotsForLevel(level: number): number {
  if (level >= 7) return 3;
  if (level >= 3) return 2;
  return 1;
}

function chipScale(level: number): number {
  return chipScaleV2(level);
}

function techNextCost(baseCost: number, costMult: number, level: number, maxLevel: number): number | null {
  if (level >= maxLevel) return null;
  return Math.round(baseCost * Math.pow(costMult, level));
}

function relicNextCost(baseCost: number, costStep: number, level: number, maxLevel: number): number | null {
  if (level >= maxLevel) return null;
  return baseCost + level * costStep;
}

function getGuestId(): string {
  try {
    const cur = window.localStorage.getItem(GUEST_KEY);
    if (cur && /^[a-zA-Z0-9_-]{6,36}$/.test(cur)) return cur;
    const next = `bnk_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    window.localStorage.setItem(GUEST_KEY, next);
    return next;
  } catch {
    return "bnk_guest01";
  }
}

function makeDefaultLocal(): LocalBunkerSave {
  const floors: LocalBunkerSave["floors"] = {};
  for (const f of FLOOR_CATALOG) {
    const open = f.id === "surface" || f.id === "m1" || f.id === "b1" || f.id === "b2";
    floors[f.id] = { unlocked: open, level: open ? 1 : 0, chips: f.id === "b2" ? ["copper_turbo"] : [] };
  }
  return {
    day: shanghaiDayKey(),
    weekKey: shanghaiWeekKey(),
    points: 95,
    checkin: false,
    bossPoke: false,
    kudosGive: false,
    eventsHandled: 0,
    upgradesToday: 0,
    stationKudos: { "101": 24, "102": 16, "106": 11 },
    floors,
    crew: {
      wrench_qiang: { stars: 1, shards: 0, assignedFloor: "b2" },
      tea_ju: { stars: 1, shards: 0, assignedFloor: "b1" },
    },
    chips: { copper_turbo: { count: 1, level: 1 } },
    tech: {},
    vipsMet: {},
    gacha: { tickets: 2, totalRolls: 0, pitySr: 0, pitySsr: 0 },
    vipInvites: 2,
    activeVipBuffUntil: 0,
    activeVipBuffPct: 0,
    claimedMilestones: {},
    lastCollectAt: Date.now() - 2 * 3600 * 1000,
    era: 1,
    starCores: 0,
    totalStarCoresEarned: 0,
    relics: {},
    expeditions: [],
    streak: { current: 0, best: 0, totalCheckins: 0, lastDay: "", monthlyMedals: 0 },
    season: { monthKey: shanghaiMonthKey(), xp: 0, claimedLevels: [], completedSeasons: 0 },
    stats: { lifetimePoints: 95, totalUpgrades: 0, expeditionsDone: 0, eventsTotal: 0, vipsTotal: 0 },
    claimedAchievements: [],
    vipAffinity: {},
    advisorVipId: "",
    feverUntil: 0,
    feverMultiplier: 1.15,
    feverDrillPending: false,
    feverDrillExpiresAt: 0,
    stressTestsToday: 0,
    practiceClear: false,
    allTimeBest: 0,
    weekBest: 0,
    alchemyToday: 0,
    vipGiftsToday: 0,
    vipInvitesUsedToday: 0,
    wonderContribsToday: 0,
    airdropClaimsToday: 0,
    weeklySsrForgeCores: {},
    alchemyCodex: {},
    alchemyCombos: {},
    alchemyBuffUntil: 0,
    alchemyBuffPct: 0,
    helpedTargetsToday: [],
    neighborLogs: ["液冷老工程师 顺路帮你紧固了 B2 铜阀，留下 +15 词元币"],
    wonderContributed: 0,
    claimedWonderTiers: {},
    coreOverdriveRank: 0,
    economyVersion: ECONOMY_VERSION,
    materials: defaultMaterials(),
    crewShards: {},
    vipCombatXp: { cmei: 65, hajimi: 50 },
    vipRank: {},
    speedupSeconds: 1800,
    speedupDailyEarnedSec: 1800,
    ticketExchangesToday: 0,
    buildQueue: [],
    v2MaterialsSeeded: true,
    starship: defaultLocalStarshipSave(),
    station: defaultLocalStationSave(),
    colony: defaultLocalColonySave(),
  };
}

function loadLocal(): LocalBunkerSave {
  const defaults = makeDefaultLocal();
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY) || window.localStorage.getItem("oh_haolema_bunker_v2");
    if (!raw) return defaults;
    const p = JSON.parse(raw) as Partial<LocalBunkerSave>;
    const today = shanghaiDayKey();
    const curMonth = shanghaiMonthKey();
    const same = p.day === today;
    const era = Math.max(1, Math.trunc(Number(p.era || 1)));
    const floors = { ...defaults.floors };
    for (const f of FLOOR_CATALOG) {
      if (p.floors?.[f.id]) {
        const cap = floorMaxLevelForEra(f.maxLevel, era);
        const eraLocked = (f.minEra ?? 1) > era;
        const unlocked = f.id === "surface" || f.id === "m1" ? true : !eraLocked && Boolean(p.floors[f.id].unlocked);
        floors[f.id] = {
          unlocked,
          level: unlocked ? Math.max(1, Math.min(cap, Number(p.floors[f.id].level) || 1)) : 0,
          chips: Array.isArray(p.floors[f.id].chips) ? p.floors[f.id].chips.slice(0, 3) : [],
        };
      }
    }
    const rawSeason = p.season ?? defaults.season;
    const sameMonth = rawSeason.monthKey === curMonth;
    return squishLegacyLocal({
      ...defaults,
      ...p,
      day: today,
      weekKey: shanghaiWeekKey(),
      era,
      checkin: same ? Boolean(p.checkin) : false,
      bossPoke: same ? Boolean(p.bossPoke) : false,
      kudosGive: same ? Boolean(p.kudosGive) : false,
      eventsHandled: same ? Number(p.eventsHandled || 0) : 0,
      upgradesToday: same ? Number(p.upgradesToday || 0) : 0,
      floors,
      crew: p.crew ?? defaults.crew,
      chips: p.chips ?? defaults.chips,
      tech: p.tech ?? {},
      relics: p.relics ?? {},
      expeditions: Array.isArray(p.expeditions) ? p.expeditions.slice(0, 4) : [],
      vipsMet: p.vipsMet ?? {},
      gacha: { ...defaults.gacha, ...(p.gacha ?? {}) },
      claimedMilestones: p.claimedMilestones ?? {},
      stationKudos: { ...defaults.stationKudos, ...(p.stationKudos ?? {}) },
      streak: { ...defaults.streak, ...(p.streak ?? {}) },
      season: {
        monthKey: curMonth,
        xp: sameMonth ? Number(rawSeason.xp || 0) : 0,
        claimedLevels: sameMonth && Array.isArray(rawSeason.claimedLevels) ? rawSeason.claimedLevels : [],
        completedSeasons:
          Number(rawSeason.completedSeasons || 0) +
          (!sameMonth && Number(rawSeason.xp || 0) >= SEASON_MAX_LEVEL * SEASON_XP_PER_LEVEL ? 1 : 0),
      },
      stats: { ...defaults.stats, ...(p.stats ?? {}) },
      claimedAchievements: Array.isArray(p.claimedAchievements) ? p.claimedAchievements : [],
      vipAffinity: p.vipAffinity ?? {},
      advisorVipId: typeof p.advisorVipId === "string" ? p.advisorVipId : "",
      feverUntil: Number(p.feverUntil || 0),
      feverMultiplier: Math.max(1.15, Math.min(1.6, Number(p.feverMultiplier || 1.15))),
      feverDrillPending: Boolean(p.feverDrillPending && Number(p.feverDrillExpiresAt || 0) > Date.now()),
      feverDrillExpiresAt: Number(p.feverDrillExpiresAt || 0),
      stressTestsToday: same ? Number(p.stressTestsToday || 0) : 0,
      practiceClear: same ? Boolean(p.practiceClear) : false,
      allTimeBest: Number(p.allTimeBest || 0),
      weekBest: p.weekKey === shanghaiWeekKey() ? Number(p.weekBest || 0) : 0,
      alchemyToday: same ? Number(p.alchemyToday || 0) : 0,
      vipGiftsToday: same ? Number(p.vipGiftsToday || 0) : 0,
      vipInvitesUsedToday: same ? Number(p.vipInvitesUsedToday || 0) : 0,
      wonderContribsToday: same ? Number(p.wonderContribsToday || 0) : 0,
      airdropClaimsToday: same ? Number(p.airdropClaimsToday || 0) : 0,
      weeklySsrForgeCores: p.weeklySsrForgeCores ?? {},
      alchemyCodex: p.alchemyCodex ?? {},
      alchemyCombos: p.alchemyCombos ?? {},
      alchemyBuffUntil: Number(p.alchemyBuffUntil || 0),
      alchemyBuffPct: Number(p.alchemyBuffPct || 0),
      helpedTargetsToday: same && Array.isArray(p.helpedTargetsToday) ? p.helpedTargetsToday : [],
      neighborLogs: Array.isArray(p.neighborLogs) ? p.neighborLogs.slice(0, 8) : defaults.neighborLogs,
      wonderContributed: p.weekKey === shanghaiWeekKey() ? Number(p.wonderContributed || 0) : 0,
      claimedWonderTiers: p.claimedWonderTiers ?? {},
      coreOverdriveRank: Math.max(0, Math.min(CORE_OVERDRIVE_MAX_RANK, Number(p.coreOverdriveRank || 0))),
      economyVersion: Number(p.economyVersion || 0),
      materials: { ...defaultMaterials(), ...(p.materials ?? {}) },
      crewShards: p.crewShards ?? {},
      vipCombatXp: p.vipCombatXp ?? { ...defaults.vipCombatXp },
      vipRank: p.vipRank ?? {},
      speedupSeconds: Math.max(0, Math.min(TOKEN_SPEEDUP_POOL_CAP_SEC, Number(p.speedupSeconds ?? defaults.speedupSeconds))),
      speedupDailyEarnedSec: same ? Math.max(0, Number(p.speedupDailyEarnedSec || 0)) : 0,
      ticketExchangesToday: same ? Math.max(0, Number(p.ticketExchangesToday || 0)) : 0,
      buildQueue: Array.isArray(p.buildQueue) ? p.buildQueue : [],
      v2MaterialsSeeded: Boolean(p.v2MaterialsSeeded),
      starship: normalizeLocalStarshipSave(p.starship),
      station: p.station
        ? {
            ...defaultLocalStationSave(),
            ...p.station,
            modules: { ...defaultLocalStationSave().modules, ...(p.station.modules ?? {}) },
            research: { ...defaultLocalStationSave().research, ...(p.station.research ?? {}) },
            orderDailyCounts: p.station.orderDayKey === today ? { ...(p.station.orderDailyCounts ?? {}) } : {},
            orderWeeklyCounts: p.station.orderWeekKey === shanghaiWeekKey() ? { ...(p.station.orderWeeklyCounts ?? {}) } : {},
            foundryQueue: Array.isArray(p.station.foundryQueue) ? p.station.foundryQueue : [],
            assignedCrewId: typeof p.station.assignedCrewId === "string" ? p.station.assignedCrewId : "",
          }
        : defaultLocalStationSave(),
      colony: p.colony
        ? {
            ...defaultLocalColonySave(),
            ...p.colony,
            outposts: { ...defaultLocalColonySave().outposts, ...(p.colony.outposts ?? {}) },
            directives: { ...defaultLocalColonySave().directives, ...(p.colony.directives ?? {}) },
            shipmentDailyCounts: p.colony.shipmentDayKey === today ? { ...(p.colony.shipmentDailyCounts ?? {}) } : {},
            shipmentWeeklyCounts: p.colony.shipmentWeekKey === shanghaiWeekKey() ? { ...(p.colony.shipmentWeeklyCounts ?? {}) } : {},
          }
        : defaultLocalColonySave(),
    });
  } catch {
    return defaults;
  }
}

function squishLegacyLocal(s: LocalBunkerSave): LocalBunkerSave {
  if ((s.economyVersion || 0) >= ECONOMY_VERSION) return s;
  s.economyVersion = ECONOMY_VERSION;
  if (s.points > 6000) {
    s.points = Math.min(40000, 6000 + Math.round(Math.sqrt(s.points - 6000) * 32));
  }
  if (s.starCores > 15) {
    s.starCores = Math.min(40, 15 + Math.round((s.starCores - 15) * 0.15));
  }
  if (s.totalStarCoresEarned > 30) {
    s.totalStarCoresEarned = Math.max(s.starCores, Math.min(120, 30 + Math.round((s.totalStarCoresEarned - 30) * 0.15)));
  }
  if (s.gacha.tickets > 30) {
    s.gacha.tickets = Math.min(60, 30 + Math.round((s.gacha.tickets - 30) * 0.2));
  }
  if (s.vipInvites > 15) {
    s.vipInvites = Math.min(40, 15 + Math.round((s.vipInvites - 15) * 0.2));
  }
  if (s.stats.lifetimePoints > 8000) {
    s.stats.lifetimePoints = 8000 + Math.round((s.stats.lifetimePoints - 8000) * 0.12);
  }
  for (const ch of Object.values(s.chips)) {
    if (ch && ch.count > 50) ch.count = 50;
  }
  for (const cr of Object.values(s.crew)) {
    if (cr && cr.shards > 120) cr.shards = 120;
  }
  if (!s.v2MaterialsSeeded) {
    s.materials = {
      ...defaultMaterials(),
      ...(s.materials ?? {}),
      chipDust: Math.max(s.materials?.chipDust ?? 0, 80 + Object.keys(s.chips).length * 25),
      promoBadges: Math.max(s.materials?.promoBadges ?? 0, 4),
      latticeCores: Math.max(s.materials?.latticeCores ?? 0, 4),
      computeBeacons: Math.max(s.materials?.computeBeacons ?? 0, 3),
    };
    s.speedupSeconds = Math.max(s.speedupSeconds || 0, 1800);
    s.v2MaterialsSeeded = true;
  }
  saveLocal(s);
  return s;
}

function saveLocal(data: LocalBunkerSave): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  } catch {
    // ignore quota
  }
}

let syncedHostToken = "";
if (typeof window !== "undefined") {
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin) return;
    const payload = event.data as { type?: string; token?: string } | null;
    if (payload?.type === "ohlao:auth-sync" && typeof payload.token === "string") {
      syncedHostToken = payload.token.trim();
    }
  });
}

function readRuntime(): { apiBase: string; forceDemo: boolean; token: string; brand: BrandRuntimeConfig } {
  const url = new URL(window.location.href);
  const w = window as unknown as { OH_HAOLEMA_RUNTIME?: RuntimeConf; __OH_HAOLEMA_CONFIG__?: RuntimeConf };
  const rt = (w.OH_HAOLEMA_RUNTIME ?? w.__OH_HAOLEMA_CONFIG__ ?? {}) as RuntimeConf;
  const apiBase = String(url.searchParams.get("api") ?? rt.apiBase ?? "").trim().replace(/\/+$/, "");
  const forceDemo = url.searchParams.get("demo") === "1";
  const token = String(url.searchParams.get("token") ?? (syncedHostToken || window.localStorage.getItem("auth_token") || "")).trim();
  const brand: BrandRuntimeConfig = {
    emblem: String(rt.brand?.emblem || "OH!").trim().slice(0, 6) || "OH!",
    title: String(rt.brand?.title || "薅乐马算力地堡").trim().slice(0, 24) || "薅乐马算力地堡",
    pointsLabel: String(rt.brand?.pointsLabel || "词元币").trim().slice(0, 8) || "词元币",
  };
  return { apiBase, forceDemo, token, brand };
}

export class BunkerGatewayClient {
  private readonly guestId = getGuestId();
  private local = loadLocal();
  private capabilities: GatewayCapabilities = {
    contractVersion: "v1",
    mode: "demo",
    live: false,
    apiBase: "",
    features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false },
  };
  private supportsServerBunker = false;
  private useUnifiedPrefix = true;

  getCapabilities(): GatewayCapabilities {
    return this.capabilities;
  }

  getBrandConfig(): BrandRuntimeConfig {
    return readRuntime().brand;
  }

  private headers(json = false): HeadersInit {
    const rt = readRuntime();
    const h: Record<string, string> = { Accept: "application/json", "X-Game-Guest": this.guestId };
    if (json) h["Content-Type"] = "application/json";
    if (rt.token) h.Authorization = /^Bearer\s+/i.test(rt.token) ? rt.token : `Bearer ${rt.token}`;
    return h;
  }

  private url(path: string): string {
    return `${readRuntime().apiBase}${path}`;
  }

  private addLocalPoints(delta: number): void {
    const add = Math.max(0, Math.round(delta));
    if (add <= 0) return;
    this.local.points += add;
    this.local.stats.lifetimePoints += add;
  }

  private addLocalSeasonXp(xp: number): void {
    const mult = this.local.advisorVipId === "kmei" ? 1.15 : 1.0;
    const add = Math.max(0, Math.round(xp * mult));
    if (add <= 0) return;
    this.local.season.xp = Math.min(SEASON_MAX_LEVEL * SEASON_XP_PER_LEVEL, this.local.season.xp + add);
  }

  async discover(): Promise<GatewayCapabilities> {
    const rt = readRuntime();
    if (rt.forceDemo) {
      this.supportsServerBunker = false;
      this.capabilities = { contractVersion: "v1", mode: "demo", live: false, apiBase: rt.apiBase, features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false } };
      return this.capabilities;
    }

    try {
      const res = await fetch(this.url("/api/v1/game/capabilities"), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const body = await res.json();
        const d = body?.data;
        if (d) {
          this.useUnifiedPrefix = true;
          this.supportsServerBunker = Boolean(d.features?.bunker);
          const mode: GatewayMode = d.configured ? (d.source === "sub2api" ? "sub2api" : "newapi") : "demo";
          this.capabilities = {
            contractVersion: String(d.contractVersion || "v1"),
            mode,
            live: Boolean(d.configured),
            apiBase: rt.apiBase,
            siteName: typeof d.siteName === "string" ? d.siteName.trim() : "",
            isSubsite: Boolean(d.isSubsite),
            features: { ranking: Boolean(d.features?.ranking), currentUser: Boolean(d.features?.currentUser), points: Boolean(d.features?.points), engagement: true, bunker: true, lottery: Boolean(d.features?.lottery) },
          };
          return this.capabilities;
        }
      }
    } catch {
      // probe embedded
    }

    try {
      const res = await fetch(this.url("/api/v1/game/ranking?period=week&limit=10"), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const body = await res.json();
        if (body?.success && body?.data) {
          this.useUnifiedPrefix = true;
          this.supportsServerBunker = false;
          this.capabilities = { contractVersion: "v1", mode: "sub2api-embedded", live: true, apiBase: rt.apiBase, features: { ranking: true, currentUser: true, points: true, engagement: true, bunker: true, lottery: true } };
          return this.capabilities;
        }
      }
    } catch {
      // demo fallback
    }

    this.supportsServerBunker = false;
    this.capabilities = { contractVersion: "v1", mode: "demo", live: false, apiBase: rt.apiBase, features: { ranking: false, currentUser: false, points: false, engagement: true, bunker: true, lottery: false } };
    return this.capabilities;
  }

  async fetchRanking(period: RankingPeriod): Promise<BunkerRankingSnapshot> {
    if (!this.capabilities.live) return this.demoRanking(period);
    const ep = this.useUnifiedPrefix ? `/api/v1/game/ranking?period=${encodeURIComponent(period)}&limit=10` : `/api/ranking?period=${encodeURIComponent(period)}&limit=10`;
    try {
      const res = await fetch(this.url(ep), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      const data = payload?.data ?? {};
      const currentUid = data.current_user?.user_id;
      const personalTokens = Math.max(0, Number(data.current_user?.tokens) || 0);
      const users = Array.isArray(data.users) ? data.users : [];
      const players: BunkerPlayer[] = users.slice(0, 10).map((row: Record<string, unknown>, idx: number) => {
        const rank = Math.max(1, Math.trunc(Number(row.rank) || idx + 1));
        const name = String(row.name || `堡主 #${rank}`);
        return {
          rank,
          userId: (row.user_id as number | string | undefined) ?? idx + 1,
          name,
          tokens: Math.max(0, Number(row.tokens) || 0),
          requests: Math.max(0, Math.trunc(Number(row.requests) || 0)),
          title: dailyTitle({ rank, userId: row.user_id as string | number | undefined, name, mode: "working" }),
          self: currentUid !== undefined && String(row.user_id ?? "") === String(currentUid),
        };
      });
      const selfTokens = personalTokens || players.find((p) => p.self)?.tokens || 0;
      const rawTopModel = String(data.current_user?.top_model || data.station_top_model || "").trim();
      const mappedFav = mapModelToSquadVip(rawTopModel);
      const favoriteVipId = String(
        data.current_user?.favorite_vip_id || data.station_favorite_vip_id || mappedFav?.vipId || "",
      ).trim();
      const favoriteModelFamily = String(
        data.current_user?.favorite_model_family || data.station_favorite_family || mappedFav?.familyLabel || "",
      ).trim();
      return {
        period,
        source: this.capabilities.mode,
        live: true,
        totalTokens: Math.max(0, Number(data.total_tokens) || 0),
        personalTokens: selfTokens,
        personalTopModel: rawTopModel,
        favoriteVipId,
        favoriteModelFamily,
        activeUsers: Math.max(0, Math.min(10, Math.round(Number(data.active_top_users) || players.length))),
        top10ThresholdTokens: Math.max(0, Number(data.top10_threshold_tokens) || 0),
        generatedAt: String(data.generated_at || new Date().toISOString()),
        players,
      };
    } catch {
      return this.demoRanking(period);
    }
  }

  private demoRanking(period: RankingPeriod): BunkerRankingSnapshot {
    const scale = period === "today" ? 0.18 : period === "month" ? 3.8 : 1;
    const players: BunkerPlayer[] = DEMO_USERS.map((u, idx) => ({
      rank: idx + 1,
      userId: u.userId,
      name: u.name,
      tokens: Math.round(u.tokens * scale),
      requests: Math.max(1, Math.round(u.requests * scale)),
      title: dailyTitle({ rank: idx + 1, userId: u.userId, name: u.name, mode: "working" }),
      self: Boolean(u.self),
    }));
    return {
      period,
      source: "demo",
      live: false,
      totalTokens: players.reduce((s, p) => s + p.tokens, 0),
      personalTokens: players.find((p) => p.self)?.tokens ?? 2_496_500,
      personalTopModel: "claude-sonnet-4",
      favoriteVipId: "cmei",
      favoriteModelFamily: "Claude",
      activeUsers: players.length,
      top10ThresholdTokens: players[players.length - 1]?.tokens ?? 0,
      generatedAt: new Date().toISOString(),
      players,
    };
  }

  private ensureLocalMaterials(): BunkerMaterialsState {
    if (!this.local.materials) this.local.materials = defaultMaterials();
    return this.local.materials;
  }

  private localBuildSpeedBonusPct(): number {
    let pct = 0;
    for (const [cid, rec] of Object.entries(this.local.crew)) {
      if (rec && rec.stars >= 3) {
        pct += CREW_PASSIVE2_MAP[cid]?.buildSpeedPct ?? 0;
      }
    }
    const seen = new Set<string>();
    for (const f of FLOOR_CATALOG) {
      if (f.id === "surface") continue;
      const fs = this.local.floors[f.id];
      if (!fs?.unlocked) continue;
      for (const cid of (fs.chips || []).slice(0, slotsForLevel(fs.level))) {
        if (seen.has(cid)) continue;
        seen.add(cid);
        const rec = this.local.chips[cid];
        const cdef = CHIP_CATALOG.find((c) => c.id === cid);
        if (rec && cdef && rec.level >= 5) {
          pct += chipSubStatsForDef(cdef).sub1BuildPct;
        }
      }
    }
    return Math.min(30, pct);
  }

  private localAwakenedAuraPct(): number {
    let count = 0;
    for (const rec of Object.values(this.local.crew)) {
      if (rec && rec.stars >= 6) count += 1;
    }
    return Math.min(40, count * 5);
  }

  private localRealmQueueCap(realm: ActiveRealm): number {
    if (realm === "bunker") {
      return this.local.floors.b5?.unlocked || this.local.era >= 2 ? 2 : 1;
    }
    if (realm === "starship") {
      const hullSlots = starshipHullClassDef(this.local.starship?.hullTier ?? 1).queueSlots;
      const legacySlots =
        this.local.starship?.decks?.bridge?.level && this.local.starship.decks.bridge.level >= 5 ? 2 : 1;
      return Math.max(hullSlots, legacySlots);
    }
    if (realm === "station") {
      return this.local.station?.modules?.command_ring?.unlocked ? 2 : 1;
    }
    return this.local.colony?.outposts?.space_elevator?.unlocked ? 2 : 1;
  }

  private settleLocalBuildQueue(nowMs = Date.now()): number {
    if (!Array.isArray(this.local.buildQueue) || this.local.buildQueue.length === 0) return 0;
    const remaining: LocalBuildJobSave[] = [];
    let completed = 0;
    for (const j of this.local.buildQueue) {
      if (j.endsAt > nowMs) {
        remaining.push(j);
        continue;
      }
      completed += 1;
      if (j.realm === "bunker") {
        if (j.kind === "unlock") {
          const prev = this.local.floors[j.targetId];
          this.local.floors[j.targetId] = { unlocked: true, level: Math.max(1, prev?.level || 1), chips: prev?.chips || [] };
          this.local.stats.totalUpgrades += 1;
          this.addLocalSeasonXp(25);
        } else if (j.kind === "upgrade") {
          const prev = this.local.floors[j.targetId];
          if (prev?.unlocked) {
            const cap = floorMaxLevelForEra(
              FLOOR_CATALOG.find((f) => f.id === j.targetId)?.maxLevel ?? 10,
              this.local.era,
            );
            prev.level = Math.min(cap, Math.max(prev.level + 1, j.targetLevel));
            this.local.stats.totalUpgrades += 1;
            this.addLocalSeasonXp(15);
          }
        } else if (j.kind === "tech") {
          const def = TECH_CATALOG.find((t) => t.id === j.targetId);
          if (def) {
            this.local.tech[j.targetId] = Math.min(def.maxLevel, Math.max((this.local.tech[j.targetId] || 0) + 1, j.targetLevel));
            this.addLocalSeasonXp(15);
          }
        }
      } else if (j.realm === "starship") {
        const st = this.ensureLocalStarship();
        if (j.kind === "unlock") {
          st.decks[j.targetId as StarshipDeckId] = { unlocked: true, level: 1 };
          this.addLocalSeasonXp(35);
        } else if (j.kind === "upgrade") {
          const slot = st.decks[j.targetId as StarshipDeckId];
          if (slot?.unlocked) slot.level = Math.min(10, Math.max(slot.level + 1, j.targetLevel));
          this.addLocalSeasonXp(25);
        } else if (j.kind === "system") {
          if (!st.systems) st.systems = { thruster_tuning: 0, bridge_matrix: 0, cargo_expansion: 0 };
          const cur = st.systems[j.targetId as StarshipSystemId] ?? 0;
          st.systems[j.targetId as StarshipSystemId] = Math.min(10, Math.max(cur + 1, j.targetLevel));
          this.addLocalSeasonXp(30);
        }
      } else if (j.realm === "station") {
        const st = this.ensureLocalStation();
        if (j.kind === "unlock") {
          st.modules[j.targetId as StationModuleId] = { unlocked: true, level: 1 };
          this.addLocalSeasonXp(40);
        } else if (j.kind === "upgrade") {
          const slot = st.modules[j.targetId as StationModuleId];
          if (slot?.unlocked) slot.level = Math.min(10, Math.max(slot.level + 1, j.targetLevel));
          this.addLocalSeasonXp(30);
        } else if (j.kind === "research") {
          const cur = st.research[j.targetId as StationResearchId] ?? 0;
          st.research[j.targetId as StationResearchId] = Math.min(10, Math.max(cur + 1, j.targetLevel));
          this.addLocalSeasonXp(35);
        }
      } else if (j.realm === "colony") {
        const col = this.ensureLocalColony();
        if (j.kind === "unlock") {
          col.outposts[j.targetId as ColonyOutpostId] = { unlocked: true, level: 1 };
          this.addLocalSeasonXp(45);
        } else if (j.kind === "upgrade") {
          const slot = col.outposts[j.targetId as ColonyOutpostId];
          if (slot?.unlocked) slot.level = Math.min(10, Math.max(slot.level + 1, j.targetLevel));
          this.addLocalSeasonXp(35);
        } else if (j.kind === "directive") {
          const cur = col.directives[j.targetId as ColonyDirectiveId] ?? 0;
          col.directives[j.targetId as ColonyDirectiveId] = Math.min(10, Math.max(cur + 1, j.targetLevel));
          this.addLocalSeasonXp(40);
        } else if (j.kind === "planet_clear" || j.kind === "planet_place" || j.kind === "planet_upgrade") {
          const gal = this.ensureLocalGalaxy(nowMs);
          const sep = j.targetId.indexOf(":");
          if (sep > 0) {
            const pid = j.targetId.slice(0, sep) as GalaxyPlanetId;
            const sub = j.targetId.slice(sep + 1);
            const ps = gal.planets[pid];
            if (ps) {
              if (j.kind === "planet_clear") {
                if (!ps.clearedObstacles.includes(sub)) ps.clearedObstacles.push(sub);
                const mats = this.ensureLocalMaterials();
                mats.chipDust += 20;
                this.addLocalSeasonXp(20);
              } else if (j.kind === "planet_place") {
                const pl = ps.placements.find((p) => p.instanceId === sub);
                if (pl) {
                  pl.underBuild = false;
                  if (pl.level < 1) pl.level = 1;
                  this.addLocalSeasonXp(30);
                }
              } else if (j.kind === "planet_upgrade") {
                const pl = ps.placements.find((p) => p.instanceId === sub);
                if (pl) {
                  pl.level = Math.min(PLANET_MAX_BUILDING_LEVEL, Math.max(pl.level + 1, j.targetLevel));
                  this.addLocalSeasonXp(25);
                }
              }
            }
          }
        }
      }
    }
    if (completed > 0) {
      this.local.buildQueue = remaining;
      saveLocal(this.local);
    }
    return completed;
  }

  private enqueueLocalBuildJob(
    realm: ActiveRealm,
    kind: BuildJobState["kind"],
    targetId: string,
    targetName: string,
    targetLevel: number,
    durationSec: number,
  ): { ok: boolean; error?: string; job?: LocalBuildJobSave } {
    this.settleLocalBuildQueue();
    const used = this.local.buildQueue.filter((j) => j.realm === realm).length;
    const cap = this.localRealmQueueCap(realm);
    if (used >= cap) {
      return { ok: false, error: `当前基地施工队列已满（${used}/${cap}），可使用算力加速或等完工后再排程` };
    }
    if (this.local.buildQueue.some((j) => j.realm === realm && j.targetId === targetId)) {
      return { ok: false, error: `${targetName} 正在施工中，请先加速或等待完工` };
    }
    const nowMs = Date.now();
    const dur = Math.max(30, Math.round(durationSec));
    const job: LocalBuildJobSave = {
      id: `job_${realm}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      realm,
      kind,
      targetId,
      targetName,
      targetLevel,
      startedAt: nowMs,
      endsAt: nowMs + dur * 1000,
      totalSec: dur,
    };
    this.local.buildQueue.push(job);
    saveLocal(this.local);
    return { ok: true, job };
  }

  private buildLocalAppData(): BunkerAppData {
    const nowMs = Date.now();
    this.settleLocalBuildQueue(nowMs);
    const weekKey = this.local.weekKey;
    const era = this.local.era;
    const buildSpeedPct = this.localBuildSpeedBonusPct();
    const awakenedAuraPct = this.localAwakenedAuraPct();
    const materials = this.ensureLocalMaterials();
    const bunkerJobs: Record<string, BuildJobState> = {};
    const queueViews: BuildJobState[] = [];
    const realmUsed: Record<ActiveRealm, number> = { bunker: 0, starship: 0, station: 0, colony: 0 };
    for (const j of this.local.buildQueue) {
      realmUsed[j.realm] += 1;
      const v = toBuildJobView(j, nowMs);
      queueViews.push(v);
      if (j.realm === "bunker") {
        bunkerJobs[`${j.kind}:${j.targetId}`] = v;
      }
    }
    const engineeringQueue: EngineeringQueueState = {
      jobs: queueViews,
      caps: {
        bunker: { used: realmUsed.bunker, max: this.localRealmQueueCap("bunker") },
        starship: { used: realmUsed.starship, max: this.localRealmQueueCap("starship") },
        station: { used: realmUsed.station, max: this.localRealmQueueCap("station") },
        colony: { used: realmUsed.colony, max: this.localRealmQueueCap("colony") },
      },
      speedupSeconds: Math.max(0, this.local.speedupSeconds || 0),
      speedupPoolCapSec: TOKEN_SPEEDUP_POOL_CAP_SEC,
      speedupDailyEarnedSec: Math.max(0, this.local.speedupDailyEarnedSec || 0),
      speedupDailyCapSec: TOKEN_SPEEDUP_DAILY_CAP_SEC,
      freeFinishThresholdSec: FREE_FINISH_THRESHOLD_SEC,
      buildSpeedBonusPct: buildSpeedPct,
    };

    const tech = TECH_CATALOG.map((def) => {
      const level = this.local.tech[def.id] || 0;
      let currentEffect = "未研发";
      if (level > 0) {
        if (def.id === "drilling") currentEffect = `建造成本 -${level * 2}%`;
        else if (def.id === "battery") currentEffect = `离线蓄能 +${level}h`;
        else if (def.id === "compound") currentEffect = `全堡产出 +${level * 4}%`;
        else if (def.id === "elevator") currentEffect = `岗位共鸣 +${level * 3}%`;
        else if (def.id === "vip_magnet") currentEffect = `天团奖励 +${level * 5}%`;
        else if (def.id === "gacha_luck") currentEffect = `高阶掉率 +${(level * 0.6).toFixed(1)}%`;
      }
      return {
        ...def,
        level,
        nextCost: techNextCost(def.baseCost, def.costMult, level, def.maxLevel),
        currentEffect,
        activeJob: bunkerJobs[`tech:${def.id}`] ?? null,
        nextBuildSec: level < def.maxLevel ? bunkerTechBuildDurationSec(level + 1, buildSpeedPct) : 0,
      };
    });

    const relics = RELIC_CATALOG.map((def) => {
      const level = this.local.relics[def.id] || 0;
      let currentEffect = "未激活";
      if (level > 0) {
        if (def.id === "relic_drill") currentEffect = `飞升初始 +${level * 80} 词元币，造价 -${level}%`;
        else if (def.id === "relic_crit") currentEffect = `1.5x 暴击概率 ${Math.min(35, level * 2)}%`;
        else if (def.id === "relic_battery") currentEffect = `离线蓄能 +${(level * 1.5).toFixed(1)}h`;
        else if (def.id === "relic_expedition") currentEffect = `耗时 -${level * 2}%，奖励 +${level * 5}%`;
        else if (def.id === "relic_troupe") currentEffect = `天团收益 +${level * 6}%`;
        else if (def.id === "relic_singularity") currentEffect = `全堡永久产速 +${level * 4}%`;
      }
      return { ...def, level, nextCost: relicNextCost(def.baseCost, def.costStep, level, def.maxLevel), currentEffect };
    });

    const relicDrillLv = this.local.relics.relic_drill || 0;
    const relicCritLv = this.local.relics.relic_crit || 0;
    const relicBatteryLv = this.local.relics.relic_battery || 0;
    const relicExpLv = this.local.relics.relic_expedition || 0;
    const relicSingularityLv = this.local.relics.relic_singularity || 0;
    const advisorId = AI_SQUAD_CATALOG.some((v) => v.id === this.local.advisorVipId) ? this.local.advisorVipId : "";
    const chipEffectMult = advisorId === "kmei" ? 1.15 : 1.0;

    const techOfflineHours = (this.local.tech.battery || 0) * 1.0 + relicBatteryLv * 1.5 + (advisorId === "dafeiyu" ? 4 : 0);
    const techResonancePct = (this.local.tech.elevator || 0) * 3;
    let critChancePct = Math.min(35, relicCritLv * 2);

    const equippedMap = new Map<string, Array<{ floorId: UndergroundFloorId; slotIndex: number }>>();
    const equippedSets: Record<ChipSetId, Set<string>> = { cryo: new Set(), slacker: new Set(), singularity: new Set() };
    const seenGlobalChips = new Set<string>();
    let globalChipPct = 0;
    let offlineHoursBonus = 0;
    let overclockChipBonus = advisorId === "gmei" ? 0.15 : 0;
    let globalCrewResonanceBonus = techResonancePct;

    for (const f of FLOOR_CATALOG) {
      if (f.id === "surface") continue;
      const fs = this.local.floors[f.id];
      if (!fs?.unlocked) continue;
      const active = (fs.chips || []).slice(0, slotsForLevel(fs.level));
      active.forEach((cid, slotIndex) => {
        const cdef = CHIP_CATALOG.find((c) => c.id === cid);
        const rec = this.local.chips[cid];
        if (!cdef || !rec || rec.count <= 0) return;
        if (!seenGlobalChips.has(cid)) {
          seenGlobalChips.add(cid);
          const sc = chipScale(rec.level) * chipEffectMult;
          const subs = chipSubStatsForDef(cdef);
          globalChipPct += Math.round(cdef.globalPct * sc);
          if (rec.level >= 5 && subs.sub1CritPct > 0) critChancePct = Math.min(45, critChancePct + subs.sub1CritPct);
          if (rec.level >= 10) {
            globalChipPct += subs.sub2GlobalPct;
            globalCrewResonanceBonus += subs.sub2ResPct;
            offlineHoursBonus += subs.sub2OfflineH;
          }
          if (rec.level >= CHIP_MAX_LEVEL) globalChipPct += 5;
          offlineHoursBonus += cdef.offlineHoursBonus;
          overclockChipBonus += Number((cdef.overclockBonus * sc).toFixed(2));
          globalCrewResonanceBonus += Math.round(cdef.crewResonancePct * sc);
        }
        equippedSets[cdef.setId].add(cid);
        const arr = equippedMap.get(cid) || [];
        arr.push({ floorId: f.id as UndergroundFloorId, slotIndex });
        equippedMap.set(cid, arr);
      });
    }

    const chipSets = CHIP_SET_DEFS.map((s) => {
      const count = equippedSets[s.id].size;
      const t2 = count >= 2;
      const t4 = count >= 4;
      if (s.id === "cryo") {
        if (t2) { critChancePct = Math.min(35, critChancePct + 5); globalChipPct += 6; }
        if (t4) { critChancePct = Math.min(35, critChancePct + 5); globalChipPct += 8; }
      } else if (s.id === "slacker") {
        if (t2) { offlineHoursBonus += 3; globalChipPct += 6; }
        if (t4) { offlineHoursBonus += 4; }
      } else if (s.id === "singularity") {
        if (t2) { globalCrewResonanceBonus += 10; globalChipPct += 8; }
        if (t4) { globalCrewResonanceBonus += 10; globalChipPct += 10; }
      }
      return {
        id: s.id,
        name: s.name,
        equippedCount: count,
        tier2Active: t2,
        tier4Active: t4,
        bonusSummary: t4 ? s.tier4Desc : s.tier2Desc,
      };
    });
    globalCrewResonanceBonus = Math.min(100, globalCrewResonanceBonus);
    overclockChipBonus = Math.min(0.15, overclockChipBonus);
    globalChipPct = Math.min(80, globalChipPct);

    const busyCrew = new Set(this.local.expeditions.map((e) => e.crewId));
    let crewPassiveGlobalPct = 0;
    let crewPassiveOfflineH = 0;
    let crewPassiveM1Pct = 0;
    const crewStarsMap: Record<string, number> = {};
    const crew = CREW_CATALOG.map((def) => {
      const rec = this.local.crew[def.id];
      const owned = Boolean(rec);
      const stars = owned ? Math.max(1, Math.min(CREW_MAX_STARS, rec.stars)) : 0;
      if (owned) crewStarsMap[def.id] = stars;
      const p2 = CREW_PASSIVE2_MAP[def.id];
      const passive2Unlocked = owned && stars >= 3;
      if (passive2Unlocked && p2) {
        crewPassiveGlobalPct += p2.globalYield ?? 0;
        crewPassiveOfflineH += p2.offlineHours ?? 0;
        crewPassiveM1Pct += p2.m1BonusPct ?? 0;
        if (p2.critPct) critChancePct = Math.min(45, critChancePct + p2.critPct);
      }
      const assignedFloor: UndergroundFloorId | "" = owned && rec.assignedFloor && this.local.floors[rec.assignedFloor]?.unlocked ? rec.assignedFloor : "";
      const resonating = Boolean(assignedFloor && (assignedFloor === def.specialtyFloor || def.id === "star_admiral"));
      const starMult = owned ? 1 + (stars - 1) * 0.16 + (stars >= 6 ? 0.12 : 0) : 0;
      const resMult = resonating ? 1 + globalCrewResonanceBonus / 100 : 0.6;
      const powerPct = owned ? Math.round(def.specialtyBonus * starMult * resMult) : def.specialtyBonus;
      const shards = owned ? rec.shards : Number(this.local.crewShards[def.id] || 0);
      const synthShards = crewSynthShards(def.rarity);
      return {
        ...def,
        owned,
        stars,
        shards,
        synthShards,
        canSynthesize: !owned && shards >= synthShards,
        nextStarShards: owned && stars < CREW_MAX_STARS ? STAR_SHARDS[stars] : null,
        nextStarReq: owned ? crewNextStarReq(stars) : null,
        grade: crewGradeForStars(stars),
        effectiveRarity: crewEffectiveRarity(def.rarity, stars),
        passive2Unlocked,
        passive2Label: p2?.label,
        passive2LabelEn: p2?.labelEn,
        crossBaseUnlocked: owned && stars >= 4,
        awakened: owned && stars >= 6,
        assignedFloor,
        resonating,
        powerPct,
        onExpedition: busyCrew.has(def.id),
      };
    });

    const chips = CHIP_CATALOG.map((def) => {
      const rec = this.local.chips[def.id];
      const owned = Boolean(rec && rec.count > 0);
      const level = owned ? Math.max(1, Math.min(CHIP_MAX_LEVEL, rec.level)) : 1;
      const req = owned ? chipNextUpgradeReq(level) : null;
      const subs = chipSubStatsForDef(def);
      return {
        ...def,
        owned,
        count: owned ? rec.count : 0,
        level,
        maxLevel: CHIP_MAX_LEVEL,
        grade: owned ? chipGradeV2(def.rarity, level) : "C",
        isUr: owned && level >= CHIP_MAX_LEVEL,
        upgradeCost: req ? req.dust : null,
        nextUpgradeReq: req,
        subStat1: subs.sub1Label,
        subStat1En: subs.sub1LabelEn,
        subStat1Unlocked: owned && level >= 5,
        subStat2: subs.sub2Label,
        subStat2En: subs.sub2LabelEn,
        subStat2Unlocked: owned && level >= 10,
        dismantleDust: chipDismantleDust(def.rarity),
        equippedOn: equippedMap.get(def.id) || [],
      };
    });

    const vips = AI_SQUAD_CATALOG.map((def) => {
      const metCount = Number(this.local.vipsMet[def.id] || 0);
      const affinityXp = Number(this.local.vipAffinity[def.id] || 0) + metCount * 10;
      const prog = affinityProgressForXp(affinityXp);
      const rank = Math.max(0, Math.min(VIP_MAX_RANK, Number(this.local.vipRank[def.id] || 0)));
      const combatXp = Math.max(0, Number(this.local.vipCombatXp[def.id] || 0));
      const cProg = vipCombatLevelFromXp(combatXp, rank);
      const rTitle = vipRankTitle(rank);
      const bReq = vipBreakthroughReq(rank);
      const canBreakthrough = Boolean(
        cProg.atRankCap &&
          bReq &&
          materials.computeBeacons >= bReq.computeBeacons &&
          materials.xenoGenes >= bReq.xenoGenes &&
          this.local.starCores >= bReq.starCores,
      );
      return {
        ...def,
        metCount,
        met: metCount > 0 || affinityXp > 0,
        affinityXp,
        affinityLevel: prog.level,
        nextAffinityXp: prog.nextXp,
        canSignAdvisor: prog.level >= 3,
        isAdvisor: advisorId === def.id,
        combatXp,
        combatLevel: cProg.level,
        combatLevelCap: vipCombatLevelCap(rank),
        combatLevelXp: cProg.curXp,
        combatNextXp: cProg.nextXp,
        rank,
        rankTitle: rTitle.zh,
        rankTitleEn: rTitle.en,
        atRankCap: cProg.atRankCap,
        breakthroughReq: bReq,
        canBreakthrough,
      };
    });

    const floorSynergyPct: Record<string, number> = {};
    const synergies = CREW_SYNERGY_DEFS.map((syn) => {
      const c1 = crew.find((c) => c.id === syn.crewIds[0]);
      const c2 = crew.find((c) => c.id === syn.crewIds[1]);
      const sameFloor = Boolean(c1?.owned && c2?.owned && c1.assignedFloor && c1.assignedFloor === c2.assignedFloor);
      const activeFloor: UndergroundFloorId | "" = sameFloor ? (c1!.assignedFloor as UndergroundFloorId) : "";
      const effSynBonus = c1 && c2 && c1.stars >= 5 && c2.stars >= 5 ? syn.bonusPct * 2 : syn.bonusPct;
      if (sameFloor) floorSynergyPct[activeFloor] = (floorSynergyPct[activeFloor] || 0) + effSynBonus;
      return {
        id: syn.id,
        name: syn.name,
        crewIds: syn.crewIds,
        crewNames: [c1?.name || syn.crewIds[0], c2?.name || syn.crewIds[1]] as [string, string],
        bonusPct: effSynBonus,
        desc: syn.desc,
        banter: syn.banter,
        activeFloor,
        active: sameFloor,
      };
    });

    const alchemyRecipes = ALCHEMY_RECIPES.map((r) => {
      const cnt = Number(this.local.alchemyCodex[r.id] || 0);
      return { ...r, count: cnt, discovered: cnt > 0 };
    });
    const alchemyDiscovered = alchemyRecipes.filter((r) => r.discovered).length;
    const alchemyCodexPct = alchemyDiscovered;
    const activeAlchemyBuffPct = this.local.alchemyBuffUntil > nowMs ? Math.min(30, this.local.alchemyBuffPct) : 0;

    const wonderProgress = computeWonderTokenBoost(1_200_000_000) + this.local.wonderContributed;
    const claimedWonder = this.local.claimedWonderTiers[weekKey] || [];
    let wonderYieldPct = 0;
    const wonderTiers = WONDER_TIERS.map((wt) => {
      const reached = wonderProgress >= wt.target;
      const contribMet = this.local.wonderContributed >= wt.minContrib;
      if (reached) wonderYieldPct = Math.max(wonderYieldPct, wt.yieldPct);
      const claimed = claimedWonder.includes(wt.tier);
      return {
        tier: wt.tier,
        target: wt.target,
        minContrib: wt.minContrib,
        rewardSummary: wt.rewardSummary,
        reached,
        contribMet,
        claimed,
        claimable: reached && contribMet && !claimed,
      };
    });

    const crewCollected = crew.filter((c) => c.owned).length;
    const chipsCollected = chips.filter((c) => c.owned).length;
    const vipsMet = vips.filter((v) => v.met).length;
    const affinityBonusPct = vips.reduce((s, v) => s + Math.max(0, v.affinityLevel - 1), 0);
    const advisorYieldPct =
      advisorId === "gmei" ? 10 : advisorId === "hajimi" || advisorId === "cmei" || advisorId === "doubao" || advisorId === "kmei" ? 8 : advisorId === "luna-lab" ? 6 : 0;
    const nightOwlActive = isNightOwlNow(nowMs);
    const nightOwlPct = nightOwlActive ? 10 : 0;
    const feverActive = this.local.feverUntil > nowMs;
    const feverMult = feverActive ? Math.min(1.6, Math.max(1.15, this.local.feverMultiplier || 1.15)) : 1.0;
    const alchemyMasterActive = alchemyDiscovered >= ALCHEMY_RECIPES.length;
    const alchemyMasterPct = alchemyMasterActive ? 6 : 0;
    const maxDailyAlchemy = alchemyMasterActive ? MAX_DAILY_ALCHEMY + 1 : MAX_DAILY_ALCHEMY;
    const overdriveRank = this.local.coreOverdriveRank || 0;
    const overdriveYieldPct = overdriveRank * 2;
    const overdriveProsperity = overdriveRank * 80;
    const eraCostMult = eraCostMultiplier(era);
    const safeDrillDiscount = Math.min(0.36, (this.local.tech.drilling || 0) * 0.02 + relicDrillLv * 0.01 + (advisorId === "cmei" ? 0.05 : 0));

    const achievementBonusPct = this.local.claimedAchievements.length;
    const medalBonusPct = this.local.streak.monthlyMedals * 3 + this.local.season.completedSeasons * 5;
    const starCoreBonusPct = starCoreBonusPctForCount(this.local.starCores) + relicSingularityLv * 4;
    const permanentBonusPct =
      crewCollected +
      chipsCollected +
      vipsMet +
      (crewCollected === CREW_CATALOG.length ? 8 : 0) +
      (chipsCollected === CHIP_CATALOG.length ? 8 : 0) +
      (vipsMet === AI_SQUAD_CATALOG.length ? 10 : 0) +
      achievementBonusPct +
      medalBonusPct +
      starCoreBonusPct +
      alchemyCodexPct +
      alchemyMasterPct +
      affinityBonusPct +
      overdriveYieldPct;
    const activeVipBuffPct = this.local.activeVipBuffUntil > nowMs ? Math.min(30, this.local.activeVipBuffPct) : 0;
    const demoOverclock = computeOverclock(2_496_500, Number(overclockChipBonus.toFixed(2)));
    const stationCross = computeLocalStationCrossBonuses(this.local.station);
    const colonyCross = computeLocalColonyCrossBonuses(this.local.colony);
    const { galaxy: galaxyView, cross: galaxyCross } = computeLocalGalaxyView({
      raw: this.local.galaxy,
      colony: this.local.colony,
      starship: this.local.starship,
      station: this.local.station,
      materials: this.ensureLocalMaterials(),
      vipRank: this.local.vipRank,
      crew: this.local.crew,
      bunkerBuildSpeedPct: buildSpeedPct,
      buildQueue: this.local.buildQueue,
      nowMs,
    });
    colonyCross.bunkerYieldPct += galaxyCross.globalYieldPct;
    colonyCross.starshipYieldPct += galaxyCross.globalYieldPct;
    colonyCross.stationYieldPct += galaxyCross.globalYieldPct;
    colonyCross.offlineBonusHours += galaxyCross.offlineBonusHrs;
    const starshipBunkerBonusPct = computeLocalStarshipBunkerBonus(this.local.starship, this.local.vipAffinity, this.local.vipRank);
    const globalRawBonusPct =
      globalChipPct +
      (this.local.tech.compound || 0) * 4 +
      permanentBonusPct +
      activeVipBuffPct +
      activeAlchemyBuffPct +
      advisorYieldPct +
      wonderYieldPct +
      nightOwlPct +
      crewPassiveGlobalPct +
      awakenedAuraPct +
      starshipBunkerBonusPct +
      stationCross.bunkerYieldPct +
      colonyCross.bunkerYieldPct;
    const globalEffectiveBonusPct = softCapYieldBonusPct(globalRawBonusPct);

    const demoActiveModels: ActiveModelCoder[] = [
      {
        model: "claude-sonnet-4-5",
        displayName: "claude-sonnet-4-5",
        vipId: "cmei",
        vipName: "C 妹",
        vipTitle: "架构洁癖大小姐",
        spriteIndex: 1,
        accentColor: "#c97b63",
        family: "Claude",
        tokens24h: 1_240_000,
        tokens7d: 6_850_000,
        requests24h: 184,
        lastUsedAt: nowMs - 2 * 60_000,
        activeNow: true,
        statusText: "热敲中",
      },
      {
        model: "gpt-5-codex",
        displayName: "gpt-5-codex",
        vipId: "hajimi",
        vipName: "哈吉米",
        vipTitle: "电子猫娘",
        spriteIndex: 0,
        accentColor: "#ff70a6",
        family: "OpenAI GPT",
        tokens24h: 980_000,
        tokens7d: 4_120_000,
        requests24h: 142,
        lastUsedAt: nowMs - 6 * 60_000,
        activeNow: true,
        statusText: "热敲中",
      },
      {
        model: "gemini-2.5-pro",
        displayName: "gemini-2.5-pro",
        vipId: "gmei",
        vipName: "G 妹",
        vipTitle: "银发白龙御姐",
        spriteIndex: 2,
        accentColor: "#5b8def",
        family: "Gemini",
        tokens24h: 520_000,
        tokens7d: 2_640_000,
        requests24h: 64,
        lastUsedAt: nowMs - 3 * 3600_000,
        activeNow: false,
        statusText: "今日活跃",
      },
      {
        model: "deepseek-r1",
        displayName: "deepseek-r1",
        vipId: "dafeiyu",
        vipName: "大肥鱼",
        vipTitle: "干饭鲸鱼娘",
        spriteIndex: 3,
        accentColor: "#38bdf8",
        family: "DeepSeek",
        tokens24h: 0,
        tokens7d: 1_480_000,
        requests24h: 0,
        lastUsedAt: nowMs - 28 * 3600_000,
        activeNow: false,
        statusText: "本周在岗",
      },
    ];
    const modelHubBonusPct =
      demoActiveModels.slice(0, 5).reduce((acc, m) => acc + 5 + (m.activeNow ? 5 : 0), 0) +
      crewPassiveM1Pct +
      vips.reduce((acc, v) => acc + (v.rank ?? 0) * 4, 0);

    const capstone = eraCapstoneSpec(era);
    let unlockedCount = 0;
    let unlockedUnderground = 0;
    let totalLevel = 0;
    let totalUndergroundLevel = 0;
    let b10Level = 0;
    let curCapstoneLevel = 0;
    let baseHourlyYield = 0;
    let preOverclockHourlyYield = 0;
    let hourlyYield = 0;
    let deepestCode = "B1";

    const floors: BunkerFloorState[] = FLOOR_CATALOG.map((def, floorIdx) => {
      const eraLocked = (def.minEra ?? 1) > era;
      const cur = this.local.floors[def.id] ?? { unlocked: false, level: 0, chips: [] };
      const unlocked = !eraLocked && (def.id === "surface" || def.id === "m1" ? true : Boolean(cur.unlocked));
      const maxLevel = floorMaxLevelForEra(def.maxLevel, era);
      const level = unlocked ? Math.max(1, Math.min(maxLevel, cur.level || 1)) : 0;
      const crewSlots = def.id === "surface" ? 0 : unlocked ? slotsForLevel(level) : 0;
      const chipSlots = def.id === "surface" ? 0 : unlocked ? slotsForLevel(level) : 0;
      const assignedCrew = crew.filter((c) => c.assignedFloor === def.id);
      const equippedChips = unlocked && def.id !== "surface" ? (cur.chips || []).slice(0, chipSlots) : [];
      const milestoneMult = unlocked ? floorMilestoneMultiplier(level) : 1;
      const nextMilestone = unlocked ? nextFloorMilestone(level, maxLevel) : null;
      let effectiveYield = 0;
      if (unlocked) {
        unlockedCount += 1;
        if (def.id !== "surface" && !def.isModelHub) {
          unlockedUnderground += 1;
          totalUndergroundLevel += level;
          deepestCode = def.code;
        }
        if (def.id === "b10") b10Level = level;
        if (def.id === capstone.floorId) curCapstoneLevel = level;
        totalLevel += level;
        const floorBase = Math.round(level * def.yieldPerLevel * milestoneMult);
        baseHourlyYield += floorBase;
        const crewPct = assignedCrew.reduce((s, c) => s + c.powerPct, 0) + (floorSynergyPct[def.id] || 0);
        const localChipPct = equippedChips.reduce((s, cid) => {
          const cdef = CHIP_CATALOG.find((c) => c.id === cid);
          const rec = this.local.chips[cid];
          if (!cdef || !rec) return s;
          const subs = chipSubStatsForDef(cdef);
          const sub1 = rec.level >= 5 ? subs.sub1FloorPct : 0;
          return s + Math.round(cdef.floorPct * chipScale(rec.level) * chipEffectMult) + sub1;
        }, 0);
        const liveModelPct = def.isModelHub ? modelHubBonusPct : 0;
        const floorEffPct = softCapYieldBonusPct(crewPct + localChipPct + liveModelPct + globalRawBonusPct);
        const preOC = Math.max(floorBase, Math.round(floorBase * (1 + floorEffPct / 100) * feverMult));
        preOverclockHourlyYield += preOC;
        effectiveYield = Math.max(preOC, Math.round(preOC * demoOverclock.totalMultiplier));
        hourlyYield += effectiveYield;
      }
      const rawNext = unlocked && level < maxLevel ? floorUpgradeCostForLevel(def, level) : null;
      const nextUpgradeCost = rawNext !== null ? Math.max(10, Math.round(rawNext * eraCostMult * (1 - safeDrillDiscount))) : null;
      const discountedUnlockCost = def.unlockCost > 0 ? Math.max(10, Math.round(def.unlockCost * eraCostMult * (1 - safeDrillDiscount))) : 0;
      const activeJob = bunkerJobs[`upgrade:${def.id}`] ?? bunkerJobs[`unlock:${def.id}`] ?? null;
      const nextBuildSec = !unlocked && !eraLocked
        ? bunkerFloorBuildDurationSec(floorIdx, 1, true, buildSpeedPct)
        : unlocked && level < maxLevel
          ? bunkerFloorBuildDurationSec(floorIdx, level + 1, false, buildSpeedPct)
          : 0;
      return {
        ...def,
        maxLevel,
        unlocked,
        eraLocked,
        level,
        milestoneMult,
        nextMilestone,
        discountedUnlockCost,
        tierName: eraLocked
          ? `纪元 ${def.minEra} 飞升解锁`
          : unlocked
            ? def.tierNames[Math.min(def.tierNames.length - 1, level - 1)]
            : "未开挖岩层",
        nextUpgradeCost,
        crewSlots,
        chipSlots,
        assignedCrewIds: assignedCrew.map((c) => c.id),
        equippedChipIds: equippedChips,
        effectiveYield,
        activeJob,
        nextBuildSec,
      };
    });

    const starSum = crew.reduce((s, c) => s + c.stars, 0);
    const techSum = tech.reduce((s, t) => s + t.level, 0);
    const prosperity = unlockedCount * 40 + totalLevel * 35 + starSum * 25 + chipsCollected * 20 + vipsMet * 30 + techSum * 20 + overdriveProsperity;
    const offlineCapHours = Math.min(48, Number((8 + offlineHoursBonus + techOfflineHours + crewPassiveOfflineH + stationCross.offlineBonusHours + colonyCross.offlineBonusHours).toFixed(1)));
    const elapsedH = Math.max(0, Math.min(offlineCapHours, (nowMs - this.local.lastCollectAt) / 3600000));
    const pendingCollect = Math.max(0, Math.floor(elapsedH * hourlyYield));

    const reqUnderground = capstone.diggableCount;
    const reqCapstoneLevel = floorMaxLevelForEra(10, era);
    const reqTotalUndergroundLevel = Math.round(reqUnderground * reqCapstoneLevel * 0.7);
    const reqProsperity = 2800 + (era - 1) * 1800;
    const canAscend =
      unlockedUnderground >= reqUnderground &&
      curCapstoneLevel >= reqCapstoneLevel &&
      totalUndergroundLevel >= reqTotalUndergroundLevel &&
      prosperity >= reqProsperity;
    const ascendRewardCores = canAscend
      ? Math.max(3, 2 + era + Math.max(0, Math.floor((totalUndergroundLevel - reqTotalUndergroundLevel) / 10)) + Math.floor(overdriveRank / 5))
      : 0;
    const eraTitle = ERA_TITLES[Math.min(ERA_TITLES.length - 1, era - 1)];
    const nextEraTitle = ERA_TITLES[Math.min(ERA_TITLES.length - 1, era)];
    const nextEraNewFloors = nextEraUnlockLabels(era);
    const demoAirdropRemaining = Math.max(0, AIRDROP_MAX_DAILY_CRATES - this.local.airdropClaimsToday);
    const demoAirdropCrates = this.local.airdropClaimsToday === 0 ? Math.min(demoAirdropRemaining, 2) : 0;

    const seasonLevel = Math.min(SEASON_MAX_LEVEL, Math.floor(this.local.season.xp / SEASON_XP_PER_LEVEL));
    const seasonCurrentLevelXp = seasonLevel >= SEASON_MAX_LEVEL ? SEASON_XP_PER_LEVEL : this.local.season.xp % SEASON_XP_PER_LEVEL;
    const seasonRewards = Array.from({ length: SEASON_MAX_LEVEL }, (_, i) => {
      const lv = i + 1;
      const rw = seasonRewardForLevel(lv);
      const unlockedLv = seasonLevel >= lv;
      const claimed = this.local.season.claimedLevels.includes(lv);
      return { ...rw, unlocked: unlockedLv, claimed, claimable: unlockedLv && !claimed };
    });

    const metricMap: Record<string, number> = {
      unlockedUnderground,
      totalUpgrades: this.local.stats.totalUpgrades,
      lifetimePoints: this.local.stats.lifetimePoints,
      crewCollected,
      expeditionsDone: this.local.stats.expeditionsDone,
      chipsCollected,
      vipsMet,
      totalCheckins: this.local.streak.totalCheckins,
      era,
    };
    const achievementList = ACHIEVEMENT_DEFS.map((a) => {
      const rawProgress = Math.max(0, metricMap[a.metric] || 0);
      const completed = rawProgress >= a.target;
      const claimed = this.local.claimedAchievements.includes(a.id);
      return { ...a, progress: Math.min(a.target, rawProgress), rawProgress, completed, claimed, claimable: completed && !claimed };
    });

    const maxExpSlots = relicExpLv >= 4 ? 3 : 2;
    const expDurMult = Math.max(0.5, (1 - relicExpLv * 0.02) * (advisorId === "xiaoman" ? 0.85 : 1));
    const expRewMult = 1 + relicExpLv * 0.05 + (advisorId === "xiaoman" ? 0.12 : 0);
    const activeExp = this.local.expeditions.map((e) => {
      const m = EXPEDITION_DEFS.find((x) => x.id === e.missionId) || EXPEDITION_DEFS[0];
      const c = CREW_CATALOG.find((x) => x.id === e.crewId);
      const remainingSec = Math.max(0, Math.ceil((e.endsAt - nowMs) / 1000));
      return {
        id: e.id,
        missionId: e.missionId,
        missionName: m.name,
        crewId: e.crewId,
        crewName: c?.name || e.crewId,
        startedAt: e.startedAt,
        endsAt: e.endsAt,
        remainingSec,
        ready: remainingSec <= 0,
      };
    });

    const quests = [
      { key: "checkin", label: "每日开堡签到", description: "连签逐日递增 + 1 扭蛋币 + 120 经验，同步触发站内签到积分", rewardPoints: 15, done: this.local.checkin },
      { key: "bunker_upgrade", label: "建设升级一层", description: "排程开挖或升级任意楼层（+10 词元币 + 45 经验）", rewardPoints: 10, done: this.local.upgradesToday > 0 },
      { key: "practice_clear", label: "极限压测抢修", description: "参与 30 秒压测救火达 500 分（+15 词元币 + 8 站内积分）", rewardPoints: 15, done: this.local.practiceClear },
      { key: "boss_poke", label: "汇报牛老板", description: "点击 B1 牛老板互动满 10 次（+5 词元币 + 3 站内积分）", rewardPoints: 5, done: this.local.bossPoke },
      { key: "kudos_give", label: "请同站喝咖啡", description: "给榜上大佬送一杯冰红茶（+5 词元币 + 2 站内积分）", rewardPoints: 5, done: this.local.kudosGive },
    ];

    const leaderboard = [
      { rank: 1, userId: 101, name: "马力全开", deepestCode: "B10", totalLevel: 84, prosperity: 3680, era: 2, coreOverdriveRank: 4 },
      { rank: 2, userId: 102, name: "深地掘进王", deepestCode: "B8", totalLevel: 52, prosperity: 2320, era: 1, coreOverdriveRank: 0 },
      { rank: 3, userId: 103, name: "液冷老工程师", deepestCode: "B6", totalLevel: 34, prosperity: 1540, era: 1, coreOverdriveRank: 0 },
      { rank: 4, userId: 106, name: "我的地堡", deepestCode, totalLevel, prosperity, era, coreOverdriveRank: overdriveRank, self: true },
    ]
      .sort((a, b) => (b.era ?? 1) - (a.era ?? 1) || b.prosperity - a.prosperity)
      .map((r, i) => ({ ...r, rank: i + 1 }));

    const practiceLeaderboard = [
      { rank: 1, userId: 101, name: "马力全开", score: 1620 },
      { rank: 2, userId: 102, name: "深地掘进王", score: 1180 },
      { rank: 3, userId: 103, name: "液冷老工程师", score: 860 },
      ...(this.local.weekBest > 0 ? [{ rank: 4, userId: 106, name: "我的地堡", score: this.local.weekBest, self: true }] : []),
    ]
      .sort((a, b) => b.score - a.score)
      .map((r, i) => ({ ...r, rank: i + 1 }));

    return {
      day: this.local.day,
      weekKey,
      points: this.local.points,
      pointsLabel: "词元币",
      sitePoints: null,
      siteCheckedIn: null,
      myPracticeBest: this.local.allTimeBest,
      myPracticeWeekBest: this.local.weekBest,
      practiceLeaderboard,
      quests,
      completedQuestCount: quests.filter((q) => q.done).length,
      totalQuestCount: quests.length,
      kudosGivenToday: this.local.kudosGive,
      stationKudos: { ...this.local.stationKudos },
      eventsHandledToday: this.local.eventsHandled,
      maxDailyEvents: MAX_DAILY_EVENTS,
      bunker: {
        floors,
        unlockedCount,
        totalFloors: FLOOR_CATALOG.length,
        totalLevel,
        deepestCode,
        prosperity,
        baseHourlyYield,
        preOverclockHourlyYield,
        hourlyYield,
        rawBonusPct: globalRawBonusPct,
        effectiveBonusPct: globalEffectiveBonusPct,
        offlineCapHours,
        pendingCollect,
        vipInvites: this.local.vipInvites,
        activeVipBuffUntil: this.local.activeVipBuffUntil > nowMs ? this.local.activeVipBuffUntil : 0,
        activeVipBuffPct,
        overclockChipBonus: Number(overclockChipBonus.toFixed(2)),
        overclock: demoOverclock,
        tokenAirdrop: {
          lifetimeTokens: 1_240_000,
          tokensPerCrate: AIRDROP_TOKENS_PER_CRATE,
          pendingTokens: demoAirdropCrates * AIRDROP_TOKENS_PER_CRATE + 240_000,
          claimableCrates: demoAirdropCrates,
          claimedToday: this.local.airdropClaimsToday,
          maxDailyCrates: AIRDROP_MAX_DAILY_CRATES,
          pointsPerCrate: AIRDROP_POINTS_PER_CRATE,
          nextCratePct: demoAirdropCrates > 0 ? 100 : 48,
          ready: demoAirdropCrates > 0,
        },
        coreOverdrive: {
          rank: overdriveRank,
          maxRank: CORE_OVERDRIVE_MAX_RANK,
          unlocked: unlockedUnderground >= 10 && b10Level >= 10,
          unlockHint: "开挖全部 10 层并将 B10 升至 Lv.10 后激活终局调谐",
          nextCost: overdriveRank < CORE_OVERDRIVE_MAX_RANK ? coreOverdriveCost(overdriveRank) : null,
          yieldBonusPct: overdriveYieldPct,
          prosperityBonus: overdriveProsperity,
          badgeTitle: overdriveRank > 0 ? `超频阶位 +${overdriveRank}` : "未启动",
        },
        activeModels: demoActiveModels,
        modelHubBonusPct,
        economyVersion: this.local.economyVersion || ECONOMY_VERSION,
        rules: {
          bossPokeHits: BOSS_POKE_HITS_THRESHOLD,
          practicePassScore: PRACTICE_PASS_SCORE_THRESHOLD,
          stressMaxScore: STRESS_GRADE_TABLE[0].minScore,
          vipMaxBatchInvite: VIP_MAX_BATCH_INVITE,
          siteMilestoneB5Points: SITE_MILESTONE_B5_POINTS,
          siteMilestoneB10Points: SITE_MILESTONE_B10_POINTS,
          siteMilestoneAscendPoints: SITE_MILESTONE_ASCEND_POINTS,
          siteMilestoneAlchemyPoints: SITE_MILESTONE_ALCHEMY_POINTS,
        },
        crew,
        chips,
        tech,
        vips,
        gacha: {
          tickets: this.local.gacha.tickets,
          ticketOnly: true,
          exchangeToday: this.local.ticketExchangesToday || 0,
          exchangeCap: TICKET_EXCHANGE_DAILY_CAP,
          nextExchangeCost:
            (this.local.ticketExchangesToday || 0) < TICKET_EXCHANGE_DAILY_CAP
              ? TICKET_EXCHANGE_COSTS[this.local.ticketExchangesToday || 0]
              : null,
          singleCost: GACHA_SINGLE_COST,
          tenCost: GACHA_TEN_COST,
          fiftyCost: GACHA_FIFTY_COST,
          hundredCost: GACHA_HUNDRED_COST,
          totalRolls: this.local.gacha.totalRolls,
          pitySr: this.local.gacha.pitySr,
          pitySrCap: GACHA_SR_PITY_CAP,
          pitySsr: this.local.gacha.pitySsr,
          pitySsrCap: advisorId === "hajimi" ? GACHA_HAJIMI_SSR_PITY_CAP : GACHA_SSR_PITY_CAP,
        },
        codex: {
          crewCollected,
          crewTotal: CREW_CATALOG.length,
          chipsCollected,
          chipsTotal: CHIP_CATALOG.length,
          vipsMet,
          vipsTotal: AI_SQUAD_CATALOG.length,
          permanentBonusPct,
          achievementBonusPct,
          medalBonusPct,
          starCoreBonusPct,
        },
        claimedMilestones: this.local.claimedMilestones[weekKey] || [],
        leaderboard,
        prestige: {
          era,
          eraTitle,
          nextEraTitle,
          nextEraNewFloors,
          starCores: this.local.starCores,
          totalStarCoresEarned: this.local.totalStarCoresEarned,
          starCoreBonusPct,
          canAscend,
          reqProsperity,
          reqUnderground,
          unlockedUnderground,
          reqCapstoneFloorId: capstone.floorId,
          reqCapstoneCode: capstone.floorCode,
          reqCapstoneLevel,
          curCapstoneLevel,
          reqB10Level: reqCapstoneLevel,
          curB10Level: curCapstoneLevel,
          reqTotalUndergroundLevel,
          curTotalUndergroundLevel: totalUndergroundLevel,
          eraCostMult,
          ascendRewardCores,
          critChancePct,
          relics,
        },
        streak: {
          ...this.local.streak,
          nextMilestoneDay: Math.ceil((this.local.streak.totalCheckins + 1) / 30) * 30,
        },
        season: {
          monthKey: this.local.season.monthKey,
          xp: this.local.season.xp,
          level: seasonLevel,
          maxLevel: SEASON_MAX_LEVEL,
          xpPerLevel: SEASON_XP_PER_LEVEL,
          currentLevelXp: seasonCurrentLevelXp,
          completedSeasons: this.local.season.completedSeasons,
          claimableCount: seasonRewards.filter((r) => r.claimable).length,
          rewards: seasonRewards,
        },
        expeditions: {
          maxSlots: maxExpSlots,
          active: activeExp,
          readyCount: activeExp.filter((e) => e.ready).length,
          catalog: EXPEDITION_DEFS.map((m) => ({
            ...m,
            effectiveDurationSec: Math.max(60, Math.round(m.durationSec * expDurMult)),
            effectivePoints: Math.round(m.points * expRewMult),
          })),
        },
        achievements: {
          list: achievementList,
          claimedCount: this.local.claimedAchievements.length,
          totalCount: ACHIEVEMENT_DEFS.length,
          claimableCount: achievementList.filter((a) => a.claimable).length,
        },
        advisorVipId: advisorId,
        vipGiftCost: VIP_GIFT_COST,
        vipGiftsToday: this.local.vipGiftsToday,
        maxDailyVipGifts: MAX_DAILY_VIP_GIFTS,
        fever: {
          active: feverActive,
          until: feverActive ? this.local.feverUntil : 0,
          remainingSec: feverActive ? Math.max(0, Math.ceil((this.local.feverUntil - nowMs) / 1000)) : 0,
          multiplier: feverMult,
          drillPending: Boolean(this.local.feverDrillPending && this.local.feverDrillExpiresAt > nowMs),
          drillExpiresAt: this.local.feverDrillExpiresAt,
          stressTestsToday: this.local.stressTestsToday,
          maxDailyStressTests: MAX_DAILY_STRESS_TESTS,
          freeAvailable: this.local.stressTestsToday === 0,
          nextCost: this.local.stressTestsToday < MAX_DAILY_STRESS_TESTS ? STRESS_TEST_COSTS[this.local.stressTestsToday] : null,
        },
        chipSets,
        synergies,
        alchemy: {
          brewsToday: this.local.alchemyToday,
          maxDailyBrews: maxDailyAlchemy,
          freeAvailable: alchemyMasterActive ? this.local.alchemyToday <= 1 : this.local.alchemyToday === 0,
          nextCost: alchemyMasterActive && this.local.alchemyToday <= 1 ? 0 : this.local.alchemyToday < ALCHEMY_COSTS.length ? ALCHEMY_COSTS[this.local.alchemyToday] : ALCHEMY_COSTS[ALCHEMY_COSTS.length - 1],
          activeBuffUntil: this.local.alchemyBuffUntil > nowMs ? this.local.alchemyBuffUntil : 0,
          activeBuffPct: activeAlchemyBuffPct,
          discoveredCount: alchemyDiscovered,
          totalRecipes: ALCHEMY_RECIPES.length,
          codexBonusPct: alchemyCodexPct + alchemyMasterPct,
          masterBonusActive: alchemyMasterActive,
          triedCombos: { ...this.local.alchemyCombos },
          recipes: alchemyRecipes,
        },
        wonder: {
          weekKey,
          progress: wonderProgress,
          myContributed: this.local.wonderContributed,
          contributesToday: this.local.wonderContribsToday,
          maxDailyContributes: MAX_DAILY_WONDER_CONTRIBS,
          contributeCost: WONDER_CONTRIBUTE_COST,
          globalYieldPct: wonderYieldPct,
          tiers: wonderTiers,
        },
        social: {
          helpsToday: this.local.helpedTargetsToday.length,
          maxDailyHelps: MAX_DAILY_NEIGHBOR_HELPS,
          helpedTargetsToday: this.local.helpedTargetsToday,
          recentLogs: this.local.neighborLogs,
        },
        nightOwlActive,
        materials: { ...materials },
        engineeringQueue,
        awakenedAuraPct,
      },
      starship: computeLocalStarshipView({
        raw: this.local.starship,
        curUnderground: unlockedUnderground,
        era,
        points: this.local.points,
        overclockMult: demoOverclock.totalMultiplier,
        vipsMet: this.local.vipsMet,
        vipAffinity: this.local.vipAffinity,
        vipRank: this.local.vipRank,
        stationYieldPct: stationCross.starshipYieldPct + colonyCross.starshipYieldPct,
        stationVoyagePct: stationCross.starshipVoyagePct,
        stationOfflineBonusHours: stationCross.offlineBonusHours + colonyCross.offlineBonusHours,
        awakenedAuraPct,
        buildSpeedPct: Math.min(40, buildSpeedPct + galaxyCross.buildSpeedPct),
        buildQueue: this.local.buildQueue,
        materials,
        starCores: this.local.starCores,
        hullClasses: STARSHIP_HULL_CLASS_CATALOG,
        nowMs,
      }),
      station: computeLocalStationView({
        raw: this.local.station,
        starshipRaw: this.local.starship,
        points: this.local.points,
        overclockMult: demoOverclock.totalMultiplier,
        dayKey: this.local.day,
        weekKey,
        colonyYieldPct: colonyCross.stationYieldPct,
        colonyOfflineBonusHours: colonyCross.offlineBonusHours,
        awakenedAuraPct,
        buildSpeedPct,
        buildQueue: this.local.buildQueue,
        helium3: this.local.colony?.helium3 ?? 0,
        crewStars: crewStarsMap,
        nowMs,
      }),
      colony: computeLocalColonyView({
        raw: this.local.colony,
        stationRaw: this.local.station,
        starshipRaw: this.local.starship,
        overclockMult: demoOverclock.totalMultiplier,
        dayKey: this.local.day,
        weekKey,
        awakenedAuraPct,
        buildSpeedPct: Math.min(40, buildSpeedPct + galaxyCross.buildSpeedPct),
        buildQueue: this.local.buildQueue,
        nowMs,
      }),
      galaxy: galaxyView,
    };
  }

  private mapServerView(d: Record<string, unknown>): BunkerAppData {
    const fallback = this.buildLocalAppData();
    const rawB = (d.bunker ?? {}) as Partial<BunkerAppData["bunker"]>;
    const b: BunkerAppData["bunker"] = {
      ...fallback.bunker,
      ...rawB,
      prestige: { ...fallback.bunker.prestige, ...(rawB.prestige ?? {}) },
      streak: rawB.streak ?? fallback.bunker.streak,
      season: rawB.season ?? fallback.bunker.season,
      expeditions: rawB.expeditions ?? fallback.bunker.expeditions,
      achievements: rawB.achievements ?? fallback.bunker.achievements,
      fever: { ...fallback.bunker.fever, ...(rawB.fever ?? {}) },
      chipSets: rawB.chipSets ?? fallback.bunker.chipSets,
      synergies: rawB.synergies ?? fallback.bunker.synergies,
      alchemy: { ...fallback.bunker.alchemy, ...(rawB.alchemy ?? {}) },
      wonder: rawB.wonder ?? fallback.bunker.wonder,
      social: rawB.social ?? fallback.bunker.social,
      overclock: rawB.overclock ?? fallback.bunker.overclock,
      tokenAirdrop: rawB.tokenAirdrop ?? fallback.bunker.tokenAirdrop,
      coreOverdrive: rawB.coreOverdrive ?? fallback.bunker.coreOverdrive,
      activeModels: Array.isArray(rawB.activeModels) ? rawB.activeModels : [],
      modelHubBonusPct: Number(rawB.modelHubBonusPct ?? 0),
      rules: { ...fallback.bunker.rules!, ...(rawB.rules ?? {}) },
      gacha: { ...fallback.bunker.gacha, ...(rawB.gacha ?? {}) },
      materials: { ...defaultMaterials(), ...(rawB.materials ?? {}) },
      engineeringQueue: rawB.engineeringQueue ?? fallback.bunker.engineeringQueue,
      awakenedAuraPct: Number(rawB.awakenedAuraPct ?? fallback.bunker.awakenedAuraPct ?? 0),
    };
    return {
      day: String(d.day || fallback.day),
      weekKey: String(d.weekKey || fallback.weekKey),
      points: Number(d.gamePoints ?? fallback.points),
      pointsLabel: "词元币",
      sitePoints: typeof d.sitePoints === "number" ? d.sitePoints : null,
      siteCheckedIn: typeof d.siteCheckedIn === "boolean" ? d.siteCheckedIn : null,
      myPracticeBest: Number(d.myPracticeBest ?? 0),
      myPracticeWeekBest: Number(d.myPracticeWeekBest ?? 0),
      practiceLeaderboard: Array.isArray(d.practiceLeaderboard) ? (d.practiceLeaderboard as BunkerAppData["practiceLeaderboard"]) : [],
      quests: Array.isArray(d.quests) ? (d.quests as BunkerAppData["quests"]) : fallback.quests,
      completedQuestCount: Number(d.completedQuestCount ?? fallback.completedQuestCount),
      totalQuestCount: Number(d.totalQuestCount ?? fallback.totalQuestCount),
      kudosGivenToday: Boolean(d.kudosGivenToday),
      stationKudos: (d.stationKudos as Record<string, number>) ?? fallback.stationKudos,
      eventsHandledToday: Number(d.eventsHandledToday ?? 0),
      maxDailyEvents: Number(d.maxDailyEvents ?? 15),
      bunker: b,
      starship: (d.starship as StarshipState | undefined) ?? fallback.starship,
      station: (d.station as StationState | undefined) ?? fallback.station,
      colony: (d.colony as ColonyState | undefined) ?? fallback.colony,
      galaxy: (d.galaxy as GalaxyState | undefined) ?? fallback.galaxy,
    };
  }

  private async postBunker(path: string, payload: Record<string, unknown>): Promise<{ ok: boolean; body: Record<string, unknown> }> {
    try {
      const res = await fetch(this.url(path), {
        method: "POST",
        credentials: "include",
        headers: this.headers(true),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { ok: res.ok && body.success !== false, body };
    } catch {
      return { ok: false, body: { message: "网络异常，操作未生效，请检查连接后重试" } };
    }
  }

  async fetchBunker(stationTokens = 0): Promise<BunkerAppData> {
    if (this.supportsServerBunker) {
      try {
        const qs = stationTokens > 0 ? `?stationTokens=${Math.round(stationTokens)}` : "";
        const res = await fetch(this.url(`/api/v1/game/bunker${qs}`), { credentials: "include", headers: this.headers(), signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const body = await res.json();
          if (body?.data) return this.mapServerView(body.data);
        }
      } catch {
        // local fallback
      }
    }
    return this.buildLocalAppData();
  }

  async unlockFloor(floorId: FloorId): Promise<{ ok: boolean; message: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/unlock", { floorId });
      if (!ok) return { ok: false, message: String(body.message || "开挖失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const sitePts = Number(d.sitePointsAwarded || 0);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        sitePointsAwarded: sitePts,
        message: d.queued && job
          ? `${floorId.toUpperCase()} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}${job.freeFinish ? " · 可免费秒完" : ""}）`
          : `${floorId.toUpperCase()} 开挖完成（+25 赛季经验${sitePts > 0 ? ` · 站内积分 +${sitePts}` : ""}）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const idx = FLOOR_CATALOG.findIndex((f) => f.id === floorId);
    const def = FLOOR_CATALOG[idx];
    if (!def) return { ok: false, message: "未知楼层", data: this.buildLocalAppData() };
    if ((def.minEra ?? 1) > this.local.era) {
      return { ok: false, message: `需先飞升至纪元 ${def.minEra} 才可掘进「${def.code} ${def.name}」`, data: this.buildLocalAppData() };
    }
    if (this.local.floors[floorId]?.unlocked) return { ok: false, message: `${def.code} 已解锁`, data: this.buildLocalAppData() };
    if (idx > 0 && !this.local.floors[FLOOR_CATALOG[idx - 1].id]?.unlocked) return { ok: false, message: `请先开挖 ${FLOOR_CATALOG[idx - 1].code}`, data: this.buildLocalAppData() };
    const view = this.buildLocalAppData();
    const cost = view.bunker.floors[idx].discountedUnlockCost;
    if (this.local.points < cost) return { ok: false, message: `词元币不足，需 ${cost} 词元币`, data: view };
    const dur = bunkerFloorBuildDurationSec(idx, 1, true, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("bunker", "unlock", floorId, `${def.code} ${def.name}`, 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "施工队列已满", data: view };
    this.local.points -= cost;
    if (this.local.upgradesToday === 0) {
      this.addLocalPoints(10);
      this.addLocalSeasonXp(45);
    }
    this.local.upgradesToday += 1;
    saveLocal(this.local);
    return {
      ok: true,
      message: `${def.code} ${def.name} 已开工掘进（预计 ${fmtCompactDuration(dur)}${dur <= FREE_FINISH_THRESHOLD_SEC ? " · 可免费秒完" : ""}）`,
      data: this.buildLocalAppData(),
    };
  }

  async upgradeFloor(floorId: FloorId): Promise<{ ok: boolean; hitMilestone?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/upgrade", { floorId });
      if (!ok) return { ok: false, message: String(body.message || "升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const job = d.job as BuildJobState | undefined;
      if (d.queued && job) {
        return {
          ok: true,
          message: `${floorId.toUpperCase()} Lv.${job.targetLevel} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}${job.freeFinish ? " · 可免费秒完" : ""}）`,
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
      const hitMilestone = Boolean(d.hitMilestone);
      return {
        ok: true,
        hitMilestone,
        message: hitMilestone ? `质变突破 Lv.${d.newLevel}（产速 x${d.milestoneMult}）` : `升至 Lv.${d.newLevel}「${d.tierName}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const view = this.buildLocalAppData();
    const fIdx = view.bunker.floors.findIndex((x) => x.id === floorId);
    const f = view.bunker.floors[fIdx];
    if (!f || !f.unlocked || f.nextUpgradeCost === null) return { ok: false, message: "暂不可升级", data: view };
    if (this.local.points < f.nextUpgradeCost) return { ok: false, message: `词元币不足，需 ${f.nextUpgradeCost} 词元币`, data: view };
    const nextLv = f.level + 1;
    const dur = bunkerFloorBuildDurationSec(fIdx, nextLv, false, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("bunker", "upgrade", floorId, `${f.code} ${f.name}`, nextLv, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "施工队列已满", data: view };
    this.local.points -= f.nextUpgradeCost;
    if (this.local.upgradesToday === 0) {
      this.addLocalPoints(10);
      this.addLocalSeasonXp(45);
    }
    this.local.upgradesToday += 1;
    saveLocal(this.local);
    return {
      ok: true,
      message: `${f.code} 升级至 Lv.${nextLv} 已排程（预计 ${fmtCompactDuration(dur)}${dur <= FREE_FINISH_THRESHOLD_SEC ? " · 可免费秒完" : ""}）`,
      data: this.buildLocalAppData(),
    };
  }

  async upgradeTech(techId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/tech/upgrade", { techId });
      if (!ok) return { ok: false, message: String(body.message || "研发失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${job.targetName} Lv.${job.targetLevel} 已加入研发队列（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `科技升级至 Lv.${d.newLevel}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const def = TECH_CATALOG.find((t) => t.id === techId);
    const cur = this.local.tech[techId] || 0;
    if (!def) return { ok: false, message: "未知科技", data: this.buildLocalAppData() };
    const cost = techNextCost(def.baseCost, def.costMult, cur, def.maxLevel);
    if (cost === null) return { ok: false, message: "已达满级", data: this.buildLocalAppData() };
    if (this.local.points < cost) return { ok: false, message: `词元币不足，需 ${cost} 词元币`, data: this.buildLocalAppData() };
    const dur = bunkerTechBuildDurationSec(cur + 1, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("bunker", "tech", techId, def.name, cur + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "施工队列已满", data: this.buildLocalAppData() };
    this.local.points -= cost;
    saveLocal(this.local);
    return {
      ok: true,
      message: `${def.name} Lv.${cur + 1} 已加入研发队列（预计 ${fmtCompactDuration(dur)}）`,
      data: this.buildLocalAppData(),
    };
  }

  async startExpedition(missionId: string, crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/expedition/start", { missionId, crewId });
      if (!ok) return { ok: false, message: String(body.message || "派遣失败"), data: await this.fetchBunker() };
      return { ok: true, message: "远征小队已出发，返航后即可领取战利品", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    const m = EXPEDITION_DEFS.find((x) => x.id === missionId);
    const c = CREW_CATALOG.find((x) => x.id === crewId);
    if (!m || !c || !this.local.crew[crewId]) return { ok: false, message: "请选择已拥有的小马", data: this.buildLocalAppData() };
    const view = this.buildLocalAppData();
    if (this.local.expeditions.length >= view.bunker.expeditions.maxSlots) return { ok: false, message: "远征槽位已满", data: view };
    if (this.local.expeditions.some((e) => e.crewId === crewId)) return { ok: false, message: `${c.name} 正在远征中`, data: view };
    const dur = view.bunker.expeditions.catalog.find((x) => x.id === missionId)?.effectiveDurationSec ?? m.durationSec;
    const now = Date.now();
    this.local.expeditions.push({ id: `exp_${now.toString(36)}`, missionId, crewId, startedAt: now, endsAt: now + dur * 1000 });
    saveLocal(this.local);
    return { ok: true, message: `${c.name} 已出发执行「${m.name}」`, data: this.buildLocalAppData() };
  }

  async claimExpedition(expeditionId: string): Promise<{ ok: boolean; greatSuccess?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/expedition/claim", { expeditionId });
      if (!ok) return { ok: false, message: String(body.message || "尚未返航"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, greatSuccess: Boolean(d.greatSuccess), message: String(d.report || "远征战利品已入库"), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const idx = this.local.expeditions.findIndex((e) => e.id === expeditionId);
    if (idx < 0) return { ok: false, message: "未找到远征记录", data: this.buildLocalAppData() };
    const entry = this.local.expeditions[idx];
    if (entry.endsAt > Date.now()) return { ok: false, message: "远征小队仍在路上", data: this.buildLocalAppData() };
    const m = EXPEDITION_DEFS.find((x) => x.id === entry.missionId) || EXPEDITION_DEFS[0];
    const c = CREW_CATALOG.find((x) => x.id === entry.crewId);
    const crewRec = this.local.crew[entry.crewId];
    const stars = Math.max(1, crewRec?.stars || 1);
    const greatSuccess = Math.random() < Math.min(0.75, stars * 0.14);
    const rewMult = (1 + (this.local.relics.relic_expedition || 0) * 0.1) * (greatSuccess ? 1.5 : 1);
    const pts = Math.round(m.points * rewMult);
    const tickets = m.tickets + (m.tickets === 0 && Math.random() < m.ticketChance ? 1 : 0) + (greatSuccess ? 1 : 0);
    this.addLocalPoints(pts);
    this.addLocalSeasonXp(m.seasonXp);
    this.local.gacha.tickets += tickets;
    this.local.vipInvites += m.invites;
    this.local.starCores += m.starCores;
    this.local.totalStarCoresEarned += m.starCores;
    this.local.stats.expeditionsDone += 1;
    const dustDrop = m.id === "exp_24h" ? 140 : m.id === "exp_8h" ? 75 : m.id === "exp_2h" ? 35 : 15;
    this.ensureLocalMaterials().chipDust += Math.round(dustDrop * (greatSuccess ? 1.5 : 1));
    if (crewRec && Math.random() < m.shardChance) crewRec.shards += greatSuccess ? 6 : 3;
    if (m.grantChip) {
      const pool = CHIP_CATALOG.filter((x) => x.rarity === "SR" || x.rarity === "SSR");
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
      else this.local.chips[pick.id].count += 1;
    }
    this.local.expeditions.splice(idx, 1);
    saveLocal(this.local);
    return {
      ok: true,
      greatSuccess,
      message: `${greatSuccess ? "大成功 " : ""}${c?.name || "小队"}${m.flavor}，收获 +${pts} 词元币 · +${Math.round(dustDrop * (greatSuccess ? 1.5 : 1))} 芯片粉尘`,
      data: this.buildLocalAppData(),
    };
  }

  async claimSeasonReward(level: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/season/claim", { level });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `已领取 Lv.${level} 通行证奖励：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const curLv = Math.min(SEASON_MAX_LEVEL, Math.floor(this.local.season.xp / SEASON_XP_PER_LEVEL));
    if (curLv < level) return { ok: false, message: "尚未达成该赛季等级", data: this.buildLocalAppData() };
    if (this.local.season.claimedLevels.includes(level)) return { ok: false, message: "已领取", data: this.buildLocalAppData() };
    const rw = seasonRewardForLevel(level);
    this.local.season.claimedLevels.push(level);
    this.addLocalPoints(rw.points);
    this.local.gacha.tickets += rw.tickets;
    this.local.vipInvites += rw.invites;
    this.local.starCores += rw.starCores;
    this.local.totalStarCoresEarned += rw.starCores;
    saveLocal(this.local);
    return { ok: true, message: `已领取 Lv.${level} 通行证奖励：${rw.summary}`, data: this.buildLocalAppData() };
  }

  async claimAchievement(achievementId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/achievement/claim", { achievementId });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `成就达成：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const view = this.buildLocalAppData();
    const item = view.bunker.achievements.list.find((a) => a.id === achievementId);
    if (!item || !item.claimable) return { ok: false, message: "尚未达成或已领取", data: view };
    this.local.claimedAchievements.push(item.id);
    this.addLocalPoints(item.points);
    this.local.gacha.tickets += item.tickets;
    this.local.starCores += item.starCores;
    this.local.totalStarCoresEarned += item.starCores;
    this.addLocalSeasonXp(40);
    saveLocal(this.local);
    return { ok: true, message: `解锁「${item.name}」：+${item.points} 积分与永久全局 +2%`, data: this.buildLocalAppData() };
  }

  async ascendBunker(): Promise<{ ok: boolean; message: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/ascend", {});
      if (!ok) return { ok: false, message: String(body.message || "暂未达成飞升门槛"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const sitePts = Number(d.sitePointsAwarded || 0);
      return {
        ok: true,
        sitePointsAwarded: sitePts,
        message: `成功飞升至纪元 ${d.newEra}，获得 +${d.gainCores} 枚星核${sitePts > 0 ? ` · 站内积分 +${sitePts}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const view = this.buildLocalAppData();
    if (!view.bunker.prestige.canAscend) return { ok: false, message: "尚未达成飞升门槛", data: view };
    const gain = view.bunker.prestige.ascendRewardCores;
    this.local.era += 1;
    this.local.starCores += gain;
    this.local.totalStarCoresEarned += gain;
    for (const f of FLOOR_CATALOG) {
      const open = f.id === "surface" || f.id === "m1" || f.id === "b1" || f.id === "b2";
      const prevChips = this.local.floors[f.id]?.chips || [];
      this.local.floors[f.id] = { unlocked: open, level: open ? 1 : 0, chips: open ? prevChips.slice(0, 1) : [] };
    }
    for (const rec of Object.values(this.local.crew)) {
      if (rec.assignedFloor && !this.local.floors[rec.assignedFloor]?.unlocked) rec.assignedFloor = "";
    }
    this.local.buildQueue = this.local.buildQueue.filter((j) => j.realm !== "bunker");
    this.local.points = 120 + (this.local.relics.relic_drill || 0) * 120;
    this.local.lastCollectAt = Date.now();
    this.addLocalSeasonXp(150);
    saveLocal(this.local);
    return { ok: true, message: `飞升至纪元 ${this.local.era}，获得 +${gain} 星核（单层等级上限 +5）`, data: this.buildLocalAppData() };
  }

  async upgradeRelic(relicId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/relic/upgrade", { relicId });
      if (!ok) return { ok: false, message: String(body.message || "强化失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `星核圣物强化至 Lv.${d.newLevel}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const def = RELIC_CATALOG.find((r) => r.id === relicId);
    const cur = this.local.relics[relicId] || 0;
    if (!def) return { ok: false, message: "未知圣物", data: this.buildLocalAppData() };
    const cost = relicNextCost(def.baseCost, def.costStep, cur, def.maxLevel);
    if (cost === null) return { ok: false, message: "圣物已满级", data: this.buildLocalAppData() };
    if (this.local.starCores < cost) return { ok: false, message: `星核不足，需 ${cost} 枚星核`, data: this.buildLocalAppData() };
    this.local.starCores -= cost;
    this.local.relics[relicId] = cur + 1;
    this.addLocalSeasonXp(25);
    saveLocal(this.local);
    return { ok: true, message: `${def.name} 强化至 Lv.${cur + 1}`, data: this.buildLocalAppData() };
  }

  async recruitCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/recruit", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "招募失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: d.synthesized ? "碎片合成成功！新小马已入队" : "新小马已报到",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const def = CREW_CATALOG.find((c) => c.id === crewId);
    if (!def || this.local.crew[crewId]) return { ok: false, message: "已在编队中", data: this.buildLocalAppData() };
    const needShards = crewSynthShards(def.rarity);
    const haveShards = Number(this.local.crewShards[crewId] || 0);
    if (haveShards >= needShards) {
      this.local.crewShards[crewId] = haveShards - needShards;
      this.local.crew[crewId] = { stars: 1, shards: this.local.crewShards[crewId], assignedFloor: "" };
      delete this.local.crewShards[crewId];
      this.addLocalSeasonXp(35);
      saveLocal(this.local);
      return { ok: true, message: `消耗 ${needShards} 碎片成功合成 ${def.name}！`, data: this.buildLocalAppData() };
    }
    if (def.recruitCost <= 0) {
      return {
        ok: false,
        message: `${def.name}（${def.rarity}）需集齐 ${needShards} 片碎片合成（当前 ${haveShards}/${needShards}）`,
        data: this.buildLocalAppData(),
      };
    }
    if (this.local.points < def.recruitCost) return { ok: false, message: `词元币不足，需 ${def.recruitCost}`, data: this.buildLocalAppData() };
    this.local.points -= def.recruitCost;
    const carry = Number(this.local.crewShards[crewId] || 0);
    delete this.local.crewShards[crewId];
    this.local.crew[crewId] = { stars: 1, shards: carry, assignedFloor: "" };
    this.addLocalSeasonXp(25);
    saveLocal(this.local);
    return { ok: true, message: `成功招募 ${def.name}`, data: this.buildLocalAppData() };
  }

  async assignCrew(crewId: string, floorId: UndergroundFloorId | ""): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/assign", { crewId, floorId });
      if (!ok) return { ok: false, message: String(body.message || "派驻失败"), data: await this.fetchBunker() };
      return { ok: true, message: floorId ? `已派驻至 ${floorId.toUpperCase()}` : "已调回待命", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    const rec = this.local.crew[crewId];
    if (!rec) return { ok: false, message: "未拥有该小马", data: this.buildLocalAppData() };
    if (floorId) {
      const f = this.local.floors[floorId];
      if (!f?.unlocked) return { ok: false, message: "目标楼层未解锁", data: this.buildLocalAppData() };
      const maxSlots = slotsForLevel(f.level);
      const others = Object.entries(this.local.crew).filter(([cid, r]) => cid !== crewId && r.assignedFloor === floorId);
      if (others.length >= maxSlots) others[0][1].assignedFloor = "";
    }
    rec.assignedFloor = floorId;
    saveLocal(this.local);
    return { ok: true, message: floorId ? `已派驻至 ${floorId.toUpperCase()}` : "已调回待命", data: this.buildLocalAppData() };
  }

  async autoAssignCrew(): Promise<{ ok: boolean; assigned: number; activeSynergies: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/auto-assign", {});
      if (!ok) return { ok: false, assigned: 0, activeSynergies: 0, message: String(body.message || "一键派驻失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const assigned = Number(d.assigned || 0);
      const syn = Number(d.activeSynergies || 0);
      return {
        ok: true,
        assigned,
        activeSynergies: syn,
        message: `一键最优派驻完成：${assigned} 位小马上岗${syn > 0 ? `，激活 ${syn} 组双人羁绊` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const unlocked = FLOOR_CATALOG.filter((f) => f.id !== "surface" && this.local.floors[f.id]?.unlocked).map((f) => ({
      id: f.id as UndergroundFloorId,
      maxSlots: slotsForLevel(this.local.floors[f.id].level),
      used: 0,
      score: f.yieldPerLevel * Math.max(1, this.local.floors[f.id].level),
    }));
    unlocked.sort((a, b) => b.score - a.score);
    const byId = new Map(unlocked.map((u) => [u.id, u]));
    for (const rec of Object.values(this.local.crew)) rec.assignedFloor = "";
    const placed = new Set<string>();
    let assigned = 0;
    let activeSynergies = 0;
    for (let i = CREW_SYNERGY_DEFS.length - 1; i >= 0; i -= 1) {
      const syn = CREW_SYNERGY_DEFS[i];
      const [a, b] = syn.crewIds;
      if (!this.local.crew[a] || !this.local.crew[b] || placed.has(a) || placed.has(b)) continue;
      const defA = CREW_CATALOG.find((c) => c.id === a);
      const defB = CREW_CATALOG.find((c) => c.id === b);
      const candidates = [defA?.specialtyFloor, defB?.specialtyFloor]
        .map((fid) => (fid ? byId.get(fid as UndergroundFloorId) : undefined))
        .filter((x): x is NonNullable<typeof x> => Boolean(x && x.maxSlots - x.used >= 2))
        .sort((x, y) => y.score - x.score);
      const pick = candidates[0] ?? unlocked.find((u) => u.maxSlots - u.used >= 2);
      if (pick) {
        this.local.crew[a].assignedFloor = pick.id;
        this.local.crew[b].assignedFloor = pick.id;
        pick.used += 2;
        placed.add(a);
        placed.add(b);
        assigned += 2;
        activeSynergies += 1;
      }
    }
    const rest = CREW_CATALOG.filter((c) => this.local.crew[c.id] && !placed.has(c.id)).sort(
      (a, b) => (this.local.crew[b.id].stars - this.local.crew[a.id].stars) || (b.specialtyBonus - a.specialtyBonus),
    );
    const leftover: typeof rest = [];
    for (const c of rest) {
      const fi = byId.get(c.specialtyFloor as UndergroundFloorId);
      if (fi && fi.used < fi.maxSlots) {
        this.local.crew[c.id].assignedFloor = fi.id;
        fi.used += 1;
        placed.add(c.id);
        assigned += 1;
      } else {
        leftover.push(c);
      }
    }
    for (const c of leftover) {
      const fi = unlocked.find((u) => u.used < u.maxSlots);
      if (fi) {
        this.local.crew[c.id].assignedFloor = fi.id;
        fi.used += 1;
        assigned += 1;
      }
    }
    saveLocal(this.local);
    return {
      ok: assigned > 0,
      assigned,
      activeSynergies,
      message: assigned > 0 ? `一键最优派驻完成：${assigned} 位小马上岗${activeSynergies > 0 ? `，激活 ${activeSynergies} 组双人羁绊` : ""}` : "暂无可派驻小马",
      data: this.buildLocalAppData(),
    };
  }

  async starUpCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/crew/star", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "升星失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: Number(d.newStars) >= 6 ? "EX 觉醒达成！全文明四基地产速 +5%" : `成功晋升至 ${d.newStars}★`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const rec = this.local.crew[crewId];
    if (!rec || rec.stars >= CREW_MAX_STARS) return { ok: false, message: "已达 6★ EX 满星觉醒", data: this.buildLocalAppData() };
    const req = crewNextStarReq(rec.stars);
    if (!req) return { ok: false, message: "已达满星", data: this.buildLocalAppData() };
    const mats = this.ensureLocalMaterials();
    if (rec.shards < req.shards) return { ok: false, message: `碎片不足，需 ${req.shards} 片`, data: this.buildLocalAppData() };
    if (mats.promoBadges < req.promoBadges) return { ok: false, message: `晋升徽章不足，需 ${req.promoBadges} 枚（太空站工坊打造）`, data: this.buildLocalAppData() };
    if (mats.xenoGenes < req.xenoGenes) return { ok: false, message: `星际基因不足，需 ${req.xenoGenes} 份`, data: this.buildLocalAppData() };
    if (this.local.starCores < req.starCores) return { ok: false, message: `奇点星核不足，需 ${req.starCores} 枚`, data: this.buildLocalAppData() };
    rec.shards -= req.shards;
    mats.promoBadges -= req.promoBadges;
    mats.xenoGenes -= req.xenoGenes;
    this.local.starCores -= req.starCores;
    rec.stars += 1;
    this.addLocalSeasonXp(35);
    saveLocal(this.local);
    return {
      ok: true,
      message: rec.stars >= 6 ? "6★ EX 觉醒达成！全文明四基地产速 +5%" : `成功晋升至 ${rec.stars}★`,
      data: this.buildLocalAppData(),
    };
  }

  async equipChip(floorId: UndergroundFloorId, slotIndex: number, chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/equip", { floorId, slotIndex, chipId });
      if (!ok) return { ok: false, message: String(body.message || "装卸失败"), data: await this.fetchBunker() };
      return { ok: true, message: chipId ? "芯片已插装生效" : "已卸下芯片", data: this.mapServerView((body.data as Record<string, unknown>).engagement as Record<string, unknown>) };
    }
    const f = this.local.floors[floorId];
    if (!f?.unlocked) return { ok: false, message: "楼层未解锁", data: this.buildLocalAppData() };
    const maxSlots = slotsForLevel(f.level);
    const chips = [...(f.chips || [])];
    while (chips.length <= slotIndex) chips.push("");
    if (!chipId) chips[slotIndex] = "";
    else {
      for (let i = 0; i < chips.length; i += 1) if (i !== slotIndex && chips[i] === chipId) chips[i] = "";
      chips[slotIndex] = chipId;
    }
    f.chips = chips.filter(Boolean).slice(0, maxSlots);
    saveLocal(this.local);
    return { ok: true, message: chipId ? "芯片已插装生效" : "已卸下芯片", data: this.buildLocalAppData() };
  }

  async autoEquipChips(floorId: UndergroundFloorId | "" = ""): Promise<{
    ok: boolean;
    changedFloors: number;
    totalEquipped: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/auto-equip", { floorId });
      if (!ok) {
        return { ok: false, changedFloors: 0, totalEquipped: 0, message: String(body.message || "一键放入失败"), data: await this.fetchBunker() };
      }
      const d = body.data as Record<string, unknown>;
      const totalEquipped = Number(d.totalEquipped || 0);
      const changedFloors = Number(d.changedFloors || 0);
      return {
        ok: true,
        changedFloors,
        totalEquipped,
        message: floorId
          ? `${floorId.toUpperCase()} 已一键放入最优芯片（共 ${totalEquipped} 槽）`
          : `全堡已一键最优配装（覆盖 ${changedFloors || 1} 层，共 ${totalEquipped} 枚芯片）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const ownedDefs = CHIP_CATALOG.filter((c) => (this.local.chips[c.id]?.count ?? 0) > 0);
    if (ownedDefs.length === 0) {
      return { ok: false, changedFloors: 0, totalEquipped: 0, message: "暂无可用芯片，请先在 B3 扭蛋机获取", data: this.buildLocalAppData() };
    }
    const isGlobalUnique = (c: (typeof CHIP_CATALOG)[number]) =>
      c.globalPct > 0 || c.overclockBonus > 0 || c.vipBonusPct > 0 || c.crewResonancePct > 0 || c.offlineHoursBonus > 0;
    const targets = FLOOR_CATALOG.filter(
      (f) => f.id !== "surface" && this.local.floors[f.id]?.unlocked && (!floorId || f.id === floorId),
    )
      .map((f) => ({
        id: f.id as UndergroundFloorId,
        maxSlots: slotsForLevel(this.local.floors[f.id].level),
        wt: f.yieldPerLevel * Math.max(1, this.local.floors[f.id].level),
      }))
      .sort((a, b) => b.wt - a.wt);

    const globalPlaced = new Set<string>();
    const setPlaced: Record<string, Set<string>> = {};
    const markSet = (sid: string, cid: string) => {
      if (!setPlaced[sid]) setPlaced[sid] = new Set();
      setPlaced[sid].add(cid);
    };
    if (floorId) {
      for (const f of FLOOR_CATALOG) {
        if (f.id === "surface" || f.id === floorId || !this.local.floors[f.id]?.unlocked) continue;
        for (const cid of this.local.floors[f.id].chips || []) {
          const def = CHIP_CATALOG.find((c) => c.id === cid);
          if (def) {
            if (isGlobalUnique(def)) globalPlaced.add(cid);
            markSet(def.setId, cid);
          }
        }
      }
    }
    let changedFloors = 0;
    let totalEquipped = 0;
    for (const tf of targets) {
      const used = new Set<string>();
      const picked: string[] = [];
      for (let s = 0; s < tf.maxSlots; s += 1) {
        let bestId = "";
        let bestScore = -1e9;
        for (const c of ownedDefs) {
          if (used.has(c.id)) continue;
          const lv = this.local.chips[c.id]?.level || 1;
          let sc = c.floorPct * (1 + (lv - 1) * 0.22) + (c.rarity === "SSR" ? 14 : c.rarity === "SR" ? 6 : 0);
          if (isGlobalUnique(c) && !globalPlaced.has(c.id)) {
            sc += c.globalPct * 2.6 + c.overclockBonus * 140 + c.crewResonancePct * 1.2 + c.vipBonusPct * 0.45 + c.offlineHoursBonus * 4;
          }
          if (c.eventPointsBonus > 0) sc += c.eventPointsBonus * 2.5;
          const setSz = setPlaced[c.setId]?.size ?? 0;
          if (!setPlaced[c.setId]?.has(c.id)) {
            if (setSz === 1 || setSz === 3) sc += 22;
            else if (setSz === 2) sc += 9;
          }
          if (sc > bestScore) {
            bestScore = sc;
            bestId = c.id;
          }
        }
        if (!bestId) break;
        picked.push(bestId);
        used.add(bestId);
        const def = CHIP_CATALOG.find((c) => c.id === bestId);
        if (def) {
          if (isGlobalUnique(def)) globalPlaced.add(bestId);
          markSet(def.setId, bestId);
        }
      }
      const prev = this.local.floors[tf.id].chips || [];
      if (prev.length !== picked.length || picked.some((id, i) => prev[i] !== id)) changedFloors += 1;
      this.local.floors[tf.id].chips = picked;
      totalEquipped += picked.length;
    }
    saveLocal(this.local);
    return {
      ok: true,
      changedFloors,
      totalEquipped,
      message: floorId
        ? `${floorId.toUpperCase()} 已一键放入最优芯片（共 ${totalEquipped} 槽）`
        : `全堡已一键最优配装（覆盖 ${changedFloors || 1} 层，共 ${totalEquipped} 枚芯片）`,
      data: this.buildLocalAppData(),
    };
  }

  async claimAllRewards(
    scope: "all" | "season" | "achievements" | "expeditions" | "wonder" | "milestones",
    stationTokens = 0,
  ): Promise<{ ok: boolean; claimedCount: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/rewards/claim-all", { scope, stationTokens });
      if (!ok) {
        return { ok: false, claimedCount: 0, message: String(body.message || "当前暂无可领取奖励"), data: await this.fetchBunker(stationTokens) };
      }
      const d = body.data as Record<string, unknown>;
      const cnt = Number(d.claimedCount || 0);
      return {
        ok: true,
        claimedCount: cnt,
        message: `一键领取 ${cnt} 项奖励：${String(d.summary || "")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    let cnt = 0;
    const cur = this.buildLocalAppData();
    if (scope === "all" || scope === "expeditions") {
      for (const a of cur.bunker.expeditions.active.filter((x) => x.ready)) {
        const res = await this.claimExpedition(a.id);
        if (res.ok) cnt += 1;
      }
    }
    if (scope === "all" || scope === "achievements") {
      for (const a of cur.bunker.achievements.list.filter((x) => x.claimable)) {
        const res = await this.claimAchievement(a.id);
        if (res.ok) cnt += 1;
      }
    }
    if (scope === "all" || scope === "season") {
      const fresh = this.buildLocalAppData();
      for (const r of fresh.bunker.season.rewards.filter((x) => x.claimable)) {
        const res = await this.claimSeasonReward(r.level);
        if (res.ok) cnt += 1;
      }
    }
    if (scope === "all" || scope === "wonder") {
      for (const wt of cur.bunker.wonder.tiers.filter((x) => x.claimable)) {
        const res = await this.claimWonderTier(wt.tier, stationTokens);
        if (res.ok) cnt += 1;
      }
    }
    if (scope === "all" || scope === "milestones") {
      for (const ms of buildStationMilestones(stationTokens, cur.bunker.claimedMilestones, cur.bunker.prosperity).filter((x) => x.claimable)) {
        const res = await this.claimMilestone(ms.id, stationTokens);
        if (res.ok) cnt += 1;
      }
    }
    return {
      ok: cnt > 0,
      claimedCount: cnt,
      message: cnt > 0 ? `一键领取完成（共 ${cnt} 项奖励入账）` : "当前暂无可领取的奖励",
      data: this.buildLocalAppData(),
    };
  }

  async upgradeChip(chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/upgrade", { chipId });
      if (!ok) return { ok: false, message: String(body.message || "强化失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: Number(d.newLevel) >= CHIP_MAX_LEVEL ? "UR 传奇重铸完成！全堡光环 +5%" : `芯片强化至 Lv.${d.newLevel}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const rec = this.local.chips[chipId];
    if (!rec || rec.level >= CHIP_MAX_LEVEL) return { ok: false, message: "已达 Lv.15 UR 满级", data: this.buildLocalAppData() };
    const req = chipNextUpgradeReq(rec.level);
    if (!req) return { ok: false, message: "已达满级", data: this.buildLocalAppData() };
    const mats = this.ensureLocalMaterials();
    if (mats.chipDust < req.dust) return { ok: false, message: `芯片粉尘不足，需 ${req.dust} 粉尘（可分解多余芯片获取）`, data: this.buildLocalAppData() };
    if (req.duplicates > 0 && rec.count - 1 < req.duplicates) {
      return { ok: false, message: `同类富余芯片不足，突破需消耗 ${req.duplicates} 枚多余副本（当前富余 ${Math.max(0, rec.count - 1)}）`, data: this.buildLocalAppData() };
    }
    if (mats.latticeCores < req.latticeCores) return { ok: false, message: `晶格核心不足，需 ${req.latticeCores} 枚（太空站工坊打造）`, data: this.buildLocalAppData() };
    if (mats.cryoCrystals < req.cryoCrystals) return { ok: false, message: `超导冰晶不足，需 ${req.cryoCrystals} 份`, data: this.buildLocalAppData() };
    if (this.local.starCores < req.starCores) return { ok: false, message: `奇点星核不足，需 ${req.starCores} 枚`, data: this.buildLocalAppData() };
    mats.chipDust -= req.dust;
    rec.count -= req.duplicates;
    mats.latticeCores -= req.latticeCores;
    mats.cryoCrystals -= req.cryoCrystals;
    this.local.starCores -= req.starCores;
    rec.level += 1;
    this.addLocalSeasonXp(25);
    saveLocal(this.local);
    return {
      ok: true,
      message: rec.level >= CHIP_MAX_LEVEL ? "Lv.15 UR 传奇重铸完成！全堡光环 +5%" : `芯片强化至 Lv.${rec.level}${req.isBreakthrough ? "（副词条突破解锁！）" : ""}`,
      data: this.buildLocalAppData(),
    };
  }

  async rollGacha(count: GachaRollCount): Promise<{
    ok: boolean;
    message: string;
    rewards: GachaRewardItem[];
    summary?: GachaRollSummary;
    data: BunkerAppData;
  }> {
    const safeCount = count === 50 || count === 100 ? 50 : count === 10 ? 10 : 1;
    const label = safeCount === 50 ? "50连" : safeCount === 10 ? "十连" : "单抽";
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/gacha/roll", { count: safeCount });
      if (!ok) return { ok: false, message: String(body.message || "扭蛋失败"), rewards: [], data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `${label}开仓完成`,
        rewards: (d.rewards as GachaRewardItem[]) || [],
        summary: d.summary as GachaRollSummary | undefined,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const g = this.local.gacha;
    if (g.tickets < safeCount) {
      return {
        ok: false,
        message: `扭蛋币不足（当前 ${g.tickets}/${safeCount}），可通过每日签到、远征或每日限额词元币兑换获取`,
        rewards: [],
        data: this.buildLocalAppData(),
      };
    }
    g.tickets -= safeCount;

    const luck = (this.local.tech.gacha_luck || 0) * 0.006;
    const rawRewards: GachaRewardItem[] = [];
    for (let i = 0; i < safeCount; i += 1) {
      g.totalRolls += 1;
      g.pitySr += 1;
      g.pitySsr += 1;
      const r = Math.random();
      let rarity: Rarity = "R";
      const ssrCap = this.local.advisorVipId === "hajimi" ? GACHA_HAJIMI_SSR_PITY_CAP : GACHA_SSR_PITY_CAP;
      if (g.pitySsr >= ssrCap || r < 0.045 + luck * 0.3) {
        rarity = "SSR";
        g.pitySsr = 0;
        g.pitySr = 0;
      } else if (g.pitySr >= GACHA_SR_PITY_CAP || r < 0.22 + luck) {
        rarity = "SR";
        g.pitySr = 0;
      }
      const cat = Math.random();
      if (cat < 0.48) {
        const pool = CREW_CATALOG.filter((c) => c.rarity === rarity);
        const pick = pool[Math.floor(Math.random() * pool.length)] || CREW_CATALOG[0];
        if (!this.local.crew[pick.id]) {
          if (pick.rarity === "R") {
            const carry = Number(this.local.crewShards[pick.id] || 0);
            delete this.local.crewShards[pick.id];
            this.local.crew[pick.id] = { stars: 1, shards: carry, assignedFloor: "" };
            rawRewards.push({ kind: "crew", id: pick.id, name: pick.name, rarity: pick.rarity, detail: `新入队 ${pick.role}`, isNew: true });
          } else {
            const grant = pick.rarity === "SSR" ? 20 : 10;
            this.local.crewShards[pick.id] = (this.local.crewShards[pick.id] || 0) + grant;
            const need = crewSynthShards(pick.rarity);
            rawRewards.push({
              kind: "shard",
              id: pick.id,
              name: `${pick.name} 碎片`,
              rarity: pick.rarity,
              detail: `+${grant} 合成碎片（${this.local.crewShards[pick.id]}/${need}）`,
              isNew: this.local.crewShards[pick.id] >= need,
            });
          }
        } else {
          const add = rarity === "SSR" ? 18 : rarity === "SR" ? 10 : 5;
          this.local.crew[pick.id].shards += add;
          rawRewards.push({ kind: "shard", id: pick.id, name: `${pick.name} 碎片`, rarity: pick.rarity, detail: `+${add} 升星碎片` });
        }
      } else if (cat < 0.96) {
        const pool = CHIP_CATALOG.filter((c) => c.rarity === rarity);
        const pick = pool[Math.floor(Math.random() * pool.length)] || CHIP_CATALOG[0];
        const isNew = !this.local.chips[pick.id];
        if (isNew) this.local.chips[pick.id] = { count: 1, level: 1 };
        else this.local.chips[pick.id].count += 1;
        rawRewards.push({ kind: "chip", id: pick.id, name: pick.name, rarity: pick.rarity, detail: pick.effectLabel, isNew });
      } else {
        this.local.vipInvites += 1;
        const pts = rarity === "SSR" ? 15 : rarity === "SR" ? 8 : 4;
        this.addLocalPoints(pts);
        rawRewards.push({ kind: "invite", id: "vip_invite", name: "AI 天团邀请函", rarity, detail: `+1 邀请函与 +${pts} 词元币` });
      }
    }
    this.addLocalSeasonXp(Math.min(120, safeCount * 2));
    saveLocal(this.local);

    const summary: GachaRollSummary = {
      totalCount: rawRewards.length,
      ssrCount: rawRewards.filter((x) => x.rarity === "SSR").length,
      srCount: rawRewards.filter((x) => x.rarity === "SR").length,
      rCount: rawRewards.filter((x) => x.rarity === "R").length,
      newCount: rawRewards.filter((x) => x.isNew).length,
    };
    let rewards = rawRewards;
    if (safeCount > 10) {
      const merged = new Map<string, GachaRewardItem>();
      for (const it of rawRewards) {
        const k = `${it.kind}:${it.id}:${it.rarity}`;
        const prev = merged.get(k);
        if (prev) {
          prev.count = (prev.count ?? 1) + 1;
          if (it.isNew) prev.isNew = true;
        } else {
          merged.set(k, { ...it, count: 1 });
        }
      }
      const rank = (rr: Rarity) => (rr === "SSR" ? 0 : rr === "SR" ? 1 : 2);
      rewards = [...merged.values()].sort(
        (a, b) => rank(a.rarity) - rank(b.rarity) || Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)) || (b.count ?? 1) - (a.count ?? 1),
      );
    }
    return { ok: true, message: `${label}开仓完成`, rewards, summary, data: this.buildLocalAppData() };
  }

  async greetAiVip(
    vipId: string,
    useInvite = false,
    isFavoriteModel = false,
    count = 1,
  ): Promise<{ ok: boolean; invitedCount: number; awarded: number; extra: string; name: string; data: BunkerAppData }> {
    const reqCount = useInvite ? Math.min(MAX_DAILY_VIP_INVITES, Math.max(1, Math.floor(count || 1))) : 1;
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/greet", { vipId, useInvite, isFavoriteModel, count: reqCount });
      if (!ok) return { ok: false, invitedCount: 0, awarded: 0, extra: String(body.message || "接待失败"), name: "", data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, invitedCount: Number(d.invitedCount || reqCount), awarded: Number(d.awardedPoints || 0), extra: String(d.extra || ""), name: String(d.name || ""), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const def = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
    if (!def) return { ok: false, invitedCount: 0, awarded: 0, extra: "未知访客", name: "", data: this.buildLocalAppData() };
    let actual = 1;
    if (useInvite) {
      if (this.local.vipInvites < 1) return { ok: false, invitedCount: 0, awarded: 0, extra: "VIP 邀请函不足", name: def.name, data: this.buildLocalAppData() };
      const remainDaily = Math.max(0, MAX_DAILY_VIP_INVITES - (this.local.vipInvitesUsedToday || 0));
      if (remainDaily <= 0) {
        return { ok: false, invitedCount: 0, awarded: 0, extra: `今日邀请函接待已达上限（${MAX_DAILY_VIP_INVITES}/${MAX_DAILY_VIP_INVITES}），明日重置`, name: def.name, data: this.buildLocalAppData() };
      }
      actual = Math.min(reqCount, this.local.vipInvites, remainDaily);
      this.local.vipInvites -= actual;
      this.local.vipInvitesUsedToday = (this.local.vipInvitesUsedToday || 0) + actual;
    }
    const bonusPct = (this.local.tech.vip_magnet || 0) * 10 + (this.local.relics.relic_troupe || 0) * 12;
    let pts = Math.round(def.rewardPoints * (1 + bonusPct / 100) * (isFavoriteModel ? 1.5 : 1)) * actual;
    this.addLocalPoints(pts);
    this.addLocalSeasonXp((isFavoriteModel ? 35 : 25) * actual);
    this.local.vipsMet[def.id] = (this.local.vipsMet[def.id] || 0) + actual;
    this.local.vipAffinity[def.id] = (this.local.vipAffinity[def.id] || 0) + (isFavoriteModel ? 40 : 20) * actual;
    this.local.vipCombatXp[def.id] = (this.local.vipCombatXp[def.id] || 0) + 15 * actual;
    this.local.stats.vipsTotal += actual;
    let extra = "";
    if (def.id === "cmei" || def.id === "doubao") {
      this.local.gacha.tickets += actual;
      extra = `扭蛋币 +${actual}`;
    } else if (def.id === "dafeiyu") {
      if (!useInvite) {
        this.local.vipInvites += 1;
        extra = "VIP 邀请函 +1";
      } else {
        const bonusPts = 12 * actual;
        this.addLocalPoints(bonusPts);
        pts += bonusPts;
        extra = `粮仓补给 +${bonusPts} 积分`;
      }
    } else if (def.id === "luna-lab" || def.id === "kmei") {
      const pool = CHIP_CATALOG.filter((c) => c.rarity === "R" || c.rarity === "SR");
      let lastName = "";
      for (let i = 0; i < actual; i++) {
        const pick = pool[Math.floor(Math.random() * pool.length)];
        if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
        else this.local.chips[pick.id].count += 1;
        lastName = pick.name;
      }
      extra = actual === 1 ? `获赠芯片「${lastName}」` : `获赠 ${actual} 枚随机芯片`;
    } else if (def.id === "hajimi" || def.id === "gmei") {
      const pct = Math.round((def.id === "hajimi" ? 30 : 25) * (1 + (this.local.relics.relic_troupe || 0) * 0.1));
      this.local.activeVipBuffPct = pct;
      const baseMs = Math.max(Date.now(), this.local.activeVipBuffUntil || 0);
      const targetMs = Math.min(Date.now() + 12 * 60 * 60 * 1000, baseMs + actual * 10 * 60 * 1000);
      this.local.activeVipBuffUntil = targetMs;
      const remMins = Math.ceil((targetMs - Date.now()) / 60000);
      extra = `全堡产速 +${pct}%（累计 ${remMins} 分钟）`;
    }
    if (isFavoriteModel) {
      extra = extra ? `${extra}，主力模型双倍羁绊` : "主力模型共鸣 +50% 积分与双倍羁绊";
    }
    saveLocal(this.local);
    return { ok: true, invitedCount: actual, awarded: pts, extra, name: def.name, data: this.buildLocalAppData() };
  }

  async claimMilestone(tierId: string, stationTokens: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/milestone/claim", { tierId, stationTokens });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `已领取空投：${d.rewardSummary || ""}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const def = STATION_MILESTONE_DEFS.find((m) => m.id === tierId);
    const curView = this.buildLocalAppData();
    if (!def || stationTokens < def.targetTokens) return { ok: false, message: "尚未达成该里程碑", data: curView };
    if (curView.bunker.prosperity < def.minProsperity) {
      return { ok: false, message: `需地堡繁荣度达 ${def.minProsperity}（当前 ${curView.bunker.prosperity}）`, data: curView };
    }
    const wk = this.local.weekKey;
    const list = this.local.claimedMilestones[wk] || [];
    if (list.includes(def.id)) return { ok: false, message: "本周已领取", data: curView };
    list.push(def.id);
    this.local.claimedMilestones[wk] = list;
    this.addLocalPoints(def.points);
    this.local.gacha.tickets += def.tickets;
    this.local.vipInvites += def.invites;
    this.addLocalSeasonXp(45);
    saveLocal(this.local);
    return { ok: true, message: `已领取空投：${def.rewardSummary}`, data: this.buildLocalAppData() };
  }

  async collectIdle(): Promise<{ collected: number; critical?: boolean; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/collect", {});
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return { collected: Number(d.collected || 0), critical: Boolean(d.critical), data: this.mapServerView(d.engagement as Record<string, unknown>) };
      }
    }
    const cur = this.buildLocalAppData();
    let collected = cur.bunker.pendingCollect;
    let critical = false;
    if (collected > 0) {
      if (this.local.advisorVipId === "dafeiyu") collected += 8;
      if (Math.random() * 100 < cur.bunker.prestige.critChancePct) {
        critical = true;
        collected = Math.round(collected * 1.5);
      }
      this.addLocalPoints(collected);
      this.addLocalSeasonXp(20);
      this.local.lastCollectAt = Date.now();
      saveLocal(this.local);
    }
    return { collected, critical, data: this.buildLocalAppData() };
  }

  async triggerEvent(kind: BunkerEventKind): Promise<{ awarded: number; critical?: boolean; extraDrop?: string; label: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/event", { kind });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          critical: Boolean(d.critical),
          extraDrop: String(d.extraDrop || ""),
          label: String(d.label || EVENT_REWARDS[kind].label),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    const spec = EVENT_REWARDS[kind];
    const cur = this.buildLocalAppData();
    let awarded = 0;
    let critical = false;
    let extraDrop = "";
    if (this.local.eventsHandled < MAX_DAILY_EVENTS) {
      this.local.eventsHandled += 1;
      const feverEventMult = cur.bunker.fever.active ? Math.max(1.5, cur.bunker.fever.multiplier || 1.5) : 1;
      awarded = Math.round((spec.points + (this.local.advisorVipId === "luna-lab" ? 2 : 0)) * feverEventMult);
      if (Math.random() * 100 < cur.bunker.prestige.critChancePct) {
        critical = true;
        awarded = Math.round(awarded * 1.5);
      }
      if (spec.ticketChance && Math.random() < spec.ticketChance) {
        this.local.gacha.tickets += 1;
        extraDrop = "扭蛋币 +1";
      } else if (spec.shardChance && Math.random() < spec.shardChance) {
        const cids = Object.keys(this.local.crew);
        const cid = cids[Math.floor(Math.random() * cids.length)];
        if (cid && this.local.crew[cid]) {
          this.local.crew[cid].shards += 1;
          extraDrop = `${CREW_CATALOG.find((c) => c.id === cid)?.name || "小马"}碎片 +1`;
        }
      }
      this.addLocalPoints(awarded);
      this.addLocalSeasonXp(8);
      this.local.stats.eventsTotal += 1;
      saveLocal(this.local);
    }
    return { awarded, critical, extraDrop, label: spec.label, data: this.buildLocalAppData() };
  }

  async checkin(): Promise<{ awarded: number; alreadyDone: boolean; streakBonusMsg?: string; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/checkin", {});
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          alreadyDone: Boolean(d.alreadyDone),
          streakBonusMsg: String(d.streakBonusMsg || ""),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    if (this.local.checkin) return { awarded: 0, alreadyDone: true, data: this.buildLocalAppData() };
    const today = shanghaiDayKey();
    const prev = shanghaiPrevDayKey();
    this.local.checkin = true;
    const st = this.local.streak;
    st.current = st.lastDay === prev ? st.current + 1 : 1;
    st.best = Math.max(st.best, st.current);
    st.totalCheckins += 1;
    st.lastDay = today;
    const socialMult = this.local.advisorVipId === "doubao" ? 1.25 : 1.0;
    const awarded = Math.round((15 + Math.min(30, (st.current - 1) * 3)) * socialMult);
    this.addLocalPoints(awarded);
    this.local.gacha.tickets += 1;
    this.addLocalSeasonXp(120);
    let streakBonusMsg = "";
    if (st.current % 7 === 0) {
      this.local.gacha.tickets += 2;
      this.local.vipInvites += 1;
      streakBonusMsg = `连续 ${st.current} 天额外送 2 扭蛋币与 1 邀请函`;
    }
    if (st.totalCheckins % 30 === 0) {
      st.monthlyMedals += 1;
      this.local.starCores += 2;
      this.local.totalStarCoresEarned += 2;
      streakBonusMsg = `累计 ${st.totalCheckins} 天颁授永久全勤勋章与 2 星核`;
    }
    saveLocal(this.local);
    return { awarded, alreadyDone: false, streakBonusMsg, data: this.buildLocalAppData() };
  }

  async sendKudos(targetUserId: number | string): Promise<{ awarded: number; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/kudos", { targetUserId });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    let awarded = 0;
    if (!this.local.kudosGive) {
      this.local.kudosGive = true;
      const k = String(targetUserId);
      this.local.stationKudos[k] = (this.local.stationKudos[k] || 0) + 1;
      awarded = 5;
      this.addLocalPoints(awarded);
      this.addLocalSeasonXp(35);
      saveLocal(this.local);
    }
    return { awarded, data: this.buildLocalAppData() };
  }

  async claimBossEgg(hits: number): Promise<{ awarded: number; sitePointsAwarded?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/boss-egg", { hits });
      if (ok) {
        const d = body.data as Record<string, unknown>;
        return {
          awarded: Number(d.awardedPoints || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    let awarded = 0;
    if (hits >= BOSS_POKE_HITS_THRESHOLD && !this.local.bossPoke) {
      this.local.bossPoke = true;
      awarded = 5;
      this.addLocalPoints(awarded);
      this.addLocalSeasonXp(35);
      saveLocal(this.local);
    }
    return { awarded, data: this.buildLocalAppData() };
  }

  async claimTokenAirdrop(): Promise<{
    ok: boolean;
    message: string;
    crates: number;
    awardedPoints: number;
    extraText?: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/airdrop/claim", {});
      if (!ok) {
        return {
          ok: false,
          message: String(body.message || "暂无可拆算力补给箱"),
          crates: 0,
          awardedPoints: 0,
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const crates = Number(d.crates || 0);
      const pts = Number(d.awardedPoints || 0);
      const extra = String(d.extraText || "");
      return {
        ok: true,
        crates,
        awardedPoints: pts,
        extraText: extra,
        message: `拆开 ${crates} 个 API 算力补给箱：+${pts} 地堡积分${extra ? `、${extra}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const crates = cur.bunker.tokenAirdrop?.claimableCrates || 0;
    if (crates <= 0) {
      return { ok: false, message: "今日演示补给箱已拆完", crates: 0, awardedPoints: 0, data: cur };
    }
    this.local.airdropClaimsToday += crates;
    const pts = crates * AIRDROP_POINTS_PER_CRATE;
    this.addLocalPoints(pts);
    this.addLocalSeasonXp(crates * 15);
    saveLocal(this.local);
    return {
      ok: true,
      crates,
      awardedPoints: pts,
      message: `拆开 ${crates} 个 API 算力补给箱：+${pts} 地堡积分`,
      data: this.buildLocalAppData(),
    };
  }

  async upgradeCoreOverdrive(): Promise<{ ok: boolean; message: string; newRank?: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/overdrive/upgrade", {});
      if (!ok) return { ok: false, message: String(body.message || "奇点炉心调谐失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        newRank: Number(d.newRank || 0),
        message: `奇点炉心调谐至 +${d.newRank} 阶！永久 +4% 产速、+120 繁荣度、+1 星核与 +1 扭蛋币`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const od = cur.bunker.coreOverdrive;
    if (!od?.unlocked || od.nextCost === null) {
      return { ok: false, message: od?.unlockHint || "奇点炉心尚未解锁", data: cur };
    }
    if (this.local.points < od.nextCost) {
      return { ok: false, message: `积分不足，调谐需要 ${od.nextCost} 积分`, data: cur };
    }
    this.local.points -= od.nextCost;
    this.local.coreOverdriveRank += 1;
    this.local.starCores += 1;
    this.local.totalStarCoresEarned += 1;
    this.local.gacha.tickets += 1;
    this.addLocalSeasonXp(40);
    saveLocal(this.local);
    return {
      ok: true,
      newRank: this.local.coreOverdriveRank,
      message: `奇点炉心调谐至 +${this.local.coreOverdriveRank} 阶！获得 +1 星核与 +1 扭蛋币`,
      data: this.buildLocalAppData(),
    };
  }

  async submitPracticeScore(score: number): Promise<{
    ok: boolean;
    score: number;
    isNewRecord: boolean;
    drillSettled: boolean;
    grade: string;
    feverMultiplier: number;
    awardedPoints: number;
    drillBonusTickets: number;
    drillBonusShards: number;
    sitePointsAwarded: number;
    data: BunkerAppData;
  }> {
    const safeScore = Math.max(0, Math.min(50000, Math.round(score)));
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/engagement/practice", { score: safeScore });
      if (ok && body.data) {
        const d = body.data as Record<string, unknown>;
        return {
          ok: true,
          score: Number(d.score || safeScore),
          isNewRecord: Boolean(d.isNewRecord),
          drillSettled: Boolean(d.drillSettled),
          grade: String(d.grade || ""),
          feverMultiplier: Number(d.feverMultiplier || 1.15),
          awardedPoints: Number(d.awardedPoints || 0),
          drillBonusTickets: Number(d.drillBonusTickets || 0),
          drillBonusShards: Number(d.drillBonusShards || 0),
          sitePointsAwarded: Number(d.sitePointsAwarded || 0),
          data: this.mapServerView(d.engagement as Record<string, unknown>),
        };
      }
    }
    const isNewRecord = safeScore > this.local.allTimeBest;
    if (isNewRecord) this.local.allTimeBest = safeScore;
    if (safeScore > this.local.weekBest) this.local.weekBest = safeScore;
    let awarded = 0;
    if (safeScore >= PRACTICE_PASS_SCORE_THRESHOLD && !this.local.practiceClear) {
      this.local.practiceClear = true;
      awarded += 15;
      this.addLocalPoints(15);
      this.addLocalSeasonXp(35);
    }
    let drillSettled = false;
    let grade = "";
    let feverMultiplier = this.local.feverMultiplier || 1.15;
    let drillBonusTickets = 0;
    let drillBonusShards = 0;
    if (this.local.feverDrillPending && this.local.feverDrillExpiresAt > Date.now()) {
      this.local.feverDrillPending = false;
      this.local.feverDrillExpiresAt = 0;
      drillSettled = true;
      const spec = stressGradeForScore(safeScore);
      grade = spec.grade;
      feverMultiplier = Math.max(feverMultiplier, spec.feverMult);
      this.local.feverMultiplier = feverMultiplier;
      this.local.feverUntil = Date.now() + 10 * 60 * 1000;
      awarded += spec.bonusPoints;
      drillBonusTickets = spec.bonusTickets;
      drillBonusShards = spec.bonusShards;
      this.addLocalPoints(spec.bonusPoints);
      this.local.gacha.tickets += spec.bonusTickets;
      const ownedCrewIds = Object.keys(this.local.crew);
      for (let i = 0; i < drillBonusShards && ownedCrewIds.length > 0; i += 1) {
        const cid = ownedCrewIds[Math.floor(Math.random() * ownedCrewIds.length)];
        this.local.crew[cid].shards += 1;
      }
      this.addLocalSeasonXp(20);
    }
    saveLocal(this.local);
    return {
      ok: true,
      score: safeScore,
      isNewRecord,
      drillSettled,
      grade,
      feverMultiplier,
      awardedPoints: awarded,
      drillBonusTickets,
      drillBonusShards,
      sitePointsAwarded: 0,
      data: this.buildLocalAppData(),
    };
  }

  async startStressTest(): Promise<{ ok: boolean; message: string; drillPending?: boolean; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/stress-test", {});
      if (!ok) return { ok: false, message: String(body.message || "压力测试启动失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        drillPending: Boolean(d.drillPending),
        message: "30 秒 429 洪峰抢修战打响！连击得分越高，后续 10 分钟 Fever 倍率最高飙至 1.6x！",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    if (this.local.stressTestsToday >= MAX_DAILY_STRESS_TESTS) {
      return { ok: false, message: `今日压力测试已达 ${MAX_DAILY_STRESS_TESTS} 次上限，明日重置`, data: this.buildLocalAppData() };
    }
    const cost = STRESS_TEST_COSTS[this.local.stressTestsToday] ?? STRESS_TEST_COSTS[STRESS_TEST_COSTS.length - 1];
    if (cost > 0 && this.local.points < cost) {
      return { ok: false, message: `积分不足，再次开启压力测试需 ${cost} 积分`, data: this.buildLocalAppData() };
    }
    if (cost > 0) this.local.points -= cost;
    this.local.stressTestsToday += 1;
    this.addLocalPoints(15);
    this.addLocalSeasonXp(25);
    const nowMs = Date.now();
    this.local.feverUntil = Math.max(this.local.feverUntil, nowMs) + 10 * 60 * 1000;
    this.local.feverMultiplier = Math.max(this.local.feverMultiplier || 1.15, 1.15);
    this.local.feverDrillPending = true;
    this.local.feverDrillExpiresAt = nowMs + 2 * 60 * 1000;
    saveLocal(this.local);
    return {
      ok: true,
      drillPending: true,
      message: "30 秒 429 洪峰抢修战打响！连击越高，Fever 最高冲刺 1.6x！",
      data: this.buildLocalAppData(),
    };
  }

  async giftAiVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/gift", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "投喂失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `送上「${d.favDrink}」，羁绊升至 Lv.${d.affinityLevel}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const def = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
    if (!def) return { ok: false, message: "未知角色", data: this.buildLocalAppData() };
    if (this.local.vipGiftsToday >= MAX_DAILY_VIP_GIFTS) {
      return { ok: false, message: `今日特调投喂已达 ${MAX_DAILY_VIP_GIFTS} 次上限`, data: this.buildLocalAppData() };
    }
    if (this.local.points < VIP_GIFT_COST) return { ok: false, message: `词元币不足，特调饮品需 ${VIP_GIFT_COST} 词元币`, data: this.buildLocalAppData() };
    this.local.points -= VIP_GIFT_COST;
    this.local.vipGiftsToday += 1;
    this.local.vipAffinity[def.id] = (this.local.vipAffinity[def.id] || 0) + 25;
    this.local.vipCombatXp[def.id] = (this.local.vipCombatXp[def.id] || 0) + 35;
    const lv = affinityProgressForXp(this.local.vipAffinity[def.id] + (this.local.vipsMet[def.id] || 0) * 10).level;
    this.addLocalSeasonXp(20);
    saveLocal(this.local);
    return { ok: true, message: `送上「${def.favDrink}」，${def.name} 羁绊 Lv.${lv}`, data: this.buildLocalAppData() };
  }

  async setAdvisorVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/advisor", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "签署失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: d.advisorVipId ? `${d.advisorName} 已入驻 B1 担任首席顾问` : "已解除首席驻场顾问",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    if (!vipId) {
      this.local.advisorVipId = "";
      saveLocal(this.local);
      return { ok: true, message: "已解除首席驻场顾问", data: this.buildLocalAppData() };
    }
    const def = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
    if (!def) return { ok: false, message: "未知角色", data: this.buildLocalAppData() };
    const lv = affinityProgressForXp((this.local.vipAffinity[def.id] || 0) + (this.local.vipsMet[def.id] || 0) * 10).level;
    if (lv < 3) return { ok: false, message: `需与 ${def.name} 羁绊达 Lv.3 才可签约`, data: this.buildLocalAppData() };
    this.local.advisorVipId = this.local.advisorVipId === def.id ? "" : def.id;
    saveLocal(this.local);
    return {
      ok: true,
      message: this.local.advisorVipId ? `${def.name} 已入驻 B1 担任首席顾问` : "已解除首席驻场顾问",
      data: this.buildLocalAppData(),
    };
  }

  async forgeChip(chipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/forge", { chipId });
      if (!ok) return { ok: false, message: String(body.message || "重铸失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: String(d.rewardText || "芯片重铸完成"), data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const cdef = CHIP_CATALOG.find((c) => c.id === chipId);
    const rec = this.local.chips[chipId];
    const wk = shanghaiWeekKey();
    let msg = "";
    if (!cdef || !rec) {
      return { ok: false, message: "尚未拥有该芯片", data: this.buildLocalAppData() };
    }
    if (cdef.rarity === "SSR") {
      if (rec.count < 5) {
        return { ok: false, message: "SSR 芯片熔铸星核需至少持有 5 枚同名芯片（保留 1 枚并熔铸 4 枚富余）", data: this.buildLocalAppData() };
      }
      if (!this.local.weeklySsrForgeCores) this.local.weeklySsrForgeCores = {};
      const used = this.local.weeklySsrForgeCores[wk] || 0;
      if (used >= MAX_WEEKLY_SSR_FORGE_CORES) {
        return { ok: false, message: `本周 SSR 芯片熔铸星核已达上限（${used}/${MAX_WEEKLY_SSR_FORGE_CORES}），下周一重置`, data: this.buildLocalAppData() };
      }
      rec.count -= 4;
      this.local.weeklySsrForgeCores[wk] = used + 1;
      this.local.starCores += 1;
      this.local.totalStarCoresEarned += 1;
      this.addLocalPoints(40);
      msg = `熔铸 4 枚富余 SSR 芯片，转化为 +1 星核与 +40 积分（本周 ${used + 1}/${MAX_WEEKLY_SSR_FORGE_CORES}）`;
    } else {
      if (rec.count < 3) {
        return { ok: false, message: "需至少持有 3 枚同名芯片（保留 1 枚并熔铸 2 枚）", data: this.buildLocalAppData() };
      }
      rec.count -= 2;
      const nextR: Rarity = cdef.rarity === "R" ? "SR" : "SSR";
      const pool = CHIP_CATALOG.filter((c) => c.rarity === nextR && c.setId === cdef.setId);
      const pick = (pool.length ? pool : CHIP_CATALOG.filter((c) => c.rarity === nextR))[Math.floor(Math.random() * (pool.length || 1))];
      if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
      else this.local.chips[pick.id].count += 1;
      msg = `重铸跃升获得 [${nextR}]「${pick.name}」`;
    }
    this.addLocalSeasonXp(10);
    saveLocal(this.local);
    return { ok: true, message: msg, data: this.buildLocalAppData() };
  }

  async forgeChipsBatch(opts: { setId?: ChipSetId | ""; includeSsr?: boolean } = {}): Promise<{
    ok: boolean;
    forgedCount: number;
    message: string;
    data: BunkerAppData;
  }> {
    const setId = opts.setId || "";
    const includeSsr = Boolean(opts.includeSsr);
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/forge-batch", { setId, includeSsr });
      if (!ok) {
        return { ok: false, forgedCount: 0, message: String(body.message || "一键重铸失败"), data: await this.fetchBunker() };
      }
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        forgedCount: Number(d.forgedCount || 0),
        message: String(d.rewardText || "一键重铸跃升完成"),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }

    let rForged = 0;
    let srForged = 0;
    let ssrForged = 0;
    let gainedCores = 0;
    let gainedPts = 0;
    const pickInSet = (sid: ChipSetId, rar: Rarity) => {
      const pool = CHIP_CATALOG.filter((c) => c.setId === sid && c.rarity === rar);
      const list = pool.length ? pool : CHIP_CATALOG.filter((c) => c.rarity === rar);
      return list[Math.floor(Math.random() * list.length)];
    };

    for (const def of CHIP_CATALOG) {
      if (def.rarity !== "R" || (setId && def.setId !== setId)) continue;
      const rec = this.local.chips[def.id];
      if (!rec || rec.count < 3) continue;
      const pairs = Math.floor((rec.count - 1) / 2);
      rec.count -= pairs * 2;
      rForged += pairs;
      for (let i = 0; i < pairs; i += 1) {
        const pick = pickInSet((setId || def.setId) as ChipSetId, "SR");
        if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
        else this.local.chips[pick.id].count += 1;
      }
    }
    for (const def of CHIP_CATALOG) {
      if (def.rarity !== "SR" || (setId && def.setId !== setId)) continue;
      const rec = this.local.chips[def.id];
      if (!rec || rec.count < 3) continue;
      const pairs = Math.floor((rec.count - 1) / 2);
      rec.count -= pairs * 2;
      srForged += pairs;
      for (let i = 0; i < pairs; i += 1) {
        const pick = pickInSet((setId || def.setId) as ChipSetId, "SSR");
        if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
        else this.local.chips[pick.id].count += 1;
      }
    }
    if (includeSsr) {
      const wk = shanghaiWeekKey();
      if (!this.local.weeklySsrForgeCores) this.local.weeklySsrForgeCores = {};
      let remainWeekly = Math.max(0, MAX_WEEKLY_SSR_FORGE_CORES - (this.local.weeklySsrForgeCores[wk] || 0));
      for (const def of CHIP_CATALOG) {
        if (remainWeekly <= 0) break;
        if (def.rarity !== "SSR" || (setId && def.setId !== setId)) continue;
        const rec = this.local.chips[def.id];
        if (!rec || rec.count < 5) continue;
        const pairs = Math.min(remainWeekly, Math.floor((rec.count - 1) / 4));
        rec.count -= pairs * 4;
        remainWeekly -= pairs;
        this.local.weeklySsrForgeCores[wk] = (this.local.weeklySsrForgeCores[wk] || 0) + pairs;
        ssrForged += pairs;
        gainedCores += pairs;
        gainedPts += pairs * 40;
      }
    }
    const total = rForged + srForged + ssrForged;
    if (total === 0) {
      return { ok: false, forgedCount: 0, message: "暂无可重铸芯片（单种需 ≥3 枚才会保留 1 枚并熔铸富余）", data: this.buildLocalAppData() };
    }
    this.local.starCores += gainedCores;
    this.local.totalStarCoresEarned += gainedCores;
    if (gainedPts > 0) this.addLocalPoints(gainedPts);
    this.addLocalSeasonXp(Math.min(80, total * 8));
    saveLocal(this.local);
    const parts: string[] = [];
    if (rForged > 0) parts.push(`SR ×${rForged}`);
    if (srForged > 0) parts.push(`SSR ×${srForged}`);
    if (gainedCores > 0) parts.push(`星核 +${gainedCores}`);
    if (gainedPts > 0) parts.push(`积分 +${gainedPts}`);
    const setName = setId ? CHIP_SET_DEFS.find((s) => s.id === setId)?.name : "";
    return {
      ok: true,
      forgedCount: total,
      message: `${setName ? `一键重铸「${setName}」` : "一键全库重铸"}完成（共 ${total} 次跃升）：${parts.join(" · ")}`,
      data: this.buildLocalAppData(),
    };
  }

  async brewAlchemy(params: { temp: string; context: string; batch: string }): Promise<{
    ok: boolean;
    message: string;
    isOom?: boolean;
    sitePointsAwarded?: number;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/alchemy/brew", params);
      if (!ok) return { ok: false, message: String(body.message || "开炉失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const recipe = (d.recipe || {}) as { id?: string; name?: string; rarity?: string };
      const extra = d.extraText ? `，${d.extraText}` : "";
      const sitePts = Number(d.sitePointsAwarded || 0);
      return {
        ok: true,
        isOom: recipe.id === "pill_oom",
        sitePointsAwarded: sitePts,
        message: `炼出 [${recipe.rarity}]「${recipe.name}」+${d.awardedPoints} 积分${extra}${d.isNew ? "（新图鉴 +2% 永久产速）" : ""}${sitePts > 0 ? ` · 宗师站内积分 +${sitePts}` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    if (!this.local.floors.b6?.unlocked) {
      return { ok: false, message: "请先向下掘通 B6 全栈模型炼丹房后再开炉炼丹", data: this.buildLocalAppData() };
    }
    const masterActive = Object.keys(this.local.alchemyCodex).filter((k) => (this.local.alchemyCodex[k] || 0) > 0).length >= ALCHEMY_RECIPES.length;
    const maxDaily = masterActive ? MAX_DAILY_ALCHEMY + 1 : MAX_DAILY_ALCHEMY;
    if (this.local.alchemyToday >= maxDaily) {
      return { ok: false, message: `今日炼丹炉已达 ${maxDaily} 次上限，明日再来开炉`, data: this.buildLocalAppData() };
    }
    const cost = masterActive && this.local.alchemyToday <= 1 ? 0 : (ALCHEMY_COSTS[this.local.alchemyToday] ?? ALCHEMY_COSTS[ALCHEMY_COSTS.length - 1]);
    if (cost > 0 && this.local.points < cost) {
      return { ok: false, message: `积分不足，开炉需 ${cost} 积分`, data: this.buildLocalAppData() };
    }
    if (cost > 0) this.local.points -= cost;
    this.local.alchemyToday += 1;
    const { primaryId, highSota } = alchemyPrimaryFormula(params.temp, params.context, params.batch);
    const roll = Math.random();
    let recipeId = primaryId;
    if (highSota && roll < 0.55) recipeId = "pill_sota";
    else if (!highSota && roll < 0.08) recipeId = "pill_sota";
    const recipe = ALCHEMY_RECIPES.find((r) => r.id === recipeId) || ALCHEMY_RECIPES[0];
    const isNew = !this.local.alchemyCodex[recipe.id];
    this.local.alchemyCodex[recipe.id] = (this.local.alchemyCodex[recipe.id] || 0) + 1;
    this.local.alchemyCombos[`${params.temp}:${params.context}:${params.batch}`] = recipe.id;
    let pts = 12;
    let extra = "";
    if (recipe.id === "pill_sota") {
      pts = 32;
      this.local.gacha.tickets += 1;
      this.local.alchemyBuffPct = 25;
      this.local.alchemyBuffUntil = Date.now() + 20 * 60 * 1000;
      extra = "，全堡产速 +25%（20分钟）+ 1 扭蛋币";
    } else if (recipe.id === "pill_lora") {
      pts = 18;
      const pool = CHIP_CATALOG.filter((c) => c.rarity === "R" || c.rarity === "SR");
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!this.local.chips[pick.id]) this.local.chips[pick.id] = { count: 1, level: 1 };
      else this.local.chips[pick.id].count += 1;
      extra = `，出炉芯片「${pick.name}」`;
    } else if (recipe.id === "pill_flash") {
      pts = 18;
      this.local.alchemyBuffPct = 18;
      this.local.alchemyBuffUntil = Date.now() + 15 * 60 * 1000;
      const owned = Object.keys(this.local.crew);
      if (owned.length) this.local.crew[owned[Math.floor(Math.random() * owned.length)]].shards += 1;
      extra = "，全堡产速 +18%（15分钟）+ 1 小马碎片";
    } else if (recipe.id === "pill_cot") {
      pts = 26;
      this.addLocalSeasonXp(30);
      extra = "，额外 +30 赛季经验";
    } else if (recipe.id === "pill_rag") {
      pts = 18;
      if (Math.random() < 0.25) { this.local.vipInvites += 1; extra = "，附赠 1 张 VIP 邀请函"; }
    } else if (recipe.id === "pill_halluc") {
      pts = 14;
      const owned = Object.keys(this.local.crew);
      if (owned.length) this.local.crew[owned[Math.floor(Math.random() * owned.length)]].shards += 1;
      extra = "，意外摸出 1 片小马碎片";
    } else if (recipe.id === "pill_oom") {
      pts = 15;
      extra = "，炉盖蹦飞震落金块";
    }
    this.addLocalPoints(pts);
    this.addLocalSeasonXp(15);
    saveLocal(this.local);
    return {
      ok: true,
      isOom: recipe.id === "pill_oom",
      message: `炼出 [${recipe.rarity}]「${recipe.name}」+${pts} 积分${extra}${isNew ? "（新图鉴 +2%）" : ""}`,
      data: this.buildLocalAppData(),
    };
  }

  private buildDemoNeighbor(targetUserId: string, targetName: string): NeighborBunkerSnapshot {
    let hash = 0;
    for (let i = 0; i < targetUserId.length; i += 1) hash = (hash * 31 + targetUserId.charCodeAt(i)) >>> 0;
    const depth = 5 + (hash % 4);
    const era = 1 + (hash % 2);
    const advisor = AI_SQUAD_CATALOG[hash % AI_SQUAD_CATALOG.length];
    const base = this.buildLocalAppData().bunker;
    const floors = base.floors.map((f, idx) => {
      if (idx <= depth) {
        const lv = idx === 0 ? 6 : Math.max(4, 12 - idx + (hash % 2));
        return { ...f, unlocked: true, level: lv, tierName: f.tierNames[Math.min(f.tierNames.length - 1, lv - 1)], effectiveYield: lv * f.yieldPerLevel * 2 };
      }
      return { ...f, unlocked: false, level: 0 };
    });
    const crew = base.crew.map((c, idx) => ({
      ...c,
      owned: idx < 6,
      stars: 2 + (idx % 3),
      assignedFloor: idx < 6 ? (`b${Math.min(depth, idx + 1)}` as UndergroundFloorId) : ("" as const),
    }));
    return {
      targetUserId,
      name: targetName || `极客堡主 ${targetUserId}`,
      era,
      eraTitle: ERA_TITLES[era - 1] || ERA_TITLES[0],
      prosperity: 1450 + (hash % 1400),
      deepestCode: `B${depth}`,
      hourlyYield: 260 + (hash % 180),
      advisorVipId: advisor.id,
      helpedToday: this.local.helpedTargetsToday.includes(targetUserId),
      helpsRemainingToday: Math.max(0, 3 - this.local.helpedTargetsToday.length),
      floors,
      crew,
      vips: base.vips,
    };
  }

  async fetchNeighborBunker(targetUserId: number | string, targetName = ""): Promise<{ ok: boolean; message: string; neighbor: NeighborBunkerSnapshot | null }> {
    const tid = String(targetUserId);
    if (this.supportsServerBunker) {
      try {
        const q = new URLSearchParams({ targetUserId: tid, targetName }).toString();
        const res = await fetch(this.url(`/api/v1/game/bunker/visit?${q}`), { credentials: "include", headers: this.headers() });
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok || body.success === false) {
          return { ok: false, message: String(body.message || "无法访问该地堡"), neighbor: null };
        }
        return { ok: true, message: "", neighbor: body.data as NeighborBunkerSnapshot };
      } catch {
        // fallback to demo neighbor
      }
    }
    return { ok: true, message: "", neighbor: this.buildDemoNeighbor(tid, targetName) };
  }

  async helpNeighbor(targetUserId: number | string, targetName = ""): Promise<{
    ok: boolean;
    message: string;
    neighbor: NeighborBunkerSnapshot | null;
    data: BunkerAppData;
  }> {
    const tid = String(targetUserId);
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/visit/help", { targetUserId: tid, targetName });
      if (!ok) return { ok: false, message: String(body.message || "互助失败"), neighbor: null, data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const ticketStr = d.gotTicket ? " + 1 扭蛋币" : "";
      return {
        ok: true,
        message: `互助成功，获得 +${d.awardedPoints} 积分${ticketStr}（今日余 ${d.helpsRemainingToday} 次）`,
        neighbor: d.neighbor as NeighborBunkerSnapshot,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    if (this.local.helpedTargetsToday.includes(tid)) {
      return { ok: false, message: "今天已经给这位邻居投喂过啦", neighbor: this.buildDemoNeighbor(tid, targetName), data: this.buildLocalAppData() };
    }
    if (this.local.helpedTargetsToday.length >= 3) {
      return { ok: false, message: "今日 3 次邻里互助已用完", neighbor: this.buildDemoNeighbor(tid, targetName), data: this.buildLocalAppData() };
    }
    this.local.helpedTargetsToday.push(tid);
    const pts = Math.round(18 * (this.local.advisorVipId === "doubao" ? 1.25 : 1.0));
    const gotTicket = Math.random() < 0.35;
    if (gotTicket) this.local.gacha.tickets += 1;
    this.addLocalPoints(pts);
    this.addLocalSeasonXp(20);
    saveLocal(this.local);
    return {
      ok: true,
      message: `互助成功，获得 +${pts} 积分${gotTicket ? " + 1 扭蛋币" : ""}（今日余 ${3 - this.local.helpedTargetsToday.length} 次）`,
      neighbor: this.buildDemoNeighbor(tid, targetName),
      data: this.buildLocalAppData(),
    };
  }

  async contributeWonder(stationTokens: number, all = false): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/wonder/contribute", { stationTokens, all });
      if (!ok) return { ok: false, message: String(body.message || "投料失败"), data: await this.fetchBunker(stationTokens) };
      const d = body.data as Record<string, unknown>;
      const times = Number(d.times || 1);
      const total = Number(d.contributed || WONDER_CONTRIBUTE_COST);
      return {
        ok: true,
        message: `共建投料 ×${times} (+${total})，${d.shardName ? `获赠 ${d.shardName}碎片 +${d.shardsGained || 1} 与 ` : ""}+${15 * times} 赛季经验`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const rem = MAX_DAILY_WONDER_CONTRIBS - this.local.wonderContribsToday;
    if (rem <= 0) {
      return { ok: false, message: `今日奇观共建投料已达 ${MAX_DAILY_WONDER_CONTRIBS} 次上限`, data: this.buildLocalAppData() };
    }
    const affordable = Math.floor(this.local.points / WONDER_CONTRIBUTE_COST);
    if (affordable <= 0) return { ok: false, message: `积分不足，共建投料需 ${WONDER_CONTRIBUTE_COST} 积分`, data: this.buildLocalAppData() };
    const times = all ? Math.min(rem, affordable) : 1;
    const totalCost = times * WONDER_CONTRIBUTE_COST;
    this.local.points -= totalCost;
    this.local.wonderContribsToday += times;
    this.local.wonderContributed += totalCost;
    const cids = Object.keys(this.local.crew);
    let shards = 0;
    for (let i = 0; i < times; i += 1) {
      const cid = cids[Math.floor(Math.random() * cids.length)];
      if (cid && Math.random() < 0.4) {
        this.local.crew[cid].shards += 1;
        shards += 1;
      }
    }
    this.addLocalSeasonXp(15 * times);
    saveLocal(this.local);
    return {
      ok: true,
      message: `共建投料 ×${times} (+${totalCost})，${shards > 0 ? `获赠小马碎片 +${shards} 与 ` : ""}+${15 * times} 赛季经验`,
      data: this.buildLocalAppData(),
    };
  }

  async claimWonderTier(tier: number, stationTokens: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/wonder/claim", { tier, stationTokens });
      if (!ok) return { ok: false, message: String(body.message || "领取失败"), data: await this.fetchBunker(stationTokens) };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: `领取奇观宝箱：${d.rewardSummary}`, data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const cur = this.buildLocalAppData();
    const tState = cur.bunker.wonder.tiers.find((t) => t.tier === tier);
    const tDef = WONDER_TIERS.find((t) => t.tier === tier);
    if (!tState?.reached || !tDef) return { ok: false, message: "奇观进度尚未达成", data: cur };
    if (!tState.contribMet) return { ok: false, message: `需个人累计投料满 ${tDef.minContrib} 才可领取（当前 ${cur.bunker.wonder.myContributed}）`, data: cur };
    const wk = this.local.weekKey;
    const list = this.local.claimedWonderTiers[wk] || [];
    if (list.includes(tier)) return { ok: false, message: "已领取该阶段奇观奖励", data: cur };
    list.push(tier);
    this.local.claimedWonderTiers[wk] = list;
    this.addLocalPoints(tDef.points);
    this.local.gacha.tickets += tDef.tickets;
    this.local.starCores += tDef.starCores;
    this.local.totalStarCoresEarned += tDef.starCores;
    this.addLocalSeasonXp(55);
    saveLocal(this.local);
    return { ok: true, message: `领取奇观宝箱：${tDef.rewardSummary}`, data: this.buildLocalAppData() };
  }

  // ==================== Independent Starship Realm APIs ====================

  private ensureLocalStarship(): LocalStarshipSave {
    this.local.starship = normalizeLocalStarshipSave(this.local.starship);
    return this.local.starship;
  }

  private ensureLocalStation(): LocalStationSave {
    const base = defaultLocalStationSave();
    if (!this.local.station) {
      this.local.station = base;
    } else {
      this.local.station = {
        ...base,
        ...this.local.station,
        modules: { ...base.modules, ...(this.local.station.modules ?? {}) },
        research: { ...base.research, ...(this.local.station.research ?? {}) },
        orderDailyCounts:
          this.local.station.orderDayKey === this.local.day ? { ...(this.local.station.orderDailyCounts ?? {}) } : {},
        orderWeeklyCounts:
          this.local.station.orderWeekKey === this.local.weekKey ? { ...(this.local.station.orderWeeklyCounts ?? {}) } : {},
      };
      this.local.station.orderDayKey = this.local.day;
      this.local.station.orderWeekKey = this.local.weekKey;
    }
    return this.local.station;
  }

  async launchStarship(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "星舰启航失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `独立星舰启航！S1/S3 上线并获赠 ${STARSHIP_STARTER_STARDUST} 起步曲率星尘`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (st.launched) return { ok: false, message: "独立星舰已启航，无需重复建造", data: cur };
    const unlockedUg = cur.bunker.floors.filter((f) => f.unlocked && f.id !== "surface" && !f.isModelHub).length;
    if (unlockedUg < STARSHIP_UNLOCK_MIN_UNDERGROUND && this.local.era < 2) {
      return { ok: false, message: `需先掘通至少 ${STARSHIP_UNLOCK_MIN_UNDERGROUND} 层地堡或飞升至纪元 II`, data: cur };
    }
    if (this.local.points < STARSHIP_LAUNCH_COST) {
      return { ok: false, message: `积分不足，星舰启航需 ${STARSHIP_LAUNCH_COST} 积分`, data: cur };
    }
    const nowMs = Date.now();
    this.local.points -= STARSHIP_LAUNCH_COST;
    st.launched = true;
    st.launchedAt = nowMs;
    st.lastCollectAt = nowMs;
    st.starDust += STARSHIP_STARTER_STARDUST;
    st.totalStarDustEarned = (st.totalStarDustEarned ?? 0) + STARSHIP_STARTER_STARDUST;
    st.starDustSeeded = true;
    st.decks.bridge = { unlocked: true, level: 1 };
    st.decks.warp_core = { unlocked: true, level: 1 };
    if (this.local.advisorVipId) {
      st.seats[0] = this.local.advisorVipId;
    }
    this.addLocalSeasonXp(80);
    saveLocal(this.local);
    return {
      ok: true,
      message: `独立星舰启航！S1/S3 上线并获赠 ${STARSHIP_STARTER_STARDUST} 起步曲率星尘`,
      data: this.buildLocalAppData(),
    };
  }

  async unlockStarshipDeck(deckId: StarshipDeckId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/deck/unlock", { deckId });
      if (!ok) return { ok: false, message: String(body.message || "启用舱室失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STARSHIP_DECK_CATALOG.find((x) => x.id === deckId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : deckId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用星舰舱室 ${def ? `${def.code} ${def.name}` : deckId}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    const def = STARSHIP_DECK_CATALOG.find((x) => x.id === deckId);
    if (!def) return { ok: false, message: "无效的星舰舱室", data: cur };
    if (!st.launched) return { ok: false, message: "请先启航建造星舰", data: cur };
    if (st.decks[deckId]?.unlocked) return { ok: false, message: "该舱室已启用", data: cur };
    if (st.starDust < def.unlockCost) {
      return { ok: false, message: `星尘不足，开启 ${def.name} 需 ${def.unlockCost} 星尘`, data: cur };
    }
    if (deckId !== "warp_core") {
      const { used, cap } = computeLocalStarshipPowerLoad(st);
      if (used + 3 > cap) {
        return { ok: false, message: `星舰电力负载不足（${used}/${cap}，开启需 +3⚡），请先升级 S1 曲率引擎舱或舰体升阶`, data: cur };
      }
    }
    const bayRank = def.bayIndex + (def.section === "lower" ? 3 : 0);
    const dur = starshipBuildDurationSec(bayRank, 1, true, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("starship", "unlock", deckId, `${def.code} ${def.name}`, 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "星舰施工队列已满", data: cur };
    st.starDust -= def.unlockCost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} 已排程组装（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async upgradeStarshipDeck(deckId: StarshipDeckId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/deck/upgrade", { deckId });
      if (!ok) return { ok: false, message: String(body.message || "升级舱室失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STARSHIP_DECK_CATALOG.find((x) => x.id === deckId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : deckId} Lv.${job.targetLevel} 已排程改装（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : deckId} 升级至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    const def = STARSHIP_DECK_CATALOG.find((x) => x.id === deckId);
    if (!def) return { ok: false, message: "无效的星舰舱室", data: cur };
    if (!st.launched) return { ok: false, message: "请先启航建造星舰", data: cur };
    const slot = st.decks[deckId];
    if (!slot?.unlocked) return { ok: false, message: "请先启用该星舰舱室", data: cur };
    const cost = starshipDeckUpgradeCost(def, slot.level);
    if (cost === null) return { ok: false, message: "该舱室已升至满级", data: cur };
    if (st.starDust < cost) {
      return { ok: false, message: `星尘不足，升级 ${def.name} 需 ${cost} 星尘`, data: cur };
    }
    if (deckId !== "warp_core") {
      const { used, cap } = computeLocalStarshipPowerLoad(st);
      if (used + 1 > cap) {
        return { ok: false, message: `星舰电力负载不足（${used}/${cap}，升级需 +1⚡），请先升级 S1 曲率引擎舱或舰体升阶`, data: cur };
      }
    }
    const bayRank = def.bayIndex + (def.section === "lower" ? 3 : 0);
    const dur = starshipBuildDurationSec(bayRank, slot.level + 1, false, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("starship", "upgrade", deckId, `${def.code} ${def.name}`, slot.level + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "星舰施工队列已满", data: cur };
    st.starDust -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} Lv.${slot.level + 1} 已排程改装（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async upgradeStarshipSystem(systemId: StarshipSystemId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/system/upgrade", { systemId });
      if (!ok) return { ok: false, message: String(body.message || "改装升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STARSHIP_SYSTEM_CATALOG.find((x) => x.id === systemId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? systemId} Lv.${job.targetLevel} 已排程研发（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? systemId} 改装升至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    const def = STARSHIP_SYSTEM_CATALOG.find((x) => x.id === systemId);
    if (!def) return { ok: false, message: "无效的舰体改装项", data: cur };
    if (!st.launched) return { ok: false, message: "请先启航建造星舰", data: cur };
    const curLv = st.systems?.[systemId] ?? 0;
    const cost = starshipSystemNextCost(def, curLv);
    if (cost === null) return { ok: false, message: "该改装已升至满级", data: cur };
    if (st.starDust < cost) {
      return { ok: false, message: `星尘不足，升级 ${def.name} 需 ${cost} 星尘`, data: cur };
    }
    const dur = starshipSystemBuildDurationSec(curLv + 1, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("starship", "system", systemId, def.name, curLv + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "星舰施工队列已满", data: cur };
    st.starDust -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.name} Lv.${curLv + 1} 已排程改装（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async assignStarshipSeat(seatIndex: number, vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/seat/assign", { seatIndex, vipId });
      if (!ok) return { ok: false, message: String(body.message || "驻舰派驻失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const sdef = STARSHIP_SEAT_CATALOG[seatIndex];
      const vdef = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
      return {
        ok: true,
        message: vipId
          ? `已派驻 ${vdef?.name ?? vipId} 担任${sdef?.role ?? "舰桥官"}`
          : `已清空${sdef?.role ?? "舰桥席位"}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (!st.launched) return { ok: false, message: "请先启航建造星舰", data: cur };
    if (seatIndex < 0 || seatIndex >= 6) return { ok: false, message: "驻舰席位编号必须在 0~5 之间", data: cur };
    if (vipId && !AI_SQUAD_CATALOG.some((v) => v.id === vipId)) {
      return { ok: false, message: "无效的 AI 天团角色", data: cur };
    }
    if (vipId) {
      for (let i = 0; i < 6; i += 1) {
        if (st.seats[i] === vipId) st.seats[i] = "";
      }
    }
    st.seats[seatIndex] = vipId;
    saveLocal(this.local);
    const sdef = STARSHIP_SEAT_CATALOG[seatIndex];
    const vdef = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
    return {
      ok: true,
      message: vipId
        ? `已派驻 ${vdef?.name ?? vipId} 担任${sdef?.role ?? "舰桥官"}`
        : `已清空${sdef?.role ?? "舰桥席位"}`,
      data: this.buildLocalAppData(),
    };
  }

  async collectStarshipYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取星舰星尘失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `星舰曲率星尘入库 +${collected} 星尘` : "当前星舰暂无待收取星尘",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (!st.launched) return { ok: false, collected: 0, message: "请先启航建造星舰", data: cur };
    const collected = cur.starship?.pendingCollect ?? 0;
    if (collected > 0) {
      st.starDust += collected;
      st.totalStarDustEarned = (st.totalStarDustEarned ?? 0) + collected;
      this.addLocalSeasonXp(20);
      st.lastCollectAt = Date.now();
      saveLocal(this.local);
    }
    return {
      ok: true,
      collected,
      message: collected > 0 ? `星舰曲率星尘入库 +${collected} 星尘` : "当前星舰暂无待收取星尘",
      data: this.buildLocalAppData(),
    };
  }

  async startStarshipVoyage(routeId: StarshipRouteId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/voyage/start", { routeId });
      if (!ok) return { ok: false, message: String(body.message || "启航巡航失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const rdef = STARSHIP_ROUTE_CATALOG.find((r) => r.id === routeId);
      return {
        ok: true,
        message: `曲率引擎点火！星舰已驶向「${rdef?.name ?? routeId}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (!st.launched) return { ok: false, message: "请先启航建造星舰", data: cur };
    if (st.activeVoyage) return { ok: false, message: "当前星舰正在巡航中，请待返航领取后再出发", data: cur };
    const rState = cur.starship?.routes.find((r) => r.id === routeId);
    if (!rState) return { ok: false, message: "无效的星际航线", data: cur };
    if (!rState.unlocked) return { ok: false, message: rState.lockReason || "航线条件未满足", data: cur };
    const nowMs = Date.now();
    st.activeVoyage = {
      id: `voy_${nowMs}`,
      routeId,
      startedAt: nowMs,
      endsAt: nowMs + rState.effectiveDurationSec * 1000,
    };
    saveLocal(this.local);
    return { ok: true, message: `曲率引擎点火！星舰已驶向「${rState.name}」`, data: this.buildLocalAppData() };
  }

  async claimStarshipVoyage(): Promise<{
    ok: boolean;
    starDust: number;
    points: number;
    tickets: number;
    shards: number;
    starCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/voyage/claim", {});
      if (!ok) {
        return {
          ok: false,
          starDust: 0,
          points: 0,
          tickets: 0,
          shards: 0,
          starCores: 0,
          message: String(body.message || "航线领奖失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const dust = Number(d.starDust || 0);
      const pts = Number(d.points || 0);
      const tickets = Number(d.tickets || 0);
      const shards = Number(d.shards || 0);
      const starCores = Number(d.starCores || 0);
      const parts = [];
      if (dust > 0) parts.push(`+${dust} 星尘`);
      if (pts > 0) parts.push(`+${pts} 积分`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (starCores > 0) parts.push(`+${starCores} 星核`);
      return {
        ok: true,
        starDust: dust,
        points: pts,
        tickets,
        shards,
        starCores,
        message: `星舰返航卸载完毕：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (!st.launched || !st.activeVoyage) {
      return { ok: false, starDust: 0, points: 0, tickets: 0, shards: 0, starCores: 0, message: "当前没有可领取的星际航线", data: cur };
    }
    if (Date.now() < st.activeVoyage.endsAt) {
      return { ok: false, starDust: 0, points: 0, tickets: 0, shards: 0, starCores: 0, message: "星舰尚未返航，请稍后再领取", data: cur };
    }
    const rState = cur.starship?.routes.find((r) => r.id === st.activeVoyage!.routeId);
    const dust = rState?.effectiveStarDust ?? 65;
    const pts = rState?.effectivePoints ?? 35;
    const commsBonus = st.seats[3] ? 0.06 : 0;
    const tickets = rState && (rState.ticketChance >= 1 || Math.random() < rState.ticketChance + commsBonus) ? 1 : 0;
    const shards = rState && Math.random() < rState.shardChance + commsBonus ? 1 : 0;
    const starCores = rState && rState.starCoreChance > 0 && Math.random() < rState.starCoreChance ? 1 : 0;
    st.starDust += dust;
    st.totalStarDustEarned = (st.totalStarDustEarned ?? 0) + dust;
    this.addLocalPoints(pts);
    if (tickets > 0) this.local.gacha.tickets += tickets;
    if (shards > 0) {
      const cids = Object.keys(this.local.crew);
      const cid = cids[Math.floor(Math.random() * cids.length)];
      if (cid) this.local.crew[cid].shards += shards;
    }
    if (starCores > 0) {
      this.local.starCores += starCores;
      this.local.totalStarCoresEarned += starCores;
    }
    const beacons = st.activeVoyage.routeId === "nebula_frontier" ? 3 : st.activeVoyage.routeId === "mars_corridor" ? 2 : 1;
    const charts = st.activeVoyage.routeId === "nebula_frontier" ? 2 : 1;
    const mats = this.ensureLocalMaterials();
    mats.computeBeacons += beacons;
    mats.starCharts += charts;
    this.addLocalSeasonXp(45);
    st.totalStarshipPoints += pts;
    st.voyagesCompleted += 1;
    st.activeVoyage = null;
    saveLocal(this.local);
    const parts = [`+${dust} 星尘`, `+${pts} 词元币`, `+${beacons} 算力信标`, `+${charts} 星图`];
    if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
    if (shards > 0) parts.push(`+${shards} 碎片`);
    if (starCores > 0) parts.push(`+${starCores} 星核`);
    return {
      ok: true,
      starDust: dust,
      points: pts,
      tickets,
      shards,
      starCores,
      message: `星舰返航卸载完毕：${parts.join(" · ")}`,
      data: this.buildLocalAppData(),
    };
  }

  // ==================== Independent Orbital Space Station APIs ====================

  async launchStation(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "轨道太空站建造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `OH-STATION 01 太空站建成！O1/O2 上线并获赠 ${STATION_STARTER_ORBIT_ALLOY} 轨道晶圆`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const ship = this.ensureLocalStarship();
    if (st.launched) return { ok: false, message: "轨道太空站已建成，无需重复建造", data: cur };
    const shipTotalLv = cur.starship?.totalDeckLevel ?? 0;
    const shipUnlocked = cur.starship?.unlockedDeckCount ?? 0;
    if (!ship.launched || (shipTotalLv < STATION_REQ_STARSHIP_TOTAL_LEVEL && shipUnlocked < STATION_REQ_STARSHIP_UNLOCKED)) {
      return {
        ok: false,
        message: `需先启航星舰并达到总级 ≥ ${STATION_REQ_STARSHIP_TOTAL_LEVEL}（或解锁 ${STATION_REQ_STARSHIP_UNLOCKED} 舱）`,
        data: cur,
      };
    }
    if (this.local.points < STATION_LAUNCH_POINTS_COST) {
      return { ok: false, message: `积分不足，建造太空站需 ${STATION_LAUNCH_POINTS_COST} 积分`, data: cur };
    }
    if (ship.starDust < STATION_LAUNCH_STARDUST_COST) {
      return { ok: false, message: `星尘不足，建造太空站需 ${STATION_LAUNCH_STARDUST_COST} 星尘`, data: cur };
    }
    const nowMs = Date.now();
    this.local.points -= STATION_LAUNCH_POINTS_COST;
    ship.starDust -= STATION_LAUNCH_STARDUST_COST;
    st.launched = true;
    st.launchedAt = nowMs;
    st.lastCollectAt = nowMs;
    st.orbitAlloy += STATION_STARTER_ORBIT_ALLOY;
    st.totalOrbitAlloyEarned += STATION_STARTER_ORBIT_ALLOY;
    st.modules.docking_port = { unlocked: true, level: 1 };
    st.modules.solar_ring = { unlocked: true, level: 1 };
    this.addLocalSeasonXp(100);
    saveLocal(this.local);
    return {
      ok: true,
      message: `OH-STATION 01 太空站建成！O1/O2 上线并获赠 ${STATION_STARTER_ORBIT_ALLOY} 轨道晶圆`,
      data: this.buildLocalAppData(),
    };
  }

  async unlockStationModule(moduleId: StationModuleId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/module/unlock", { moduleId });
      if (!ok) return { ok: false, message: String(body.message || "启用太空站模块失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STATION_MODULE_CATALOG.find((m) => m.id === moduleId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : moduleId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用太空站模块 ${def ? `${def.code} ${def.name}` : moduleId}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const idx = STATION_MODULE_CATALOG.findIndex((m) => m.id === moduleId);
    const def = STATION_MODULE_CATALOG[idx];
    if (!def) return { ok: false, message: "无效的太空站模块", data: cur };
    if (!st.launched) return { ok: false, message: "请先建成轨道太空站", data: cur };
    if (st.modules[moduleId]?.unlocked) return { ok: false, message: "该模块已启用", data: cur };
    if (st.orbitAlloy < def.unlockCost) {
      return { ok: false, message: `轨道晶圆不足，启用 ${def.name} 需 ${def.unlockCost} 晶圆`, data: cur };
    }
    if (moduleId !== "solar_ring") {
      const { used, cap } = computeLocalStationPowerLoad(st);
      if (used + 3 > cap) {
        return { ok: false, message: `太空站能源负载不足（${used}/${cap}，开启需 +3⚡），请先升级 O2 太阳能环阵扩容`, data: cur };
      }
    }
    const dur = stationBuildDurationSec(idx, 1, true, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("station", "unlock", moduleId, `${def.code} ${def.name}`, 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "太空站施工队列已满", data: cur };
    st.orbitAlloy -= def.unlockCost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} 已排程建造（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async upgradeStationModule(moduleId: StationModuleId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/module/upgrade", { moduleId });
      if (!ok) return { ok: false, message: String(body.message || "升级太空站模块失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STATION_MODULE_CATALOG.find((m) => m.id === moduleId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : moduleId} Lv.${job.targetLevel} 已排程升级（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : moduleId} 升至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const idx = STATION_MODULE_CATALOG.findIndex((m) => m.id === moduleId);
    const def = STATION_MODULE_CATALOG[idx];
    if (!def) return { ok: false, message: "无效的太空站模块", data: cur };
    if (!st.launched) return { ok: false, message: "请先建成轨道太空站", data: cur };
    const slot = st.modules[moduleId];
    if (!slot?.unlocked) return { ok: false, message: "请先启用该太空站模块", data: cur };
    const cost = stationModuleUpgradeCost(def, slot.level);
    if (cost === null) return { ok: false, message: "该模块已达满级", data: cur };
    if (st.orbitAlloy < cost) {
      return { ok: false, message: `轨道晶圆不足，升级 ${def.name} 需 ${cost} 晶圆`, data: cur };
    }
    if (moduleId !== "solar_ring") {
      const { used, cap } = computeLocalStationPowerLoad(st);
      if (used + 1 > cap) {
        return { ok: false, message: `太空站能源负载不足（${used}/${cap}，升级需 +1⚡），请先升级 O2 太阳能环阵扩容`, data: cur };
      }
    }
    const dur = stationBuildDurationSec(idx, slot.level + 1, false, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("station", "upgrade", moduleId, `${def.code} ${def.name}`, slot.level + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "太空站施工队列已满", data: cur };
    st.orbitAlloy -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} Lv.${slot.level + 1} 已排程施工（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async collectStationYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取轨道晶圆失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `太空站轨道晶圆入库 +${collected} 晶圆` : "当前太空站暂无待收取晶圆",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    if (!st.launched) return { ok: false, collected: 0, message: "请先建成轨道太空站", data: cur };
    const collected = cur.station?.pendingCollect ?? 0;
    if (collected > 0) {
      st.orbitAlloy += collected;
      st.totalOrbitAlloyEarned += collected;
      st.lastCollectAt = Date.now();
      this.addLocalSeasonXp(25);
      saveLocal(this.local);
    }
    return {
      ok: true,
      collected,
      message: collected > 0 ? `太空站轨道晶圆入库 +${collected} 晶圆` : "当前太空站暂无待收取晶圆",
      data: this.buildLocalAppData(),
    };
  }

  async runStationOrder(orderId: StationOrderId): Promise<{
    ok: boolean;
    rewardOrbitAlloy: number;
    rewardTickets: number;
    rewardShards: number;
    rewardStarCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/order/run", { orderId });
      if (!ok) {
        return {
          ok: false,
          rewardOrbitAlloy: 0,
          rewardTickets: 0,
          rewardShards: 0,
          rewardStarCores: 0,
          message: String(body.message || "精炼订单执行失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const alloy = Number(d.rewardOrbitAlloy || 0);
      const tickets = Number(d.rewardTickets || 0);
      const shards = Number(d.rewardShards || 0);
      const starCores = Number(d.rewardStarCores || 0);
      const parts: string[] = [];
      if (alloy > 0) parts.push(`+${alloy} 晶圆`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (starCores > 0) parts.push(`+${starCores} 星核`);
      return {
        ok: true,
        rewardOrbitAlloy: alloy,
        rewardTickets: tickets,
        rewardShards: shards,
        rewardStarCores: starCores,
        message: `星港订单交付完成：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const ship = this.ensureLocalStarship();
    const oState = cur.station?.orders.find((o) => o.id === orderId);
    const def = STATION_ORDER_CATALOG.find((o) => o.id === orderId);
    if (!oState || !def) {
      return { ok: false, rewardOrbitAlloy: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: "无效的星港订单", data: cur };
    }
    if (!oState.unlocked || oState.remainingRuns <= 0) {
      return {
        ok: false,
        rewardOrbitAlloy: 0,
        rewardTickets: 0,
        rewardShards: 0,
        rewardStarCores: 0,
        message: oState.lockReason || "订单不可执行",
        data: cur,
      };
    }
    if ((def.costPoints ?? 0) > this.local.points) {
      return { ok: false, rewardOrbitAlloy: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: `积分不足，需 ${def.costPoints} 积分`, data: cur };
    }
    if ((def.costStarDust ?? 0) > ship.starDust) {
      return { ok: false, rewardOrbitAlloy: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: `星尘不足，需 ${def.costStarDust} 星尘`, data: cur };
    }
    if ((def.costOrbitAlloy ?? 0) > st.orbitAlloy) {
      return { ok: false, rewardOrbitAlloy: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: `轨道晶圆不足，需 ${def.costOrbitAlloy} 晶圆`, data: cur };
    }
    this.local.points -= def.costPoints ?? 0;
    ship.starDust -= def.costStarDust ?? 0;
    st.orbitAlloy -= def.costOrbitAlloy ?? 0;
    const alloy = oState.effectiveRewardOrbitAlloy;
    const tickets = def.rewardTickets ?? 0;
    const shards = def.rewardShards ?? 0;
    const starCores = def.rewardStarCores ?? 0;
    if (alloy > 0) {
      st.orbitAlloy += alloy;
      st.totalOrbitAlloyEarned += alloy;
    }
    if (tickets > 0) this.local.gacha.tickets += tickets;
    if (shards > 0) {
      const cids = Object.keys(this.local.crew);
      const cid = cids[Math.floor(Math.random() * cids.length)];
      if (cid) this.local.crew[cid].shards += shards;
    }
    if (starCores > 0) {
      this.local.starCores += starCores;
      this.local.totalStarCoresEarned += starCores;
    }
    if (def.limitPeriod === "weekly") {
      st.orderWeeklyCounts[def.id] = (st.orderWeeklyCounts[def.id] || 0) + 1;
    } else {
      st.orderDailyCounts[def.id] = (st.orderDailyCounts[def.id] || 0) + 1;
    }
    st.ordersCompleted += 1;
    this.addLocalSeasonXp(30);
    saveLocal(this.local);
    const parts: string[] = [];
    if (alloy > 0) parts.push(`+${alloy} 晶圆`);
    if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
    if (shards > 0) parts.push(`+${shards} 碎片`);
    if (starCores > 0) parts.push(`+${starCores} 星核`);
    return {
      ok: true,
      rewardOrbitAlloy: alloy,
      rewardTickets: tickets,
      rewardShards: shards,
      rewardStarCores: starCores,
      message: `星港订单交付完成：${parts.join(" · ")}`,
      data: this.buildLocalAppData(),
    };
  }

  async upgradeStationResearch(researchId: StationResearchId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/research/upgrade", { researchId });
      if (!ok) return { ok: false, message: String(body.message || "轨道科研升级失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STATION_RESEARCH_CATALOG.find((r) => r.id === researchId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? researchId} Lv.${job.targetLevel} 已排程科研（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? researchId} 科研升至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const def = STATION_RESEARCH_CATALOG.find((r) => r.id === researchId);
    if (!def) return { ok: false, message: "无效的轨道科研项", data: cur };
    if (!st.launched) return { ok: false, message: "请先建成轨道太空站", data: cur };
    const curLv = st.research[researchId] ?? 0;
    const cost = stationResearchNextCost(def, curLv);
    if (cost === null) return { ok: false, message: "该轨道科研已升至满级", data: cur };
    if (st.orbitAlloy < cost) {
      return { ok: false, message: `轨道晶圆不足，研发 ${def.name} 需 ${cost} 晶圆`, data: cur };
    }
    const dur = stationResearchBuildDurationSec(curLv + 1, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("station", "research", researchId, def.name, curLv + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "太空站施工队列已满", data: cur };
    st.orbitAlloy -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.name} Lv.${curLv + 1} 已排程科研（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  /** Demo/QA-only helper to seed a launched Starship with 6 seated AI Bridge Officers, StarDust & optional warp voyage. */
  seedDemoStarship(opts?: { launched?: boolean; warping?: boolean; readyToClaim?: boolean }): BunkerAppData {
    if (this.capabilities.live) return this.buildLocalAppData();
    const nowMs = Date.now();
    for (const fid of ["b1", "b2", "b3", "b4", "b5", "b6"] as const) {
      this.local.floors[fid] = { ...(this.local.floors[fid] ?? { chips: [] }), unlocked: true, level: Math.max(3, this.local.floors[fid]?.level || 3) };
    }
    this.local.points = Math.max(this.local.points, 8000);
    const launched = opts?.launched ?? true;
    const st = this.ensureLocalStarship();
    if (!launched) {
      st.launched = false;
      st.starDust = 0;
      st.starDustSeeded = false;
      st.activeVoyage = null;
    } else {
      st.launched = true;
      st.launchedAt = nowMs - 3 * 3600_000;
      st.lastCollectAt = nowMs - 2 * 3600_000;
      st.starDust = Math.max(st.starDust, 3200);
      st.totalStarDustEarned = Math.max(st.totalStarDustEarned ?? 0, 4800);
      st.starDustSeeded = true;
      st.decks = {
        warp_core: { unlocked: true, level: 5 },
        observatory: { unlocked: true, level: 4 },
        bridge: { unlocked: true, level: 6 },
        cargo_bay: { unlocked: true, level: 3 },
        hydroponics: { unlocked: true, level: 4 },
        hangar: { unlocked: true, level: 5 },
      };
      st.systems = {
        thruster_tuning: Math.max(2, st.systems?.thruster_tuning ?? 0),
        bridge_matrix: Math.max(2, st.systems?.bridge_matrix ?? 0),
        cargo_expansion: Math.max(1, st.systems?.cargo_expansion ?? 0),
      };
      st.seats = ["hajimi", "cmei", "gmei", "doubao", "dafeiyu", "luna-lab"];
      for (const vid of st.seats) {
        this.local.vipsMet[vid] = Math.max(1, this.local.vipsMet[vid] || 0);
        this.local.vipAffinity[vid] = Math.max(60, this.local.vipAffinity[vid] || 0);
      }
      st.voyagesCompleted = Math.max(2, st.voyagesCompleted);
      st.totalStarshipPoints = Math.max(1280, st.totalStarshipPoints);
      if (opts?.warping) {
        st.activeVoyage = {
          id: `voy_demo_${nowMs}`,
          routeId: "nebula_frontier",
          startedAt: nowMs - 25 * 60_000,
          endsAt: opts.readyToClaim ? nowMs - 5_000 : nowMs + 42 * 60_000,
        };
      } else {
        st.activeVoyage = null;
      }
    }
    saveLocal(this.local);
    return this.buildLocalAppData();
  }

  /** Demo/QA-only helper to seed Orbital Space Station (drydock or fully launched with O1-O6 & OrbitAlloy). */
  seedDemoStation(opts?: { launched?: boolean }): BunkerAppData {
    if (this.capabilities.live) return this.buildLocalAppData();
    this.seedDemoStarship({ launched: true });
    const nowMs = Date.now();
    const st = this.ensureLocalStation();
    const launched = opts?.launched ?? true;
    if (!launched) {
      st.launched = false;
      st.orbitAlloy = 0;
    } else {
      st.launched = true;
      st.launchedAt = nowMs - 4 * 3600_000;
      st.lastCollectAt = nowMs - 2 * 3600_000;
      st.orbitAlloy = Math.max(st.orbitAlloy, 2400);
      st.totalOrbitAlloyEarned = Math.max(st.totalOrbitAlloyEarned, 4200);
      st.modules = {
        docking_port: { unlocked: true, level: 4 },
        solar_ring: { unlocked: true, level: 3 },
        quantum_relay: { unlocked: true, level: 3 },
        wafer_foundry: { unlocked: true, level: 2 },
        trade_exchange: { unlocked: true, level: 2 },
        command_ring: { unlocked: true, level: 2 },
      };
      st.research = {
        orbital_battery: 2,
        cross_resonance: 2,
        logistics_ai: 1,
        colony_survey: 3,
      };
    }
    saveLocal(this.local);
    return this.buildLocalAppData();
  }

  private ensureLocalColony(): LocalColonySave {
    const base = defaultLocalColonySave();
    if (!this.local.colony) {
      this.local.colony = base;
    } else {
      this.local.colony = {
        ...base,
        ...this.local.colony,
        outposts: { ...base.outposts, ...(this.local.colony.outposts ?? {}) },
        directives: { ...base.directives, ...(this.local.colony.directives ?? {}) },
        shipmentDailyCounts:
          this.local.colony.shipmentDayKey === this.local.day ? { ...(this.local.colony.shipmentDailyCounts ?? {}) } : {},
        shipmentWeeklyCounts:
          this.local.colony.shipmentWeekKey === this.local.weekKey ? { ...(this.local.colony.shipmentWeeklyCounts ?? {}) } : {},
      };
      this.local.colony.shipmentDayKey = this.local.day;
      this.local.colony.shipmentWeekKey = this.local.weekKey;
    }
    return this.local.colony;
  }

  // ==================== Independent Planetary Colony APIs ====================

  async launchColony(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/launch", {});
      if (!ok) return { ok: false, message: String(body.message || "建立行星殖民地失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `OH-COLONY 01 行星着陆成功！C1/C2 上线并获赠 ${COLONY_STARTER_HELIUM3} 氦-3`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    const st = this.ensureLocalStation();
    const ship = this.ensureLocalStarship();
    if (col.launched) return { ok: false, message: "行星殖民地已建立，无需重复降落", data: cur };
    const stTotalLv = cur.station?.totalModuleLevel ?? 0;
    const stUnlocked = cur.station?.unlockedModuleCount ?? 0;
    const surveyLv = st.research.colony_survey ?? 0;
    if (!st.launched || (stTotalLv < COLONY_REQ_STATION_TOTAL_LEVEL && stUnlocked < COLONY_REQ_STATION_UNLOCKED && surveyLv < COLONY_REQ_COLONY_SURVEY_LEVEL)) {
      return {
        ok: false,
        message: `需先建成太空站并达总级 ≥ ${COLONY_REQ_STATION_TOTAL_LEVEL}（或解锁 ${COLONY_REQ_STATION_UNLOCKED} 模块 / 殖民测绘 Lv.${COLONY_REQ_COLONY_SURVEY_LEVEL}）`,
        data: cur,
      };
    }
    if (ship.starDust < COLONY_LAUNCH_STARDUST_COST) {
      return { ok: false, message: `曲率星尘不足，建立殖民地需 ${COLONY_LAUNCH_STARDUST_COST} 星尘`, data: cur };
    }
    if (st.orbitAlloy < COLONY_LAUNCH_ORBIT_ALLOY_COST) {
      return { ok: false, message: `轨道晶圆不足，建立殖民地需 ${COLONY_LAUNCH_ORBIT_ALLOY_COST} 晶圆`, data: cur };
    }
    const nowMs = Date.now();
    ship.starDust -= COLONY_LAUNCH_STARDUST_COST;
    st.orbitAlloy -= COLONY_LAUNCH_ORBIT_ALLOY_COST;
    col.launched = true;
    col.launchedAt = nowMs;
    col.lastCollectAt = nowMs;
    col.helium3 += COLONY_STARTER_HELIUM3;
    col.totalHelium3Earned += COLONY_STARTER_HELIUM3;
    col.outposts.helium_extractor = { unlocked: true, level: 1 };
    col.outposts.bio_dome = { unlocked: true, level: 1 };
    this.addLocalSeasonXp(120);
    saveLocal(this.local);
    return {
      ok: true,
      message: `OH-COLONY 01 行星着陆成功！C1/C2 上线并获赠 ${COLONY_STARTER_HELIUM3} 氦-3`,
      data: this.buildLocalAppData(),
    };
  }

  async unlockColonyOutpost(outpostId: ColonyOutpostId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/outpost/unlock", { outpostId });
      if (!ok) return { ok: false, message: String(body.message || "启用殖民地前哨失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = COLONY_OUTPOST_CATALOG.find((o) => o.id === outpostId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : outpostId} 已排程施工（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `已启用殖民地前哨 ${def ? `${def.code} ${def.name}` : outpostId}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    const idx = COLONY_OUTPOST_CATALOG.findIndex((o) => o.id === outpostId);
    const def = COLONY_OUTPOST_CATALOG[idx];
    if (!def) return { ok: false, message: "无效的殖民地前哨", data: cur };
    if (!col.launched) return { ok: false, message: "请先建立行星殖民地", data: cur };
    if (col.outposts[outpostId]?.unlocked) return { ok: false, message: "该前哨已启用", data: cur };
    if (col.helium3 < def.unlockCost) {
      return { ok: false, message: `氦-3 不足，启用 ${def.name} 需 ${def.unlockCost} 氦-3`, data: cur };
    }
    const dur = colonyBuildDurationSec(idx, 1, true, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("colony", "unlock", outpostId, `${def.code} ${def.name}`, 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "殖民地施工队列已满", data: cur };
    col.helium3 -= def.unlockCost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} 已排程建造（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async upgradeColonyOutpost(outpostId: ColonyOutpostId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/outpost/upgrade", { outpostId });
      if (!ok) return { ok: false, message: String(body.message || "升级殖民地前哨失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = COLONY_OUTPOST_CATALOG.find((o) => o.id === outpostId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def ? `${def.code} ${def.name}` : outpostId} Lv.${job.targetLevel} 已排程扩建（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def ? `${def.code} ${def.name}` : outpostId} 升至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    const idx = COLONY_OUTPOST_CATALOG.findIndex((o) => o.id === outpostId);
    const def = COLONY_OUTPOST_CATALOG[idx];
    if (!def) return { ok: false, message: "无效的殖民地前哨", data: cur };
    if (!col.launched) return { ok: false, message: "请先建立行星殖民地", data: cur };
    const slot = col.outposts[outpostId];
    if (!slot?.unlocked) return { ok: false, message: "请先启用该前哨", data: cur };
    const cost = colonyOutpostUpgradeCost(def, slot.level);
    if (cost === null) return { ok: false, message: "该前哨已升至满级", data: cur };
    if (col.helium3 < cost) {
      return { ok: false, message: `氦-3 不足，升级 ${def.name} 需 ${cost} 氦-3`, data: cur };
    }
    const dur = colonyBuildDurationSec(idx, slot.level + 1, false, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("colony", "upgrade", outpostId, `${def.code} ${def.name}`, slot.level + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "殖民地施工队列已满", data: cur };
    col.helium3 -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.code} ${def.name} Lv.${slot.level + 1} 已排程扩建（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async collectColonyYield(): Promise<{ ok: boolean; collected: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/collect", {});
      if (!ok) return { ok: false, collected: 0, message: String(body.message || "收取殖民地氦-3 失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const collected = Number(d.collected || 0);
      return {
        ok: true,
        collected,
        message: collected > 0 ? `行星殖民地氦-3 入库 +${collected} 氦-3` : "当前殖民地暂无待收取氦-3",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    if (!col.launched) return { ok: false, collected: 0, message: "请先建立行星殖民地", data: cur };
    const collected = cur.colony?.pendingCollect ?? 0;
    if (collected > 0) {
      col.helium3 += collected;
      col.totalHelium3Earned += collected;
      col.lastCollectAt = Date.now();
      this.addLocalSeasonXp(30);
      saveLocal(this.local);
    }
    return {
      ok: true,
      collected,
      message: collected > 0 ? `行星殖民地氦-3 入库 +${collected} 氦-3` : "当前殖民地暂无待收取氦-3",
      data: this.buildLocalAppData(),
    };
  }

  async runColonyShipment(shipmentId: ColonyShipmentId): Promise<{
    ok: boolean;
    rewardHelium3: number;
    rewardPoints: number;
    rewardStarDust: number;
    rewardTickets: number;
    rewardShards: number;
    rewardStarCores: number;
    message: string;
    data: BunkerAppData;
  }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/shipment/run", { shipmentId });
      if (!ok) {
        return {
          ok: false,
          rewardHelium3: 0,
          rewardPoints: 0,
          rewardStarDust: 0,
          rewardTickets: 0,
          rewardShards: 0,
          rewardStarCores: 0,
          message: String(body.message || "天梯货运执行失败"),
          data: await this.fetchBunker(),
        };
      }
      const d = body.data as Record<string, unknown>;
      const he3 = Number(d.rewardHelium3 || 0);
      const pts = Number(d.rewardPoints || 0);
      const dust = Number(d.rewardStarDust || 0);
      const tickets = Number(d.rewardTickets || 0);
      const shards = Number(d.rewardShards || 0);
      const cores = Number(d.rewardStarCores || 0);
      const parts: string[] = [];
      if (he3 > 0) parts.push(`+${he3} 氦-3`);
      if (pts > 0) parts.push(`+${pts} 积分`);
      if (dust > 0) parts.push(`+${dust} 星尘`);
      if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
      if (shards > 0) parts.push(`+${shards} 碎片`);
      if (cores > 0) parts.push(`+${cores} 星核`);
      return {
        ok: true,
        rewardHelium3: he3,
        rewardPoints: pts,
        rewardStarDust: dust,
        rewardTickets: tickets,
        rewardShards: shards,
        rewardStarCores: cores,
        message: `天梯货运交付完成：${parts.join(" · ")}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    const st = this.ensureLocalStation();
    const ship = this.ensureLocalStarship();
    const sState = cur.colony?.shipments.find((s) => s.id === shipmentId);
    const def = COLONY_SHIPMENT_CATALOG.find((s) => s.id === shipmentId);
    if (!sState || !def) {
      return { ok: false, rewardHelium3: 0, rewardPoints: 0, rewardStarDust: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: "无效的天梯货运单", data: cur };
    }
    if (!sState.unlocked || sState.remainingRuns <= 0) {
      return {
        ok: false,
        rewardHelium3: 0,
        rewardPoints: 0,
        rewardStarDust: 0,
        rewardTickets: 0,
        rewardShards: 0,
        rewardStarCores: 0,
        message: sState.lockReason || "货运不可执行",
        data: cur,
      };
    }
    if ((def.costOrbitAlloy ?? 0) > st.orbitAlloy) {
      return { ok: false, rewardHelium3: 0, rewardPoints: 0, rewardStarDust: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: `轨道晶圆不足，需 ${def.costOrbitAlloy} 晶圆`, data: cur };
    }
    if ((def.costHelium3 ?? 0) > col.helium3) {
      return { ok: false, rewardHelium3: 0, rewardPoints: 0, rewardStarDust: 0, rewardTickets: 0, rewardShards: 0, rewardStarCores: 0, message: `氦-3 不足，需 ${def.costHelium3} 氦-3`, data: cur };
    }
    st.orbitAlloy -= def.costOrbitAlloy ?? 0;
    col.helium3 -= def.costHelium3 ?? 0;
    const he3 = sState.effectiveRewardHelium3;
    const pts = sState.effectiveRewardPoints;
    const dust = sState.effectiveRewardStarDust;
    const tickets = def.rewardTickets ?? 0;
    const shards = def.rewardShards ?? 0;
    const cores = def.rewardStarCores ?? 0;
    if (he3 > 0) {
      col.helium3 += he3;
      col.totalHelium3Earned += he3;
    }
    if (pts > 0) this.addLocalPoints(pts);
    if (dust > 0) {
      ship.starDust += dust;
      ship.totalStarDustEarned = (ship.totalStarDustEarned ?? 0) + dust;
    }
    if (tickets > 0) this.local.gacha.tickets += tickets;
    if (shards > 0) {
      const cids = Object.keys(this.local.crew);
      const cid = cids[Math.floor(Math.random() * cids.length)];
      if (cid) this.local.crew[cid].shards += shards;
    }
    if (cores > 0) {
      this.local.starCores += cores;
      this.local.totalStarCoresEarned += cores;
    }
    if (def.id === "gaia_singularity") {
      const mats = this.ensureLocalMaterials();
      mats.cryoCrystals += 20;
      mats.xenoGenes += 20;
    }
    if (def.limitPeriod === "weekly") {
      col.shipmentWeeklyCounts[def.id] = (col.shipmentWeeklyCounts[def.id] || 0) + 1;
    } else {
      col.shipmentDailyCounts[def.id] = (col.shipmentDailyCounts[def.id] || 0) + 1;
    }
    col.shipmentsCompleted += 1;
    this.addLocalSeasonXp(35);
    saveLocal(this.local);
    const parts: string[] = [];
    if (he3 > 0) parts.push(`+${he3} 氦-3`);
    if (pts > 0) parts.push(`+${pts} 词元币`);
    if (dust > 0) parts.push(`+${dust} 星尘`);
    if (tickets > 0) parts.push(`+${tickets} 扭蛋币`);
    if (shards > 0) parts.push(`+${shards} 碎片`);
    if (cores > 0) parts.push(`+${cores} 星核`);
    if (def.id === "gaia_singularity") parts.push("+20 超导冰晶", "+20 星际基因");
    return {
      ok: true,
      rewardHelium3: he3,
      rewardPoints: pts,
      rewardStarDust: dust,
      rewardTickets: tickets,
      rewardShards: shards,
      rewardStarCores: cores,
      message: `天梯货运交付完成：${parts.join(" · ")}`,
      data: this.buildLocalAppData(),
    };
  }

  async upgradeColonyDirective(directiveId: ColonyDirectiveId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/colony/directive/upgrade", { directiveId });
      if (!ok) return { ok: false, message: String(body.message || "推进生态法令失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = COLONY_DIRECTIVE_CATALOG.find((x) => x.id === directiveId);
      const job = d.job as BuildJobState | undefined;
      return {
        ok: true,
        message: d.queued && job
          ? `${def?.name ?? directiveId} Lv.${job.targetLevel} 已排程推进（预计 ${fmtCompactDuration(job.totalSec)}）`
          : `${def?.name ?? directiveId} 升至 Lv.${d.level ?? ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const col = this.ensureLocalColony();
    const def = COLONY_DIRECTIVE_CATALOG.find((x) => x.id === directiveId);
    if (!def) return { ok: false, message: "无效的生态法令", data: cur };
    if (!col.launched) return { ok: false, message: "请先建立行星殖民地", data: cur };
    const curLv = col.directives[directiveId] ?? 0;
    const cost = colonyDirectiveNextCost(def, curLv);
    if (cost === null) return { ok: false, message: "该生态法令已达满级", data: cur };
    if (col.helium3 < cost) {
      return { ok: false, message: `氦-3 不足，推进 ${def.name} 需 ${cost} 氦-3`, data: cur };
    }
    const dur = colonyDirectiveBuildDurationSec(curLv + 1, this.localBuildSpeedBonusPct());
    const enq = this.enqueueLocalBuildJob("colony", "directive", directiveId, def.name, curLv + 1, dur);
    if (!enq.ok) return { ok: false, message: enq.error || "殖民地施工队列已满", data: cur };
    col.helium3 -= cost;
    saveLocal(this.local);
    return { ok: true, message: `${def.name} Lv.${curLv + 1} 已排程推进（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  // ==================== Haolema 2.0 Stage 1 Endpoints ====================

  async speedupJob(
    jobId: string,
    mode: "free" | "speedup",
    seconds = 0,
  ): Promise<{ ok: boolean; completed?: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/queue/speedup", { jobId, mode, seconds });
      if (!ok) return { ok: false, message: String(body.message || "工程加速失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const completed = Boolean(d.completed);
      return {
        ok: true,
        completed,
        message: mode === "free" ? "免费秒完施工已生效" : completed ? "算力加速完成，工程已竣工！" : "算力加速已注入",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    this.settleLocalBuildQueue(nowMs);
    const bIdx = this.local.buildQueue.findIndex((j) => j.id === jobId);
    const st = this.ensureLocalStation();
    const fQueue = st.foundryQueue ?? [];
    const fIdx = bIdx < 0 ? fQueue.findIndex((j) => j.id === jobId) : -1;
    const gal = this.ensureLocalGalaxy(nowMs);
    const conquestMatch = bIdx < 0 && fIdx < 0 && gal.activeConquest?.id === jobId;
    if (bIdx < 0 && fIdx < 0 && !conquestMatch) {
      return { ok: false, message: "未找到对应施工、制造或远征任务", data: this.buildLocalAppData() };
    }
    const target =
      bIdx >= 0 ? this.local.buildQueue[bIdx] : fIdx >= 0 ? fQueue[fIdx] : gal.activeConquest!;
    const remSec = Math.ceil(Math.max(0, target.endsAt - nowMs) / 1000);
    if (remSec <= 0) {
      this.settleLocalBuildQueue(nowMs);
      return { ok: true, completed: true, message: "任务已完工", data: this.buildLocalAppData() };
    }
    if (mode === "free") {
      if (remSec > FREE_FINISH_THRESHOLD_SEC) {
        return { ok: false, message: `仅剩 ≤ ${Math.floor(FREE_FINISH_THRESHOLD_SEC / 60)} 分钟时可免费秒完`, data: this.buildLocalAppData() };
      }
      target.endsAt = nowMs;
      this.settleLocalBuildQueue(nowMs);
      saveLocal(this.local);
      return { ok: true, completed: true, message: "免费秒完施工已生效", data: this.buildLocalAppData() };
    }
    const avail = Math.max(0, this.local.speedupSeconds || 0);
    if (avail <= 0) {
      return { ok: false, message: "算力加速时长不足（通过 Sub2API 正常调用模型自动充能）", data: this.buildLocalAppData() };
    }
    const reqSec = seconds > 0 ? seconds : remSec;
    const spend = Math.min(avail, remSec, reqSec);
    this.local.speedupSeconds = avail - spend;
    target.endsAt = Math.max(nowMs, target.endsAt - spend * 1000);
    const completed = target.endsAt <= nowMs;
    this.settleLocalBuildQueue(nowMs);
    saveLocal(this.local);
    return {
      ok: true,
      completed,
      message: completed
        ? `消耗 ${fmtCompactDuration(spend)} 算力加速，工程立即竣工！`
        : `注入 ${fmtCompactDuration(spend)} 算力加速，进度大幅推进`,
      data: this.buildLocalAppData(),
    };
  }

  async syncQueues(): Promise<{ ok: boolean; completedCount: number; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/queue/sync", {});
      if (!ok) return { ok: false, completedCount: 0, data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        completedCount: Number(d.completedCount || 0),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const completedCount = this.settleLocalBuildQueue(Date.now());
    return { ok: true, completedCount, data: this.buildLocalAppData() };
  }

  async exchangeGachaTicket(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/gacha/exchange", {});
      if (!ok) return { ok: false, message: String(body.message || "兑换扭蛋币失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `兑换成功 +1 扭蛋币（今日 ${d.exchangeToday ?? ""}/${TICKET_EXCHANGE_DAILY_CAP}）`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const used = this.local.ticketExchangesToday || 0;
    if (used >= TICKET_EXCHANGE_DAILY_CAP) {
      return { ok: false, message: `今日限额兑换已达上限（${TICKET_EXCHANGE_DAILY_CAP}/${TICKET_EXCHANGE_DAILY_CAP}）`, data: this.buildLocalAppData() };
    }
    const cost = TICKET_EXCHANGE_COSTS[used];
    if (this.local.points < cost) {
      return { ok: false, message: `词元币不足，本次兑换需 ${cost} 词元币`, data: this.buildLocalAppData() };
    }
    this.local.points -= cost;
    this.local.gacha.tickets += 1;
    this.local.ticketExchangesToday = used + 1;
    saveLocal(this.local);
    return {
      ok: true,
      message: `消耗 ${cost} 词元币兑换 +1 扭蛋币（今日 ${this.local.ticketExchangesToday}/${TICKET_EXCHANGE_DAILY_CAP}）`,
      data: this.buildLocalAppData(),
    };
  }

  async dismantleChip(chipId: string, batchAll = false): Promise<{ ok: boolean; gainDust: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/chip/dismantle", { chipId, batchAll });
      if (!ok) return { ok: false, gainDust: 0, message: String(body.message || "分解芯片失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const gainDust = Number(d.gainDust || 0);
      return {
        ok: true,
        gainDust,
        message: `分解富余芯片，收获 +${gainDust} 芯片粉尘`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const mats = this.ensureLocalMaterials();
    let gainDust = 0;
    let totalCount = 0;
    if (batchAll) {
      for (const cdef of CHIP_CATALOG) {
        const rec = this.local.chips[cdef.id];
        if (!rec || rec.count <= 1) continue;
        const surplus = rec.count - 1;
        rec.count = 1;
        gainDust += surplus * chipDismantleDust(cdef.rarity);
        totalCount += surplus;
      }
    } else {
      const cdef = CHIP_CATALOG.find((c) => c.id === chipId);
      const rec = this.local.chips[chipId];
      if (!cdef || !rec || rec.count <= 1) {
        return { ok: false, gainDust: 0, message: "该芯片没有多余副本可分解（保留至少 1 枚本体）", data: this.buildLocalAppData() };
      }
      rec.count -= 1;
      gainDust = chipDismantleDust(cdef.rarity);
      totalCount = 1;
    }
    if (totalCount <= 0) {
      return { ok: false, gainDust: 0, message: "当前没有富余芯片副本可分解", data: this.buildLocalAppData() };
    }
    mats.chipDust += gainDust;
    saveLocal(this.local);
    return {
      ok: true,
      gainDust,
      message: `分解 ${totalCount} 枚富余芯片，入账 +${gainDust} 芯片粉尘`,
      data: this.buildLocalAppData(),
    };
  }

  async breakthroughVip(vipId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/bunker/vip/breakthrough", { vipId });
      if (!ok) return { ok: false, message: String(body.message || "位阶突破失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `位阶突破成功！晋升为「${String(d.rankTitle || "")}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const def = AI_SQUAD_CATALOG.find((v) => v.id === vipId);
    if (!def) return { ok: false, message: "未知 AI 天团角色", data: this.buildLocalAppData() };
    const rank = Math.max(0, Math.min(VIP_MAX_RANK, Number(this.local.vipRank[vipId] || 0)));
    const req = vipBreakthroughReq(rank);
    if (!req) return { ok: false, message: "已达最高执政官位阶", data: this.buildLocalAppData() };
    const cProg = vipCombatLevelFromXp(this.local.vipCombatXp[vipId] || 0, rank);
    if (!cProg.atRankCap) {
      return { ok: false, message: `需先将 ${def.name} 实战等级练至 Lv.${vipCombatLevelCap(rank)}`, data: this.buildLocalAppData() };
    }
    const mats = this.ensureLocalMaterials();
    if (mats.computeBeacons < req.computeBeacons) {
      return { ok: false, message: `算力信标不足，需 ${req.computeBeacons} 枚（星舰远航掉落）`, data: this.buildLocalAppData() };
    }
    if (mats.xenoGenes < req.xenoGenes) {
      return { ok: false, message: `星际基因不足，需 ${req.xenoGenes} 份`, data: this.buildLocalAppData() };
    }
    if (this.local.starCores < req.starCores) {
      return { ok: false, message: `奇点星核不足，需 ${req.starCores} 枚`, data: this.buildLocalAppData() };
    }
    mats.computeBeacons -= req.computeBeacons;
    mats.xenoGenes -= req.xenoGenes;
    this.local.starCores -= req.starCores;
    this.local.vipRank[vipId] = rank + 1;
    this.addLocalSeasonXp(50);
    saveLocal(this.local);
    return {
      ok: true,
      message: `${def.name} 突破位阶，晋升「${req.nextRankTitle}」`,
      data: this.buildLocalAppData(),
    };
  }

  async startStationFoundry(recipeId: StationFoundryRecipeId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/foundry/start", { recipeId });
      if (!ok) return { ok: false, message: String(body.message || "启动工坊制造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const def = STATION_FOUNDRY_CATALOG.find((r) => r.id === recipeId);
      return {
        ok: true,
        message: `轨道工坊已开工打造「${def?.name ?? recipeId}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStation();
    const ship = this.ensureLocalStarship();
    const col = this.ensureLocalColony();
    const recipe = cur.station?.foundryRecipes?.find((r) => r.id === recipeId);
    if (!recipe) return { ok: false, message: "无效的工坊蓝图", data: cur };
    if (!recipe.unlocked) return { ok: false, message: recipe.lockReason || "蓝图未解锁", data: cur };
    const queue = st.foundryQueue ?? [];
    const maxSlots = cur.station?.foundryMaxSlots ?? 2;
    if (queue.length >= maxSlots) return { ok: false, message: `工坊产线已满（${queue.length}/${maxSlots}）`, data: cur };
    if (this.local.points < (recipe.costPoints ?? 0)) return { ok: false, message: `词元币不足，需 ${recipe.costPoints}`, data: cur };
    if (ship.starDust < (recipe.costStarDust ?? 0)) return { ok: false, message: `星尘不足，需 ${recipe.costStarDust}`, data: cur };
    if (st.orbitAlloy < (recipe.costOrbitAlloy ?? 0)) return { ok: false, message: `轨道晶圆不足，需 ${recipe.costOrbitAlloy}`, data: cur };
    if (col.helium3 < (recipe.costHelium3 ?? 0)) return { ok: false, message: `氦-3 不足，需 ${recipe.costHelium3}`, data: cur };
    this.local.points -= recipe.costPoints ?? 0;
    ship.starDust -= recipe.costStarDust ?? 0;
    st.orbitAlloy -= recipe.costOrbitAlloy ?? 0;
    col.helium3 -= recipe.costHelium3 ?? 0;
    const nowMs = Date.now();
    const dur = Math.max(300, recipe.effectiveDurationSec);
    const job: LocalFoundryJobSave = {
      id: `fnd_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      recipeId,
      recipeName: recipe.name,
      startedAt: nowMs,
      endsAt: nowMs + dur * 1000,
      totalSec: dur,
      crewBonus: Boolean(cur.station?.assignedCrewId),
    };
    st.foundryQueue = [...queue, job];
    saveLocal(this.local);
    return {
      ok: true,
      message: `轨道工坊已启动「${recipe.name}」（预计 ${fmtCompactDuration(dur)}）`,
      data: this.buildLocalAppData(),
    };
  }

  async claimStationFoundry(jobId = ""): Promise<{ ok: boolean; claimedCount: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/foundry/claim", { jobId });
      if (!ok) return { ok: false, claimedCount: 0, message: String(body.message || "领取工坊产物失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        claimedCount: Number(d.claimedCount || 1),
        message: String(d.summary || "工坊成品已入库"),
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const st = this.ensureLocalStation();
    const queue = st.foundryQueue ?? [];
    const mats = this.ensureLocalMaterials();
    const remaining: LocalFoundryJobSave[] = [];
    const parts: string[] = [];
    let claimedCount = 0;
    for (const fj of queue) {
      const match = !jobId || fj.id === jobId;
      if (!match || fj.endsAt > nowMs) {
        remaining.push(fj);
        continue;
      }
      const def = STATION_FOUNDRY_CATALOG.find((r) => r.id === fj.recipeId);
      if (def) {
        const crit = fj.crewBonus && Math.random() < 0.15;
        const qty = def.outputQty * (crit ? 2 : 1);
        mats[def.outputMaterial] = (mats[def.outputMaterial] ?? 0) + qty;
        parts.push(`${def.name} +${qty}${crit ? "（暴击翻倍！）" : ""}`);
      }
      claimedCount += 1;
    }
    if (claimedCount <= 0) {
      return { ok: false, claimedCount: 0, message: "暂无已完工的工坊产物", data: this.buildLocalAppData() };
    }
    st.foundryQueue = remaining;
    this.addLocalSeasonXp(claimedCount * 20);
    saveLocal(this.local);
    return {
      ok: true,
      claimedCount,
      message: `工坊入库：${parts.join(" · ")}`,
      data: this.buildLocalAppData(),
    };
  }

  async assignStationCrew(crewId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/station/crew/assign", { crewId });
      if (!ok) return { ok: false, message: String(body.message || "太空站外派失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: crewId ? `已外派驻站专家：工坊耗时 -15% · 15% 暴击双倍产出` : "已撤回太空站外派小马",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const st = this.ensureLocalStation();
    if (!st.launched) return { ok: false, message: "请先建成轨道太空站", data: this.buildLocalAppData() };
    if (!crewId) {
      st.assignedCrewId = "";
      saveLocal(this.local);
      return { ok: true, message: "已撤回太空站外派小马", data: this.buildLocalAppData() };
    }
    const rec = this.local.crew[crewId];
    if (!rec || rec.stars < 4) {
      return { ok: false, message: "需 4★ 及以上小马才可跨基地外派至太空站工坊", data: this.buildLocalAppData() };
    }
    const cdef = CREW_CATALOG.find((c) => c.id === crewId);
    st.assignedCrewId = crewId;
    saveLocal(this.local);
    return {
      ok: true,
      message: `${cdef?.name ?? crewId} 已外派轨道工坊（制造耗时 -15% · 15% 暴击双产）`,
      data: this.buildLocalAppData(),
    };
  }

  // ==================== Haolema 2.0 Stage 2 Endpoints (Hull Ascension + Galaxy Conquest + City-Builder) ====================

  private ensureLocalGalaxy(nowMs = Date.now()): LocalGalaxySave {
    this.local.galaxy = normalizeLocalGalaxySave(this.local.galaxy, this.local.colony, nowMs);
    return this.local.galaxy;
  }

  async ascendStarshipHull(): Promise<{ ok: boolean; newTier?: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/starship/hull/ascend", {});
      if (!ok) return { ok: false, message: String(body.message || "星舰升阶失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        newTier: Number(d.newTier || 2),
        message: `星舰升阶成功！晋升「${String(d.tierName || "")}」`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const st = this.ensureLocalStarship();
    if (!st.launched) return { ok: false, message: "请先启航建造独立星舰", data: cur };
    const curTier = Math.max(1, st.hullTier ?? 1);
    if (curTier >= STARSHIP_MAX_HULL_TIER) return { ok: false, message: "星舰已达终极四阶「星际方舟」", data: cur };
    const next = starshipHullClassDef(curTier + 1);
    const totalDeckLv = Object.values(st.decks).reduce((acc, d) => acc + (d?.unlocked ? Math.max(1, d.level) : 0), 0);
    if (totalDeckLv < next.reqTotalDeckLevel) {
      return { ok: false, message: `需星舰舱室总级 ≥ ${next.reqTotalDeckLevel}（当前 ${totalDeckLv}）`, data: cur };
    }
    const mats = this.ensureLocalMaterials();
    if (st.starDust < next.costStarDust) return { ok: false, message: `星尘不足，需 ${next.costStarDust}`, data: cur };
    if (mats.hullPlates < next.costHullPlates) return { ok: false, message: `星舰装甲板不足，需 ${next.costHullPlates}`, data: cur };
    if (mats.cryoCrystals < next.costCryoCrystals) return { ok: false, message: `超导冰晶不足，需 ${next.costCryoCrystals}`, data: cur };
    if (mats.xenoGenes < next.costXenoGenes) return { ok: false, message: `星际基因不足，需 ${next.costXenoGenes}`, data: cur };
    if (mats.antimatterAlloy < next.costAntimatterAlloy) return { ok: false, message: `反物质合金不足，需 ${next.costAntimatterAlloy}`, data: cur };
    if (mats.nebulaCapacitors < next.costNebulaCapacitors) return { ok: false, message: `星云电容不足，需 ${next.costNebulaCapacitors}`, data: cur };
    if (this.local.starCores < next.costStarCores) return { ok: false, message: `奇点星核不足，需 ${next.costStarCores}`, data: cur };

    st.starDust -= next.costStarDust;
    mats.hullPlates -= next.costHullPlates;
    mats.cryoCrystals -= next.costCryoCrystals;
    mats.xenoGenes -= next.costXenoGenes;
    mats.antimatterAlloy -= next.costAntimatterAlloy;
    mats.nebulaCapacitors -= next.costNebulaCapacitors;
    this.local.starCores -= next.costStarCores;
    st.hullTier = next.tier;
    this.addLocalSeasonXp(120);
    saveLocal(this.local);
    return { ok: true, newTier: next.tier, message: `星舰成功晋升「${next.name}」！`, data: this.buildLocalAppData() };
  }

  async surveyGalaxyPlanet(planetId: GalaxyPlanetId): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/survey", { planetId });
      if (!ok) return { ok: false, message: String(body.message || "勘探星球失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const pdef = galaxyPlanetDefById(planetId);
      return {
        ok: true,
        message: `星图迷雾已驱散！${pdef ? `${pdef.code} ${pdef.name}` : planetId} 地貌与矿脉坐标已锁定`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const pdef = galaxyPlanetDefById(planetId);
    if (!pdef) return { ok: false, message: "未知目标星球", data: cur };
    const gal = this.ensureLocalGalaxy();
    const ps = gal.planets[planetId];
    if (ps.surveyed || ps.conquered) return { ok: false, message: "该星球已完成勘探", data: cur };
    if (pdef.prevPlanetId && !gal.planets[pdef.prevPlanetId]?.conquered) {
      return { ok: false, message: "需先占领前置航路星球", data: cur };
    }
    const mats = this.ensureLocalMaterials();
    if (mats.starCharts < pdef.surveyChartsCost) {
      return { ok: false, message: `跃迁星图不足，需 ${pdef.surveyChartsCost} 张（星舰远航掉落）`, data: cur };
    }
    mats.starCharts -= pdef.surveyChartsCost;
    ps.surveyed = true;
    this.addLocalSeasonXp(40);
    saveLocal(this.local);
    return { ok: true, message: `${pdef.code} ${pdef.name} 勘探完成，富矿脉已标定！`, data: this.buildLocalAppData() };
  }

  async startGalaxyConquest(
    planetId: GalaxyPlanetId,
    leadVipId: string,
    vanguardCrewIds: string[],
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/conquest/start", {
        planetId,
        leadVipId,
        vanguardCrewIds,
      });
      if (!ok) return { ok: false, message: String(body.message || "派遣星域远征失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: "远征舰队点火跃迁，开始攻占目标星球！",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const pdef = galaxyPlanetDefById(planetId);
    if (!pdef) return { ok: false, message: "未知目标星球", data: cur };
    const gal = this.ensureLocalGalaxy(nowMs);
    if (gal.activeConquest) return { ok: false, message: "当前已有正在执行的星域远征任务", data: cur };
    const ps = gal.planets[planetId];
    if (!ps.surveyed) return { ok: false, message: "请先勘探该星球", data: cur };
    if (ps.conquered) return { ok: false, message: "该星球已被占领", data: cur };
    const pv = cur.galaxy?.planets.find((p) => p.id === planetId);
    if (pv?.lockReason) return { ok: false, message: pv.lockReason, data: cur };
    if (!AI_SQUAD_CATALOG.some((v) => v.id === leadVipId)) {
      return { ok: false, message: "请指定一名 AI 天团主帅带队", data: cur };
    }
    const validCrew = vanguardCrewIds.filter((cid) => Boolean(this.local.crew[cid])).slice(0, 2);
    const fleetPower = computeLocalSquadFleetPower({
      ship: this.local.starship,
      leadVipId,
      vanguardCrewIds: validCrew,
      vipRank: this.local.vipRank,
      vipCombatXp: this.local.vipCombatXp,
      vipAffinity: this.local.vipAffinity,
      crew: this.local.crew,
    });
    if (fleetPower < pdef.reqFleetPower) {
      return {
        ok: false,
        message: `远征战力不足（${fleetPower}/${pdef.reqFleetPower}，需达 ${pdef.reqPowerGrade} 级）`,
        data: cur,
      };
    }
    const mats = this.ensureLocalMaterials();
    if (mats.colonyPods < pdef.conquestPodsCost) {
      return { ok: false, message: `拓荒登陆舱不足，需 ${pdef.conquestPodsCost} 具（太空站工坊锻造）`, data: cur };
    }
    mats.colonyPods -= pdef.conquestPodsCost;
    const speedRatio = Math.max(0.65, Math.min(1.0, pdef.reqFleetPower / Math.max(1, fleetPower)));
    const effSec = Math.max(3600, Math.round(pdef.conquestDurationSec * speedRatio));
    gal.activeConquest = {
      id: `conq_${planetId}_${nowMs.toString(36)}`,
      planetId,
      leadVipId,
      vanguardCrewIds: validCrew,
      fleetPower,
      startedAt: nowMs,
      endsAt: nowMs + effSec * 1000,
      totalSec: effSec,
    };
    saveLocal(this.local);
    return {
      ok: true,
      message: `远征舰队出征 ${pdef.code} ${pdef.name}（预计 ${fmtCompactDuration(effSec)}）`,
      data: this.buildLocalAppData(),
    };
  }

  async claimGalaxyConquest(): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/conquest/claim", {});
      if (!ok) return { ok: false, message: String(body.message || "插旗占领失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: `插旗成功！已正式占领「${String(d.planetName || "")}」并开启首通宝箱`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const gal = this.ensureLocalGalaxy(nowMs);
    const ac = gal.activeConquest;
    if (!ac) return { ok: false, message: "当前没有可结算的星域占领任务", data: cur };
    if (ac.endsAt > nowMs) return { ok: false, message: "远征舰队尚未抵达，可使用算力加速", data: cur };
    const pdef = galaxyPlanetDefById(ac.planetId);
    if (!pdef) return { ok: false, message: "目标星球异常", data: cur };
    const ps = gal.planets[ac.planetId];
    ps.surveyed = true;
    ps.conquered = true;
    ps.conqueredAt = nowMs;
    ps.lastCollectAt = nowMs;
    if (ps.placements.length === 0) ps.placements = defaultPlanetPlacements(ac.planetId);
    gal.activeConquest = null;

    const col = this.ensureLocalColony();
    if (!col.launched) {
      col.launched = true;
      col.launchedAt = nowMs;
      col.lastCollectAt = nowMs;
    }
    col.helium3 += pdef.firstClearHelium3;
    col.totalHelium3Earned += pdef.firstClearHelium3;
    this.local.gacha.tickets += pdef.firstClearTickets;
    this.local.starCores += pdef.firstClearStarCores;
    this.local.totalStarCoresEarned += pdef.firstClearStarCores;
    if (pdef.firstClearShards > 0) {
      const targetCrew = ac.vanguardCrewIds[0] || "tensor_sage";
      this.local.crewShards[targetCrew] = (this.local.crewShards[targetCrew] ?? 0) + pdef.firstClearShards;
    }
    const mats = this.ensureLocalMaterials();
    if (pdef.firstClearSpecialty > 0 && pdef.specialtyMaterial !== "helium3") {
      mats[pdef.specialtyMaterial] = (mats[pdef.specialtyMaterial] ?? 0) + pdef.firstClearSpecialty;
    }
    this.addLocalSeasonXp(180);
    saveLocal(this.local);
    return {
      ok: true,
      message: `插旗成功！${pdef.code} ${pdef.name} 纳入帝国版图 · 首通宝箱已发放`,
      data: this.buildLocalAppData(),
    };
  }

  async clearPlanetObstacle(planetId: GalaxyPlanetId, x: number, y: number): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/obstacle/clear", { planetId, x, y });
      if (!ok) return { ok: false, message: String(body.message || "清理障碍失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: "星球工程队已派出清理障碍，完工返还 +20 芯片粉尘",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const pv = cur.galaxy?.planets.find((p) => p.id === planetId);
    if (!pv || !pv.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    const tile = pv.tiles.find((t) => t.x === x && t.y === y);
    if (!tile || !tile.obstacle) return { ok: false, message: "该地块没有需要清理的障碍", data: cur };
    if (pv.queueUsed >= pv.queueMax) return { ok: false, message: `本星工程队已满（${pv.queueUsed}/${pv.queueMax}）`, data: cur };
    const col = this.ensureLocalColony();
    if (col.helium3 < PLANET_OBSTACLE_CLEAR_COST) {
      return { ok: false, message: `氦-3 不足，清障需 ${PLANET_OBSTACLE_CLEAR_COST} 氦-3`, data: cur };
    }
    col.helium3 -= PLANET_OBSTACLE_CLEAR_COST;
    const dur = tile.clearSec || PLANET_OBSTACLE_CLEAR_SEC;
    const k = planetTileKey(x, y);
    this.local.buildQueue.push({
      id: `pclr_${planetId}_${x}_${y}_${nowMs.toString(36)}`,
      realm: "colony",
      kind: "planet_clear",
      targetId: `${planetId}:${k}`,
      targetName: `${pv.code} 清障 (${x},${y})`,
      targetLevel: 1,
      startedAt: nowMs,
      endsAt: nowMs + dur * 1000,
      totalSec: dur,
    });
    saveLocal(this.local);
    return { ok: true, message: `工程队已出发清理 (${x},${y}) 障碍（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async placePlanetBuilding(
    planetId: GalaxyPlanetId,
    buildingId: PlanetBuildingId,
    x: number,
    y: number,
    flipped = false,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/place", {
        planetId,
        buildingId,
        x,
        y,
        flipped,
      });
      if (!ok) return { ok: false, message: String(body.message || "建造失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      const bdef = planetBuildingDefById(buildingId);
      return {
        ok: true,
        message: `${bdef?.name ?? buildingId} 已在 (${x},${y}) 开工兴建！`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const pv = cur.galaxy?.planets.find((p) => p.id === planetId);
    const bdef = planetBuildingDefById(buildingId);
    if (!pv || !pv.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    if (!bdef) return { ok: false, message: "无效的星球建筑", data: cur };
    const gal = this.ensureLocalGalaxy(nowMs);
    const ps = gal.planets[planetId];
    if (pv.commandLevel < bdef.reqCmdLevel) {
      return { ok: false, message: `需先遣指挥舱 Lv.${bdef.reqCmdLevel} 才可建造 ${bdef.name}`, data: cur };
    }
    const sameCount = ps.placements.filter((p) => p.buildingId === buildingId).length;
    if (sameCount >= bdef.maxCount) return { ok: false, message: `${bdef.name} 在单颗星球最多建造 ${bdef.maxCount} 座`, data: cur };
    if (ps.placements.length >= pv.buildingCap) return { ok: false, message: `本星建筑数已达上限（${pv.buildingCap}），请升级先遣指挥舱`, data: cur };
    const qMax = planetQueueMaxForSave(ps);
    if (pv.queueUsed >= qMax) return { ok: false, message: `本星工程队已满（${pv.queueUsed}/${qMax}）`, data: cur };
    if (bdef.powerDelta < 0 && pv.powerUsed + -bdef.powerDelta > pv.powerCap) {
      return { ok: false, message: `电力负载不足（${pv.powerUsed}/${pv.powerCap}），请先建造或升级地热反应堆`, data: cur };
    }
    const blockReason = planetCanPlaceFootprint(pv, x, y, bdef.footprintW, bdef.footprintH);
    if (blockReason) return { ok: false, message: blockReason, data: cur };
    const col = this.ensureLocalColony();
    const st = this.ensureLocalStation();
    if (col.helium3 < bdef.buildCostHe3) return { ok: false, message: `氦-3 不足，需 ${bdef.buildCostHe3}`, data: cur };
    if (st.orbitAlloy < bdef.buildCostAlloy) return { ok: false, message: `轨道晶圆不足，需 ${bdef.buildCostAlloy}`, data: cur };

    col.helium3 -= bdef.buildCostHe3;
    st.orbitAlloy -= bdef.buildCostAlloy;
    const instId = `pb_${buildingId}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    ps.placements.push({ instanceId: instId, buildingId, x, y, level: 1, flipped, underBuild: true });
    const dur = planetBuildingBuildDurationSec(bdef, 1, true, pv.buildSpeedBonusPct);
    this.local.buildQueue.push({
      id: `pjob_${instId}`,
      realm: "colony",
      kind: "planet_place",
      targetId: `${planetId}:${instId}`,
      targetName: `${pv.code} ${bdef.name}`,
      targetLevel: 1,
      startedAt: nowMs,
      endsAt: nowMs + dur * 1000,
      totalSec: dur,
    });
    saveLocal(this.local);
    return { ok: true, message: `${bdef.name} 已在 (${x},${y}) 动工（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async upgradePlanetBuilding(planetId: GalaxyPlanetId, instanceId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/upgrade", { planetId, instanceId });
      if (!ok) return { ok: false, message: String(body.message || "升级建筑失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: "星球建筑升级已加入施工队列！", data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const pv = cur.galaxy?.planets.find((p) => p.id === planetId);
    if (!pv || !pv.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    const gal = this.ensureLocalGalaxy(nowMs);
    const ps = gal.planets[planetId];
    const pl = ps.placements.find((p) => p.instanceId === instanceId);
    if (!pl) return { ok: false, message: "未找到该建筑实例", data: cur };
    if (pl.underBuild) return { ok: false, message: "该建筑尚在建造中", data: cur };
    const bdef = planetBuildingDefById(pl.buildingId);
    if (!bdef) return { ok: false, message: "无效建筑类型", data: cur };
    const cost = planetBuildingUpgradeCostHe3(bdef, pl.level);
    if (cost === null) return { ok: false, message: "该建筑已升至满级", data: cur };
    if (pv.queueUsed >= planetQueueMaxForSave(ps)) return { ok: false, message: "本星工程队已满", data: cur };
    const targetId = `${planetId}:${instanceId}`;
    if (this.local.buildQueue.some((j) => j.realm === "colony" && j.targetId === targetId)) {
      return { ok: false, message: "该建筑正在升级中", data: cur };
    }
    const col = this.ensureLocalColony();
    if (col.helium3 < cost) return { ok: false, message: `氦-3 不足，升级需 ${cost}`, data: cur };
    col.helium3 -= cost;
    const nextLv = pl.level + 1;
    const dur = planetBuildingBuildDurationSec(bdef, nextLv, false, pv.buildSpeedBonusPct);
    this.local.buildQueue.push({
      id: `pupg_${instanceId}_${nowMs.toString(36)}`,
      realm: "colony",
      kind: "planet_upgrade",
      targetId,
      targetName: `${pv.code} ${bdef.name} Lv.${nextLv}`,
      targetLevel: nextLv,
      startedAt: nowMs,
      endsAt: nowMs + dur * 1000,
      totalSec: dur,
    });
    saveLocal(this.local);
    return { ok: true, message: `${bdef.name} Lv.${nextLv} 施工开始（预计 ${fmtCompactDuration(dur)}）`, data: this.buildLocalAppData() };
  }

  async movePlanetBuilding(
    planetId: GalaxyPlanetId,
    instanceId: string,
    x: number,
    y: number,
    flipped = false,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/move", {
        planetId,
        instanceId,
        x,
        y,
        flipped,
      });
      if (!ok) return { ok: false, message: String(body.message || "移动布局失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: "无损布局调整完成 · 邻接光环实时生效！", data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const cur = this.buildLocalAppData();
    const pv = cur.galaxy?.planets.find((p) => p.id === planetId);
    if (!pv || !pv.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    const gal = this.ensureLocalGalaxy();
    const ps = gal.planets[planetId];
    const pl = ps.placements.find((p) => p.instanceId === instanceId);
    if (!pl) return { ok: false, message: "未找到该建筑", data: cur };
    const bdef = planetBuildingDefById(pl.buildingId);
    if (!bdef) return { ok: false, message: "无效建筑", data: cur };
    if (x === pl.x && y === pl.y) {
      pl.flipped = flipped;
      saveLocal(this.local);
      return { ok: true, message: "已翻转建筑朝向", data: this.buildLocalAppData() };
    }
    const destTile = pv.tiles.find((t) => t.x === x && t.y === y);
    if (bdef.footprintW === 1 && bdef.footprintH === 1 && destTile?.occupiedBy && destTile.occupiedBy !== instanceId) {
      const other = ps.placements.find((p) => p.instanceId === destTile.occupiedBy);
      const odef = other ? planetBuildingDefById(other.buildingId) : undefined;
      if (other && odef && odef.footprintW === 1 && odef.footprintH === 1) {
        const ox = pl.x;
        const oy = pl.y;
        pl.x = x;
        pl.y = y;
        pl.flipped = flipped;
        other.x = ox;
        other.y = oy;
        saveLocal(this.local);
        return { ok: true, message: "已无损互换两座建筑坐标 · 邻接光环已刷新！", data: this.buildLocalAppData() };
      }
    }
    const blockReason = planetCanPlaceFootprint(pv, x, y, bdef.footprintW, bdef.footprintH, instanceId);
    if (blockReason) return { ok: false, message: blockReason, data: cur };
    pl.x = x;
    pl.y = y;
    pl.flipped = flipped;
    saveLocal(this.local);
    return { ok: true, message: `已无损迁址至 (${x},${y}) · 邻接光环实时生效！`, data: this.buildLocalAppData() };
  }

  async demolishPlanetBuilding(planetId: GalaxyPlanetId, instanceId: string): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/building/demolish", { planetId, instanceId });
      if (!ok) return { ok: false, message: String(body.message || "拆除失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return { ok: true, message: "建筑已拆除并返还 50% 氦-3 建造成本", data: this.mapServerView(d.engagement as Record<string, unknown>) };
    }
    const cur = this.buildLocalAppData();
    const gal = this.ensureLocalGalaxy();
    const ps = gal.planets[planetId];
    if (!ps?.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    const idx = ps.placements.findIndex((p) => p.instanceId === instanceId);
    if (idx < 0) return { ok: false, message: "未找到该建筑", data: cur };
    const pl = ps.placements[idx];
    const bdef = planetBuildingDefById(pl.buildingId);
    if (!bdef || !bdef.canDemolish) return { ok: false, message: "先遣指挥舱不可拆除（可在布局模式自由挪动）", data: cur };
    const refund = Math.floor(bdef.buildCostHe3 / 2);
    ps.placements.splice(idx, 1);
    const targetId = `${planetId}:${instanceId}`;
    this.local.buildQueue = this.local.buildQueue.filter((j) => !(j.realm === "colony" && j.targetId === targetId));
    const col = this.ensureLocalColony();
    col.helium3 += refund;
    saveLocal(this.local);
    return { ok: true, message: `已拆除 ${bdef.name}，返还 +${refund} 氦-3`, data: this.buildLocalAppData() };
  }

  async assignPlanetGovernor(
    planetId: GalaxyPlanetId,
    actorKind: "" | "vip" | "crew",
    actorId: string,
  ): Promise<{ ok: boolean; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/governor/assign", {
        planetId,
        actorKind,
        actorId,
      });
      if (!ok) return { ok: false, message: String(body.message || "指派总督失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        message: actorId ? "行星总督已就位 · 产出增益即刻生效！" : "已撤回行星总督",
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const cur = this.buildLocalAppData();
    const gal = this.ensureLocalGalaxy();
    const ps = gal.planets[planetId];
    if (!ps?.conquered) return { ok: false, message: "需先占领该星球", data: cur };
    if (!actorId) {
      ps.governorKind = "";
      ps.governorId = "";
      saveLocal(this.local);
      return { ok: true, message: "已撤回行星总督", data: this.buildLocalAppData() };
    }
    if (actorKind === "crew") {
      const cr = this.local.crew[actorId];
      if (!cr || cr.stars < 4) return { ok: false, message: "仅 4★ 及以上小马可出任行星总督", data: cur };
    } else if (actorKind === "vip") {
      if (!AI_SQUAD_CATALOG.some((v) => v.id === actorId)) return { ok: false, message: "未知 AI 天团角色", data: cur };
    }
    for (const p of Object.values(gal.planets)) {
      if (p.planetId !== planetId && p.governorKind === actorKind && p.governorId === actorId) {
        p.governorKind = "";
        p.governorId = "";
      }
    }
    ps.governorKind = actorKind;
    ps.governorId = actorId;
    saveLocal(this.local);
    return { ok: true, message: "行星总督已就任 · 全星产能已提速！", data: this.buildLocalAppData() };
  }

  async collectGalaxyPlanet(planetId: GalaxyPlanetId | "" = ""): Promise<{ ok: boolean; he3: number; spec: number; message: string; data: BunkerAppData }> {
    if (this.supportsServerBunker) {
      const { ok, body } = await this.postBunker("/api/v1/game/galaxy/planet/collect", { planetId });
      if (!ok) return { ok: false, he3: 0, spec: 0, message: String(body.message || "收菜失败"), data: await this.fetchBunker() };
      const d = body.data as Record<string, unknown>;
      return {
        ok: true,
        he3: Number(d.collectedHe3 || 0),
        spec: Number(d.collectedSpec || 0),
        message: `星域收菜完成：+${Number(d.collectedHe3 || 0)} 氦-3${Number(d.collectedSpec || 0) > 0 ? ` · +${Number(d.collectedSpec || 0)} 异星特产` : ""}`,
        data: this.mapServerView(d.engagement as Record<string, unknown>),
      };
    }
    const nowMs = Date.now();
    const cur = this.buildLocalAppData();
    const gal = this.ensureLocalGalaxy(nowMs);
    const col = this.ensureLocalColony();
    const mats = this.ensureLocalMaterials();
    let totalHe3 = 0;
    let totalSpec = 0;
    for (const pv of cur.galaxy?.planets ?? []) {
      if (!pv.conquered) continue;
      if (planetId && pv.id !== planetId) continue;
      if (pv.pendingHe3 <= 0 && pv.pendingSpec <= 0) continue;
      totalHe3 += pv.pendingHe3;
      totalSpec += pv.pendingSpec;
      col.helium3 += pv.pendingHe3;
      col.totalHelium3Earned += pv.pendingHe3;
      if (pv.pendingSpec > 0 && pv.specialtyMaterial !== "helium3") {
        mats[pv.specialtyMaterial] = (mats[pv.specialtyMaterial] ?? 0) + pv.pendingSpec;
      }
      gal.planets[pv.id].lastCollectAt = nowMs;
    }
    if (totalHe3 <= 0 && totalSpec <= 0) {
      return { ok: false, he3: 0, spec: 0, message: "当前星球暂无可收取的氦-3 或异星特产", data: cur };
    }
    this.addLocalSeasonXp(20);
    saveLocal(this.local);
    return {
      ok: true,
      he3: totalHe3,
      spec: totalSpec,
      message: `星域入账：+${totalHe3} 氦-3${totalSpec > 0 ? ` · +${totalSpec} 异星特产` : ""}`,
      data: this.buildLocalAppData(),
    };
  }

  /** Demo/QA-only helper to seed Haolema 2.0 Stage 2 (Starship Tier 2 ready for Tier 3, P1 & P2 conquered with 4-synergy 7x5 cities, P3 active conquest). */
  seedDemoGalaxy(): BunkerAppData {
    if (this.capabilities.live) return this.buildLocalAppData();
    this.seedDemoV2();
    const nowMs = Date.now();
    const ship = this.ensureLocalStarship();
    ship.hullTier = 2;
    ship.starDust = Math.max(ship.starDust, 4500);
    ship.decks = {
      bridge: { unlocked: true, level: 5 },
      warp_core: { unlocked: true, level: 5 },
      observatory: { unlocked: true, level: 4 },
      cargo_bay: { unlocked: true, level: 4 },
      hydroponics: { unlocked: true, level: 3 },
      hangar: { unlocked: true, level: 3 },
    };
    const mats = this.ensureLocalMaterials();
    mats.hullPlates = Math.max(mats.hullPlates, 14);
    mats.starCharts = Math.max(mats.starCharts, 12);
    mats.colonyPods = Math.max(mats.colonyPods, 6);
    mats.cryoCrystals = Math.max(mats.cryoCrystals, 180);
    mats.xenoGenes = Math.max(mats.xenoGenes, 220);

    const gal = this.ensureLocalGalaxy(nowMs);
    gal.legacyMigrated = true;
    gal.planets.p1_crimson = {
      planetId: "p1_crimson",
      surveyed: true,
      conquered: true,
      conqueredAt: nowMs - 86400_000,
      governorKind: "vip",
      governorId: "cmei",
      clearedObstacles: ["1,0", "5,4"],
      lastCollectAt: nowMs - 3 * 3600_000,
      placements: [
        { instanceId: "p1_hub", buildingId: "command_hub", x: 3, y: 2, level: 4 },
        { instanceId: "p1_geo", buildingId: "geo_reactor", x: 2, y: 2, level: 4 },
        { instanceId: "p1_drill", buildingId: "helium_drill", x: 4, y: 2, level: 4 },
        { instanceId: "p1_pad", buildingId: "launch_pad", x: 4, y: 3, level: 3 },
        { instanceId: "p1_bio", buildingId: "bio_dome", x: 2, y: 1, level: 3 },
        { instanceId: "p1_atmo", buildingId: "atmo_tower", x: 3, y: 1, level: 3 },
        { instanceId: "p1_wonder", buildingId: "planet_wonder", x: 2, y: 3, level: 1 },
      ],
    };
    gal.planets.p2_cryo = {
      planetId: "p2_cryo",
      surveyed: true,
      conquered: true,
      conqueredAt: nowMs - 36000_000,
      governorKind: "crew",
      governorId: "tea_ju",
      clearedObstacles: ["2,0"],
      lastCollectAt: nowMs - 2 * 3600_000,
      placements: [
        { instanceId: "p2_hub", buildingId: "command_hub", x: 3, y: 2, level: 2 },
        { instanceId: "p2_geo", buildingId: "geo_reactor", x: 3, y: 1, level: 2 },
        { instanceId: "p2_ref", buildingId: "specialty_refinery", x: 1, y: 1, level: 2 },
        { instanceId: "p2_drill", buildingId: "helium_drill", x: 2, y: 3, level: 2 },
      ],
    };
    gal.planets.p3_spore = {
      planetId: "p3_spore",
      surveyed: true,
      conquered: false,
      placements: [],
      clearedObstacles: [],
      lastCollectAt: 0,
    };
    gal.activeConquest = {
      id: "conq_p3_demo",
      planetId: "p3_spore",
      leadVipId: "hajimi",
      vanguardCrewIds: ["tea_ju", "wrench_qiang"],
      fleetPower: 620,
      startedAt: nowMs - 18000_000,
      endsAt: nowMs + 240_000,
      totalSec: 18240,
    };
    saveLocal(this.local);
    return this.buildLocalAppData();
  }

  /** Demo/QA-only helper to seed Haolema 2.0 Stage 1 features (queues, materials, 4★/6★ crew, chips, VIP rank cap, foundry). */
  seedDemoV2(): BunkerAppData {
    if (this.capabilities.live) return this.buildLocalAppData();
    this.seedDemoColony({ launched: true, ecoStage: 2 });
    const nowMs = Date.now();
    this.local.points = Math.max(this.local.points, 6500);
    this.local.starCores = Math.max(this.local.starCores, 8);
    this.local.gacha.tickets = Math.max(this.local.gacha.tickets, 15);
    this.local.speedupSeconds = 5400; // 1.5h compute speedup pool
    this.local.speedupDailyEarnedSec = 5400;
    this.local.materials = {
      ...defaultMaterials(),
      chipDust: 680,
      promoBadges: 24,
      latticeCores: 12,
      computeBeacons: 12,
      hullPlates: 6,
      starCharts: 8,
      colonyPods: 4,
      cryoCrystals: 180,
      xenoGenes: 220,
      antimatterAlloy: 0,
      nebulaCapacitors: 0,
      gaiaCores: 0,
    };
    this.local.crew.wrench_qiang = { stars: 4, shards: 95, assignedFloor: "b2" };
    this.local.crew.tea_ju = { stars: 5, shards: 130, assignedFloor: "b3" };
    this.local.crew.cryo_chen = { stars: 3, shards: 55, assignedFloor: "b5" };
    this.local.crewShards.tensor_sage = 60; // Ready to synthesize SSR!
    this.local.crewShards.alch_laoma = 30; // Ready to synthesize SR!
    this.local.chips.copper_turbo = { count: 4, level: 4 }; // Ready for Lv.5 S breakthrough + surplus dismantle
    this.local.chips.cryo_matrix = { count: 5, level: 9 }; // Ready for Lv.10 SS breakthrough
    this.local.chips.gold_prism = { count: 5, level: 14 }; // Ready for Lv.15 UR reforging
    this.local.vipCombatXp.cmei = 1500; // At Rank 0 cap Lv.10, ready for breakthrough
    this.local.vipRank.cmei = 0;
    this.local.vipCombatXp.hajimi = 3500;
    this.local.vipRank.hajimi = 1;
    this.local.buildQueue = [
      {
        id: `job_bunker_demo1`,
        realm: "bunker",
        kind: "upgrade",
        targetId: "b3",
        targetName: "B3 冰红茶与扭蛋休闲厅",
        targetLevel: 4,
        startedAt: nowMs - 120_000,
        endsAt: nowMs + 220_000, // <= 5m free finishable!
        totalSec: 340,
      },
      {
        id: `job_starship_demo1`,
        realm: "starship",
        kind: "upgrade",
        targetId: "warp_core",
        targetName: "S1 曲率引擎舱",
        targetLevel: 6,
        startedAt: nowMs - 600_000,
        endsAt: nowMs + 4200_000, // Needs compute speedup
        totalSec: 4800,
      },
    ];
    const st = this.ensureLocalStation();
    st.assignedCrewId = "wrench_qiang";
    st.foundryQueue = [
      {
        id: `fnd_demo_ready`,
        recipeId: "craft_promo_badge",
        recipeName: "晋升徽章锻造",
        startedAt: nowMs - 3600_000,
        endsAt: nowMs - 5_000,
        totalSec: 3600,
        crewBonus: true,
      },
      {
        id: `fnd_demo_running`,
        recipeId: "craft_lattice_core",
        recipeName: "晶格核心烧结",
        startedAt: nowMs - 1200_000,
        endsAt: nowMs + 240_000,
        totalSec: 1440,
        crewBonus: true,
      },
    ];
    saveLocal(this.local);
    return this.buildLocalAppData();
  }

  /** Demo/QA-only helper to seed Planetary Colony (drydock or launched at a chosen Ecological Evolution Stage 0..3). */
  seedDemoColony(opts?: { launched?: boolean; ecoStage?: 0 | 1 | 2 | 3 }): BunkerAppData {
    if (this.capabilities.live) return this.buildLocalAppData();
    this.seedDemoStation({ launched: true });
    const nowMs = Date.now();
    const col = this.ensureLocalColony();
    const launched = opts?.launched ?? true;
    if (!launched) {
      col.launched = false;
      col.helium3 = 0;
    } else {
      const stage = opts?.ecoStage ?? 2;
      col.launched = true;
      col.launchedAt = nowMs - 5 * 3600_000;
      col.lastCollectAt = nowMs - 2 * 3600_000;
      col.helium3 = Math.max(col.helium3, 2800);
      col.totalHelium3Earned = Math.max(col.totalHelium3Earned, 5200);
      if (stage === 0) {
        col.outposts = {
          helium_extractor: { unlocked: true, level: 2 },
          bio_dome: { unlocked: true, level: 2 },
          geo_reactor: { unlocked: true, level: 1 },
          atmo_tower: { unlocked: false, level: 0 },
          xenolab: { unlocked: false, level: 0 },
          space_elevator: { unlocked: false, level: 0 },
        };
        col.directives = { magnetosphere: 1, cryo_pipeline: 0, deep_biosphere: 0, gaia_archive: 0 };
      } else if (stage === 1) {
        col.outposts = {
          helium_extractor: { unlocked: true, level: 3 },
          bio_dome: { unlocked: true, level: 4 },
          geo_reactor: { unlocked: true, level: 2 },
          atmo_tower: { unlocked: true, level: 2 },
          xenolab: { unlocked: false, level: 0 },
          space_elevator: { unlocked: false, level: 0 },
        };
        col.directives = { magnetosphere: 2, cryo_pipeline: 1, deep_biosphere: 1, gaia_archive: 1 };
      } else if (stage === 2) {
        col.outposts = {
          helium_extractor: { unlocked: true, level: 5 },
          bio_dome: { unlocked: true, level: 6 },
          geo_reactor: { unlocked: true, level: 4 },
          atmo_tower: { unlocked: true, level: 5 },
          xenolab: { unlocked: true, level: 3 },
          space_elevator: { unlocked: true, level: 2 },
        };
        col.directives = { magnetosphere: 3, cryo_pipeline: 2, deep_biosphere: 2, gaia_archive: 2 };
      } else {
        col.outposts = {
          helium_extractor: { unlocked: true, level: 8 },
          bio_dome: { unlocked: true, level: 9 },
          geo_reactor: { unlocked: true, level: 7 },
          atmo_tower: { unlocked: true, level: 8 },
          xenolab: { unlocked: true, level: 6 },
          space_elevator: { unlocked: true, level: 6 },
        };
        col.directives = { magnetosphere: 6, cryo_pipeline: 5, deep_biosphere: 5, gaia_archive: 5 };
      }
    }
    saveLocal(this.local);
    return this.buildLocalAppData();
  }
}
