<template>
  <AppLayout>
    <div class="pearl-admin-dashboard space-y-3.5" :aria-busy="loading">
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
        <PearlAdminOverview :stats="stats" :snapshot-at="snapshotAt" :snapshot-error="chartsError" :show-batch-image="canUseBatchImage" :trend-spark="trendSpark" />
        <StationmasterDoctorPanel class="composition-section" collapsible />

        <!-- Charts Section -->
        <div class="composition-section space-y-3.5">
          <!-- Date Range Filter -->
          <div class="instrument-filter-panel card px-4 py-3">
            <div class="flex flex-wrap items-center gap-3">
              <div class="flex items-center gap-2">
                <span class="text-sm font-medium text-gray-700 dark:text-gray-300"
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
                <span class="text-sm font-medium text-gray-700 dark:text-gray-300"
                  >{{ t('admin.dashboard.granularity') }}:</span
                >
                <div class="w-28">
                  <Select
                    v-model="granularity"
                    :options="granularityOptions"
                    @change="loadChartData"
                  />
                </div>
              </div>
            </div>
          </div>

          <PearlUsageCharts class="pearl-dashboard-analytics" separate-panels admin :show-sources="false" :distribution-kinds="['model']" :trend-data="trendData" :model-stats="modelStats" :group-stats="[]" :endpoint-stats="[]" :loading="chartsLoading" :model-loading="chartsLoading" :error="chartsError" :model-error="chartsError" :start-date="startDate" :end-date="endDate" @retry="loadChartData" @user-click="id => goToUserUsage({ user_id: id })" />
          <div class="pearl-people-grid">
            <PearlSpendingRanking :items="rankingItems" :total-actual-cost="rankingTotalActualCost" :total-requests="rankingTotalRequests" :total-tokens="rankingTotalTokens" :loading="rankingLoading" :error="rankingError" @retry="loadUserSpendingRanking" @select="goToUserUsage" />
          <!-- User Usage Trend (Full Width) -->
          <div class="card p-3.5">
            <div class="pearl-user-trend-header mb-2.5 flex items-center justify-between gap-3">
              <h3 class="text-sm font-semibold text-gray-900 dark:text-white">{{ t('admin.dashboard.recentUsage') }} (Top 12)</h3>
              <div class="pearl-segment-switch" role="group" :aria-label="t('admin.dashboard.recentUsage')">
                <button v-for="metric in (['tokens', 'actual_cost'] as const)" :key="metric" type="button"
                  :aria-pressed="userTrendMetric === metric" @click="setUserTrendMetric(metric)">
                  {{ t(metric === 'tokens' ? 'admin.dashboard.tokens' : 'admin.dashboard.actualSpending') }}
                </button>
              </div>
            </div>
            <div class="h-64">
              <div v-if="userTrendLoading" class="flex h-full items-center justify-center">
                <LoadingSpinner size="md" />
              </div>
              <div v-else-if="userTrendError" class="pearl-trend-error" role="alert"><span>用户趋势加载失败</span><button type="button" class="btn btn-secondary" @click="loadUsersTrend">重新加载</button></div>
              <Line v-else-if="userTrendChartData" :data="userTrendChartData" :options="lineOptions" />
              <div
                v-else
                class="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400"
              >
                {{ t('admin.dashboard.noDataAvailable') }}
              </div>
            </div>
          </div>
          </div>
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

const { t } = useI18n()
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
import { useBatchImageAccess } from '@/composables/useBatchImageAccess'

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line } from 'vue-chartjs'

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  Filler
)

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

// Dark mode detection
const isDarkMode = computed(() => {
  return document.documentElement.classList.contains('dark')
})

// Chart colors
const chartColors = computed(() => ({
  text: isDarkMode.value ? '#e5e7eb' : '#374151',
  grid: isDarkMode.value ? '#374151' : '#e5e7eb'
}))

// Line chart options (for user trend chart)
const lineOptions = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  interaction: {
    intersect: false,
    mode: 'index' as const
  },
  plugins: {
    legend: {
      position: 'top' as const,
      labels: {
        color: chartColors.value.text,
        usePointStyle: true,
        pointStyle: 'circle',
        padding: 15,
        font: {
          size: 11
        }
      }
    },
    tooltip: {
      itemSort: (a: any, b: any) => {
        const aValue = typeof a?.raw === 'number' ? a.raw : Number(a?.parsed?.y ?? 0)
        const bValue = typeof b?.raw === 'number' ? b.raw : Number(b?.parsed?.y ?? 0)
        return bValue - aValue
      },
      callbacks: {
        label: (context: any) => {
          return `${context.dataset.label}: ${formatUserTrendValue(Number(context.raw))}`
        }
      }
    }
  },
  scales: {
    x: {
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        color: chartColors.value.text,
        font: {
          size: 10
        }
      }
    },
    y: {
      grid: {
        color: chartColors.value.grid
      },
      ticks: {
        color: chartColors.value.text,
        font: {
          size: 10
        },
        callback: (value: string | number) => formatUserTrendValue(Number(value))
      }
    }
  }
}))

// User trend chart data
const userTrendChartData = computed(() => {
  if (!userTrend.value?.length) return null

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
  const colors = [
    '#3b82f6',
    '#10b981',
    '#f59e0b',
    '#ef4444',
    '#8b5cf6',
    '#ec4899',
    '#14b8a6',
    '#f97316',
    '#6366f1',
    '#84cc16',
    '#06b6d4',
    '#a855f7'
  ]

  const datasets = Array.from(userGroups.values()).map((group, idx) => ({
    label: group.name,
    data: sortedDates.map((date) => group.data.get(date) || 0),
    borderColor: colors[idx % colors.length],
    backgroundColor: `${colors[idx % colors.length]}20`,
    fill: false,
    tension: 0.3
  }))

  return {
    labels: sortedDates,
    datasets
  }
})

// Format helpers
const formatUserTrendValue = (value: number): string =>
  userTrendMetric.value === 'tokens' ? formatTokens(value) : `$${formatCost(value)}`

const formatTokens = (value: number | undefined): string => {
  if (value === undefined || value === null) return '0'
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const toFiniteNumber = (value: unknown): number => {
  const numberValue = Number(value)
  return Number.isFinite(numberValue) ? numberValue : 0
}

const formatCost = (value: number | null | undefined): string => {
  const safeValue = toFiniteNumber(value)
  if (safeValue >= 1000) {
    return (safeValue / 1000).toFixed(2) + 'K'
  } else if (safeValue >= 1) {
    return safeValue.toFixed(2)
  } else if (safeValue >= 0.01) {
    return safeValue.toFixed(3)
  }
  return safeValue.toFixed(4)
}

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
:deep(.date-picker-trigger){min-width:0;max-width:100%}:deep(.date-picker-value){min-width:0;white-space:normal;overflow-wrap:anywhere}.pearl-user-trend-header>*{min-width:0}@media(max-width:560px){.pearl-user-trend-header{align-items:flex-start;flex-direction:column}.pearl-user-trend-header>[role=group]{align-self:flex-end}}
</style>

<style scoped>
.pearl-admin-dashboard{min-width:0;color:var(--text)}.pearl-admin-dashboard>.composition-section{min-width:0}:deep(.card){border-color:var(--border);border-radius:var(--radius-panel,16px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}:deep(.instrument-filter-panel){padding:11px 16px!important;border-radius:var(--radius-panel,16px);background:var(--surface-soft)}:deep(.dashboard-action-button){border:1px solid var(--border);border-radius:10px;background:var(--surface-soft)}:deep(.dashboard-action-icon){background:var(--accent-soft);color:var(--accent);border:1px solid var(--border)}:deep(.instrument-filter-panel>.flex){display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:center}:deep(.instrument-filter-panel>.flex>div){min-width:0}:deep(.instrument-filter-panel .ml-auto){margin-left:0;white-space:nowrap}@media(max-width:760px){:deep(.instrument-filter-panel>.flex){grid-template-columns:1fr auto}:deep(.instrument-filter-panel>.flex>div:first-child){grid-column:1/-1;flex-wrap:wrap}:deep(.instrument-filter-panel .ml-auto){grid-column:2;grid-row:2}}
</style>
<style scoped>
.pearl-people-grid{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:18px;align-items:stretch}.pearl-people-grid>*{min-width:0}.pearl-people-grid>.card{display:flex;flex-direction:column}.pearl-people-grid .h-64{min-height:280px;flex:1}.pearl-trend-error{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;min-height:180px;font-size:12px;color:var(--muted)}@media(max-width:1100px){.pearl-people-grid{grid-template-columns:minmax(0,1fr)}}
</style>
