<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Chart as ChartJS, ArcElement, Legend, Tooltip } from 'chart.js'
import { Doughnut } from 'vue-chartjs'
import type { OpsErrorDistributionResponse } from '@/api/admin/ops'
import type { ChartState } from '../types'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { createFineDoughnutDataset, createFineDoughnutOptions } from '@/ui/pearl/lib/chartCraft'

ChartJS.register(ArcElement, Tooltip, Legend)

interface Props {
  data: OpsErrorDistributionResponse | null
  loading: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'openDetails'): void
}>()
const { t } = useI18n()

const isDarkMode = computed(() => document.documentElement.classList.contains('dark'))
const colors = computed(() => ({
  blue: '#3b82f6',
  red: '#ef4444',
  orange: '#f59e0b',
  gray: '#9ca3af',
  text: isDarkMode.value ? '#9ca3af' : '#6b7280'
}))

const totalSlaErrors = computed(() =>
  (props.data?.items ?? []).reduce((total, item) => total + Number(item.sla || 0), 0)
)

const hasData = computed(() => totalSlaErrors.value > 0)

const state = computed<ChartState>(() => {
  if (hasData.value) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

interface ErrorCategory {
  label: string
  count: number
  color: string
}

const categories = computed<ErrorCategory[]>(() => {
  if (!props.data) return []

  let upstream = 0 // 502, 503, 504
  let client = 0 // 4xx
  let system = 0 // 500
  let other = 0

  for (const item of props.data.items || []) {
    const code = Number(item.status_code || 0)
    const count = Number(item.sla || 0)
    if (!Number.isFinite(code) || !Number.isFinite(count)) continue

    if ([502, 503, 504].includes(code)) upstream += count
    else if (code >= 400 && code < 500) client += count
    else if (code === 500) system += count
    else other += count
  }

  const out: ErrorCategory[] = []
  if (upstream > 0) out.push({ label: t('admin.ops.upstream'), count: upstream, color: colors.value.orange })
  if (client > 0) out.push({ label: t('admin.ops.client'), count: client, color: colors.value.blue })
  if (system > 0) out.push({ label: t('admin.ops.system'), count: system, color: colors.value.red })
  if (other > 0) out.push({ label: t('admin.ops.other'), count: other, color: colors.value.gray })
  return out
})

const topReason = computed(() => {
  if (categories.value.length === 0) return null
  return categories.value.reduce((prev, cur) => (cur.count > prev.count ? cur : prev))
})

const chartData = computed(() => {
  if (!hasData.value || categories.value.length === 0) return null
  return {
    labels: categories.value.map((c) => c.label),
    datasets: [
      createFineDoughnutDataset(
        categories.value.map((c) => c.count),
        categories.value.map((c) => c.color)
      )
    ]
  }
})

const options = computed(() =>
  createFineDoughnutOptions({
    cutout: '76%',
    formatTooltipLabel: (context: any) => `${context.label}: ${context.raw}`,
  })
)
</script>

<template>
  <div class="card flex h-full flex-col p-6">
    <div class="mb-4 flex items-center justify-between">
      <h3 class="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
        <svg class="h-4 w-4 text-[var(--danger)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.65"
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
        {{ t('admin.ops.errorDistribution') }}
        <HelpTooltip :content="t('admin.ops.tooltips.errorDistribution')" />
      </h3>
      <button
        type="button"
        class="btn btn-secondary !min-h-0 px-2.5 py-1 text-[11px] font-medium disabled:opacity-50"
        :disabled="state !== 'ready'"
        :title="t('admin.ops.errorTrend')"
        @click="emit('openDetails')"
      >
        {{ t('admin.ops.requestDetails.details') }}
      </button>
    </div>

    <div class="relative min-h-0 flex-1">
      <div v-if="state === 'ready' && chartData" class="ops-error-distribution-layout">
        <div class="ops-error-distribution-plot">
          <div class="pearl-fine-ring-wrap ops-error-distribution-canvas">
            <svg class="pearl-ring-orbit" viewBox="0 0 180 180" aria-hidden="true">
              <circle cx="90" cy="90" r="85" fill="none" stroke="currentColor" stroke-opacity="0.14" stroke-width="1" stroke-dasharray="2 6" />
              <circle cx="90" cy="5" r="2" fill="var(--danger, #e11d48)" opacity="0.65" />
            </svg>
            <Doughnut :data="chartData" :options="{ ...options, cutout: '76%' }" />
            <div class="pearl-ring-center" aria-hidden="true">
              <span>{{ topReason ? topReason.label : 'SLA' }}</span>
              <strong>{{ totalSlaErrors }}</strong>
            </div>
          </div>
        </div>
        <div class="ops-error-distribution-legend">
          <div v-if="topReason" class="ops-error-distribution-top">
            {{ t('admin.ops.top') }}: <span :style="{ color: topReason.color }">{{ topReason.label }}</span>
          </div>
          <div class="ops-error-distribution-categories">
            <div v-for="item in categories" :key="item.label" class="ops-error-distribution-category">
              <span class="h-2 w-2 rounded-full" :style="{ backgroundColor: item.color }"></span>
              <span class="text-gray-500 dark:text-gray-400">{{ item.label }} {{ item.count }}</span>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="flex h-full items-center justify-center">
        <div v-if="state === 'loading'" class="animate-pulse text-sm text-gray-400">{{ t('common.loading') }}</div>
        <EmptyState v-else :title="t('common.noData')" :description="t('admin.ops.charts.emptyError')" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.ops-error-distribution-layout{display:grid;grid-template-rows:minmax(0,1fr) auto;gap:10px;height:100%;min-height:0;min-width:0}
.ops-error-distribution-plot{display:grid;place-items:center;min-height:0;min-width:0}
.ops-error-distribution-canvas{position:relative;width:min(168px,100%);height:100%;max-height:168px;min-height:0}
.ops-error-distribution-legend{display:grid;justify-items:center;gap:5px;min-width:0;color:var(--text,#374151);font-size:11px;line-height:1.5}
.ops-error-distribution-top{font-weight:550;text-align:center;overflow-wrap:anywhere}
.ops-error-distribution-categories{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 12px;min-width:0;max-width:100%}
.ops-error-distribution-category{display:flex;align-items:center;gap:5px;min-width:0;font-size:11px;font-variant-numeric:tabular-nums}
.ops-error-distribution-category>span:first-child{flex:none}
.ops-error-distribution-category>span:last-child{color:var(--muted,#6b7280);overflow-wrap:anywhere}
</style>
