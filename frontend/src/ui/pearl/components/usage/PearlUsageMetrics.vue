<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Box, Clock, FileText, CircleDollarSign, RefreshCw } from '@lucide/vue'
import type { AdminUsageStatsResponse } from '@/api/admin/usage'
import type { UsageStatsResponse } from '@/types'
import PearlAnimatedNumber from '@/ui/pearl/components/primitives/PearlAnimatedNumber.vue'
import UsageMetricPopover from './UsageMetricPopover.vue'
import { cacheHitRate, compactNumber, finiteNumber, money } from './usageAnalytics'

const props = withDefaults(defineProps<{
  stats: UsageStatsResponse | AdminUsageStatsResponse | null
  admin?: boolean
  loading?: boolean
  error?: boolean
}>(), { admin: false, loading: false, error: false })
defineEmits<{ retry: [] }>()
const { t } = useI18n()
const metric = (key: keyof UsageStatsResponse & keyof AdminUsageStatsResponse) => finiteNumber(props.stats?.[key]) ?? NaN
const rate = computed(() => cacheHitRate(props.stats?.total_input_tokens, props.stats?.total_cache_creation_tokens, props.stats?.total_cache_read_tokens))
const accountCost = computed(() => props.admin && props.stats && 'total_account_cost' in props.stats ? finiteNumber(props.stats.total_account_cost) ?? NaN : NaN)
const spend = computed(() => metric('total_actual_cost'))
const standardCost = computed(() => metric('total_cost'))
const exactAmount = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 })
const costRows = computed(() => [
  { label: t('usage.userBilled'), value: spend.value },
  { label: t('usage.accountCost'), value: accountCost.value },
  { label: t('usage.standardCost'), value: standardCost.value },
])
const duration = computed(() => metric('average_duration_ms'))
const durationUnit = computed(() => duration.value < 1000 ? 'ms' : 's')
const durationValue = computed(() => durationUnit.value === 'ms' ? duration.value : duration.value / 1000)
const avgTokensPerReq = computed(() => {
  const req = metric('total_requests')
  const tokens = metric('total_tokens')
  return Number.isFinite(req) && req > 0 && Number.isFinite(tokens) ? tokens / req : null
})
</script>

<template>
  <section class="pearl-usage-metrics" :aria-busy="loading" :aria-label="t('usage.summaryTitle')">
    <div v-if="error" class="metrics-error" role="alert"><span>{{ stats ? t('usage.summaryRefreshFailed') : t('usage.summaryLoadFailed') }}</span><button type="button" @click="$emit('retry')"><RefreshCw :size="12" />{{ t('workspace.retry') }}</button></div>
    <div class="analytics-totals" :class="{ 'metrics-loading': loading, 'is-personal': !admin }">
      <div class="metric metric-primary">
        <CircleDollarSign v-if="!admin" class="metric-icon" aria-hidden="true" />
        <span class="metric-label">
          {{ t('usage.totalCost') }}
          <UsageMetricPopover v-if="admin" :title="t('usage.costDetails')">
            <dl class="cost-rows">
              <div v-for="item in costRows" :key="item.label">
                <dt>{{ item.label }}</dt>
                <dd>{{ Number.isFinite(item.value) ? `$${exactAmount.format(item.value)}` : '—' }}</dd>
              </div>
            </dl>
          </UsageMetricPopover>
        </span>
        <strong class="metric-value"><PearlAnimatedNumber :value="spend" :compact="admin" :precision="4" prefix="$" :duration="280" /></strong>
        <dl v-if="admin" class="metric-cost">
          <div><dt>{{ t('usage.accountCostShort') }}</dt><dd><PearlAnimatedNumber :value="accountCost" compact :precision="4" prefix="$" :duration="280" /></dd></div>
          <div><dt>{{ t('usage.standardCostShort') }}</dt><dd><PearlAnimatedNumber :value="standardCost" compact :precision="4" prefix="$" :duration="280" /></dd></div>
        </dl>
        <span v-else-if="Number.isFinite(standardCost)" class="metric-sub standard-price">
          {{ t('usage.standardCostShort') }} <s v-if="standardCost > spend">{{ money(standardCost) }}</s><span v-else>{{ money(standardCost) }}</span>
        </span>
      </div>
      <div class="metric metric-requests">
        <FileText v-if="!admin" class="metric-icon" aria-hidden="true" />
        <span class="metric-label">{{ admin ? t('usage.requestCount') : t('usage.totalRequests') }}</span>
        <strong class="metric-value"><PearlAnimatedNumber :value="metric('total_requests')" :compact="admin" :duration="280" /></strong>
        <span v-if="!admin" class="metric-sub">{{ t('usage.inSelectedRange') }}</span>
        <span v-else-if="avgTokensPerReq !== null" class="metric-sub">{{ t('usage.avgTokensPerRequest', { count: compactNumber(avgTokensPerReq) }) }}</span>
      </div>
      <div class="metric metric-tokens">
        <Box v-if="!admin" class="metric-icon" aria-hidden="true" />
        <span class="metric-label">
          <span>{{ t('usage.totalTokens') }}</span>
          <UsageMetricPopover :title="t('usage.tokenDetails')"><dl><div><dt>{{ t('usage.in') }}</dt><dd>{{ compactNumber(metric('total_input_tokens')) }}</dd></div><div><dt>{{ t('usage.out') }}</dt><dd>{{ compactNumber(metric('total_output_tokens')) }}</dd></div><div><dt>{{ t('usage.cacheCreationTokensLabel') }}</dt><dd>{{ compactNumber(metric('total_cache_creation_tokens')) }}</dd></div><div><dt>{{ t('usage.cacheReadTokensLabel') }}</dt><dd>{{ compactNumber(metric('total_cache_read_tokens')) }}</dd></div></dl></UsageMetricPopover>
          <span class="cache-rate">{{ t('usage.cacheHitRate') }} <b><PearlAnimatedNumber :value="rate ?? NaN" :precision="1" :suffix="rate === null ? '' : '%'" :duration="220" /></b></span>
        </span>
        <strong class="metric-value"><PearlAnimatedNumber :value="metric('total_tokens')" compact :duration="280" /></strong>
        <div class="token-breakdown"><span class="token-input">{{ t('usage.in') }} <PearlAnimatedNumber :value="metric('total_input_tokens')" compact :duration="220" /></span><span class="token-output">{{ t('usage.out') }} <PearlAnimatedNumber :value="metric('total_output_tokens')" compact :duration="220" /></span><span class="token-cache">{{ t('usage.cacheTotal') }} <PearlAnimatedNumber :value="metric('total_cache_tokens')" compact :duration="220" /></span></div>
      </div>
      <div class="metric metric-duration">
        <Clock v-if="!admin" class="metric-icon" aria-hidden="true" />
        <span class="metric-label">{{ t('usage.avgDuration') }}</span>
        <strong class="metric-value"><PearlAnimatedNumber :value="durationValue" :precision="durationUnit === 'ms' ? 0 : 2" :suffix="Number.isFinite(durationValue) ? durationUnit : ''" :duration="280" /></strong>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pearl-usage-metrics{--token-input:#2c745c;--token-output:#7c5b9f;--token-cache:#267582;container:usage-metrics / inline-size;min-width:0;padding:16px 20px 0;color:var(--text)}
.dark .pearl-usage-metrics{--token-input:#9adabd;--token-output:#d0b8ee;--token-cache:#91dce4}.analytics-totals{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.95fr) minmax(0,1.4fr) minmax(0,.95fr);gap:0;padding-bottom:14px;border-bottom:1px solid var(--pearl-divider,var(--border));align-items:stretch;transition:opacity .18s}.metrics-loading{opacity:.48;pointer-events:none}.metric{min-width:0;display:flex;flex-direction:column;gap:4px;align-items:flex-start;padding-inline:16px}.metric:first-child{padding-left:0}.metric:last-child{padding-right:0}.metric+.metric{border-left:1px solid var(--pearl-divider,var(--border))}.metric-label{display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;min-height:22px;font-size:12px;font-weight:550;color:var(--muted);line-height:1.4}.metric-value{max-width:100%;font-family:var(--font-display);font-size:clamp(20px,2.3cqi,27px);line-height:1.18;letter-spacing:0;font-weight:560;font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}.metric-primary .metric-value{font-size:clamp(23px,2.7cqi,30px);line-height:1.12;letter-spacing:0;color:var(--accent)}.metric-sub{font-size:11.5px;line-height:1.45;color:var(--muted);font-variant-numeric:tabular-nums;margin-top:auto}.metric-duration .metric-value :deep(.animated-number-suffix){font-size:.45em;letter-spacing:0;color:var(--muted);margin-left:4px}.token-breakdown{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:11.5px;line-height:1.45;font-variant-numeric:tabular-nums}.token-breakdown>span{white-space:nowrap}.token-input{color:var(--token-input)}.token-output{color:var(--token-output)}.token-cache{color:var(--token-cache)}.cache-rate{display:inline-flex;align-items:baseline;gap:4px;margin-top:0;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--token-cache) 10%,transparent);font-size:11px;color:var(--muted);line-height:1.5;white-space:nowrap}.cache-rate b{font-size:11px;font-weight:600;color:var(--token-cache);font-variant-numeric:tabular-nums;margin-left:1px}.metrics-error{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 0 14px;font-size:12px;color:var(--danger,#b94f60)}.metrics-error button{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text)}
/* Keep the separator in the gap so it disappears when the pair wraps. */
.metric-cost{display:flex;overflow-x:clip;align-items:baseline;flex-wrap:wrap;gap:2px 12px;margin:0;max-width:100%;font-size:11.5px;color:var(--muted);line-height:1.5}
.metric-cost>div{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 4px;max-width:100%}
.metric-cost dd{margin:0;font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--text)}
.metric-cost>div+div{position:relative}
.metric-cost>div+div::before{content:'·';position:absolute;inset-inline-end:100%;width:12px;text-align:center}
.cost-rows dt{flex:none}
.cost-rows dd{min-width:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
@container usage-metrics (920px < width <= 1050px){.analytics-totals:not(.is-personal){grid-template-columns:minmax(0,1.32fr) minmax(0,.89fr) minmax(0,1.4fr) minmax(0,.89fr)}}
@container usage-metrics (max-width:920px){.analytics-totals{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:20px}.metric{padding-inline:0}.metric+.metric{border-left:0}.metric-value{font-size:28px}.metric-primary .metric-value{font-size:36px}}
@container usage-metrics (max-width:490px){.analytics-totals{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}.metric-primary{grid-column:1/-1}.metric-primary .metric-value{font-size:clamp(28px,8.5cqi,40px)}.metric-requests{grid-column:1;grid-row:2}.metric-duration{grid-column:2;grid-row:2}.metric-tokens{grid-column:1/-1;grid-row:3}.metric-value{font-size:26px}.metric{gap:6px}}
@media(max-width:500px){.pearl-usage-metrics{padding:20px 16px 0}}@media(prefers-reduced-motion:reduce){.analytics-totals{transition:none}}
.is-personal .metric { position:relative; justify-content:flex-start; gap:3px; }
.is-personal .metric-sub { margin-top:0; }
.is-personal .metric-value { font-family:var(--font-sans); font-size:clamp(19px,1.65cqi,24px); font-weight:650; line-height:1.25; }
.pearl-usage-metrics .analytics-totals.is-personal .metric-primary .metric-value { color:var(--success,#06815b); }
.is-personal .standard-price { display:flex; gap:5px; flex-wrap:wrap; overflow-wrap:anywhere; }
.metric-icon { display:none; }
@container usage-metrics (width > 920px) {
  .is-personal { grid-template-columns:1fr 1.5fr 1.18fr .92fr; }
  .is-personal .metric-requests { order:-2; border-left:0; }
  .is-personal .metric-tokens { order:-1; }
  .is-personal .metric-primary { border-left:1px solid var(--pearl-divider,var(--border)); padding-left:14px; }
}
@container usage-metrics (width >= 1110px) {
  .is-personal .metric { padding-inline-start:64px; }
  .is-personal .metric-requests { padding-inline-start:50px; }
  .metric-icon { position:absolute; display:block; left:14px; top:4px; width:38px; height:38px; padding:10px; border:1px solid var(--border); border-radius:50%; color:var(--muted); }
  .metric-requests .metric-icon { left:0; }
}
@container usage-metrics (490px < width <= 920px) {
  .is-personal .metric-requests { order:-2; }
  .is-personal .metric-tokens { order:-1; }
}
@container usage-metrics (width <= 490px) {
  .is-personal .metric-requests { grid-row:1; }
  .is-personal .metric-duration { grid-row:1; }
  .is-personal .metric-primary { grid-row:2; }
}
</style>
