import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'
import { platformMeta } from '@/ui/pearl/lib/platforms'

/** Use the model's declared platform; mixed groups keep their original identity and prices. */
export function modelPlatformGroups(response: ModelPlazaResponse | null, query = '') {
  const platforms = new Map<string, { key: string; label: string; color: string; groups: ModelPlazaGroup[]; modelCount: number }>()
  const search = query.trim().toLowerCase()
  for (const group of response?.groups ?? []) {
    for (const model of group.models) {
      const platform = platformMeta(model.platform || group.platform)
      if (search && ![model.name, group.name, platform.label].some(value => value.toLowerCase().includes(search))) continue
      let entry = platforms.get(platform.key)
      if (!entry) {
        entry = { ...platform, groups: [], modelCount: 0 }
        platforms.set(platform.key, entry)
      }
      let platformGroup = entry.groups.find(item => item.id === group.id)
      if (!platformGroup) {
        platformGroup = { ...group, models: [] }
        entry.groups.push(platformGroup)
      }
      platformGroup.models.push(model)
    }
  }
  for (const entry of platforms.values()) entry.modelCount = new Set(entry.groups.flatMap(group => group.models.map(model => model.name))).size
  return [...platforms.values()].sort((a, b) => b.modelCount - a.modelCount || a.label.localeCompare(b.label))
}
