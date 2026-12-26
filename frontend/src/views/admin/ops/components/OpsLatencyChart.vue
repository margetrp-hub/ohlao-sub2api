<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiMagneticWaffle } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import type { OpsLatencyHistogramResponse } from '@/api/admin/ops'
import type { ChartState } from '../types'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'

interface Props {
  latencyData: OpsLatencyHistogramResponse | null
  loading: boolean
}

const props = defineProps<Props>()
const { t } = useI18n()

const hasData = computed(() => (props.latencyData?.total_requests ?? 0) > 0)

const state = computed<ChartState>(() => {
  if (hasData.value) return 'ready'
  if (props.loading) return 'loading'
  return 'empty'
})

type LatencyTone = 'teal' | 'accent' | 'slate' | 'amber' | 'danger'

function classifyLatencyTone(range: string, index: number, total: number): LatencyTone {
  const norm = range.toLowerCase().replace(/\s+/g, '')
  if (norm.includes('>10s') || norm.includes('10s+') || norm.includes('10000+')) return 'danger'
  if (norm.includes('>5s') || norm.includes('5s+') || norm.includes('>3s') || norm.includes('3s+') || norm.includes('3000+')) return 'amber'
  if (norm.startsWith('0-') || norm.startsWith('<') || norm.includes('100ms') || norm.includes('200ms')) return 'teal'
  if (norm.includes('500ms') || norm.includes('-1s') || norm.includes('-1000')) return 'accent'
  const fallback: LatencyTone[] = ['teal', 'accent', 'slate', 'amber', 'danger']
  if (total <= 1) return 'accent'
  const slot = Math.min(fallback.length - 1, Math.round((index / Math.max(1, total - 1)) * (fallback.length - 1)))
  return fallback[slot]
}

const waffleSlices = computed(() => {
  const buckets = props.latencyData?.buckets ?? []
  const nonZero = buckets.filter((b) => (b.count ?? 0) > 0)
  return nonZero.map((b, idx) => ({
    id: `${idx}-${b.range}`,
    label: b.range,
    value: b.count,
    tone: classifyLatencyTone(b.range, idx, nonZero.length),
  }))
})

const dominantSlice = computed(() => {
  if (!waffleSlices.value.length) return null
  return waffleSlices.value.reduce((best, cur) => (cur.value > best.value ? cur : best), waffleSlices.value[0])
})

const totalRequests = computed(() => props.latencyData?.total_requests ?? 0)

const dominantPct = computed(() => {
  if (!dominantSlice.value || totalRequests.value <= 0) return '0.0%'
  return `${((dominantSlice.value.value / totalRequests.value) * 100).toFixed(1)}%`
})
</script>

<template>
  <UiCraftCard surface="porcelain" feel="gelatin" class="h-full">
    <div class="flex h-full min-w-0 flex-col p-5">
      <div class="mb-3 flex shrink-0 items-center justify-between gap-2.5 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3">
        <h3 class="flex min-w-0 items-center gap-2 text-[13px] font-medium tracking-[-0.01em] text-[var(--text)]">
          <svg class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="1.75"
              d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <span class="truncate">{{ t('admin.ops.latencyHistogram') }}</span>
          <HelpTooltip :content="t('admin.ops.tooltips.latencyHistogram')" />
        </h3>
        <span
          v-if="dominantSlice"
          class="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--muted)]"
        >
          {{ dominantSlice.label }}
        </span>
      </div>

      <div v-if="state === 'ready' && waffleSlices.length > 0" class="mb-3 flex shrink-0 flex-wrap items-baseline gap-x-5 gap-y-1">
        <div class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">{{ t('admin.ops.requests') }}</span>
          <strong class="font-mono text-[17px] font-semibold leading-tight tabular-nums text-[var(--text)]">{{ totalRequests.toLocaleString() }}</strong>
        </div>
        <div v-if="dominantSlice" class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">{{ dominantSlice.label }}</span>
          <strong class="font-mono text-[17px] font-semibold leading-tight tabular-nums text-[var(--accent)]">{{ dominantPct }}</strong>
        </div>
        <div class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">{{ waffleSlices.length }} 档分布</span>
          <strong class="font-mono text-[13px] font-medium leading-tight tabular-nums text-[var(--muted)]">{{ dominantSlice ? dominantSlice.value.toLocaleString() : '—' }}</strong>
        </div>
      </div>

      <div class="ops-waffle-stage flex min-h-0 flex-1 flex-col justify-center">
        <UiMagneticWaffle
          v-if="state === 'ready' && waffleSlices.length > 0"
          :slices="waffleSlices"
          :hero-label="dominantSlice?.label ?? ''"
          :hero-value="dominantPct"
          :total-label="t('admin.ops.requests')"
          :format-value="(v) => Math.round(v).toLocaleString()"
          feel="gelatin"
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
.ops-waffle-stage :deep(.ui-waffle) {
  flex-wrap: nowrap;
  gap: 14px;
  align-items: center;
}
.ops-waffle-stage :deep(.ui-waffle-grid) {
  width: 136px;
  gap: 3.5px;
  padding: 1px;
}
.ops-waffle-stage :deep(.ui-waffle-side) {
  flex: 1;
  min-width: 0;
  gap: 7px;
}
.ops-waffle-stage :deep(.ui-waffle-hero) {
  padding-bottom: 5px;
}
.ops-waffle-stage :deep(.ui-waffle-hero-val) {
  font-size: 1.25rem;
}
.ops-waffle-stage :deep(.ui-waffle-cats) {
  gap: 4.5px;
}
.ops-waffle-stage :deep(.ui-waffle-cat) {
  padding: 5.5px 9px;
  font-size: 11px;
  border-radius: 7px;
}
@media (max-width: 640px) {
  .ops-waffle-stage :deep(.ui-waffle) {
    flex-wrap: wrap;
    justify-content: center;
  }
}
</style>