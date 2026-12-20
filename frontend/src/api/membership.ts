import { apiClient } from './client'
export interface MembershipTier { level: number; name: string; threshold: number; discount: number }
export interface UserMembership {
  currency: 'USD'
  total_consumption: number
  tier: MembershipTier
  next_tier: MembershipTier | null
  remaining: number
  progress: number
  tiers: MembershipTier[]
  history_complete: boolean
  history_from: string
  as_of: string
}
export async function getMembership(signal?: AbortSignal): Promise<UserMembership> {
  const { data } = await apiClient.get<UserMembership>('/user/membership', { signal })
  if (data.currency !== 'USD' || !Number.isFinite(data.total_consumption) || data.total_consumption < 0
    || !data.tier || !Number.isFinite(data.progress) || !Array.isArray(data.tiers)
    || (data.tiers.length !== 6 && data.tiers.length !== 1)) throw new Error('Invalid membership data')
  return data
}
export const getMembershipSettings = async () => (await apiClient.get<{ tiers: MembershipTier[] }>('/admin/settings/membership')).data.tiers
export const saveMembershipSettings = async (tiers: MembershipTier[]) => (await apiClient.put<{ tiers: MembershipTier[] }>('/admin/settings/membership', { tiers })).data.tiers
