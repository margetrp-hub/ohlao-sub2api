<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw } from '@lucide/vue'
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
// Keep ordinary USD values readable, including the smallest amount that rounds up at four decimals.
function scientificCost(value: number) {
  const amount = Math.abs(value)
  return props.admin && Number.isFinite(amount) && (amount >= 1000 || (amount > 0 && amount < 0.00005))
}
const exactAmount = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 })
const costDefinitions = computed(() => [
  { label: t('usage.userBilled'), hint: t('usage.spendHint'), value: spend.value },
  { label: t('usage.accountCost'), hint: t('usage.accountCostHint'), value: accountCost.value },
  { label: t('usage.standardCost'), hint: t('usage.standardCostHint'), value: standardCost.value },
])
const duration = computed(() => metric('average_duration_ms'))
const durationUnit = computed(() => duration.value < 1000 ? 'ms' : 's')
const durationValue = computed(() => durationUnit.value === 'ms' ? duration.value : duration.value / 1000)
const avgCostPerReq = computed(() => {
  const req = metric('total_requests')
  const cost = spend.value
  return Number.isFinite(req) && req > 0 && Number.isFinite(cost) ? cost / req : null
})
const avgTokensPerReq = computed(() => {
  const req = metric('total_requests')
  const tokens = metric('total_tokens')
  return Number.isFinite(req) && req > 0 && Number.isFinite(tokens) ? tokens / req : null
})
</script>

<template>
  <section class="pearl-usage-metrics" :aria-busy="loading" aria-label="用量汇总">
    <div v-if="error" class="metrics-error" role="alert"><span>{{ stats ? '用量汇总刷新失败' : '用量汇总加载失败' }}</span><button type="button" @click="$emit('retry')"><RefreshCw :size="12" />重试</button></div>
    <div class="analytics-totals" :class="{ 'metrics-loading': loading }">
      <div class="metric metric-primary">
        <span class="metric-label">
          {{ t('usage.totalCost') }}
          <UsageMetricPopover v-if="admin" :title="t('usage.costDetails')">
            <dl class="cost-definitions">
              <div v-for="item in costDefinitions" :key="item.label">
                <dt>{{ item.label }}</dt>
                <dd><strong v-if="scientificCost(item.value)">${{ exactAmount.format(item.value) }}</strong>{{ item.hint }}</dd>
              </div>
            </dl>
            <p class="pearl-usage-popover-note">{{ t('usage.upstreamChargeHint') }}</p>
          </UsageMetricPopover>
        </span>
        <strong class="metric-value"><PearlAnimatedNumber :value="spend" :scientific="scientificCost(spend)" :precision="4" prefix="$" :duration="560" /></strong>
        <dl v-if="admin" class="metric-cost">
          <div><dt>{{ t('usage.accountCostShort') }}</dt><dd><PearlAnimatedNumber :value="accountCost" :scientific="scientificCost(accountCost)" :precision="4" prefix="$" :duration="560" /></dd></div>
          <div><dt>{{ t('usage.standardCostShort') }}</dt><dd><PearlAnimatedNumber :value="standardCost" :scientific="scientificCost(standardCost)" :precision="4" prefix="$" :duration="560" /></dd></div>
        </dl>
        <span v-else class="metric-sub">{{ avgCostPerReq !== null ? `均次 $${avgCostPerReq.toFixed(4)} / req` : '当前周期消费 · USD' }}</span>
      </div>
      <div class="metric metric-requests">
        <span class="metric-label">请求次数</span>
        <strong class="metric-value"><PearlAnimatedNumber :value="metric('total_requests')" compact :duration="560" /></strong>
        <span class="metric-sub">{{ avgTokensPerReq !== null ? `均次 ${compactNumber(avgTokensPerReq)} Token` : '当前筛选请求汇总' }}</span>
      </div>
      <div class="metric metric-tokens">
        <span class="metric-label">总 Token <UsageMetricPopover title="Token 明细"><dl><div><dt>输入</dt><dd>{{ compactNumber(metric('total_input_tokens')) }}</dd></div><div><dt>输出</dt><dd>{{ compactNumber(metric('total_output_tokens')) }}</dd></div><div><dt>缓存创建</dt><dd>{{ compactNumber(metric('total_cache_creation_tokens')) }}</dd></div><div><dt>缓存读取</dt><dd>{{ compactNumber(metric('total_cache_read_tokens')) }}</dd></div><div v-if="!admin"><dt>{{ t('usage.standardCost') }}</dt><dd>{{ money(stats?.total_cost) }}</dd></div></dl></UsageMetricPopover></span>
        <strong class="metric-value"><PearlAnimatedNumber :value="metric('total_tokens')" compact :duration="560" /></strong>
        <div class="token-breakdown"><span class="token-input">输入 <PearlAnimatedNumber :value="metric('total_input_tokens')" compact :duration="440" /></span><span class="token-output">输出 <PearlAnimatedNumber :value="metric('total_output_tokens')" compact :duration="440" /></span><span class="token-cache">缓存 <PearlAnimatedNumber :value="metric('total_cache_tokens')" compact :duration="440" /></span></div>
        <span class="cache-rate">缓存命中率 <b><PearlAnimatedNumber :value="rate ?? NaN" :precision="1" :suffix="rate === null ? '' : '%'" :duration="440" /></b></span>
      </div>
      <div class="metric metric-duration">
        <span class="metric-label">平均耗时</span>
        <strong class="metric-value"><PearlAnimatedNumber :value="durationValue" :precision="durationUnit === 'ms' ? 0 : 2" :suffix="Number.isFinite(durationValue) ? durationUnit : ''" :duration="560" /></strong>
        <span class="metric-sub">{{ Number.isFinite(durationValue) ? '端到端平均响应延迟' : '暂无响应样本' }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pearl-usage-metrics{--token-input:#2c745c;--token-output:#7c5b9f;--token-cache:#267582;container:usage-metrics / inline-size;min-width:0;padding:16px 20px 0;color:var(--text)}
.dark .pearl-usage-metrics{--token-input:#9adabd;--token-output:#d0b8ee;--token-cache:#91dce4}.analytics-totals{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,.95fr) minmax(0,1.4fr) minmax(0,.95fr);gap:0;padding-bottom:14px;border-bottom:1px solid var(--border);align-items:stretch;transition:opacity .18s}.metrics-loading{opacity:.48;pointer-events:none}.metric{min-width:0;display:flex;flex-direction:column;gap:4px;align-items:flex-start;padding-inline:14px}.metric:first-child{padding-left:0}.metric:last-child{padding-right:0}.metric+.metric{border-left:1px solid var(--pearl-divider,var(--border))}.metric-label{display:flex;align-items:center;gap:5px;min-height:22px;font-size:12px;font-weight:500;color:var(--muted);line-height:1.4}.metric-value{max-width:100%;font-family:var(--font-display);font-size:clamp(20px,2.3cqi,28px);line-height:1.15;letter-spacing:0;font-weight:540;font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}.metric-primary .metric-value{font-size:clamp(24px,2.8cqi,32px);line-height:1.1;letter-spacing:0;color:var(--accent)}.metric-sub{font-size:12.5px;line-height:1.45;color:var(--muted);font-variant-numeric:tabular-nums;margin-top:auto}.metric-duration .metric-value :deep(.animated-number-suffix){font-size:.45em;letter-spacing:0;color:var(--muted);margin-left:4px}.token-breakdown{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:12.5px;line-height:1.45;font-variant-numeric:tabular-nums}.token-breakdown>span{white-space:nowrap}.token-input{color:var(--token-input)}.token-output{color:var(--token-output)}.token-cache{color:var(--token-cache)}.cache-rate{font-size:12.5px;color:var(--muted);line-height:1.45}.cache-rate b{font-size:12.5px;font-weight:560;color:var(--text);font-variant-numeric:tabular-nums;margin-left:4px}.metrics-error{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 0 16px;font-size:12px;color:var(--danger,#b94f60)}.metrics-error button{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border:1px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text)}
/* Keep the separator in the gap so it disappears when the pair wraps. */
.metric-cost{display:flex;overflow-x:clip;align-items:baseline;flex-wrap:wrap;gap:2px 12px;margin:0;max-width:100%;font-size:12.5px;color:var(--muted);line-height:1.5}
.metric-cost>div{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 4px;max-width:100%}
.metric-cost dd{margin:0;font-size:13px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--text)}
.metric-cost>div+div{position:relative}
.metric-cost>div+div::before{content:'·';position:absolute;inset-inline-end:100%;width:12px;text-align:center}
.cost-definitions dt{flex:none}
.cost-definitions dd{flex:1;min-width:0;text-align:start}
.cost-definitions dd strong{display:block;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
@container usage-metrics (920px < width <= 1050px){.analytics-totals:has(.metric-cost){grid-template-columns:minmax(0,1.32fr) minmax(0,.89fr) minmax(0,1.4fr) minmax(0,.89fr)}}
@container usage-metrics (max-width:920px){.analytics-totals{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:20px}.metric{padding-inline:0}.metric+.metric{border-left:0}.metric-value{font-size:28px}.metric-primary .metric-value{font-size:36px}}
@container usage-metrics (max-width:490px){.analytics-totals{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px}.metric-primary{grid-column:1/-1}.metric-primary .metric-value{font-size:clamp(28px,8.5cqi,40px)}.metric-requests{grid-column:1;grid-row:2}.metric-duration{grid-column:2;grid-row:2}.metric-tokens{grid-column:1/-1;grid-row:3}.metric-value{font-size:26px}.metric{gap:6px}}
@media(max-width:500px){.pearl-usage-metrics{padding:20px 16px 0}}@media(prefers-reduced-motion:reduce){.analytics-totals{transition:none}}
</style>
