import { apiClient } from './client'
export interface PointsIdentity { transport: string; instance: string; subject: string }
export interface PointsAccount {
  accountId: string; balance: number; day: string; checkedIn: boolean; checkInPoints: number; checkInEnabled: boolean
  entries: { id: string; type: string; points: number; createdAt: string }[]; hasMore: boolean; limit: number; offset: number
}
export interface PointsPolicy {
  check_in_enabled: boolean
  check_in_points: number
  consumption_reward_enabled?: boolean
  consumption_points_per_usd?: number
}
export const getPoints = async (offset = 0) => (await apiClient.get<{ account: PointsAccount }>('/user/points', { params: { offset, limit: 10 } })).data.account
export const registerPoints = async () => (await apiClient.post<{ account: PointsAccount }>('/user/points', {})).data.account
export const checkinPoints = async () => (await apiClient.post<{ account: PointsAccount; awarded: boolean }>('/user/points/checkin', {})).data
export const getPointsBindings = async () => (await apiClient.get<{ bindings: PointsIdentity[] }>('/user/points-bindings')).data.bindings
export const createPointsBinding = async () => (await apiClient.post<{ code: string; expires_at: string }>('/user/points-bindings/code', {})).data
export const revokePointsBinding = async (identity: PointsIdentity) => (await apiClient.delete<{ bindings: PointsIdentity[] }>('/user/points-bindings', { data: identity })).data.bindings
export const getPointsPolicy = async () => (await apiClient.get<PointsPolicy>('/admin/settings/points')).data
export const savePointsPolicy = async (policy: PointsPolicy) => (await apiClient.put<PointsPolicy>('/admin/settings/points', policy)).data
