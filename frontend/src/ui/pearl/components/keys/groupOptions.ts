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
  isActivity?: boolean
  isSelfOperated?: boolean
  selfOperatedFundingMode?: string
}

export const ACTIVITY_PLATFORM_KEY = 'activity'

export function isActivityGroup(group: Pick<KeyGroupOption, 'isActivity'>): boolean {
  return Boolean(group.isActivity)
}

export function availablePlatforms(groups: readonly KeyGroupOption[]) {
  const platforms = new Map<string, ReturnType<typeof platformMeta> & { count: number }>()
  let activityCount = 0
  for (const group of groups) {
    if (isActivityGroup(group)) activityCount++
    const meta = platformMeta(group.platform)
    const entry = platforms.get(meta.key)
    if (entry) entry.count++
    else platforms.set(meta.key, { ...meta, count: 1 })
  }
  const result = [...platforms.values()]
  if (activityCount > 0) {
    result.unshift({ key: ACTIVITY_PLATFORM_KEY, label: '活动平台', color: '#d97706', iconPlatform: 'openai', count: activityCount })
  }
  return result
}

export function groupsForPlatform(groups: readonly KeyGroupOption[], platform: string | null, search = '') {
  if (!platform) return []
  const query = search.trim().toLocaleLowerCase()
  if (platform === ACTIVITY_PLATFORM_KEY) {
    return groups.filter(group => isActivityGroup(group) &&
      (!query || `${group.label} ${group.description || ''}`.toLocaleLowerCase().includes(query)))
  }
  return groups.filter(group => platformMeta(group.platform).key === platform &&
    (!query || `${group.label} ${group.description || ''}`.toLocaleLowerCase().includes(query)))
}

export function canSelectGroup(groups: readonly KeyGroupOption[], platform: string | null, id: number) {
  return groupsForPlatform(groups, platform).some(group => group.value === id)
}
