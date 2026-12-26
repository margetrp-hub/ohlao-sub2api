<template>
  <UiCraftCard surface="porcelain" feel="fluid">
    <div class="p-4 sm:p-5">
      <div class="mb-3 flex items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3">
        <h2 class="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">
          {{ t('payment.admin.dailyRevenue') }}
        </h2>
        <span v-if="labels.length" class="font-mono text-[11px] tabular-nums text-[var(--muted)]">
          {{ labels[0] }} — {{ labels[labels.length - 1] }}
        </span>
      </div>
      <div ref="stage" :style="{ '--payment-axis-font': axisFont }" class="payment-trend-stage min-h-[248px] flex flex-col justify-center">
        <div v-if="loading" class="flex h-60 items-center justify-center">
          <LoadingSpinner size="md" />
        </div>
        <UiTrendChart
          v-else-if="series.length"
          :labels="labels"
          :series="series"
          :height="height"
          curve="smooth"
          :aria-label="t('payment.admin.dailyRevenue')"
        />
        <div
          v-else
          class="flex h-60 items-center justify-center text-sm text-[var(--muted)]"
        >
          {{ t('payment.admin.noData') }}
        </div>
      </div>
    </div>
  </UiCraftCard>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { UiTrendChart, type TrendSeries } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import type { DailyPaymentStats } from '@/types/payment'

const { t } = useI18n()

const stage = ref<HTMLElement | null>(null)
const { width } = useElementSize(stage)
// The chart's viewBox is 560 units wide. Match its aspect ratio to the stage.
const height = computed(() => Math.min(300, Math.round(224 * 560 / (width.value || 560))))
const axisFont = computed(() => `${11 * 560 / Math.max(330, width.value || 560)}px`)
const props = defineProps<{
  data: DailyPaymentStats[]
  loading?: boolean
}>()

const CURRENCY_TONES = ['accent', 'blue', 'amber', 'rose', 'teal'] as const

const labels = computed(() =>
  (props.data || []).map((d) => d.date.replace(/^\d{4}-/, ''))
)

const series = computed<TrendSeries[]>(() => {
  if (!props.data || props.data.length === 0) return []
  const currencies = [...new Set(props.data.flatMap((day) => Object.keys(day.amount || {})))].sort()
  return [
    ...currencies.map((currency, index) => ({
      id: `rev-${currency}`,
      label: `${currency} ${t('payment.admin.revenue')}`,
      data: props.data.map((day) => Number((day.amount?.[currency] || 0).toFixed(2))),
      tone: CURRENCY_TONES[index % CURRENCY_TONES.length],
      area: index === 0,
      unit: ` ${currency}`,
    })),
    {
      id: 'orders',
      label: t('payment.admin.orderCount'),
      data: props.data.map((d) => d.count || 0),
      tone: 'success' as const,
      yAxis: 'right' as const,
      dashed: true,
    },
  ]
})
</script>

<style scoped>
.payment-trend-stage :deep(.ui-trend-svg) {
  width: 100%;
  height: auto;
}
.payment-trend-stage :deep(.ui-viz-axis) {
  font-size: var(--payment-axis-font);
}
</style>
