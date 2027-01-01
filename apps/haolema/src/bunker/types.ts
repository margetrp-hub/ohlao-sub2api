export type RankingPeriod = "today" | "week" | "month";
export type GatewayMode = "sub2api-embedded" | "sub2api" | "newapi" | "demo";
export type ActiveRealm = "bunker" | "starship" | "station" | "colony";
export type FloorId =
  | "surface"
  | "m1"
  | "b1"
  | "b2"
  | "b3"
  | "b4"
  | "b5"
  | "b6"
  | "b7"
  | "b8"
  | "b9"
  | "b10"
  | "b11"
  | "b12"
  | "b13"
  | "b14"
  | "b15";
export type UndergroundFloorId = Exclude<FloorId, "surface">;
export type RoomThemeKey = "b1" | "b2" | "b3" | "deep" | "m1" | "b11" | "b12" | "b13" | "b14" | "b15";
export type BunkerEventKind =
  | "steam_vent"
  | "feed_coffee"
  | "mine_crystal"
  | "pet_cat"
  | "overload_429"
  | "crawler_mole";
export type Rarity = "R" | "SR" | "SSR";
export type ChipSetId = "cryo" | "slacker" | "singularity";

export interface FloorMilestoneInfo {
  targetLevel: number;
  levelsLeft: number;
  nextMult: number;
}

export interface ActiveModelCoder {
  model: string;
  displayName: string;
  vipId: string;
  vipName: string;
  vipTitle: string;
  spriteIndex: number;
  accentColor: string;
  family: string;
  tokens24h: number;
  tokens7d: number;
  requests24h: number;
  lastUsedAt: number;
  activeNow: boolean;
  statusText: string;
  modelCount?: number;
  models?: string[];
}

export interface BunkerFloorState {
  id: FloorId;
  code: string;
  name: string;
  subtitle: string;
  roomTheme: RoomThemeKey;
  tint: string;
  unlocked: boolean;
  eraLocked?: boolean;
  minEra?: number;
  isModelHub?: boolean;
  level: number;
  maxLevel: number;
  milestoneMult?: number;
  nextMilestone?: FloorMilestoneInfo | null;
  unlockCost: number;
  discountedUnlockCost: number;
  upgradeCosts: number[];
  tierNames: string[];
  tierName: string;
  yieldPerLevel: number;
  nextUpgradeCost: number | null;
  crewSlots: number;
  chipSlots: number;
  assignedCrewIds: string[];
  equippedChipIds: string[];
  effectiveYield: number;
}

export interface CrewDef {
  id: string;
  name: string;
  role: string;
  rarity: Rarity;
  spriteRow: 0 | 1 | 2;
  specialtyFloor: UndergroundFloorId;
  specialtyBonus: number;
  recruitCost: number;
  trait: string;
}

export interface CrewMemberState extends CrewDef {
  owned: boolean;
  stars: number;
  shards: number;
  nextStarShards: number | null;
  assignedFloor: UndergroundFloorId | "";
  resonating: boolean;
  powerPct: number;
  onExpedition?: boolean;
}

export interface ChipDef {
  id: string;
  name: string;
  rarity: Rarity;
  setId: ChipSetId;
  setName: string;
  effectLabel: string;
  floorPct: number;
  globalPct: number;
  offlineHoursBonus: number;
  eventPointsBonus: number;
  overclockBonus: number;
  vipBonusPct: number;
  crewResonancePct: number;
}

export interface ChipOwnedState extends ChipDef {
  owned: boolean;
  count: number;
  level: number;
  maxLevel: number;
  upgradeCost: number | null;
  equippedOn: Array<{ floorId: UndergroundFloorId; slotIndex: number }>;
}

export interface TechDef {
  id: string;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  perLevelLabel: string;
}

export interface TechNodeState extends TechDef {
  level: number;
  nextCost: number | null;
  currentEffect: string;
}

export interface RelicDef {
  id: string;
  name: string;
  desc: string;
  maxLevel: number;
  baseCost: number;
  costStep: number;
  perLevelLabel: string;
}

export interface RelicNodeState extends RelicDef {
  level: number;
  nextCost: number | null;
  currentEffect: string;
}

export interface PrestigeState {
  era: number;
  eraTitle: string;
  nextEraTitle?: string;
  nextEraNewFloors?: string[];
  starCores: number;
  totalStarCoresEarned: number;
  starCoreBonusPct: number;
  canAscend: boolean;
  reqProsperity: number;
  reqUnderground: number;
  unlockedUnderground: number;
  reqCapstoneFloorId?: string;
  reqCapstoneCode?: string;
  reqCapstoneLevel?: number;
  curCapstoneLevel?: number;
  reqB10Level: number;
  curB10Level: number;
  reqTotalUndergroundLevel: number;
  curTotalUndergroundLevel: number;
  eraCostMult: number;
  ascendRewardCores: number;
  critChancePct: number;
  relics: RelicNodeState[];
}

export interface TokenAirdropState {
  lifetimeTokens: number;
  tokensPerCrate: number;
  pendingTokens: number;
  claimableCrates: number;
  claimedToday: number;
  maxDailyCrates: number;
  pointsPerCrate: number;
  nextCratePct: number;
  ready: boolean;
}

export interface CoreOverdriveState {
  rank: number;
  maxRank: number;
  unlocked: boolean;
  unlockHint: string;
  nextCost: number | null;
  yieldBonusPct: number;
  prosperityBonus: number;
  badgeTitle: string;
}

export interface PracticeLeaderboardRow {
  rank: number;
  userId: number | string;
  name: string;
  score: number;
  self?: boolean;
}

export interface StreakState {
  current: number;
  best: number;
  totalCheckins: number;
  lastDay: string;
  monthlyMedals: number;
  nextMilestoneDay: number;
}

export interface SeasonRewardState {
  level: number;
  points: number;
  tickets: number;
  invites: number;
  starCores: number;
  summary: string;
  unlocked: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface SeasonPassState {
  monthKey: string;
  xp: number;
  level: number;
  maxLevel: number;
  xpPerLevel: number;
  currentLevelXp: number;
  completedSeasons: number;
  claimableCount: number;
  rewards: SeasonRewardState[];
}

export interface ExpeditionCatalogItem {
  id: string;
  name: string;
  durationSec: number;
  durationLabel: string;
  effectiveDurationSec: number;
  points: number;
  effectivePoints: number;
  seasonXp: number;
  tickets: number;
  invites: number;
  starCores: number;
  shardChance: number;
  ticketChance: number;
  grantChip: boolean;
  summary: string;
  flavor: string;
}

export interface ActiveExpeditionState {
  id: string;
  missionId: string;
  missionName: string;
  crewId: string;
  crewName: string;
  startedAt: number;
  endsAt: number;
  remainingSec: number;
  ready: boolean;
}

export interface ExpeditionsState {
  maxSlots: number;
  active: ActiveExpeditionState[];
  readyCount: number;
  catalog: ExpeditionCatalogItem[];
}

export interface AchievementItemState {
  id: string;
  category: string;
  name: string;
  desc: string;
  metric: string;
  target: number;
  points: number;
  tickets: number;
  starCores: number;
  progress: number;
  rawProgress: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface AchievementsState {
  list: AchievementItemState[];
  claimedCount: number;
  totalCount: number;
  claimableCount: number;
}

export interface AiVipDef {
  id: string;
  name: string;
  title: string;
  spriteIndex: number;
  accentColor: string;
  quote: string;
  bondQuote: string;
  favDrink: string;
  advisorTitle: string;
  advisorPassive: string;
  rewardPoints: number;
  rewardSummary: string;
}

export interface AiVipState extends AiVipDef {
  metCount: number;
  met: boolean;
  affinityXp: number;
  affinityLevel: number;
  nextAffinityXp: number;
  canSignAdvisor: boolean;
  isAdvisor: boolean;
}

export interface ChipSetResonanceState {
  id: ChipSetId;
  name: string;
  equippedCount: number;
  tier2Active: boolean;
  tier4Active: boolean;
  bonusSummary: string;
}

export interface CrewSynergyState {
  id: string;
  name: string;
  crewIds: [string, string];
  crewNames: [string, string];
  bonusPct: number;
  desc: string;
  banter: [string, string];
  activeFloor: UndergroundFloorId | "";
  active: boolean;
}

export interface FeverState {
  active: boolean;
  until: number;
  remainingSec: number;
  multiplier: number;
  drillPending?: boolean;
  drillExpiresAt?: number;
  stressTestsToday: number;
  maxDailyStressTests: number;
  freeAvailable: boolean;
  nextCost: number | null;
}

export interface AlchemyPillDef {
  id: string;
  name: string;
  rarity: Rarity;
  summary: string;
  flavor: string;
  hint?: string;
}

export interface AlchemyPillState extends AlchemyPillDef {
  discovered: boolean;
  count: number;
}

export interface AlchemyState {
  brewsToday: number;
  maxDailyBrews: number;
  freeAvailable: boolean;
  nextCost: number;
  activeBuffUntil: number;
  activeBuffPct: number;
  discoveredCount: number;
  totalRecipes: number;
  codexBonusPct: number;
  masterBonusActive?: boolean;
  triedCombos?: Record<string, string>;
  recipes: AlchemyPillState[];
}

export interface WeeklyWonderTierState {
  tier: number;
  target: number;
  minContrib: number;
  rewardSummary: string;
  reached: boolean;
  contribMet: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface WeeklyWonderState {
  weekKey: string;
  progress: number;
  myContributed: number;
  contributesToday: number;
  maxDailyContributes: number;
  contributeCost: number;
  globalYieldPct: number;
  tiers: WeeklyWonderTierState[];
}

export interface SocialVisitState {
  helpsToday: number;
  maxDailyHelps: number;
  helpedTargetsToday: string[];
  recentLogs: string[];
}

export interface NeighborBunkerSnapshot {
  targetUserId: string;
  name: string;
  era: number;
  eraTitle: string;
  prosperity: number;
  deepestCode: string;
  hourlyYield: number;
  advisorVipId: string;
  helpedToday: boolean;
  helpsRemainingToday: number;
  floors: BunkerFloorState[];
  crew: CrewMemberState[];
  vips: AiVipState[];
}

export type GachaRollCount = 1 | 10 | 50 | 100;

export interface GachaRewardItem {
  kind: "crew" | "shard" | "chip" | "invite" | "points";
  id: string;
  name: string;
  rarity: Rarity;
  detail: string;
  isNew?: boolean;
  count?: number;
}

export interface GachaRollSummary {
  totalCount: number;
  ssrCount: number;
  srCount: number;
  rCount: number;
  newCount: number;
}

export interface GachaState {
  tickets: number;
  singleCost: number;
  tenCost: number;
  fiftyCost?: number;
  hundredCost?: number;
  totalRolls: number;
  pitySr: number;
  pitySrCap?: number;
  pitySsr: number;
  pitySsrCap?: number;
}

export interface BunkerRulesConfig {
  bossPokeHits: number;
  practicePassScore: number;
  stressMaxScore: number;
  vipMaxBatchInvite: number;
  siteMilestoneB5Points: number;
  siteMilestoneB10Points: number;
  siteMilestoneAscendPoints: number;
  siteMilestoneAlchemyPoints: number;
}

export interface OverclockState {
  personalTokens: number;
  tierIndex: number;
  badgeTitle: string;
  multiplier: number;
  chipBonus: number;
  totalMultiplier: number;
  nextTierTokens: number | null;
  nextBadgeTitle: string | null;
  progressPct: number;
}

export interface StationMilestoneState {
  id: string;
  label: string;
  targetTokens: number;
  minProsperity: number;
  rewardSummary: string;
  reached: boolean;
  prosperityMet: boolean;
  claimable: boolean;
  claimed: boolean;
}

export interface CodexSummary {
  crewCollected: number;
  crewTotal: number;
  chipsCollected: number;
  chipsTotal: number;
  vipsMet: number;
  vipsTotal: number;
  permanentBonusPct: number;
  achievementBonusPct?: number;
  medalBonusPct?: number;
  starCoreBonusPct?: number;
}

export interface BunkerLeaderboardRow {
  rank: number;
  userId: number | string;
  name: string;
  deepestCode: string;
  totalLevel: number;
  prosperity: number;
  era?: number;
  coreOverdriveRank?: number;
  self?: boolean;
}

export interface BunkerOverview {
  floors: BunkerFloorState[];
  unlockedCount: number;
  totalFloors: number;
  totalLevel: number;
  deepestCode: string;
  prosperity: number;
  baseHourlyYield: number;
  preOverclockHourlyYield?: number;
  hourlyYield: number;
  rawBonusPct?: number;
  effectiveBonusPct?: number;
  offlineCapHours: number;
  pendingCollect: number;
  vipInvites: number;
  activeVipBuffUntil: number;
  activeVipBuffPct: number;
  overclockChipBonus: number;
  overclock?: OverclockState;
  tokenAirdrop?: TokenAirdropState;
  coreOverdrive?: CoreOverdriveState;
  activeModels?: ActiveModelCoder[];
  modelHubBonusPct?: number;
  economyVersion?: number;
  rules?: BunkerRulesConfig;
  crew: CrewMemberState[];
  chips: ChipOwnedState[];
  tech: TechNodeState[];
  vips: AiVipState[];
  gacha: GachaState;
  codex: CodexSummary;
  claimedMilestones: string[];
  leaderboard: BunkerLeaderboardRow[];
  prestige: PrestigeState;
  streak: StreakState;
  season: SeasonPassState;
  expeditions: ExpeditionsState;
  achievements: AchievementsState;
  advisorVipId: string;
  vipGiftCost: number;
  vipGiftsToday: number;
  maxDailyVipGifts: number;
  fever: FeverState;
  chipSets: ChipSetResonanceState[];
  synergies: CrewSynergyState[];
  alchemy: AlchemyState;
  wonder: WeeklyWonderState;
  social: SocialVisitState;
  nightOwlActive: boolean;
}

export interface QuestItem {
  key: string;
  label: string;
  description: string;
  rewardPoints: number;
  done: boolean;
}

export interface BunkerPlayer {
  rank: number;
  userId?: number | string;
  name: string;
  tokens: number;
  requests: number;
  title: string;
  self: boolean;
}

export interface BrandRuntimeConfig {
  emblem: string;
  title: string;
  pointsLabel: string;
}

export interface BunkerRankingSnapshot {
  period: RankingPeriod;
  source: GatewayMode;
  live: boolean;
  totalTokens: number;
  personalTokens: number;
  personalTopModel?: string;
  favoriteVipId?: string;
  favoriteModelFamily?: string;
  activeUsers: number;
  top10ThresholdTokens: number;
  generatedAt: string;
  players: BunkerPlayer[];
}

export interface GatewayCapabilities {
  contractVersion: string;
  mode: GatewayMode;
  live: boolean;
  apiBase: string;
  siteName?: string;
  isSubsite?: boolean;
  features: {
    ranking: boolean;
    currentUser: boolean;
    points: boolean;
    engagement: boolean;
    bunker: boolean;
    lottery: boolean;
  };
}

export type StarshipDeckId =
  | "warp_core"
  | "observatory"
  | "bridge"
  | "cargo_bay"
  | "hydroponics"
  | "hangar";

export type StarshipSystemId = "thruster_tuning" | "bridge_matrix" | "cargo_expansion";
export type StarshipRouteId = "moon_relay" | "mars_corridor" | "nebula_frontier";

export interface StarshipDeckDef {
  id: StarshipDeckId;
  code: string;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  section: "upper" | "lower";
  bayIndex: number;
  artBase: string;
  unlockCost: number;
  baseUpgrade: number;
  yieldPerLevel: number;
  maxLevel: number;
  effectTag: string;
  effectTagEn: string;
}

export interface StarshipDeckState extends StarshipDeckDef {
  unlocked: boolean;
  level: number;
  nextUpgradeCost: number | null;
  effectiveYield: number;
}

export interface StarshipSystemDef {
  id: StarshipSystemId;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  effectTag: string;
  effectEn: string;
}

export interface StarshipSystemState extends StarshipSystemDef {
  level: number;
  nextCost: number | null;
}

export interface StarshipSeatDef {
  index: number;
  id: "captain" | "navigator" | "engineer" | "comms" | "quartermaster" | "botanist";
  role: string;
  roleEn: string;
  deckId: StarshipDeckId;
  bonusLabel: string;
  bonusEn: string;
}

export interface StarshipSeatState extends StarshipSeatDef {
  vipId: string;
  vipName: string;
  vipTitle: string;
  accentColor: string;
  met: boolean;
  affinity: number;
  affinityTier: number;
  effectText: string;
}

export interface StarshipRouteDef {
  id: StarshipRouteId;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  durationSec: number;
  baseStarDust: number;
  basePoints: number;
  ticketChance: number;
  shardChance: number;
  starCoreChance: number;
  requiredDeckId: StarshipDeckId;
  requiredSeats: number;
}

export interface StarshipRouteState extends StarshipRouteDef {
  effectiveDurationSec: number;
  effectiveStarDust: number;
  effectivePoints: number;
  unlocked: boolean;
  lockReason?: string;
}

export interface StarshipActiveVoyage {
  id: string;
  routeId: StarshipRouteId;
  routeName: string;
  startedAt: number;
  endsAt: number;
  remainingSec: number;
  progressPct: number;
  ready: boolean;
}

export interface StarshipState {
  launched: boolean;
  canLaunch: boolean;
  launchCost: number;
  starterStarDust?: number;
  reqUnderground: number;
  curUnderground: number;
  unlockHint: string;
  starDust: number;
  totalStarDustEarned?: number;
  decks: StarshipDeckState[];
  systems: StarshipSystemState[];
  unlockedDeckCount: number;
  totalDecks: number;
  totalDeckLevel: number;
  seats: StarshipSeatState[];
  seatedCount: number;
  fullCrewSynergyActive: boolean;
  bunkerSynergyBonusPct: number;
  stationSynergyBonusPct?: number;
  baseHourlyYield: number;
  hourlyYield: number;
  bonusPct: number;
  offlineCapHours: number;
  pendingCollect: number;
  routes: StarshipRouteState[];
  activeVoyage: StarshipActiveVoyage | null;
  voyagesCompleted: number;
  totalStarshipPoints: number;
}

export type StationModuleId =
  | "docking_port"
  | "solar_ring"
  | "quantum_relay"
  | "wafer_foundry"
  | "trade_exchange"
  | "command_ring";

export type StationOrderId = "refine_compute" | "extract_stardust" | "starport_supply" | "core_purify";
export type StationResearchId = "orbital_battery" | "cross_resonance" | "logistics_ai" | "colony_survey";

export interface StationModuleDef {
  id: StationModuleId;
  code: string;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  section: "upper" | "lower";
  bayIndex: number;
  artFile: string;
  unlockCost: number;
  baseUpgrade: number;
  yieldPerLevel: number;
  maxLevel: number;
  effectTag: string;
  effectTagEn: string;
}

export interface StationModuleState extends StationModuleDef {
  unlocked: boolean;
  level: number;
  nextUpgradeCost: number | null;
  effectiveYield: number;
}

export interface StationOrderDef {
  id: StationOrderId;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  costPoints?: number;
  costStarDust?: number;
  costOrbitAlloy?: number;
  rewardOrbitAlloy?: number;
  rewardTickets?: number;
  rewardShards?: number;
  rewardStarCores?: number;
  limitPeriod: "daily" | "weekly";
  maxRuns: number;
  requiredModuleId: StationModuleId;
}

export interface StationOrderState extends StationOrderDef {
  effectiveRewardOrbitAlloy: number;
  runsUsed: number;
  remainingRuns: number;
  unlocked: boolean;
  canRun: boolean;
  lockReason?: string;
}

export interface StationResearchDef {
  id: StationResearchId;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  effectTag: string;
  effectEn: string;
}

export interface StationResearchState extends StationResearchDef {
  level: number;
  nextCost: number | null;
}

export interface StationState {
  launched: boolean;
  canLaunch: boolean;
  launchPointsCost: number;
  launchStarDustCost: number;
  reqStarshipTotalLevel: number;
  reqStarshipUnlocked: number;
  curStarshipTotalLevel: number;
  curStarshipUnlocked: number;
  unlockHint: string;
  orbitAlloy: number;
  totalOrbitAlloyEarned: number;
  modules: StationModuleState[];
  unlockedModuleCount: number;
  totalModules: number;
  totalModuleLevel: number;
  orders: StationOrderState[];
  ordersCompleted: number;
  research: StationResearchState[];
  fleetDockingBonusPct: number;
  bunkerSynergyBonusPct: number;
  starshipSynergyPct: number;
  offlineBonusHours: number;
  colonyReadinessPct: number;
  baseHourlyYield: number;
  hourlyYield: number;
  bonusPct: number;
  offlineCapHours: number;
  pendingCollect: number;
}

export type ColonyOutpostId =
  | "helium_extractor"
  | "bio_dome"
  | "geo_reactor"
  | "atmo_tower"
  | "xenolab"
  | "space_elevator";

export type ColonyDirectiveId = "magnetosphere" | "cryo_pipeline" | "deep_biosphere" | "gaia_archive";
export type ColonyShipmentId = "orbital_alloy_drop" | "helium_dividend" | "gaia_singularity";

export interface ColonyStageDef {
  stage: number;
  minPct: number;
  name: string;
  nameEn: string;
  globalYieldPct: number;
  globalOfflineHours: number;
  artFile: string;
}

export interface ColonyOutpostDef {
  id: ColonyOutpostId;
  code: string;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  section: "upper" | "lower";
  bayIndex: number;
  artFile: string;
  unlockCost: number;
  baseUpgrade: number;
  yieldPerLevel: number;
  maxLevel: number;
  effectTag: string;
  effectTagEn: string;
}

export interface ColonyOutpostState extends ColonyOutpostDef {
  unlocked: boolean;
  level: number;
  nextUpgradeCost: number | null;
  effectiveYield: number;
}

export interface ColonyDirectiveDef {
  id: ColonyDirectiveId;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
  maxLevel: number;
  baseCost: number;
  costMult: number;
  effectTag: string;
  effectEn: string;
}

export interface ColonyDirectiveState extends ColonyDirectiveDef {
  level: number;
  nextCost: number | null;
}

export interface ColonyShipmentDef {
  id: ColonyShipmentId;
  name: string;
  nameEn: string;
  subtitle: string;
  subtitleEn: string;
  costOrbitAlloy?: number;
  costHelium3?: number;
  rewardHelium3?: number;
  rewardPoints?: number;
  rewardStarDust?: number;
  rewardTickets?: number;
  rewardShards?: number;
  rewardStarCores?: number;
  limitPeriod: "daily" | "weekly";
  maxRuns: number;
  requiredOutpostId: ColonyOutpostId;
}

export interface ColonyShipmentState extends ColonyShipmentDef {
  effectiveRewardHelium3: number;
  effectiveRewardPoints: number;
  effectiveRewardStarDust: number;
  runsUsed: number;
  remainingRuns: number;
  unlocked: boolean;
  canRun: boolean;
  lockReason?: string;
}

export interface ColonyState {
  launched: boolean;
  canLaunch: boolean;
  launchStarDustCost: number;
  launchOrbitAlloyCost: number;
  reqStationTotalLevel: number;
  reqStationUnlocked: number;
  reqColonySurveyLevel: number;
  curStationTotalLevel: number;
  curStationUnlocked: number;
  curColonySurveyLevel: number;
  unlockHint: string;
  helium3: number;
  totalHelium3Earned: number;
  terraformingPct: number;
  ecoStage: number;
  ecoStageName: string;
  ecoStageNameEn: string;
  ecoStageArtFile: string;
  ecoGlobalYieldPct: number;
  ecoGlobalOfflineHours: number;
  nextStagePct: number | null;
  nextStageName?: string;
  nextStageNameEn?: string;
  outposts: ColonyOutpostState[];
  unlockedOutpostCount: number;
  totalOutposts: number;
  totalOutpostLevel: number;
  directives: ColonyDirectiveState[];
  shipments: ColonyShipmentState[];
  shipmentsCompleted: number;
  stationSupplyBonusPct: number;
  bunkerSynergyPct: number;
  starshipSynergyPct: number;
  stationSynergyPct: number;
  offlineBonusHours: number;
  baseHourlyYield: number;
  hourlyYield: number;
  bonusPct: number;
  offlineCapHours: number;
  pendingCollect: number;
}

export interface BunkerAppData {
  day: string;
  weekKey: string;
  points: number;
  pointsLabel: string;
  sitePoints?: number | null;
  siteCheckedIn?: boolean | null;
  myPracticeBest?: number;
  myPracticeWeekBest?: number;
  practiceLeaderboard?: PracticeLeaderboardRow[];
  quests: QuestItem[];
  completedQuestCount: number;
  totalQuestCount: number;
  kudosGivenToday: boolean;
  stationKudos: Record<string, number>;
  eventsHandledToday: number;
  maxDailyEvents: number;
  bunker: BunkerOverview;
  starship?: StarshipState;
  station?: StationState;
  colony?: ColonyState;
}
