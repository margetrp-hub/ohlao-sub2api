<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import Select from '@/components/common/Select.vue'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { Activity, ArrowUpRight, Bell, Check, Clock3, Cpu, Database, Gauge, Layers3, ListFilter, Maximize2, MemoryStick, Minimize2, RefreshCw, Server, Settings2, ShieldCheck, TriangleAlert, Zap } from '@lucide/vue'
import PearlLiveWave from '@/ui/pearl/components/primitives/PearlLiveWave.vue'
import PearlRollingNumber from '@/ui/pearl/components/primitives/PearlRollingNumber.vue'
import PearlAnimatedNumber from '@/ui/pearl/components/primitives/PearlAnimatedNumber.vue'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import { adminAPI } from '@/api'
import { opsAPI, type OpsDashboardOverview, type OpsMetricThresholds, type OpsRealtimeTrafficSummary } from '@/api/admin/ops'
import type { OpsRequestDetailsPreset } from '@/views/admin/ops/components/OpsRequestDetailsModal.vue'
import { useAdminSettingsStore } from '@/stores'
import { formatDateTimeLocalInput } from '@/utils/format'
import { formatMemorySizeMB } from '@/views/admin/ops/utils/opsFormatters'

type RealtimeWindow = '1min' | '5min' | '30min' | '1h'

interface Props {
  overview?: OpsDashboardOverview | null
  platform: string
  groupId: number | null
  timeRange: string
  queryMode: string
  loading: boolean
  lastUpdated: Date | null
  thresholds?: OpsMetricThresholds | null // 阈值配置
  autoRefreshEnabled?: boolean
  autoRefreshCountdown?: number
  fullscreen?: boolean
  customStartTime?: string | null
  customEndTime?: string | null
}

interface Emits {
  (e: 'update:platform', value: string): void
  (e: 'update:group', value: number | null): void
  (e: 'update:timeRange', value: string): void
  (e: 'update:queryMode', value: string): void
  (e: 'update:customTimeRange', startTime: string, endTime: string): void
  (e: 'refresh'): void
  (e: 'openRequestDetails', preset?: OpsRequestDetailsPreset): void
  (e: 'openErrorDetails', kind: 'request' | 'upstream'): void
  (e: 'openSettings'): void
  (e: 'openAlertRules'): void
  (e: 'enterFullscreen'): void
  (e: 'exitFullscreen'): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const { t } = useI18n()
const { isDocked: isHeaderDocked, actionsTarget: headerActionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: !props.fullscreen,
  title: t('admin.ops.title'),
  hasActions: true,
}))
const adminSettingsStore = useAdminSettingsStore()

const realtimeWindow = ref<RealtimeWindow>('1min')

const overview = computed(() => props.overview ?? null)
const systemMetrics = computed(() => overview.value?.system_metrics ?? null)

const REALTIME_WINDOW_MINUTES: Record<RealtimeWindow, number> = {
  '1min': 1,
  '5min': 5,
  '30min': 30,
  '1h': 60
}

const TOOLBAR_RANGE_MINUTES: Record<string, number> = {
  '5m': 5,
  '30m': 30,
  '1h': 60,
  '6h': 6 * 60,
  '24h': 24 * 60
}

const availableRealtimeWindows = computed(() => {
  const toolbarMinutes = TOOLBAR_RANGE_MINUTES[props.timeRange] ?? 60
  return (['1min', '5min', '30min', '1h'] as const).filter((w) => REALTIME_WINDOW_MINUTES[w] <= toolbarMinutes)
})

watch(
  () => props.timeRange,
  () => {
    // The realtime window must be inside the toolbar window; reset to keep UX predictable.
    realtimeWindow.value = '1min'
    // Keep realtime traffic consistent with toolbar changes even when the window is already 1min.
    loadRealtimeTrafficSummary()
  }
)

// --- Filters ---

const showCustomTimeRangeDialog = ref(false)
const customStartTimeInput = ref('')
const customEndTimeInput = ref('')
const customRangeInvalid = ref(false)

function formatCustomTimeRangeLabel(startTime: string, endTime: string): string {
  const start = new Date(startTime)
  const end = new Date(endTime)
  const formatDate = (d: Date) => {
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    const hour = String(d.getHours()).padStart(2, '0')
    const minute = String(d.getMinutes()).padStart(2, '0')
    return `${month}-${day} ${hour}:${minute}`
  }
  return `${formatDate(start)} ~ ${formatDate(end)}`
}

const groups = ref<Array<{ id: number; name: string; platform: string }>>([])

const platformOptions = computed(() => [
  { value: '', label: `${t('channelMonitorV2.filters.platform')}: ${t('common.all')}` },
  ...CONCRETE_PLATFORM_OPTIONS
])

const timeRangeOptions = computed(() => [
  { value: '5m', label: t('admin.ops.timeRange.5m') },
  { value: '30m', label: t('admin.ops.timeRange.30m') },
  { value: '1h', label: t('admin.ops.timeRange.1h') },
  { value: '6h', label: t('admin.ops.timeRange.6h') },
  { value: '24h', label: t('admin.ops.timeRange.24h') },
  {
    value: 'custom',
    label: props.timeRange === 'custom' && props.customStartTime && props.customEndTime
      ? `${t('admin.ops.timeRange.custom')} (${formatCustomTimeRangeLabel(props.customStartTime, props.customEndTime)})`
      : t('admin.ops.timeRange.custom')
  }
])

const queryModeOptions = computed(() => [
  { value: 'auto', label: t('admin.ops.queryMode.auto') },
  { value: 'raw', label: t('admin.ops.queryMode.raw') },
  { value: 'preagg', label: t('admin.ops.queryMode.preagg') }
])

const groupOptions = computed(() => {
  const filtered = props.platform ? groups.value.filter(group => group.platform === props.platform) : groups.value
  return [{ value: null, label: `${t('keys.group')}: ${t('common.all')}` }, ...filtered.map(group => ({ value: group.id, label: group.name }))]
})


watch(
  () => props.platform,
  (newPlatform) => {
    if (!newPlatform) return
    const currentGroup = groups.value.find((g) => g.id === props.groupId)
    if (currentGroup && currentGroup.platform !== newPlatform) {
      emit('update:group', null)
    }
  }
)

const groupsFailed = ref(false)
const groupsLoading = ref(false)
let groupsSequence = 0
async function loadGroups() {
  const sequence = ++groupsSequence
  groupsLoading.value = true
  groupsFailed.value = false
  try {
    const list = await adminAPI.groups.getAll()
    if (sequence === groupsSequence) groups.value = list.map(g => ({ id: g.id, name: g.name, platform: g.platform }))
  } catch (error) {
    if (sequence === groupsSequence) groupsFailed.value = true
  } finally {
    if (sequence === groupsSequence) groupsLoading.value = false
  }
}
onMounted(loadGroups)

function handlePlatformChange(val: string | number | boolean | null) {
  emit('update:platform', String(val || ''))
}

function handleGroupChange(val: string | number | boolean | null) {
  if (val === null || val === '' || typeof val === 'boolean') {
    emit('update:group', null)
    return
  }
  const id = typeof val === 'number' ? val : Number.parseInt(String(val), 10)
  emit('update:group', Number.isFinite(id) && id > 0 ? id : null)
}

function handleTimeRangeChange(val: string | number | boolean | null) {
  const newValue = String(val || '1h')
  if (newValue === 'custom') {
    // 初始化为最近1小时
    const now = new Date()
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000)
    customStartTimeInput.value = formatDateTimeLocalInput((props.customStartTime ? new Date(props.customStartTime).getTime() : oneHourAgo.getTime()) / 1000)
    customEndTimeInput.value = formatDateTimeLocalInput((props.customEndTime ? new Date(props.customEndTime).getTime() : now.getTime()) / 1000)
    customRangeInvalid.value = false
    showCustomTimeRangeDialog.value = true
  } else {
    emit('update:timeRange', newValue)
  }
}

function handleQueryModeChange(val: string | number | boolean | null) {
  emit('update:queryMode', String(val || 'auto'))
}

function handleCustomTimeRangeConfirm() {
  if (!customStartTimeInput.value || !customEndTimeInput.value) return
  const start = new Date(customStartTimeInput.value)
  const end = new Date(customEndTimeInput.value)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
    customRangeInvalid.value = true
    return
  }
  const startTime = start.toISOString()
  const endTime = end.toISOString()
  // Emit custom time range first so the parent can build correct API params
  // when it reacts to timeRange switching to "custom".
  emit('update:customTimeRange', startTime, endTime)
  emit('update:timeRange', 'custom')
  showCustomTimeRangeDialog.value = false
}

function handleCustomTimeRangeCancel() {
  showCustomTimeRangeDialog.value = false
  // 如果当前不是 custom，不需要做任何事
  // 如果当前是 custom，保持不变
}


function openDetails(preset?: OpsRequestDetailsPreset) {
  emit('openRequestDetails', preset)
}

function openErrorDetails(kind: 'request' | 'upstream') {
  emit('openErrorDetails', kind)
}

// --- Threshold checking helpers ---
type ThresholdLevel = 'normal' | 'warning' | 'critical'

function getSLAThresholdLevel(slaPercent: number | null): ThresholdLevel {
  if (slaPercent == null) return 'normal'
  const threshold = props.thresholds?.sla_percent_min
  if (threshold == null) return 'normal'

  // SLA is "higher is better":
  // - below threshold => critical
  // - within +0.1% buffer => warning
  const warningBuffer = 0.1

  if (slaPercent < threshold) return 'critical'
  if (slaPercent < threshold + warningBuffer) return 'warning'
  return 'normal'
}

function getTTFTThresholdLevel(ttftMs: number | null): ThresholdLevel {
  if (ttftMs == null) return 'normal'
  const threshold = props.thresholds?.ttft_p99_ms_max
  if (threshold == null) return 'normal'
  if (ttftMs >= threshold) return 'critical'
  if (ttftMs >= threshold * 0.8) return 'warning'
  return 'normal'
}

function getRequestErrorRateThresholdLevel(errorRatePercent: number | null): ThresholdLevel {
  if (errorRatePercent == null) return 'normal'
  const threshold = props.thresholds?.request_error_rate_percent_max
  if (threshold == null) return 'normal'
  if (errorRatePercent >= threshold) return 'critical'
  if (errorRatePercent >= threshold * 0.8) return 'warning'
  return 'normal'
}

function getUpstreamErrorRateThresholdLevel(upstreamErrorRatePercent: number | null): ThresholdLevel {
  if (upstreamErrorRatePercent == null) return 'normal'
  const threshold = props.thresholds?.upstream_error_rate_percent_max
  if (threshold == null) return 'normal'
  if (upstreamErrorRatePercent >= threshold) return 'critical'
  if (upstreamErrorRatePercent >= threshold * 0.8) return 'warning'
  return 'normal'
}


// --- Realtime / Overview labels ---

const totalTokensLabel = computed(() => numberLabel(overview.value?.token_consumed))

const realtimeTrafficSummary = ref<OpsRealtimeTrafficSummary | null>(null)
const realtimeTrafficLoading = ref(false)
const realtimeFailed = ref(false)
let realtimeSequence = 0
let realtimeRequestScope = ''
let realtimeCommittedScope = ''
let realtimeAbortController: AbortController | null = null
const realtimeActive = ref(true)
const visibility = useDocumentVisibility()
async function loadRealtimeTrafficSummary() {
  const scope = `${realtimeWindow.value}:${props.platform}:${props.groupId}:${adminSettingsStore.opsRealtimeMonitoringEnabled}`
  if (!realtimeActive.value || (realtimeTrafficLoading.value && realtimeRequestScope === scope)) return
  realtimeRequestScope = scope
  realtimeAbortController?.abort()
  const controller = new AbortController()
  realtimeAbortController = controller
  const sequence = ++realtimeSequence
  realtimeFailed.value = false
  if (!adminSettingsStore.opsRealtimeMonitoringEnabled) {
    realtimeTrafficSummary.value = null
    realtimeCommittedScope = scope
    realtimeTrafficLoading.value = false
    return
  }
  realtimeTrafficLoading.value = true
  try {
    const result = await opsAPI.getRealtimeTrafficSummary(realtimeWindow.value, props.platform, props.groupId, { signal: controller.signal })
    if (sequence !== realtimeSequence || controller.signal.aborted) return
    if (result?.enabled === false) adminSettingsStore.setOpsRealtimeMonitoringEnabledLocal(false)
    realtimeTrafficSummary.value = result?.enabled === false ? null : result?.summary ?? null
    realtimeCommittedScope = scope
  } catch (error: any) {
    if (sequence === realtimeSequence && !controller.signal.aborted && error?.name !== 'AbortError' && error?.code !== 'ERR_CANCELED') {
      if (realtimeCommittedScope !== scope) realtimeTrafficSummary.value = null
      realtimeFailed.value = true
    }
  } finally {
    if (sequence === realtimeSequence) realtimeTrafficLoading.value = false
  }
}
onBeforeUnmount(() => { realtimeActive.value = false; realtimeSequence++; groupsSequence++; realtimeAbortController?.abort() })

watch(
  () => [realtimeWindow.value, props.platform, props.groupId, adminSettingsStore.opsRealtimeMonitoringEnabled] as const,
  () => {
    loadRealtimeTrafficSummary()
  },
  { immediate: true }
)

// A light realtime sample has its own cadence: the parent's 120s dashboard
// refresh can reset its countdown in the same tick as loading and miss zero.
const canPollRealtime = computed(() => realtimeActive.value && visibility.value === 'visible'
  && props.autoRefreshEnabled === true && adminSettingsStore.opsRealtimeMonitoringEnabled)
const realtimePolling = useIntervalFn(() => {
  if (canPollRealtime.value) void loadRealtimeTrafficSummary()
}, 5000, { immediate: false })
watch(canPollRealtime, (enabled, prev) => {
  if (enabled) { realtimePolling.resume(); if (prev !== undefined) void loadRealtimeTrafficSummary() }
  else realtimePolling.pause()
}, { immediate: true })
onDeactivated(() => { realtimeActive.value = false; realtimeSequence++; realtimeAbortController?.abort(); realtimeTrafficLoading.value = false })
onActivated(() => { realtimeActive.value = true })

const displayRealTimeQps = computed(() => {
  const v = realtimeTrafficSummary.value?.qps?.current
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN
})

const displayRealTimeTps = computed(() => {
  const v = realtimeTrafficSummary.value?.tps?.current
  return typeof v === 'number' && Number.isFinite(v) ? v : NaN
})

const realtimeQpsPeakLabel = computed(() => {
  const v = realtimeTrafficSummary.value?.qps?.peak
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '-'
})
const realtimeTpsPeakLabel = computed(() => {
  const v = realtimeTrafficSummary.value?.tps?.peak
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '-'
})
const realtimeQpsAvgLabel = computed(() => {
  const v = realtimeTrafficSummary.value?.qps?.avg
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '-'
})
const realtimeTpsAvgLabel = computed(() => {
  const v = realtimeTrafficSummary.value?.tps?.avg
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '-'
})

const qpsAvgLabel = computed(() => {
  const v = overview.value?.qps?.avg
  if (typeof v !== 'number') return '-'
  return v.toFixed(1)
})

const tpsAvgLabel = computed(() => {
  const v = overview.value?.tps?.avg
  if (typeof v !== 'number') return '-'
  return v.toFixed(1)
})

const slaPercent = computed(() => {
  const v = overview.value?.sla
  if (typeof v !== 'number') return null
  if ((overview.value?.request_count_sla ?? 0) <= 0) return null
  return v * 100
})

const errorRatePercent = computed(() => {
  const v = overview.value?.error_rate
  if (typeof v !== 'number') return null
  return v * 100
})

const upstreamErrorRatePercent = computed(() => {
  const v = overview.value?.upstream_error_rate
  if (typeof v !== 'number') return null
  return v * 100
})

const durationP99Ms = computed(() => overview.value?.duration?.p99_ms ?? null)
const durationP95Ms = computed(() => overview.value?.duration?.p95_ms ?? null)
const durationP90Ms = computed(() => overview.value?.duration?.p90_ms ?? null)
const durationP50Ms = computed(() => overview.value?.duration?.p50_ms ?? null)
const durationAvgMs = computed(() => overview.value?.duration?.avg_ms ?? null)
const durationMaxMs = computed(() => overview.value?.duration?.max_ms ?? null)

const ttftP99Ms = computed(() => overview.value?.ttft?.p99_ms ?? null)
const ttftP95Ms = computed(() => overview.value?.ttft?.p95_ms ?? null)
const ttftP90Ms = computed(() => overview.value?.ttft?.p90_ms ?? null)
const ttftP50Ms = computed(() => overview.value?.ttft?.p50_ms ?? null)
const ttftAvgMs = computed(() => overview.value?.ttft?.avg_ms ?? null)
const ttftMaxMs = computed(() => overview.value?.ttft?.max_ms ?? null)

// --- Health Score & Diagnosis (primary) ---

const isSystemIdle = computed(() => {
  const ov = overview.value
  if (!ov) return true
  const qps = ov.qps?.current
  const errorRate = ov.error_rate ?? 0
  return (qps ?? 0) === 0 && errorRate === 0
})

const healthScoreValue = computed<number | null>(() => {
  const v = overview.value?.health_score
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})



interface DiagnosisItem {
  type: 'critical' | 'warning' | 'info'
  message: string
  impact: string
  action?: string
}

const diagnosisReport = computed<DiagnosisItem[]>(() => {
  const ov = overview.value
  if (!ov) return []

  const report: DiagnosisItem[] = []

  if (isSystemIdle.value) {
    report.push({
      type: 'info',
      message: t('admin.ops.diagnosis.idle'),
      impact: t('admin.ops.diagnosis.idleImpact')
    })
    return report
  }

  // Resource diagnostics (highest priority)
  const sm = ov.system_metrics
  if (sm) {
    if (sm.db_ok === false) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.dbDown'),
        impact: t('admin.ops.diagnosis.dbDownImpact'),
        action: t('admin.ops.diagnosis.dbDownAction')
      })
    }
    if (sm.redis_ok === false) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.redisDown'),
        impact: t('admin.ops.diagnosis.redisDownImpact'),
        action: t('admin.ops.diagnosis.redisDownAction')
      })
    }

    const cpuPct = sm.cpu_usage_percent ?? 0
    if (cpuPct > 90) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.cpuCritical', { usage: cpuPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.cpuCriticalImpact'),
        action: t('admin.ops.diagnosis.cpuCriticalAction')
      })
    } else if (cpuPct > 80) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.cpuHigh', { usage: cpuPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.cpuHighImpact'),
        action: t('admin.ops.diagnosis.cpuHighAction')
      })
    }

    const memPct = sm.memory_usage_percent ?? 0
    if (memPct > 90) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.memoryCritical', { usage: memPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.memoryCriticalImpact'),
        action: t('admin.ops.diagnosis.memoryCriticalAction')
      })
    } else if (memPct > 85) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.memoryHigh', { usage: memPct.toFixed(1) }),
        impact: t('admin.ops.diagnosis.memoryHighImpact'),
        action: t('admin.ops.diagnosis.memoryHighAction')
      })
    }
  }

  const ttftP99 = ov.ttft?.p99_ms ?? 0
  if (ttftP99 > 500) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.ttftHigh', { ttft: ttftP99.toFixed(0) }),
      impact: t('admin.ops.diagnosis.ttftHighImpact'),
      action: t('admin.ops.diagnosis.ttftHighAction')
    })
  }

  // Error rate diagnostics (adjusted thresholds)
  const upstreamRatePct = (ov.upstream_error_rate ?? 0) * 100
  if (upstreamRatePct > 5) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.upstreamCritical', { rate: upstreamRatePct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.upstreamCriticalImpact'),
      action: t('admin.ops.diagnosis.upstreamCriticalAction')
    })
  } else if (upstreamRatePct > 2) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.upstreamHigh', { rate: upstreamRatePct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.upstreamHighImpact'),
      action: t('admin.ops.diagnosis.upstreamHighAction')
    })
  }

  const errorPct = (ov.error_rate ?? 0) * 100
  if (errorPct > 3) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.errorHigh', { rate: errorPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.errorHighImpact'),
      action: t('admin.ops.diagnosis.errorHighAction')
    })
  } else if (errorPct > 0.5) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.errorElevated', { rate: errorPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.errorElevatedImpact'),
      action: t('admin.ops.diagnosis.errorElevatedAction')
    })
  }

  // SLA diagnostics
  const slaPct = (ov.sla ?? 0) * 100
  if (slaPct < 90) {
    report.push({
      type: 'critical',
      message: t('admin.ops.diagnosis.slaCritical', { sla: slaPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.slaCriticalImpact'),
      action: t('admin.ops.diagnosis.slaCriticalAction')
    })
  } else if (slaPct < 98) {
    report.push({
      type: 'warning',
      message: t('admin.ops.diagnosis.slaLow', { sla: slaPct.toFixed(2) }),
      impact: t('admin.ops.diagnosis.slaLowImpact'),
      action: t('admin.ops.diagnosis.slaLowAction')
    })
  }

  // Health score diagnostics (lowest priority)
  if (healthScoreValue.value != null) {
    if (healthScoreValue.value < 60) {
      report.push({
        type: 'critical',
        message: t('admin.ops.diagnosis.healthCritical', { score: healthScoreValue.value }),
        impact: t('admin.ops.diagnosis.healthCriticalImpact'),
        action: t('admin.ops.diagnosis.healthCriticalAction')
      })
    } else if (healthScoreValue.value < 90) {
      report.push({
        type: 'warning',
        message: t('admin.ops.diagnosis.healthLow', { score: healthScoreValue.value }),
        impact: t('admin.ops.diagnosis.healthLowImpact'),
        action: t('admin.ops.diagnosis.healthLowAction')
      })
    }
  }

  if (report.length === 0) {
    report.push({
      type: 'info',
      message: t('admin.ops.diagnosis.healthy'),
      impact: t('admin.ops.diagnosis.healthyImpact')
    })
  }

  return report
})

// --- System health (secondary) ---

function formatTimeShort(ts?: string | null): string {
  if (!ts) return '-'
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return '-'
  return d.toLocaleTimeString()
}

const cpuPercentValue = computed<number | null>(() => {
  const v = systemMetrics.value?.cpu_usage_percent
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const cpuPercentClass = computed(() => {
  const v = cpuPercentValue.value
  if (v == null) return 'text-ui-text'
  if (v >= 95) return 'text-rose-600 dark:text-rose-400'
  if (v >= 80) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-emerald-600 dark:text-emerald-400'
})

const memPercentValue = computed<number | null>(() => {
  const v = systemMetrics.value?.memory_usage_percent
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const memPercentClass = computed(() => {
  const v = memPercentValue.value
  if (v == null) return 'text-ui-text'
  if (v >= 95) return 'text-rose-600 dark:text-rose-400'
  if (v >= 85) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-emerald-600 dark:text-emerald-400'
})

const dbConnActiveValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_active
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnIdleValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_idle
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnWaitingValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_conn_waiting
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbConnOpenValue = computed<number | null>(() => {
  if (dbConnActiveValue.value == null || dbConnIdleValue.value == null) return null
  return dbConnActiveValue.value + dbConnIdleValue.value
})

const dbMaxOpenConnsValue = computed<number | null>(() => {
  const v = systemMetrics.value?.db_max_open_conns
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const dbUsagePercent = computed<number | null>(() => {
  if (dbConnOpenValue.value == null || dbMaxOpenConnsValue.value == null || dbMaxOpenConnsValue.value <= 0) return null
  return Math.min(100, Math.max(0, (dbConnOpenValue.value / dbMaxOpenConnsValue.value) * 100))
})

const dbMiddleLabel = computed(() => {
  if (systemMetrics.value?.db_ok === false) return 'FAIL'
  if (dbUsagePercent.value != null) return `${dbUsagePercent.value.toFixed(0)}%`
  if (systemMetrics.value?.db_ok === true) return t('admin.ops.ok')
  return t('admin.ops.noData')
})

const dbMiddleClass = computed(() => {
  if (systemMetrics.value?.db_ok === false) return 'text-rose-600 dark:text-rose-400'
  if (dbUsagePercent.value != null) {
    if (dbUsagePercent.value >= 90) return 'text-rose-600 dark:text-rose-400'
    if (dbUsagePercent.value >= 70) return 'text-yellow-600 dark:text-yellow-400'
    return 'text-emerald-600 dark:text-emerald-400'
  }
  if (systemMetrics.value?.db_ok === true) return 'text-emerald-600 dark:text-emerald-400'
  return 'text-ui-text'
})

const redisConnTotalValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_conn_total
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisConnIdleValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_conn_idle
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisConnActiveValue = computed<number | null>(() => {
  if (redisConnTotalValue.value == null || redisConnIdleValue.value == null) return null
  return Math.max(redisConnTotalValue.value - redisConnIdleValue.value, 0)
})

const redisPoolSizeValue = computed<number | null>(() => {
  const v = systemMetrics.value?.redis_pool_size
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const redisUsagePercent = computed<number | null>(() => {
  if (redisConnActiveValue.value == null || redisPoolSizeValue.value == null || redisPoolSizeValue.value <= 0) return null
  return Math.min(100, Math.max(0, (redisConnActiveValue.value / redisPoolSizeValue.value) * 100))
})

const redisMiddleLabel = computed(() => {
  if (systemMetrics.value?.redis_ok === false) return 'FAIL'
  if (redisUsagePercent.value != null) return `${redisUsagePercent.value.toFixed(0)}%`
  if (systemMetrics.value?.redis_ok === true) return t('admin.ops.ok')
  return t('admin.ops.noData')
})

const redisMiddleClass = computed(() => {
  if (systemMetrics.value?.redis_ok === false) return 'text-rose-600 dark:text-rose-400'
  if (redisUsagePercent.value != null) {
    if (redisUsagePercent.value >= 90) return 'text-rose-600 dark:text-rose-400'
    if (redisUsagePercent.value >= 70) return 'text-yellow-600 dark:text-yellow-400'
    return 'text-emerald-600 dark:text-emerald-400'
  }
  if (systemMetrics.value?.redis_ok === true) return 'text-emerald-600 dark:text-emerald-400'
  return 'text-ui-text'
})

const goroutineCountValue = computed<number | null>(() => {
  const v = systemMetrics.value?.goroutine_count
  return typeof v === 'number' && Number.isFinite(v) ? v : null
})

const goroutinesWarnThreshold = 8_000
const goroutinesCriticalThreshold = 15_000

const goroutineStatus = computed<'ok' | 'warning' | 'critical' | 'unknown'>(() => {
  const n = goroutineCountValue.value
  if (n == null) return 'unknown'
  if (n >= goroutinesCriticalThreshold) return 'critical'
  if (n >= goroutinesWarnThreshold) return 'warning'
  return 'ok'
})


const goroutineStatusClass = computed(() => {
  switch (goroutineStatus.value) {
    case 'ok':
      return 'text-emerald-600 dark:text-emerald-400'
    case 'warning':
      return 'text-yellow-600 dark:text-yellow-400'
    case 'critical':
      return 'text-rose-600 dark:text-rose-400'
    default:
      return 'text-ui-text'
  }
})

const jobHeartbeats = computed(() => overview.value?.job_heartbeats ?? [])

const jobsStatus = computed<'ok' | 'warn' | 'unknown'>(() => {
  const list = jobHeartbeats.value
  if (!list.length) return 'unknown'
  for (const hb of list) {
    if (!hb) continue
    if (hb.last_error_at && (!hb.last_success_at || hb.last_error_at > hb.last_success_at)) return 'warn'
  }
  return 'ok'
})

const jobsWarnCount = computed(() => {
  let warn = 0
  for (const hb of jobHeartbeats.value) {
    if (!hb) continue
    if (hb.last_error_at && (!hb.last_success_at || hb.last_error_at > hb.last_success_at)) warn++
  }
  return warn
})

const jobsStatusLabel = computed(() => {
  switch (jobsStatus.value) {
    case 'ok':
      return t('admin.ops.ok')
    case 'warn':
      return t('common.warning')
    default:
      return t('admin.ops.noData')
  }
})

const jobsStatusClass = computed(() => {
  switch (jobsStatus.value) {
    case 'ok':
      return 'text-emerald-600 dark:text-emerald-400'
    case 'warn':
      return 'text-yellow-600 dark:text-yellow-400'
    default:
      return 'text-ui-text'
  }
})

const showJobsDetails = ref(false)

function openJobsDetails() {
  showJobsDetails.value = true
}

function handleToolbarRefresh() {
  loadRealtimeTrafficSummary()
  emit('refresh')
}

const numberLabel = (value: number | null | undefined, digits = 0) => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—'
const percentLabel = (value: number | null | undefined, digits = 1) => typeof value === 'number' && Number.isFinite(value) ? numberLabel(value, digits) + '%' : '—'
const finiteValue = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? value : NaN
const durationLabel = (value: number | null | undefined) => typeof value !== 'number' || !Number.isFinite(value) ? '—' : value >= 1000 ? numberLabel(value / 1000, 2) + ' s' : numberLabel(value) + ' ms'
const healthState = computed(() => !overview.value || healthScoreValue.value == null ? 'unknown' : systemMetrics.value?.db_ok === false ? 'critical' : isSystemIdle.value ? 'idle' : healthScoreValue.value >= 90 ? 'normal' : healthScoreValue.value >= 60 ? 'warning' : 'critical')
const healthLabel = computed(() => healthState.value === 'unknown' ? t('common.unknown') : healthState.value === 'idle' ? t('admin.ops.idleStatus') : healthState.value === 'normal' ? t('admin.ops.healthyStatus') : t('admin.ops.riskyStatus'))
const realtimeState = computed(() => !adminSettingsStore.opsRealtimeMonitoringEnabled ? 'disabled' : realtimeFailed.value ? 'error' : realtimeTrafficSummary.value ? 'ready' : realtimeTrafficLoading.value ? 'loading' : 'empty')
const knownSlaPercent = computed(() => typeof slaPercent.value === 'number' && Number.isFinite(slaPercent.value) ? slaPercent.value : null)
const resourceRows = computed(() => [
  { key: 'cpu', label: 'CPU', icon: Cpu, value: cpuPercentValue.value, status: cpuPercentClass.value, detail: t('common.warning') + ' 80% · ' + t('common.critical') + ' 95%' },
  { key: 'memory', label: t('admin.ops.memory'), icon: MemoryStick, value: memPercentValue.value, status: memPercentClass.value, detail: systemMetrics.value?.memory_used_mb == null || systemMetrics.value?.memory_total_mb == null ? '—' : formatMemorySizeMB(systemMetrics.value.memory_used_mb) + ' / ' + formatMemorySizeMB(systemMetrics.value.memory_total_mb) },
])
const latencyRows = computed(() => [
  { key: 'duration', label: t('admin.ops.latencyDuration'), icon: Clock3, p50: durationP50Ms.value, p90: durationP90Ms.value, p95: durationP95Ms.value, p99: durationP99Ms.value, avg: durationAvgMs.value, max: durationMaxMs.value, level: 'normal', preset: { title: t('admin.ops.latencyDuration'), sort: 'duration_desc' } as OpsRequestDetailsPreset },
  { key: 'ttft', label: 'TTFT', icon: Zap, p50: ttftP50Ms.value, p90: ttftP90Ms.value, p95: ttftP95Ms.value, p99: ttftP99Ms.value, avg: ttftAvgMs.value, max: ttftMaxMs.value, level: getTTFTThresholdLevel(ttftP99Ms.value), preset: { title: t('admin.ops.ttftLabel'), kind: 'success', sort: 'ttft_desc' } as OpsRequestDetailsPreset },
])
</script>

<template>
  <section class="pearl-ops-overview" :class="{ 'is-fullscreen': fullscreen }" :aria-busy="loading">
    <header class="po-heading" :class="{ 'is-docked': isHeaderDocked }">
      <div class="po-title-block"><p v-if="!isHeaderDocked" class="po-eyebrow">OPERATIONS</p><div class="po-title-row"><h1 v-if="!isHeaderDocked">{{ t('admin.ops.title') }}</h1><p class="po-updated"><span class="po-status-dot" :class="{ 'is-loading': loading }" />{{ loading ? t('admin.ops.loadingText') : lastUpdated ? t('admin.ops.ready') : t('common.unknown') }}<span v-if="lastUpdated">· {{ lastUpdated.toLocaleTimeString() }}</span><span v-if="autoRefreshEnabled">{{ t('admin.ops.autoRefreshRemaining', { seconds: autoRefreshCountdown }) }}</span></p></div></div>
      <div class="po-controls">
        <div v-if="!fullscreen" class="po-toolbar">
          <span class="po-filter-label"><ListFilter :size="15" />{{ t('common.filter') }}</span>
          <Select :model-value="platform" :options="platformOptions" :aria-label="t('channelMonitorV2.filters.platform')" @update:model-value="handlePlatformChange" />
          <Select :model-value="groupId" :options="groupOptions" :loading="groupsLoading" :aria-label="t('keys.group')" @update:model-value="handleGroupChange" />
          <Select :model-value="timeRange" :options="timeRangeOptions" :aria-label="t('admin.ops.timeRange.custom')" @update:model-value="handleTimeRangeChange" />
          <Select :model-value="queryMode" :options="queryModeOptions" :searchable="false" :aria-label="t('admin.ops.queryMode.label')" @update:model-value="handleQueryModeChange" />
          <span v-if="groupsFailed" class="po-inline-error">{{ t('common.loadFailed') }}<button type="button" @click="loadGroups">{{ t('common.retry') }}</button></span>
        </div>
        <Teleport :to="headerActionsTarget || 'body'" :disabled="!isHeaderDocked">
          <div class="po-actions">
            <PearlTooltip :text="t('common.refresh')" side="bottom">
              <button type="button" class="po-icon-button" :disabled="loading" :aria-label="t('common.refresh')" @click="handleToolbarRefresh"><RefreshCw :size="16" :class="{ 'po-spin': loading }" /></button>
            </PearlTooltip>
            <template v-if="!fullscreen">
              <button type="button" class="po-button" @click="emit('openAlertRules')"><Bell :size="15" /><span>{{ t('admin.ops.alertRules.manage') }}</span></button>
              <button type="button" class="po-button" @click="emit('openSettings')"><Settings2 :size="15" /><span>{{ t('common.settings') }}</span></button>
            </template>
            <PearlTooltip :text="t(fullscreen ? 'admin.ops.fullscreen.exit' : 'admin.ops.fullscreen.enter')" side="bottom">
              <button type="button" class="po-icon-button" :aria-label="t(fullscreen ? 'admin.ops.fullscreen.exit' : 'admin.ops.fullscreen.enter')" @click="fullscreen ? emit('exitFullscreen') : emit('enterFullscreen')"><Minimize2 v-if="fullscreen" :size="16" /><Maximize2 v-else :size="16" /></button>
            </PearlTooltip>
          </div>
        </Teleport>
      </div>
    </header>

    <div v-if="!overview" class="po-empty"><Activity :size="24" /><span>{{ loading ? t('common.loading') : t('admin.ops.noData') }}</span><button v-if="!loading" type="button" class="po-button" @click="handleToolbarRefresh">{{ t('common.retry') }}</button></div>

    <template v-else>
      <div class="po-main">
        <section class="po-health po-surface" :data-state="healthState">
          <header class="po-section-heading"><ShieldCheck :size="17" /><h2>{{ t('admin.ops.healthCondition') }}</h2><HelpTooltip :content="t('admin.ops.healthHelp')" /></header>
          <div class="po-health-reading" :data-state="healthState"><PearlAnimatedNumber :value="finiteValue(healthScoreValue)" :duration="300" /><span>/ 100</span></div>
          <p class="po-health-state"><span class="po-status-dot" />{{ healthLabel }}</p>
          <dl class="po-service-checks">
            <div><dt><Database :size="13" />{{ t('admin.ops.db') }}</dt><dd :data-state="systemMetrics?.db_ok === false ? 'critical' : systemMetrics?.db_ok === true ? 'normal' : 'unknown'">{{ systemMetrics?.db_ok === true ? t('admin.ops.ok') : systemMetrics?.db_ok === false ? 'FAIL' : '—' }}</dd></div>
            <div><dt><Layers3 :size="13" />Redis</dt><dd :data-state="systemMetrics?.redis_ok === false ? 'critical' : systemMetrics?.redis_ok === true ? 'normal' : 'unknown'">{{ systemMetrics?.redis_ok === true ? t('admin.ops.ok') : systemMetrics?.redis_ok === false ? 'FAIL' : '—' }}</dd></div>
          </dl>
          <details v-if="diagnosisReport.length" class="po-diagnosis"><summary>{{ t('admin.ops.diagnosis.title') }}<ArrowUpRight :size="13" /></summary><div v-for="(item,index) in diagnosisReport" :key="index" :data-state="item.type"><strong>{{ item.message }}</strong><p>{{ item.impact }}</p><p v-if="item.action">{{ item.action }}</p></div></details>
        </section>

        <section class="po-performance po-surface">
          <header class="po-section-heading po-request-heading"><Activity :size="17" /><h2>{{ t('admin.ops.requestsTitle') }}</h2><Select class="po-request-range" :model-value="timeRange" :options="timeRangeOptions" :searchable="false" :aria-label="t('usage.timeRange')" @update:model-value="handleTimeRangeChange" /><button v-if="!fullscreen" type="button" class="po-text-button" @click="openDetails({ title: t('admin.ops.requestDetails.title') })">{{ t('admin.ops.requestDetails.details') }}<ArrowUpRight :size="13" /></button></header>
          <div class="po-metric-ledger">
            <div class="po-ledger-primary"><span>{{ t('admin.ops.requests') }}</span><div class="po-ledger-body"><strong data-testid="request-count"><PearlAnimatedNumber :value="finiteValue(overview.request_count_total)" compact :duration="300" /></strong><small>{{ t('admin.ops.tokens') }} <b>{{ totalTokensLabel }}</b></small></div></div>
            <div :data-state="knownSlaPercent === null ? 'unknown' : getSLAThresholdLevel(knownSlaPercent)"><span>{{ t('admin.ops.sla') }}<HelpTooltip :content="t('admin.ops.tooltips.sla')" /></span><div class="po-ledger-body"><strong data-testid="sla-value">{{ percentLabel(knownSlaPercent, 3) }}</strong><small>{{ t('admin.ops.exceptions') }} <b>{{ numberLabel(overview.error_count_sla) }}</b></small></div><button v-if="!fullscreen" type="button" class="po-cell-action" :aria-label="t('admin.ops.sla') + ' ' + t('admin.ops.requestDetails.details')" @click="openDetails({ title: t('admin.ops.requestDetails.title'), kind: 'error' })"><ArrowUpRight :size="13" /></button></div>
            <div :data-state="errorRatePercent == null ? 'unknown' : getRequestErrorRateThresholdLevel(errorRatePercent)"><span>{{ t('admin.ops.requestErrors') }}</span><div class="po-ledger-body"><strong>{{ percentLabel(errorRatePercent, 2) }}</strong><small><span>{{ t('admin.ops.errorCount') }} <b>{{ numberLabel(overview.error_count_sla) }}</b></span><span>· {{ t('admin.ops.businessLimited') }} <b>{{ numberLabel(overview.business_limited_count) }}</b></span></small></div><button v-if="!fullscreen" type="button" class="po-cell-action" :aria-label="t('admin.ops.requestErrors') + ' ' + t('admin.ops.requestDetails.details')" @click="openErrorDetails('request')"><ArrowUpRight :size="13" /></button></div>
            <div :data-state="upstreamErrorRatePercent == null ? 'unknown' : getUpstreamErrorRateThresholdLevel(upstreamErrorRatePercent)"><span>{{ t('admin.ops.upstreamErrors') }}</span><div class="po-ledger-body"><strong>{{ percentLabel(upstreamErrorRatePercent, 2) }}</strong><small><span>{{ t('admin.ops.errorCount') }} <b>{{ numberLabel(overview.upstream_error_count_excl_429_529) }}</b></span><span>· 429/529 <b>{{ overview.upstream_429_count == null || overview.upstream_529_count == null ? '—' : numberLabel(overview.upstream_429_count + overview.upstream_529_count) }}</b></span></small></div><button v-if="!fullscreen" type="button" class="po-cell-action" :aria-label="t('admin.ops.upstreamErrors') + ' ' + t('admin.ops.requestDetails.details')" @click="openErrorDetails('upstream')"><ArrowUpRight :size="13" /></button></div>
          </div>
          <div class="po-latency-ledger">
            <section v-for="row in latencyRows" :key="row.key" :data-state="row.level">
              <header><component :is="row.icon" :size="14" /><h3>{{ row.label }}</h3><button v-if="!fullscreen" type="button" class="po-text-button" :aria-label="row.label + ' ' + t('admin.ops.requestDetails.details')" @click="openDetails(row.preset)"><ArrowUpRight :size="13" /></button></header>
              <div class="po-latency-body">
                <div class="po-latency-primary">
                  <p class="po-latency-main"><strong>{{ durationLabel(row.p99) }}</strong><span>P99</span></p>
                </div>
                <dl><div><dt>P50</dt><dd>{{ durationLabel(row.p50) }}</dd></div><div><dt>P90</dt><dd>{{ durationLabel(row.p90) }}</dd></div><div><dt>P95</dt><dd>{{ durationLabel(row.p95) }}</dd></div><div><dt>Avg</dt><dd>{{ durationLabel(row.avg) }}</dd></div><div><dt>Max</dt><dd>{{ durationLabel(row.max) }}</dd></div></dl>
              </div>
            </section>
            <section data-testid="output-tps-card">
              <header><Zap :size="14" /><h3>{{ t('admin.ops.outputTps') }}</h3><HelpTooltip :content="t('admin.ops.tooltips.outputTps')" /></header>
              <div class="po-latency-body">
                <div class="po-latency-primary">
                  <p class="po-latency-main"><strong data-testid="output-tps-p50">{{ numberLabel(overview.output_tps?.p50, 1) }}</strong><span>tok/s (P50)</span></p>
                  <p class="po-sample-count" data-testid="output-tps-samples">{{ t('admin.ops.outputTpsSamples', { count: numberLabel(overview.output_tps?.sample_count) }) }}</p>
                </div>
                <dl><div v-for="metric in ['p5','p10','avg'] as const" :key="metric"><dt>{{ metric === 'avg' ? 'Avg' : metric.toUpperCase() }}</dt><dd :data-testid="'output-tps-' + metric">{{ numberLabel(overview.output_tps?.[metric], 1) }}</dd></div></dl>
              </div>
            </section>
          </div>
        </section>
      </div>

      <div class="po-secondary">
        <section class="po-traffic po-surface">
          <header class="po-section-heading po-traffic-heading"><Gauge :size="17" /><h2>{{ t('admin.ops.realtime.title') }}</h2><div class="po-traffic-summary" data-testid="realtime-avg-summary"><Clock3 :size="12" /><span>{{ t('admin.ops.avgQps') }} <b>{{ qpsAvgLabel }}</b></span><span>{{ t('admin.ops.avgTps') }} <b>{{ tpsAvgLabel }}</b></span></div><div class="po-window-switch" v-if="adminSettingsStore.opsRealtimeMonitoringEnabled"><button v-for="window in availableRealtimeWindows" :key="window" type="button" :aria-pressed="realtimeWindow === window" @click="realtimeWindow = window">{{ window }}</button></div></header>
          <div v-if="realtimeState === 'error'" class="po-inline-error" role="alert">{{ t('common.loadFailed') }}<button type="button" @click="loadRealtimeTrafficSummary">{{ t('common.retry') }}</button></div>
          <p v-else-if="realtimeState !== 'ready'" class="po-muted-note">{{ realtimeState === 'disabled' ? t('common.disabled') : realtimeState === 'loading' ? t('common.loading') : t('admin.ops.noData') }}</p>
          <div class="po-live-values" :aria-busy="realtimeTrafficLoading">
            <div>
              <span>QPS</span><strong data-testid="realtime-qps"><PearlRollingNumber :value="displayRealTimeQps" :precision="1" /></strong>
              <PearlLiveWave data-testid="qps-wave" :value="displayRealTimeQps" :running="canPollRealtime && !realtimeFailed" label="QPS" />
              <dl><div><dt>{{ t('admin.ops.peak') }}</dt><dd>{{ realtimeQpsPeakLabel }}</dd></div><div><dt>{{ t('admin.ops.average') }}</dt><dd>{{ realtimeQpsAvgLabel }}</dd></div></dl>
            </div>
            <div>
              <span>{{ t('admin.ops.tps') }}</span><strong><PearlRollingNumber :value="displayRealTimeTps" :precision="1" /></strong>
              <PearlLiveWave class="po-live-wave-tps" data-testid="tps-wave" :value="displayRealTimeTps" :running="canPollRealtime && !realtimeFailed" label="TPS" />
              <dl><div><dt>{{ t('admin.ops.peak') }}</dt><dd>{{ realtimeTpsPeakLabel }}</dd></div><div><dt>{{ t('admin.ops.average') }}</dt><dd>{{ realtimeTpsAvgLabel }}</dd></div></dl>
            </div>
          </div>
        </section>

        <section class="po-resources po-surface">
          <header class="po-section-heading"><Server :size="17" /><h2>{{ t('admin.ops.systemHealth') }}</h2><span class="po-section-note">{{ formatTimeShort(systemMetrics?.created_at) }}</span></header>
          <div class="po-resource-grid">
            <div v-for="resource in resourceRows" :key="resource.key" class="po-resource-meter">
              <div><span><component :is="resource.icon" :size="14" />{{ resource.label }}</span><strong :class="resource.status">{{ percentLabel(resource.value) }}</strong></div>
              <div class="po-capacity-track" role="meter" :aria-label="resource.label" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="resource.value ?? undefined" :aria-valuetext="percentLabel(resource.value)"><span v-if="resource.value != null" :style="{ width: Math.min(100, Math.max(0, resource.value)) + '%' }" /></div><small>{{ resource.detail }}</small>
            </div>
            <div class="po-connection-row">
              <div><Database :size="14" /><span>{{ t('admin.ops.db') }}</span><strong :class="dbMiddleClass">{{ dbMiddleLabel }}</strong></div>
              <div class="po-capacity-track" role="meter" :aria-label="t('admin.ops.db')" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="dbUsagePercent != null ? Math.round(dbUsagePercent) : undefined" :aria-valuetext="dbMiddleLabel"><span v-if="dbUsagePercent != null" :style="{ width: Math.min(100, Math.max(0, dbUsagePercent)) + '%' }" /></div>
              <p>{{ t('admin.ops.conns') }} <b>{{ dbConnOpenValue ?? '—' }} / {{ dbMaxOpenConnsValue ?? '—' }}</b> · {{ t('admin.ops.active') }} {{ dbConnActiveValue ?? '—' }} · {{ t('admin.ops.idle') }} {{ dbConnIdleValue ?? '—' }} · {{ t('admin.ops.waiting') }} {{ dbConnWaitingValue ?? '—' }}</p>
            </div>
            <div class="po-connection-row">
              <div><Layers3 :size="14" /><span>Redis</span><strong :class="redisMiddleClass">{{ redisMiddleLabel }}</strong></div>
              <div class="po-capacity-track" role="meter" aria-label="Redis" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="redisUsagePercent != null ? Math.round(redisUsagePercent) : undefined" :aria-valuetext="redisMiddleLabel"><span v-if="redisUsagePercent != null" :style="{ width: Math.min(100, Math.max(0, redisUsagePercent)) + '%' }" /></div>
              <p>{{ t('admin.ops.conns') }} <b>{{ redisConnTotalValue ?? '—' }} / {{ redisPoolSizeValue ?? '—' }}</b> · {{ t('admin.ops.active') }} {{ redisConnActiveValue ?? '—' }} · {{ t('admin.ops.idle') }} {{ redisConnIdleValue ?? '—' }}</p>
            </div>
          </div>
          <footer class="po-runtime-footer">
            <div><Activity :size="14" /><span>{{ t('admin.ops.goroutines') }}</span><strong :class="goroutineStatusClass">{{ numberLabel(goroutineCountValue) }}</strong><small>{{ t('admin.ops.queue') }} {{ numberLabel(systemMetrics?.concurrency_queue_depth) }}</small></div>
            <button type="button" class="po-jobs-button" :class="jobsStatusClass" @click="openJobsDetails"><Check v-if="jobsStatus === 'ok'" :size="14" /><TriangleAlert v-else :size="14" /><span>{{ t('admin.ops.jobs') }}</span><strong>{{ jobsStatusLabel }}</strong><small>{{ jobHeartbeats.length }} · {{ t('common.warning') }} {{ jobsWarnCount }}</small><ArrowUpRight :size="13" /></button>
          </footer>
        </section>
      </div>
    </template>

    <BaseDialog :show="showJobsDetails" :title="t('admin.ops.jobs')" width="wide" @close="showJobsDetails = false">
      <p v-if="!jobHeartbeats.length" class="po-muted-note">{{ t('admin.ops.noData') }}</p>
      <div v-else class="po-job-list"><article v-for="job in jobHeartbeats" :key="job.job_name"><header><strong>{{ job.job_name }}</strong><span>{{ numberLabel(job.last_duration_ms) }} ms</span></header><dl><div><dt>{{ t('admin.ops.lastSuccess') }}</dt><dd>{{ formatTimeShort(job.last_success_at) }}</dd></div><div><dt>{{ t('admin.ops.lastError') }}</dt><dd>{{ formatTimeShort(job.last_error_at) }}</dd></div><div><dt>{{ t('admin.ops.result') }}</dt><dd>{{ job.last_result || '—' }}</dd></div></dl><p v-if="job.last_error" class="po-inline-error">{{ job.last_error }}</p></article></div>
    </BaseDialog>
    <BaseDialog :show="showCustomTimeRangeDialog" :title="t('admin.ops.timeRange.custom')" width="narrow" @close="handleCustomTimeRangeCancel">
      <form class="po-custom-range" @submit.prevent="handleCustomTimeRangeConfirm"><label>{{ t('admin.ops.customTimeRange.startTime') }}<input v-model="customStartTimeInput" type="datetime-local" required /></label><label>{{ t('admin.ops.customTimeRange.endTime') }}<input v-model="customEndTimeInput" type="datetime-local" required /></label><p v-if="customRangeInvalid" class="po-inline-error" role="alert">{{ t('admin.ops.customTimeRange.invalidRange') }}</p><footer><button type="button" class="po-button" @click="handleCustomTimeRangeCancel">{{ t('common.cancel') }}</button><button type="submit" class="po-button po-primary">{{ t('common.confirm') }}</button></footer></form>
    </BaseDialog>
  </section>
</template>

<style scoped>
.po-traffic-wave{display:block;width:100%;height:30px;margin:-2px 0 8px;color:var(--accent)}
.po-traffic-wave-tps{color:var(--success,#16a08c)}
.po-traffic-wave polyline{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.po-traffic-wave circle{fill:currentColor}
.po-wave-baseline{fill:none;stroke:var(--border);stroke-width:1;vector-effect:non-scaling-stroke}
.po-request-range{margin-left:auto;width:fit-content;min-width:106px;max-width:230px}.po-request-range :deep(.pearl-select-trigger){min-height:30px;font-size:12.5px}.po-request-heading>.po-text-button{margin-left:4px}@media(max-width:600px){.po-request-heading{flex-wrap:wrap}.po-request-range{max-width:min(185px,calc(100% - 70px))}}
.pearl-ops-overview{display:grid;gap:var(--section-gap,14px);min-width:0;color:var(--text);font-size:12.5px}.po-heading{display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:10px 16px}.po-title-block{min-width:0;flex:1 1 auto}.po-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}.po-eyebrow{font-size:11.5px;letter-spacing:.16em;color:var(--muted);margin-bottom:2px}.po-heading h1{font-size:21px;font-weight:600;letter-spacing:-.03em;line-height:1.25}.po-updated{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:0;padding:4px 10px;border:1px solid var(--border);border-radius:9999px;background:var(--surface);font-size:11.5px;line-height:1.3;color:var(--muted);white-space:nowrap}.po-status-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--success,#2e8871);flex:none}.po-status-dot.is-loading{background:var(--muted)}.po-controls{display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:8px;max-width:100%;min-width:0;flex:0 1 auto}.po-actions{display:flex;align-items:center;gap:7px;flex:none}.po-button,.po-icon-button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:34px;border:1px solid var(--border);border-radius:var(--radius-control,8px);background:var(--surface);color:var(--text);padding:7px 11px;white-space:nowrap;font-size:12px;box-shadow:inset 0 1px 0 var(--glass-highlight);transition:background .16s,border-color .16s}.po-icon-button{width:34px;padding:0}.po-button:hover,.po-icon-button:hover{background:var(--surface-soft);border-color:color-mix(in srgb,var(--accent) 28%,var(--border))}.po-toolbar{display:grid;grid-template-columns:repeat(4,minmax(98px,136px));align-items:center;gap:7px;min-width:0}.po-toolbar>.po-filter-label{display:none}.po-toolbar>:not(.po-filter-label){min-width:0}.po-filter-label{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted);padding-right:10px}.po-surface{min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow)}.po-main{display:grid;grid-template-columns:minmax(190px,.72fr) minmax(0,3fr);gap:var(--section-gap,14px);align-items:stretch}.po-section-heading{display:flex;align-items:center;gap:8px;min-width:0}.po-section-heading>svg{color:var(--accent);flex:none}.po-section-heading h2{font-size:15px;font-weight:600;letter-spacing:-.01em;line-height:1.35}.po-section-note{margin-left:auto;font-size:11.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.po-text-button{display:inline-flex;align-items:center;gap:5px;margin-left:auto;color:var(--accent);font-size:12px;white-space:nowrap}.po-health{padding:18px;display:flex;flex-direction:column;background:var(--surface)}.po-health-reading{display:flex;align-items:baseline;gap:8px;margin-top:20px;font-size:52px;font-weight:500;letter-spacing:-.05em;line-height:1.1}.po-health-reading>span:not(.animated-number){font-size:12px;font-weight:450;letter-spacing:0;color:var(--muted)}.po-health-state{display:flex;align-items:center;gap:6px;font-size:12px;margin-top:10px;color:var(--success,#2e8871)}[data-state=critical] .po-health-state,[data-state=critical]>strong,[data-state=critical] .po-ledger-body>strong,[data-state=critical] .po-latency-main>strong,[data-state=critical].po-service-checks dd{color:var(--danger,#b74751)}[data-state=warning] .po-health-state,[data-state=warning]>strong,[data-state=warning] .po-ledger-body>strong,[data-state=warning] .po-latency-main>strong{color:var(--warning,#a27027)}[data-state=unknown] .po-health-state,[data-state=idle] .po-health-state,[data-state=unknown]>strong,[data-state=unknown] .po-ledger-body>strong{color:var(--muted)}[data-state=critical] .po-status-dot{background:var(--danger,#b74751)}[data-state=warning] .po-status-dot{background:var(--warning,#a27027)}[data-state=unknown] .po-status-dot,[data-state=idle] .po-status-dot{background:var(--muted)}.po-service-checks{display:grid;gap:12px;margin-top:auto;padding-top:20px}.po-service-checks>div{display:flex;justify-content:space-between;gap:10px;font-size:12px}.po-service-checks dt{display:flex;align-items:center;gap:7px;color:var(--muted)}.po-service-checks dd{font-weight:550;font-size:12px}.po-service-checks dd[data-state=normal]{color:var(--success,#2e8871)}.po-service-checks dd[data-state=critical]{color:var(--danger,#b74751)}.po-diagnosis{border-top:1px solid var(--pearl-divider,var(--border));margin-top:14px;padding-top:12px}.po-diagnosis summary{list-style:none;display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;font-size:12px;cursor:pointer;color:var(--muted)}.po-diagnosis summary::-webkit-details-marker{display:none}.po-diagnosis>div{padding-top:12px;font-size:12px;line-height:1.6}.po-diagnosis strong{font-weight:550}.po-diagnosis p{color:var(--muted);margin-top:4px}.po-performance{overflow:hidden}.po-performance>.po-section-heading{padding:14px 18px}.po-metric-ledger{display:grid;grid-template-columns:1.15fr repeat(3,minmax(0,1fr));border-top:1px solid var(--pearl-divider,var(--border));border-bottom:1px solid var(--pearl-divider,var(--border))}.po-metric-ledger>div{position:relative;padding:13px 16px;display:flex;flex-direction:column;min-width:0;gap:5px}.po-metric-ledger>div+div{border-left:1px solid var(--pearl-divider,var(--border))}.po-metric-ledger>div>span{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:12px;padding-right:22px}.po-ledger-body{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;min-width:0}.po-metric-ledger strong{font-size:clamp(20px,1.9vw,26px);font-weight:560;letter-spacing:-.035em;font-variant-numeric:tabular-nums;line-height:1.2;flex:none}.po-metric-ledger small{display:inline-flex;flex-wrap:wrap;justify-content:flex-end;gap:0 6px;font-size:11.5px;color:var(--muted);line-height:1.45;margin-top:0;margin-left:auto;text-align:right;min-width:0}.po-metric-ledger small>span{white-space:nowrap}.po-metric-ledger small b{font-weight:500;color:var(--text);font-variant-numeric:tabular-nums}.po-ledger-primary{background:color-mix(in srgb,var(--accent) 4%,transparent)}.po-cell-action{position:absolute;right:8px;top:8px;width:24px;height:24px;display:grid;place-items:center;color:var(--muted);border-radius:6px}.po-cell-action:hover{color:var(--accent);background:var(--surface-soft)}.po-latency-ledger{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));padding:13px 0}.po-latency-ledger>section{padding:0 16px;min-width:0}.po-latency-ledger>section+section{border-left:1px solid var(--pearl-divider,var(--border))}.po-latency-ledger header{display:flex;align-items:center;gap:6px;color:var(--muted)}.po-latency-ledger h3{font-size:12.5px;font-weight:560;color:var(--text)}.po-latency-body{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px 14px;margin-top:8px}.po-latency-primary{display:flex;flex-direction:column;gap:4px;min-width:0}.po-latency-main{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap;margin:0;font-variant-numeric:tabular-nums}.po-latency-main strong{font-size:21px;font-weight:560;letter-spacing:-.035em;line-height:1.15;white-space:nowrap}.po-latency-main>span{font-size:11.5px;color:var(--muted);white-space:nowrap}.po-latency-ledger dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;font-size:12px;border-left:1px solid var(--pearl-divider,var(--border));padding-left:12px;min-width:0}.po-latency-ledger dl>div{display:flex;justify-content:space-between;gap:6px;min-width:0}.po-latency-ledger dt{color:var(--muted)}.po-latency-ledger dd{font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}.po-sample-count{font-size:11.5px;color:var(--muted);margin-top:0;white-space:nowrap}.po-secondary{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.65fr);gap:var(--section-gap,14px);align-items:stretch}.po-traffic{padding:16px 18px;display:flex;flex-direction:column}.po-traffic-heading{flex-wrap:wrap;gap:6px 10px}.po-traffic-summary{display:inline-flex;align-items:center;flex-wrap:wrap;gap:4px 10px;padding-left:10px;border-left:1px solid var(--pearl-divider,var(--border));font-size:11.5px;color:var(--muted);min-width:0}.po-traffic-summary b{font-weight:550;color:var(--text);font-variant-numeric:tabular-nums}.po-window-switch{display:flex;gap:2px;align-items:center;margin-left:auto;background:var(--surface-soft);padding:3px;border-radius:7px}.po-window-switch button{font-size:11.5px;line-height:1;padding:5px 6px;border-radius:4px;color:var(--muted)}.po-window-switch button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:0 1px 3px #0000000b}.po-live-values{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:12px 0 0;flex:1;align-content:center}.po-live-values>div{min-width:0}.po-live-values>div+div{border-left:1px solid var(--pearl-divider,var(--border));padding-left:16px}.po-live-values>div>span{font-size:12px;color:var(--muted)}.po-live-values strong{display:block;font-size:30px;letter-spacing:-.045em;font-weight:520;line-height:1.2;margin:3px 0 8px}.po-live-values dl{display:grid;gap:5px;font-size:12px}.po-live-values dl>div{display:flex;align-items:center;justify-content:space-between;gap:8px}.po-live-values dt{color:var(--muted)}.po-live-values dd{font-variant-numeric:tabular-nums}.po-resources{display:flex;flex-direction:column}.po-resources>.po-section-heading{padding:16px 18px 0}.po-resource-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px 22px;padding:14px 18px;flex:1;align-content:center}.po-resource-meter>div:first-child{display:flex;align-items:center;justify-content:space-between;gap:10px}.po-resource-meter>div:first-child>span{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted)}.po-resource-meter strong{font-size:14px;font-weight:540;font-variant-numeric:tabular-nums}.po-capacity-track{height:4px;background:var(--surface-soft);border-radius:2px;overflow:hidden;margin:6px 0 5px}.po-capacity-track>span{height:100%;display:block;background:var(--accent);border-radius:2px;transition:width .25s ease}.po-resource-meter small{font-size:11.5px;color:var(--muted)}.po-connection-row{border-top:1px solid var(--pearl-divider,var(--border));padding-top:10px;min-width:0}.po-connection-row>div:first-child{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--muted)}.po-connection-row strong{font-size:13px;font-weight:520;margin-left:auto;font-variant-numeric:tabular-nums}.po-connection-row p{font-size:11.5px;color:var(--muted);line-height:1.5;margin-top:0}.po-connection-row b{font-weight:500;color:var(--text);font-variant-numeric:tabular-nums}.po-runtime-footer{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--pearl-divider,var(--border));background:color-mix(in srgb,var(--surface-soft) 40%,transparent);border-radius:0 0 calc(var(--radius-panel,14px) - 1px) calc(var(--radius-panel,14px) - 1px)}.po-runtime-footer>div,.po-jobs-button{display:flex;align-items:center;gap:7px;padding:11px 18px;min-width:0;font-size:12px}.po-runtime-footer small{font-size:11.5px;color:var(--muted);margin-left:auto}.po-jobs-button{border-left:1px solid var(--pearl-divider,var(--border));text-align:left}.po-jobs-button:hover{background:var(--surface-soft)}.po-runtime-footer strong{font-weight:550;font-variant-numeric:tabular-nums}.po-inline-error{display:flex;align-items:center;gap:10px;color:var(--danger,#b74751);font-size:12.5px;line-height:1.6}.po-inline-error button{text-decoration:underline;white-space:nowrap}.po-toolbar>.po-inline-error{grid-column:1/-1;justify-content:flex-end;white-space:nowrap;font-size:12.5px;line-height:1.3}.po-traffic>.po-inline-error,.po-muted-note{margin-top:12px;font-size:12px;color:var(--muted)}.po-traffic>.po-inline-error{color:var(--danger,#b74751)}.po-empty{display:flex;align-items:center;justify-content:center;gap:12px;padding:70px 24px;border:1px dashed var(--border);border-radius:14px;color:var(--muted)}.po-job-list{display:grid;gap:12px}.po-job-list article{padding:15px;border:1px solid var(--border);border-radius:10px;background:var(--surface)}.po-job-list header{display:flex;justify-content:space-between;gap:12px;font-size:12px}.po-job-list header strong{overflow-wrap:anywhere;min-width:0}.po-job-list header span{white-space:nowrap;color:var(--muted)}.po-job-list dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:14px;font-size:12px}.po-job-list dt{color:var(--muted);margin-bottom:5px}.po-custom-range{display:grid;gap:16px}.po-custom-range label{display:grid;gap:7px;font-size:12px;color:var(--muted)}.po-custom-range input{min-width:0;width:100%;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--text)}.po-custom-range footer{display:flex;justify-content:flex-end;gap:10px}.po-primary{background:var(--accent);color:white}.po-custom-range button:focus-visible,.pearl-ops-overview :is(button,input,summary):focus-visible{outline:2px solid var(--accent);outline-offset:3px}.pearl-ops-overview button:disabled{opacity:.5;cursor:not-allowed}.is-fullscreen .po-heading h1{font-size:32px}.is-fullscreen .po-health-reading{font-size:72px}.po-spin{animation:po-spin 1s linear infinite}@keyframes po-spin{to{transform:rotate(360deg)}}
@media(max-width:1240px){.po-main{grid-template-columns:minmax(180px,.72fr) minmax(0,2.4fr)}.po-metric-ledger{grid-template-columns:repeat(2,minmax(0,1fr))}.po-metric-ledger>div:nth-child(3){border-left:0}.po-metric-ledger>div:nth-child(n+3){border-top:1px solid var(--border)}.po-latency-body{grid-template-columns:1fr}.po-latency-ledger dl{border-left:0;padding-left:0;grid-template-columns:repeat(2,minmax(0,1fr))}.po-secondary{grid-template-columns:minmax(0,1fr) minmax(0,1.35fr)}.po-window-switch button{padding:5px}.po-runtime-footer{grid-template-columns:1fr}.po-jobs-button{border-left:0;border-top:1px solid var(--border)}}
@media(max-width:900px){.po-main{grid-template-columns:1fr}.po-health{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px}.po-health>.po-section-heading{grid-column:1/-1}.po-health-reading{margin-top:8px}.po-health-state{grid-column:1;margin-top:0}.po-service-checks{grid-column:2;grid-row:2/4;padding-top:8px;margin:0;align-content:center}.po-diagnosis{grid-column:1/-1;margin-top:8px}.po-latency-body{grid-template-columns:1fr}.po-latency-ledger dl{border-left:0;padding-left:0;grid-template-columns:repeat(2,minmax(0,1fr))}.po-secondary{grid-template-columns:1fr}.po-runtime-footer{grid-template-columns:1fr 1fr}.po-jobs-button{border-left:1px solid var(--border);border-top:0}.po-live-values{margin-top:12px}}
@media(max-width:600px){.pearl-ops-overview{gap:14px}.po-heading{align-items:flex-start;flex-direction:column;gap:12px}.po-title-block{flex:0 0 auto;width:100%}.po-heading h1{font-size:24px}.po-controls{width:100%;flex-direction:column-reverse;align-items:stretch;gap:10px}.po-actions{width:100%;justify-content:flex-end}.po-actions>.po-icon-button:first-child{margin-right:auto}.po-toolbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.po-filter-label{display:none}.po-health,.po-traffic{padding:16px}.po-traffic-summary{border-left:0;padding-left:0;flex-basis:100%}.po-performance>.po-section-heading{padding:14px 16px}.po-section-note{max-width:120px}.po-metric-ledger>div{padding:14px 16px}.po-metric-ledger strong{font-size:23px}.po-latency-ledger{grid-template-columns:1fr;padding:0}.po-latency-ledger>section{padding:14px 16px}.po-latency-ledger>section+section{border-left:0;border-top:1px solid var(--border)}.po-latency-ledger dl{grid-template-columns:repeat(3,minmax(0,1fr))}.po-latency-main{margin:0}.po-resource-grid{gap:14px;padding:14px 16px}.po-resources>.po-section-heading{padding:14px 16px 0}.po-runtime-footer{grid-template-columns:1fr}.po-jobs-button{border-left:0;border-top:1px solid var(--border)}.po-runtime-footer>div,.po-jobs-button{padding:12px 16px}.po-job-list dl{grid-template-columns:1fr}.po-toolbar>.po-inline-error{grid-column:1/-1}}
@media(prefers-reduced-motion:reduce){.po-capacity-track>span,.po-button,.po-icon-button{transition:none}.po-spin{animation:none}}
.pearl-ops-overview{container-type:inline-size}
@container(max-width:1120px){.po-latency-body{grid-template-columns:1fr}.po-latency-ledger dl{border-left:0;padding-left:0}}
@container(max-width:1020px){.po-controls{width:100%;justify-content:space-between}}
@container(max-width:600px){.po-heading{align-items:flex-start;flex-direction:column;gap:12px}.po-title-block{flex:0 0 auto;width:100%}.po-controls{width:100%;flex-direction:column-reverse;align-items:stretch;gap:10px}.po-actions{width:100%;justify-content:flex-end}.po-actions>.po-icon-button:first-child{margin-right:auto}.po-toolbar{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}}
.po-health-reading[data-state=normal]{color:var(--success,#329c74)}.po-health-reading[data-state=warning]{color:var(--warning,#c48628)}.po-health-reading[data-state=critical]{color:var(--danger,#d65a67)}.po-health-reading[data-state=idle],.po-health-reading[data-state=unknown]{color:var(--muted)}.po-health-reading>span:last-child{color:var(--muted)}.po-health-reading>.animated-number{color:inherit}.po-health-reading{transition:color .8s ease}.po-live-wave-tps{color:var(--success,#329c74)}
</style>
