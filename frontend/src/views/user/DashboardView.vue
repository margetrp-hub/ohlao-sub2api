<template>
  <AppLayout>
    <div class="pearl-dashboard-view space-y-6" :aria-busy="loading">
      <div v-if="loadError || statsFailed" class="workspace-error" role="alert">
        <Icon name="exclamationCircle" size="sm" />
        <span>{{ t('workspace.loadFailed') }}</span>
        <button class="btn btn-secondary" :disabled="loading" @click="refreshAll()">{{ t('workspace.retry') }}</button>
      </div>
      <div v-if="loading && !stats" class="dashboard-skeleton" role="status" :aria-label="t('common.loading')">
        <div class="pearl-shell-card" style="padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px;">
          <div style="display: grid; gap: 8px; flex: 1; max-width: 280px;">
            <span class="pearl-shell-label">{{ t('workbench.title') }}</span>
            <span class="pearl-num-shimmer" :class="{ 'is-visible': showSkeletonShimmer }" style="height: 24px; width: 68%;" aria-hidden="true" />
          </div>
          <span class="pearl-num-shimmer" :class="{ 'is-visible': showSkeletonShimmer }" style="height: 36px; width: 132px; border-radius: 10px;" aria-hidden="true" />
        </div>
        <div class="pearl-shell-grid">
          <div v-for="labelKey in ['dashboard.todayRequests', 'dashboard.todayTokens', 'dashboard.todayCost', 'dashboard.performance']" :key="labelKey" class="pearl-shell-card" aria-hidden="true">
            <span class="pearl-shell-label">{{ t(labelKey) }}</span>
            <span class="pearl-num-shimmer" :class="{ 'is-visible': showSkeletonShimmer }" style="height: 28px;" />
          </div>
        </div>
        <div class="pearl-shell-chart" aria-hidden="true">
          <div class="pearl-shell-chart-lines" :class="{ 'is-visible': showSkeletonShimmer }" />
        </div>
      </div>
      <template v-else-if="stats">
        <div v-if="loading" class="pearl-swr-ribbon" aria-hidden="true" />
        <PearlUserDashboard :stats="stats" :platform-quotas="platformQuotas" :recent-usage="recentUsage" :history-loaded="historyLoaded" :history-loading="loadingUsage">
          <template #charts>
            <PearlUserCharts v-model:startDate="startDate" v-model:endDate="endDate" v-model:preset="datePreset" v-model:granularity="granularity" :loading="loadingCharts" :error="chartsError" :trend="trendData" :models="modelStats" @dateRangeChange="onUserDateRangeChange" @granularityChange="loadCharts" @refresh="refreshAll" />
          </template>
          <template #recent><PearlRecentUsage :data="recentUsage.slice(0, 5)" :loading="loadingUsage" :loaded="historyLoaded" @retry="loadRecent" /></template>
        </PearlUserDashboard>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { usageAPI } from '@/api/usage'
import { useUserDashboardStore } from '@/stores/userDashboard'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlUserCharts from '@/ui/pearl/components/overview/PearlUserCharts.vue'
import PearlRecentUsage from '@/ui/pearl/components/overview/PearlRecentUsage.vue'
import PearlUserDashboard from '@/ui/pearl/components/overview/PearlUserDashboard.vue'
import Icon from '@/components/icons/Icon.vue'
import type { UsageLog, TrendDataPoint, ModelStat, PlatformQuotaItem } from '@/types'
import { getMyPlatformQuotas } from '@/api/user'
import { formatDateLocalInput } from '@/utils/format'
import { LAST_24_HOURS_PRESET, getRolling24HoursRange, type ExactTimeWindow } from '@/utils/timeRange'
import { useDelayedLoading } from '@/composables/useDelayedLoading'

const { t } = useI18n()
const authStore = useAuthStore()
const dashboard = useUserDashboardStore()
const { stats, loading, failed: statsFailed } = storeToRefs(dashboard)
const showSkeletonShimmer = useDelayedLoading(() => Boolean(loading.value && !stats.value), 220)
const loadingUsage = ref(false)
const historyLoaded = ref(false)
const loadingCharts = ref(false)
const chartsError = ref(false)
const loadError = ref(false)
const trendData = ref<TrendDataPoint[]>([])
const modelStats = ref<ModelStat[]>([])
const recentUsage = ref<UsageLog[]>([])
const platformQuotas = ref<PlatformQuotaItem[] | null>(null)
const startDate = ref(formatDateLocalInput(new Date(Date.now() - 6 * 86400000)))
const endDate = ref(formatDateLocalInput(new Date()))
const datePreset = ref<string | null>('7days')
const exactWindow = ref<ExactTimeWindow | null>(null)
const granularity = ref('day')
let chartRequest = 0
let chartAbortController: AbortController | null = null

function onUserDateRangeChange(range: { startDate: string; endDate: string; preset: string | null }) {
  datePreset.value = range.preset
  if (range.preset === LAST_24_HOURS_PRESET) {
    const next = getRolling24HoursRange()
    startDate.value = next.start
    endDate.value = next.end
    exactWindow.value = next.window
    granularity.value = 'hour'
  } else {
    exactWindow.value = null
  }
  void loadCharts()
}

async function loadCharts() {
  chartAbortController?.abort()
  const controller = new AbortController()
  chartAbortController = controller
  const request = ++chartRequest
  loadingCharts.value = true
  chartsError.value = false
  try {
    if (datePreset.value === LAST_24_HOURS_PRESET) {
      const next = getRolling24HoursRange()
      startDate.value = next.start
      endDate.value = next.end
      exactWindow.value = next.window
    }
    const range = {
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
    }
    const snapshot = await usageAPI.getDashboardSnapshotV2({
      ...range,
      granularity: granularity.value === 'hour' ? 'hour' : 'day',
      include_trend: true,
      include_model_stats: true,
      include_group_stats: false,
    }, { signal: controller.signal })
    if (request !== chartRequest || controller.signal.aborted) return
    trendData.value = snapshot.trend || []
    modelStats.value = snapshot.models || []
  } catch (error: any) {
    if (request === chartRequest && !controller.signal.aborted && error?.name !== 'AbortError' && error?.code !== 'ERR_CANCELED') {
      loadError.value = true
      chartsError.value = true
      trendData.value = []
      modelStats.value = []
    }
    console.error('Failed to load charts:', error)
  } finally { if (request === chartRequest) loadingCharts.value = false }
}
async function loadRecent() {
  loadingUsage.value = true
  try {
    const result = await usageAPI.query({ page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' })
    recentUsage.value = result.items
    historyLoaded.value = true
  } catch (error) {
    loadError.value = true
    console.error('Failed to load recent usage:', error)
  } finally { loadingUsage.value = false }
}
async function loadPlatformQuotas() {
  try { platformQuotas.value = (await getMyPlatformQuotas()).platform_quotas ?? [] }
  catch (error) { loadError.value = true; console.warn('Failed to load platform quotas:', error) }
}
function refreshAll(refreshIdentity = true) {
  loadError.value = false
  // checkAuth already refreshes the identity on startup. An explicit refresh
  // updates it independently so a slow profile endpoint cannot hold the page.
  const identity = refreshIdentity ? authStore.refreshUser().catch(error => {
    loadError.value = true
    console.warn('Failed to refresh dashboard identity:', error)
  }) : Promise.resolve()
  return Promise.all([dashboard.load(refreshIdentity), loadCharts(), loadRecent(), loadPlatformQuotas(), identity])
}
onMounted(() => refreshAll(false))
onUnmounted(() => { chartAbortController?.abort() })
</script>
