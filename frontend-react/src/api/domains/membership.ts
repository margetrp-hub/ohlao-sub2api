import { apiRequest } from '../transport'

export interface MembershipTier {
  level: number
  name: string
  threshold: number
  discount: number
}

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

export const membershipDomain = {
  async getMembership(signal?: AbortSignal): Promise<UserMembership> {
    const data = await apiRequest<UserMembership>('/user/membership', { signal })
    if (
      !data ||
      data.currency !== 'USD' ||
      !Number.isFinite(data.total_consumption) ||
      data.total_consumption < 0 ||
      !data.tier ||
      !Number.isFinite(data.progress) ||
      !Array.isArray(data.tiers) ||
      (data.tiers.length !== 6 && data.tiers.length !== 1)
    ) {
      throw new Error('Invalid membership data')
    }
    return data
  },
}
