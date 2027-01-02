#!/usr/bin/env node
/**
 * Haolema economy parity check.
 *
 * The bunker economy numbers live twice: the frontend display/local-simulation
 * catalog (src/bunker/catalog.ts) and the backend settlement catalog
 * (backend/internal/service/game_bunker_catalog.go). The backend is the
 * settlement authority (economy v2 anti-inflation); the frontend must mirror
 * it exactly, otherwise the UI promises prices/rewards the server will not
 * honour. This script parses both sides and fails on any drift.
 *
 * Run: npm run check:economy   (from apps/haolema, or anywhere — paths are
 * resolved relative to this file). Wired into CI (haolema job).
 *
 * Changing economy numbers: edit BOTH catalogs in the same commit, then run
 * this check. If you add a new catalog/field, extend the mappings below —
 * an unmapped new field is exactly how drift starts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..", "..");
const feCatalog = readFileSync(path.join(here, "..", "src", "bunker", "catalog.ts"), "utf8");
const feGateway = readFileSync(path.join(here, "..", "src", "bunker", "localDemoEngine.ts"), "utf8");
const beCatalog = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_bunker_catalog.go"),
  "utf8",
);
const beEngagement = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "haolema_engagement_service.go"),
  "utf8",
);
const beV2 = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_bunker_v2.go"),
  "utf8",
);
const feStarship = readFileSync(path.join(here, "..", "src", "bunker", "starshipCatalog.ts"), "utf8");
const beStarship = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_starship.go"),
  "utf8",
);
const feStation = readFileSync(path.join(here, "..", "src", "bunker", "stationCatalog.ts"), "utf8");
const beStation = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_station.go"),
  "utf8",
);
const feGalaxy = readFileSync(path.join(here, "..", "src", "bunker", "galaxyCatalog.ts"), "utf8");
const beGalaxy = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_galaxy_v2.go"),
  "utf8",
);
const feColony = readFileSync(path.join(here, "..", "src", "bunker", "colonyCatalog.ts"), "utf8");
const beColony = readFileSync(
  path.join(repoRoot, "backend", "internal", "service", "game_colony.go"),
  "utf8",
);

const problems = [];
let compared = 0;

function num(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/\/\/.*$/, "").trim().replace(/_/g, "");
  s = s.replace(/^int64\((.*)\)$/, "$1").trim();
  if (/^-?\d+(\.\d+)?\s*\*\s*-?\d+(\.\d+)?$/.test(s)) {
    const [a, b] = s.split("*").map((x) => Number(x.trim()));
    return a * b;
  }
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

function numArray(raw) {
  if (raw == null) return null;
  const inner = String(raw).replace(/^\[\](?:int64|int|string)\{/, "").replace(/^\[/, "").replace(/[\]}]$/, "");
  if (!inner.trim()) return [];
  return inner.split(",").map((x) => num(x));
}

function str(raw) {
  if (raw == null) return null;
  const m = String(raw).trim().match(/^"((?:[^"\\]|\\.)*)"$/);
  return m ? m[1] : String(raw).trim();
}

function check(label, fe, be) {
  compared += 1;
  const a = JSON.stringify(fe);
  const b = JSON.stringify(be);
  if (a !== b) problems.push(`${label}: frontend=${a} backend=${b}`);
}

function mustFind(label, value) {
  if (value == null) problems.push(`${label}: could not parse (mapping stale?)`);
  return value;
}

// ---- scalar constants: [frontend name, backend name, backend source] ----
const SCALARS = [
  ["ECONOMY_VERSION", "BunkerEconomyVersion", beCatalog],
  ["SEASON_MAX_LEVEL", "BunkerSeasonMaxLevel", beCatalog],
  ["SEASON_XP_PER_LEVEL", "BunkerSeasonXPPerLevel", beCatalog],
  ["GACHA_SINGLE_COST", "BunkerGachaSingleCost", beCatalog],
  ["GACHA_TEN_COST", "BunkerGachaTenCost", beCatalog],
  ["GACHA_FIFTY_COST", "BunkerGachaFiftyCost", beCatalog],
  ["GACHA_HUNDRED_COST", "BunkerGachaHundredCost", beCatalog],
  ["GACHA_SR_PITY_CAP", "BunkerGachaSRPityCap", beCatalog],
  ["GACHA_SSR_PITY_CAP", "BunkerGachaSSRPityCap", beCatalog],
  ["GACHA_HAJIMI_SSR_PITY_CAP", "BunkerGachaHajimiSSRPityCap", beCatalog],
  ["BOSS_POKE_HITS_THRESHOLD", "BossPokeHitsThreshold", beEngagement],
  ["PRACTICE_PASS_SCORE_THRESHOLD", "PracticePassScoreThreshold", beEngagement],
  ["VIP_MAX_BATCH_INVITE", "BunkerVIPMaxBatchInvite", beCatalog],
  ["MAX_DAILY_VIP_INVITES", "BunkerMaxDailyVIPInvites", beCatalog],
  ["MAX_WEEKLY_SSR_FORGE_CORES", "BunkerMaxWeeklySSRForgeCores", beCatalog],
  ["MAX_DAILY_EVENTS", "BunkerMaxDailyEvents", beCatalog],
  ["MAX_DAILY_NEIGHBOR_HELPS", "BunkerMaxDailyNeighborHelps", beCatalog],
  ["SITE_MILESTONE_B5_POINTS", "BunkerSiteMilestoneB5Points", beCatalog],
  ["SITE_MILESTONE_B10_POINTS", "BunkerSiteMilestoneB10Points", beCatalog],
  ["SITE_MILESTONE_ASCEND_POINTS", "BunkerSiteMilestoneAscendPts", beCatalog],
  ["SITE_MILESTONE_ALCHEMY_POINTS", "BunkerSiteMilestoneAlchemyPts", beCatalog],
  ["VIP_GIFT_COST", "BunkerVIPGiftCost", beCatalog],
  ["MAX_DAILY_VIP_GIFTS", "BunkerMaxDailyVIPGifts", beCatalog],
  ["MAX_DAILY_STRESS_TESTS", "BunkerMaxDailyStressTests", beCatalog],
  ["MAX_DAILY_ALCHEMY", "BunkerMaxDailyAlchemy", beCatalog],
  ["MAX_DAILY_WONDER_CONTRIBS", "BunkerMaxDailyWonderContribs", beCatalog],
  ["WONDER_CONTRIBUTE_COST", "BunkerWonderContributeCost", beCatalog],
  ["AIRDROP_TOKENS_PER_CRATE", "BunkerAirdropTokensPerCrate", beCatalog],
  ["AIRDROP_MAX_DAILY_CRATES", "BunkerAirdropMaxDailyCrates", beCatalog],
  ["AIRDROP_POINTS_PER_CRATE", "BunkerAirdropPointsPerCrate", beCatalog],
  ["CORE_OVERDRIVE_MAX_RANK", "BunkerCoreOverdriveMaxRank", beCatalog],
  ["CREW_MAX_STARS", "BunkerCrewMaxStars", beV2],
  ["CREW_SYNTH_SHARDS_R", "BunkerCrewSynthShardsR", beV2],
  ["CREW_SYNTH_SHARDS_SR", "BunkerCrewSynthShardsSR", beV2],
  ["CREW_SYNTH_SHARDS_SSR", "BunkerCrewSynthShardsSSR", beV2],
  ["CHIP_MAX_LEVEL", "BunkerChipMaxLevel", beV2],
  ["VIP_MAX_RANK", "BunkerVIPMaxRank", beV2],
  ["TICKET_EXCHANGE_DAILY_CAP", "BunkerTicketExchangeDailyCap", beV2],
  ["FREE_FINISH_THRESHOLD_SEC", "BunkerFreeFinishThresholdSec", beV2],
  ["TOKEN_SPEEDUP_DAILY_CAP_SEC", "BunkerTokenSpeedupDailyCapSec", beV2],
  ["TOKEN_SPEEDUP_POOL_CAP_SEC", "BunkerTokenSpeedupPoolCapSec", beV2],
];

for (const [feName, beName, beSrc] of SCALARS) {
  const fe = feCatalog.match(new RegExp(`export const ${feName} = ([^;]+);`));
  const be = beSrc.match(new RegExp(`\\b${beName}\\s*=\\s*([^\\n]+)`));
  check(
    `const ${feName}`,
    mustFind(`const ${feName} (frontend)`, fe && num(fe[1])),
    mustFind(`const ${beName} (backend)`, be && num(be[1])),
  );
}

// ---- cost/threshold arrays ----
const ARRAYS = [
  ["STRESS_TEST_COSTS", "bunkerStressTestCosts", beCatalog],
  ["ALCHEMY_COSTS", "bunkerAlchemyCosts", beCatalog],
  ["CHIP_UPGRADE_COSTS", "bunkerChipUpgradeCosts", beCatalog],
  ["AFFINITY_THRESHOLDS", "bunkerAffinityThresholds", beCatalog],
  ["TICKET_EXCHANGE_COSTS", "bunkerTicketExchangeCosts", beV2],
  ["STAR_PROMO_BADGES", "bunkerStarPromoBadges", beV2],
  ["STAR_XENO_GENES", "bunkerStarXenoGenes", beV2],
  ["STAR_CORES_REQ", "bunkerStarCoresReq", beV2],
  ["CHIP_DUST_COSTS", "bunkerChipDustCosts", beV2],
  ["VIP_RANK_BEACONS", "bunkerVIPRankBeacons", beV2],
  ["VIP_RANK_XENO_GENES", "bunkerVIPRankXenoGenes", beV2],
  ["VIP_RANK_STAR_CORES", "bunkerVIPRankStarCores", beV2],
];
for (const [feName, beName, beSrc] of ARRAYS) {
  const fe = feCatalog.match(new RegExp(`export const ${feName} = (\\[[^\\]]*\\])(?: as const)?;`));
  const be = beSrc.match(new RegExp(`\\b${beName}\\s*=\\s*(\\[\\][a-z0-9]+\\{[^}]*\\})`));
  check(
    `array ${feName}`,
    mustFind(`array ${feName} (frontend)`, fe && numArray(fe[1])),
    mustFind(`array ${beName} (backend)`, be && numArray(be[1])),
  );
}
// STAR_SHARDS lives in gatewayClient.ts on the frontend.
{
  const fe = feGateway.match(/const STAR_SHARDS = (\[[^\]]*\]);/);
  const be = beCatalog.match(/\bbunkerStarShards\s*=\s*(\[\][a-z0-9]+\{[^}]*\})/);
  check(
    "array STAR_SHARDS",
    mustFind("array STAR_SHARDS (frontend)", fe && numArray(fe[1])),
    mustFind("array bunkerStarShards (backend)", be && numArray(be[1])),
  );
}

// ---- catalog tables keyed by id ----
// fields: [frontendField, backendField, kind] kind: n=number, s=string, a=numArray, b=bool
const TABLES = [
  ["FLOOR_CATALOG", "BunkerFloorCatalog", [
    ["code", "Code", "s"], ["name", "Name", "s"], ["roomTheme", "RoomTheme", "s"],
    ["unlockCost", "UnlockCost", "n"], ["maxLevel", "MaxLevel", "n"], ["minEra", "MinEra", "n"],
    ["upgradeCosts", "UpgradeCosts", "a"], ["yieldPerLevel", "YieldPerLevel", "n"],
  ]],
  ["CREW_CATALOG", "BunkerCrewCatalog", [
    ["name", "Name", "s"], ["rarity", "Rarity", "s"], ["spriteRow", "SpriteRow", "n"],
    ["specialtyFloor", "SpecialtyFloor", "s"], ["specialtyBonus", "SpecialtyBonus", "n"],
    ["recruitCost", "RecruitCost", "n"],
  ]],
  ["CHIP_CATALOG", "BunkerChipCatalog", [
    ["name", "Name", "s"], ["rarity", "Rarity", "s"], ["setId", "SetID", "s"],
    ["floorPct", "FloorPct", "n"], ["globalPct", "GlobalPct", "n"],
    ["offlineHoursBonus", "OfflineHoursBonus", "n"], ["eventPointsBonus", "EventPointsBonus", "n"],
    ["overclockBonus", "OverclockBonus", "n"], ["vipBonusPct", "VIPBonusPct", "n"],
    ["crewResonancePct", "CrewResonancePct", "n"],
  ]],
  ["CREW_SYNERGY_DEFS", "BunkerCrewSynergyCatalog", [["name", "Name", "s"], ["bonusPct", "BonusPct", "n"]]],
  ["ALCHEMY_RECIPES", "BunkerAlchemyRecipeCatalog", [
    ["name", "Name", "s"], ["rarity", "Rarity", "s"], ["summary", "Summary", "s"],
  ]],
  ["WONDER_TIERS", "BunkerWonderTierCatalog", [
    ["tier", "Tier", "n"], ["target", "Target", "n"], ["minContrib", "MinContrib", "n"],
    ["points", "Points", "n"], ["tickets", "Tickets", "n"], ["starCores", "StarCores", "n"],
    ["yieldPct", "YieldPct", "n"],
  ], "tier"],
  ["TECH_CATALOG", "BunkerTechCatalog", [
    ["name", "Name", "s"], ["maxLevel", "MaxLevel", "n"], ["baseCost", "BaseCost", "n"],
    ["costMult", "CostMult", "n"],
  ]],
  ["RELIC_CATALOG", "BunkerRelicCatalog", [
    ["name", "Name", "s"], ["maxLevel", "MaxLevel", "n"], ["baseCost", "BaseCost", "n"],
    ["costStep", "CostStep", "n"],
  ]],
  ["EXPEDITION_DEFS", "BunkerExpeditionCatalog", [
    ["name", "Name", "s"], ["durationSec", "DurationSec", "n"], ["points", "Points", "n"],
    ["seasonXp", "SeasonXP", "n"], ["tickets", "Tickets", "n"], ["invites", "Invites", "n"],
    ["starCores", "StarCores", "n"], ["shardChance", "ShardChance", "n"],
    ["ticketChance", "TicketChance", "n"], ["grantChip", "GrantChip", "b"],
    ["summary", "Summary", "s"],
  ]],
  ["ACHIEVEMENT_DEFS", "BunkerAchievementCatalog", [
    ["name", "Name", "s"], ["metric", "Metric", "s"], ["target", "Target", "n"],
    ["points", "Points", "n"], ["tickets", "Tickets", "n"], ["starCores", "StarCores", "n"],
  ]],
  ["AI_SQUAD_CATALOG", "BunkerAISquadCatalog", [
    ["name", "Name", "s"], ["title", "Title", "s"], ["spriteIndex", "SpriteIndex", "n"],
    ["rewardPoints", "RewardPoints", "n"], ["rewardSummary", "RewardSummary", "s"],
    ["advisorPassive", "AdvisorPassive", "s"],
  ]],
  ["STATION_MILESTONE_DEFS", "BunkerStationMilestoneCatalog", [
    ["label", "Label", "s"], ["targetTokens", "TargetTokens", "n"],
    ["minProsperity", "MinProsperity", "n"], ["points", "Points", "n"],
    ["tickets", "Tickets", "n"], ["invites", "Invites", "n"],
    ["rewardSummary", "RewardSummary", "s"],
  ]],
];

function sliceTable(src, startRe, endRes) {
  const start = src.search(startRe);
  if (start < 0) return null;
  let end = src.length;
  for (const re of endRes) {
    const idx = src.slice(start + 10).search(re);
    if (idx >= 0) end = Math.min(end, start + 10 + idx);
  }
  return src.slice(start, end);
}

function parseRows(block, keyField, isGo) {
  // Split into per-row segments at each `id: "..."` / `ID: "..."` (or tier: N).
  const keyRe = keyField === "tier"
    ? (isGo ? /\bTier:\s*(\d+)/g : /\btier:\s*(\d+)/g)
    : (isGo ? /\bID:\s*"([^"]+)"/g : /\bid:\s*"([^"]+)"/g);
  const hits = [...block.matchAll(keyRe)];
  const rows = new Map();
  hits.forEach((hit, i) => {
    const seg = block.slice(hit.index, i + 1 < hits.length ? hits[i + 1].index : block.length);
    rows.set(hit[1], seg);
  });
  return rows;
}

function fieldValue(seg, field, kind, isGo) {
  if (seg == null) return null;
  const re = new RegExp(`\\b${field}:\\s*(\\[\\][a-z0-9]+\\{[^}]*\\}|\\[[^\\]]*\\]|"(?:[^"\\\\]|\\\\.)*"|[^,}\\n]+)`);
  const m = seg.match(re);
  if (!m) {
    // Go zero values are often omitted from struct literals.
    return isGo ? (kind === "n" ? 0 : kind === "b" ? false : kind === "a" ? [] : "") : null;
  }
  const raw = m[1].trim();
  if (kind === "n") return num(raw);
  if (kind === "a") return numArray(raw);
  if (kind === "b") return raw === "true";
  return str(raw);
}

for (const [feName, beName, fields, keyField = "id"] of TABLES) {
  const feBlock = sliceTable(feCatalog, new RegExp(`export const ${feName}\\b`), [/\nexport (const|function|interface)/]);
  const beBlock = sliceTable(beCatalog, new RegExp(`var ${beName}\\b`), [/\nvar [A-Z(]/, /\nfunc /]);
  if (!mustFind(`table ${feName} (frontend)`, feBlock) || !mustFind(`table ${beName} (backend)`, beBlock)) continue;
  const feRows = parseRows(feBlock, keyField, false);
  const beRows = parseRows(beBlock, keyField, true);
  check(`table ${feName} row ids`, [...feRows.keys()].sort(), [...beRows.keys()].sort());
  for (const [id, feSeg] of feRows) {
    const beSeg = beRows.get(id);
    if (!beSeg) continue;
    for (const [feField, beField, kind] of fields) {
      if (feField === keyField) continue;
      check(
        `${feName}[${id}].${feField}`,
        fieldValue(feSeg, feField, kind, false),
        fieldValue(beSeg, beField, kind, true),
      );
    }
  }
}

// ---- stress grade table (keyed by grade) ----
{
  const feBlock = sliceTable(feCatalog, /export const STRESS_GRADE_TABLE\b/, [/\nexport (const|function)/]);
  const beBlock = sliceTable(beCatalog, /var BunkerStressGradeTable\b/, [/\nvar [A-Z(]/, /\nfunc /]);
  const feRows = new Map([...feBlock.matchAll(/\bgrade:\s*"([^"]+)"/g)].map((h, i, arr) => [
    h[1], feBlock.slice(h.index, i + 1 < arr.length ? arr[i + 1].index : feBlock.length),
  ]));
  const beRows = new Map([...beBlock.matchAll(/\bGrade:\s*"([^"]+)"/g)].map((h, i, arr) => [
    h[1], beBlock.slice(h.index, i + 1 < arr.length ? arr[i + 1].index : beBlock.length),
  ]));
  check("STRESS_GRADE_TABLE grades", [...feRows.keys()].sort(), [...beRows.keys()].sort());
  for (const [grade, feSeg] of feRows) {
    const beSeg = beRows.get(grade);
    if (!beSeg) continue;
    for (const [f, b] of [["minScore", "MinScore"], ["feverMult", "FeverMult"], ["bonusPoints", "BonusPoints"], ["bonusTickets", "BonusTickets"], ["bonusShards", "BonusShards"]]) {
      check(`STRESS_GRADE_TABLE[${grade}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }
}

// ---- overclock tiers (ordered list) ----
{
  const feBlock = sliceTable(feCatalog, /export const OVERCLOCK_TIERS\b/, [/\nexport (const|function)/]);
  const beBlock = sliceTable(beCatalog, /var BunkerOverclockTiers\b/, [/\nvar [A-Z(]/, /\nfunc /]);
  const feTiers = [...feBlock.matchAll(/tokens:\s*([\d_]+),\s*multiplier:\s*([\d.]+)/g)]
    .map((m) => [num(m[1]), num(m[2])]);
  const beTiers = [...beBlock.matchAll(/Tokens:\s*([\d_]+),\s*Multiplier:\s*([\d.]+)/g)]
    .map((m) => [num(m[1]), num(m[2])]);
  check("OVERCLOCK_TIERS", mustFind("OVERCLOCK_TIERS (frontend)", feTiers.length && feTiers),
    mustFind("BunkerOverclockTiers (backend)", beTiers.length && beTiers));
}

// ---- event rewards (gatewayClient EVENT_REWARDS vs BunkerEventRewards) ----
{
  const feBlock = sliceTable(feGateway, /const EVENT_REWARDS\b/, [/\nfunction /]);
  const beBlock = sliceTable(beCatalog, /var BunkerEventRewards\b/, [/\nvar \(/, /\nfunc /]);
  const feRows = new Map([...feBlock.matchAll(/(\w+):\s*\{([^}]*)\}/g)].map((m) => [m[1], m[2]]));
  const beRows = new Map([...beBlock.matchAll(/"(\w+)":\s*\{([^}]*)\}/g)].map((m) => [m[1], m[2]]));
  check("EVENT_REWARDS kinds", [...feRows.keys()].sort(), [...beRows.keys()].sort());
  for (const [kind, feSeg] of feRows) {
    const beSeg = beRows.get(kind);
    if (!beSeg) continue;
    for (const [f, b, k] of [["points", "Points", "n"], ["label", "Label", "s"], ["ticketChance", "TicketChance", "n"], ["shardChance", "ShardChance", "n"]]) {
      const feVal = fieldValue(feSeg, f, k, false) ?? (k === "n" ? 0 : "");
      check(`EVENT_REWARDS[${kind}].${f}`, feVal, fieldValue(beSeg, b, k, true));
    }
  }
}

// ---- formula coefficients (season reward, wonder boost, core overdrive) ----
// These are code, not tables; pin the numeric coefficients on both sides so a
// formula tweak on one side fails here instead of drifting silently.
function formulaCheck(label, feRe, beRe, feSrc = feCatalog, beSrc = beCatalog) {
  const fe = feSrc.match(feRe);
  const be = beSrc.match(beRe);
  check(
    label,
    mustFind(`${label} (frontend)`, fe && fe.slice(1).map(num)),
    mustFind(`${label} (backend)`, be && be.slice(1).map(num)),
  );
}
// season: major points A+B*lv, mid C+D*lv, normal E+F*lv
formulaCheck(
  "seasonReward points formula",
  /const points = isMajor \? (\d+) \+ lv \* (\d+) : isMid \? (\d+) \+ lv \* (\d+) : (\d+) \+ lv \* (\d+);/,
  /pts = int64\((\d+) \+ lv\*(\d+)\)[\s\S]*?pts = int64\((\d+) \+ lv(?:\*(\d+))?\)[\s\S]*?pts = int64\((\d+) \+ lv(?:\*(\d+))?\)/,
);
// NOTE: backend writes `42 + lv` / `15 + lv` (implicit *1); normalize below.
{
  const last = problems[problems.length - 1];
  if (last && last.startsWith("seasonReward points formula")) {
    const be = beCatalog.match(/pts = int64\((\d+) \+ lv\*(\d+)\)[\s\S]*?pts = int64\((\d+) \+ lv(?:\*(\d+))?\)[\s\S]*?pts = int64\((\d+) \+ lv(?:\*(\d+))?\)/);
    const fe = feCatalog.match(/const points = isMajor \? (\d+) \+ lv \* (\d+) : isMid \? (\d+) \+ lv \* (\d+) : (\d+) \+ lv \* (\d+);/);
    const norm = (m) => [m[1], m[2], m[3], m[4] ?? "1", m[5], m[6] ?? "1"].map(num);
    if (JSON.stringify(norm(fe)) === JSON.stringify(norm(be))) problems.pop();
  }
}
formulaCheck(
  "computeWonderTokenBoost (cap, coeff)",
  /Math\.min\((\d+), Math\.floor\(Math\.sqrt\(m\) \* (\d+)\)\)/,
  /boost := int64\(math\.Floor\(math\.Sqrt\(m\) \* ([\d.]+)\)\)\s*\n\s*if boost > (\d+)/,
);
// backend order is (coeff, cap); swap-normalize the same way.
{
  const last = problems[problems.length - 1];
  if (last && last.startsWith("computeWonderTokenBoost")) {
    const fe = feCatalog.match(/Math\.min\((\d+), Math\.floor\(Math\.sqrt\(m\) \* (\d+)\)\)/);
    const be = beCatalog.match(/boost := int64\(math\.Floor\(math\.Sqrt\(m\) \* ([\d.]+)\)\)\s*\n\s*if boost > (\d+)/);
    if (num(fe[1]) === num(be[2]) && num(fe[2]) === num(be[1])) problems.pop();
  }
}
formulaCheck(
  "coreOverdriveCost formula",
  /return (\d+) \+ r \* (\d+) \+ r \* r \* (\d+);/,
  /return int64\((\d+) \+ rank\*(\d+) \+ rank\*rank\*(\d+)\)/,
);

// ---- doubao social multiplier (advisor passive, state, settlement, local sim) ----
// All four must agree: advisorPassive copy, backend SocialMult state,
// backend checkin/neighbor-help settlement, frontend local simulation.
{
  const beActions = readFileSync(
    path.join(repoRoot, "backend", "internal", "service", "game_bunker_actions.go"),
    "utf8",
  );
  const beState = readFileSync(
    path.join(repoRoot, "backend", "internal", "service", "game_bunker_state.go"),
    "utf8",
  );
  const grab = (src, re) => {
    const m = src.match(re);
    return m ? num(m[1]) : null;
  };
  const feCopy = grab(feCatalog, /advisorPassive: "签到与邻里互助奖励 ×([\d.]+)/);
  const beCopy = grab(beCatalog, /AdvisorPassive: "签到与邻里互助奖励 ×([\d.]+)/);
  const beStateMult = grab(beState, /if advisorID == "doubao" \{\s*socialMult = ([\d.]+)/);
  const beCheckin = grab(beActions, /if rec\.Blob\.Bunker\.AdvisorVIPID == "doubao" \{\s*socialMult = ([\d.]+)/);
  const beHelp = grab(beActions, /if visitor\.Blob\.Bunker\.AdvisorVIPID == "doubao" \{\s*mult = ([\d.]+)/);
  const feCheckin = grab(feGateway, /const socialMult = this\.local\.advisorVipId === "doubao" \? ([\d.]+) : 1\.0;/);
  const feHelp = grab(feGateway, /Math\.round\(18 \* \(this\.local\.advisorVipId === "doubao" \? ([\d.]+) : 1\.0\)\)/);
  check("doubao socialMult copy (fe vs be)", mustFind("doubao copy frontend", feCopy), mustFind("doubao copy backend", beCopy));
  check("doubao socialMult state vs settlement checkin", mustFind("doubao SocialMult state", beStateMult), mustFind("doubao settlement checkin", beCheckin));
  check("doubao socialMult settlement checkin vs neighbor-help", beCheckin, mustFind("doubao settlement neighbor-help", beHelp));
  check("doubao socialMult frontend checkin vs backend", mustFind("doubao frontend checkin", feCheckin), beCheckin);
  check("doubao socialMult frontend neighbor-help vs backend", mustFind("doubao frontend neighbor-help", feHelp), beHelp);
  check("doubao socialMult copy vs settlement", feCopy, beCheckin);
}

// ---- starship parity (launch gate, starter StarDust, decks, systems, routes) ----
{
  for (const [feName, beName] of [
    ["STARSHIP_LAUNCH_COST", "StarshipLaunchCost"],
    ["STARSHIP_STARTER_STARDUST", "StarshipStarterStarDust"],
    ["STARSHIP_UNLOCK_MIN_UNDERGROUND", "StarshipUnlockMinUnderground"],
    ["STARSHIP_MAX_DECK_LEVEL", "StarshipMaxDeckLevel"],
    ["STARSHIP_MAX_SYSTEM_LEVEL", "StarshipMaxSystemLevel"],
    ["STARSHIP_SEAT_COUNT", "StarshipSeatCount"],
  ]) {
    const fe = feStarship.match(new RegExp(`export const ${feName} = ([^;]+);`));
    const be = beStarship.match(new RegExp(`\\b${beName}\\s*=\\s*([^\\n/]+)`));
    check(`starship ${feName}`, mustFind(`${feName} (fe)`, fe && num(fe[1])), mustFind(`${beName} (be)`, be && num(be[1])));
  }
  const feDeckBlock = sliceTable(feStarship, /export const STARSHIP_DECK_CATALOG\b/, [/\nexport const STARSHIP_SYSTEM_CATALOG/]);
  const beDeckBlock = sliceTable(beStarship, /var StarshipDeckCatalog\b/, [/\nvar StarshipSystemCatalog/]);
  const feDeckRows = parseRows(feDeckBlock, "id", false);
  const beDeckRows = parseRows(beDeckBlock, "id", true);
  check("STARSHIP_DECK_CATALOG ids", [...feDeckRows.keys()].sort(), [...beDeckRows.keys()].sort());
  for (const [id, feSeg] of feDeckRows) {
    const beSeg = beDeckRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["unlockCost", "UnlockCost"], ["baseUpgrade", "BaseUpgrade"], ["yieldPerLevel", "YieldPerLevel"]]) {
      check(`STARSHIP_DECK_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feSysBlock = sliceTable(feStarship, /export const STARSHIP_SYSTEM_CATALOG\b/, [/\nexport const STARSHIP_SEAT_CATALOG/]);
  const beSysBlock = sliceTable(beStarship, /var StarshipSystemCatalog\b/, [/\nvar StarshipSeatCatalog/]);
  const feSysRows = parseRows(feSysBlock, "id", false);
  const beSysRows = parseRows(beSysBlock, "id", true);
  check("STARSHIP_SYSTEM_CATALOG ids", [...feSysRows.keys()].sort(), [...beSysRows.keys()].sort());
  for (const [id, feSeg] of feSysRows) {
    const beSeg = beSysRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["baseCost", "BaseCost"], ["costMult", "CostMult"]]) {
      check(`STARSHIP_SYSTEM_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feRouteBlock = sliceTable(feStarship, /export const STARSHIP_ROUTE_CATALOG\b/, [/\nexport interface /]);
  const beRouteBlock = sliceTable(beStarship, /var StarshipRouteCatalog\b/, [/\n\/\/ Persisted/, /\ntype /]);
  const feRouteRows = parseRows(feRouteBlock, "id", false);
  const beRouteRows = parseRows(beRouteBlock, "id", true);
  check("STARSHIP_ROUTE_CATALOG ids", [...feRouteRows.keys()].sort(), [...beRouteRows.keys()].sort());
  for (const [id, feSeg] of feRouteRows) {
    const beSeg = beRouteRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["durationSec", "DurationSec"],
      ["baseStarDust", "BaseStarDust"],
      ["basePoints", "BasePoints"],
      ["ticketChance", "TicketChance"],
      ["shardChance", "ShardChance"],
      ["starCoreChance", "StarCoreChance"],
    ]) {
      check(`STARSHIP_ROUTE_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }
}

// ---- orbital space station parity (multi-currency, modules, orders, research) ----
{
  for (const [feName, beName] of [
    ["STATION_LAUNCH_POINTS_COST", "StationLaunchPointsCost"],
    ["STATION_LAUNCH_STARDUST_COST", "StationLaunchStarDustCost"],
    ["STATION_REQ_STARSHIP_TOTAL_LEVEL", "StationReqStarshipTotalLevel"],
    ["STATION_REQ_STARSHIP_UNLOCKED", "StationReqStarshipUnlocked"],
    ["STATION_STARTER_ORBIT_ALLOY", "StationStarterOrbitAlloy"],
    ["STATION_MAX_MODULE_LEVEL", "StationMaxModuleLevel"],
    ["STATION_MAX_RESEARCH_LEVEL", "StationMaxResearchLevel"],
    ["STATION_MAX_FLEET_DOCKING_BONUS", "StationMaxFleetDockingBonus"],
  ]) {
    const fe = feStation.match(new RegExp(`export const ${feName} = ([^;]+);`));
    const be = beStation.match(new RegExp(`\\b${beName}\\s*=\\s*([^\\n/]+)`));
    check(`station ${feName}`, mustFind(`${feName} (fe)`, fe && num(fe[1])), mustFind(`${beName} (be)`, be && num(be[1])));
  }

  const feModBlock = sliceTable(feStation, /export const STATION_MODULE_CATALOG\b/, [/\nexport const STATION_ORDER_CATALOG/]);
  const beModBlock = sliceTable(beStation, /var StationModuleCatalog\b/, [/\nvar StationOrderCatalog/]);
  const feModRows = parseRows(feModBlock, "id", false);
  const beModRows = parseRows(beModBlock, "id", true);
  check("STATION_MODULE_CATALOG ids", [...feModRows.keys()].sort(), [...beModRows.keys()].sort());
  for (const [id, feSeg] of feModRows) {
    const beSeg = beModRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["unlockCost", "UnlockCost"], ["baseUpgrade", "BaseUpgrade"], ["yieldPerLevel", "YieldPerLevel"]]) {
      check(`STATION_MODULE_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feOrdBlock = sliceTable(feStation, /export const STATION_ORDER_CATALOG\b/, [/\nexport const STATION_RESEARCH_CATALOG/]);
  const beOrdBlock = sliceTable(beStation, /var StationOrderCatalog\b/, [/\nvar StationResearchCatalog/]);
  const feOrdRows = parseRows(feOrdBlock, "id", false);
  const beOrdRows = parseRows(beOrdBlock, "id", true);
  check("STATION_ORDER_CATALOG ids", [...feOrdRows.keys()].sort(), [...beOrdRows.keys()].sort());
  for (const [id, feSeg] of feOrdRows) {
    const beSeg = beOrdRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["costPoints", "CostPoints"],
      ["costStarDust", "CostStarDust"],
      ["costOrbitAlloy", "CostOrbitAlloy"],
      ["rewardOrbitAlloy", "RewardOrbitAlloy"],
      ["rewardTickets", "RewardTickets"],
      ["rewardShards", "RewardShards"],
      ["rewardStarCores", "RewardStarCores"],
      ["maxRuns", "MaxRuns"],
    ]) {
      const feVal = fieldValue(feSeg, f, "n", false) ?? 0;
      check(`STATION_ORDER_CATALOG[${id}].${f}`, feVal, fieldValue(beSeg, b, "n", true));
    }
  }

  const feResBlock = sliceTable(feStation, /export const STATION_RESEARCH_CATALOG\b/, [/\nexport const STATION_FOUNDRY_CATALOG/]);
  const beResBlock = sliceTable(beStation, /var StationResearchCatalog\b/, [/\n\/\/ Persisted/, /\ntype /]);
  const feResRows = parseRows(feResBlock, "id", false);
  const beResRows = parseRows(beResBlock, "id", true);
  check("STATION_RESEARCH_CATALOG ids", [...feResRows.keys()].sort(), [...beResRows.keys()].sort());
  for (const [id, feSeg] of feResRows) {
    const beSeg = beResRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["baseCost", "BaseCost"], ["costMult", "CostMult"]]) {
      check(`STATION_RESEARCH_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feFoundryBlock = sliceTable(feStation, /export const STATION_FOUNDRY_CATALOG\b/, [/\nexport interface /]);
  const beFoundryBlock = sliceTable(beV2, /var StationFoundryCatalog\b/, [/\n\/\/ /]);
  const feFoundryRows = parseRows(feFoundryBlock, "id", false);
  const beFoundryRows = parseRows(beFoundryBlock, "id", true);
  check("STATION_FOUNDRY_CATALOG ids", [...feFoundryRows.keys()].sort(), [...beFoundryRows.keys()].sort());
  for (const [id, feSeg] of feFoundryRows) {
    const beSeg = beFoundryRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["durationSec", "DurationSec"],
      ["costPoints", "CostPoints"],
      ["costStarDust", "CostStarDust"],
      ["costOrbitAlloy", "CostOrbitAlloy"],
      ["costHelium3", "CostHelium3"],
      ["costGaiaCores", "CostGaiaCores"],
      ["outputQty", "OutputQty"],
      ["requiredModuleLevel", "RequiredModuleLevel"],
    ]) {
      const feVal = fieldValue(feSeg, f, "n", false) ?? 0;
      check(`STATION_FOUNDRY_CATALOG[${id}].${f}`, feVal, fieldValue(beSeg, b, "n", true));
    }
  }
}

// ---- planetary colony parity (Helium-3, outposts, directives, shipments, eco stages) ----
{
  for (const [feName, beName] of [
    ["COLONY_LAUNCH_STARDUST_COST", "ColonyLaunchStarDustCost"],
    ["COLONY_LAUNCH_ORBIT_ALLOY_COST", "ColonyLaunchOrbitAlloyCost"],
    ["COLONY_REQ_STATION_TOTAL_LEVEL", "ColonyReqStationTotalLevel"],
    ["COLONY_REQ_STATION_UNLOCKED", "ColonyReqStationUnlocked"],
    ["COLONY_REQ_COLONY_SURVEY_LEVEL", "ColonyReqColonySurveyLevel"],
    ["COLONY_STARTER_HELIUM3", "ColonyStarterHelium3"],
    ["COLONY_MAX_OUTPOST_LEVEL", "ColonyMaxOutpostLevel"],
    ["COLONY_MAX_DIRECTIVE_LEVEL", "ColonyMaxDirectiveLevel"],
    ["COLONY_MAX_STATION_SUPPLY_BONUS", "ColonyMaxStationSupplyBonus"],
  ]) {
    const fe = feColony.match(new RegExp(`export const ${feName} = ([^;]+);`));
    const be = beColony.match(new RegExp(`\\b${beName}\\s*=\\s*([^\\n/]+)`));
    check(`colony ${feName}`, mustFind(`${feName} (fe)`, fe && num(fe[1])), mustFind(`${beName} (be)`, be && num(be[1])));
  }

  const feOutBlock = sliceTable(feColony, /export const COLONY_OUTPOST_CATALOG\b/, [/\nexport const COLONY_DIRECTIVE_CATALOG/]);
  const beOutBlock = sliceTable(beColony, /var ColonyOutpostCatalog\b/, [/\nvar ColonyDirectiveCatalog/]);
  const feOutRows = parseRows(feOutBlock, "id", false);
  const beOutRows = parseRows(beOutBlock, "id", true);
  check("COLONY_OUTPOST_CATALOG ids", [...feOutRows.keys()].sort(), [...beOutRows.keys()].sort());
  for (const [id, feSeg] of feOutRows) {
    const beSeg = beOutRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["unlockCost", "UnlockCost"], ["baseUpgrade", "BaseUpgrade"], ["yieldPerLevel", "YieldPerLevel"]]) {
      check(`COLONY_OUTPOST_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feDirBlock = sliceTable(feColony, /export const COLONY_DIRECTIVE_CATALOG\b/, [/\nexport const COLONY_SHIPMENT_CATALOG/]);
  const beDirBlock = sliceTable(beColony, /var ColonyDirectiveCatalog\b/, [/\nvar ColonyShipmentCatalog/]);
  const feDirRows = parseRows(feDirBlock, "id", false);
  const beDirRows = parseRows(beDirBlock, "id", true);
  check("COLONY_DIRECTIVE_CATALOG ids", [...feDirRows.keys()].sort(), [...beDirRows.keys()].sort());
  for (const [id, feSeg] of feDirRows) {
    const beSeg = beDirRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [["baseCost", "BaseCost"], ["costMult", "CostMult"]]) {
      check(`COLONY_DIRECTIVE_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false), fieldValue(beSeg, b, "n", true));
    }
  }

  const feShipBlock = sliceTable(feColony, /export const COLONY_SHIPMENT_CATALOG\b/, [/\nexport interface /]);
  const beShipBlock = sliceTable(beColony, /var ColonyShipmentCatalog\b/, [/\n\/\/ Persisted/, /\ntype /]);
  const feShipRows = parseRows(feShipBlock, "id", false);
  const beShipRows = parseRows(beShipBlock, "id", true);
  check("COLONY_SHIPMENT_CATALOG ids", [...feShipRows.keys()].sort(), [...beShipRows.keys()].sort());
  for (const [id, feSeg] of feShipRows) {
    const beSeg = beShipRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["costOrbitAlloy", "CostOrbitAlloy"],
      ["costHelium3", "CostHelium3"],
      ["rewardHelium3", "RewardHelium3"],
      ["rewardPoints", "RewardPoints"],
      ["rewardStarDust", "RewardStarDust"],
      ["rewardTickets", "RewardTickets"],
      ["rewardShards", "RewardShards"],
      ["rewardStarCores", "RewardStarCores"],
      ["maxRuns", "MaxRuns"],
    ]) {
      const feVal = fieldValue(feSeg, f, "n", false) ?? 0;
      check(`COLONY_SHIPMENT_CATALOG[${id}].${f}`, feVal, fieldValue(beSeg, b, "n", true));
    }
  }
}

// ---- Haolema 2.0 Stage 2 parity (Starship Hull Classes, 6-Planet Galaxy, 9-Building City-Builder) ----
{
  for (const [feName, beName] of [
    ["STARSHIP_MAX_HULL_TIER", "StarshipMaxHullTier"],
    ["PLANET_GRID_COLS", "PlanetGridCols"],
    ["PLANET_GRID_ROWS", "PlanetGridRows"],
    ["PLANET_MAX_BUILDING_LEVEL", "PlanetMaxBuildingLevel"],
    ["PLANET_BASE_OFFLINE_HOURS", "PlanetBaseOfflineHours"],
    ["PLANET_OBSTACLE_CLEAR_SEC", "PlanetObstacleClearSec"],
    ["PLANET_OBSTACLE_CLEAR_COST", "PlanetObstacleClearCost"],
    ["PLANET_WONDER_MIN_CMD_LEVEL", "PlanetWonderMinCmdLevel"],
    ["PLANET_REFINERY_MIN_CMD_LEVEL", "PlanetRefineryMinCmdLv"],
    ["PLANET_POWER_AURA_PCT", "PlanetPowerAuraPct"],
    ["PLANET_OASIS_AURA_PCT", "PlanetOasisAuraPct"],
    ["PLANET_LOGISTICS_AURA_PCT", "PlanetLogisticsAuraPct"],
    ["PLANET_WONDER_AURA_PCT", "PlanetWonderAuraPct"],
    ["PLANET_RICH_VEIN_BONUS_PCT", "PlanetRichVeinBonusPct"],
    ["PLANET_GEO_RIFT_POWER_PCT", "PlanetGeoRiftPowerPct"],
  ]) {
    const fe = feGalaxy.match(new RegExp(`export const ${feName} = ([^;]+);`));
    const be = beGalaxy.match(new RegExp(`\\b${beName}\\s*=\\s*([^\\n/]+)`));
    check(`galaxy ${feName}`, mustFind(`${feName} (fe)`, fe && num(fe[1])), mustFind(`${beName} (be)`, be && num(be[1])));
  }

  const feHullBlock = sliceTable(feGalaxy, /export const STARSHIP_HULL_CLASS_CATALOG\b/, [/\nexport function starshipHullClassDef/]);
  const beHullBlock = sliceTable(beGalaxy, /var StarshipHullClassCatalog\b/, [/\nfunc ensureBunkerMaterials/, /\nfunc starshipHullClassDef/]);
  const feHullRows = parseRows(feHullBlock, "tier", false);
  const beHullRows = parseRows(beHullBlock, "tier", true);
  check("STARSHIP_HULL_CLASS_CATALOG tiers", [...feHullRows.keys()].sort(), [...beHullRows.keys()].sort());
  for (const [tier, feSeg] of feHullRows) {
    const beSeg = beHullRows.get(tier);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["reqTotalDeckLevel", "ReqTotalDeckLevel"],
      ["costStarDust", "CostStarDust"],
      ["costHullPlates", "CostHullPlates"],
      ["costCryoCrystals", "CostCryoCrystals"],
      ["costXenoGenes", "CostXenoGenes"],
      ["costAntimatterAlloy", "CostAntimatterAlloy"],
      ["costNebulaCapacitors", "CostNebulaCapacitors"],
      ["costStarCores", "CostStarCores"],
      ["yieldBonusPct", "YieldBonusPct"],
      ["fleetPowerBonus", "FleetPowerBonus"],
      ["queueSlots", "QueueSlots"],
      ["powerCapBonus", "PowerCapBonus"],
    ]) {
      check(`STARSHIP_HULL_CLASS_CATALOG[${tier}].${f}`, fieldValue(feSeg, f, "n", false) ?? 0, fieldValue(beSeg, b, "n", true) ?? 0);
    }
  }

  const fePlanBlock = sliceTable(feGalaxy, /export const GALAXY_PLANET_CATALOG\b/, [/\nexport const PLANET_BUILDING_CATALOG/]);
  const bePlanBlock = sliceTable(beGalaxy, /var GalaxyPlanetCatalog\b/, [/\nfunc galaxyPlanetDefByID/]);
  const fePlanRows = parseRows(fePlanBlock, "id", false);
  const bePlanRows = parseRows(bePlanBlock, "id", true);
  check("GALAXY_PLANET_CATALOG ids", [...fePlanRows.keys()].sort(), [...bePlanRows.keys()].sort());
  for (const [id, feSeg] of fePlanRows) {
    const beSeg = bePlanRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["reqHullTier", "ReqHullTier"],
      ["reqStationSurveyLv", "ReqStationSurveyLv"],
      ["surveyChartsCost", "SurveyChartsCost"],
      ["conquestPodsCost", "ConquestPodsCost"],
      ["reqFleetPower", "ReqFleetPower"],
      ["conquestDurationSec", "ConquestDurationSec"],
      ["firstClearTickets", "FirstClearTickets"],
      ["firstClearShards", "FirstClearShards"],
      ["firstClearStarCores", "FirstClearStarCores"],
      ["firstClearSpecialty", "FirstClearSpecialty"],
      ["firstClearHelium3", "FirstClearHelium3"],
    ]) {
      check(`GALAXY_PLANET_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false) ?? 0, fieldValue(beSeg, b, "n", true) ?? 0);
    }
  }

  const feBldBlock = sliceTable(feGalaxy, /export const PLANET_BUILDING_CATALOG\b/, [/\nexport function planetBuildingDefById/]);
  const beBldBlock = sliceTable(beGalaxy, /var PlanetBuildingCatalog\b/, [/\nfunc planetBuildingDefByID/]);
  const feBldRows = parseRows(feBldBlock, "id", false);
  const beBldRows = parseRows(beBldBlock, "id", true);
  check("PLANET_BUILDING_CATALOG ids", [...feBldRows.keys()].sort(), [...beBldRows.keys()].sort());
  for (const [id, feSeg] of feBldRows) {
    const beSeg = beBldRows.get(id);
    if (!beSeg) continue;
    for (const [f, b] of [
      ["footprintW", "FootprintW"],
      ["footprintH", "FootprintH"],
      ["maxCount", "MaxCount"],
      ["maxLevel", "MaxLevel"],
      ["reqCmdLevel", "ReqCmdLevel"],
      ["powerDelta", "PowerDelta"],
      ["powerPerLevel", "PowerPerLevel"],
      ["buildCostHe3", "BuildCostHe3"],
      ["buildCostAlloy", "BuildCostAlloy"],
      ["baseUpgradeHe3", "BaseUpgradeHe3"],
      ["baseBuildSec", "BaseBuildSec"],
      ["he3PerLevel", "He3PerLevel"],
      ["specPerLevel", "SpecPerLevel"],
      ["ecoPerLevel", "EcoPerLevel"],
      ["buildSpeedPerLv", "BuildSpeedPerLv"],
      ["globalYieldLv", "GlobalYieldLv"],
    ]) {
      check(`PLANET_BUILDING_CATALOG[${id}].${f}`, fieldValue(feSeg, f, "n", false) ?? 0, fieldValue(beSeg, b, "n", true) ?? 0);
    }
  }
}

if (problems.length) {
  console.error(`economy parity: ${problems.length} drift(s) across ${compared} comparisons`);
  for (const p of problems) console.error(`  - ${p}`);
  console.error("Backend settlement catalog is authoritative. Sync the frontend catalog (or change both sides together).");
  process.exit(1);
}
console.log(`economy parity OK: ${compared} comparisons, frontend catalog mirrors backend settlement catalog.`);
