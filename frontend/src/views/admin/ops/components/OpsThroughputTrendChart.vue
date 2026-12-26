<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiTrendChart } from '@ai-design-system/ui/charts'
import { UiCraftCard, UiRollingNumber } from '@ai-design-system/ui/kinetic'
import type { OpsThroughputGroupBreakdownItem, OpsThroughputPlatformBreakdownItem, OpsThroughputTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { formatNumber } from '@/utils/format'

interface Props {
  points: OpsThroughputTrendPoint[]
  loading: boolean
  timeRange: string
  byPlatform?: OpsThroughputPlatformBreakdownItem[]
  topGroups?: OpsThroughputGroupBreakdownItem[]
  fullscreen?: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()
const emit = defineEmits<{
  (e: 'selectPlatform', platform: string): void
  (e: 'selectGroup', groupId: number): void
  (e: 'openDetails'): void
}>()

const chartHostRef = ref<HTMLElement | null>(null)
const renderKey = ref(0)

const totalRequests = computed(() => sumNumbers(props.points.map((p) => p.request_count)))
const peakQps = computed(() =>
  props.points.length ? Math.max(...props.points.map((p) => p.qps ?? 0)) : 0
)
const peakTpsK = computed(() =>
  props.points.length ? Math.max(...props.points.map((p) => (p.tps ?? 0) / 1000)) : 0
)

const labels = computed(() =>
  props.points.map((p) => formatHistoryLabel(p.bucket_start, props.timeRange))
)

const series = computed(() => [
  {
    id: 'qps',
    label: 'QPS',
    data: props.points.map((p) => Number((p.qps ?? 0).toFixed(2))),
    tone: 'accent' as const,
    area: true,
  },
  {
    id: 'tps',
    label: t('admin.ops.tpsK'),
    data: props.points.map((p) => Number(((p.tps ?? 0) / 1000).toFixed(2))),
    tone: 'teal' as const,
    yAxis: 'right' as const,
    dashed: true,
  },
])

const state = computed<ChartState>(() => {
  if (props.points.length && totalRequests.value > 0) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

function resetZoom() {
  renderKey.value += 1
}

function downloadChart() {
  const svg = chartHostRef.value?.querySelector('svg')
  if (!svg) return
  const xml = new XMLSerializer().serializeToString(svg)
  const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ops-throughput-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.svg`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
    <div class="flex h-full min-w-0 flex-col p-5">
      <div
        data-testid="throughput-chart-header"
        class="mb-3 flex shrink-0 flex-col gap-2.5 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <h3 class="flex min-w-0 items-center gap-2 text-[13px] font-medium tracking-[-0.01em] text-[var(--text)]">
          <svg class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
          </svg>
          <span class="truncate">{{ t('admin.ops.throughputTrend') }}</span>
          <HelpTooltip v-if="!props.fullscreen" :content="t('admin.ops.tooltips.throughputTrend')" />
        </h3>
        <div
          data-testid="throughput-chart-toolbar"
          class="flex w-full min-w-0 flex-wrap items-center gap-1.5 text-xs text-[var(--muted)] sm:w-auto sm:justify-end"
        >
          <template v-if="!props.fullscreen">
            <button
              type="button"
              class="inline-flex shrink-0 items-center rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
              :disabled="state !== 'ready'"
              :title="t('admin.ops.requestDetails.title')"
              @click="emit('openDetails')"
            >
              {{ t('admin.ops.requestDetails.details') }}
            </button>
            <button
              type="button"
              class="inline-flex shrink-0 items-center rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
              :disabled="state !== 'ready'"
              :title="t('admin.ops.charts.resetZoomHint')"
              @click="resetZoom"
            >
              {{ t('admin.ops.charts.resetZoom') }}
            </button>
            <button
              type="button"
              class="inline-flex shrink-0 items-center rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
              :disabled="state !== 'ready'"
              :title="t('admin.ops.charts.downloadChartHint')"
              @click="downloadChart"
            >
              {{ t('admin.ops.charts.downloadChart') }}
            </button>
          </template>
        </div>
      </div>

      <!-- 下钻芯片 + 紧凑峰值条 -->
      <div
        v-if="state === 'ready' || (props.topGroups?.length ?? 0) > 0 || (props.byPlatform?.length ?? 0) > 0"
        class="mb-2 flex shrink-0 flex-col gap-1.5"
      >
        <div v-if="(props.topGroups?.length ?? 0) > 0" class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="g in props.topGroups"
            :key="g.group_id"
            type="button"
            class="ops-drill-chip inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_42%,var(--border))] hover:bg-[var(--surface)]"
            @click="emit('selectGroup', g.group_id)"
          >
            <span class="max-w-[130px] truncate">{{ g.group_name || `#${g.group_id}` }}</span>
            <span class="font-mono tabular-nums text-[var(--muted)]">{{ formatNumber(g.request_count) }}</span>
          </button>
        </div>

        <div v-else-if="(props.byPlatform?.length ?? 0) > 0" class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="p in props.byPlatform"
            :key="p.platform"
            type="button"
            class="ops-drill-chip inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_42%,var(--border))] hover:bg-[var(--surface)]"
            @click="emit('selectPlatform', p.platform)"
          >
            <span class="uppercase tracking-[0.02em]">{{ p.platform }}</span>
            <span class="font-mono tabular-nums text-[var(--muted)]">{{ formatNumber(p.request_count) }}</span>
          </button>
        </div>

        <div v-if="state === 'ready'" class="flex items-center justify-between gap-3 text-[11px] text-[var(--muted)]">
          <span class="inline-flex items-baseline gap-1.5">
            <span>{{ t('admin.ops.peak') }} QPS</span>
            <strong class="font-mono text-[12px] font-medium text-[var(--text)]">
              <UiRollingNumber :value="peakQps.toFixed(2)" />
            </strong>
          </span>
          <span class="inline-flex items-baseline gap-1.5">
            <span>{{ t('admin.ops.peak') }} {{ t('admin.ops.tpsK') }}</span>
            <strong class="font-mono text-[12px] font-medium text-[var(--text)]">
              <UiRollingNumber :value="peakTpsK.toFixed(1)" />
            </strong>
          </span>
        </div>
      </div>

      <div ref="chartHostRef" class="flex min-h-0 flex-1 flex-col pt-1">
        <UiTrendChart
          v-if="state === 'ready'"
          :key="renderKey"
          :labels="labels"
          :series="series"
          :height="225"
          curve="smooth"
          :aria-label="t('admin.ops.throughputTrend')"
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
.ops-drill-chip:active {
  transform: scale(0.97);
}
:deep(.ui-trend) {
  flex: 1;
  min-height: 0;
  grid-template-rows: auto minmax(0, 1fr);
  align-items: center;
}
:deep(.ui-trend-svg) {
  max-height: 256px;
}
</style>