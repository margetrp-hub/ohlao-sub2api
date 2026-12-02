import { onScopeDispose, ref, shallowRef } from 'vue'
import { adminAPI } from '@/api/admin'

export type GroupUsage = Awaited<ReturnType<typeof adminAPI.groups.getUsageSummary>>[number]

export function useGroupUsageSummary() {
  const rows = shallowRef(new Map<number, GroupUsage>())
  const updatedAt = ref<Date>()
  const loading = ref(false)
  const failed = ref(false)
  let active = true
  onScopeDispose(() => { active = false })

  async function load() {
    if (!active || loading.value) return
    loading.value = true
    failed.value = false
    try {
      const items = await adminAPI.groups.getUsageSummary()
      if (!active) return
      rows.value = new Map(items.map(item => [item.group_id, item]))
      updatedAt.value = new Date()
    } catch {
      if (active) failed.value = true
    } finally {
      if (active) loading.value = false
    }
  }
  return { rows, updatedAt, loading, failed, load }
}
