<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Info } from '@lucide/vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import type { GroupOpenAIUltrafastConfig } from '@/types'
import { supportsGroupOpenAIFast } from '@/views/admin/groupsOpenAIFast'

const props = defineProps<{ group: {
  platform: string
  rate_multiplier: number | string
  subscription_type: string
  peak_rate_enabled: boolean
  peak_start: string
  peak_end: string
  peak_rate_multiplier: number | string
  openai_ultrafast: GroupOpenAIUltrafastConfig
} }>()
const { t, locale } = useI18n()
const ultra = computed(() => supportsGroupOpenAIFast(props.group.platform) && props.group.openai_ultrafast.enabled)
const peak = computed(() => props.group.subscription_type === 'subscription' && props.group.peak_rate_enabled)
const money = computed(() => new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 6 }))
const sample = computed(() => {
  const group = props.group
  const rate = group.rate_multiplier === '' ? NaN : Number(group.rate_multiplier)
  const extra = group.openai_ultrafast.multiplier
  const peakRate = group.peak_rate_multiplier === '' ? NaN : Number(group.peak_rate_multiplier)
  const validRate = Number.isFinite(rate) && rate >= 0
  const validExtra = Number.isFinite(extra) && extra > 0 && group.openai_ultrafast.models.length > 0
  const [startHour, startMinute] = group.peak_start.split(':').map(Number)
  const [endHour, endMinute] = group.peak_end.split(':').map(Number)
  const validPeak = Number.isFinite(peakRate) && peakRate >= 0 && startHour * 60 + startMinute < endHour * 60 + endMinute
  return {
    regular: validRate ? money.value.format(rate) : '—',
    ultra: validRate && validExtra ? money.value.format(rate * extra) : '—',
    peak: validRate && validPeak ? money.value.format(rate * peakRate) : '—',
    ultraPeak: validRate && validPeak && validExtra ? money.value.format(rate * extra * peakRate) : '—',
  }
})
</script>

<template>
  <section class="group-billing-summary" :aria-label="t('admin.groups.billingSummary.title')">
    <header>
      <strong>{{ t('admin.groups.billingSummary.title') }}</strong>
      <span class="group-billing-basis">{{ t('admin.groups.billingSummary.sampleBasis') }}
        <PopoverRoot>
          <PopoverTrigger type="button" class="group-billing-info" :aria-label="t('admin.groups.billingSummary.help')"><Info :size="14" aria-hidden="true" /></PopoverTrigger>
          <PopoverPortal>
            <PopoverContent class="group-billing-help" align="end" :side-offset="8" :collision-padding="12" :aria-label="t('admin.groups.billingSummary.help')">
              <p>{{ t('admin.groups.billingSummary.exclusions') }}</p>
              <p v-if="ultra">{{ t('admin.groups.billingSummary.ultraCondition') }}</p>
              <p v-if="peak">{{ group.peak_start }}–{{ group.peak_end }} · {{ t('admin.groups.billingSummary.peak') }} {{ group.peak_rate_multiplier }}×</p>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      </span>
    </header>
    <dl>
      <div><dt>{{ t('admin.groups.billingSummary.regular') }}</dt><dd><span>{{ group.rate_multiplier === '' ? '—' : `${group.rate_multiplier}×` }}</span><output data-billing="regular">{{ sample.regular }}</output></dd></div>
      <div v-if="ultra"><dt>UltraFast</dt><dd><span>{{ group.openai_ultrafast.multiplier }}×</span><output data-billing="ultra">{{ sample.ultra }}</output></dd></div>
      <div v-if="peak"><dt>{{ t('admin.groups.billingSummary.peak') }}</dt><dd><span>{{ group.peak_rate_multiplier === '' ? '—' : `${group.peak_rate_multiplier}×` }}</span><output data-billing="peak">{{ sample.peak }}</output></dd></div>
      <div v-if="peak && ultra"><dt>{{ t('admin.groups.billingSummary.ultraPeak') }}</dt><dd><output data-billing="ultra-peak">{{ sample.ultraPeak }}</output></dd></div>
    </dl>
  </section>
</template>

<style scoped>
.group-billing-summary{margin-top:16px;padding:14px 16px;border:1px solid var(--border);border-radius:10px;background:var(--surface-soft);color:var(--text);font-size:.8125rem}
.group-billing-summary header{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.group-billing-summary header strong{font-size:.875rem;font-weight:550}
.group-billing-summary header span,.group-billing-summary dt{color:var(--muted)}
.group-billing-basis{display:inline-flex;align-items:center;gap:5px}
.group-billing-info{display:inline-flex;align-items:center;justify-content:center;padding:4px;border:0;background:transparent;color:var(--muted);cursor:pointer}
.group-billing-info:hover,.group-billing-info:focus-visible{color:var(--accent)}
:global(.group-billing-help){z-index:100000030;width:min(320px,calc(100vw - 24px));max-height:var(--reka-popover-content-available-height);overflow:auto;padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--muted);box-shadow:0 12px 36px #0002;font-size:.75rem;line-height:1.65}
:global(.group-billing-help p){margin:0}:global(.group-billing-help p+p){margin-top:8px}
.group-billing-summary dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 24px;margin:0}
.group-billing-summary dl>div{min-width:0;display:grid;gap:4px}
.group-billing-summary dd{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 10px;margin:0;overflow-wrap:anywhere;min-width:0}
.group-billing-summary output{color:var(--accent);font-weight:550;font-variant-numeric:tabular-nums}
@media(max-width:600px){.group-billing-summary{padding:12px}.group-billing-summary dl{column-gap:12px}}
</style>
