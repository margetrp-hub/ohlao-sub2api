import { apiRequest } from '../transport'

export interface PointsIdentity {
  transport: string
  instance: string
  subject: string
}

export interface PointsAccount {
  accountId: string
  balance: number
  day: string
  checkedIn: boolean
  checkInPoints: number
  checkInEnabled: boolean
  entries: Array<{ id: string; type: string; points: number; createdAt: string }>
  hasMore: boolean
  limit: number
  offset: number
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

export const pointsDomain = {
  async getPoints(offset = 0, signal?: AbortSignal): Promise<PointsAccount> {
    const res = await apiRequest<{ account: PointsAccount }>('/user/points', {
      params: { offset, limit: 10 },
      signal,
    })
    return res.account
  },
  async registerPoints(): Promise<PointsAccount> {
    const res = await apiRequest<{ account: PointsAccount }>('/user/points', { method: 'POST', body: {} })
    return res.account
  },
  checkinPoints(): Promise<{ account: PointsAccount; awarded: boolean }> {
    return apiRequest<{ account: PointsAccount; awarded: boolean }>('/user/points/checkin', {
      method: 'POST',
      body: {},
    })
  },
  getRedeemCatalog(signal?: AbortSignal): Promise<PointsRedeemCatalog> {
    return apiRequest<PointsRedeemCatalog>('/user/points/redeem-items', { signal })
  },
  redeemItem(itemId: string): Promise<PointsRedeemResult> {
    return apiRequest<PointsRedeemResult>('/user/points/redeem', {
      method: 'POST',
      body: { item_id: itemId },
    })
  },
  async getBindings(signal?: AbortSignal): Promise<PointsIdentity[]> {
    const res = await apiRequest<{ bindings: PointsIdentity[] }>('/user/points-bindings', { signal })
    return res.bindings || []
  },
  createBindingCode(): Promise<{ code: string; expires_at: string }> {
    return apiRequest<{ code: string; expires_at: string }>('/user/points-bindings/code', {
      method: 'POST',
      body: {},
    })
  },
  async revokeBinding(identity: PointsIdentity): Promise<PointsIdentity[]> {
    const res = await apiRequest<{ bindings: PointsIdentity[] }>('/user/points-bindings', {
      method: 'DELETE',
      body: identity,
    })
    return res.bindings || []
  },
}
