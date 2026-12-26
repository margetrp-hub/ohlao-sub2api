<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiKineticRing } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import type { OpsErrorDistributionResponse } from '@/api/admin/ops'
import type { ChartState } from '../types'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import EmptyState from '@/components/common/EmptyState.vue'

interface Props {
  data: OpsErrorDistributionResponse | null
  loading: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'openDetails'): void
}>()
const { t } = useI18n()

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
  id: string
  label: string
  count: number
  tone: 'accent' | 'amber' | 'danger' | 'muted'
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
  if (client > 0) out.push({ id: 'client', label: t('admin.ops.client'), count: client, tone: 'accent' })
  if (upstream > 0) out.push({ id: 'upstream', label: t('admin.ops.upstream'), count: upstream, tone: 'amber' })
  if (system > 0) out.push({ id: 'system', label: t('admin.ops.system'), count: system, tone: 'danger' })
  if (other > 0) out.push({ id: 'other', label: t('admin.ops.other'), count: other, tone: 'muted' })
  return out.sort((a, b) => b.count - a.count)
})

const topReason = computed(() => (categories.value.length ? categories.value[0] : null))

const topShareLabel = computed(() => {
  if (!topReason.value || totalSlaErrors.value <= 0) return ''
  return `${((topReason.value.count / totalSlaErrors.value) * 100).toFixed(1)}%`
})

const proportionItems = computed(() =>
  categories.value.map((item) => ({
    id: item.id,
    label: item.label,
    value: item.count,
    tone: item.tone,
  }))
)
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
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
          <span class="truncate">{{ t('admin.ops.errorDistribution') }}</span>
          <HelpTooltip :content="t('admin.ops.tooltips.errorDistribution')" />
        </h3>
        <button
          type="button"
          class="btn btn-secondary !min-h-0 shrink-0 rounded-[var(--radius-control,8px)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[color-mix(in_srgb,var(--accent)_35%,var(--border))] hover:bg-[var(--surface-soft)] disabled:opacity-45"
          :disabled="state !== 'ready'"
          :title="t('admin.ops.errorTrend')"
          @click="emit('openDetails')"
        >
          {{ t('admin.ops.requestDetails.details') }}
        </button>
      </div>

      <div v-if="state === 'ready'" class="mb-3 flex shrink-0 flex-wrap items-baseline gap-x-5 gap-y-1">
        <div class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">SLA 错误</span>
          <strong class="font-mono text-[17px] font-semibold leading-tight tabular-nums text-[var(--text)]">{{ totalSlaErrors.toLocaleString() }}</strong>
        </div>
        <div v-if="topReason" class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">{{ topReason.label }}</span>
          <strong class="font-mono text-[17px] font-semibold leading-tight tabular-nums text-[var(--accent)]">{{ topShareLabel }}</strong>
        </div>
        <div v-if="categories.length > 1" class="flex flex-col">
          <span class="text-[11px] text-[var(--muted)]">{{ categories[1].label }}</span>
          <strong class="font-mono text-[14px] font-medium leading-tight tabular-nums text-[var(--muted)]">{{ categories[1].count.toLocaleString() }}</strong>
        </div>
      </div>

      <div class="ops-ring-stage relative flex min-h-0 flex-1 flex-col justify-center">
        <UiKineticRing
          v-if="state === 'ready'"
          :center-label="topReason ? topReason.label : 'SLA'"
          :center-value="String(totalSlaErrors)"
          :center-sub="topShareLabel"
          :format-value="(v) => String(Math.round(v))"
          :slices="proportionItems"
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
.ops-ring-stage :deep(.ui-kring) {
  flex-wrap: nowrap;
  gap: 14px;
  align-items: center;
}
.ops-ring-stage :deep(.ui-kring-visual) {
  width: 152px;
  height: 152px;
}
.ops-ring-stage :deep(.ui-kring-center) {
  padding: 20px;
}
.ops-ring-stage :deep(.ui-kring-center-val) {
  font-size: 1.3rem;
}
.ops-ring-stage :deep(.ui-kring-legend) {
  flex: 1;
  min-width: 0;
}
.ops-ring-stage :deep(.ui-kring-row) {
  padding: 7px 9px;
  font-size: 11.5px;
}
@media (max-width: 640px) {
  .ops-ring-stage :deep(.ui-kring) {
    flex-wrap: wrap;
    justify-content: center;
  }
}
</style>