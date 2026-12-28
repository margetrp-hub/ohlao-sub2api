import type { GroupPlatform, GroupRecentRateChange, SubscriptionType } from '@/types'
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
  imageRateIndependent?: boolean
  imageRateMultiplier?: number
  videoRateIndependent?: boolean
  videoRateMultiplier?: number
  subscriptionType: SubscriptionType
  isActivity?: boolean
  isSelfOperated?: boolean
  selfOperatedFundingMode?: string
  recentRateChange?: GroupRecentRateChange | null
  isNew?: boolean
}

export const ACTIVITY_PLATFORM_KEY = 'activity'
export const DOMESTIC_PLATFORM_KEY = 'domestic'
export const DOMESTIC_PLATFORMS = new Set<string>(['deepseek', 'kimi', 'zhipu', 'minimax'])

export function isActivityGroup(group: Pick<KeyGroupOption, 'isActivity'>): boolean {
  return Boolean(group.isActivity)
}

export function isDomesticPlatform(platform?: string | null): boolean {
  return DOMESTIC_PLATFORMS.has(platformMeta(platform).key)
}

export function resolvePlatformCategory(platform?: string | null): string {
  const key = platformMeta(platform).key
  return DOMESTIC_PLATFORMS.has(key) ? DOMESTIC_PLATFORM_KEY : key
}

export function availablePlatforms(groups: readonly KeyGroupOption[]) {
  const platforms = new Map<string, ReturnType<typeof platformMeta> & { count: number }>()
  let activityCount = 0
  let domesticCount = 0
  for (const group of groups) {
    if (isActivityGroup(group)) activityCount++
    const meta = platformMeta(group.platform)
    if (DOMESTIC_PLATFORMS.has(meta.key)) {
      domesticCount++
      continue
    }
    const entry = platforms.get(meta.key)
    if (entry) entry.count++
    else platforms.set(meta.key, { ...meta, count: 1 })
  }
  const result = [...platforms.values()]
  if (activityCount > 0) {
    result.unshift({ key: ACTIVITY_PLATFORM_KEY, label: '活动平台', color: '#d97706', iconPlatform: 'openai', count: activityCount })
  }
  if (domesticCount > 0) {
    result.push({ key: DOMESTIC_PLATFORM_KEY, label: '国产模型', color: '#c0545a', iconPlatform: 'deepseek', count: domesticCount })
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
  if (platform === DOMESTIC_PLATFORM_KEY) {
    return groups.filter(group => isDomesticPlatform(group.platform) &&
      (!query || `${group.label} ${group.description || ''} ${platformMeta(group.platform).label} ${group.platform}`.toLocaleLowerCase().includes(query)))
  }
  return groups.filter(group => platformMeta(group.platform).key === platform &&
    (!query || `${group.label} ${group.description || ''}`.toLocaleLowerCase().includes(query)))
}

export function canSelectGroup(groups: readonly KeyGroupOption[], platform: string | null, id: number) {
  return groupsForPlatform(groups, platform).some(group => group.value === id)
}

export function canUseAsFallbackGroup(groups: readonly KeyGroupOption[], primaryId: number | null, fallbackId: number) {
  if (!primaryId || fallbackId === primaryId) return false
  const primary = groups.find(group => group.value === primaryId)
  const fallback = groups.find(group => group.value === fallbackId)
  if (!primary || !fallback) return false
  return platformMeta(primary.platform).key === platformMeta(fallback.platform).key
}
