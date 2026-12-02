<template>
  <AppLayout>
    <PearlSupportSurface>
    <div class="channel-status-cards-page space-y-6 pb-6">
      <section
        class="pearl-service-shell channel-monitor-cards-shell"
      >
        <header class="pearl-service-header channel-monitor-cards-toolbar">
          <div class="min-w-0">
            <div>
              <p class="pearl-service-eyebrow">CHANNEL HEALTH</p>
              <h1 class="pearl-service-title inline-flex flex-wrap items-center gap-2.5">
                <span>{{ t('nav.channelStatus') }}</span>
                <PearlLiveBars
                  :bars="4"
                  speed="calm"
                  :tone="loadError || dataIsStale ? 'warning' : 'accent'"
                />
              </h1>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span class="pearl-live-dot" :class="loadError || dataIsStale ? 'is-danger' : ''" aria-hidden="true"></span>
              <span v-if="refreshing" class="inline-flex items-center gap-1 text-primary-600 dark:text-primary-300">
                <LoadingSpinner size="sm" />
                {{ t('channelMonitorV2.updating') }}
              </span>
              <span v-else-if="coverage?.data_through">
                {{ t('channelMonitorV2.updatedTo', { time: formatTime(coverage.data_through) }) }}
              </span>
              <span v-else>{{ t(loading ? 'common.loading' : 'channelMonitorV2.status.unknown') }}</span>
              <span v-if="coverage && !coverage.coverage_complete" class="badge badge-warning">
                {{ t('channelMonitorV2.partialCoverage') }}
              </span>
              <span v-if="dataIsStale" class="badge badge-warning">{{ t('channelMonitorV2.history.delayed') }}</span>
            </div>
          </div>

          <div class="pearl-service-actions">
            <ChannelMonitorViewSwitch current="cards" />
            <button
              type="button"
              class="btn btn-secondary btn-icon inline-flex h-9 w-9 items-center justify-center rounded-lg disabled:opacity-50"
              :title="t('common.refresh')"
              :disabled="loading || refreshing"
              @click="reload()"
            >
              <Icon name="refresh" size="sm" :class="loading || refreshing ? 'animate-spin' : ''" />
            </button>
          </div>
        </header>

        <div class="pearl-service-filters">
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

      <div v-if="cards.length" class="monitor-overview-ribbon">
        <div class="ribbon-metrics-grid">
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ isZh ? '观测单元' : 'Tracked Units' }}</span>
            <strong class="ribbon-metric-value">{{ overviewStats.total }}</strong>
            <span class="ribbon-metric-sub">{{ cardSections.length }} {{ isZh ? '个平台' : 'platforms' }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ t('channelMonitorV2.history.status.healthy') }}</span>
            <strong class="ribbon-metric-value text-emerald-600 dark:text-emerald-400">{{ overviewStats.healthy }}</strong>
            <span class="ribbon-metric-sub">{{ overviewStats.healthyRatio }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ isZh ? '波动与异常' : 'Attention' }}</span>
            <strong
              class="ribbon-metric-value"
              :class="overviewStats.attention > 0 ? 'text-amber-600 dark:text-amber-400' : ''"
            >{{ overviewStats.attention }}</strong>
            <span class="ribbon-metric-sub">{{ overviewStats.attention > 0 ? (isZh ? '建议排查' : 'Needs check') : (isZh ? '运行平稳' : 'All steady') }}</span>
          </div>
          <div class="ribbon-metric-cell">
            <span class="ribbon-metric-label">{{ t('channelMonitorV2.metrics.cacheRate') }}</span>
            <strong class="ribbon-metric-value">{{ overviewStats.avgCacheRate }}</strong>
            <span class="ribbon-metric-sub">{{ bucketLabel }}</span>
          </div>
        </div>
        <div class="ribbon-health-bar" aria-hidden="true">
          <span v-if="overviewStats.healthyPct > 0" class="health-healthy" :style="{ width: `${overviewStats.healthyPct}%` }" />
          <span v-if="overviewStats.warningPct > 0" class="health-warning" :style="{ width: `${overviewStats.warningPct}%` }" />
          <span v-if="overviewStats.criticalPct > 0" class="health-critical" :style="{ width: `${overviewStats.criticalPct}%` }" />
          <span v-if="overviewStats.unknownPct > 0" class="health-unknown" :style="{ width: `${overviewStats.unknownPct}%` }" />
        </div>
      </div>

      <section v-if="loadError" class="composition-section composition-wide card flex flex-wrap items-center justify-between gap-3 border-amber-300 p-4" role="alert">
        <p class="text-sm">{{ t(cards.length ? 'channelMonitorV2.refreshFailed' : 'channelMonitorV2.refreshFailedEmpty') }}</p>
        <button type="button" class="btn btn-secondary" :disabled="loading || refreshing" @click="reload(false)">{{ t('common.tryAgain') }}</button>
      </section>

      <div v-if="cards.length" class="composition-section monitor-history-legend flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-gray-500 dark:text-gray-400">
        <span v-for="state in healthStates" :key="state" class="inline-flex items-center gap-1.5">
          <span class="status-dot" :class="`health-${state}`" aria-hidden="true"></span>{{ t(`channelMonitorV2.history.status.${state}`) }}
        </span>
        <details class="ml-auto w-full sm:w-auto">
          <summary class="cursor-pointer select-none text-[11px] font-medium text-[var(--accent)]">
            {{ isZh ? '统计口径与可用性说明' : 'Methodology & notice' }}
          </summary>
          <div class="mt-2 space-y-1 text-xs">
            <p>{{ t('channelMonitorV2.history.explanation', { warning: formatPercent(1 - outcomeThresholds.warning), critical: formatPercent(1 - outcomeThresholds.critical) }) }}</p>
            <p class="font-medium text-gray-700 dark:text-gray-200">{{ t('channelMonitorV2.history.availabilityUnverified') }}</p>
          </div>
        </details>
      </div>

      <section v-if="loading && !cards.length" class="composition-section composition-wide space-y-3" role="status" :aria-label="t('common.loading')">
        <div class="pearl-loading-block h-5 w-28" aria-hidden="true" />
        <div class="pearl-service-grid platform-card-grid" aria-hidden="true">
          <div v-for="index in 6" :key="index" class="monitor-card pearl-monitor-card p-4 space-y-5">
            <div class="flex justify-between gap-4"><span class="pearl-loading-block h-5 w-32" /><span class="pearl-loading-block h-5 w-12" /></div>
            <div class="grid grid-cols-3 gap-3"><span v-for="metric in 3" :key="metric" class="pearl-loading-block h-12" /></div>
            <div class="pearl-loading-block h-14" />
            <div class="pearl-loading-block h-3 w-2/3" />
          </div>
        </div>
      </section>

      <section v-else-if="cardSections.length" class="composition-section space-y-6">
        <section v-for="section in cardSections" :key="section.platform" class="space-y-3">
          <header class="platform-section-header">
            <span class="platform-icon-well">
              <ProviderIcon :provider="section.platform" :size="18" class="shrink-0 text-gray-700 dark:text-gray-200" />
            </span>
            <h2 class="platform-section-title">{{ section.label }}</h2>
            <span class="platform-count-pill">{{ section.cards.length }}</span>
            <span class="platform-section-rule" aria-hidden="true"></span>
          </header>
          <div class="pearl-service-grid platform-card-grid pearl-stagger">
            <article
              v-for="card in section.cards"
              :key="card.key"
              class="monitor-card pearl-monitor-card"
              :data-status="outcomeStatus(card.row.metrics, card.row.health)"
            >
              <div class="monitor-card-head">
                <div class="min-w-0">
                  <h2 class="truncate text-base font-bold text-gray-900 dark:text-white" :title="card.title">{{ card.title }}</h2>
                  <div class="mt-1 flex min-w-0 items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <p class="min-w-0 truncate" :title="card.subtitle">{{ card.subtitle }}</p>
                    <span
                      v-if="card.multiplier != null"
                      class="monitor-multiplier-pill"
                    >
                      {{ t('channelMonitorV2.multiplier', { value: formatMultiplier(card.multiplier) }) }}
                    </span>
                  </div>
                </div>
                <div class="monitor-card-status-col">
                  <span
                    class="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold inline-flex items-center gap-1"
                    :class="`monitor-status-badge monitor-status-${outcomeStatus(card.row.metrics, card.row.health)}`"
                    :title="outcomeTooltip(card.row.metrics, card.row.health)"
                  >
                    <i class="status-badge-dot" aria-hidden="true" />
                    {{ t(`channelMonitorV2.history.status.${outcomeStatus(card.row.metrics, card.row.health)}`) }}
                  </span>
                  <span class="monitor-window-tag">{{ t('channelMonitorV2.history.window', { range: t(`channelMonitorV2.ranges.${loadedRange}`) }) }}</span>
                </div>
              </div>

              <div class="monitor-rate-panel">
                <div class="monitor-rate-cell" :title="outcomeTooltip(card.row.metrics, card.row.health)">
                  <p class="monitor-rate-label">{{ t('channelMonitorV2.history.filteredSuccessRate') }}</p>
                  <p class="mt-1 text-2xl font-black tracking-tight" :class="`monitor-value-${outcomeStatus(card.row.metrics, card.row.health)}`">{{ filteredSuccessRate(card.row.metrics, card.row.health) }}</p>
                </div>
                <div class="monitor-rate-cell monitor-rate-cell-observed" :title="t('channelMonitorV2.history.outcomeExplanation')">
                  <p class="monitor-rate-label">{{ t('channelMonitorV2.history.allRequestSuccessRate') }}</p>
                  <p class="monitor-observed-value mt-1 text-2xl font-bold tracking-tight text-gray-900 dark:text-white">{{ successRate(card.row.metrics, card.row.health) }}</p>
                </div>
              </div>

              <div
                class="monitor-telemetry-strip grid gap-2"
                :class="showThroughput ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'"
              >
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.avgTtft') }}</p>
                  <p class="metric-value">{{ formatMs(card.row.metrics.ttft.avg_ms) }}</p>
                </div>
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.avgDuration') }}</p>
                  <p class="metric-value">{{ formatMs(card.row.metrics.duration.avg_ms) }}</p>
                </div>
                <div v-if="showThroughput" class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.metrics.tps') }}</p>
                  <p class="metric-value">{{ formatTps(card.row.metrics.tpm) }}</p>
                </div>
                <div class="min-w-0">
                  <p class="metric-label">{{ t('channelMonitorV2.metrics.cacheRate') }}</p>
                  <p class="metric-value">{{ formatPercent(card.row.metrics.cache_rate) }}</p>
                </div>
              </div>

              <div class="monitor-timeline-box">
                <div class="mb-2 flex items-center justify-between gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                  <span>{{ t('channelMonitorV2.history.timeline') }}</span>
                  <span class="monitor-bucket-pill tabular-nums">{{ bucketLabel }}</span>
                </div>
                <div class="timeline-grid" :style="{ '--timeline-count': timelineSlots(card.row.buckets).length }" :aria-label="t('channelMonitorV2.timelineAria', { name: card.title })">
                  <span
                    v-for="(slot, index) in timelineSlots(card.row.buckets)"
                    :key="slot.key"
                    class="timeline-cell"
                    :style="{ '--timeline-index': index }"
                    :title="timelineSlotTooltip(slot)"
                    :tabindex="slot.bucket ? 0 : undefined"
                  >
                    <span
                      :key="card.timelineKey"
                      class="timeline-bar"
                      :class="`health-${outcomeStatus(slot.bucket?.metrics, slot.bucket?.health)}`"
                      :style="{ height: monitorBarHeight(outcomeStatus(slot.bucket?.metrics, slot.bucket?.health)) }"
                      aria-hidden="true"
                    ></span>
                  </span>
                </div>
                <div class="mt-2 flex items-center justify-between gap-2 font-mono text-[10.5px] text-gray-400 dark:text-gray-500">
                  <span>{{ card.startLabel }}</span>
                  <span>{{ card.endLabel }}</span>
                </div>
              </div>
            </article>
          </div>
        </section>
      </section>

      <section v-else-if="!loadError" class="composition-section card flex min-h-[320px] items-center justify-center text-center">
        <div class="max-w-md px-4">
          <Icon name="chart" size="lg" class="mx-auto text-gray-300 dark:text-dark-500" />
          <h2 class="mt-3 text-base font-semibold text-gray-700 dark:text-gray-200">{{ t('channelMonitorV2.empty.title') }}</h2>
          <p class="mt-1 text-sm text-gray-400 dark:text-dark-400">{{ t('channelMonitorV2.empty.description') }}</p>
          <div class="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button v-if="hasDimensionFilter" type="button" class="btn btn-secondary btn-sm" @click="clearDimensions">
              {{ t('channelMonitorV2.clearFilters') }}
            </button>
            <RouterLink to="/catalog" class="btn btn-primary btn-sm">
              {{ isZh ? '浏览模型广场与分组' : 'Browse Model Plaza' }}
            </RouterLink>
            <RouterLink to="/keys" class="btn btn-ghost btn-sm">
              {{ isZh ? '管理 API 密钥' : 'Manage API Keys' }}
            </RouterLink>
          </div>
        </div>
      </section>
    </div>
      </PearlSupportSurface>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlSupportSurface from '@/ui/pearl/components/overview/PearlSupportSurface.vue'
import PearlLiveBars from '@/ui/pearl/components/primitives/PearlLiveBars.vue'
import Icon from '@/components/icons/Icon.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Select from '@/components/common/Select.vue'
import FilterMultiSelect from '@/features/channel-monitor-v2/FilterMultiSelect.vue'
import ChannelMonitorViewSwitch from '@/components/user/monitor/ChannelMonitorViewSwitch.vue'
import ProviderIcon from '@/components/user/monitor/ProviderIcon.vue'
import { monitorBarHeight, monitorSuccessRate, monitorFilteredSuccessRate, monitorOutcomeStatus, monitorOutcomeThresholds, monitorDataIsStale, monitorTimelineKey } from '@/features/channel-monitor-v2/monitorPresentation'
import { monitorDataKey } from '@/features/channel-monitor-v2/useMonitorData'
import { userGroupsAPI } from '@/api/groups'
import type { Group } from '@/types'
import type {
  HealthState,
  MonitorHealth,
  MonitorMatrixBucket,
  MonitorMatrixGroupBy,
  MonitorMatrixRow,
  MonitorMetric,
  MonitorRange,
} from '@/api/channelMonitorV2'
import {
  formatLatencyPrivacy,
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorTokensPerSecond,
} from '@/features/channel-monitor-v2/monitorFormat'
import { useAuthStore } from '@/stores/auth'
import { isChannelMonitorThroughputHidden } from '@/utils/featureFlags'

type CardView = { key: string; title: string; subtitle: string; multiplier: number | null; startLabel: string; endLabel: string; timelineKey: string; row: MonitorMatrixRow }
type CardSection = { platform: string; label: string; cards: CardView[] }
const PLATFORM_ORDER = ['openai', 'anthropic', 'gemini', 'grok']

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const authStore = useAuthStore()
const healthStates: HealthState[] = ['healthy', 'warning', 'critical', 'unknown']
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

const {
  filter, groupBy, loadedRange, snapshot, matrix, loading, refreshing, loadError, lastCheckedAt,
  hasDimensionFilter, platformOptions, groupOptions, modelOptions, selectedGroupIds, reload,
} = inject(monitorDataKey)!
const matrixRows = computed(() => matrix.value?.items || [])
const groupDefaultRates = ref<Record<number, number>>({})
const userGroupRates = ref<Record<number, number>>({})
const groupRatesLoaded = ref(false)
const coverage = computed(() => snapshot.value?.coverage || null)
const dataIsStale = computed(() => monitorDataIsStale(coverage.value, snapshot.value?.config?.refresh_interval_seconds, lastCheckedAt.value))
const outcomeThresholds = computed(() => monitorOutcomeThresholds(snapshot.value?.config?.health_thresholds || matrixRows.value[0]?.health.thresholds))
const cards = computed<CardView[]>(() => {
  const rows = matrixRows.value.filter((row) => groupBy.value.startsWith('platform_group') ? row.group_id != null && Number(row.group_id) > 0 : true)
  return rows.map((row) => {
    const title = row.group_name || row.model || platformLabel(row.platform)
    const subtitleParts = [platformLabel(row.platform)]
    if (row.model && row.model !== title) subtitleParts.push(row.model)
    return {
      key: `${row.platform}:${row.group_id || ''}:${row.model || ''}`,
      title,
      subtitle: subtitleParts.filter(Boolean).join(' / '),
      multiplier: resolveMultiplier(row),
      startLabel: formatTime(timelineSlotStart(row.buckets)),
      endLabel: formatTime(timelineSlotEnd(row.buckets)),
      timelineKey: monitorTimelineKey(row.buckets, { warning_error_rate: outcomeThresholds.value.warning, critical_error_rate: outcomeThresholds.value.critical }),
      row,
    }
  }).sort((left, right) => {
    if (left.multiplier !== right.multiplier) return (left.multiplier ?? Infinity) - (right.multiplier ?? Infinity)
    return left.title.localeCompare(right.title, locale.value, { numeric: true }) || left.key.localeCompare(right.key)
  })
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
const overviewStats = computed(() => {
  const list = cards.value
  const total = list.length
  let healthy = 0
  let warning = 0
  let critical = 0
  let unknown = 0
  let cacheSum = 0
  let cacheCount = 0
  for (const card of list) {
    const status = outcomeStatus(card.row.metrics, card.row.health)
    if (status === 'healthy') healthy++
    else if (status === 'warning') warning++
    else if (status === 'critical') critical++
    else unknown++
    const rate = card.row.metrics?.cache_rate
    if (typeof rate === 'number' && Number.isFinite(rate)) {
      cacheSum += rate
      cacheCount++
    }
  }
  const pct = (count: number) => (total > 0 ? Math.round((count / total) * 1000) / 10 : 0)
  return {
    total,
    healthy,
    warning,
    critical,
    unknown,
    attention: warning + critical,
    healthyRatio: total > 0 ? `${Math.round((healthy / total) * 100)}%` : '0%',
    avgCacheRate: cacheCount > 0 ? formatMonitorPercent(cacheSum / cacheCount) : '-',
    healthyPct: pct(healthy),
    warningPct: pct(warning),
    criticalPct: pct(critical),
    unknownPct: pct(unknown),
  }
})

function setRange(value: MonitorRange) { filter.value.range = value }
function clearDimensions() { filter.value = { ...filter.value, platforms: [], groupIds: [], models: [] } }
function successRate(metrics: MonitorMatrixRow['metrics'], health: MonitorHealth) {
  const rate = monitorSuccessRate(metrics, health)
  return rate == null ? '-' : formatMonitorPercent(rate)
}
function filteredSuccessRate(metrics: MonitorMetric, health: MonitorHealth) {
  const rate = monitorFilteredSuccessRate(metrics, health)
  return rate == null ? '-' : formatMonitorPercent(rate)
}
function formatPercent(value: number) { return formatMonitorPercent(value) }
function formatMs(value: number | null | undefined) { return formatMonitorMs(value) }
function formatTps(value: number | null | undefined) { return formatMonitorTokensPerSecond(value) }
function resolveMultiplier(row: MonitorMatrixRow): number | null {
  const groupId = Number(row.group_id)
  if (!Number.isInteger(groupId) || groupId <= 0) return null
  const value = userGroupRates.value[groupId] ?? groupDefaultRates.value[groupId]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
function formatMultiplier(value: number) {
  return `${new Intl.NumberFormat(locale.value || undefined, { maximumFractionDigits: 3 }).format(value)}x`
}
async function loadGroupRates() {
  if (groupRatesLoaded.value) return
  try {
    const [groups, overrides] = await Promise.all([
      userGroupsAPI.getAvailable(),
      userGroupsAPI.getUserGroupRates(),
    ])
    groupDefaultRates.value = Object.fromEntries(
      (groups as Group[]).map((group) => [group.id, group.rate_multiplier]),
    )
    userGroupRates.value = overrides
  } catch {
    // Metrics remain usable when the optional group-rate endpoints are unavailable.
  } finally {
    groupRatesLoaded.value = true
  }
}
type TimelineSlot = { key: string; bucket?: MonitorMatrixBucket }
function timelineSlots(buckets: MonitorMatrixBucket[]): TimelineSlot[] {
  const slots: TimelineSlot[] = []
  const byStart = new Map(buckets.map((bucket) => [new Date(bucket.bucket_start).getTime(), bucket]))
  const bucketMs = Math.max(60_000, (coverage.value?.bucket_seconds || 300) * 1000)
  const requestedStart = coverage.value?.requested_start ? new Date(coverage.value.requested_start).getTime() : NaN
  const requestedEnd = coverage.value?.requested_end ? new Date(coverage.value.requested_end).getTime() : NaN
  const end = Number.isFinite(requestedEnd) ? requestedEnd : Math.max(...byStart.keys()) + bucketMs
  const start = Number.isFinite(requestedStart) ? requestedStart : end - 18 * bucketMs
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    return Array.from({ length: 18 }, (_, index) => ({ key: `empty-${index}` }))
  }
  // Preserve the complete selected range: 18/24/14/30 buckets, including missing intervals.
  for (let timestamp = start; timestamp < end; timestamp += bucketMs) {
    slots.push({ key: new Date(timestamp).toISOString(), bucket: byStart.get(timestamp) })
  }
  return slots
}
function timelineSlotStart(buckets: MonitorMatrixBucket[]) {
  const key = timelineSlots(buckets)[0]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.requested_start || ''
}
function timelineSlotEnd(buckets: MonitorMatrixBucket[]) {
  if (coverage.value?.requested_end) return coverage.value.requested_end
  const slots = timelineSlots(buckets)
  const key = slots[slots.length - 1]?.key
  return key && !key.startsWith('empty-') ? key : coverage.value?.data_through || ''
}
function timelineSlotTooltip(slot: TimelineSlot) {
  return slot.bucket ? bucketTooltip(slot.bucket) : t('channelMonitorV2.timelineMissing')
}
function platformSortKey(platform: string) {
  const index = PLATFORM_ORDER.indexOf(platform.toLowerCase())
  return index >= 0 ? index : PLATFORM_ORDER.length
}
function platformLabel(platform: string) {
  const labels: Record<string, string> = {
    anthropic: 'Claude',
    deepseek: 'DeepSeek',
    gemini: 'Gemini',
    grok: 'Grok',
    kimi: 'Kimi',
    minimax: 'MiniMax',
    openai: 'GPT',
    zhipu: '智谱',
  }
  return labels[platform.toLowerCase()] || platform
}
function formatTime(value: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat(locale.value || undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
}
function outcomeStatus(metrics?: MonitorMetric, health?: MonitorHealth) {
  return monitorOutcomeStatus(metrics, health, { warning_error_rate: outcomeThresholds.value.warning, critical_error_rate: outcomeThresholds.value.critical })
}
function outcomeTooltip(metrics: MonitorMetric, health: MonitorHealth) {
  if (outcomeStatus(metrics, health) === 'unknown') return t('channelMonitorV2.history.noSamples')
  const sample = metrics.request_count > 0 && metrics.request_count < health.minimum_sample
    ? 'smallSample' : metrics.request_count === 0 ? 'privateSamples' : 'observedSamples'
  return [t('channelMonitorV2.history.filteredExplanation'), t(`channelMonitorV2.history.${sample}`), t('channelMonitorV2.history.dimensionExplanation')].join(' · ')
}
function bucketTooltip(bucket: MonitorMatrixBucket) {
  return [formatTime(bucket.bucket_start), t(`channelMonitorV2.history.status.${outcomeStatus(bucket.metrics, bucket.health)}`), t('channelMonitorV2.history.filteredSuccessRateValue', { value: filteredSuccessRate(bucket.metrics, bucket.health) }), t('channelMonitorV2.history.allRequestSuccessRateValue', { value: successRate(bucket.metrics, bucket.health) }), t('channelMonitorV2.metrics.ttftValue', { value: formatLatencyPrivacy(bucket.metrics.ttft.p50_ms, bucket.metrics.ttft.p90_ms, bucket.metrics.ttft.avg_ms, bucket.metrics.ttft.p95_ms) }), outcomeTooltip(bucket.metrics, bucket.health)].join(' · ')
}

onMounted(() => { void loadGroupRates() })
</script>

<style scoped>
.channel-status-cards-page{min-width:0;max-width:100%;overflow-x:clip}
.monitor-overview-ribbon{border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);overflow:hidden}
.ribbon-metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.ribbon-metric-cell{display:flex;flex-direction:column;gap:2px;padding:13px 18px;min-width:0}
.ribbon-metric-cell+.ribbon-metric-cell{border-left:1px solid var(--border)}
.ribbon-metric-label{font-size:11px;color:var(--muted)}
.ribbon-metric-value{font-family:var(--font-display);font-size:21px;font-weight:620;letter-spacing:-.03em;line-height:1.2;font-variant-numeric:tabular-nums lining-nums}
.ribbon-metric-sub{font-family:var(--font-mono);font-size:10.5px;color:var(--muted)}
.ribbon-health-bar{display:flex;height:4px;width:100%;background:var(--surface-soft);overflow:hidden}
.ribbon-health-bar>span{display:block;height:100%;transition:width .35s ease}
.monitor-history-legend{line-height:1.6;padding:10px 14px;border:1px solid var(--border);border-radius:11px;background:var(--surface-soft)}
.platform-section-header{display:flex;align-items:center;gap:10px;padding-inline:2px}
.platform-icon-well{display:grid;place-items:center;width:30px;height:30px;border-radius:9px;border:1px solid var(--border);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}
.platform-section-title{margin:0;font-family:var(--font-display);font-size:14.5px;font-weight:620;letter-spacing:-.02em;color:var(--text)}
.platform-count-pill{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:20px;padding:0 7px;border-radius:999px;border:1px solid var(--border);background:var(--surface-soft);font-family:var(--font-mono);font-size:11px;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums}
.platform-section-rule{flex:1;height:1px;background:linear-gradient(90deg,var(--border),transparent)}
.channel-status-cards-page .platform-card-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:16px}
.pearl-monitor-card{position:relative;border:1px solid var(--border);border-radius:var(--radius-panel,15px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);overflow:hidden;min-width:0;transition:border-color .2s ease,transform .2s ease,box-shadow .2s ease}
.pearl-monitor-card::before{content:'';position:absolute;inset:0 0 auto 0;height:2.5px;background:var(--border);opacity:.9}
.pearl-monitor-card[data-status='healthy']::before{background:linear-gradient(90deg,#16a34a,#22c55e 70%,transparent)}
.pearl-monitor-card[data-status='warning']::before{background:linear-gradient(90deg,#d97706,#f59e0b 70%,transparent)}
.pearl-monitor-card[data-status='critical']::before{background:linear-gradient(90deg,#dc2626,#ef4444 70%,transparent)}
.pearl-monitor-card[data-status='unknown']::before{background:linear-gradient(90deg,#9ca3af,transparent)}
.pearl-monitor-card:hover{border-color:color-mix(in srgb,var(--accent) 34%,var(--border));transform:translateY(-2px);box-shadow:inset 0 1px 0 var(--glass-highlight),0 10px 26px -14px rgba(15,23,42,.18)}
.monitor-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 18px 13px}
.pearl-monitor-card h2{font-family:var(--font-display);font-size:15.5px;font-weight:620;letter-spacing:-.02em}
.monitor-multiplier-pill{flex-shrink:0;padding:1px 6px;border-radius:6px;border:1px solid color-mix(in srgb,var(--accent) 26%,var(--border));background:var(--accent-soft,color-mix(in srgb,var(--accent) 10%,transparent));color:var(--accent);font-family:var(--font-mono);font-size:10.5px;font-weight:600}
.monitor-card-status-col{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0}
.monitor-window-tag{font-family:var(--font-mono);font-size:10px;color:var(--muted);white-space:nowrap}
.status-badge-dot{width:5.5px;height:5.5px;border-radius:999px;background:currentColor}
.monitor-rate-panel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:0 16px 12px;padding:11px 14px;border:1px solid color-mix(in srgb,var(--border) 84%,transparent);border-radius:11px;background:var(--surface-soft)}
.monitor-rate-cell{min-width:0}
.monitor-rate-cell-observed{padding-left:12px;border-left:1px solid color-mix(in srgb,var(--border) 84%,transparent)}
.monitor-rate-label{font-size:11px;color:var(--muted);line-height:1.35}
.pearl-monitor-card .text-2xl{font-family:var(--font-display);font-size:24px;letter-spacing:-.035em;font-variant-numeric:tabular-nums lining-nums}
.monitor-telemetry-strip{padding:11px 18px;border-top:1px solid color-mix(in srgb,var(--border) 80%,transparent)}
.monitor-timeline-box{padding:12px 18px 14px;border-top:1px solid color-mix(in srgb,var(--border) 80%,transparent);background:color-mix(in srgb,var(--surface-soft) 52%,transparent)}
.monitor-bucket-pill{padding:1px 7px;border-radius:999px;border:1px solid var(--border);background:var(--surface);font-family:var(--font-mono);font-size:10px}
.status-dot{display:inline-block;width:.55rem;height:.55rem;flex:none;border-radius:9999px}
.monitor-status-badge{border:1px solid transparent;border-radius:9999px}
.monitor-status-healthy{border-color:color-mix(in srgb,var(--theme-success,#16a34a) 42%,transparent);background:color-mix(in srgb,var(--theme-success,#16a34a) 14%,transparent);color:var(--theme-success,#15803d)}
.monitor-status-warning{border-color:color-mix(in srgb,var(--theme-warning,#d97706) 46%,transparent);background:color-mix(in srgb,var(--theme-warning,#d97706) 15%,transparent);color:var(--theme-warning,#b45309)}
.monitor-status-critical{border-color:color-mix(in srgb,var(--theme-danger,#dc2626) 48%,transparent);background:color-mix(in srgb,var(--theme-danger,#dc2626) 15%,transparent);color:var(--theme-danger,#b91c1c)}
.monitor-status-unknown{border-color:var(--theme-border,#e5e7eb);background:var(--theme-surface-soft,#f9fafb);color:var(--theme-text-muted,#6b7280)}
.monitor-value-healthy{color:var(--theme-success,#16a34a)}
.monitor-value-warning{color:var(--theme-warning,#d97706)}
.monitor-value-critical{color:var(--theme-danger,#dc2626)}
.monitor-value-unknown{color:var(--theme-text-muted,#6b7280)}
.health-healthy{background:#22c55e}.health-warning{background:#f59e0b}.health-critical{background:#ef4444}.health-unknown{background:#9ca3af}
.metric-label{color:var(--muted);font-size:10.5px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.metric-value{margin-top:.15rem;color:var(--text);font-family:var(--font-mono);font-size:12.5px;font-weight:600;line-height:1.25rem;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.timeline-grid{display:grid;grid-template-columns:repeat(var(--timeline-count,18),minmax(0,1fr));gap:.2rem;height:1.75rem}
.timeline-cell{display:flex;align-items:flex-end;min-width:0;height:1.75rem;border-radius:4px;background:color-mix(in srgb,var(--border) 32%,transparent);outline-offset:2px;transition:transform .14s ease,filter .14s ease}
.timeline-cell:hover{transform:scaleY(1.08);filter:brightness(1.08)}
.timeline-bar{display:block;width:100%;border-radius:inherit;transform-origin:center bottom;pointer-events:none}
.timeline-bar:not(.health-unknown){animation:timeline-rise 800ms ease-in-out both;animation-delay:calc(var(--timeline-index) * 22ms + var(--timeline-phase,0ms))}
.monitor-card:nth-child(3n+2){--timeline-phase:70ms}
.monitor-card:nth-child(3n){--timeline-phase:140ms}
.timeline-bar.health-unknown{background:#9ca3af;opacity:.55}
@keyframes timeline-rise{0%{transform:scaleY(.3)}40%{transform:scaleY(1)}65%{transform:scaleY(.65)}100%{transform:scaleY(1)}}
@media(max-width:760px){
  .ribbon-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .ribbon-metric-cell:nth-child(3){border-left:0}
  .ribbon-metric-cell:nth-child(n+3){border-top:1px solid var(--border)}
}
@media(prefers-reduced-motion:reduce){.timeline-bar:not(.health-unknown){animation:none}.pearl-monitor-card:hover{transform:none}}
</style>
