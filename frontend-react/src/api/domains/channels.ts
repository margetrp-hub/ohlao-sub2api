import { apiRequest, extractList } from '../transport'
import type { UserAvailableChannel, UserGroupItem } from '../contracts/channels'

export const channelsDomain = {
  async getAvailable(signal?: AbortSignal): Promise<UserAvailableChannel[]> {
    return extractList<UserAvailableChannel>(await apiRequest<unknown>('/channels/available', { signal }))
  },
  async getAvailableGroups(signal?: AbortSignal): Promise<UserGroupItem[]> {
    return extractList<UserGroupItem>(await apiRequest<unknown>('/groups/available', { signal }))
  },
  async getUserGroupRates(signal?: AbortSignal): Promise<Record<number, number>> {
    const res = await apiRequest<Record<number, number> | null>('/groups/rates', { signal })
    return res ?? {}
  },
}
