export interface SubscriptionGroupInfo {
  id: number
  name: string
  description?: string | null
  platform: string
  rate_multiplier?: number
  daily_limit_usd?: number | null
  weekly_limit_usd?: number | null
  monthly_limit_usd?: number | null
  peak_rate_enabled?: boolean
  peak_start?: string
  peak_end?: string
  peak_rate_multiplier?: number
}

export interface UserSubscription {
  id: number
  user_id: number
  group_id: number
  starts_at: string
  expires_at: string | null
  status: 'active' | 'expired' | 'revoked' | string
  daily_usage_usd: number
  weekly_usage_usd: number
  monthly_usage_usd: number
  daily_window_start: string | null
  weekly_window_start: string | null
  monthly_window_start: string | null
  group?: SubscriptionGroupInfo | null
}

export type PointsRedeemKind = 'balance' | 'subscription_pass'

export interface PointsRedeemItem {
  id: string
  label: string
  detail: string
  kind?: PointsRedeemKind
  cost_points: number
  reward_usd: number
  group_id?: number
  group_name?: string
  duration_hours?: number
}

export interface PointsRedeemCatalog {
  redeemEnabled: boolean
  redeemAvailable: boolean
  redeemDailyLimit: number
  redeemTodayCount: number
  redeemRemainingToday: number
  balance: number
  items: PointsRedeemItem[]
}

export interface PointsRedeemResult {
  redeemId: string
  itemId: string
  label: string
  kind: PointsRedeemKind
  costPoints: number
  rewardUsd: number
  balanceDelta: number
  groupId?: number
  groupName?: string
  durationHours?: number
  grantedExpiresAt?: string
  points: number
}
