import type { GroupPlatform, SubscriptionType } from '@/types'
import { platformMeta } from '../../lib/platforms'

export type KeyGroupOption = {
  value: number
  label: string
  description: string | null
  platform: GroupPlatform
  rate: number
  userRate: number | null
  peakRateEnabled: boolean
  peakStart: string
  peakEnd: string
  peakRateMultiplier: number
  subscriptionType: SubscriptionType
}

export function availablePlatforms(groups: readonly KeyGroupOption[]) {
  const platforms = new Map<string, ReturnType<typeof platformMeta> & { count: number }>()
  for (const group of groups) {
    const meta = platformMeta(group.platform)
    const entry = platforms.get(meta.key)
    if (entry) entry.count++
    else platforms.set(meta.key, { ...meta, count: 1 })
  }
  return [...platforms.values()]
}

export function groupsForPlatform(groups: readonly KeyGroupOption[], platform: string | null, search = '') {
  if (!platform) return []
  const query = search.trim().toLocaleLowerCase()
  return groups.filter(group => platformMeta(group.platform).key === platform &&
    (!query || `${group.label} ${group.description || ''}`.toLocaleLowerCase().includes(query)))
}

export function canSelectGroup(groups: readonly KeyGroupOption[], platform: string | null, id: number) {
  return groupsForPlatform(groups, platform).some(group => group.value === id)
}
