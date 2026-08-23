<template>
  <AppLayout>
    <div class="space-y-6 pb-12">
      <section
        class="card overflow-hidden !rounded-3xl !border-0 p-0 shadow-sm ring-1 ring-gray-900/5 dark:!bg-dark-800 dark:ring-dark-700"
      >
        <header class="flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 px-5 py-4 dark:border-dark-700 sm:px-6">
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300">
                <Icon name="chart" size="sm" />
              </span>
              <h1 class="text-xl font-black text-gray-900 dark:text-white">{{ t('channelMonitorV2.title') }}</h1>
              <span class="badge badge-primary">{{ t('channelMonitorV2.cardView') }}</span>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span class="inline-flex h-2 w-2 rounded-full" :class="loading || refreshing ? 'bg-gray-400' : 'bg-emerald-500'" aria-hidden="true"></span>
              <span v-if="refreshing" class="inline-flex items-center gap-1 text-primary-600 dark:text-primary-300">
                <LoadingSpinner size="sm" />
                {{ t('channelMonitorV2.updating') }}
              </span>
              <span v-else-if="coverage?.data_through">
                {{ t('channelMonitorV2.updatedTo', { time: formatTime(coverage.data_through) }) }}
              </span>
              <span v-else>{{ t('common.loading') }}</span>
              <span v-if="coverage && !coverage.coverage_complete" class="badge badge-warning">
                {{ t('channelMonitorV2.partialCoverage') }}
              </span>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <RouterLink
              to="/monitor"
              class="btn btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs"
            >
              <Icon name="grid" size="sm" />
              {{ t('channelMonitorV2.matrixView') }}
            </RouterLink>
            <button
              type="button"
              class="btn btn-icon inline-flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-gray-500 hover:bg-gray-200 disabled:opacity-50 dark:bg-dark-700 dark:text-gray-300 dark:hover:bg-dark-600"
              :title="t('common.refresh')"
              :disabled="loading || refreshing"
              @click="reload(false)"
            >
              <Icon name="refresh" size="sm" :class="loading || refreshing ? 'animate-spin' : ''" />
            </button>
          </div>
        </header>

        <div class="flex flex-nowrap items-center gap-2 overflow-x-auto px-4 py-3 sm:px-5">
          <div class="tabs inline-flex shrink-0" role="group" :aria-label="t('channelMonitorV2.timeRange')">
            <button
              v-for="option in ranges"
              :key="option.value"
              type="button"
              class="tab !px-2.5 !py-1.5 text-xs"
              :class="filter.range === option.value ? 'tab-active' : ''"
              @click="setRange(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <span class="hidden h-5 w-px shrink-0 bg-gray-200 dark:bg-dark-700 sm:block" aria-hidden="true"></span>
          <FilterMultiSelect
            v-model="filter.platforms"
            compact
            :label="t('channelMonitorV2.filters.platform')"
            :all-label="t('channelMonitorV2.filters.allPlatforms')"
            :options="platformOptions"
          />
          <FilterMultiSelect
            v-model="selectedGroupIds"
            compact
            :label="t('channelMonitorV2.filters.group')"
            :all-label="t('channelMonitorV2.filters.allGroups')"
            :options="groupOptions"
          />
          <FilterMultiSelect
            v-model="filter.models"
            compact
            :label="t('channelMonitorV2.filters.model')"
            :all-label="t('channelMonitorV2.filters.allModels')"
            :options="modelOptions"
          />
          <Select
            v-model="groupBy"
            :options="groupByOptions"
            :placeholder="t('channelMonitorV2.groupBy.label')"
            class="w-[9rem] shrink-0"
          />
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0 !px-2 !py-1 text-xs"
            :disabled="!hasDimensionFilter"
            :class="!hasDimensionFilter ? 'opacity-40' : ''"
            @click="clearDimensions"
          >
            {{ t('channelMonitorV2.clearFilters') }}
          </button>
        </div>
      </section>

      <section v-if="loading && !cards.length" class="space-y-5">
        <div v-for="section in 2" :key="section" class="space-y-2">
          <div class="h-5 w-28 animate-pulse rounded bg-gray-200 dark:bg-dark-700" />
          <div class="platform-card-grid grid gap-3">
            <div v-for="index in 6" :key="index" class="h-[270px] animate-pulse rounded-2xl bg-gray-100 dark:bg-dark-800/70" />
          </div>
        </div>
      </section>

      <section v-else-if="cardSections.length" class="space-y-5">
        <section v-for="section in cardSections" :key="section.platform" class="space-y-2">
          <header class="flex items-center gap-2 px-1">
            <span class="h-2 w-2 rounded-full bg-blue-500" aria-hidden="true"></span>
            <h2 class="text-sm font-bold text-gray-700 dark:text-gray-200">{{ section.label }}</h2>
            <span class="text-xs tabular-nums text-gray-400 dark:text-gray-500">{{ section.cards.length }}</span>
          </header>
          <div class="platform-card-grid grid gap-3">
            <article
              v-for="card in section.cards"
              :key="card.key"
              class="monitor-card overflow-hidden rounded-2xl border bg-white shadow-sm transition-shadow hover:shadow-md dark:bg-dark-800"
              :class="borderClass(card.row.health, card.row.metrics.request_count, cardUnavailable(card.row))"
            >
          <div class="flex items-start justify-between gap-2 px-3 pb-3 pt-3">
            <div class="min-w-0">
              <div class="flex min-w-0 items-center gap-2">
                <span class="status-dot" :class="healthClass(card.row.health, card.row.metrics.request_count, cardUnavailable(card.row))" aria-hidden="true"></span>
                <h2 class="truncate text-base font-bold text-gray-900 dark:text-white" :title="card.title">{{ card.title }}</h2>
              </div>
              <div class="mt-1 flex min-w-0 flex-wrap items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
                <span class="min-w-0 truncate" :title="card.subtitle">{{ card.subtitle }}</span>
                <span
                  v-if="card.row.group_id && formatMultiplier(card.row.rate_multiplier)"
                  class="inline-flex shrink-0 items-center rounded-md border border-sky-200/80 bg-sky-50/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-sky-700 dark:border-sky-900/70 dark:bg-sky-900/20 dark:text-sky-300"
                >
                  {{ t('channelMonitorV2.rateMultiplier', { value: formatMultiplier(card.row.rate_multiplier) }) }}
                </span>
              </div>
            </div>
            <span class="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold" :class="statusBadgeClass(card.row.health, card.row.metrics.request_count, cardUnavailable(card.row))">
              {{ statusLabel(card.row.health, card.row.metrics.request_count, cardUnavailable(card.row)) }}
            </span>
          </div>

          <div class="grid grid-cols-2 gap-2 border-t border-gray-100 px-3 py-3 dark:border-dark-700">
            <div>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ t('channelMonitorV2.successRate') }}</p>
              <p class="mt-1 text-2xl font-black tracking-tight" :class="valueClass(card.row.health, card.row.metrics.request_count, cardUnavailable(card.row))">{{ successRate(card.row.metrics) }}</p>
            </div>
            <div>
              <p class="text-xs text-gray-500 dark:text-gray-400">{{ t('channelMonitorV2.healthScore') }}</p>
              <p class="mt-1 text-2xl font-black tracking-tight text-gray-900 dark:text-white">{{ score(card.row.health) }}</p>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-x-2 gap-y-2 border-t border-gray-100 px-3 py-3 dark:border-dark-700 sm:grid-cols-4">
            <div>
              <p class="metric-label">{{ t('channelMonitorV2.avgTtft') }}</p>
              <p class="metric-value">{{ formatMs(card.row.metrics.ttft.avg_ms) }}</p>
            </div>
            <div>
              <p class="metric-label">{{ t('channelMonitorV2.avgDuration') }}</p>
              <p class="metric-value">{{ formatMs(card.row.metrics.duration.avg_ms) }}</p>
            </div>
            <div v-if="showThroughput">
              <p class="metric-label">{{ t('channelMonitorV2.metrics.tps') }}</p>
              <p class="metric-value">{{ formatTps(card.row.metrics.tpm) }}</p>
            </div>
            <div>
              <p class="metric-label">{{ t('channelMonitorV2.metrics.cacheRate') }}</p>
              <p class="metric-value">{{ formatPercent(card.row.metrics.cache_rate) }}</p>
            </div>
          </div>

          <div class="border-t border-gray-100 px-3 pb-3 pt-3 dark:border-dark-700">
            <div class="mb-2 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span>{{ t('channelMonitorV2.timeline') }}</span>
              <span class="tabular-nums">{{ bucketLabel }}</span>
            </div>
            <div class="timeline-grid" :aria-label="t('channelMonitorV2.timelineAria', { name: card.title })">
              <span
                v-for="slot in timelineSlots(card.row.buckets)"
                :key="slot.key"
                class="timeline-cell"
                :class="slot.bucket ? healthClass(slot.bucket.health, slot.bucket.metrics.request_count, cardUnavailable(card.row)) : 'health-unknown'"
                :title="timelineSlotTooltip(slot)"
                :tabindex="slot.bucket ? 0 : undefined"
              ></span>
            </div>
            <div class="mt-2 flex items-center justify-between gap-2 text-[11px] text-gray-400 dark:text-gray-500">
              <span>{{ card.startLabel }}</span>
              <span>{{ card.endLabel }}</span>
            </div>
          </div>
            </article>
          </div>
        </section>
      </section>

      <section v-else class="card flex min-h-[320px] items-center justify-center !rounded-3xl !border-0 text-center shadow-sm ring-1 ring-gray-900/5 dark:!bg-dark-800 dark:ring-dark-700">
        <div>
          <Icon name="chart" size="lg" class="mx-auto text-gray-300 dark:text-dark-500" />
          <h2 class="mt-3 text-base font-semibold text-gray-700 dark:text-gray-200">{{ t('channelMonitorV2.empty.title') }}</h2>
          <p class="mt-1 text-sm text-gray-400 dark:text-dark-400">{{ t('channelMonitorV2.empty.description') }}</p>
        </div>
      </section>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Select from '@/components/common/Select.vue'
import FilterMultiSelect from '@/features/channel-monitor-v2/FilterMultiSelect.vue'
import * as api from '@/api/channelMonitorV2'
import type {
  HealthState,
  MonitorDimensions,
  MonitorFilter,
  MonitorHealth,
  MonitorMatrixBucket,
  MonitorMatrixGroupBy,
  MonitorMatrixRow,
  MonitorRange,
  MonitorSnapshot,
} from '@/api/channelMonitorV2'
import {
  formatLatencyPrivacy,
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorTokensPerSecond,
  healthScoreClass,
} from '@/features/channel-monitor-v2/monitorFormat'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { isChannelMonitorThroughputHidden } from '@/utils/featureFlags'

type CardView = { key: string; title: string; subtitle: string; startLabel: string; endLabel: string; row: MonitorMatrixRow }
type CardSection = { platform: string; label: string; cards: CardView[] }
const DEFAULT_PLATFORM_ORDER = ['openai', 'anthropic', 'grok', 'gemini']

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const appStore = useAppStore()
const isAdmin = computed(() => authStore.isAdmin)
const showThroughput = computed(() => isAdmin.value || !isChannelMonitorThroughputHidden())
const ranges = computed(() => [
  { value: '90m' as MonitorRange, label: t('channelMonitorV2.ranges.90m') },
  { value: '24h' as MonitorRange, label: t('channelMonitorV2.ranges.24h') },
  { value: '7d' as MonitorRange, label: t('channelMonitorV2.ranges.7d') },
  { value: '30d' as MonitorRange, label: t('channelMonitorV2.ranges.30d') },
])
const groupByOptions = computed(() => [
  { value: 'platform_group' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroup') },
  { value: 'platform' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platform') },
  { value: 'platform_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformModel') },
  { value: 'platform_group_model' as MonitorMatrixGroupBy, label: t('channelMonitorV2.groupBy.platformGroupModel') },
])

const filter = ref<MonitorFilter>({
  range: parseRange(route.query.range),
  platforms: csv(route.query.platform),
  groupIds: csv(route.query.group).map(Number).filter(Boolean),
  models: csv(route.query.model),
})
const groupBy = ref<MonitorMatrixGroupBy>(parseGroupBy(route.query.group_by))
const dimensions = ref<MonitorDimensions>({ platforms: [], groups: [], models: [] })
const matrixRows = ref<MonitorMatrixRow[]>([])
const snapshot = ref<MonitorSnapshot | null>(null)
const loading = ref(false)
const refreshing = ref(false)
let controller: AbortController | null = null
let sequence = 0
let autoRefreshTimer: number | null = null

const coverage = computed(() => snapshot.value?.coverage || null)
const hasDimensionFilter = computed(() => filter.value.platforms.length + filter.value.groupIds.length + filter.value.models.length > 0)
const selectedPlatforms = computed(() => new Set(filter.value.platforms))
const platformOptions = computed(() => dimensions.value.platforms.map((item) => ({ value: item.value, label: item.label })))
const groupOptions = computed(() => dimensions.value.groups
  .filter((item) => selectedPlatforms.value.size === 0 || !item.platform || selectedPlatforms.value.has(item.platform))
  .map((item) => ({ value: String(item.id), label: item.platform ? `${item.platform} / ${item.name || `#${item.id}`}` : item.name || `#${item.id}` })))
const modelOptions = computed(() => dimensions.value.models
  .filter((item) => selectedPlatforms.value.size === 0 || !item.platform || selectedPlatforms.value.has(item.platform))
  .map((item) => ({ value: item.value, label: item.platform && !item.label.includes(item.platform) ? `${item.platform} / ${item.label}` : item.label })))
const selectedGroupIds = computed({
  get: () => filter.value.groupIds.map(String),
  set: (value: string[]) => { filter.value.groupIds = value.map(Number).filter((id) => Number.isInteger(id) && id > 0) },
})
const cards = computed<CardView[]>(() => {
  const rows = matrixRows.value.filter((row) => groupBy.value.startsWith('platform_group') ? row.group_id != null && Number(row.group_id) > 0 : true)
  return rows.map((row) => {
    const title = row.group_name || row.model || row.platform
    const subtitleParts = [row.platform]
    if (row.model && row.model !== title) subtitleParts.push(row.model)
    return {
      key: `${row.platform}:${row.group_id || ''}:${row.model || ''}`,
      title,
      subtitle: subtitleParts.filter(Boolean).join(' / '),
      startLabel: formatTime(timelineSlotStart(row.buckets)),
      endLabel: formatTime(timelineSlotEnd(row.buckets)),
      row,
    }
  }).sort((left, right) => cardStatusSortKey(left.row) - cardStatusSortKey(right.row) || left.title.localeCompare(right.title))
})
const cardSections = computed<CardSection[]>(() => {
  const sections = new Map<string, CardView[]>()
  for (const card of cards.value) {
    const platform = card.row.platform || 'unknown'
    const section = sections.get(platform)
    if (section) section.push(card)
    else sections.set(platform, [card])
  }
  return Array.from(sections, ([platform, sectionCards]) => ({
    platform,
    label: platformLabel(platform),
    cards: sectionCards,
  })).sort((a, b) => platformSortKey(a.platform) - platformSortKey(b.platform) || a.label.localeCompare(b.label))
})
const bucketLabel = computed(() => {
  const seconds = coverage.value?.bucket_seconds || 0
  if (seconds >= 86400) return t('channelMonitorV2.bucket.days', { count: Math.round(seconds / 86400) })
  if (seconds >= 3600) return t('channelMonitorV2.bucket.hours', { count: Math.round(seconds / 3600) })
  return t('channelMonitorV2.bucket.minutes', { count: Math.max(1, Math.round(seconds / 60)) })
})

function csv(value: unknown) { return typeof value === 'string' ? value.split(',').filter(Boolean) : [] }
function parseRange(value: unknown): MonitorRange { return ['90m', '24h', '7d', '30d'].includes(String(value)) ? value as MonitorRange : '90m' }
function parseGroupBy(value: unknown): MonitorMatrixGroupBy {
  const allowed: MonitorMatrixGroupBy[] = ['platform', 'platform_group', 'platform_model', 'platform_group_model']
  return allowed.includes(value as MonitorMatrixGroupBy) ? value as MonitorMatrixGroupBy : 'platform_group'
}
function syncQuery() {
  void router.replace({ query: {
    range: filter.value.range,
    platform: filter.value.platforms.join(',') || undefined,
    group: filter.value.groupIds.join(',') || undefined,
    model: filter.value.models.join(',') || undefined,
    group_by: groupBy.value,
  } })
}
async function loadData(silent = true) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  const id = ++sequence
  refreshing.value = true
  if (!silent) loading.value = true
  try {
    const rangeOnly: MonitorFilter = { range: filter.value.range, platforms: [], groupIds: [], models: [] }
    const [nextDimensions, nextSnapshot, nextMatrix] = await Promise.all([
      api.getDimensions(rangeOnly, isAdmin.value, request.signal),
      api.getSnapshot(filter.value, isAdmin.value, request.signal),
      api.getMatrix(filter.value, groupBy.value, isAdmin.value, request.signal),
    ])
    if (id !== sequence) return
    dimensions.value = nextDimensions
    snapshot.value = nextSnapshot
    matrixRows.value = nextMatrix.items || []
    scheduleAutoRefresh()
  } catch (error) {
    const detail = error as { name?: string; code?: string }
    if (!['AbortError', 'CanceledError', 'ERR_CANCELED'].includes(detail.name || detail.code || '')) {
      appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.loadFailed')))
    }
  } finally {
    if (id === sequence) {
      loading.value = false
      refreshing.value = false
    }
  }
}
function scheduleAutoRefresh() {
  if (autoRefreshTimer) window.clearInterval(autoRefreshTimer)
  const seconds = Math.max(60, snapshot.value?.config?.refresh_interval_seconds || 300)
  autoRefreshTimer = window.setInterval(() => { if (!loading.value && !refreshing.value) void loadData(true) }, seconds * 1000)
}
function refreshWhenActive() {
  if (document.visibilityState === 'visible' && !loading.value && !refreshing.value) void loadData(true)
}
function reload(silent = true) { return loadData(silent) }
function setRange(value: MonitorRange) { filter.value.range = value }
function clearDimensions() { filter.value = { ...filter.value, platforms: [], groupIds: [], models: [] } }
function successRate(metrics: MonitorMatrixRow['metrics']) {
  return metrics.request_count > 0
    ? formatMonitorPercent(metrics.success_requests / metrics.request_count)
    : formatMonitorPercent(1 - metrics.error_rate)
}
function formatPercent(value: number) { return formatMonitorPercent(value) }
function formatMs(value: number | null | undefined) { return formatMonitorMs(value) }
function formatTps(value: number | null | undefined) { return formatMonitorTokensPerSecond(value) }
function formatMultiplier(value: number | null | undefined) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return ''
  return `${parsed.toFixed(4).replace(/\.?0+$/, '')}x`
}
function timelineBuckets(buckets: MonitorMatrixBucket[]) { return buckets.slice(-18) }
type TimelineSlot = { key: string; bucket?: MonitorMatrixBucket }
function timelineSlots(buckets: MonitorMatrixBucket[]): TimelineSlot[] {
  const visible = timelineBuckets(buckets)
  if (!visible.length) return Array.from({ length: 18 }, (_, index) => ({ key: `empty-${index}` }))
  const slots: TimelineSlot[] = []
  const byStart = new Map(visible.map((bucket) => [new Date(bucket.bucket_start).getTime(), bucket]))
  const bucketMs = Math.max(60_000, (coverage.value?.bucket_seconds || 300) * 1000)
  const requestedEnd = coverage.value?.requested_end ? new Date(coverage.value.requested_end).getTime() : NaN
  const latest = Number.isFinite(requestedEnd)
    ? Math.floor(requestedEnd / bucketMs) * bucketMs
    : new Date(visible[visible.length - 1].bucket_start).getTime() + bucketMs
  const start = latest - 18 * bucketMs
  for (let index = 0; index < 18; index += 1) {
    const timestamp = start + index * bucketMs
    slots.push({ key: new Date(timestamp).toISOString(), bucket: byStart.get(timestamp) })
  }
  return slots
}
function timelineSlotStart(buckets: MonitorMatrixBucket[]) {
  const key = timelineSlots(buckets)[0]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.requested_start || ''
}
function timelineSlotEnd(buckets: MonitorMatrixBucket[]) {
  const slots = timelineSlots(buckets)
  const key = slots[slots.length - 1]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.data_through || ''
}
function timelineSlotTooltip(slot: TimelineSlot) {
  return slot.bucket ? bucketTooltip(slot.bucket) : t('channelMonitorV2.timelineMissing')
}
function platformSortKey(platform: string) {
  const configured = snapshot.value?.config?.platforms
    ?.filter((item) => Number(item.sort_order) > 0)
    .sort((left, right) => Number(left.sort_order) - Number(right.sort_order))
    .map((item) => item.platform.toLowerCase())
  const order = configured?.length ? configured : DEFAULT_PLATFORM_ORDER
  const index = order.indexOf(platform.toLowerCase())
  return index >= 0 ? index : order.length + 1
}
function cardUnavailable(row: MonitorMatrixRow) {
  return row.group_id != null && Number(row.available_accounts ?? 0) <= 0
}
function cardHasNoData(row: MonitorMatrixRow) {
  return Number(row.metrics.request_count || 0) <= 0 && Number(row.metrics.token_count || 0) <= 0
}
function cardStatusSortKey(row: MonitorMatrixRow) {
  if (cardUnavailable(row)) return 3
  const state = healthClass(row.health, row.metrics.request_count).replace('health-', '')
  if (state === 'healthy' || /^score(?:[7-9]|10)$/.test(state)) return 0
  if (state === 'warning' || /^score[4-6]$/.test(state)) return 1
  if (state === 'critical' || /^score[0-3]$/.test(state)) return 2
  if (cardHasNoData(row)) return 3
  return 3
}
function platformLabel(platform: string) {
  const labels: Record<string, string> = {
    anthropic: 'Anthropic',
    deepseek: 'DeepSeek',
    gemini: 'Gemini',
    grok: 'Grok',
    kimi: 'Kimi',
    openai: 'OpenAI',
    zhipu: '智谱',
  }
  return labels[platform.toLowerCase()] || platform
}
function formatTime(value: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat(locale.value || undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
function score(health: MonitorHealth) { return health.score == null ? '-' : Math.round(health.score).toString() }
function healthClass(health: MonitorHealth | HealthState, requestCount: number, unavailable = false) {
  if (unavailable) return 'health-critical'
  return typeof health === 'string' ? `health-${health}` : health.score != null ? healthScoreClass(health, 'overall', requestCount) : `health-${health.overall || 'unknown'}`
}
function statusLabel(health: MonitorHealth, requestCount: number, unavailable = false) {
  const state = healthClass(health, requestCount, unavailable).replace('health-', '')
  if (state === 'healthy' || /^score(?:[7-9]|10)$/.test(state)) return t('channelMonitorV2.status.healthy')
  if (state === 'warning' || /^score[4-6]$/.test(state)) return t('channelMonitorV2.status.warning')
  if (state === 'critical' || /^score[0-3]$/.test(state)) return t('channelMonitorV2.status.critical')
  return t('channelMonitorV2.status.unknown')
}
function statusBadgeClass(health: MonitorHealth, requestCount: number, unavailable = false) {
  const state = healthClass(health, requestCount, unavailable).replace('health-', '')
  if (state === 'healthy' || /^score(?:[7-9]|10)$/.test(state)) return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-900/20 dark:text-emerald-300'
  if (state === 'warning' || /^score[4-6]$/.test(state)) return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-300'
  if (state === 'critical' || /^score[0-3]$/.test(state)) return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-900/20 dark:text-rose-300'
  return 'border-gray-200 bg-gray-50 text-gray-500 dark:border-dark-700 dark:bg-dark-900/40 dark:text-gray-400'
}
function valueClass(health: MonitorHealth, requestCount: number, unavailable = false) {
  const state = healthClass(health, requestCount, unavailable).replace('health-', '')
  if (state === 'critical' || /^score[0-3]$/.test(state)) return 'text-rose-600 dark:text-rose-400'
  if (state === 'warning' || /^score[4-6]$/.test(state)) return 'text-amber-600 dark:text-amber-400'
  if (state === 'healthy' || /^score(?:[7-9]|10)$/.test(state)) return 'text-emerald-600 dark:text-emerald-400'
  return 'text-gray-500 dark:text-gray-400'
}
function borderClass(health: MonitorHealth, requestCount: number, unavailable = false) {
  const state = healthClass(health, requestCount, unavailable).replace('health-', '')
  if (state === 'critical' || /^score[0-3]$/.test(state)) return 'border-rose-200 dark:border-rose-900/50'
  if (state === 'warning' || /^score[4-6]$/.test(state)) return 'border-amber-200 dark:border-amber-900/50'
  if (state === 'healthy' || /^score(?:[7-9]|10)$/.test(state)) return 'border-emerald-200 dark:border-emerald-900/50'
  return 'border-gray-200 dark:border-dark-700'
}
function bucketTooltip(bucket: MonitorMatrixBucket) {
  return [formatTime(bucket.bucket_start), t('channelMonitorV2.metrics.successRateValue', { value: successRate(bucket.metrics) }), t('channelMonitorV2.metrics.ttftValue', { value: formatLatencyPrivacy(bucket.metrics.ttft.p50_ms, bucket.metrics.ttft.p90_ms, bucket.metrics.ttft.avg_ms, bucket.metrics.ttft.p95_ms) }), t('channelMonitorV2.metrics.cacheRateValue', { value: formatPercent(bucket.metrics.cache_rate) })].join(' · ')
}

watch(filter, () => { syncQuery(); void loadData(true) }, { deep: true })
watch(groupBy, () => { syncQuery(); void loadData(true) })
onMounted(() => {
  void loadData(false)
  window.addEventListener('focus', refreshWhenActive)
  document.addEventListener('visibilitychange', refreshWhenActive)
})
onBeforeUnmount(() => {
  controller?.abort()
  if (autoRefreshTimer) window.clearInterval(autoRefreshTimer)
  window.removeEventListener('focus', refreshWhenActive)
  document.removeEventListener('visibilitychange', refreshWhenActive)
})
</script>

<style scoped>
.platform-card-grid { grid-template-columns: repeat(1, minmax(0, 1fr)); }
@media (min-width: 640px) { .platform-card-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 900px) { .platform-card-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1100px) { .platform-card-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.status-dot { display: inline-block; width: 0.55rem; height: 0.55rem; flex: none; border-radius: 9999px; }
.health-score10 { background: #16a34a; }
.health-score9 { background: #22c55e; }
.health-score8 { background: #4ade80; }
.health-score7 { background: #a3e635; }
.health-score6 { background: #facc15; }
.health-score5 { background: #fbbf24; }
.health-score4 { background: #f59e0b; }
.health-score3 { background: #f97316; }
.health-score2 { background: #fb7185; }
.health-score1 { background: #f87171; }
.health-score0 { background: #ef4444; }
.health-healthy { background: #22c55e; }
.health-warning { background: #f59e0b; }
.health-critical { background: #ef4444; }
.health-unknown { background: #9ca3af; }
.metric-label { color: rgb(107 114 128); font-size: 0.7rem; line-height: 1rem; }
.dark .metric-label { color: rgb(156 163 175); }
.metric-value { margin-top: 0.2rem; color: rgb(55 65 81); font-size: 0.85rem; font-weight: 650; line-height: 1.25rem; font-variant-numeric: tabular-nums; }
.dark .metric-value { color: rgb(229 231 235); }
.timeline-grid { display: grid; grid-template-columns: repeat(18, minmax(0, 1fr)); gap: 0.22rem; min-height: 1rem; }
.timeline-cell { min-width: 0; min-height: 1rem; border-radius: 0.25rem; outline-offset: 2px; }
.timeline-cell.health-score10 { background: #16a34a; }
.timeline-cell.health-score9 { background: #22c55e; }
.timeline-cell.health-score8 { background: #4ade80; }
.timeline-cell.health-score7 { background: #a3e635; }
.timeline-cell.health-score6 { background: #facc15; }
.timeline-cell.health-score5 { background: #fbbf24; }
.timeline-cell.health-score4 { background: #f59e0b; }
.timeline-cell.health-score3 { background: #f97316; }
.timeline-cell.health-score2 { background: #fb7185; }
.timeline-cell.health-score1 { background: #f87171; }
.timeline-cell.health-score0 { background: #ef4444; }
.timeline-cell.health-healthy { background: #22c55e; }
.timeline-cell.health-warning { background: #f59e0b; }
.timeline-cell.health-critical { background: #ef4444; }
.timeline-cell.health-unknown { background: #9ca3af; opacity: 0.55; }
@media (max-width: 640px) { .timeline-grid { grid-template-columns: repeat(18, minmax(0, 1fr)); } }
</style>
