import { apiClient } from './client'

export type LotteryPrizeKind = 'empty' | 'balance' | 'points' | 'subscription_pass'
export type PointsRedeemItemKind = 'balance' | 'subscription_pass'

export interface LotteryPrizeConfig {
  id: string
  label: string
  detail: string
  kind: LotteryPrizeKind
  value: number
  group_id?: number
  group_name?: string
  duration_hours?: number
  weight: number
  daily_stock: number
}

export interface PointsRedeemItemConfig {
  id: string
  label: string
  detail: string
  kind?: PointsRedeemItemKind
  cost_points: number
  reward_usd: number
  group_id?: number
  group_name?: string
  duration_hours?: number
}

export interface LotteryPolicy {
  enabled: boolean
  allow_subsite_users: boolean
  cost_points: number
  five_draw_cost_points: number
  daily_limit: number
  daily_budget_usd: number
  pity_threshold: number
  prizes: LotteryPrizeConfig[]
  redeem_enabled: boolean
  redeem_daily_limit: number
  redeem_items?: PointsRedeemItemConfig[]
}

export interface LotteryDrawnPrize {
  id: string
  label: string
  detail: string
  kind: LotteryPrizeKind
  value: number
  groupId?: number
  groupName?: string
  durationHours?: number
  grantedExpiresAt?: string
  grantStatus: string
}

export interface LotteryDrawRecord {
  id: string
  userId: number
  userEmail?: string
  subsiteId?: number | null
  drawCount: number
  costPoints: number
  rewardUsd: number
  rewardPoints: number
  results: LotteryDrawnPrize[]
  day: string
  createdAt: string
}

export interface LotteryDrawsAdminView {
  items: LotteryDrawRecord[]
  total: number
  today_day: string
  today_draw_count: number
  today_budget_usd: number
  daily_budget_usd: number
  remaining_budget_usd: number
  budget_usage_percent: number
  last_7d_draw_count: number
  last_7d_active_users: number
  last_7d_reward_usd: number
  last_7d_player_spend_usd: number
  last_7d_roi_multiple: number
}

export const getLotteryPolicy = async () =>
  (await apiClient.get<LotteryPolicy>('/admin/settings/lottery')).data

export const saveLotteryPolicy = async (policy: LotteryPolicy) =>
  (await apiClient.put<LotteryPolicy>('/admin/settings/lottery', policy)).data

export const listAdminLotteryDraws = async (limit = 15, offset = 0) =>
  (
    await apiClient.get<LotteryDrawsAdminView>('/admin/settings/lottery/draws', {
      params: { limit, offset },
    })
  ).data
