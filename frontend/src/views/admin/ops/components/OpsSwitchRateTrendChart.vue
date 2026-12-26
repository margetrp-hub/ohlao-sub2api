<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiLiveSpreadChart } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import type { OpsThroughputTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'

interface Props {
  points: OpsThroughputTrendPoint[]
  loading: boolean
  timeRange: string
  fullscreen?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()

const totalRequests = computed(() => sumNumbers(props.points.map((p) => p.request_count)))

const rateData = computed(() =>
  props.points.map((p) => {
    const requests = p.request_count ?? 0
    const switches = p.switch_count ?? 0
    if (requests <= 0) return 0
    return Number((switches / requests).toFixed(3))
  })
)

const medianBaseline = computed(() => {
  if (!rateData.value.length) return 0
  const sorted = [...rateData.value].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const raw = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Number(raw.toFixed(3))
})

const peakRate = computed(() =>
  rateData.value.length ? Math.max(...rateData.value) : 0
)

const spreadPoints = computed(() =>
  props.points.map((p, idx) => ({
    label: formatHistoryLabel(p.bucket_start, props.timeRange),
    primary: rateData.value[idx] ?? 0,
    secondary: medianBaseline.value,
    meta: `${p.request_count ?? 0} req`,
  }))
)

const state = computed<ChartState>(() => {
  if (props.points.length && totalRequests.value > 0) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})
</script>

<template>
  <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
    <div class="flex h-full min-w-0 flex-col p-5">
      <div class="mb-3 flex shrink-0 items-center justify-between gap-2.5 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3">
        <h3 class="flex min-w-0 items-center gap-2 text-[13px] font-medium tracking-[-0.01em] text-[var(--text)]">
          <svg class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M7 7h10M7 12h6m-6 5h3" />
          </svg>
          <span class="truncate">{{ t('admin.ops.switchRateTrend') }}</span>
          <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.switchRateTrend')" />
        </h3>
        <span
          v-if="state === 'ready'"
          class="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--muted)]"
        >
          {{ props.timeRange }}
        </span>
      </div>

      <div class="ops-switch-spread flex min-h-0 flex-1 flex-col pt-0.5">
        <UiLiveSpreadChart
          v-if="state === 'ready'"
          :points="spreadPoints"
          :primary-label="t('admin.ops.switchRate')"
          secondary-label="P50"
          diff-label="Δ P50"
          :summary-tag="`${t('admin.ops.peak')} ${peakRate.toFixed(2)}`"
          :format-value="(v) => v.toFixed(3)"
          :format-axis="(v) => v.toFixed(2)"
          :height="400"
          feel="fluid"
        />
        <div v-else class="flex h-full items-center justify-center">
          <div v-if="state === 'loading'" class="animate-pulse text-xs text-[var(--muted)]">{{ t('common.loading') }}</div>
          <EmptyState v-else :title="t('common.noData')" :description="t('admin.ops.charts.emptyRequest')" />
        </div>
      </div>
    </div>
  </UiCraftCard>
</template>

<style scoped>
/* Anomaly polarity: above-average switch spikes glow amber-warning; calm valleys stay emerald. */
.ops-switch-spread {
  --ui-success: var(--warning);
  --ui-danger: var(--success);
}
.ops-switch-spread :deep(.ui-spread-header) {
  gap: 8px;
}
.ops-switch-spread :deep(.ui-spread-readouts) {
  gap: 14px;
}
.ops-switch-spread :deep(.ui-spread-readout-lbl) {
  font-size: 10.5px;
}
.ops-switch-spread :deep(.ui-spread-readout-val) {
  font-size: 1.05rem;
}
.ops-switch-spread :deep(.ui-stacked-deck-badge) {
  font-size: 10.5px;
  padding: 2px 7px;
}
.ops-switch-spread :deep(.ui-k-btn) {
  font-size: 10.5px;
  padding: 3px 8px !important;
}
.ops-switch-spread :deep(.ui-spread-chart) {
  height: 100%;
  justify-content: flex-start;
}
.ops-switch-spread :deep(.ui-spread-stage) {
  flex: 1;
  display: flex;
  align-items: center;
  min-height: 0;
}
.ops-switch-spread :deep(.ui-spread-svg text) {
  font-size: 12px;
  fill: color-mix(in srgb, var(--text) 62%, var(--muted));
}
</style>