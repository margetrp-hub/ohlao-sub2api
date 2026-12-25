import { computed, ref, toRefs, watch } from 'vue'
import { keysAPI, usageAPI } from '@/api'
import type { BatchApiKeyUsageStats } from '@/api/usage'
import type { ApiKey } from '@/types'
import { useTableLoader } from '@/composables/useTableLoader'

export function useKeyList() {
  const selectedIds = ref<number[]>([])
  const inspectedKeyId = ref<number | null>(null)
  const usageStats = ref<Record<string, BatchApiKeyUsageStats>>({})
  const usageLoading = ref(false)
  const usageFailed = ref(false)
  let usageSignal: AbortSignal | undefined
  async function loadUsage(ids: number[], signal?: AbortSignal) {
    usageSignal = signal
    usageStats.value = {}
    usageFailed.value = false
    usageLoading.value = ids.length > 0
    if (!ids.length) return
    try {
      const data = await usageAPI.getDashboardApiKeysUsage(ids, { signal })
      if (!signal?.aborted) usageStats.value = data.stats
    } catch {
      if (!signal?.aborted) usageFailed.value = true
    } finally {
      if (!signal?.aborted) usageLoading.value = false
    }
  }
  const initialParams = { search: '', status: '', group_id: '' as string | number, sort_by: 'created_at', sort_order: 'desc' as 'asc' | 'desc' }
  const list = useTableLoader<ApiKey, typeof initialParams>({
    initialParams, staleWhileRevalidate: true,
    async fetchFn(page, size, query, options) {
      const signal = options?.signal
      const result = await keysAPI.list(page, size, {
        search: query.search || undefined, status: query.status || undefined,
        group_id: query.group_id === '' ? undefined : query.group_id,
        sort_by: query.sort_by, sort_order: query.sort_order
      }, options)
      if (!signal?.aborted) void loadUsage(result.items.map(k => k.id), signal)
      return result
    }
  })
  const { search: filterSearch, status: filterStatus, group_id: filterGroupId } = toRefs(list.params)
  const hasFilters = computed(() => Boolean(filterSearch.value || filterStatus.value || filterGroupId.value !== ''))
  function handleSelectionChange(ids: Array<string | number>) {
    const visible = new Set(list.items.value.map(key => key.id))
    selectedIds.value = [...new Set(ids.map(Number))].filter(id => visible.has(id))
  }
  watch(list.items, rows => {
    handleSelectionChange(selectedIds.value)
    if (!rows.some(key => key.id === inspectedKeyId.value)) inspectedKeyId.value = null
  }, { flush: 'sync' })
  // SearchInput debounces the request, not the visible query or its allowed actions.
  watch([filterSearch, filterGroupId, filterStatus], () => {
    selectedIds.value = []
    inspectedKeyId.value = null
    list.pagination.page = 1
    list.invalidateScope()
  }, { flush: 'sync' })
  watch(list.ready, ready => {
    if (!ready) { usageStats.value = {}; usageLoading.value = false; usageFailed.value = false }
  }, { flush: 'sync' })
  const handleSort = (key: string, order: 'asc' | 'desc') => {
    selectedIds.value = []
    inspectedKeyId.value = null
    list.params.sort_by = key
    list.params.sort_order = order
    void list.reload()
  }
  const handlePageChange = (page: number) => {
    selectedIds.value = []
    inspectedKeyId.value = null
    list.handlePageChange(page)
  }
  const handlePageSizeChange = (size: number) => {
    selectedIds.value = []
    inspectedKeyId.value = null
    list.handlePageSizeChange(size)
  }
  const onGroupFilterChange = (value: string | number | boolean | null) => {
    filterGroupId.value = typeof value === 'number' || typeof value === 'string' ? value : ''
    void list.reload()
  }
  const onStatusFilterChange = (value: string | number | boolean | null) => {
    filterStatus.value = typeof value === 'string' ? value : ''
    void list.reload()
  }
  return {
    apiKeys: list.items, loading: list.loading, listReady: list.ready, loadError: list.failed,
    pagination: list.pagination, loadApiKeys: list.load, onFilterChange: list.reload,
    handlePageChange, handlePageSizeChange,
    filterSearch, filterStatus, filterGroupId, hasFilters, onGroupFilterChange, onStatusFilterChange, handleSort,
    selectedIds, inspectedKeyId, handleSelectionChange, usageStats, usageLoading, usageFailed,
    retryUsage: () => {
      if (!usageLoading.value && !list.loading.value && !usageSignal?.aborted)
        void loadUsage(list.items.value.map(k => k.id), usageSignal)
    }
  }
}
