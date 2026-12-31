<template>
  <AppLayout>
    <div class="pearl-admin-dashboard flex flex-col gap-3.5" :class="{ 'is-compact': workspaceDensity === 'compact' }" :data-density="workspaceDensity" :aria-busy="loading">
      <!-- Loading State -->
      <div v-if="loading && !stats" class="dashboard-skeleton" role="status" :aria-label="t('common.loading')">
        <div class="pearl-shell-grid">
          <div v-for="labelKey in ['admin.dashboard.actual', 'admin.dashboard.todayRequests', 'admin.dashboard.performance', 'admin.dashboard.users']" :key="labelKey" class="pearl-shell-card" aria-hidden="true">
            <span class="pearl-shell-label">{{ t(labelKey) }}</span>
            <span class="pearl-num-shimmer" :class="{ 'is-visible': showSkeletonShimmer }" style="height: 28px;" />
          </div>
        </div>
        <div class="pearl-shell-chart" aria-hidden="true">
          <div class="pearl-shell-chart-lines" :class="{ 'is-visible': showSkeletonShimmer }" />
        </div>
      </div>

      <div v-else-if="!stats && chartsError" class="pearl-trend-error" role="alert"><span>{{ t('admin.dashboard.failedToLoad') }}</span><button type="button" class="btn btn-secondary" @click="loadDashboardStats">{{ t('common.retry') }}</button></div>
      <template v-else-if="stats">
        <div v-if="chartsLoading" class="pearl-swr-ribbon" aria-hidden="true" />
        <PearlAdminOverview
          v-show="isSectionVisible('overview')"
          :style="{ order: sectionOrderIndex('overview') }"
          :stats="stats"
          :snapshot-at="snapshotAt"
          :snapshot-error="chartsError"
          :show-batch-image="canUseBatchImage"
          :trend-spark="trendSpark"
        />
        <StationmasterDoctorPanel
          v-if="isSectionVisible('doctor')"
          class="composition-section"
          :style="{ order: sectionOrderIndex('doctor') }"
          collapsible
        />

        <!-- Charts Section -->
        <div class="composition-section flex flex-col gap-3.5" :style="{ order: sectionOrderIndex('analytics') }">
          <!-- Date Range Filter -->
          <div class="instrument-filter-panel card px-4 py-3">
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-2">
                <span class="text-sm font-medium text-ui-text-default"
                  >{{ t('admin.dashboard.timeRange') }}:</span
                >
                <DateRangePicker
                  v-model:start-date="startDate"
                  v-model:end-date="endDate"
                  v-model:preset="datePreset"
                  @change="onDateRangeChange"
                />
              </div>
              <button @click="loadDashboardStats" :disabled="chartsLoading" class="btn btn-secondary">
                {{ t('common.refresh') }}
              </button>
              <div class="ml-auto flex items-center gap-2">
                <span class="text-sm font-medium text-ui-text-default"
                  >{{ t('admin.dashboard.granularity') }}:</span
                >
                <div class="w-28">
                  <Select
                    v-model="granularity"
                    :options="granularityOptions"
                    @change="loadChartData"
                  />
                </div>
                <UiWorkspaceCustomizer
                  v-model:visible-ids="visibleSectionIds"
                  v-model:order="sectionOrder"
                  v-model:density="workspaceDensity"
                  :sections="dashboardSections"
                  :trigger-label="isZh ? '布局' : 'Layout'"
                  :label="isZh ? '自定义仪表盘模块' : 'Customize dashboard layout'"
                />
              </div>
            </div>
          </div>

          <PearlUsageCharts v-if="isSectionVisible('analytics')" class="pearl-dashboard-analytics" separate-panels admin :show-sources="false" :distribution-kinds="['model']" :trend-data="trendData" :model-stats="modelStats" :group-stats="[]" :endpoint-stats="[]" :loading="chartsLoading" :model-loading="chartsLoading" :error="chartsError" :model-error="chartsError" :start-date="startDate" :end-date="endDate" @retry="loadChartData" @user-click="id => goToUserUsage({ user_id: id })" />
        </div>
          <div v-if="isSectionVisible('people')" class="pearl-people-grid composition-section" :style="{ order: sectionOrderIndex('people') }">
            <PearlSpendingRanking :items="rankingItems" :total-actual-cost="rankingTotalActualCost" :total-requests="rankingTotalRequests" :total-tokens="rankingTotalTokens" :loading="rankingLoading" :error="rankingError" @retry="loadUserSpendingRanking" @select="goToUserUsage" />
          <!-- User Usage Trend (Full Width) -->
          <UiCraftCard surface="porcelain" feel="fluid" class="pearl-user-trend-card h-full">
            <div class="flex h-full min-w-0 flex-col p-4 sm:p-5">
              <div class="pearl-user-trend-header mb-3 flex items-center justify-between gap-3 border-b border-[var(--pearl-divider)] pb-3">
                <h3 class="text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text)]">{{ t('admin.dashboard.recentUsage') }} (Top 12)</h3>
                <UiSegmentedControl
                  :model-value="userTrendMetric"
                  size="sm"
                  :label="t('admin.dashboard.recentUsage')"
                  :options="userTrendMetricOptions"
                  @update:model-value="(val) => setUserTrendMetric(val === 'actual_cost' ? 'actual_cost' : 'tokens')"
                />
              </div>
              <div class="pearl-user-trend-stage flex min-h-[260px] min-w-0 flex-1 flex-col justify-center">
                <div v-if="userTrendLoading" class="flex h-full items-center justify-center">
                  <LoadingSpinner size="md" />
                </div>
                <div v-else-if="userTrendError" class="pearl-trend-error" role="alert"><span>用户趋势加载失败</span><button type="button" class="btn btn-secondary" @click="loadUsersTrend">重新加载</button></div>
                <UiTrendChart
                  v-else-if="userTrendSeries.length"
                  :labels="userTrendLabels"
                  :series="userTrendSeries"
                  :height="240"
                  curve="smooth"
                  :aria-label="t('admin.dashboard.recentUsage')"
                />
                <div
                  v-else
                  class="flex h-full items-center justify-center text-sm text-[var(--muted)]"
                >
                  {{ t('admin.dashboard.noDataAvailable') }}
                </div>
              </div>
            </div>
          </UiCraftCard>
          </div>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, onActivated, onDeactivated, watch } from 'vue'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import StationmasterDoctorPanel from '@/components/admin/StationmasterDoctorPanel.vue'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
import { adminAPI } from '@/api/admin'
import type {
  DashboardStats,
  TrendDataPoint,
  ModelStat,
  UserUsageTrendPoint,
  UserSpendingRankingItem
} from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAdminOverview from '@/ui/pearl/components/overview/PearlAdminOverview.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import { LAST_24_HOURS_PRESET, getRolling24HoursRange, type ExactTimeWindow } from '@/utils/timeRange'
import Select from '@/components/common/Select.vue'
import PearlUsageCharts from '@/ui/pearl/components/usage/PearlUsageCharts.vue'
import PearlSpendingRanking from '@/ui/pearl/components/overview/PearlSpendingRanking.vue'
import { UiTrendChart, type TrendSeries } from '@ai-design-system/ui/charts'
import { UiWorkspaceCustomizer, type WorkspaceSection } from '@ai-design-system/ui/domain'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import { UiSegmentedControl } from '@ai-design-system/ui/primitives'
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'

const WORKSPACE_STORAGE_KEY = 'admin-dashboard-workspace-v1'
const DEFAULT_SECTION_IDS = ['overview', 'doctor', 'analytics', 'people']

function loadWorkspacePrefs(): {
  visibleIds: string[]
  order: string[]
  density: 'comfortable' | 'compact'
} {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(WORKSPACE_STORAGE_KEY) : null
    if (!raw) return { visibleIds: [...DEFAULT_SECTION_IDS], order: [...DEFAULT_SECTION_IDS], density: 'comfortable' }
    const parsed = JSON.parse(raw) as Partial<{ visibleIds: string[]; order: string[]; density: string }>
    return {
      visibleIds: Array.isArray(parsed.visibleIds) && parsed.visibleIds.length ? parsed.visibleIds : [...DEFAULT_SECTION_IDS],
      order: Array.isArray(parsed.order) && parsed.order.length ? parsed.order : [...DEFAULT_SECTION_IDS],
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
    }
  } catch {
    return { visibleIds: [...DEFAULT_SECTION_IDS], order: [...DEFAULT_SECTION_IDS], density: 'comfortable' }
  }
}

const initialWorkspace = loadWorkspacePrefs()
const visibleSectionIds = ref<string[]>(initialWorkspace.visibleIds)
const sectionOrder = ref<string[]>(initialWorkspace.order)
const workspaceDensity = ref<'comfortable' | 'compact'>(initialWorkspace.density)

const dashboardSections = computed<WorkspaceSection[]>(() => [
  { id: 'overview', label: t('admin.dashboard.title'), locked: true },
  { id: 'doctor', label: isZh.value ? '站长诊断' : 'System Doctor' },
  { id: 'analytics', label: isZh.value ? '用量与模型分析' : 'Usage & Model Analytics' },
  { id: 'people', label: isZh.value ? '用户消费排行与趋势' : 'Users & Spending' },
])

const isSectionVisible = (id: string) => id === 'overview' || visibleSectionIds.value.includes(id)
const sectionOrderIndex = (id: string) => {
  const idx = sectionOrder.value.indexOf(id)
  return idx >= 0 ? idx : DEFAULT_SECTION_IDS.indexOf(id)
}

watch([visibleSectionIds, sectionOrder, workspaceDensity], () => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        WORKSPACE_STORAGE_KEY,
        JSON.stringify({
          visibleIds: visibleSectionIds.value,
          order: sectionOrder.value,
          density: workspaceDensity.value,
        }),
      )
    }
  } catch {
    // Ignore storage write restrictions
  }
}, { deep: true })

const userTrendMetricOptions = computed(() => [
  { value: 'tokens', label: t('admin.dashboard.tokens') },
  { value: 'actual_cost', label: t('admin.dashboard.actualSpending') },
])

const appStore = useAppStore()
const router = useRouter()
const { canUseBatchImage, refreshBatchImageAccess } = useBatchImageAccess()
const stats = ref<DashboardStats | null>(null)
const snapshotAt = ref('')
const snapshotRefreshing = ref(false)
const loading = ref(false)
const chartsLoading = ref(false)
const chartsError = ref(false)
const userTrendError = ref(false)
const userTrendLoading = ref(false)
const rankingLoading = ref(false)
const rankingError = ref(false)

// Chart data
const trendData = ref<TrendDataPoint[]>([])
const trendSpark = computed(() =>
  trendData.value.map((point) => Number(point.requests || point.total_tokens || point.actual_cost || 0)),
)
const modelStats = ref<ModelStat[]>([])
const userTrend = ref<UserUsageTrendPoint[]>([])
const userTrendMetric = ref<'tokens' | 'actual_cost'>('tokens')
const rankingItems = ref<UserSpendingRankingItem[]>([])
const rankingTotalActualCost = ref(0)
const rankingTotalRequests = ref(0)
const rankingTotalTokens = ref(0)
let chartLoadSeq = 0
let usersTrendLoadSeq = 0
let rankingLoadSeq = 0
const rankingLimit = 12

// Date range
const granularity = ref<'day' | 'hour'>('hour')
const defaultRange = getRolling24HoursRange()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)
const datePreset = ref<string | null>(LAST_24_HOURS_PRESET)
const exactWindow = ref<ExactTimeWindow | null>(defaultRange.window)

// Granularity options for Select component
const granularityOptions = computed(() => [
  { value: 'day', label: t('admin.dashboard.day') },
  { value: 'hour', label: t('admin.dashboard.hour') }
])

const USER_TREND_TONES = [
  'accent',
  'teal',
  'amber',
  'rose',
  'blue',
  'success',
  'warning',
  'danger',
  'ink',
  'slate',
  'muted',
  'soft',
] as const

// User trend chart data
const userTrendView = computed(() => {
  if (!userTrend.value?.length) return { labels: [] as string[], series: [] as TrendSeries[] }

  const getDisplayName = (point: UserUsageTrendPoint): string => {
    const username = point.username?.trim()
    if (username) {
      return username
    }

    const email = point.email?.trim()
    if (email) {
      return email
    }

    return t('admin.redeem.userPrefix', { id: point.user_id })
  }

  // Group by user_id to avoid merging different users with the same display name
  const userGroups = new Map<number, { name: string; data: Map<string, number> }>()
  const allDates = new Set<string>()

  userTrend.value.forEach((point) => {
    allDates.add(point.date)
    const key = point.user_id
    if (!userGroups.has(key)) {
      userGroups.set(key, { name: getDisplayName(point), data: new Map() })
    }
    userGroups.get(key)!.data.set(point.date, userTrendMetric.value === 'tokens' ? point.tokens : point.actual_cost)
  })

  const sortedDates = Array.from(allDates).sort()
  const formatAxisDate = (value: string) => value.replace(/^\d{4}-/, '').replace('T', ' ').slice(0, 11)
  const unit = userTrendMetric.value === 'actual_cost' ? ' USD' : ''

  const series: TrendSeries[] = Array.from(userGroups.entries()).map(([userId, group], idx) => ({
    id: `user-${userId}`,
    label: group.name,
    data: sortedDates.map((date) => group.data.get(date) || 0),
    tone: USER_TREND_TONES[idx % USER_TREND_TONES.length],
    area: idx === 0,
    unit,
  }))

  return {
    labels: sortedDates.map(formatAxisDate),
    series,
  }
})

const userTrendLabels = computed(() => userTrendView.value.labels)
const userTrendSeries = computed(() => userTrendView.value.series)

const goToUserUsage = (item: Pick<UserSpendingRankingItem, 'user_id'>) => {
  void router.push({
    path: '/admin/usage',
    query: {
      user_id: String(item.user_id),
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time, preset: LAST_24_HOURS_PRESET } : {})
    }
  })
}

// Date range change handler
const onDateRangeChange = (range: {
  startDate: string
  endDate: string
  preset: string | null
}) => {
  datePreset.value = range.preset
  if (range.preset === LAST_24_HOURS_PRESET) {
    const next = getRolling24HoursRange()
    startDate.value = next.start
    endDate.value = next.end
    exactWindow.value = next.window
    granularity.value = 'hour'
    loadChartData()
    return
  }

  exactWindow.value = null
  // Auto-select granularity based on date range
  const start = new Date(range.startDate)
  const end = new Date(range.endDate)
  const daysDiff = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))

  // If range is 1 day, use hourly granularity
  if (daysDiff <= 1) {
    granularity.value = 'hour'
  } else {
    granularity.value = 'day'
  }

  loadChartData()
}

// Load data
const showSkeletonShimmer = useDelayedLoading(() => Boolean(loading.value && !stats.value), 220)
const loadDashboardSnapshot = async (includeStats: boolean, background = false) => {
  const currentSeq = ++chartLoadSeq
  snapshotRefreshing.value = true
  if (includeStats && !stats.value) {
    loading.value = true
  }
  if (!background) chartsLoading.value = true
  chartsError.value = false
  try {
    const response = await adminAPI.dashboard.getSnapshotV2({
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      granularity: granularity.value,
      include_stats: includeStats,
      include_trend: true,
      include_model_stats: true,
      include_group_stats: false,
      include_users_trend: false
    })
    if (currentSeq !== chartLoadSeq) return
    snapshotAt.value = response.generated_at
    if (includeStats && response.stats) {
      stats.value = response.stats
    }
    trendData.value = response.trend || []
    modelStats.value = response.models || []
  } catch (error) {
    if (currentSeq !== chartLoadSeq) return
    chartsError.value = true
    trendData.value = []
    modelStats.value = []
    appStore.showError(t('admin.dashboard.failedToLoad'))
    console.error('Error loading dashboard snapshot:', error)
  } finally {
    if (currentSeq === chartLoadSeq) {
      loading.value = false
      chartsLoading.value = false
      snapshotRefreshing.value = false
    }
  }
}

const setUserTrendMetric = (metric: 'tokens' | 'actual_cost') => {
  if (userTrendMetric.value === metric) return
  userTrendMetric.value = metric
  userTrend.value = []
  loadUsersTrend()
}

const loadUsersTrend = async () => {
  const currentSeq = ++usersTrendLoadSeq
  userTrendLoading.value = true
  userTrendError.value = false
  try {
    const response = await adminAPI.dashboard.getUserUsageTrend({
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      granularity: granularity.value,
      limit: 12,
      metric: userTrendMetric.value
    })
    if (currentSeq !== usersTrendLoadSeq) return
    userTrend.value = response.trend || []
  } catch (error) {
    if (currentSeq !== usersTrendLoadSeq) return
    userTrendError.value = true
    console.error('Error loading users trend:', error)
    userTrend.value = []
  } finally {
    if (currentSeq === usersTrendLoadSeq) {
      userTrendLoading.value = false
    }
  }
}

const loadUserSpendingRanking = async () => {
  const currentSeq = ++rankingLoadSeq
  rankingLoading.value = true
  rankingError.value = false
  try {
    const response = await adminAPI.dashboard.getUserSpendingRanking({
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      limit: rankingLimit
    })
    if (currentSeq !== rankingLoadSeq) return
    rankingItems.value = response.ranking || []
    rankingTotalActualCost.value = response.total_actual_cost || 0
    rankingTotalRequests.value = response.total_requests || 0
    rankingTotalTokens.value = response.total_tokens || 0
  } catch (error) {
    if (currentSeq !== rankingLoadSeq) return
    console.error('Error loading user spending ranking:', error)
    rankingItems.value = []
    rankingTotalActualCost.value = 0
    rankingTotalRequests.value = 0
    rankingTotalTokens.value = 0
    rankingError.value = true
  } finally {
    if (currentSeq === rankingLoadSeq) {
      rankingLoading.value = false
    }
  }
}

const loadDashboardStats = async () => {
  if (datePreset.value === LAST_24_HOURS_PRESET) {
    const next = getRolling24HoursRange()
    startDate.value = next.start
    endDate.value = next.end
    exactWindow.value = next.window
  }
  await Promise.all([
    loadDashboardSnapshot(true),
    loadUsersTrend(),
    loadUserSpendingRanking()
  ])
}

const loadChartData = async () => {
  await Promise.all([
    loadDashboardSnapshot(false),
    loadUsersTrend(),
    loadUserSpendingRanking()
  ])
}

onMounted(() => {
  void refreshBatchImageAccess()
  loadDashboardStats()
})
// Refresh the server snapshot, never synthesize its timestamp from the client clock.
const visibility = useDocumentVisibility()
const dashboardActive = ref(true)
const refreshVisibleSnapshot = () => {
  if (dashboardActive.value && visibility.value === 'visible' && !snapshotRefreshing.value) {
    void loadDashboardSnapshot(true, true)
  }
}
const snapshotPolling = useIntervalFn(refreshVisibleSnapshot, 30_000)
watch(visibility, value => { if (value === 'visible') refreshVisibleSnapshot() })
onDeactivated(() => { dashboardActive.value = false; snapshotPolling.pause() })
onActivated(() => { if (!dashboardActive.value) { dashboardActive.value = true; snapshotPolling.resume(); refreshVisibleSnapshot() } })
onBeforeUnmount(() => { chartLoadSeq++; usersTrendLoadSeq++; rankingLoadSeq++ })
</script>

<style scoped>
:deep(.date-picker-trigger){min-width:0;max-width:100%}.pearl-user-trend-header>*{min-width:0}@media(max-width:560px){.pearl-user-trend-header{align-items:flex-start;flex-direction:column}.pearl-user-trend-header>[role=group]{align-self:flex-end}}
</style>

<style scoped>
.pearl-admin-dashboard{min-width:0;color:var(--text)}.pearl-admin-dashboard.is-compact{gap:10px}.pearl-admin-dashboard>.composition-section{min-width:0}:deep(.card){border-color:var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow)}:deep(.instrument-filter-panel){padding:11px 16px!important;border-radius:var(--radius-panel,14px);background:var(--surface-soft)}:deep(.instrument-filter-panel>.flex){display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:center}:deep(.instrument-filter-panel>.flex>div){min-width:0}:deep(.instrument-filter-panel .ml-auto){margin-left:0;white-space:nowrap}@media(max-width:760px){:deep(.instrument-filter-panel>.flex){grid-template-columns:1fr auto}:deep(.instrument-filter-panel>.flex>div:first-child){grid-column:1/-1;flex-wrap:wrap}:deep(.instrument-filter-panel .ml-auto){grid-column:2;grid-row:2}}
</style>
<style scoped>
.pearl-people-grid{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:var(--section-gap,14px);align-items:stretch}.pearl-people-grid>*{min-width:0}.pearl-user-trend-stage :deep(.ui-trend-svg){max-height:260px}.pearl-user-trend-stage :deep(.ui-trend-svg>.ui-viz-axis:first-of-type:not(:last-of-type)){text-anchor:start}.pearl-user-trend-stage :deep(.ui-trend-svg>.ui-viz-axis:last-of-type:not(:first-of-type)){text-anchor:end}.pearl-trend-error{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;min-height:180px;font-size:12px;color:var(--muted)}@media(max-width:1100px){.pearl-people-grid{grid-template-columns:minmax(0,1fr)}}
</style>
