<template>
  <UiCraftCard surface="porcelain" feel="fluid" class="min-h-[360px]">
    <section class="flex h-full min-h-[360px] min-w-0 flex-col p-5">
      <div class="mb-3 flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3">
        <div class="min-w-0">
          <h2 class="flex items-center gap-2 text-[13px] font-medium tracking-[-0.01em] text-[var(--text)]">
            <span class="inline-flex h-4 w-4 text-[var(--accent)]" aria-hidden="true">
              <Icon name="chart" size="sm" />
            </span>
            {{ t('channelMonitorV2.chart.title') }}
          </h2>
          <p class="mt-0.5 text-xs text-[var(--muted)]">
            {{ t('channelMonitorV2.chart.description') }}
          </p>
        </div>
        <div class="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 text-xs text-[var(--muted)] sm:w-auto">
          <span class="flex shrink-0 items-center gap-1">
            <span class="h-2 w-2 rounded-full bg-[var(--danger)]"></span>{{ t('channelMonitorV2.chart.errorLegend') }}
          </span>
          <span class="flex shrink-0 items-center gap-1">
            <span class="h-2 w-2 rounded-full bg-[var(--success)]"></span>{{ t('channelMonitorV2.chart.cacheLegend') }}
          </span>
          <span class="flex shrink-0 items-center gap-1">
            <span class="h-2 w-2 rounded-full bg-[var(--accent)]"></span>{{ t('channelMonitorV2.chart.ttftLegend') }}
          </span>
          <span class="badge badge-gray shrink-0">{{ bucketLabel }}</span>
          <button
            type="button"
            class="inline-flex shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
            :disabled="!zoomed"
            @click="resetChartZoom"
          >
            {{ t('channelMonitorV2.chart.resetZoom') }}
          </button>
        </div>
      </div>
      <div class="monitor-trend-stage min-h-0 flex-1 flex flex-col justify-center">
        <div v-if="loading" class="flex h-[280px] items-center justify-center sm:h-[300px]">
          <div class="animate-pulse text-sm text-[var(--muted)]">{{ t('common.loading') }}</div>
        </div>
        <div
          v-else-if="trendSeries.length"
          ref="chartRef"
          class="flex h-[280px] flex-col justify-center sm:h-[300px]"
          @wheel="onChartWheel"
        >
          <UiTrendChart
            :labels="trendLabels"
            :series="trendSeries"
            :height="252"
            curve="smooth"
            :show-legend="false"
            :aria-label="t('channelMonitorV2.chart.title')"
          />
        </div>
        <div v-else class="flex h-[280px] items-center justify-center sm:h-[300px]">
          <EmptyState
            :title="t('channelMonitorV2.chart.emptyTitle')"
            :description="t('channelMonitorV2.empty.description')"
          />
        </div>
      </div>
    </section>
  </UiCraftCard>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import { UiTrendChart, type TrendSeries } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import EmptyState from '@/components/common/EmptyState.vue'
import Icon from '@/components/icons/Icon.vue'
import type { MonitorCoverage, MonitorMetric, MonitorHealth } from '@/api/channelMonitorV2'
import {
  applyWheelZoom,
  clientXRatio,
  isZoomed,
  resetZoom,
  sliceByZoom,
  type ZoomState,
} from '@/features/channel-monitor-v2/monitorZoom'

const { t, locale } = useI18n()

const props = defineProps<{
  trend: Array<{ bucket_start: string; metrics: MonitorMetric; health: MonitorHealth }>
  coverage: MonitorCoverage | null
  loading?: boolean
}>()

const chartRef = ref<HTMLElement | null>(null)
const zoom = ref<ZoomState>(resetZoom())
const zoomed = computed(() => isZoomed(zoom.value))

const bucketLabel = computed(() => {
  const seconds = props.coverage?.bucket_seconds || 60
  const minutes = seconds / 60
  if (minutes < 60) return t('channelMonitorV2.bucket.minutes', { count: minutes })
  const hours = minutes / 60
  if (hours < 24) return t('channelMonitorV2.bucket.hours', { count: hours })
  return t('channelMonitorV2.bucket.days', { count: hours / 24 })
})

/** Window the series by zoom state around the cursor — not always the last N points. */
const visibleTrend = computed(() => sliceByZoom(props.trend || [], zoom.value))

const trendLabels = computed(() =>
  visibleTrend.value.map((p) =>
    new Intl.DateTimeFormat(locale.value || undefined, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(p.bucket_start))
  )
)

const trendSeries = computed<TrendSeries[]>(() => {
  const points = visibleTrend.value
  if (!points.length) return []
  const errorRates = smoothNumeric(points.map((p) => Number(((p.metrics.error_rate || 0) * 100).toFixed(2))))
  const cacheRaw = points.map((p) => (p.health.cache_score == null ? null : Number((p.metrics.cache_rate * 100).toFixed(2))))
  const ttftRaw = points.map((p) => p.metrics.ttft?.p50_ms ?? null)

  const out: TrendSeries[] = [
    {
      id: 'error_rate',
      label: t('channelMonitorV2.chart.errorDataset'),
      data: errorRates,
      tone: 'danger',
      area: true,
      unit: '%',
    },
  ]

  if (cacheRaw.some((v) => v != null)) {
    out.push({
      id: 'cache_rate',
      label: t('channelMonitorV2.chart.cacheDataset'),
      data: smoothNumeric(cacheRaw),
      tone: 'success',
      unit: '%',
    })
  }

  if (ttftRaw.some((v) => v != null)) {
    out.push({
      id: 'ttft_p50',
      label: t('channelMonitorV2.chart.ttftDataset'),
      data: smoothNumeric(ttftRaw),
      tone: 'accent',
      yAxis: 'right',
      dashed: true,
      unit: 'ms',
    })
  }

  return out
})

function onChartWheel(event: WheelEvent) {
  // Plain vertical wheel zooms X (narrower time range); shift/horizontal pans.
  event.preventDefault()
  const ratio = clientXRatio(event.clientX, chartRef.value)
  zoom.value = applyWheelZoom(zoom.value, event, ratio)
}

function resetChartZoom() {
  zoom.value = resetZoom()
}

watch(() => props.trend, () => {
  zoom.value = resetZoom()
})

function smoothNumeric(values: Array<number | null>): number[] {
  const filled = values.map((value, index) => {
    if (value != null && Number.isFinite(value)) return value
    for (let offset = 1; offset < values.length; offset++) {
      const left = index - offset >= 0 ? values[index - offset] : null
      if (left != null && Number.isFinite(left)) return left
      const right = index + offset < values.length ? values[index + offset] : null
      if (right != null && Number.isFinite(right)) return right
    }
    return 0
  })
  if (filled.length <= 2) return filled
  return filled.map((value, index) => {
    const neighbors = filled.slice(Math.max(0, index - 1), Math.min(filled.length, index + 2))
    if (!neighbors.length) return value
    return Number((neighbors.reduce((sum, item) => sum + item, 0) / neighbors.length).toFixed(2))
  })
}
</script>

<style scoped>
.monitor-trend-stage :deep(.ui-trend-svg) {
  max-height: 276px;
}
</style>
