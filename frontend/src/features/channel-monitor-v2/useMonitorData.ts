import { computed, onBeforeUnmount, onMounted, ref, watch, type InjectionKey, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { createVisiblePolling } from '@/utils/visiblePolling'
import * as api from '@/api/channelMonitorV2'
import type { MonitorDimensions, MonitorFilter, MonitorMatrixGroupBy, MonitorMatrixResponse, MonitorRange, MonitorSnapshot } from '@/api/channelMonitorV2'

export const monitorDataKey: InjectionKey<ReturnType<typeof useMonitorData>> = Symbol('channel-monitor-data')

/** Owned by the monitor route; cards and matrix share one live snapshot and request lifecycle. */
export function useMonitorData(enabled: Ref<boolean>, viewMode: Ref<'cards' | 'matrix'> = ref('matrix')) {
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()
  const auth = useAuthStore()
  const app = useAppStore()
  const csv = (value: unknown) => typeof value === 'string' ? value.split(',').filter(Boolean) : []
  const ranges: MonitorRange[] = ['90m', '24h', '7d', '30d']
  const groupings: MonitorMatrixGroupBy[] = ['platform', 'platform_group', 'platform_model', 'platform_group_model']
  const filter = ref<MonitorFilter>({
    range: ranges.includes(route.query.range as MonitorRange) ? route.query.range as MonitorRange : '90m',
    platforms: csv(route.query.platform),
    groupIds: csv(route.query.group).map(Number).filter(id => Number.isInteger(id) && id > 0),
    models: csv(route.query.model),
  })
  const groupBy = ref<MonitorMatrixGroupBy>(groupings.includes(route.query.group_by as MonitorMatrixGroupBy) ? route.query.group_by as MonitorMatrixGroupBy : 'platform_group')
  const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
  const dimensionsRange = ref<MonitorRange | null>(null)
  const snapshot = ref<MonitorSnapshot | null>(null)
  const matrix = ref<MonitorMatrixResponse | null>(null)
  const loadedRange = ref(filter.value.range)
  const loading = ref(false)
  const refreshing = ref(false)
  const loadError = ref(false)
  const lastCheckedAt = ref(Date.now())
  let controller: AbortController | null = null
  let sequence = 0
  let filterDirty = false
  let filterTimer: ReturnType<typeof setTimeout> | undefined
  let loadedMatrixKey = ''

  const hasDimensionFilter = computed(() => filter.value.platforms.length + filter.value.groupIds.length + filter.value.models.length > 0)
  const selectedPlatforms = computed(() => new Set(filter.value.platforms))
  const platformOptions = computed(() => dimensions.value.platforms.map(item => ({ value: item.value, label: item.label })))
  const groupOptions = computed(() => dimensions.value.groups
    .filter(item => selectedPlatforms.value.size === 0 || !item.platform || selectedPlatforms.value.has(item.platform))
    .map(item => ({ value: String(item.id), label: item.platform ? `${item.platform} / ${item.name || `#${item.id}`}` : item.name || `#${item.id}` })))
  const modelOptions = computed(() => dimensions.value.models
    .filter(item => selectedPlatforms.value.size === 0 || !item.platform || selectedPlatforms.value.has(item.platform))
    .map(item => ({ value: item.value, label: item.platform && !item.label.includes(item.platform) ? `${item.platform} / ${item.label}` : item.label })))
  const selectedGroupIds = computed({
    get: () => filter.value.groupIds.map(String),
    set: (value: string[]) => { filter.value.groupIds = value.map(Number).filter(id => Number.isInteger(id) && id > 0) },
  })
  const bootstrapActive = computed(() => Boolean(snapshot.value?.coverage?.bootstrap?.active))
  const intervalMs = () => bootstrapActive.value ? 10_000 : Math.max(60, snapshot.value?.config?.refresh_interval_seconds || 300) * 1000
  const polling = createVisiblePolling({
    intervalMs,
    isStale: () => !refreshing.value && (filterDirty || Date.now() - lastCheckedAt.value >= intervalMs()),
    refresh: () => reload(true, false),
  })

  const apiMode = computed<api.MonitorApiMode>(() =>
    auth.isAuthenticated === false ? 'public' : Boolean(auth.isAdmin),
  )
  async function reload(silent = true, refreshDimensions = true) {
    clearTimeout(filterTimer)
    controller?.abort()
    const request = new AbortController()
    controller = request
    const id = ++sequence
    const mode = apiMode.value
    const needMatrix = viewMode.value === 'matrix'
    const requested: MonitorFilter = { ...filter.value, platforms: [...filter.value.platforms], groupIds: [...filter.value.groupIds], models: [...filter.value.models] }
    const targetMatrixKey = JSON.stringify([requested, groupBy.value, mode])
    refreshing.value = true
    if (!silent) loading.value = true
    lastCheckedAt.value = Date.now()
    try {
      const [nextDimensions, nextSnapshot, nextMatrix] = await Promise.all([
        refreshDimensions || dimensionsRange.value !== requested.range
          ? api.getDimensions({ range: requested.range, platforms: [], groupIds: [], models: [] }, mode, request.signal)
          : Promise.resolve(dimensions.value),
        api.getSnapshot(requested, mode, request.signal),
        needMatrix
          ? api.getMatrix(requested, groupBy.value, mode, request.signal)
          : Promise.resolve(matrix.value),
      ])
      if (id !== sequence) return
      dimensions.value = nextDimensions
      dimensionsRange.value = requested.range
      snapshot.value = nextSnapshot
      if (needMatrix) {
        matrix.value = nextMatrix
        loadedMatrixKey = targetMatrixKey
      }
      loadedRange.value = requested.range
      filterDirty = false
      loadError.value = false
    } catch (error) {
      if (id !== sequence || request.signal.aborted) return
      loadError.value = true
      app.showError(extractApiErrorMessage(error, t('channelMonitorV2.loadFailed')))
    } finally {
      if (id === sequence) {
        loading.value = false
        refreshing.value = false
        polling.stop()
        if (enabled.value) polling.start()
      }
    }
  }

  watch([groupOptions, modelOptions], ([groups, models]) => {
    if (dimensionsRange.value !== filter.value.range) return
    const allowedGroups = new Set(groups.map(group => Number(group.value)))
    const allowedModels = new Set(models.map(model => model.value))
    const nextGroups = filter.value.groupIds.filter(id => allowedGroups.has(id))
    const nextModels = filter.value.models.filter(model => allowedModels.has(model))
    if (nextGroups.length !== filter.value.groupIds.length) filter.value.groupIds = nextGroups
    if (nextModels.length !== filter.value.models.length) filter.value.models = nextModels
  })
  watch([filter, groupBy], () => {
    void router.replace({ query: {
      ...route.query, range: filter.value.range,
      platform: filter.value.platforms.join(',') || undefined,
      group: filter.value.groupIds.join(',') || undefined,
      model: filter.value.models.join(',') || undefined,
      group_by: groupBy.value,
    } })
    // A changed filter invalidates an in-flight response before the debounce expires.
    controller?.abort()
    sequence++
    filterDirty = true
    refreshing.value = false
    clearTimeout(filterTimer)
    filterTimer = setTimeout(() => { if (enabled.value && !document.hidden) void reload(true, false) }, 180)
  }, { deep: true })
  watch(enabled, active => {
    polling.stop()
    if (active) void reload(Boolean(snapshot.value))
    else { controller?.abort(); sequence++; refreshing.value = false; loading.value = false }
  })
  watch(viewMode, nextView => {
    if (!enabled.value || nextView !== 'matrix') return
    const currentKey = JSON.stringify([filter.value, groupBy.value, apiMode.value])
    if (!matrix.value || loadedMatrixKey !== currentKey) {
      void reload(Boolean(snapshot.value), false)
    }
  })
  watch(apiMode, () => {
    if (enabled.value) void reload(false, true)
  })
  onMounted(() => { if (enabled.value) void reload(false) })
  onBeforeUnmount(() => {
    sequence++
    controller?.abort()
    polling.stop()
    clearTimeout(filterTimer)
  })

  return { filter, groupBy, dimensions, snapshot, matrix, loadedRange, loading, refreshing, loadError,
    lastCheckedAt, hasDimensionFilter, platformOptions, groupOptions, modelOptions, selectedGroupIds, bootstrapActive, reload }
}
