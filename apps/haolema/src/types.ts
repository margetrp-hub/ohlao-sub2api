export type ThemeMode = "light" | "dark" | "pearl" | "ocean";
export type PaletteId =
  | "ios"
  | "google"
  | "glacier"
  | "liquid-glass"
  | "cobalt"
  | "bento"
  | "obsidian"
  | "black-gold"
  | "wasteland-industrial"
  | "neutral-black"
  | "nexus"
  | "pop"
  | "vermilion"
  | "mineral"
  | "jade"
  | "iris"
  | "dream-pink"
  | "powder-blue";
export type AppTab = "office" | "workstation" | "lottery";
export type RankingPeriod = "today" | "week" | "month";
export type HorseMode = "working" | "gaming" | "sleep" | "overdrive";

export type ScreenTheme =
  | "dashboard"
  | "api"
  | "moba"
  | "shooter"
  | "video"
  | "download"
  | "rank"
  | "card"
  | "afk"
  | "fishing";

export interface Player {
  rank: number;
  userId?: number | string;
  name: string;
  tokens: number;
  requests: number;
  state: string;
  mode: HorseMode;
  screen: ScreenTheme;
  title: string;
  self?: boolean;
}

export interface CurrentUserStatus {
  userId: number | string;
  name: string;
  rank: number | null;
  tokens: number;
  listed: boolean;
  inTop: boolean;
}

export interface RankingSnapshot {
  period: RankingPeriod;
  source: string;
  totalTokens: number;
  activeUsers: number;
  top10ThresholdTokens: number;
  generatedAt: string;
  players: Player[];
  currentUser: CurrentUserStatus | null;
}

export interface DailyQuestItem {
  key: string;
  label: string;
  description: string;
  rewardPoints: number;
  done: boolean;
}

export interface PracticeLeaderboardRow {
  rank: number;
  userId: number;
  name: string;
  score: number;
  self?: boolean;
}

export interface PointsRedeemItemConfig {
  id: string;
  label: string;
  detail: string;
  kind?: "balance" | "subscription_pass";
  cost_points: number;
  reward_usd: number;
  group_id?: number;
  group_name?: string;
  duration_hours?: number;
}

export interface GameEngagementView {
  day: string;
  weekKey: string;
  quests: DailyQuestItem[];
  completedQuestCount: number;
  totalQuestCount: number;
  myPracticeBest: number;
  myPracticeWeekBest: number;
  practiceLeaderboard: PracticeLeaderboardRow[];
  kudosGivenToday: boolean;
  kudosTargetUserId?: number | null;
  stationKudos: Record<string, number>;
  redeemEnabled: boolean;
  redeemAvailable: boolean;
  redeemDailyLimit: number;
  redeemTodayCount: number;
  redeemRemainingToday: number;
  redeemItems: PointsRedeemItemConfig[];
}

export interface QuestActionResponse {
  awardedPoints: number;
  alreadyDone: boolean;
  balance: number;
  targetKudos?: number;
  engagement?: GameEngagementView | null;
}

export interface PointsRedeemResponse {
  redeemId: string;
  itemId: string;
  label: string;
  kind?: "balance" | "subscription_pass";
  costPoints: number;
  rewardUsd: number;
  balanceDelta: number;
  groupId?: number;
  groupName?: string;
  durationHours?: number;
  grantedExpiresAt?: string;
  points: number;
  engagement?: GameEngagementView | null;
}

export interface LotteryWinnerBroadcast {
  id: string;
  playerName: string;
  rewardUsd: number;
  rewardPoints: number;
  prizeLabel: string;
  createdAt: string;
}

export interface PointsEntry {
  id: string;
  type: string;
  points: number;
  referenceKey: string;
  note: string;
  createdAt: string;
}

export interface PointsAccountData {
  accountId: string;
  balance: number;
  day: string;
  checkedIn: boolean;
  checkInPoints: number;
  checkInEnabled: boolean;
  consumptionRewardEnabled: boolean;
  consumptionPointsPerUsd: number;
  pendingConsumptionMicros: number;
  linked: boolean;
  entries: PointsEntry[];
  hasMore: boolean;
  needsActivation?: boolean;
}

export interface LotteryPrizePublic {
  id: string;
  label: string;
  detail: string;
  kind: "empty" | "balance" | "points" | "subscription_pass";
  value: number;
  groupId?: number;
  groupName?: string;
  durationHours?: number;
  probabilityPercent: number;
  dailyStock: number;
}

export interface LotteryDrawnPrize {
  id: string;
  label: string;
  detail: string;
  kind: "empty" | "balance" | "points" | "subscription_pass";
  value: number;
  groupId?: number;
  groupName?: string;
  durationHours?: number;
  grantedExpiresAt?: string;
  grantStatus: string;
}

export interface LotteryDrawRecord {
  id: string;
  userId: number;
  drawCount: number;
  costPoints: number;
  rewardUsd: number;
  rewardPoints: number;
  results: LotteryDrawnPrize[];
  day: string;
  createdAt: string;
}

export interface LotteryStateView {
  enabled: boolean;
  available: boolean;
  reason?: string;
  allowSubsiteUsers: boolean;
  points: number;
  accountId?: string;
  pendingMicros: number;
  costPoints: number;
  fiveDrawCostPoints: number;
  dailyLimit: number;
  todayDraws: number;
  remainingDraws: number;
  pityThreshold: number;
  missStreak: number;
  day: string;
  prizes: LotteryPrizePublic[];
  recentDraws: LotteryDrawRecord[];
}

export interface LotteryDrawResponse {
  drawId: string;
  drawCount: number;
  costPoints: number;
  rewardUsd: number;
  rewardPoints: number;
  results: LotteryDrawnPrize[];
  grantStatus: string;
  balanceDelta: number;
  state?: LotteryStateView | null;
}

export interface StationSlot {
  x: number;
  y: number;
  row: "back" | "front";
}
