<template>
  <AppLayout>
    <PearlUsageSurface class="composition-page">
      <header v-show="!isHeaderDocked" :hidden="isHeaderDocked" class="composition-section composition-wide usage-command-header">
        <div v-if="!isHeaderDocked" class="usage-command-copy"><span class="pearl-usage-eyebrow">OPERATIONS / USAGE</span><h1>{{ t('usage.title') }}</h1></div>
        <Teleport :to="headerActionsTarget || 'body'" :disabled="!isHeaderDocked">
          <div class="usage-command-actions"><DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" v-model:preset="datePreset" @change="onDateRangeChange" /><div class="usage-granularity"><Select v-model="granularity" :options="granularityOptions" :aria-label="t('admin.dashboard.granularity')" @change="loadChartData" /></div></div>
        </Teleport>
      </header>
      <section class="pearl-usage-analytics composition-section" aria-label="使用记录分析">
        <PearlUsageMetrics :stats="usageStats" :loading="endpointStatsLoading" :error="statsError" admin @retry="loadStats(true)" />
        <PearlUsageCharts
          v-model:model-metric="modelDistributionMetric"
          v-model:group-metric="groupDistributionMetric"
          v-model:endpoint-metric="endpointDistributionMetric"
          v-model:endpoint-source="endpointDistributionSource"
          v-model:model-source="modelDistributionSource"
          admin
          :upstream-model-stats="upstreamModelStats"
          :mapping-model-stats="mappingModelStats"
          :filters="breakdownFilters"
          @user-click="handleUserClick"
          :trend-data="trendData"
          :model-stats="requestedModelStats"
          :group-stats="groupStats"
          :endpoint-stats="inboundEndpointStats"
          :upstream-endpoint-stats="upstreamEndpointStats"
          :endpoint-path-stats="endpointPathStats"
          :loading="chartsLoading"
          :model-loading="modelStatsLoading"
          :endpoint-loading="endpointStatsLoading"
          :error="chartsError"
          :model-error="modelStatsError"
          :endpoint-error="statsError"
          :start-date="startDate"
          :end-date="endDate"
          @retry="retryAnalytics"
        />
      </section>

      <!-- 明细区：tab 栏与工具操作合行、筛选与表格收进同一张卡片，消除大空带 -->
      <div class="composition-section card">
        <div class="usage-detail-header">
          <UiTabs
            :model-value="activeTab"
            :items="detailTabItems"
            :label="t('usage.title')"
            variant="segment"
            size="sm"
            hide-panels
            data-testid="usage-detail-tabs"
            @update:model-value="(val) => val && switchTab(String(val) as DetailTab)"
          />
          <div class="usage-detail-header-actions">
            <div ref="usageIpGeoTargetRef" class="flex items-center empty:hidden" />
            <div ref="usageToolbarTargetRef" class="flex flex-wrap items-center justify-end gap-1.5" />
          </div>
        </div>

        <UsageFilters v-model="filters" ref="usageFiltersRef" flat :toolbar-target="usageToolbarTargetRef" :mode="activeTab" class="border-b border-[var(--pearl-divider)]" :start-date="startDate" :end-date="endDate" :exporting="exporting" :model-options="modelNameOptions" @change="applyFilters" @refresh="refreshData" @reset="resetFilters" @cleanup="openCleanupDialog" @export="exportToExcel">
          <template #after-reset>
            <div v-if="activeTab !== 'ranking'" class="relative" ref="columnDropdownRef">
              <button
                data-testid="usage-column-settings"
                @click="showColumnDropdown = !showColumnDropdown"
                class="btn btn-secondary px-2 md:px-3"
                :title="t('admin.users.columnSettings')"
              >
                <svg class="h-4 w-4 md:mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125z" />
                </svg>
                <span class="hidden md:inline">{{ t('admin.users.columnSettings') }}</span>
              </button>
              <FloatingMenu
                :open="showColumnDropdown"
                :anchor="() => columnDropdownRef"
                align="right"
                menu-class="pearl-popover-menu max-h-80 w-48 overflow-y-auto py-1"
                @close="showColumnDropdown = false"
              >
                <button
                  v-for="col in currentToggleableColumns"
                  :key="col.key"
                  :data-testid="`usage-column-toggle-${col.key}`"
                  @click="toggleCurrentColumn(col.key)"
                  class="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-ui-text-default hover:bg-ui-soft"
                >
                  <span>{{ col.label }}</span>
                  <Icon
                    v-if="isCurrentColumnVisible(col.key)"
                    name="check"
                    size="sm"
                    class="text-primary-500"
                    :stroke-width="2"
                  />
                </button>
              </FloatingMenu>
            </div>
          </template>
        </UsageFilters>

        <div v-show="activeTab === 'usage'" class="overflow-hidden">
          <UsageTable
            flat
            :ip-geo-target="usageIpGeoTargetRef"
            :data="usageLogs"
            :loading="loading && !logsReady"
            :refreshing="loading && logsReady"
            :error="logsError"
            @retry="loadLogs"
            :columns="visibleColumns"
            :server-side-sort="true"
            :default-sort-key="'created_at'"
            :default-sort-order="'desc'"
            @sort="handleSort"
            @userClick="handleUserClick"
            @ipGeoBatchFailed="handleIpGeoBatchFailed"
          />
          <Pagination
            v-if="pagination.total > 0"
            :page="pagination.page"
            :total="pagination.total"
            :total-is-lower-bound="pagination.totalIsLowerBound"
            :page-size="pagination.page_size"
            @update:page="handlePageChange"
            @update:pageSize="handlePageSizeChange"
          />
        </div>
        <div v-show="activeTab === 'errors'" class="overflow-hidden">
          <OpsErrorLogTable
            flat
            :rows="errRows" :total="errTotal" :loading="errLoading"
            :page="errPage" :page-size="errPageSize"
            :visible-column-keys="errVisibleColumnKeys"
            user-clickable
            @userClick="handleUserClick"
            @openErrorDetail="openError"
            @sort="onErrSort"
            @update:page="onErrPage"
            @update:pageSize="onErrPageSize"
            @ipGeoBatchFailed="handleIpGeoBatchFailed" />
        </div>
        <!-- 懒挂载：首次切到该 tab 才请求排行数据，之后随筛选自动刷新 -->
        <div v-if="rankingMounted" v-show="activeTab === 'ranking'" class="overflow-hidden">
          <UserTokenRanking
            ref="rankingRef"
            :start-date="startDate"
            :end-date="endDate"
            :filters="breakdownFilters"
            :model="filters.model"
            @select-user="handleRankingSelectUser"
          />
        </div>
      </div>
      <OpsErrorDetailModal v-model:show="showErrorModal" :error-id="selectedErrorId" :error-type="'request'" />
    </PearlUsageSurface>
  </AppLayout>
  <UsageExportProgress :show="exportProgress.show" :progress="exportProgress.progress" :current="exportProgress.current" :total="exportProgress.total" :estimated-time="exportProgress.estimatedTime" @cancel="cancelExport" />
  <UsageCleanupDialog
    :show="cleanupDialogVisible"
    :model-options="modelNameOptions"
    :filters="filters"
    :start-date="startDate"
    :end-date="endDate"
    @close="cleanupDialogVisible = false"
  />
  <!-- Balance history modal triggered from usage table user click -->
  <UserBalanceHistoryModal
    :show="showBalanceHistoryModal"
    :user="balanceHistoryUser"
    :hide-actions="true"
    @close="showBalanceHistoryModal = false; balanceHistoryUser = null"
  />
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import { saveAs } from 'file-saver'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'; import { adminAPI } from '@/api/admin'; import { adminUsageAPI } from '@/api/admin/usage'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { readSessionSnapshot, writeSessionSnapshot } from '@/composables/useTableLoader'
import { formatReasoningEffort } from '@/utils/format'
import { resolveUsageRequestType, requestTypeToLegacyStream } from '@/utils/usageRequestType'
import { LAST_24_HOURS_PRESET, getRolling24HoursRange, type ExactTimeWindow } from '@/utils/timeRange'
import AppLayout from '@/components/layout/AppLayout.vue'; import Pagination from '@/components/common/Pagination.vue'; import Select from '@/components/common/Select.vue'; import DateRangePicker from '@/components/common/DateRangePicker.vue'
import UsageFilters from '@/components/admin/usage/UsageFilters.vue'
import UsageTable from '@/ui/pearl/components/usage/PearlUsageTable.vue'; import UsageExportProgress from '@/components/admin/usage/UsageExportProgress.vue'
import PearlUsageSurface from '@/ui/pearl/components/usage/PearlUsageSurface.vue'
import PearlUsageMetrics from '@/ui/pearl/components/usage/PearlUsageMetrics.vue'
import PearlUsageCharts from '@/ui/pearl/components/usage/PearlUsageCharts.vue'
import UserTokenRanking from '@/components/admin/usage/UserTokenRanking.vue'
import UsageCleanupDialog from '@/components/admin/usage/UsageCleanupDialog.vue'
import UserBalanceHistoryModal from '@/components/admin/user/UserBalanceHistoryModal.vue'
import OpsErrorLogTable from '@/views/admin/ops/components/OpsErrorLogTable.vue'
import OpsErrorDetailModal from '@/views/admin/ops/components/OpsErrorDetailModal.vue'
import { listErrorLogs } from '@/api/admin/ops'
import type { OpsErrorLog } from '@/api/admin/ops'
import Icon from '@/components/icons/Icon.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { UiTabs } from '@ai-design-system/ui/primitives'
import type { AdminUsageLog, TrendDataPoint, ModelStat, GroupStat, EndpointStat, AdminUser } from '@/types'; import type { AdminUsageStatsResponse, AdminUsageQueryParams } from '@/api/admin/usage'

const { t } = useI18n()
const { isDocked: isHeaderDocked, actionsTarget: headerActionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: t('usage.title'),
  hasActions: true,
}))
const appStore = useAppStore()
const usageToolbarTargetRef = ref<HTMLElement | null>(null)
const usageIpGeoTargetRef = ref<HTMLElement | null>(null)
const statsError = ref(false)
const modelStatsError = ref(false)
const chartsError = ref(false)
type DistributionMetric = 'tokens' | 'actual_cost'
type EndpointSource = 'inbound' | 'upstream' | 'path'
type ModelDistributionSource = 'requested' | 'upstream' | 'mapping'
const route = useRoute()
const usageStats = ref<AdminUsageStatsResponse | null>(null); const usageLogs = ref<AdminUsageLog[]>([]); const loading = ref(false); const exporting = ref(false)
const trendData = ref<TrendDataPoint[]>([]); const requestedModelStats = ref<ModelStat[]>([]); const upstreamModelStats = ref<ModelStat[]>([]); const mappingModelStats = ref<ModelStat[]>([]); const groupStats = ref<GroupStat[]>([]); const chartsLoading = ref(false); const modelStatsLoading = ref(false); const granularity = ref<'day' | 'hour'>('hour')
const modelDistributionMetric = ref<DistributionMetric>('actual_cost')
const modelDistributionSource = ref<ModelDistributionSource>('requested')
const loadedModelSources = reactive<Record<ModelDistributionSource, boolean>>({
  requested: false,
  upstream: false,
  mapping: false,
})
const groupDistributionMetric = ref<DistributionMetric>('actual_cost')
const endpointDistributionMetric = ref<DistributionMetric>('actual_cost')
const endpointDistributionSource = ref<EndpointSource>('inbound')
const inboundEndpointStats = ref<EndpointStat[]>([])
const upstreamEndpointStats = ref<EndpointStat[]>([])
const endpointPathStats = ref<EndpointStat[]>([])
const endpointStatsLoading = ref(false)
let abortController: AbortController | null = null; let exportAbortController: AbortController | null = null
let statsAbortController: AbortController | null = null
let modelStatsAbortController: AbortController | null = null
let chartAbortController: AbortController | null = null
let errAbortController: AbortController | null = null
const isCanceledError = (error: any) =>
  error?.name === 'AbortError' || error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED'
const logsReady = ref(false)
const logsError = ref(false)
let logsScope = ''
let chartReqSeq = 0
let statsReqSeq = 0
let statsDataKey = ''
let modelStatsReqSeq = 0
const exportProgress = reactive({ show: false, progress: 0, current: 0, total: 0, estimatedTime: '' })
const cleanupDialogVisible = ref(false)
// Balance history modal state
const showBalanceHistoryModal = ref(false)
const balanceHistoryUser = ref<AdminUser | null>(null)

const breakdownFilters = computed(() => {
  const f: Record<string, any> = {}
  if (filters.value.user_id) f.user_id = filters.value.user_id
  if (filters.value.api_key_id) f.api_key_id = filters.value.api_key_id
  if (filters.value.account_id) f.account_id = filters.value.account_id
  if (filters.value.group_id) f.group_id = filters.value.group_id
  if (filters.value.request_type != null) f.request_type = filters.value.request_type
  if (filters.value.native_compaction_v2 != null) f.native_compaction_v2 = filters.value.native_compaction_v2
  if (filters.value.billing_type != null) f.billing_type = filters.value.billing_type
  if (filters.value.billing_mode) f.billing_mode = filters.value.billing_mode
  if (exactWindow.value) {
    f.start_time = exactWindow.value.start_time
    f.end_time = exactWindow.value.end_time
  }
  return f
})

const modelNameOptions = computed(() =>
  Array.from(new Set(requestedModelStats.value.map((m) => m.model).filter(Boolean))).sort()
)

const handleUserClick = async (userId: number) => {
  try {
    const user = await adminAPI.users.getById(userId, true)
    balanceHistoryUser.value = user
    showBalanceHistoryModal.value = true
  } catch {
    appStore.showError(t('admin.usage.failedToLoadUser'))
  }
}

// Drill down from the per-user token ranking: scope the whole usage view to
// that user and jump to the usage-detail tab so the drill-down is visible.
const handleRankingSelectUser = (userId: number, email: string) => {
  filters.value = { ...filters.value, user_id: userId }
  usageFiltersRef.value?.setUserKeyword?.(email || '')
  activeTab.value = 'usage'
  applyFilters()
}

const granularityOptions = computed(() => [{ value: 'day', label: t('admin.dashboard.day') }, { value: 'hour', label: t('admin.dashboard.hour') }])
const getGranularityForRange = (start: string, end: string): 'day' | 'hour' => {
  const startTime = new Date(`${start}T00:00:00`).getTime()
  const endTime = new Date(`${end}T00:00:00`).getTime()
  const daysDiff = Math.ceil((endTime - startTime) / (1000 * 60 * 60 * 24))
  return daysDiff <= 1 ? 'hour' : 'day'
}
const defaultRange = getRolling24HoursRange()
const startDate = ref(defaultRange.start); const endDate = ref(defaultRange.end)
const datePreset = ref<string | null>(LAST_24_HOURS_PRESET)
const exactWindow = ref<ExactTimeWindow | null>(defaultRange.window)
const filters = ref<AdminUsageQueryParams>({ user_id: undefined, model: undefined, group_id: undefined, request_type: undefined, native_compaction_v2: null, billing_type: null, start_date: startDate.value, end_date: endDate.value, start_time: exactWindow.value?.start_time, end_time: exactWindow.value?.end_time })
const pagination = reactive({ page: 1, page_size: getPersistedPageSize(), total: 0, totalIsLowerBound: false })
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc'
})

const getSingleQueryValue = (value: string | null | Array<string | null> | undefined): string | undefined => {
  if (Array.isArray(value)) return value.find((item): item is string => typeof item === 'string' && item.length > 0)
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

const getNumericQueryValue = (value: string | null | Array<string | null> | undefined): number | undefined => {
  const raw = getSingleQueryValue(value)
  if (!raw) return undefined
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

const applyRouteQueryFilters = () => {
  const queryStartDate = getSingleQueryValue(route.query.start_date)
  const queryEndDate = getSingleQueryValue(route.query.end_date)
  const queryStartTime = getSingleQueryValue(route.query.start_time)
  const queryEndTime = getSingleQueryValue(route.query.end_time)
  const queryPreset = getSingleQueryValue(route.query.preset)
  const queryUserId = getNumericQueryValue(route.query.user_id)
  const queryAccountId = getNumericQueryValue(route.query.account_id)
  const queryGroupId = getNumericQueryValue(route.query.group_id)
  const queryModel = getSingleQueryValue(route.query.model)

  if (queryStartDate) {
    startDate.value = queryStartDate
  }
  if (queryEndDate) {
    endDate.value = queryEndDate
  }
  if (queryStartTime && queryEndTime) {
    exactWindow.value = { start_time: queryStartTime, end_time: queryEndTime }
    datePreset.value = queryPreset || LAST_24_HOURS_PRESET
  } else if (queryStartDate || queryEndDate) {
    exactWindow.value = null
    datePreset.value = null
  }

  filters.value = {
    ...filters.value,
    user_id: queryUserId,
    account_id: queryAccountId,
    group_id: queryGroupId,
    model: queryModel,
    start_date: startDate.value,
    end_date: endDate.value,
    ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : { start_time: undefined, end_time: undefined }),
  }
  granularity.value = datePreset.value === LAST_24_HOURS_PRESET ? 'hour' : getGranularityForRange(startDate.value, endDate.value)
}

const loadRouteAccountFilterLabel = async () => {
  const requestedAccountId = filters.value.account_id
  if (!requestedAccountId) return
  try {
    const account = await adminAPI.accounts?.getById?.(requestedAccountId)
    if (filters.value.account_id !== requestedAccountId) return
    usageFiltersRef.value?.setAccountKeyword?.(account?.name || `#${requestedAccountId}`)
  } catch {
    if (filters.value.account_id !== requestedAccountId) return
    usageFiltersRef.value?.setAccountKeyword?.(`#${requestedAccountId}`)
  }
}

const loadRouteUserFilterLabel = async () => {
  const requestedUserId = filters.value.user_id
  if (!requestedUserId) return
  const userSearchRevision = usageFiltersRef.value?.getUserSearchRevision?.()

  const routeUserFilterIsCurrent = () => (
    filters.value.user_id === requestedUserId
    && usageFiltersRef.value?.getUserSearchRevision?.() === userSearchRevision
  )

  try {
    const user = await adminAPI.users.getById(requestedUserId, true)
    if (!routeUserFilterIsCurrent()) return
    usageFiltersRef.value?.setUserKeyword?.(user.email || String(requestedUserId))
  } catch {
    if (!routeUserFilterIsCurrent()) return
    usageFiltersRef.value?.setUserKeyword?.(String(requestedUserId))
  }
}

const onDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
  datePreset.value = range.preset
  if (range.preset === LAST_24_HOURS_PRESET) {
    const next = getRolling24HoursRange()
    startDate.value = next.start
    endDate.value = next.end
    exactWindow.value = next.window
    granularity.value = 'hour'
  } else {
    startDate.value = range.startDate
    endDate.value = range.endDate
    exactWindow.value = null
    granularity.value = getGranularityForRange(range.startDate, range.endDate)
  }
  filters.value = {
    ...filters.value,
    start_date: startDate.value,
    end_date: endDate.value,
    ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : { start_time: undefined, end_time: undefined }),
  }
  applyFilters()
}

const buildUsageListParams = (
  page: number,
  pageSize: number,
  exactTotal: boolean
): AdminUsageQueryParams => {
  const requestType = filters.value.request_type
  const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
  return {
    page,
    page_size: pageSize,
    exact_total: exactTotal,
    ...filters.value,
    stream: legacyStream === null ? undefined : legacyStream,
    sort_by: sortState.sort_by,
    sort_order: sortState.sort_order
  }
}

const hydrateLogsFromSnapshot = (scope: string): boolean => {
  const cached = readSessionSnapshot<{ items: AdminUsageLog[]; total: number; totalIsLowerBound?: boolean }>('admin:usage:logs', scope)
  if (!cached) return false
  usageLogs.value = cached.items
  pagination.total = cached.total
  pagination.totalIsLowerBound = cached.totalIsLowerBound === true
  logsReady.value = true
  logsScope = scope
  return true
}

const loadLogs = async () => {
  abortController?.abort()
  const c = new AbortController()
  abortController = c
  const params = buildUsageListParams(pagination.page, pagination.page_size, false)
  const scope = JSON.stringify(params)
  const isNewScope = logsScope !== scope && !hydrateLogsFromSnapshot(scope)
  loading.value = true
  logsError.value = false
  try {
    const res = await adminAPI.usage.list(params, { signal: c.signal })
    if (c.signal.aborted) return
    usageLogs.value = res.items
    pagination.total = res.total
    pagination.totalIsLowerBound = res.total_is_lower_bound === true
    logsReady.value = true
    logsScope = scope
    writeSessionSnapshot('admin:usage:logs', { items: res.items, total: res.total, totalIsLowerBound: pagination.totalIsLowerBound }, scope)
  } catch (error: any) {
    if (c.signal.aborted || isCanceledError(error)) return
    if (isNewScope) {
      usageLogs.value = []
      pagination.total = 0
      pagination.totalIsLowerBound = false
      logsReady.value = false
    }
    logsError.value = true
  } finally {
    if (abortController === c) loading.value = false
  }
}
const loadStats = async (force = false) => {
  statsAbortController?.abort()
  const controller = new AbortController()
  statsAbortController = controller
  const seq = ++statsReqSeq
  endpointStatsLoading.value = true
  statsError.value = false
  const requestType = filters.value.request_type
  const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
  const params = { ...filters.value, stream: legacyStream === null ? undefined : legacyStream }
  const dataKey = JSON.stringify(params)
  const isNewScope = statsDataKey !== dataKey
  try {
    const s = await adminAPI.usage.getStats({
      ...params,
      ...(force ? { nocache: 1 } : {}),
    }, { signal: controller.signal })
    if (seq !== statsReqSeq || controller.signal.aborted) return
    usageStats.value = s
    statsDataKey = dataKey
    inboundEndpointStats.value = s.endpoints || []
    upstreamEndpointStats.value = s.upstream_endpoints || []
    endpointPathStats.value = s.endpoint_paths || []
  } catch (error: any) {
    if (seq !== statsReqSeq || controller.signal.aborted || isCanceledError(error)) return
    statsError.value = true
    if (isNewScope) usageStats.value = null
    console.error('Failed to load usage stats:', error)
    inboundEndpointStats.value = []
    upstreamEndpointStats.value = []
    endpointPathStats.value = []
  } finally {
    if (seq === statsReqSeq) endpointStatsLoading.value = false
  }
}

// 失效模型统计缓存:仅标记需要重取,保留旧数据直到新数据到达(避免刷新时图表闪空)。
const invalidateModelStatsCache = () => {
  loadedModelSources.requested = false
  loadedModelSources.upstream = false
  loadedModelSources.mapping = false
}

const loadModelStats = async (source: ModelDistributionSource, force = false) => {
  if (!force && loadedModelSources[source]) {
    modelStatsError.value = false
    return
  }

  modelStatsAbortController?.abort()
  const controller = new AbortController()
  modelStatsAbortController = controller
  const seq = ++modelStatsReqSeq
  modelStatsLoading.value = true
  modelStatsError.value = false
  try {
    const requestType = filters.value.request_type
    const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
    const baseParams = {
      start_date: filters.value.start_date || startDate.value,
      end_date: filters.value.end_date || endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      user_id: filters.value.user_id,
      model: filters.value.model,
      api_key_id: filters.value.api_key_id,
      account_id: filters.value.account_id,
      group_id: filters.value.group_id,
      request_type: requestType,
      stream: legacyStream === null ? undefined : legacyStream,
      native_compaction_v2: filters.value.native_compaction_v2,
      billing_type: filters.value.billing_type,
      billing_mode: filters.value.billing_mode,
	  upstream_model_mismatch: filters.value.upstream_model_mismatch,
    }

    const response = await adminAPI.dashboard.getModelStats({ ...baseParams, model_source: source }, { signal: controller.signal })

    if (seq !== modelStatsReqSeq || controller.signal.aborted) return

    const models = response.models || []
    if (source === 'requested') {
      requestedModelStats.value = models
    } else if (source === 'upstream') {
      upstreamModelStats.value = models
    } else {
      mappingModelStats.value = models
    }
    loadedModelSources[source] = true
  } catch (error: any) {
    if (seq !== modelStatsReqSeq || controller.signal.aborted || isCanceledError(error)) return
    modelStatsError.value = true
    console.error('Failed to load model stats:', error)
    if (source === 'requested') {
      requestedModelStats.value = []
    } else if (source === 'upstream') {
      upstreamModelStats.value = []
    } else {
      mappingModelStats.value = []
    }
    loadedModelSources[source] = false
  } finally {
    if (seq === modelStatsReqSeq) modelStatsLoading.value = false
  }
}

const loadChartData = async () => {
  chartAbortController?.abort()
  const controller = new AbortController()
  chartAbortController = controller
  const seq = ++chartReqSeq
  chartsLoading.value = true
  chartsError.value = false
  try {
    const requestType = filters.value.request_type
    const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
    const snapshot = await adminAPI.dashboard.getSnapshotV2({
      start_date: filters.value.start_date || startDate.value,
      end_date: filters.value.end_date || endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      granularity: granularity.value,
      user_id: filters.value.user_id,
      model: filters.value.model,
      api_key_id: filters.value.api_key_id,
      account_id: filters.value.account_id,
      group_id: filters.value.group_id,
      request_type: requestType,
      stream: legacyStream === null ? undefined : legacyStream,
      native_compaction_v2: filters.value.native_compaction_v2,
      billing_type: filters.value.billing_type,
      billing_mode: filters.value.billing_mode,
	  upstream_model_mismatch: filters.value.upstream_model_mismatch,
      include_stats: false,
      include_trend: true,
      include_model_stats: false,
      include_group_stats: true,
      include_users_trend: false
    }, { signal: controller.signal })
    if (seq !== chartReqSeq || controller.signal.aborted) return
    trendData.value = snapshot.trend || []
    groupStats.value = snapshot.groups || []
  } catch (error: any) {
    if (seq !== chartReqSeq || controller.signal.aborted || isCanceledError(error)) return
    chartsError.value = true
    trendData.value = []
    groupStats.value = []
    console.error('Failed to load chart data:', error)
  } finally { if (seq === chartReqSeq) chartsLoading.value = false }
}
const retryAnalytics = (kind: 'trend' | 'model' | 'endpoint') => {
  if (kind === 'trend') void loadChartData()
  else if (kind === 'model') void loadModelStats(modelDistributionSource.value, true)
  else void loadStats(true)
}

const applyFilters = () => {
  pagination.page = 1
  invalidateModelStatsCache()
  loadLogs()
  loadStats()
  loadModelStats(modelDistributionSource.value, true)
  loadChartData()
  errPage.value = 1
  if (activeTab.value === 'errors') {
    loadAdminErrors()
  } else {
    // A pending response must not repopulate the hidden tab under new filters.
    errReqSeq++
    errLoading.value = false
    errRows.value = []
    errTotal.value = 0
  }
}
const syncRolling24HoursWindow = () => {
  if (datePreset.value !== LAST_24_HOURS_PRESET) return
  const next = getRolling24HoursRange()
  startDate.value = next.start
  endDate.value = next.end
  exactWindow.value = next.window
  filters.value = {
    ...filters.value,
    start_date: next.start,
    end_date: next.end,
    start_time: next.window.start_time,
    end_time: next.window.end_time,
  }
}

const refreshData = () => {
  syncRolling24HoursWindow()
  invalidateModelStatsCache()
  loadLogs()
  loadStats(true)
  loadModelStats(modelDistributionSource.value, true)
  loadChartData()
  if (activeTab.value === 'errors') loadAdminErrors()
  if (rankingMounted.value) rankingRef.value?.reload()
}
const resetFilters = () => {
  const next = getRolling24HoursRange()
  startDate.value = next.start
  endDate.value = next.end
  datePreset.value = LAST_24_HOURS_PRESET
  exactWindow.value = next.window
  filters.value = { start_date: startDate.value, end_date: endDate.value, start_time: next.window.start_time, end_time: next.window.end_time, request_type: undefined, native_compaction_v2: null, billing_type: null, billing_mode: undefined }
  granularity.value = 'hour'
  applyFilters()
}
const handlePageChange = (p: number) => { pagination.page = p; loadLogs() }
const handlePageSizeChange = (s: number) => { pagination.page_size = s; pagination.page = 1; loadLogs() }
const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  loadLogs()
}

const handleIpGeoBatchFailed = () => {
  appStore.showError(t('usage.ipGeo.batchFailed'))
}
const cancelExport = () => exportAbortController?.abort()
const openCleanupDialog = () => { cleanupDialogVisible.value = true }
const getRequestTypeLabel = (log: AdminUsageLog): string => {
  const requestType = resolveUsageRequestType(log)
  if (requestType === 'cyber') return t('usage.cyber')
  if (requestType === 'live') return t('usage.live')
  if (requestType === 'ws_v2') return t('usage.ws')
  if (requestType === 'stream') return t('usage.stream')
  if (requestType === 'sync') return t('usage.sync')
  return t('usage.unknown')
}

const exportToExcel = async () => {
  if (exporting.value) return
  exporting.value = true
  Object.assign(exportProgress, { show: true, progress: 0, current: 0, total: 0, estimatedTime: '' })
  const c = new AbortController(); exportAbortController = c
  try {
    let p = 1; let total = pagination.total; let exportedCount = 0
    const XLSX = await import('xlsx')
    if (c.signal.aborted) return
    const headers = [
      t('usage.time'), t('admin.usage.user'), t('admin.usage.username'), t('usage.apiKeyFilter'),
      t('admin.usage.account'), t('usage.requestedModel'), t('usage.sentUpstreamModel'), t('usage.upstreamResponseModel'), t('usage.upstreamModelMismatch'), t('usage.requestedReasoningEffort'), t('usage.reasoningEffort'), t('admin.usage.group'),
      t('usage.inboundEndpoint'), t('usage.upstreamEndpoint'),
      t('usage.type'),
      t('admin.usage.inputTokens'), t('admin.usage.outputTokens'),
      t('admin.usage.cacheReadTokens'), t('admin.usage.cacheCreationTokens'),
      t('admin.usage.inputCost'), t('admin.usage.outputCost'),
      t('usage.imageInputCost'), t('usage.imageOutputCost'),
      t('admin.usage.cacheReadCost'), t('admin.usage.cacheCreationCost'),
      t('usage.rate'), t('usage.accountMultiplier'), t('usage.original'), t('usage.userBilled'), t('usage.accountBilled'),
      t('usage.firstToken'), t('usage.duration'),
      t('admin.usage.requestId'), t('admin.usage.upstreamRequestId'), t('usage.userAgent'), t('admin.usage.ipAddress'),
      t('usage.accountCostBase')
    ]
    const ws = XLSX.utils.aoa_to_sheet([headers])
    while (true) {
      const res = await adminUsageAPI.list(
        buildUsageListParams(p, 100, true),
        { signal: c.signal }
      )
      if (c.signal.aborted) break; if (p === 1) { total = res.total; exportProgress.total = total }
      const rows = (res.items || []).map((log: AdminUsageLog) => [
        log.created_at, log.user?.email || '', log.user?.username?.trim() || '', log.api_key?.name || '', log.account?.name || '', log.model,
        log.upstream_model || log.model, log.upstream_response_model || '', log.upstream_model_mismatch == null ? '' : t(log.upstream_model_mismatch ? 'common.yes' : 'common.no'), formatReasoningEffort(log.reasoning_effort), formatReasoningEffort(log.upstream_reasoning_effort || log.reasoning_effort), log.group?.name || '',
        log.inbound_endpoint || '', log.upstream_endpoint || '', getRequestTypeLabel(log),
        log.input_tokens, log.output_tokens, log.cache_read_tokens, log.cache_creation_tokens,
        log.input_cost ?? 0, log.output_cost ?? 0,
        log.image_input_cost ?? 0, log.image_output_cost ?? 0,
        log.cache_read_cost ?? 0, log.cache_creation_cost ?? 0,
        log.rate_multiplier?.toPrecision(4) || '1.00', (log.account_rate_multiplier ?? 1).toPrecision(4),
        log.total_cost?.toFixed(6) || '0.000000', log.actual_cost?.toFixed(6) || '0.000000',
        ((log.account_stats_cost ?? log.total_cost) * (log.account_rate_multiplier ?? 1)).toFixed(6), log.first_token_ms ?? '', log.duration_ms,
        log.request_id || '', log.upstream_request_id || '', log.user_agent || '', log.ip_address || '',
        log.account_stats_cost ?? log.total_cost ?? ''
      ])
      if (rows.length) {
        XLSX.utils.sheet_add_aoa(ws, rows, { origin: -1 })
      }
      exportedCount += rows.length
      exportProgress.current = exportedCount
      exportProgress.progress = total > 0 ? Math.min(100, Math.round(exportedCount / total * 100)) : 0
      if (exportedCount >= total || res.items.length < 100) break; p++
    }
    if(!c.signal.aborted) {
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'Usage')
      // Use `type: 'buffer'` with ZIP compression so SheetJS returns a Uint8Array
      // directly in browsers without routing through an intermediate binary string array.
      const workbookBytes = XLSX.write(wb, {
        bookType: 'xlsx',
        type: 'buffer',
        compression: true
      })
      saveAs(
        new Blob([workbookBytes], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        }),
        `usage_${filters.value.start_date}_to_${filters.value.end_date}.xlsx`
      )
      appStore.showSuccess(t('usage.exportSuccess'))
    }
  } catch (error) {
    if (c.signal.aborted) return
    console.error('Failed to export:', error)
    appStore.showError(t('usage.exportFailed'))
  } finally {
    if (exportAbortController === c) {
      exportAbortController = null
      exporting.value = false
      exportProgress.show = false
    }
  }
}

// Column visibility
const ALWAYS_VISIBLE = ['user', 'created_at']
const DEFAULT_HIDDEN_COLUMNS = ['reasoning_effort', 'request_id', 'upstream_request_id', 'user_agent']
const HIDDEN_COLUMNS_KEY = 'usage-hidden-columns'
const HIDDEN_COLUMNS_VERSION_KEY = 'usage-hidden-columns-version'
// 隐藏列版本链：每级只把当级新增列加入隐藏集，不重置用户已显式打开的列。
const HIDDEN_COLUMNS_PREV_VERSION = 'request-id-hidden-by-default'
const HIDDEN_COLUMNS_CURRENT_VERSION = 'upstream-request-id-hidden-by-default'

const allColumns = computed(() => [
  { key: 'user', label: t('admin.usage.user'), sortable: false },
  { key: 'username', label: t('admin.usage.username'), sortable: false },
  { key: 'api_key', label: t('usage.apiKeyFilter'), sortable: false },
  { key: 'account', label: t('admin.usage.account'), sortable: false },
  { key: 'model', label: t('usage.model'), sortable: true },
  { key: 'reasoning_effort', label: t('usage.reasoningEffort'), sortable: false },
  { key: 'endpoint', label: t('usage.endpoint'), sortable: false },
  { key: 'group', label: t('admin.usage.group'), sortable: false },
  { key: 'stream', label: t('usage.type'), sortable: false },
  { key: 'billing_mode', label: t('admin.usage.billingMode'), sortable: false },
  { key: 'tokens', label: t('usage.tokens'), sortable: false },
  { key: 'cost', label: t('usage.userBilled'), sortable: false },
  { key: 'latency', label: t('usage.latency'), sortable: false },
  { key: 'created_at', label: t('usage.time'), sortable: true },
  { key: 'request_id', label: t('admin.usage.requestId'), sortable: false },
  { key: 'upstream_request_id', label: t('admin.usage.upstreamRequestId'), sortable: false },
  { key: 'user_agent', label: t('usage.userAgent'), sortable: false },
  { key: 'ip_address', label: t('admin.usage.ipAddress'), sortable: false }
])

const hiddenColumns = reactive<Set<string>>(new Set())

const toggleableColumns = computed(() =>
  allColumns.value.filter(col => !ALWAYS_VISIBLE.includes(col.key))
)

const visibleColumns = computed(() =>
  allColumns.value.filter(col =>
    ALWAYS_VISIBLE.includes(col.key) || !hiddenColumns.has(col.key)
  )
)

const isColumnVisible = (key: string) => !hiddenColumns.has(key)

const toggleColumn = (key: string) => {
  if (hiddenColumns.has(key)) {
    hiddenColumns.delete(key)
  } else {
    hiddenColumns.add(key)
  }
  try {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
    localStorage.setItem(HIDDEN_COLUMNS_VERSION_KEY, HIDDEN_COLUMNS_CURRENT_VERSION)
  } catch (e) {
    console.error('Failed to save columns:', e)
  }
}

// ---- 错误请求 tab 列设置(与用量明细同机制,独立存储) ----
const ERR_ALWAYS_VISIBLE = ['user', 'status', 'created_at', 'actions']
const ERR_DEFAULT_HIDDEN_COLUMNS = ['user_agent']
const ERR_HIDDEN_COLUMNS_KEY = 'usage-error-hidden-columns'

// key 集合须与 OpsErrorLogTable 内部 allColumns 一致
const errAllColumns = computed(() => [
  { key: 'user', label: t('admin.ops.errorLog.user') },
  { key: 'api_key', label: t('admin.ops.errorLog.apiKey') },
  { key: 'account', label: t('admin.ops.errorLog.account') },
  { key: 'platform', label: t('admin.ops.errorLog.platform') },
  { key: 'model', label: t('admin.ops.errorLog.model') },
  { key: 'endpoint', label: t('admin.ops.errorLog.endpoint') },
  { key: 'group', label: t('admin.ops.errorLog.group') },
  { key: 'type', label: t('admin.ops.errorLog.type') },
  { key: 'category', label: t('usage.errors.category') },
  { key: 'status', label: t('admin.ops.errorLog.status') },
  { key: 'message', label: t('admin.ops.errorLog.message') },
  { key: 'created_at', label: t('admin.ops.errorLog.time') },
  { key: 'user_agent', label: t('usage.userAgent') },
  { key: 'client_ip', label: t('admin.ops.errorLog.ip') },
  { key: 'actions', label: t('admin.ops.errorLog.action') },
])

const errHiddenColumns = reactive<Set<string>>(new Set())

const errToggleableColumns = computed(() =>
  errAllColumns.value.filter(col => !ERR_ALWAYS_VISIBLE.includes(col.key))
)

const errVisibleColumnKeys = computed(() =>
  errAllColumns.value
    .filter(col => ERR_ALWAYS_VISIBLE.includes(col.key) || !errHiddenColumns.has(col.key))
    .map(col => col.key)
)

const toggleErrColumn = (key: string) => {
  if (errHiddenColumns.has(key)) {
    errHiddenColumns.delete(key)
  } else {
    errHiddenColumns.add(key)
  }
  try {
    localStorage.setItem(ERR_HIDDEN_COLUMNS_KEY, JSON.stringify([...errHiddenColumns]))
  } catch (e) {
    console.error('Failed to save error columns:', e)
  }
}

const loadSavedErrColumns = () => {
  try {
    const saved = localStorage.getItem(ERR_HIDDEN_COLUMNS_KEY)
    const keys = saved ? (JSON.parse(saved) as string[]) : ERR_DEFAULT_HIDDEN_COLUMNS
    keys.forEach((key) => errHiddenColumns.add(key))
  } catch {
    ERR_DEFAULT_HIDDEN_COLUMNS.forEach((key) => errHiddenColumns.add(key))
  }
}

// 列设置下拉按当前 tab 分发
const currentToggleableColumns = computed(() =>
  activeTab.value === 'errors' ? errToggleableColumns.value : toggleableColumns.value
)
const isCurrentColumnVisible = (key: string) =>
  activeTab.value === 'errors' ? !errHiddenColumns.has(key) : isColumnVisible(key)
const toggleCurrentColumn = (key: string) =>
  activeTab.value === 'errors' ? toggleErrColumn(key) : toggleColumn(key)

const loadSavedColumns = () => {
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (saved) {
      (JSON.parse(saved) as string[]).forEach((key) => {
        hiddenColumns.add(key)
      })
      const savedVersion = localStorage.getItem(HIDDEN_COLUMNS_VERSION_KEY)
      if (savedVersion !== HIDDEN_COLUMNS_CURRENT_VERSION) {
        if (savedVersion !== HIDDEN_COLUMNS_PREV_VERSION) {
          hiddenColumns.add('request_id')
        }
        hiddenColumns.add('upstream_request_id')
        localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
        localStorage.setItem(HIDDEN_COLUMNS_VERSION_KEY, HIDDEN_COLUMNS_CURRENT_VERSION)
      }
    } else {
      DEFAULT_HIDDEN_COLUMNS.forEach((key) => {
        hiddenColumns.add(key)
      })
      localStorage.setItem(HIDDEN_COLUMNS_VERSION_KEY, HIDDEN_COLUMNS_CURRENT_VERSION)
    }
  } catch {
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => {
      hiddenColumns.add(key)
    })
  }
}

// Detail tabs
type DetailTab = 'usage' | 'errors' | 'ranking'
const activeTab = ref<DetailTab>('usage')
const detailTabs = computed(() => [
  { key: 'usage' as const, label: t('usage.tabs.usage'), icon: 'document' as const },
  { key: 'errors' as const, label: t('usage.tabs.errors'), icon: 'exclamationTriangle' as const },
  { key: 'ranking' as const, label: t('usage.tabs.ranking'), icon: 'chart' as const },
])
const detailTabItems = computed(() =>
  detailTabs.value.map((tab) => ({
    value: tab.key,
    label: tab.label,
  })),
)
const usageFiltersRef = ref<InstanceType<typeof UsageFilters> | null>(null)
const rankingMounted = ref(false)
const rankingRef = ref<InstanceType<typeof UserTokenRanking> | null>(null)

const switchTab = (tab: DetailTab) => {
  activeTab.value = tab
  if (tab === 'errors' && errRows.value.length === 0) loadAdminErrors()
  if (tab === 'ranking') rankingMounted.value = true
}

// Error tab state
let errReqSeq = 0
const errRows = ref<OpsErrorLog[]>([])
const errLoading = ref(false)
const errPage = ref(1)
const errPageSize = ref(20)
const errTotal = ref(0)
const errSortBy = ref('created_at')
const errSortOrder = ref<'asc' | 'desc'>('desc')
const showErrorModal = ref(false)
const selectedErrorId = ref<number | null>(null)

// 注意：'YYYY-MM-DDT00:00:00' 无时区后缀，按本地时区解析后再转 UTC——与页面其它日期处理语义一致，刻意如此，勿改成 'T00:00:00Z'
const toRFC3339 = (d: string | undefined, endOfDay = false): string | undefined =>
  d ? new Date(d + (endOfDay ? 'T23:59:59.999' : 'T00:00:00')).toISOString() : undefined

const loadAdminErrors = async () => {
  errAbortController?.abort()
  const controller = new AbortController()
  errAbortController = controller
  const seq = ++errReqSeq
  errLoading.value = true
  try {
    const resp = await listErrorLogs({
      page: errPage.value,
      page_size: errPageSize.value,
      view: 'all',
      start_time: exactWindow.value?.start_time ?? toRFC3339(filters.value.start_date),
      end_time: exactWindow.value?.end_time ?? toRFC3339(filters.value.end_date, true),
      user_id: filters.value.user_id ?? undefined,
      api_key_id: filters.value.api_key_id ?? undefined,
      account_id: filters.value.account_id ?? undefined,
      group_id: filters.value.group_id ?? undefined,
      model: filters.value.model || undefined,
      phase: filters.value.error_phase || undefined,
      category: filters.value.error_category || undefined,
      status_codes: filters.value.status_code != null ? String(filters.value.status_code) : undefined,
      sort_by: errSortBy.value,
      sort_order: errSortOrder.value,
    }, { signal: controller.signal })
    if (seq !== errReqSeq || controller.signal.aborted) return
    errRows.value = resp.items
    errTotal.value = resp.total
  } catch (error: any) {
    if (seq !== errReqSeq || controller.signal.aborted || isCanceledError(error)) return
    console.error('Failed to load admin errors:', error)
    appStore.showError(t('usage.errors.failedToLoad'))
  } finally {
    if (seq === errReqSeq) errLoading.value = false
  }
}

const onErrSort = (sortBy: string, sortOrder: 'asc' | 'desc') => {
  errSortBy.value = sortBy
  errSortOrder.value = sortOrder
  errPage.value = 1
  loadAdminErrors()
}
const onErrPage = (p: number) => { errPage.value = p; loadAdminErrors() }
const onErrPageSize = (s: number) => { errPageSize.value = s; errPage.value = 1; loadAdminErrors() }
const openError = (id: number) => { selectedErrorId.value = id; showErrorModal.value = true }

const showColumnDropdown = ref(false)
const columnDropdownRef = ref<HTMLElement | null>(null)

onMounted(() => {
  applyRouteQueryFilters()
  void loadRouteUserFilterLabel()
  void loadRouteAccountFilterLabel()
  loadLogs()
  loadStats()
  loadModelStats(modelDistributionSource.value, true)
  window.setTimeout(() => {
    void loadChartData()
  }, 120)
  loadSavedColumns()
  loadSavedErrColumns()
})
onUnmounted(() => {
  errReqSeq++
  abortController?.abort()
  statsAbortController?.abort()
  modelStatsAbortController?.abort()
  chartAbortController?.abort()
  errAbortController?.abort()
  exportAbortController?.abort()
})

watch(modelDistributionSource, (source) => {
  void loadModelStats(source)
})

defineExpose({ requestedModelStats, refreshData })
</script>
