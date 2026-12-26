<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiLiveSpreadChart } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import type { OpsErrorTrendPoint } from '@/api/admin/ops'
import type { ChartState } from '../types'
import { formatHistoryLabel, sumNumbers } from '../utils/opsFormatters'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'

interface Props {
  points: OpsErrorTrendPoint[]
  loading: boolean
  timeRange: string
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'openRequestErrors'): void
  (e: 'openUpstreamErrors'): void
}>()
const { t } = useI18n()

const totalRequestErrors = computed(() => sumNumbers(props.points.map((p) => p.error_count_sla ?? 0)))

const totalUpstreamErrors = computed(() =>
  sumNumbers(
    props.points.map((p) => (p.upstream_error_count_excl_429_529 ?? 0) + (p.upstream_429_count ?? 0) + (p.upstream_529_count ?? 0))
  )
)

const totalBusinessLimited = computed(() =>
  sumNumbers(props.points.map((p) => p.business_limited_count ?? 0))
)

const totalDisplayed = computed(() =>
  sumNumbers(props.points.map((p) => (p.error_count_sla ?? 0) + (p.upstream_error_count_excl_429_529 ?? 0) + (p.business_limited_count ?? 0)))
)

const peakSlaErrors = computed(() =>
  props.points.length ? Math.max(...props.points.map((p) => p.error_count_sla ?? 0)) : 0
)

const hasRequestErrors = computed(() => totalRequestErrors.value > 0)
const hasUpstreamErrors = computed(() => totalUpstreamErrors.value > 0)

const spreadPoints = computed(() =>
  props.points.map((p) => ({
    label: formatHistoryLabel(p.bucket_start, props.timeRange),
    primary: p.error_count_sla ?? 0,
    secondary: p.upstream_error_count_excl_429_529 ?? 0,
    meta: (p.business_limited_count ?? 0) > 0 ? `${t('admin.ops.businessLimited')} ${p.business_limited_count}` : '',
  }))
)

const summaryTag = computed(() => {
  if (totalBusinessLimited.value > 0) {
    return `${t('admin.ops.businessLimited')} ${totalBusinessLimited.value}`
  }
  return `${t('admin.ops.peak')} ${peakSlaErrors.value}`
})

const state = computed<ChartState>(() => {
  if (props.points.length && totalDisplayed.value > 0) return 'ready'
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
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="1.75"
              d="M13 17h8m0 0V9m0 8l-8-8-4 4-6-6"
            />
          </svg>
          <span class="truncate">{{ t('admin.ops.errorTrend') }}</span>
          <HelpTooltip :content="t('admin.ops.tooltips.errorTrend')" />
        </h3>
        <div class="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--danger)_38%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
            :disabled="!hasRequestErrors"
            @click="emit('openRequestErrors')"
          >
            {{ t('admin.ops.errorDetails.requestErrors') }}
            <svg class="h-3 w-3 text-ui-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M7 17L17 7M9 7h8v8" />
            </svg>
          </button>
          <button
            type="button"
            class="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] transition-colors hover:border-[color-mix(in_srgb,var(--warning)_40%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
            :disabled="!hasUpstreamErrors"
            @click="emit('openUpstreamErrors')"
          >
            {{ t('admin.ops.errorDetails.upstreamErrors') }}
            <svg class="h-3 w-3 text-ui-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M7 17L17 7M9 7h8v8" />
            </svg>
          </button>
        </div>
      </div>

      <div class="ops-error-spread flex min-h-0 flex-1 flex-col pt-0.5">
        <UiLiveSpreadChart
          v-if="state === 'ready'"
          :points="spreadPoints"
          :primary-label="t('admin.ops.errorsSla')"
          :secondary-label="t('admin.ops.upstream')"
          diff-label="Δ SLA"
          :summary-tag="summaryTag"
          :format-value="(v) => v.toFixed(1)"
          :format-axis="(v) => String(Math.round(v))"
          :height="280"
          feel="fluid"
        />
        <div v-else class="flex h-full items-center justify-center">
          <div v-if="state === 'loading'" class="animate-pulse text-xs text-[var(--muted)]">{{ t('common.loading') }}</div>
          <EmptyState v-else :title="t('common.noData')" :description="t('admin.ops.charts.emptyError')" />
        </div>
      </div>
    </div>
  </UiCraftCard>
</template>

<style scoped>
/* Semantic error polarity: SLA curve & excess ribbon in crimson danger; upstream overflow in amber warning (never green). */
.ops-error-spread {
  --ui-accent: var(--danger);
  --ui-success: var(--danger);
  --ui-danger: var(--warning);
}
.ops-error-spread :deep(.ui-spread-header) {
  gap: 8px;
}
.ops-error-spread :deep(.ui-spread-readouts) {
  gap: 14px;
}
.ops-error-spread :deep(.ui-spread-readout-lbl) {
  font-size: 10.5px;
}
.ops-error-spread :deep(.ui-spread-readout-val) {
  font-size: 1.05rem;
}
.ops-error-spread :deep(.ui-stacked-deck-badge) {
  font-size: 10.5px;
  padding: 2px 7px;
}
.ops-error-spread :deep(.ui-k-btn) {
  font-size: 10.5px;
  padding: 3px 8px !important;
}
.ops-error-spread :deep(.ui-spread-chart) {
  height: 100%;
  justify-content: flex-start;
}
.ops-error-spread :deep(.ui-spread-stage) {
  flex: 1;
  display: flex;
  align-items: center;
  min-height: 0;
}
.ops-error-spread :deep(.ui-spread-svg text) {
  font-size: 16px;
  fill: color-mix(in srgb, var(--text) 62%, var(--muted));
}
</style>