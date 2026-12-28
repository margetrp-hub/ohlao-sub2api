<template>
  <AppLayout>
    <PearlUsageSurface class="composition-page usage-view" :data-theme-surface="activeThemeId">
      <header v-show="!isHeaderDocked" :hidden="isHeaderDocked" class="composition-section composition-wide usage-command-header">
        <div v-if="!isHeaderDocked" class="usage-command-copy"><span class="pearl-usage-eyebrow">WORKSPACE / USAGE</span><h1>{{ t('usage.title') }}</h1><button type="button" class="usage-records-jump" aria-controls="usage-detail-records" @click="jumpToRecords">{{ t('usage.jumpToRecords') }} ↓</button></div>
        <Teleport :to="headerActionsTarget || 'body'" :disabled="!isHeaderDocked">
          <div class="usage-command-actions">
            <button v-if="isHeaderDocked" type="button" class="usage-records-jump" aria-controls="usage-detail-records" @click="jumpToRecords">{{ t('usage.jumpToRecords') }} ↓</button>
            <DateRangePicker v-model:start-date="startDate" v-model:end-date="endDate" v-model:preset="datePreset" @change="onDateRangeChange" />
            <div class="usage-granularity"><UiSegmentedControl :model-value="granularity" :options="granularitySegmentedOptions" :label="t('admin.dashboard.granularity')" size="sm" @update:model-value="onGranularityChange" /></div>
          </div>
        </Teleport>
      </header>
      <section class="pearl-usage-analytics composition-section" aria-label="使用记录分析">
        <PearlUsageMetrics :stats="usageStats" :loading="endpointStatsLoading" :error="statsError" @retry="loadStats()" />
        <PearlUsageCharts
          v-model:model-metric="modelDistributionMetric"
          v-model:group-metric="groupDistributionMetric"
          v-model:endpoint-metric="endpointDistributionMetric"
          v-model:endpoint-source="endpointDistributionSource"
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

      <div class="composition-section card overflow-hidden">
        <div v-if="errorViewEnabled" class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--pearl-divider)] px-5 py-2.5">
          <UiSegmentedControl
            :model-value="activeTab"
            :options="usageTabOptions"
            :label="t('usage.title')"
            size="sm"
            block="responsive"
            @update:model-value="onUsageTabChange"
          />
          <div ref="usageIpGeoTargetRef" class="flex items-center empty:hidden" />
        </div>

        <div class="border-b border-[var(--pearl-divider)] px-5 py-3">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div v-if="activeTab === 'errors'" class="flex flex-1 flex-wrap items-center gap-2">
              <div class="w-full sm:w-44">
                <Select v-model="errorFilter.api_key_id" :options="errorKeyOptions" :placeholder="t('usage.errors.keyName')" :aria-label="t('usage.errors.keyName')" @change="applyErrorFilters" />
              </div>
              <div class="w-full sm:w-48">
                <Select
                  v-model="errorFilter.model"
                  :options="errorModelOptions"
                  searchable
                  creatable
                  clearable
                  :placeholder="t('usage.errors.model')"
                  :aria-label="t('usage.errors.model')"
                  @change="applyErrorFilters"
                />
              </div>
              <div class="w-full sm:w-40">
                <Select v-model="errorFilter.category" :options="errorCategoryOptions" :placeholder="t('usage.errors.category')" :aria-label="t('usage.errors.category')" @change="applyErrorFilters" />
              </div>
              <div class="w-full sm:w-36">
                <Select v-model="errorFilter.status_code" :options="errorStatusOptions" :placeholder="t('usage.errors.status')" :aria-label="t('usage.errors.status')" @change="applyErrorFilters" />
              </div>
            </div>
            <div v-else class="flex flex-1 flex-col gap-2.5">
              <div class="flex flex-wrap items-center gap-2">
                <div class="w-full sm:w-44">
                  <Select v-model="filters.api_key_id" :options="apiKeyOptions" :placeholder="t('usage.apiKeyFilter')" :aria-label="t('usage.apiKeyFilter')" @change="applyFilters" />
                </div>
                <div class="w-full sm:w-48">
                  <Select v-model="filters.model" :options="modelOptions" searchable :placeholder="t('usage.model')" :aria-label="t('usage.model')" @change="applyFilters" />
                </div>
                <div class="w-full sm:w-44">
                  <Select v-model="filters.group_id" :options="groupOptions" searchable :placeholder="t('admin.usage.group')" :aria-label="t('admin.usage.group')" @change="applyFilters" />
                </div>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm inline-flex items-center gap-1.5"
                  :aria-expanded="showMoreFilters"
                  @click="showMoreFilters = !showMoreFilters"
                >
                  <span>{{ isZh ? (showMoreFilters ? '收起高级筛选' : '更多筛选') : (showMoreFilters ? 'Less filters' : 'More filters') }}</span>
                  <span v-if="activeMoreFilterCount > 0" class="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--accent-soft)] px-1 text-[10px] font-semibold text-[var(--accent)]">
                    {{ activeMoreFilterCount }}
                  </span>
                </button>
              </div>
              <div v-show="showMoreFilters" class="flex flex-wrap items-end gap-2.5 border-t border-[var(--pearl-divider)] pt-2.5">
                <div class="w-full sm:w-auto sm:min-w-[180px]">
                  <label class="input-label">{{ t('usage.type') }}</label>
                  <Select v-model="filters.request_type" :options="requestTypeOptions" @change="applyFilters" />
                </div>
                <div class="w-full sm:w-auto sm:min-w-[180px]">
                  <label class="input-label">{{ t('usage.compactionFilter') }}</label>
                  <Select v-model="filters.native_compaction_v2" :options="compactionOptions" @change="applyFilters" />
                </div>
                <div v-if="subscriptionFeatureEnabled" class="w-full sm:w-auto sm:min-w-[200px]">
                  <label class="input-label">{{ t('admin.usage.billingType') }}</label>
                  <Select v-model="filters.billing_type" :options="billingTypeOptions" @change="applyFilters" />
                </div>
                <div class="w-full sm:w-auto sm:min-w-[200px]">
                  <label class="input-label">{{ t('admin.usage.billingMode') }}</label>
                  <Select v-model="filters.billing_mode" :options="billingModeOptions" @change="applyFilters" />
                </div>
              </div>
            </div>

            <div class="pearl-usage-filter-actions flex w-full flex-wrap items-center justify-end gap-3 sm:w-auto">
              <button type="button" @click="refreshData" :disabled="activeTab === 'errors' ? errorLoading : loading" class="btn btn-secondary">
                {{ t('common.refresh') }}
              </button>
              <button type="button" @click="resetFilters" class="btn btn-secondary">
                {{ t('common.reset') }}
              </button>
              <div class="relative" ref="columnDropdownRef">
                <button
                  type="button"
                  data-testid="usage-column-settings"
                  @click="showColumnDropdown = !showColumnDropdown"
                  class="btn btn-secondary px-2 md:px-3"
                  :title="t('admin.users.columnSettings')"
                >
                  <Icon name="grid" size="sm" />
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
                    type="button"
                    :data-testid="`usage-column-toggle-${col.key}`"
                    @click="toggleCurrentColumn(col.key)"
                    class="flex w-full items-center justify-between px-4 py-2 text-left text-sm"
                  >
                    <span>{{ col.label }}</span>
                    <Icon v-if="isCurrentColumnVisible(col.key)" name="check" size="sm" class="text-primary-500" />
                  </button>
                </FloatingMenu>
              </div>
              <button v-if="activeTab !== 'errors'" type="button" @click="exportToCSV" :disabled="exporting" class="btn btn-primary">
                {{ exporting ? t('usage.exporting') : t('usage.exportCsv') }}
              </button>
            </div>
          </div>
        </div>

        <div v-show="activeTab === 'usage'">
          <UsageTable id="usage-detail-records" tabindex="-1"
            flat
            :ip-geo-target="usageIpGeoTargetRef"
            :data="usageLogs"
            :loading="loading && !logsReady"
            :refreshing="loading && logsReady"
            :error="logsError"
            @retry="loadLogs"
            :columns="visibleColumns"
            :server-side-sort="true"
            :show-account-billing="false"
            :show-upstream-endpoint="false"
            default-sort-key="created_at"
            default-sort-order="desc"
            @sort="handleSort"
            @ipGeoBatchFailed="handleIpGeoBatchFailed"
          />

          <div v-if="pagination.total > 0" class="border-t border-[var(--pearl-divider)] px-4 py-3">
            <Pagination
              :page="pagination.page"
              :total="pagination.total"
              :page-size="pagination.page_size"
              @update:page="handlePageChange"
              @update:pageSize="handlePageSizeChange"
            />
          </div>
        </div>

        <UserErrorRequestsTable id="usage-detail-records" tabindex="-1"
          v-if="errorViewEnabled && errorsTabMounted"
          v-show="activeTab === 'errors'"
          :rows="errorRows"
          :total="errorTotal"
          :loading="errorLoading"
          :error="errorLoadFailed"
          :page="errorPage"
          :page-size="errorPageSize"
          :visible-column-keys="errVisibleColumnKeys"
          @sort="onErrorSort"
          @retry="loadErrors"
          @update:page="onErrorPage"
          @update:pageSize="onErrorPageSize"
          @ipGeoBatchFailed="handleIpGeoBatchFailed"
        />
      </div>
    </PearlUsageSurface>
  </AppLayout>

</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import { UiSegmentedControl } from '@ai-design-system/ui/primitives'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { keysAPI, usageAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import Pagination from '@/components/common/Pagination.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'
import UsageTable from '@/ui/pearl/components/usage/PearlUsageTable.vue'
import PearlUsageSurface from '@/ui/pearl/components/usage/PearlUsageSurface.vue'
import PearlUsageMetrics from '@/ui/pearl/components/usage/PearlUsageMetrics.vue'
import PearlUsageCharts from '@/ui/pearl/components/usage/PearlUsageCharts.vue'
import Icon from '@/components/icons/Icon.vue'
import UserErrorRequestsTable from '@/components/user/UserErrorRequestsTable.vue'
import { getPersistedPageSize } from '@/composables/usePersistedPageSize'
import { formatReasoningEffort } from '@/utils/format'
import { getBillingModeLabel, getDisplayBillingMode as resolveDisplayBillingMode } from '@/utils/billingMode'
import { resolveUsageRequestType, requestTypeToLegacyStream } from '@/utils/usageRequestType'
import { LAST_24_HOURS_PRESET, getRolling24HoursRange, type ExactTimeWindow } from '@/utils/timeRange'
import type {
  ApiKey,
  EndpointStat,
  Group,
  GroupStat,
  ModelStat,
  TrendDataPoint,
  UsageLog,
  UsageQueryParams,
  UsageStatsResponse,
  UserErrorRequest,
} from '@/types'
import type { Column } from '@/components/common/types'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'
import { useUiTheme } from '@/theme/ui-theme-registry'

const { t, locale } = useI18n()
const { isDocked: isHeaderDocked, actionsTarget: headerActionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: t('usage.title'),
  hasActions: true,
}))
const appStore = useAppStore()
const route = useRoute()
const usageIpGeoTargetRef = ref<HTMLElement | null>(null)
const statsError = ref(false)
const modelStatsError = ref(false)
const chartsError = ref(false)
const { activeThemeId } = useUiTheme()

type DistributionMetric = 'tokens' | 'actual_cost'
type EndpointSource = 'inbound' | 'upstream' | 'path'

const usageStats = ref<UsageStatsResponse | null>(null)
const usageLogs = ref<UsageLog[]>([])
const trendData = ref<TrendDataPoint[]>([])
const requestedModelStats = ref<ModelStat[]>([])
const groupStats = ref<GroupStat[]>([])
const inboundEndpointStats = ref<EndpointStat[]>([])
const upstreamEndpointStats = ref<EndpointStat[]>([])
const endpointPathStats = ref<EndpointStat[]>([])

const loading = ref(false)
const logsReady = ref(false)
const logsError = ref(false)
let logsScope = ''
const chartsLoading = ref(false)
const modelStatsLoading = ref(false)
const endpointStatsLoading = ref(false)
const exporting = ref(false)
const errorRows = ref<UserErrorRequest[]>([])
const errorLoading = ref(false)
const errorPage = ref(1)
const errorPageSize = ref(getPersistedPageSize())
const errorsTabMounted = ref(false)
const errorSortBy = ref('created_at')
const errorSortOrder = ref<'asc' | 'desc'>('desc')
const errorTotal = ref(0)
const errorFilter = ref<{ model: string | null; category: string; api_key_id: number | null; status_code: number | null }>({
  model: '',
  category: '',
  api_key_id: null,
  status_code: null,
})

const errorKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allKeys') },
  ...apiKeys.value.map((k) => ({ value: k.id, label: k.name })),
])

// 模型候选取自当前已加载错误中出现过的模型；creatable 允许输入任意片段做后端模糊。
const errorModelOptions = computed<SelectOption[]>(() => {
  const seen = new Set<string>()
  const opts: SelectOption[] = []
  for (const r of errorRows.value) {
    if (r.model && !seen.has(r.model)) {
      seen.add(r.model)
      opts.push({ value: r.model, label: r.model })
    }
  }
  return opts
})

const errorCategoryCodes = ['auth', 'rate_limit', 'quota', 'invalid_request', 'service_unavailable', 'upstream', 'internal', 'cyber']

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('usage.errors.allCategories') },
  ...errorCategoryCodes.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

// 状态码候选用固定常用列表(与管理端 UsageFilters 共用常量),不受当前页数据限制:
// 后端 status_code 过滤对全量生效,若只列当前页出现过的码,用户就选不到仅在后续页的码。
const errorStatusOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: String(c) })),
])

const applyErrorFilters = () => {
  errorPage.value = 1
  void loadErrors()
}

let abortController: AbortController | null = null
let statsAbortController: AbortController | null = null
let modelStatsAbortController: AbortController | null = null
let chartAbortController: AbortController | null = null
let errorAbortController: AbortController | null = null
const isCanceledError = (error: any) =>
  error?.name === 'AbortError' || error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED'
let chartReqSeq = 0
let statsReqSeq = 0
let statsDataKey = ''
let errorReqSeq = 0
let modelStatsReqSeq = 0

const getGranularityForRange = (start: string, end: string): 'day' | 'hour' => {
  const startTime = new Date(`${start}T00:00:00`).getTime()
  const endTime = new Date(`${end}T00:00:00`).getTime()
  return Math.ceil((endTime - startTime) / (1000 * 60 * 60 * 24)) <= 1 ? 'hour' : 'day'
}

const defaultRange = getRolling24HoursRange()
const startDate = ref(defaultRange.start)
const endDate = ref(defaultRange.end)
const datePreset = ref<string | null>(LAST_24_HOURS_PRESET)
const exactWindow = ref<ExactTimeWindow | null>(defaultRange.window)
const granularity = ref<'day' | 'hour'>('hour')

const modelDistributionMetric = ref<DistributionMetric>('actual_cost')
const groupDistributionMetric = ref<DistributionMetric>('actual_cost')
const endpointDistributionMetric = ref<DistributionMetric>('actual_cost')
const endpointDistributionSource = ref<EndpointSource>('inbound')
const activeTab = ref<'usage' | 'errors'>('usage')
const errorViewEnabled = computed(() => appStore.cachedPublicSettings?.allow_user_view_error_requests ?? false)

const filters = ref<UsageQueryParams>({
  start_date: startDate.value,
  end_date: endDate.value,
  request_type: undefined,
  native_compaction_v2: null,
  billing_type: null,
  billing_mode: null,
})
const showMoreFilters = ref(false)
const activeMoreFilterCount = computed(() =>
  [filters.value.request_type, filters.value.native_compaction_v2, filters.value.billing_type, filters.value.billing_mode]
    .filter(value => value !== null && value !== undefined && value !== '').length
)
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

const pagination = reactive({
  page: 1,
  page_size: getPersistedPageSize(),
  total: 0,
})
const sortState = reactive({
  sort_by: 'created_at',
  sort_order: 'desc' as 'asc' | 'desc',
})

const granularitySegmentedOptions = computed(() => [
  { value: 'day', label: t('admin.dashboard.day') },
  { value: 'hour', label: t('admin.dashboard.hour') },
])
const usageTabOptions = computed(() => [
  { value: 'usage', label: t('usage.tabs.usage') },
  { value: 'errors', label: t('usage.tabs.errors') },
])
function onGranularityChange(value: string | number) {
  const next = value === 'day' ? 'day' : 'hour'
  if (granularity.value === next) return
  granularity.value = next
  void loadChartData()
}
function onUsageTabChange(value: string | number) {
  if (value === 'errors') {
    switchToErrors()
    return
  }
  activeTab.value = 'usage'
}
const requestTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
])
const compactionOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') },
])
// 订阅功能关闭后只剩余额计费，「计费类型」筛选（余额/订阅）失去意义，整块隐藏。
const subscriptionFeatureEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const billingTypeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') },
])
const billingModeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') },
])

const apiKeys = ref<ApiKey[]>([])
const groups = ref<Group[]>([])
const modelOptionValues = ref<string[]>([])

const apiKeyOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.allApiKeys') },
  ...apiKeys.value.map((key) => ({ value: key.id, label: key.name })),
])
const groupOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allGroups') },
  ...groups.value.map((group) => ({ value: group.id, label: group.name })),
])
const modelOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allModels') },
  ...modelOptionValues.value.map((model) => ({ value: model, label: model })),
])

const normalizedFilters = computed<UsageQueryParams>(() => {
  const requestType = filters.value.request_type
  const legacyStream = requestType ? requestTypeToLegacyStream(requestType) : filters.value.stream
  return {
    ...filters.value,
    start_date: startDate.value,
    end_date: endDate.value,
    ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : { start_time: undefined, end_time: undefined }),
    stream: legacyStream === null ? undefined : legacyStream,
  }
})

const buildUsageListParams = (page: number, pageSize: number): UsageQueryParams => ({
  page,
  page_size: pageSize,
  ...normalizedFilters.value,
  sort_by: sortState.sort_by,
  sort_order: sortState.sort_order,
})

const loadLogs = async () => {
  abortController?.abort()
  const controller = new AbortController()
  abortController = controller
  const params = buildUsageListParams(pagination.page, pagination.page_size)
  const scope = JSON.stringify(params)
  const isNewScope = logsScope !== scope
  loading.value = true
  logsError.value = false
  try {
    const res = await usageAPI.query(params, {
      signal: controller.signal,
    })
    if (!controller.signal.aborted) {
      usageLogs.value = res.items
      pagination.total = res.total
      logsReady.value = true
      logsScope = scope
    }
  } catch (error: any) {
    if (controller.signal.aborted || isCanceledError(error)) return
    if (isNewScope) {
      usageLogs.value = []
      pagination.total = 0
      logsReady.value = false
    }
    logsError.value = true
  } finally {
    if (abortController === controller) loading.value = false
  }
}

const loadStats = async () => {
  statsAbortController?.abort()
  const controller = new AbortController()
  statsAbortController = controller
  const seq = ++statsReqSeq
  endpointStatsLoading.value = true
  statsError.value = false
  const params = { ...normalizedFilters.value }
  const dataKey = JSON.stringify(params)
  const isNewScope = statsDataKey !== dataKey
  try {
    const stats = await usageAPI.getStats(params, { signal: controller.signal })
    if (seq !== statsReqSeq || controller.signal.aborted) return
    usageStats.value = stats
    statsDataKey = dataKey
    inboundEndpointStats.value = stats.endpoints || []
    upstreamEndpointStats.value = []
    endpointPathStats.value = []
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

const loadModelStats = async () => {
  modelStatsAbortController?.abort()
  const controller = new AbortController()
  modelStatsAbortController = controller
  const seq = ++modelStatsReqSeq
  modelStatsLoading.value = true
  modelStatsError.value = false
  try {
    const response = await usageAPI.getDashboardModels({
      ...normalizedFilters.value,
      model_source: 'requested',
    }, { signal: controller.signal })
    if (seq !== modelStatsReqSeq || controller.signal.aborted) return
    requestedModelStats.value = response.models || []
    refreshModelOptions(response.models || [])
  } catch (error: any) {
    if (seq !== modelStatsReqSeq || controller.signal.aborted || isCanceledError(error)) return
    modelStatsError.value = true
    console.error('Failed to load model stats:', error)
    requestedModelStats.value = []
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
    const snapshot = await usageAPI.getDashboardSnapshotV2({
      ...normalizedFilters.value,
      granularity: granularity.value,
      include_trend: true,
      include_model_stats: false,
      include_group_stats: true,
    }, { signal: controller.signal })
    if (seq !== chartReqSeq || controller.signal.aborted) return
    trendData.value = snapshot.trend || []
    groupStats.value = snapshot.groups || []
  } catch (error: any) {
    if (seq !== chartReqSeq || controller.signal.aborted || isCanceledError(error)) return
    chartsError.value = true
    console.error('Failed to load chart data:', error)
    trendData.value = []
    groupStats.value = []
  } finally {
    if (seq === chartReqSeq) chartsLoading.value = false
  }
}

const refreshModelOptions = (models: ModelStat[]) => {
  const current = filters.value.model
  const set = new Set(modelOptionValues.value)
  models.forEach((item) => {
    if (item.model) set.add(item.model)
  })
  if (current) set.add(current)
  modelOptionValues.value = Array.from(set).sort()
}

const retryAnalytics = (kind: 'trend' | 'model' | 'endpoint') => {
  if (kind === 'trend') void loadChartData()
  else if (kind === 'model') void loadModelStats()
  else void loadStats()
}

const applyFilters = () => {
  pagination.page = 1
  void loadLogs()
  void loadStats()
  void loadModelStats()
  void loadChartData()
  resetErrorRows()
}

const syncRolling24HoursWindow = () => {
  if (datePreset.value !== LAST_24_HOURS_PRESET) return
  const next = getRolling24HoursRange()
  startDate.value = next.start
  endDate.value = next.end
  filters.value.start_date = next.start
  filters.value.end_date = next.end
  exactWindow.value = next.window
}

const refreshData = () => {
  syncRolling24HoursWindow()
  void loadLogs()
  void loadStats()
  void loadModelStats()
  void loadChartData()
  if (activeTab.value === 'errors') void loadErrors()
}

const resetFilters = () => {
  const next = getRolling24HoursRange()
  startDate.value = next.start
  endDate.value = next.end
  datePreset.value = LAST_24_HOURS_PRESET
  exactWindow.value = next.window
  filters.value = {
    start_date: next.start,
    end_date: next.end,
    request_type: undefined,
    native_compaction_v2: null,
    billing_type: null,
    billing_mode: null,
  }
  granularity.value = 'hour'
  if (activeTab.value === 'errors') {
    errorFilter.value = { model: '', category: '', api_key_id: null, status_code: null }
  }
  applyFilters()
}

const onDateRangeChange = (range: { startDate: string; endDate: string; preset: string | null }) => {
  datePreset.value = range.preset
  if (range.preset === LAST_24_HOURS_PRESET) {
    const next = getRolling24HoursRange()
    startDate.value = next.start
    endDate.value = next.end
    filters.value.start_date = next.start
    filters.value.end_date = next.end
    exactWindow.value = next.window
    granularity.value = 'hour'
  } else {
    startDate.value = range.startDate
    endDate.value = range.endDate
    filters.value.start_date = range.startDate
    filters.value.end_date = range.endDate
    exactWindow.value = null
    granularity.value = getGranularityForRange(range.startDate, range.endDate)
  }
  applyFilters()
}

const handlePageChange = (page: number) => {
  pagination.page = page
  void loadLogs()
}

const handlePageSizeChange = (pageSize: number) => {
  pagination.page_size = pageSize
  pagination.page = 1
  void loadLogs()
}

const handleSort = (key: string, order: 'asc' | 'desc') => {
  sortState.sort_by = key
  sortState.sort_order = order
  pagination.page = 1
  void loadLogs()
}

const handleIpGeoBatchFailed = () => {
  appStore.showError(t('usage.ipGeo.batchFailed'))
}

const getRequestTypeExportText = (log: UsageLog): string => {
  const requestType = resolveUsageRequestType(log)
  if (requestType === 'cyber') return 'Cyber'
  if (requestType === 'live') return 'Live'
  if (requestType === 'ws_v2') return 'WS'
  if (requestType === 'stream') return 'Stream'
  if (requestType === 'sync') return 'Sync'
  return 'Unknown'
}

const getDisplayBillingMode = (
  row: Pick<UsageLog, 'billing_mode' | 'image_count'> | null | undefined
): string | null | undefined => resolveDisplayBillingMode(row)

const escapeCSVValue = (value: unknown): string => {
  if (value == null) return ''
  const str = String(value)
  const escaped = str.replace(/"/g, '""')
  if (str === '-') return str
  if (/^[=+\-@\t\r]/.test(str)) return `"\'${escaped}"`
  if (/[,"\n\r]/.test(str)) return `"${escaped}"`
  return str
}

const EXPORT_PAGE_SIZE = 1000
const EXPORT_RATE_LIMIT_MAX_RETRIES = 3
const EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS = 60

// 导出逐页请求计入按用户的重查询限流；429 时按 Retry-After 等待后重试同一页。
const queryExportPage = async (params: UsageQueryParams) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await usageAPI.query(params)
    } catch (error: any) {
      if (error?.status !== 429 || attempt >= EXPORT_RATE_LIMIT_MAX_RETRIES) throw error
      const waitSeconds = Math.min(
        Math.max(error.retry_after_seconds ?? EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS, 1),
        EXPORT_RATE_LIMIT_MAX_WAIT_SECONDS
      )
      appStore.showInfo(t('usage.exportRateLimited', { seconds: waitSeconds }))
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000))
    }
  }
}

const exportToCSV = async () => {
  if (pagination.total === 0) {
    appStore.showWarning(t('usage.noDataToExport'))
    return
  }
  exporting.value = true
  appStore.showInfo(t('usage.preparingExport'))
  try {
    const allLogs: UsageLog[] = []
    const exportParams = buildUsageListParams(1, EXPORT_PAGE_SIZE)
    const totalPages = Math.ceil(pagination.total / EXPORT_PAGE_SIZE)
    for (let page = 1; page <= totalPages; page++) {
      const response = await queryExportPage({ ...exportParams, page })
      allLogs.push(...response.items)
    }
    if (allLogs.length === 0) {
      appStore.showWarning(t('usage.noDataToExport'))
      return
    }
    const headers = [
      'Time',
      'API Key Name',
      'Model',
      'Reasoning Effort',
      'Inbound Endpoint',
      'IP Address',
      'Type',
      'Billing Mode',
      'Input Tokens',
      'Output Tokens',
      'Cache Read Tokens',
      'Cache Creation Tokens',
      'Rate Multiplier',
      'Billed Cost',
      'Original Cost',
      'First Token (ms)',
      'Duration (ms)',
    ]
    const rows = allLogs.map((log) => [
      log.created_at,
      log.api_key?.name || '',
      log.model,
      formatReasoningEffort(log.reasoning_effort),
      log.inbound_endpoint || '',
      log.ip_address || '',
      getRequestTypeExportText(log),
      getBillingModeLabel(getDisplayBillingMode(log), t),
      log.input_tokens,
      log.output_tokens,
      log.cache_read_tokens,
      log.cache_creation_tokens,
      log.rate_multiplier,
      log.actual_cost.toFixed(8),
      log.total_cost.toFixed(8),
      log.first_token_ms ?? '',
      log.duration_ms ?? '',
    ].map(escapeCSVValue))
    const csvContent = [
      headers.map(escapeCSVValue).join(','),
      ...rows.map((row) => row.join(',')),
    ].join('\n')
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `usage_${exportParams.start_date}_to_${exportParams.end_date}.csv`
    link.click()
    window.URL.revokeObjectURL(url)
    appStore.showSuccess(t('usage.exportSuccess'))
  } catch (error) {
    console.error('CSV Export failed:', error)
    appStore.showError(t('usage.exportFailed'))
  } finally {
    exporting.value = false
  }
}

const ALWAYS_VISIBLE = ['created_at']
const DEFAULT_HIDDEN_COLUMNS = ['user_agent']
const HIDDEN_COLUMNS_KEY = 'user-usage-hidden-columns'

const allColumns = computed<Column[]>(() => [
  { key: 'api_key', label: t('usage.apiKeyFilter'), sortable: false },
  { key: 'model', label: t('usage.model'), sortable: true },
  { key: 'reasoning_effort', label: t('usage.reasoningEffort'), sortable: false },
  { key: 'endpoint', label: t('usage.endpoint'), sortable: false },
  { key: 'ip_address', label: 'IP', sortable: false },
  { key: 'group', label: t('admin.usage.group'), sortable: false },
  { key: 'stream', label: t('usage.type'), sortable: false },
  { key: 'billing_mode', label: t('admin.usage.billingMode'), sortable: false },
  { key: 'tokens', label: t('usage.tokens'), sortable: false },
  { key: 'cost', label: t('usage.cost'), sortable: false },
  { key: 'latency', label: t('usage.latency'), sortable: false },
  { key: 'created_at', label: t('usage.time'), sortable: true },
  { key: 'user_agent', label: t('usage.userAgent'), sortable: false },
])

const hiddenColumns = reactive<Set<string>>(new Set())
const toggleableColumns = computed(() => allColumns.value.filter((col) => !ALWAYS_VISIBLE.includes(col.key)))
const visibleColumns = computed(() =>
  allColumns.value.filter((col) => ALWAYS_VISIBLE.includes(col.key) || !hiddenColumns.has(col.key))
)
const isColumnVisible = (key: string) => !hiddenColumns.has(key)
const toggleColumn = (key: string) => {
  if (hiddenColumns.has(key)) hiddenColumns.delete(key)
  else hiddenColumns.add(key)
  localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
}
const loadSavedColumns = () => {
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    const values = saved ? JSON.parse(saved) as string[] : DEFAULT_HIDDEN_COLUMNS
    values.forEach((key) => hiddenColumns.add(key))
  } catch {
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
  }
}

// 错误请求 tab 独立列设置(机制同用量列设置,存储互不影响)
const ERR_ALWAYS_VISIBLE = ['status', 'created_at']
const ERR_DEFAULT_HIDDEN_COLUMNS = ['user_agent']
const ERR_HIDDEN_COLUMNS_KEY = 'user-usage-error-hidden-columns'

// key 须与 UserErrorRequestsTable 的 allColumns 一致
const errAllColumns = computed<Column[]>(() => [
  { key: 'key_name', label: t('usage.errors.keyName') },
  { key: 'model', label: t('usage.errors.model') },
  { key: 'endpoint', label: t('usage.errors.endpoint') },
  { key: 'client_ip', label: 'IP' },
  { key: 'group', label: t('admin.usage.group') },
  { key: 'type', label: t('usage.type') },
  { key: 'platform', label: t('usage.errors.platform') },
  { key: 'category', label: t('usage.errors.category') },
  { key: 'status', label: t('usage.errors.status') },
  { key: 'message', label: t('usage.errors.message') },
  { key: 'created_at', label: t('usage.errors.time') },
  { key: 'user_agent', label: t('usage.userAgent') },
])

const errHiddenColumns = reactive<Set<string>>(new Set())
const errToggleableColumns = computed(() =>
  errAllColumns.value.filter((col) => !ERR_ALWAYS_VISIBLE.includes(col.key))
)
const errVisibleColumnKeys = computed(() =>
  errAllColumns.value
    .filter((col) => ERR_ALWAYS_VISIBLE.includes(col.key) || !errHiddenColumns.has(col.key))
    .map((col) => col.key)
)
const isErrColumnVisible = (key: string) => !errHiddenColumns.has(key)
const toggleErrColumn = (key: string) => {
  if (errHiddenColumns.has(key)) errHiddenColumns.delete(key)
  else errHiddenColumns.add(key)
  localStorage.setItem(ERR_HIDDEN_COLUMNS_KEY, JSON.stringify([...errHiddenColumns]))
}
const loadSavedErrColumns = () => {
  try {
    const saved = localStorage.getItem(ERR_HIDDEN_COLUMNS_KEY)
    const values = saved ? (JSON.parse(saved) as string[]) : ERR_DEFAULT_HIDDEN_COLUMNS
    values.forEach((key) => errHiddenColumns.add(key))
  } catch {
    ERR_DEFAULT_HIDDEN_COLUMNS.forEach((key) => errHiddenColumns.add(key))
  }
}

// 列设置下拉按当前 tab 分发
const currentToggleableColumns = computed(() =>
  activeTab.value === 'errors' ? errToggleableColumns.value : toggleableColumns.value
)
const isCurrentColumnVisible = (key: string) =>
  activeTab.value === 'errors' ? isErrColumnVisible(key) : isColumnVisible(key)
const toggleCurrentColumn = (key: string) => {
  if (activeTab.value === 'errors') toggleErrColumn(key)
  else toggleColumn(key)
}

const showColumnDropdown = ref(false)
const columnDropdownRef = ref<HTMLElement | null>(null)

const loadApiKeys = async () => {
  const firstPage = await keysAPI.list(1, 100)
  const keys = [...firstPage.items]
  for (let page = 2; page <= firstPage.pages && keys.length > 0; page++) {
    const response = await keysAPI.list(page, 100)
    if (response.items.length === 0) break
    keys.push(...response.items)
  }
  return keys
}

const loadFilterOptions = async () => {
  try {
    const [keys, availableGroups] = await Promise.all([
      loadApiKeys(),
      userGroupsAPI.getAvailable(),
    ])
    apiKeys.value = keys
    groups.value = availableGroups
  } catch (error) {
    console.error('Failed to load usage filter options:', error)
  }
}

const resetErrorRows = () => {
  errorPage.value = 1
  if (activeTab.value === 'errors') {
    void loadErrors()
  } else {
    ++errorReqSeq
    errorLoading.value = false
    errorRows.value = []
    errorTotal.value = 0
  }
}

const errorLoadFailed = ref(false)
const loadErrors = async () => {
  errorAbortController?.abort()
  const controller = new AbortController()
  errorAbortController = controller
  const seq = ++errorReqSeq
  errorLoading.value = true
  errorLoadFailed.value = false
  try {
    const resp = await usageAPI.listMyErrorRequests({
      page: errorPage.value,
      page_size: errorPageSize.value,
      start_date: startDate.value,
      end_date: endDate.value,
      ...(exactWindow.value ? { start_time: exactWindow.value.start_time, end_time: exactWindow.value.end_time } : {}),
      model: (errorFilter.value.model ?? '').trim() || undefined,
      category: errorFilter.value.category || undefined,
      api_key_id: errorFilter.value.api_key_id ?? undefined,
      status_code: errorFilter.value.status_code ?? undefined,
      sort_by: errorSortBy.value,
      sort_order: errorSortOrder.value,
    }, { signal: controller.signal })
    if (seq !== errorReqSeq || controller.signal.aborted) return
    errorRows.value = resp.items
    errorTotal.value = resp.total
  } catch (error: any) {
    if (seq !== errorReqSeq || controller.signal.aborted || isCanceledError(error)) return
    errorRows.value = []
    errorTotal.value = 0
    errorLoadFailed.value = true
    console.error('[UsageView] loadErrors failed:', error)
    appStore.showError(t('usage.errors.failedToLoad'))
  } finally {
    if (seq === errorReqSeq) errorLoading.value = false
  }
}

const onErrorSort = (sortBy: string, sortOrder: 'asc' | 'desc') => {
  errorSortBy.value = sortBy
  errorSortOrder.value = sortOrder
  errorPage.value = 1
  void loadErrors()
}

const onErrorPage = (page: number) => {
  errorPage.value = page
  void loadErrors()
}

const onErrorPageSize = (pageSize: number) => {
  errorPageSize.value = pageSize
  errorPage.value = 1
  void loadErrors()
}

const switchToErrors = () => {
  errorsTabMounted.value = true
  activeTab.value = 'errors'
  if (errorRows.value.length === 0) void loadErrors()
}

function hydrateFiltersFromQuery(rawQuery?: Record<string, unknown>) {
  const getParam = (key: string): string | null => {
    if (rawQuery && key in rawQuery) {
      const val = rawQuery[key]
      if (Array.isArray(val)) return val[0] != null ? String(val[0]) : null
      return val != null ? String(val) : null
    }
    if (!rawQuery && typeof window !== 'undefined' && window.location.search) {
      return new URLSearchParams(window.location.search).get(key)
    }
    return null
  }
  const apiKeyIdRaw = getParam('api_key_id')
  if (apiKeyIdRaw) {
    const parsed = Number(apiKeyIdRaw)
    if (Number.isInteger(parsed) && parsed > 0) {
      filters.value.api_key_id = parsed
      errorFilter.value.api_key_id = parsed
    }
  }
  const groupIdRaw = getParam('group_id')
  if (groupIdRaw) {
    const parsed = Number(groupIdRaw)
    if (Number.isInteger(parsed) && parsed > 0) {
      filters.value.group_id = parsed
    }
  }
  const modelRaw = getParam('model')
  if (modelRaw && modelRaw.trim()) {
    filters.value.model = modelRaw.trim()
    errorFilter.value.model = modelRaw.trim()
  }
  const tabRaw = getParam('tab')
  if (tabRaw === 'errors') {
    errorsTabMounted.value = true
    activeTab.value = 'errors'
  }
}

function onUsageSoftRefresh(event: Event) {
  if (event.type === 'pearl:intent' && (event as CustomEvent<{ action?: string }>).detail?.action !== 'refresh') return
  event.preventDefault()
  refreshData()
}

if (route) {
  watch(
    () => [route.query.api_key_id, route.query.group_id, route.query.model, route.query.tab],
    () => {
      hydrateFiltersFromQuery(route.query as Record<string, unknown>)
      refreshData()
    },
  )
}

onMounted(() => {
  loadSavedColumns()
  loadSavedErrColumns()
  hydrateFiltersFromQuery(route?.query as Record<string, unknown> | undefined)
  window.addEventListener('pearl:refresh', onUsageSoftRefresh)
  window.addEventListener('pearl:intent', onUsageSoftRefresh)
  void loadFilterOptions()
  refreshData()
})

onUnmounted(() => {
  ++errorReqSeq
  abortController?.abort()
  statsAbortController?.abort()
  modelStatsAbortController?.abort()
  chartAbortController?.abort()
  errorAbortController?.abort()
  window.removeEventListener('pearl:refresh', onUsageSoftRefresh)
  window.removeEventListener('pearl:intent', onUsageSoftRefresh)
})

watch(endpointDistributionSource, () => {
  // Endpoint source switching is handled by the chart component using already loaded stats.
})
function jumpToRecords() {
  const records = document.getElementById('usage-detail-records')
  records?.focus({ preventScroll: true })
  records?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
</script>

<style scoped>
.usage-records-jump{display:none}
#usage-detail-records{scroll-margin-block-start:4rem}
@container pearl-usage (max-width:640px){
  .usage-command-copy{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;width:100%}
  .pearl-usage-eyebrow{grid-column:1/-1}
  .usage-records-jump{display:inline-flex;align-items:center;min-height:44px;padding:0 .4rem;color:var(--accent);font-size:.8125rem;font-weight:550}
}
</style>
