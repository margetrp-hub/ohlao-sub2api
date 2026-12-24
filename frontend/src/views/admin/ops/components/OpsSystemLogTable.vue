<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ChevronDown, SlidersHorizontal } from '@lucide/vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import PearlLogSettings from '@/ui/pearl/components/ops/PearlLogSettings.vue'
import { opsAPI, type OpsRuntimeLogConfig, type OpsSystemLog, type OpsSystemLogSinkHealth } from '@/api/admin/ops'
import Pagination from '@/components/common/Pagination.vue'
import Select from '@/components/common/Select.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { useAppStore } from '@/stores'
import { extractApiErrorMessage } from '@/utils/apiError'

const appStore = useAppStore()
const { t } = useI18n()

// 与 DataTable 一致：< 768px 切换为卡片视图，避免宽表在移动端被截断。
const isDesktopViewport = useMediaQuery('(min-width: 768px)')

const props = withDefaults(defineProps<{
  platformFilter?: string
  refreshToken?: number
}>(), {
  platformFilter: '',
  refreshToken: 0
})

const loading = ref(false)
const logs = ref<OpsSystemLog[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)

const health = ref<OpsSystemLogSinkHealth>({
  queue_depth: 0,
  queue_capacity: 0,
  dropped_count: 0,
  write_failed_count: 0,
  written_count: 0,
  avg_write_delay_ms: 0
})

const runtimeLoading = ref(false)
const runtimeConfigLoaded = ref(false)
const runtimeSaving = ref(false)
const pendingLogConfirm = ref<'reset_runtime' | 'cleanup_logs' | null>(null)
const runtimeSettingsOpen = ref(false)
const runtimeSavedSnapshot = ref('')
const runtimeConfig = reactive<OpsRuntimeLogConfig>({
  level: 'info',
  persist_access_logs: false,
  enable_sampling: false,
  sampling_initial: 100,
  sampling_thereafter: 100,
  caller: true,
  stacktrace_level: 'error',
  retention_days: 30,
  request_retention_days: 90
})
const runtimeConfigDirty = computed(() => runtimeConfigLoaded.value && runtimeSavedSnapshot.value !== JSON.stringify(runtimeConfig))
const runtimeSettingsVisible = computed(() => runtimeSettingsOpen.value || runtimeConfigDirty.value || runtimeSaving.value)

const filters = reactive({
  time_range: '1h' as '5m' | '30m' | '1h' | '6h' | '24h' | '7d' | '30d',
  start_time: '',
  end_time: '',
  host: '',
  level: '',
  component: '',
  request_id: '',
  client_request_id: '',
  user_id: '',
  api_key_id: '',
  account_id: '',
  platform: '',
  model: '',
  q: ''
})

const timeRangeOptions = [
  { value: '5m', label: '5m' },
  { value: '30m', label: '30m' },
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' }
]

const filterLevelOptions = computed(() => [
  { value: '', label: t('admin.ops.systemLogs.all') },
  { value: 'debug', label: 'debug' },
  { value: 'info', label: 'info' },
  { value: 'warn', label: 'warn' },
  { value: 'error', label: 'error' }
])

const levelBadgeClass = (level: string) => {
  const v = String(level || '').toLowerCase()
  if (v === 'error' || v === 'fatal') return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
  if (v === 'warn' || v === 'warning') return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
  if (v === 'debug') return 'bg-[var(--surface-soft)] text-[var(--text)]'
  return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
}

const formatTime = (value: string) => {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString()
}

const getExtraString = (extra: Record<string, any> | undefined, key: string) => {
  if (!extra) return ''
  const v = extra[key]
  if (v == null) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  return ''
}

const formatSystemLogDetail = (row: OpsSystemLog) => {
  const parts: string[] = []
  const msg = String(row.message || '').trim()
  if (msg) parts.push(msg)

  const extra = row.extra || {}
  const statusCode = getExtraString(extra, 'status_code')
  const latencyMs = getExtraString(extra, 'latency_ms')
  const method = getExtraString(extra, 'method')
  const path = getExtraString(extra, 'path')
  const clientIP = getExtraString(extra, 'client_ip')
  const protocol = getExtraString(extra, 'protocol')

  const accessParts: string[] = []
  if (statusCode) accessParts.push(`status=${statusCode}`)
  if (latencyMs) accessParts.push(`latency_ms=${latencyMs}`)
  if (method) accessParts.push(`method=${method}`)
  if (path) accessParts.push(`path=${path}`)
  if (clientIP) accessParts.push(`ip=${clientIP}`)
  if (protocol) accessParts.push(`proto=${protocol}`)
  if (accessParts.length > 0) parts.push(accessParts.join(' '))

  const corrParts: string[] = []
  if (row.request_id) corrParts.push(`req=${row.request_id}`)
  if (row.client_request_id) corrParts.push(`client_req=${row.client_request_id}`)
  if (row.user_id != null) corrParts.push(`user=${row.user_id}`)
  if (row.api_key_id != null) corrParts.push(`key=${row.api_key_id}`)
  if (row.account_id != null) corrParts.push(`acc=${row.account_id}`)
  if (row.platform) corrParts.push(`platform=${row.platform}`)
  if (row.model) corrParts.push(`model=${row.model}`)
  if (corrParts.length > 0) parts.push(corrParts.join(' '))

  const errors = getExtraString(extra, 'errors')
  if (errors) parts.push(`errors=${errors}`)
  const err = getExtraString(extra, 'err') || getExtraString(extra, 'error')
  if (err) parts.push(`error=${err}`)

  // 用空格拼接，交给 CSS 自动换行，尽量“填满再换行”。
  return parts.join('  ')
}

const toRFC3339 = (value: string) => {
  if (!value) return undefined
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return undefined
  return d.toISOString()
}

const buildQuery = () => {
  const query: Record<string, any> = {
    page: page.value,
    page_size: pageSize.value,
    time_range: filters.time_range
  }

  if (filters.time_range === '30d') {
    query.time_range = '30d'
  }
  if (filters.start_time) query.start_time = toRFC3339(filters.start_time)
  if (filters.end_time) query.end_time = toRFC3339(filters.end_time)
  if (filters.host.trim()) query.host = filters.host.trim()
  if (filters.level.trim()) query.level = filters.level.trim()
  if (filters.component.trim()) query.component = filters.component.trim()
  if (filters.request_id.trim()) query.request_id = filters.request_id.trim()
  if (filters.client_request_id.trim()) query.client_request_id = filters.client_request_id.trim()
  if (filters.user_id.trim()) {
    const v = Number.parseInt(filters.user_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.user_id = v
  }
  if (filters.api_key_id.trim()) {
    const v = Number.parseInt(filters.api_key_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.api_key_id = v
  }
  if (filters.account_id.trim()) {
    const v = Number.parseInt(filters.account_id.trim(), 10)
    if (Number.isFinite(v) && v > 0) query.account_id = v
  }
  if (filters.platform.trim()) query.platform = filters.platform.trim()
  if (filters.model.trim()) query.model = filters.model.trim()
  if (filters.q.trim()) query.q = filters.q.trim()
  return query
}

const fetchLogs = async () => {
  loading.value = true
  try {
    const res = await opsAPI.listSystemLogs(buildQuery())
    logs.value = res.items || []
    total.value = res.total || 0
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to fetch logs', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.loadFailed'))
  } finally {
    loading.value = false
  }
}

const fetchHealth = async () => {
  try {
    health.value = await opsAPI.getSystemLogSinkHealth()
  } catch {
    // 忽略健康数据读取失败，不影响主流程。
  }
}

const loadRuntimeConfig = async () => {
  runtimeLoading.value = true
  runtimeConfigLoaded.value = false
  try {
    const cfg = await opsAPI.getRuntimeLogConfig()
    runtimeConfig.level = cfg.level
    runtimeConfig.persist_access_logs = cfg.persist_access_logs
    runtimeConfig.enable_sampling = cfg.enable_sampling
    runtimeConfig.sampling_initial = cfg.sampling_initial
    runtimeConfig.sampling_thereafter = cfg.sampling_thereafter
    runtimeConfig.caller = cfg.caller
    runtimeConfig.stacktrace_level = cfg.stacktrace_level
    runtimeConfig.retention_days = cfg.retention_days
    runtimeConfig.request_retention_days = cfg.request_retention_days ?? 90
    runtimeSavedSnapshot.value = JSON.stringify(runtimeConfig)
    runtimeConfigLoaded.value = true
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to load runtime log config', err)
    appStore.showError(t('admin.ops.systemLogs.runtimeConfigLoadFailed'))
  } finally {
    runtimeLoading.value = false
  }
}

const saveRuntimeConfig = async () => {
  if (!runtimeConfigLoaded.value || runtimeLoading.value) return
  if (!Number.isInteger(runtimeConfig.retention_days) || runtimeConfig.retention_days < 1 || runtimeConfig.retention_days > 3650 ||
      !Number.isInteger(runtimeConfig.request_retention_days) || runtimeConfig.request_retention_days < 0 || runtimeConfig.request_retention_days > 3650) {
    appStore.showError(t('admin.ops.systemLogs.retentionDaysInvalid'))
    return
  }
  runtimeSaving.value = true
  try {
    const saved = await opsAPI.updateRuntimeLogConfig({ ...runtimeConfig })
    runtimeConfig.level = saved.level
    runtimeConfig.persist_access_logs = saved.persist_access_logs
    runtimeConfig.enable_sampling = saved.enable_sampling
    runtimeConfig.sampling_initial = saved.sampling_initial
    runtimeConfig.sampling_thereafter = saved.sampling_thereafter
    runtimeConfig.caller = saved.caller
    runtimeConfig.stacktrace_level = saved.stacktrace_level
    runtimeConfig.retention_days = saved.retention_days
    runtimeConfig.request_retention_days = saved.request_retention_days ?? 90
    runtimeSavedSnapshot.value = JSON.stringify(runtimeConfig)
    appStore.showSuccess(t('admin.ops.systemLogs.runtimeConfigActive'))
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to save runtime log config', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.runtimeConfigSaveFailed'))
  } finally {
    runtimeSaving.value = false
  }
}

const resetRuntimeConfig = () => {
  pendingLogConfirm.value = 'reset_runtime'
}

const executeResetRuntimeConfig = async () => {
  const prevConfig: OpsRuntimeLogConfig = { ...runtimeConfig }
  const hadLoadedConfig = runtimeConfigLoaded.value
  runtimeSaving.value = true
  try {
    const saved = await opsAPI.resetRuntimeLogConfig()
    runtimeConfig.level = saved.level
    runtimeConfig.persist_access_logs = saved.persist_access_logs
    runtimeConfig.enable_sampling = saved.enable_sampling
    runtimeConfig.sampling_initial = saved.sampling_initial
    runtimeConfig.sampling_thereafter = saved.sampling_thereafter
    runtimeConfig.caller = saved.caller
    runtimeConfig.stacktrace_level = saved.stacktrace_level
    runtimeConfig.retention_days = saved.retention_days
    runtimeConfig.request_retention_days = saved.request_retention_days ?? 90
    runtimeSavedSnapshot.value = JSON.stringify(runtimeConfig)
    runtimeConfigLoaded.value = true
    if (hadLoadedConfig && typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: t('admin.ops.systemLogs.runtimeConfigReset'),
        duration: 6000,
        onUndo: async () => {
          runtimeSaving.value = true
          try {
            const restored = await opsAPI.updateRuntimeLogConfig({ ...prevConfig })
            Object.assign(runtimeConfig, restored, {
              request_retention_days: restored.request_retention_days ?? 90,
            })
            runtimeSavedSnapshot.value = JSON.stringify(runtimeConfig)
          } catch (err: any) {
            appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.runtimeConfigSaveFailed'))
          } finally {
            runtimeSaving.value = false
          }
        },
      })
    } else {
      appStore.showSuccess(t('admin.ops.systemLogs.runtimeConfigReset'))
    }
    await fetchHealth()
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to reset runtime log config', err)
    appStore.showError(err?.response?.data?.detail || t('admin.ops.systemLogs.runtimeConfigResetFailed'))
  } finally {
    runtimeSaving.value = false
  }
}

const cleanupCurrentFilter = () => {
  pendingLogConfirm.value = 'cleanup_logs'
}

const executeCleanupCurrentFilter = async () => {
  try {
    const payload = {
      start_time: toRFC3339(filters.start_time),
      end_time: toRFC3339(filters.end_time),
      host: filters.host.trim() || undefined,
      level: filters.level.trim() || undefined,
      component: filters.component.trim() || undefined,
      request_id: filters.request_id.trim() || undefined,
      client_request_id: filters.client_request_id.trim() || undefined,
      user_id: filters.user_id.trim() ? Number.parseInt(filters.user_id.trim(), 10) : undefined,
      api_key_id: filters.api_key_id.trim() ? Number.parseInt(filters.api_key_id.trim(), 10) : undefined,
      account_id: filters.account_id.trim() ? Number.parseInt(filters.account_id.trim(), 10) : undefined,
      platform: filters.platform.trim() || undefined,
      model: filters.model.trim() || undefined,
      q: filters.q.trim() || undefined
    }
    const res = await opsAPI.cleanupSystemLogs(payload)
    appStore.showSuccess(t('admin.ops.systemLogs.cleanupSuccess', { count: res.deleted || 0 }))
    page.value = 1
    await Promise.all([fetchLogs(), fetchHealth()])
  } catch (err: any) {
    console.error('[OpsSystemLogTable] Failed to cleanup logs', err)
    appStore.showError(
      extractApiErrorMessage(err, t('admin.ops.systemLogs.cleanupFailed'), {
        OPS_SYSTEM_LOG_CLEANUP_FILTER_REQUIRED: t('admin.ops.systemLogs.cleanupFilterRequired')
      })
    )
  }
}

const confirmPendingLogAction = async () => {
  const action = pendingLogConfirm.value
  pendingLogConfirm.value = null
  if (action === 'reset_runtime') {
    await executeResetRuntimeConfig()
  } else if (action === 'cleanup_logs') {
    await executeCleanupCurrentFilter()
  }
}

const resetFilters = () => {
  filters.time_range = '1h'
  filters.start_time = ''
  filters.end_time = ''
  filters.host = ''
  filters.level = ''
  filters.component = ''
  filters.request_id = ''
  filters.client_request_id = ''
  filters.user_id = ''
  filters.api_key_id = ''
  filters.account_id = ''
  filters.platform = props.platformFilter || ''
  filters.model = ''
  filters.q = ''
  page.value = 1
  fetchLogs()
}

watch(() => props.platformFilter, (v) => {
  if (v && !filters.platform) {
    filters.platform = v
    page.value = 1
    fetchLogs()
  }
})

watch(() => props.refreshToken, () => {
  fetchLogs()
  fetchHealth()
})

const onPageChange = (next: number) => {
  page.value = next
  fetchLogs()
}

const onPageSizeChange = (next: number) => {
  pageSize.value = next
  page.value = 1
  fetchLogs()
}

const applyFilters = () => {
  page.value = 1
  fetchLogs()
}

const hasData = computed(() => logs.value.length > 0)

const showAdvancedFilters = ref(false)
const activeAdvancedFilterCount = computed(() =>
  [
    filters.start_time,
    filters.end_time,
    filters.host,
    filters.request_id,
    filters.client_request_id,
    filters.user_id,
    filters.api_key_id,
    filters.account_id,
    filters.platform,
    filters.model
  ].filter((value) => String(value ?? '').trim() !== '').length
)

onMounted(async () => {
  if (props.platformFilter) {
    filters.platform = props.platformFilter
  }
  await Promise.all([fetchLogs(), fetchHealth(), loadRuntimeConfig()])
})
</script>

<template>
  <section class="card overflow-hidden">
    <div class="px-5 pt-4 pb-3">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2.5">
      <div>
        <h3 class="text-[15px] font-semibold text-[var(--text)]">{{ t('admin.ops.systemLogs.title') }}</h3>
        <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('admin.ops.systemLogs.description') }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="rounded-md bg-[var(--surface-soft)] px-2 py-1 text-[var(--text)]">{{ t('admin.ops.systemLogs.queue') }} {{ health.queue_depth }}/{{ health.queue_capacity }}</span>
        <span class="rounded-md bg-[var(--surface-soft)] px-2 py-1 text-[var(--text)]">{{ t('admin.ops.systemLogs.written') }} {{ health.written_count }}</span>
        <span class="rounded-md bg-amber-100 px-2 py-1 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">{{ t('admin.ops.systemLogs.dropped') }} {{ health.dropped_count }}</span>
        <span class="rounded-md bg-red-100 px-2 py-1 text-red-700 dark:bg-red-900/30 dark:text-red-300">{{ t('admin.ops.systemLogs.failed') }} {{ health.write_failed_count }}</span>
        <button type="button" class="pearl-log-settings-toggle" data-testid="log-settings-toggle" :aria-expanded="runtimeSettingsVisible" aria-controls="pearl-log-settings-panel" :disabled="runtimeSaving || runtimeConfigDirty" @click="runtimeSettingsOpen = !runtimeSettingsOpen">
          <SlidersHorizontal :size="13" aria-hidden="true" />{{ t('opsControls.retentionSettings') }}<ChevronDown :size="12" aria-hidden="true" :class="{ 'pearl-log-settings-chevron-open': runtimeSettingsVisible }" />
        </button>
        <span v-if="runtimeConfigDirty" class="pearl-log-settings-unsaved" role="status">{{ t('opsControls.unsavedChanges') }}</span>
        <span v-else-if="!runtimeLoading && !runtimeConfigLoaded" class="pearl-log-settings-load-error">{{ t('common.loadFailed') }}</span>
      </div>
    </div>

    <div v-show="runtimeSettingsVisible" id="pearl-log-settings-panel" class="mb-3">
      <PearlLogSettings :config="runtimeConfig" :loading="runtimeLoading" :saving="runtimeSaving" :loaded="runtimeConfigLoaded" :last-error="health.last_error" @update:config="value => Object.assign(runtimeConfig, value)" @save="saveRuntimeConfig" @reset="resetRuntimeConfig" @retry="loadRuntimeConfig" />
    </div>

    <div class="mb-2.5 flex flex-wrap items-end gap-2.5">
      <label class="block w-full text-xs text-[var(--muted)] sm:w-28">
        {{ t('admin.ops.systemLogs.timeRange') }}
        <Select v-model="filters.time_range" class="mt-1" :options="timeRangeOptions" />
      </label>
      <label class="block w-full text-xs text-[var(--muted)] sm:w-32">
        {{ t('admin.ops.systemLogs.level') }}
        <Select v-model="filters.level" class="mt-1" :options="filterLevelOptions" />
      </label>
      <label class="block min-w-[150px] flex-1 text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.component') }}
        <input v-model="filters.component" type="text" class="input mt-1 h-[34px]" :placeholder="t('admin.ops.systemLogs.componentPlaceholder')" @keyup.enter="applyFilters" />
      </label>
      <label class="block min-w-[180px] flex-[1.3] text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.keyword') }}
        <input v-model="filters.q" type="text" class="input mt-1 h-[34px]" :placeholder="t('admin.ops.systemLogs.keywordPlaceholder')" @keyup.enter="applyFilters" />
      </label>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="btn btn-secondary btn-sm inline-flex items-center gap-1"
          data-testid="system-logs-more-filters"
          :aria-expanded="showAdvancedFilters"
          @click="showAdvancedFilters = !showAdvancedFilters"
        >
          <SlidersHorizontal :size="13" aria-hidden="true" />
          <span>{{ t('common.more') }}{{ t('common.filter') }}</span>
          <span v-if="activeAdvancedFilterCount > 0" class="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--accent-soft)] px-1 text-[10px] font-semibold text-[var(--accent)]">
            {{ activeAdvancedFilterCount }}
          </span>
          <ChevronDown :size="12" aria-hidden="true" :class="{ 'rotate-180': showAdvancedFilters }" class="transition-transform" />
        </button>
        <button type="button" class="btn btn-primary btn-sm" @click="applyFilters">{{ t('admin.ops.systemLogs.search') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="resetFilters">{{ t('common.reset') }}</button>
        <button type="button" class="btn btn-danger btn-sm" @click="cleanupCurrentFilter">{{ t('admin.ops.systemLogs.cleanCurrentFilters') }}</button>
        <button type="button" class="btn btn-secondary btn-sm" @click="fetchHealth">{{ t('admin.ops.systemLogs.refreshHealth') }}</button>
      </div>
    </div>

    <div v-show="showAdvancedFilters" data-testid="system-logs-advanced-filters" class="mb-3 grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)]/50 p-3 sm:grid-cols-3 lg:grid-cols-5">
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.startTime') }}
        <input v-model="filters.start_time" type="datetime-local" class="input mt-1" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.endTime') }}
        <input v-model="filters.end_time" type="datetime-local" class="input mt-1" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.host') }}
        <input v-model="filters.host" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        request_id
        <input v-model="filters.request_id" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        client_request_id
        <input v-model="filters.client_request_id" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        user_id
        <input v-model="filters.user_id" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.keyId') }}
        <input v-model="filters.api_key_id" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        account_id
        <input v-model="filters.account_id" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.platform') }}
        <input v-model="filters.platform" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
      <label class="text-xs text-[var(--muted)]">
        {{ t('admin.ops.systemLogs.model') }}
        <input v-model="filters.model" type="text" class="input mt-1" @keyup.enter="applyFilters" />
      </label>
    </div>
    </div>

    <div class="border-t border-[var(--pearl-divider,var(--border))]">
      <div v-if="loading" class="px-5 py-8 text-center text-sm text-[var(--muted)]">{{ t('common.loading') }}</div>
      <div v-else-if="!hasData" class="px-5 py-8 text-center text-sm text-[var(--muted)]">{{ t('admin.ops.systemLogs.empty') }}</div>
      <div v-else-if="!isDesktopViewport" class="divide-y divide-[var(--pearl-divider,var(--border))]">
        <div v-for="row in logs" :key="row.id" class="space-y-1.5 px-5 py-3">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold" :class="levelBadgeClass(row.level)">
              {{ row.level }}
            </span>
            <span class="text-xs text-[var(--muted)]">{{ formatTime(row.created_at) }}</span>
          </div>
          <div v-if="row.host" class="truncate text-xs text-[var(--muted)]" :title="row.host">
            {{ row.host }}
          </div>
          <div class="whitespace-normal break-all text-xs text-[var(--text)]">
            {{ formatSystemLogDetail(row) }}
          </div>
        </div>
      </div>
      <div v-else class="overflow-auto">
        <table class="min-w-full table-fixed divide-y divide-[var(--pearl-divider,var(--border))]">
          <thead class="bg-[var(--surface-soft)]">
            <tr>
              <th class="w-[180px] pl-5 pr-3 py-2.5 text-left text-xs font-medium text-[var(--muted)]">{{ t('admin.ops.systemLogs.time') }}</th>
              <th class="w-[160px] px-3 py-2.5 text-left text-xs font-medium text-[var(--muted)]">{{ t('admin.ops.systemLogs.host') }}</th>
              <th class="w-[84px] px-3 py-2.5 text-left text-xs font-medium text-[var(--muted)]">{{ t('admin.ops.systemLogs.level') }}</th>
              <th class="pl-3 pr-5 py-2.5 text-left text-xs font-medium text-[var(--muted)]">{{ t('admin.ops.systemLogs.logDetails') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--pearl-divider,var(--border))]">
            <tr v-for="row in logs" :key="row.id" class="align-top transition-colors hover:bg-[var(--surface-soft)]/50">
              <td class="pl-5 pr-3 py-2.5 text-xs tabular-nums text-[var(--text)]">{{ formatTime(row.created_at) }}</td>
              <td class="px-3 py-2.5 text-xs text-[var(--text)]">
                <span class="block truncate" :title="row.host || '-'">{{ row.host || '-' }}</span>
              </td>
              <td class="px-3 py-2.5 text-xs">
                <span class="inline-flex rounded-full px-2 py-0.5 font-semibold" :class="levelBadgeClass(row.level)">
                  {{ row.level }}
                </span>
              </td>
              <td class="pl-3 pr-5 py-2.5 text-xs text-[var(--text)] whitespace-normal break-all">
                {{ formatSystemLogDetail(row) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="border-t border-[var(--pearl-divider,var(--border))] px-5 py-2.5">
        <Pagination
          :total="total"
          :page="page"
          :page-size="pageSize"
          @update:page="onPageChange"
          @update:page-size="onPageSizeChange"
        />
      </div>
    </div>

    <ConfirmDialog
      :show="pendingLogConfirm !== null"
      :title="pendingLogConfirm === 'cleanup_logs' ? t('admin.ops.systemLogs.cleanCurrentFilters') : t('common.confirm')"
      :message="
        pendingLogConfirm === 'cleanup_logs'
          ? t('admin.ops.systemLogs.cleanupConfirm')
          : t('admin.ops.systemLogs.resetRuntimeConfigConfirm')
      "
      :danger="pendingLogConfirm === 'cleanup_logs'"
      @confirm="confirmPendingLogAction"
      @cancel="pendingLogConfirm = null"
    />
  </section>
</template>

<style scoped>
.pearl-log-settings-toggle{display:inline-flex;align-items:center;gap:6px;min-height:28px;padding:4px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--muted);font-size:11.5px;line-height:1.4}.pearl-log-settings-toggle:hover,.pearl-log-settings-toggle[aria-expanded=true]{background:var(--surface-soft);color:var(--text)}.pearl-log-settings-toggle:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.pearl-log-settings-toggle:disabled{cursor:default}.pearl-log-settings-chevron-open{transform:rotate(180deg)}.pearl-log-settings-unsaved,.pearl-log-settings-load-error{font-size:11px;color:var(--warning,#9a701c)}.pearl-log-settings-load-error{color:var(--danger,#b14848)}
</style>
