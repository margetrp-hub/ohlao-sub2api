<template>
  <div class="card p-4">
    <div class="mb-4 flex items-center justify-between gap-3">
      <h3 class="text-sm font-semibold text-ui-text">
        {{ !enableRankingView || activeView === 'model_distribution'
          ? t('admin.dashboard.modelDistribution')
          : t('admin.dashboard.spendingRankingTitle') }}
      </h3>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <div
          v-if="showSourceToggle"
          class="instrument-segmented-control"
        >
          <button
            type="button"
            :aria-pressed="source === 'requested'"
            :data-active="source === 'requested' || undefined"
            @click="emit('update:source', 'requested')"
          >
            {{ t('usage.requestedModel') }}
          </button>
          <button
            type="button"
            :aria-pressed="source === 'upstream'"
            :data-active="source === 'upstream' || undefined"
            @click="emit('update:source', 'upstream')"
          >
            {{ t('usage.upstreamModel') }}
          </button>
          <button
            type="button"
            :aria-pressed="source === 'mapping'"
            :data-active="source === 'mapping' || undefined"
            @click="emit('update:source', 'mapping')"
          >
            {{ t('usage.mapping') }}
          </button>
        </div>
        <div
          v-if="showMetricToggle"
          class="instrument-segmented-control"
        >
          <button
            type="button"
            :aria-pressed="metric === 'tokens'"
            :data-active="metric === 'tokens' || undefined"
            @click="emit('update:metric', 'tokens')"
          >
            {{ t('admin.dashboard.metricTokens') }}
          </button>
          <button
            type="button"
            :aria-pressed="metric === 'actual_cost'"
            :data-active="metric === 'actual_cost' || undefined"
            @click="emit('update:metric', 'actual_cost')"
          >
            {{ t('admin.dashboard.metricActualCost') }}
          </button>
        </div>
        <div v-if="enableRankingView" class="instrument-segmented-control">
          <button
            type="button"
            :aria-pressed="activeView === 'model_distribution'"
            :data-active="activeView === 'model_distribution' || undefined"
            @click="activeView = 'model_distribution'"
          >
            {{ t('admin.dashboard.viewModelDistribution') }}
          </button>
          <button
            type="button"
            :aria-pressed="activeView === 'spending_ranking'"
            :data-active="activeView === 'spending_ranking' || undefined"
            @click="activeView = 'spending_ranking'"
          >
            {{ t('admin.dashboard.viewSpendingRanking') }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="activeView === 'model_distribution' && loading" class="flex h-48 items-center justify-center">
      <div v-if="showChartLoading" class="pearl-breath-loader is-visible min-h-0" role="status" :aria-label="t('common.loading')">
        <span class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></span>
      </div>
    </div>
    <div
      v-else-if="activeView === 'model_distribution' && displayModelStats.length > 0 && modelRingSlices.length > 0"
      class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6"
    >
      <div class="dist-ring-only mx-auto h-44 w-44 shrink-0">
        <UiKineticRing
          :slices="modelRingSlices"
          :center-label="modelCenterLabel"
          :center-value="modelCenterValue"
          :center-sub="modelCenterSub"
          :format-value="formatModelMetric"
          feel="fluid"
        />
      </div>
      <div class="max-h-48 w-full min-w-0 flex-1 overflow-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-ui-muted">
              <th class="pb-2 text-left">{{ t('admin.dashboard.model') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" class="pb-2 text-right">{{ t('admin.dashboard.accountCost') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(model, idx) in displayModelStats" :key="model.model">
              <tr
                class="border-t border-ui-border transition-colors"
                :class="enableBreakdown ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @click="enableBreakdown && toggleBreakdown('model', model.model)"
              >
                <td
                  class="max-w-[100px] truncate py-1.5 font-medium"
                  :class="enableBreakdown ? 'text-primary-600 hover:opacity-80 dark:text-primary-400' : 'text-ui-text'"
                  :title="model.model"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full" :style="{ backgroundColor: getRowSwatch(idx) }" aria-hidden="true" />
                    <svg v-if="enableBreakdown && expandedKey === `model-${model.model}`" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M19 9l-7 7-7-7"/></svg>
                    <svg v-else-if="enableBreakdown" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M9 5l7 7-7 7"/></svg>
                    {{ model.model }}
                  </span>
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-muted">
                  {{ formatNumber(model.requests) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-muted">
                  {{ formatTokens(model.total_tokens) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-[var(--success)]">
                  ${{ formatCost(model.actual_cost) }}
                </td>
                <td v-if="showAccountCost" class="py-1.5 text-right tabular-nums text-[var(--warning)]">
                  ${{ formatCost(model.account_cost) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-faint">
                  ${{ formatCost(model.cost) }}
                </td>
              </tr>
              <tr v-if="expandedKey === `model-${model.model}`">
                <td :colspan="distributionColspan" class="p-0">
                  <UserBreakdownSubTable
                    :items="breakdownItems"
                    :loading="breakdownLoading"
                    :show-account-cost="showAccountCost"
                  />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
    <div
      v-else-if="activeView === 'model_distribution'"
      class="flex h-48 items-center justify-center text-sm text-ui-muted"
    >
      {{ t('admin.dashboard.noDataAvailable') }}
    </div>

    <div v-else-if="rankingLoading" class="flex h-48 items-center justify-center">
      <div v-if="showRankingLoading" class="pearl-breath-loader is-visible min-h-0" role="status" :aria-label="t('common.loading')">
        <span class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></span>
      </div>
    </div>
    <div
      v-else-if="rankingError"
      class="flex h-48 items-center justify-center text-sm text-ui-muted"
    >
      {{ t('admin.dashboard.failedToLoad') }}
    </div>
    <div v-else-if="rankingDisplayItems.length > 0 && rankingRingSlices.length > 0" class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div class="dist-ring-only mx-auto h-44 w-44 shrink-0">
        <UiKineticRing
          :slices="rankingRingSlices"
          :center-label="rankingCenterLabel"
          :center-value="rankingCenterValue"
          :center-sub="rankingCenterSub"
          :format-value="formatRankingMetric"
          feel="fluid"
        />
      </div>
      <div class="max-h-48 w-full min-w-0 flex-1 overflow-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-ui-muted">
              <th class="pb-2 text-left">{{ t('admin.dashboard.spendingRankingUser') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingRequests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingTokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.spendingRankingSpend') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(item, index) in rankingDisplayItems"
              :key="item.isOther ? 'others' : `${item.user_id}-${index}`"
              class="border-t border-ui-border transition-colors"
              :class="item.isOther
                ? 'bg-gray-50/70 dark:bg-dark-700/20'
                : 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40'"
              @click="item.isOther ? undefined : emit('ranking-click', item)"
            >
              <td class="py-1.5">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="shrink-0 text-[11px] font-semibold text-ui-muted">
                    {{ item.isOther ? 'Σ' : `#${index + 1}` }}
                  </span>
                  <span
                    class="block max-w-[140px] truncate font-medium text-ui-text"
                    :title="getRankingRowLabel(item)"
                  >
                    {{ getRankingRowLabel(item) }}
                  </span>
                </div>
              </td>
              <td class="py-1.5 text-right text-ui-muted">
                {{ formatNumber(item.requests) }}
              </td>
              <td class="py-1.5 text-right text-ui-muted">
                {{ formatTokens(item.tokens) }}
              </td>
              <td class="py-1.5 text-right text-green-600 dark:text-green-400">
                ${{ formatCost(item.actual_cost) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <div
      v-else
      class="flex h-48 items-center justify-center text-sm text-ui-muted"
    >
      {{ t('admin.dashboard.noDataAvailable') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiKineticRing } from '@ai-design-system/ui/charts'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { ModelStat, UserSpendingRankingItem, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'

const DISTRIBUTION_TONES = ['accent', 'teal', 'slate', 'amber', 'danger'] as const
const DISTRIBUTION_SWATCH_VARS: Record<(typeof DISTRIBUTION_TONES)[number] | 'muted', string> = {
  accent: 'var(--ui-accent, var(--accent))',
  teal: 'var(--ui-success, var(--success))',
  slate: 'var(--ui-info, #64748b)',
  amber: 'var(--ui-warning, var(--warning))',
  danger: 'var(--ui-danger, var(--danger))',
  muted: 'var(--ui-muted, var(--muted))',
}

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'
type ModelSource = 'requested' | 'upstream' | 'mapping'
type RankingDisplayItem = UserSpendingRankingItem & { isOther?: boolean }
const props = withDefaults(defineProps<{
  modelStats: ModelStat[]
  upstreamModelStats?: ModelStat[]
  mappingModelStats?: ModelStat[]
  source?: ModelSource
  enableRankingView?: boolean
  rankingItems?: UserSpendingRankingItem[]
  rankingTotalActualCost?: number
  rankingTotalRequests?: number
  rankingTotalTokens?: number
  loading?: boolean
  metric?: DistributionMetric
  showSourceToggle?: boolean
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  rankingLoading?: boolean
  rankingError?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), {
  upstreamModelStats: () => [],
  mappingModelStats: () => [],
  source: 'requested',
  enableRankingView: false,
  rankingItems: () => [],
  rankingTotalActualCost: 0,
  rankingTotalRequests: 0,
  rankingTotalTokens: 0,
  loading: false,
  metric: 'tokens',
  showSourceToggle: false,
  showMetricToggle: false,
  enableBreakdown: true,
  showAccountCost: true,
  rankingLoading: false,
  rankingError: false
})

const showChartLoading = useDelayedLoading(() => props.loading)
const showRankingLoading = useDelayedLoading(() => props.rankingLoading)

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)

const toggleBreakdown = async (type: string, id: string) => {
  const key = `${type}-${id}`
  if (expandedKey.value === key) {
    expandedKey.value = null
    return
  }
  expandedKey.value = key
  breakdownLoading.value = true
  breakdownItems.value = []
  try {
    const res = await getUserBreakdown({
      ...props.filters,
      start_date: props.startDate,
      end_date: props.endDate,
      model: id,
      model_source: props.source,
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
  'update:source': [value: ModelSource]
  'ranking-click': [item: UserSpendingRankingItem]
}>()

const enableRankingView = computed(() => props.enableRankingView)
const showAccountCost = computed(() => props.showAccountCost)
const distributionColspan = computed(() => showAccountCost.value ? 6 : 5)
const activeView = ref<'model_distribution' | 'spending_ranking'>('model_distribution')

function getRowSwatch(index: number, isOther = false): string {
  const tone = isOther || index >= DISTRIBUTION_TONES.length ? 'muted' : DISTRIBUTION_TONES[index]
  return DISTRIBUTION_SWATCH_VARS[tone]
}

const displayModelStats = computed(() => {
  const sourceStats = props.source === 'upstream'
    ? props.upstreamModelStats
    : props.source === 'mapping'
      ? props.mappingModelStats
      : props.modelStats
  if (!sourceStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...sourceStats].sort((a, b) => toFiniteNumber(b[metricKey]) - toFiniteNumber(a[metricKey]))
})

const modelTotalMetric = computed(() =>
  displayModelStats.value.reduce((sum, m) => sum + toFiniteNumber(props.metric === 'actual_cost' ? m.actual_cost : m.total_tokens), 0)
)

const modelRingSlices = computed(() =>
  displayModelStats.value.map((m, idx) => ({
    id: `model-${m.model}`,
    label: m.model,
    value: toFiniteNumber(props.metric === 'actual_cost' ? m.actual_cost : m.total_tokens),
    tone: idx < DISTRIBUTION_TONES.length ? DISTRIBUTION_TONES[idx] : ('muted' as const),
  }))
)

const modelCenterLabel = computed(() => displayModelStats.value[0]?.model || t('admin.dashboard.model'))
const modelCenterValue = computed(() =>
  props.metric === 'actual_cost' ? `$${formatCost(modelTotalMetric.value)}` : formatTokens(modelTotalMetric.value)
)
const modelCenterSub = computed(() => {
  const top = displayModelStats.value[0]
  if (!top || modelTotalMetric.value <= 0) return `${displayModelStats.value.length}`
  const topVal = toFiniteNumber(props.metric === 'actual_cost' ? top.actual_cost : top.total_tokens)
  return `${((topVal / modelTotalMetric.value) * 100).toFixed(1)}%`
})
const formatModelMetric = (value: number) =>
  props.metric === 'actual_cost' ? `$${formatCost(value)}` : formatTokens(value)

const otherRankingItem = computed<RankingDisplayItem | null>(() => {
  if (!props.rankingItems?.length) return null

  const rankedActualCost = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.actual_cost), 0)
  const rankedRequests = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.requests), 0)
  const rankedTokens = props.rankingItems.reduce((sum, item) => sum + toFiniteNumber(item.tokens), 0)

  const otherActualCost = Math.max((props.rankingTotalActualCost || 0) - rankedActualCost, 0)
  const otherRequests = Math.max((props.rankingTotalRequests || 0) - rankedRequests, 0)
  const otherTokens = Math.max((props.rankingTotalTokens || 0) - rankedTokens, 0)

  if (otherActualCost <= 0.000001 && otherRequests <= 0 && otherTokens <= 0) return null

  return {
    user_id: 0,
    email: '',
    username: '',
    actual_cost: otherActualCost,
    requests: otherRequests,
    tokens: otherTokens,
    isOther: true
  }
})

const rankingDisplayItems = computed<RankingDisplayItem[]>(() => {
  if (!props.rankingItems?.length) return []
  return otherRankingItem.value
    ? [...props.rankingItems, otherRankingItem.value]
    : [...props.rankingItems]
})

const rankingRingSlices = computed(() =>
  rankingDisplayItems.value.map((item, idx) => ({
    id: item.isOther ? 'ranking-others' : `ranking-${item.user_id}-${idx}`,
    label: item.isOther ? t('admin.dashboard.spendingRankingOther') : `#${idx + 1} ${getRankingUserLabel(item)}`,
    value: toFiniteNumber(item.actual_cost),
    tone: item.isOther
      ? ('muted' as const)
      : DISTRIBUTION_TONES[idx % DISTRIBUTION_TONES.length],
  }))
)

const rankingTotalCost = computed(() =>
  rankingRingSlices.value.reduce((sum, item) => sum + item.value, 0)
)
const rankingCenterLabel = computed(() =>
  rankingDisplayItems.value[0] ? getRankingRowLabel(rankingDisplayItems.value[0]) : t('admin.dashboard.spendingRankingTitle')
)
const rankingCenterValue = computed(() => `$${formatCost(rankingTotalCost.value)}`)
const rankingCenterSub = computed(() => {
  const top = rankingRingSlices.value[0]
  if (!top || rankingTotalCost.value <= 0) return ''
  return `${((top.value / rankingTotalCost.value) * 100).toFixed(1)}%`
})
const formatRankingMetric = (value: number) => `$${formatCost(value)}`

const formatTokens = (value: number): string => {
  if (value >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(2)}B`
  } else if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M`
  } else if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)}K`
  }
  return value.toLocaleString()
}

const formatNumber = (value: number): string => {
  return toFiniteNumber(value).toLocaleString()
}

const getRankingUserLabel = (item: UserSpendingRankingItem): string => {
  if (item.username?.trim()) return item.username.trim()
  if (item.email?.trim()) return item.email.trim()
  return t('admin.redeem.userPrefix', { id: item.user_id })
}

const getRankingRowLabel = (item: RankingDisplayItem): string => {
  if (item.isOther) return t('admin.dashboard.spendingRankingOther')
  return getRankingUserLabel(item)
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
</script>

<style scoped>
.dist-ring-only :deep(.ui-kring) {
  justify-content: center;
}
.dist-ring-only :deep(.ui-kring-visual) {
  width: 176px;
  height: 176px;
}
.dist-ring-only :deep(.ui-kring-legend) {
  display: none;
}
</style>
