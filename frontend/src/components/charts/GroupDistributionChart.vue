<template>
  <div class="card p-4">
    <div class="mb-4 flex items-center justify-between gap-3">
      <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
        {{ t('admin.dashboard.groupDistribution') }}
      </h3>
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
    <div v-if="loading" class="flex h-48 items-center justify-center">
      <div v-if="showChartLoading" class="pearl-breath-loader is-visible min-h-0" role="status" :aria-label="t('common.loading')">
        <span class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></span>
      </div>
    </div>
    <div v-else-if="displayGroupStats.length > 0 && chartData" class="flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
      <div class="pearl-fine-ring-wrap mx-auto h-48 w-48 shrink-0">
        <svg class="pearl-ring-orbit" viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="95" fill="none" stroke="currentColor" stroke-opacity="0.16" stroke-width="1" stroke-dasharray="2 7" />
          <circle cx="100" cy="5" r="2.2" fill="var(--accent)" opacity="0.7" />
          <circle cx="100" cy="100" r="64" fill="none" stroke="currentColor" stroke-opacity="0.09" stroke-width="1" stroke-dasharray="3 4" />
        </svg>
        <Doughnut :data="chartData" :options="doughnutOptions" />
        <div class="pearl-ring-center" aria-hidden="true">
          <span>{{ hoveredGroupStat ? (hoveredGroupStat.group_name || t('admin.dashboard.noGroup')) : t('admin.dashboard.group') }}</span>
          <strong>{{ hoveredGroupStat ? (metric === 'actual_cost' ? `$${formatCost(hoveredGroupStat.actual_cost)}` : formatTokens(hoveredGroupStat.total_tokens)) : formatTokens(displayGroupStats.reduce((s, g) => s + toFiniteNumber(g.total_tokens), 0)) }}</strong>
          <small>{{ hoveredGroupStat && groupTotalMetric > 0 ? `${((toFiniteNumber(metric === 'actual_cost' ? hoveredGroupStat.actual_cost : hoveredGroupStat.total_tokens) / groupTotalMetric) * 100).toFixed(1)}%` : `${displayGroupStats.length}` }}</small>
        </div>
      </div>
      <div class="max-h-48 w-full min-w-0 flex-1 overflow-auto">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-gray-500 dark:text-gray-400">
              <th class="pb-2 text-left">{{ t('admin.dashboard.group') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.requests') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.tokens') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.actual') }}</th>
              <th v-if="showAccountCost" class="pb-2 text-right">{{ t('admin.dashboard.accountCost') }}</th>
              <th class="pb-2 text-right">{{ t('admin.dashboard.standard') }}</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="(group, idx) in displayGroupStats" :key="group.group_id">
              <tr
                class="border-t border-gray-100 transition-colors dark:border-dark-700"
                :class="enableBreakdown && group.group_id > 0 ? 'cursor-pointer hover:bg-gray-50 dark:hover:bg-dark-700/40' : ''"
                @mouseenter="hoveredGroupIdx = idx"
                @mouseleave="hoveredGroupIdx = null"
                @click="enableBreakdown && group.group_id > 0 && toggleBreakdown('group', group.group_id)"
              >
                <td
                  class="max-w-[100px] truncate py-1.5 font-medium"
                  :class="enableBreakdown && group.group_id > 0 ? 'text-primary-600 hover:opacity-80 dark:text-primary-400' : 'text-gray-900 dark:text-white'"
                  :title="group.group_name || String(group.group_id)"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full" :style="{ backgroundColor: chartColors[idx % chartColors.length] }" aria-hidden="true" />
                    <svg v-if="enableBreakdown && group.group_id > 0 && expandedKey === `group-${group.group_id}`" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M19 9l-7 7-7-7"/></svg>
                    <svg v-else-if="enableBreakdown && group.group_id > 0" class="h-3 w-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65" d="M9 5l7 7-7 7"/></svg>
                    {{ group.group_name || t('admin.dashboard.noGroup') }}
                  </span>
                </td>
                <td class="py-1.5 text-right tabular-nums text-gray-600 dark:text-gray-400">
                  {{ formatNumber(group.requests) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-gray-600 dark:text-gray-400">
                  {{ formatTokens(group.total_tokens) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-[var(--success)]">
                  ${{ formatCost(group.actual_cost) }}
                </td>
                <td v-if="showAccountCost" class="py-1.5 text-right tabular-nums text-[var(--warning)]">
                  ${{ formatCost(group.account_cost) }}
                </td>
                <td class="py-1.5 text-right tabular-nums text-gray-400 dark:text-gray-500">
                  ${{ formatCost(group.cost) }}
                </td>
              </tr>
              <!-- User breakdown sub-rows -->
              <tr v-if="expandedKey === `group-${group.group_id}`">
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
      v-else
      class="flex h-48 items-center justify-center text-sm text-gray-500 dark:text-gray-400"
    >
      {{ t('admin.dashboard.noDataAvailable') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js'
import { Doughnut } from 'vue-chartjs'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import UserBreakdownSubTable from './UserBreakdownSubTable.vue'
import type { GroupStat, UserBreakdownItem } from '@/types'
import { getUserBreakdown } from '@/api/admin/dashboard'
import { createFineDoughnutDataset, createFineDoughnutOptions, getPearlChartPalette } from '@/ui/pearl/lib/chartCraft'

ChartJS.register(ArcElement, Tooltip, Legend)

const { t } = useI18n()

type DistributionMetric = 'tokens' | 'actual_cost'

const props = withDefaults(defineProps<{
  groupStats: GroupStat[]
  loading?: boolean
  metric?: DistributionMetric
  showMetricToggle?: boolean
  enableBreakdown?: boolean
  showAccountCost?: boolean
  startDate?: string
  endDate?: string
  filters?: Record<string, any>
}>(), {
  loading: false,
  metric: 'tokens',
  showMetricToggle: false,
  enableBreakdown: true,
  showAccountCost: true,
})

const emit = defineEmits<{
  'update:metric': [value: DistributionMetric]
}>()

const showChartLoading = useDelayedLoading(() => props.loading)

const expandedKey = ref<string | null>(null)
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)
const showAccountCost = computed(() => props.showAccountCost)
const distributionColspan = computed(() => showAccountCost.value ? 6 : 5)

const toggleBreakdown = async (type: string, id: number | string) => {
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
      group_id: Number(id),
    })
    breakdownItems.value = res.users || []
  } catch {
    breakdownItems.value = []
  } finally {
    breakdownLoading.value = false
  }
}

const chartColors = computed(() => getPearlChartPalette())
const hoveredGroupIdx = ref<number | null>(null)

const displayGroupStats = computed(() => {
  if (!props.groupStats?.length) return []

  const metricKey = props.metric === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  return [...props.groupStats].sort((a, b) => toFiniteNumber(b[metricKey]) - toFiniteNumber(a[metricKey]))
})

const groupTotalMetric = computed(() =>
  displayGroupStats.value.reduce((sum, g) => sum + toFiniteNumber(props.metric === 'actual_cost' ? g.actual_cost : g.total_tokens), 0)
)

const hoveredGroupStat = computed(() =>
  hoveredGroupIdx.value !== null ? displayGroupStats.value[hoveredGroupIdx.value] ?? null : null
)

const chartData = computed(() => {
  if (!props.groupStats?.length) return null

  return {
    labels: displayGroupStats.value.map((g) => g.group_name || String(g.group_id)),
    datasets: [
      createFineDoughnutDataset(
        displayGroupStats.value.map((g) => toFiniteNumber(props.metric === 'actual_cost' ? g.actual_cost : g.total_tokens)),
        displayGroupStats.value.map((_, i) => chartColors.value[i % chartColors.value.length])
      )
    ]
  }
})

const doughnutOptions = computed(() =>
  createFineDoughnutOptions({
    onHoverIndex: (idx) => { hoveredGroupIdx.value = idx },
    formatTooltipLabel: (context: any) => {
      const value = context.raw as number
      const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0)
      const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0'
      const formattedValue = props.metric === 'actual_cost'
        ? `$${formatCost(value)}`
        : formatTokens(value)
      return `${context.label}: ${formattedValue} (${percentage}%)`
    }
  })
)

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
