<template>
  <div class="card p-4">
    <div class="mb-4 flex items-center justify-between gap-3">
      <h3 class="text-sm font-semibold text-ui-text">
        {{ title || t('usage.endpointDistribution') }}
      </h3>
      <div class="flex flex-wrap items-center justify-end gap-2">
        <div
          v-if="showSourceToggle"
          class="instrument-segmented-control"
        >
          <button
            type="button"
            :aria-pressed="source === 'inbound'"
            :data-active="source === 'inbound' || undefined"
            @click="emit('update:source', 'inbound')"
          >
            {{ t('usage.inbound') }}
          </button>
          <button
            type="button"
            :aria-pressed="source === 'upstream'"
            :data-active="source === 'upstream' || undefined"
            @click="emit('update:source', 'upstream')"
          >
            {{ t('usage.upstream') }}
          </button>
          <button
            type="button"
            :aria-pressed="source === 'path'"
            :data-active="source === 'path' || undefined"
            @click="emit('update:source', 'path')"
          >
            {{ t('usage.path') }}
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
      </div>
    </div>
    <div v-if="loading" class="flex h-48 items-center justify-center">
      <div v-if="showChartLoading" class="pearl-breath-loader is-visible min-h-0" role="status" :aria-label="t('common.loading')">
        <span class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></span>
      </div>
    </div>
    <div v-else-if="displayEndpointStats.length > 0 && endpointRingSlices.length > 0" class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div class="dist-ring-only mx-auto h-44 w-44 shrink-0">
        <UiKineticRing
          :slices="endpointRingSlices"
          :center-label="endpointCenterLabel"
          :center-value="endpointCenterValue"
          :center-sub="endpointCenterSub"
          :format-value="formatEndpointMetric"
          feel="fluid"
        />
      </div>
      <div class="max-h-48 w-full min-w-0 flex-1 overflow-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-ui-muted">
              <th class="pb-2 text-left">{{ t('usage.endpoint') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(item, idx) in displayEndpointStats" :key="item.endpoint">
              <tr
                class="border-t border-ui-border transition-colors"
                :class="enableBreakdown ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @click="enableBreakdown && toggleBreakdown(item.endpoint)"
              >
                <td class="max-w-[180px] truncate py-1.5 font-medium" :class="enableBreakdown ? 'text-primary-600 hover:opacity-80 dark:text-primary-400' : 'text-ui-text'" :title="item.endpoint">
                  <span class="inline-flex items-center gap-1.5">
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full" :style="{ backgroundColor: getRowSwatch(idx) }" aria-hidden="true" />
                    <svg v-if="enableBreakdown && expandedKey === item.endpoint" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M19 9l-7 7-7-7"/></svg>
                    <svg v-else-if="enableBreakdown" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M9 5l7 7-7 7"/></svg>
                    {{ item.endpoint }}
                  </span>
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-muted">
                  {{ formatNumber(item.requests) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-muted">
                  {{ formatTokens(item.total_tokens) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-[var(--success)]">
                  ${{ formatCost(item.actual_cost) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-ui-faint">
                  ${{ formatCost(item.cost) }}
                </td>
              </tr>
              <tr v-if="expandedKey === item.endpoint">
                <td colspan="5" class="p-0">
                  <UserBreakdownSubTable
                    :items="breakdownItems"
                    :loading="breakdownLoading"
                  />
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </div>
    <div v-else class="flex h-48 items-center justify-center text-sm text-ui-muted">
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
import type { EndpointStat, UserBreakdownItem } from '@/types'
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
type EndpointSource = 'inbound' | 'upstream' | 'path'

const props = withDefaults(
  defineProps<{
    endpointStats: EndpointStat[]
    upstreamEndpointStats?: EndpointStat[]
    endpointPathStats?: EndpointStat[]
    loading?: boolean
    title?: string
    metric?: DistributionMetric
    source?: EndpointSource
    showMetricToggle?: boolean
    showSourceToggle?: boolean
    enableBreakdown?: boolean
    startDate?: string
    endDate?: string
    filters?: Record<string, any>
  }>(),
  {
    upstreamEndpointStats: () => [],
    endpointPathStats: () => [],
    loading: false,
    title: '',
    metric: 'tokens',
    source: 'inbound',
    showMetricToggle: false,
    showSourceToggle: false,
    enableBreakdown: true
  }
)

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
  'update:source': [value: EndpointSource]
}>()

const showChartLoading = useDelayedLoading(() => props.loading)

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)

const toggleBreakdown = async (endpoint: string) => {
  if (expandedKey.value === endpoint) {
    expandedKey.value = null
    return
  }
  expandedKey.value = endpoint
  breakdownLoading.value = true
  breakdownItems.value = []
  try {
    const res = await getUserBreakdown({
      ...props.filters,
      start_date: props.startDate,
      end_date: props.endDate,
      endpoint,
      endpoint_type: props.source,
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

function getRowSwatch(index: number): string {
  const tone = index < DISTRIBUTION_TONES.length ? DISTRIBUTION_TONES[index] : 'muted'
  return DISTRIBUTION_SWATCH_VARS[tone]
}

const displayEndpointStats = computed(() => {
  const sourceStats = props.source === 'upstream'
    ? props.upstreamEndpointStats
    : props.source === 'path'
      ? props.endpointPathStats
      : props.endpointStats
  if (!sourceStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...sourceStats].sort((a, b) => b[metricKey] - a[metricKey])
})

const endpointTotalMetric = computed(() =>
  displayEndpointStats.value.reduce((sum, item) => sum + (props.metric === 'actual_cost' ? item.actual_cost : item.total_tokens), 0)
)

const endpointRingSlices = computed(() =>
  displayEndpointStats.value.map((item, idx) => ({
    id: `endpoint-${item.endpoint}`,
    label: item.endpoint,
    value: props.metric === 'actual_cost' ? item.actual_cost : item.total_tokens,
    tone: idx < DISTRIBUTION_TONES.length ? DISTRIBUTION_TONES[idx] : ('muted' as const),
  }))
)

const endpointCenterLabel = computed(() => displayEndpointStats.value[0]?.endpoint || props.title || t('usage.endpoint'))
const endpointCenterValue = computed(() =>
  props.metric === 'actual_cost' ? `$${formatCost(endpointTotalMetric.value)}` : formatTokens(endpointTotalMetric.value)
)
const endpointCenterSub = computed(() => {
  const top = displayEndpointStats.value[0]
  if (!top || endpointTotalMetric.value <= 0) return `${displayEndpointStats.value.length}`
  const topVal = props.metric === 'actual_cost' ? top.actual_cost : top.total_tokens
  return `${((topVal / endpointTotalMetric.value) * 100).toFixed(1)}%`
})
const formatEndpointMetric = (value: number) =>
  props.metric === 'actual_cost' ? `$${formatCost(value)}` : formatTokens(value)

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
  return value.toLocaleString()
}

const formatCost = (value: number): string => {
  if (value >= 1000) {
    return (value / 1000).toFixed(2) + 'K'
  } else if (value >= 1) {
    return value.toFixed(2)
  } else if (value >= 0.01) {
    return value.toFixed(3)
  }
  return value.toFixed(4)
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
