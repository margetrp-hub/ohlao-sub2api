<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChartColumn, ChartLine, ChartNoAxesCombined, ChevronDown, Layers, Network, Shapes, X } from '@lucide/vue'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { UiKineticRing, UiMetricBarChart, UiTrendChart, type MetricBarItem, type MetricBarSeries, type TrendSeries } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import { getUserBreakdown, type UserBreakdownParams } from '@/api/admin/dashboard'
import type { EndpointStat, GroupStat, ModelStat, TrendDataPoint, UserBreakdownItem } from '@/types'
import PearlAnalyticsCarousel from './PearlAnalyticsCarousel.vue'
import UsageMetricPopover from './UsageMetricPopover.vue'
import { cacheHitRate, cacheHitRateCalculation, cacheHitRateFormula, compactNumber, finiteNumber, formatCacheHitRate, money } from './usageAnalytics'

defineOptions({ inheritAttrs: false })

type ModelSource = 'requested' | 'upstream' | 'mapping'
type EndpointSource = 'inbound' | 'upstream' | 'path'
type Metric = 'tokens' | 'actual_cost'
type DistributionKind = 'model' | 'group' | 'endpoint'
type DistributionItem = { id: string | number; label: string; value: number | null; requests: number; cost: number | null; accountCost: number | null; share: number }
type RingTone = 'accent' | 'teal' | 'blue' | 'amber' | 'rose' | 'muted'

const DISTRIBUTION_TONES: readonly RingTone[] = ['accent', 'teal', 'blue', 'amber', 'rose', 'muted']
const DISTRIBUTION_SWATCH_VARS: Record<RingTone, string> = {
  accent: 'var(--accent)',
  teal: 'var(--token-cache)',
  blue: 'var(--info, var(--accent))',
  amber: 'var(--token-creation)',
  rose: 'var(--usage-rate-color)',
  muted: 'var(--muted)',
}

const props = withDefaults(defineProps<{
  trendData: TrendDataPoint[]
  modelStats: ModelStat[]
  upstreamModelStats?: ModelStat[]
  mappingModelStats?: ModelStat[]
  groupStats: GroupStat[]
  endpointStats: EndpointStat[]
  upstreamEndpointStats?: EndpointStat[]
  endpointPathStats?: EndpointStat[]
  loading?: boolean
  modelLoading?: boolean
  endpointLoading?: boolean
  error?: boolean
  modelError?: boolean
  endpointError?: boolean
  admin?: boolean
  showCosts?: boolean
  showSources?: boolean
  separatePanels?: boolean
  distributionKinds?: DistributionKind[]
  startDate: string
  endDate: string
  filters?: UserBreakdownParams
}>(), {
  upstreamModelStats: () => [], mappingModelStats: () => [], upstreamEndpointStats: () => [], endpointPathStats: () => [],
  loading: false, modelLoading: false, endpointLoading: false, error: false, modelError: false, endpointError: false, admin: false, showCosts: true, showSources: true, distributionKinds: () => ['model', 'group', 'endpoint'], filters: () => ({})
})
const emit = defineEmits<{ retry: [kind: 'trend' | 'model' | 'endpoint']; userClick: [id: number] }>()
const { t } = useI18n()
const spendLabel = computed(() => props.admin ? t('usage.userBilled') : '费用')
const modelSource = defineModel<ModelSource>('modelSource', { default: 'requested' })
const endpointSource = defineModel<EndpointSource>('endpointSource', { default: 'inbound' })
const modelMetric = defineModel<Metric>('modelMetric', { default: 'actual_cost' })
const groupMetric = defineModel<Metric>('groupMetric', { default: 'actual_cost' })
const endpointMetric = defineModel<Metric>('endpointMetric', { default: 'actual_cost' })
const trendPages = computed(() => [...(props.showCosts ? [{ id: 'charge', title: props.admin ? t('usage.spendTrend') : '费用趋势', icon: ChartNoAxesCombined }] : []), { id: 'tokens', title: 'Token 趋势', icon: Layers }])
const distributionPages = computed(() => [{ id: 'model', title: '模型分布', icon: Shapes }, { id: 'group', title: '分组分布', icon: Layers }, { id: 'endpoint', title: '端点分布', icon: Network }].filter(page => props.distributionKinds.includes(page.id as DistributionKind)))
const trendIndex = ref(0)
const distributionIndex = ref(0)
const chartMode = ref<'line' | 'bar'>('line')
const trendPage = computed(() => trendPages.value[Math.min(trendIndex.value, trendPages.value.length - 1)])
const tokenTrend = computed(() => trendPage.value.id === 'tokens')
const distributionKind = computed(() => distributionPages.value[Math.min(distributionIndex.value, distributionPages.value.length - 1)].id as DistributionKind)
const currentMetric = computed({
  get: () => !props.showCosts ? 'tokens' : distributionKind.value === 'model' ? modelMetric.value : distributionKind.value === 'group' ? groupMetric.value : endpointMetric.value,
  set: (value: Metric) => { if (distributionKind.value === 'model') modelMetric.value = value; else if (distributionKind.value === 'group') groupMetric.value = value; else endpointMetric.value = value }
})
const currentLoading = computed(() => distributionKind.value === 'model' ? props.modelLoading : distributionKind.value === 'group' ? props.loading : props.endpointLoading)
const currentError = computed(() => distributionKind.value === 'model' ? props.modelError : distributionKind.value === 'group' ? props.error : props.endpointError)
const modelRows = computed(() => props.admin && modelSource.value === 'upstream' ? props.upstreamModelStats : props.admin && modelSource.value === 'mapping' ? props.mappingModelStats : props.modelStats)
const endpointRows = computed(() => props.admin && endpointSource.value === 'upstream' ? props.upstreamEndpointStats : props.admin && endpointSource.value === 'path' ? props.endpointPathStats : props.endpointStats)
function distributionTitle(item: DistributionItem) {
  const parts = [`${item.requests.toLocaleString()} 次请求`]
  if (props.showCosts) {
    parts.push(`${spendLabel.value} ${money(item.cost)}`)
    if (props.admin && item.accountCost !== null) parts.push(`${t('usage.accountCost')} ${money(item.accountCost)}`)
  }
  return parts.join(' · ')
}
const expandedId = ref<DistributionItem['id'] | null>(null)
watch([distributionKind, modelSource, endpointSource, () => props.startDate, () => props.endDate, () => props.filters], () => {
  expandedId.value = null
}, { deep: true })
const distribution = computed<DistributionItem[]>(() => {
  const metricKey = currentMetric.value === 'actual_cost' ? 'actual_cost' : 'total_tokens'
  const items = distributionKind.value === 'model'
    ? modelRows.value.map(row => ({ id: row.model, label: row.model, value: finiteNumber(row[metricKey]), requests: row.requests, cost: finiteNumber(row.actual_cost), accountCost: props.admin ? finiteNumber(row.account_cost) : null, share: 0 }))
    : distributionKind.value === 'group'
      ? props.groupStats.map(row => ({ id: row.group_id, label: row.group_name || String(row.group_id), value: finiteNumber(row[metricKey]), requests: row.requests, cost: finiteNumber(row.actual_cost), accountCost: props.admin ? finiteNumber(row.account_cost) : null, share: 0 }))
      : endpointRows.value.map(row => ({ id: row.endpoint, label: row.endpoint, value: finiteNumber(row[metricKey]), requests: row.requests, cost: finiteNumber(row.actual_cost), accountCost: null, share: 0 }))
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value ?? 0), 0)
  return items.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.label.localeCompare(b.label)).map(item => ({ ...item, share: total > 0 ? Math.max(0, item.value ?? 0) / total : 0 }))
})
const distributionTotal = computed(() =>
  distribution.value.reduce((sum, item) => sum + Math.max(0, item.value ?? 0), 0)
)
const distributionRingSlices = computed(() => {
  const positive = distribution.value.filter(item => (item.value ?? 0) > 0)
  if (!positive.length) return []
  const top = positive.slice(0, 5)
  const restValue = positive.slice(5).reduce((sum, item) => sum + Math.max(0, item.value ?? 0), 0)
  const slices = top.map((item, idx) => ({
    id: `${distributionKind.value}-${item.id}`,
    label: item.label,
    value: Math.max(0, item.value ?? 0),
    tone: DISTRIBUTION_TONES[idx % 5],
  }))
  if (restValue > 0) {
    slices.push({
      id: `${distributionKind.value}-other`,
      label: '其他',
      value: restValue,
      tone: 'muted' as const,
    })
  }
  return slices
})
function compactRingMoney(val: number): string {
  if (!Number.isFinite(val)) return '—'
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`
  if (val >= 10_000) return `$${(val / 1_000).toFixed(1)}K`
  if (val >= 1_000) return `$${(val / 1_000).toFixed(2)}K`
  if (val >= 1) return `$${val.toFixed(2)}`
  if (val === 0) return '$0.00'
  return `$${Number(val.toFixed(4))}`
}
const distributionCenterLabel = computed(() => distribution.value[0]?.label || (currentMetric.value === 'actual_cost' ? spendLabel.value : 'Token'))
const distributionCenterValue = computed(() =>
  currentMetric.value === 'actual_cost' ? compactRingMoney(distributionTotal.value) : compactNumber(distributionTotal.value)
)
const distributionCenterSub = computed(() =>
  distribution.value[0] ? `${(distribution.value[0].share * 100).toFixed(1)}%` : ''
)
function formatDistributionMetric(val: number): string {
  return currentMetric.value === 'actual_cost' ? compactRingMoney(val) : compactNumber(val)
}
function distributionRowColor(index: number): string {
  const tone = index < 5 ? DISTRIBUTION_TONES[index] : 'muted'
  return DISTRIBUTION_SWATCH_VARS[tone]
}

const trendHasValues = computed(() => props.trendData.some(row => !tokenTrend.value ? finiteNumber(row.actual_cost) !== null : [row.input_tokens, row.output_tokens, row.cache_creation_tokens, row.cache_read_tokens].some(value => finiteNumber(value) !== null)))
const trendCacheTotals = computed(() => {
  const sum = (key: 'input_tokens' | 'cache_creation_tokens' | 'cache_read_tokens') => {
    if (!props.trendData.length) return null
    let total = 0
    for (const row of props.trendData) {
      const value = finiteNumber(row[key])
      if (value === null || value < 0) return null
      total += value
    }
    return total
  }
  return [sum('input_tokens'), sum('cache_creation_tokens'), sum('cache_read_tokens')] as const
})
const trendCacheRate = computed(() => formatCacheHitRate(...trendCacheTotals.value))
const retryDistribution = () => emit('retry', distributionKind.value === 'group' ? 'trend' : distributionKind.value)
const labelForDate = (value: string) => value.replace(/^\d{4}-/, '').replace('T', ' ').slice(0, 11)

const trendLabels = computed(() => props.trendData.map(row => labelForDate(row.date)))
const trendAriaLabel = computed(() => `${trendPage.value.title}，${props.trendData.length} 个时间段。详细数据见图表数据表。`)

const trendSeries = computed<TrendSeries[]>(() => {
  if (!props.trendData.length) return []
  if (!tokenTrend.value) {
    return [
      {
        id: 'actual_cost',
        label: spendLabel.value,
        data: props.trendData.map(row => finiteNumber(row.actual_cost) ?? 0),
        tone: 'accent',
        area: true,
      },
    ]
  }
  const cacheRates = props.trendData.map(row => cacheHitRate(row.input_tokens, row.cache_creation_tokens, row.cache_read_tokens))
  const out: TrendSeries[] = [
    {
      id: 'input_tokens',
      label: '输入',
      data: props.trendData.map(row => finiteNumber(row.input_tokens) ?? 0),
      color: 'var(--token-input)',
    },
    {
      id: 'output_tokens',
      label: '输出',
      data: props.trendData.map(row => finiteNumber(row.output_tokens) ?? 0),
      color: 'var(--token-output)',
    },
    {
      id: 'cache_creation_tokens',
      label: '缓存创建',
      data: props.trendData.map(row => finiteNumber(row.cache_creation_tokens) ?? 0),
      color: 'var(--token-creation)',
      dashed: true,
    },
    {
      id: 'cache_read_tokens',
      label: '缓存读取',
      data: props.trendData.map(row => finiteNumber(row.cache_read_tokens) ?? 0),
      color: 'var(--token-cache)',
      dashed: true,
    },
  ]
  if (cacheRates.some(rate => rate !== null)) {
    out.push({
      id: 'cache_rate',
      label: '缓存率',
      data: cacheRates.map(rate => rate ?? 0),
      color: 'var(--usage-rate-color)',
      yAxis: 'right',
      unit: '%',
    })
  }
  return out
})

const trendBarSeries = computed<MetricBarSeries[]>(() => {
  if (!tokenTrend.value) {
    return [{ key: 'actual_cost', label: spendLabel.value, tone: 'accent' }]
  }
  return [
    { key: 'input_tokens', label: '输入', color: 'var(--token-input)' },
    { key: 'output_tokens', label: '输出', color: 'var(--token-output)' },
    { key: 'cache_creation_tokens', label: '缓存创建', color: 'var(--token-creation)' },
    { key: 'cache_read_tokens', label: '缓存读取', color: 'var(--token-cache)' },
  ]
})

const trendBarItems = computed<MetricBarItem[]>(() => {
  if (!tokenTrend.value) {
    return props.trendData.map((row, index) => {
      const value = finiteNumber(row.actual_cost) ?? 0
      return {
        id: `${row.date}-${index}`,
        label: labelForDate(row.date),
        value,
        formattedValue: money(value),
        tone: 'accent' as const,
      }
    })
  }
  return props.trendData.map((row, index) => ({
    id: `${row.date}-${index}`,
    label: labelForDate(row.date),
    values: [
      finiteNumber(row.input_tokens) ?? 0,
      finiteNumber(row.output_tokens) ?? 0,
      finiteNumber(row.cache_creation_tokens) ?? 0,
      finiteNumber(row.cache_read_tokens) ?? 0,
    ],
  }))
})

const canvasRef = ref<HTMLElement | null>(null)
const canvasWidth = ref(0)
let canvasResizeObserver: ResizeObserver | null = null
function disconnectCanvasObserver() {
  canvasResizeObserver?.disconnect()
  canvasResizeObserver = null
}
watch(canvasRef, (el) => {
  disconnectCanvasObserver()
  if (!el) return
  const update = (width: number) => {
    if (Number.isFinite(width) && width > 0) canvasWidth.value = Math.round(width)
  }
  update(el.clientWidth)
  if (typeof ResizeObserver !== 'undefined') {
    canvasResizeObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width ?? el.clientWidth
      update(width)
    })
    canvasResizeObserver.observe(el)
  }
}, { immediate: true })
const targetCanvasPx = computed(() => (props.separatePanels ? 180 : 190))
const trendChartHeight = computed(() => {
  const width = canvasWidth.value
  if (!width) return props.separatePanels ? 148 : 160
  return Math.max(100, Math.min(260, Math.round((targetCanvasPx.value * 560) / width)))
})
const barChartHeight = computed(() => {
  const width = canvasWidth.value
  if (!width) return props.separatePanels ? 148 : 160
  return Math.max(120, Math.min(260, Math.round((targetCanvasPx.value * 520) / width)))
})
const canvasCssVars = computed(() => {
  const fontSize = (viewBox: number) => `${Math.min(19, Math.max(6.8, 10.5 * viewBox / (canvasWidth.value || viewBox))).toFixed(2)}px`
  return { '--trend-axis-font': fontSize(560), '--bar-axis-font': fontSize(520) }
})

// Keep the chart's data, native SVG titles and table intact. Only thin axis text.
let axisThinFrame = 0
function cancelAxisThinFrame() {
  if (axisThinFrame) {
    cancelAnimationFrame(axisThinFrame)
    axisThinFrame = 0
  }
}
function runAxisTickThinning() {
  axisThinFrame = 0
  const canvas = canvasRef.value
  if (!canvas || disposed) return
  const ticks = canvas.querySelectorAll<SVGTextElement>(
    '.ui-mbar-vsvg > g > text.ui-viz-axis[text-anchor="middle"], .ui-trend-svg > text.ui-viz-axis[text-anchor="middle"]',
  )
  if (!ticks.length) return
  // Estimate width in SVG units from font size & character count instead of calling
  // getComputedTextLength(), avoiding forced synchronous SVG layout reads on every filter switch.
  const viewBox = chartMode.value === 'line' ? 560 : 520
  const fontPx = Math.min(19, Math.max(6.8, 10.5 * viewBox / (canvasWidth.value || viewBox)))
  const bounds = Array.from(ticks, (tick, index) => {
    const x = Number(tick.getAttribute('x'))
    const text = tick.textContent?.trim() ?? ''
    const width = text.length * fontPx * 0.62
    const anchor = ticks.length === 1 ? 'middle' : index === 0 ? 'start' : index === ticks.length - 1 ? 'end' : 'middle'
    const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
    return { left, right: left + width, anchor }
  })
  let visible: number[] = []
  for (let count = ticks.length; count >= 1; count--) {
    visible = Array.from({ length: count }, (_, i) => Math.round(i * (ticks.length - 1) / Math.max(1, count - 1)))
    if (count <= 2 || visible.every((i, j) => j === 0 || bounds[i].left >= bounds[visible[j - 1]].right + 6)) break
  }
  ticks.forEach((tick, index) => {
    tick.style.visibility = visible.includes(index) ? '' : 'hidden'
    tick.style.textAnchor = bounds[index].anchor
  })
}
watch([canvasRef, canvasWidth, trendLabels, chartMode, tokenTrend], () => {
  if (!canvasRef.value) return
  if (typeof requestAnimationFrame === 'function') {
    cancelAxisThinFrame()
    axisThinFrame = requestAnimationFrame(runAxisTickThinning)
  } else {
    runAxisTickThinning()
  }
}, { flush: 'post' })

let disposed = false
onBeforeUnmount(() => { disposed = true; cancelAxisThinFrame(); breakdownSequence++; disconnectCanvasObserver() })

const breakdownOpen = ref(false)
const breakdownTarget = ref<DistributionItem | null>(null)
const breakdownParams = ref<UserBreakdownParams>({})
const breakdownItems = ref<UserBreakdownItem[]>([])
const breakdownLoading = ref(false)
const breakdownError = ref(false)
let breakdownSequence = 0
async function loadBreakdown() {
  if (!props.admin || !breakdownOpen.value) return
  const sequence = ++breakdownSequence
  breakdownLoading.value = true
  breakdownError.value = false
  breakdownItems.value = []
  try {
    const result = await getUserBreakdown(breakdownParams.value)
    if (sequence === breakdownSequence && !disposed) breakdownItems.value = result.users || []
  } catch { if (sequence === breakdownSequence && !disposed) breakdownError.value = true }
  finally { if (sequence === breakdownSequence && !disposed) breakdownLoading.value = false }
}
function openBreakdown(item: DistributionItem) {
  if (!props.admin) return
  breakdownTarget.value = item
  breakdownParams.value = { ...props.filters, start_date: props.startDate, end_date: props.endDate,
    ...(distributionKind.value === 'model' ? { model: String(item.id), model_source: modelSource.value } : distributionKind.value === 'group' ? { group_id: Number(item.id) } : { endpoint: String(item.id), endpoint_type: endpointSource.value }) }
  breakdownOpen.value = true
  void loadBreakdown()
}
watch(breakdownOpen, open => { if (!open) { breakdownSequence++; breakdownLoading.value = false } })
watch([() => props.startDate, () => props.endDate, () => props.filters, modelSource, endpointSource], () => { breakdownOpen.value = false }, { deep: true })
function inspectUser(id: number) { breakdownOpen.value = false; emit('userClick', id) }
</script>

<template>
  <div class="pearl-usage-charts" :class="{ 'separate-panels': separatePanels }" v-bind="$attrs">
    <UiCraftCard :surface="separatePanels ? 'porcelain' : undefined" :feel="separatePanels ? 'fluid' : undefined" class="usage-craft-panel trend-column">
      <PearlAnalyticsCarousel v-model="trendIndex" :pages="trendPages" label="趋势分析">
        <template #actions><div class="chart-modes" role="group" aria-label="图表样式"><button type="button" :aria-pressed="chartMode === 'line'" aria-label="折线图" @click="chartMode = 'line'"><ChartLine :size="14" /></button><button type="button" :aria-pressed="chartMode === 'bar'" aria-label="柱状图" @click="chartMode = 'bar'"><ChartColumn :size="14" /></button></div></template>
        <div v-if="loading" class="analytics-loading" role="status" aria-label="正在加载趋势"><span v-for="n in 4" :key="n" /></div>
        <div v-else-if="error" class="analytics-empty" role="alert"><strong>趋势加载失败</strong><button type="button" @click="emit('retry', 'trend')">重新加载</button></div>
        <div v-else-if="!trendHasValues" class="analytics-empty"><component :is="trendPage.icon" :size="25" :stroke-width="1.3" /><strong>暂无趋势数据</strong></div>
        <template v-else>
          <div class="chart-legend">
            <template v-if="tokenTrend">
              <div class="chart-legend-series"><span><i />输入</span><span><i class="legend-output" />输出</span><span><i class="legend-creation" />缓存创建</span><span><i class="legend-cache" />缓存读取</span><span><i class="legend-rate" />缓存率</span></div>
              <span class="trend-cache-rate">缓存率 <b>{{ trendCacheRate }}</b><UsageMetricPopover title="当前范围缓存率" :description="cacheHitRateFormula"><dl><div><dt>按输入 Token 总量加权</dt><dd>{{ trendCacheRate }}</dd></div></dl><p class="cache-rate-calculation">{{ cacheHitRateCalculation(...trendCacheTotals) }}</p></UsageMetricPopover></span>
            </template>
            <span v-else>{{ spendLabel }}</span>
          </div>
          <div ref="canvasRef" class="analytics-canvas" :style="canvasCssVars">
            <UiTrendChart
              v-if="chartMode === 'line'"
              :labels="trendLabels"
              :series="trendSeries"
              :height="trendChartHeight"
              curve="smooth"
              :show-legend="false"
              :aria-label="trendAriaLabel"
            />
            <UiMetricBarChart
              v-else
              :items="trendBarItems"
              :series="trendBarSeries"
              orientation="vertical"
              :height="barChartHeight"
              :show-legend="false"
              :show-values="false"
              :aria-label="trendAriaLabel"
            />
          </div>
          <table class="analytics-sr-only"><caption>图表数据表：{{ trendPage.title }}</caption><thead><tr><th>时间</th><template v-if="tokenTrend"><th>输入</th><th>输出</th><th>缓存创建</th><th>缓存读取</th><th>缓存率</th></template><th v-else>{{ spendLabel }}</th></tr></thead><tbody><tr v-for="(row, index) in trendData" :key="`${row.date}-${index}`"><th>{{ row.date }}</th><template v-if="tokenTrend"><td>{{ row.input_tokens }}</td><td>{{ row.output_tokens }}</td><td>{{ row.cache_creation_tokens }}</td><td>{{ row.cache_read_tokens }}</td><td>{{ formatCacheHitRate(row.input_tokens, row.cache_creation_tokens, row.cache_read_tokens) }}</td></template><td v-else>{{ money(row.actual_cost) }}</td></tr></tbody></table>
        </template>
      </PearlAnalyticsCarousel>
    </UiCraftCard>
    <UiCraftCard :surface="separatePanels ? 'porcelain' : undefined" :feel="separatePanels ? 'fluid' : undefined" class="usage-craft-panel distribution-column">
      <PearlAnalyticsCarousel v-model="distributionIndex" :pages="distributionPages" label="分布分析">
        <template #actions>
          <div v-if="showCosts" class="chart-modes metric-modes" role="group" aria-label="分布指标">
            <button type="button" :aria-label="spendLabel" :title="spendLabel" :aria-pressed="currentMetric === 'actual_cost'" @click="currentMetric = 'actual_cost'">
              <span class="spend-label">{{ spendLabel }}</span>
              <span class="spend-label-short">{{ admin ? t('usage.userSpendShort') : spendLabel }}</span>
            </button>
            <button type="button" :aria-pressed="currentMetric === 'tokens'" @click="currentMetric = 'tokens'">Token</button>
          </div>
        </template>
        <div v-if="admin && showSources && distributionKind !== 'group'" class="distribution-source">
          <template v-if="distributionKind === 'model'"><button v-for="option in [{ id: 'requested', label: '请求模型' }, { id: 'upstream', label: '上游模型' }, { id: 'mapping', label: '映射模型' }]" :key="option.id" type="button" :aria-pressed="modelSource === option.id" @click="modelSource = option.id as ModelSource">{{ option.label }}</button></template>
          <template v-else-if="distributionKind === 'endpoint'"><button v-for="option in [{ id: 'inbound', label: '请求入口' }, { id: 'upstream', label: '上游端点' }, { id: 'path', label: '请求路径' }]" :key="option.id" type="button" :aria-pressed="endpointSource === option.id" @click="endpointSource = option.id as EndpointSource">{{ option.label }}</button></template>
        </div>
        <div v-if="currentLoading" class="analytics-loading" role="status" aria-label="正在加载分布"><span v-for="n in 4" :key="n" /></div>
        <div v-else-if="currentError" class="analytics-empty" role="alert"><strong>分布加载失败</strong><button type="button" @click="retryDistribution">重新加载</button></div>
        <div v-else-if="!distribution.length" class="analytics-empty"><component :is="distributionPages[distributionIndex].icon" :size="25" :stroke-width="1.3" /><strong>暂无分布数据</strong></div>
        <div v-else class="distribution-stage" :class="{ 'with-source': admin && showSources && distributionKind !== 'group' }">
          <div v-if="distributionRingSlices.length" class="distribution-ring-pane">
            <UiKineticRing
              :slices="distributionRingSlices"
              :center-label="distributionCenterLabel"
              :center-value="distributionCenterValue"
              :center-sub="distributionCenterSub"
              :format-value="formatDistributionMetric"
              feel="fluid"
            />
          </div>
          <div class="distribution-list" tabindex="0" aria-label="分布排行">
            <div v-for="(item, index) in distribution" :key="`${distributionKind}-${item.id}`" class="distribution-row" :style="{ '--row-color': distributionRowColor(index) }">
              <button type="button" class="distribution-toggle" :aria-expanded="expandedId === item.id"
                @click="expandedId = expandedId === item.id ? null : item.id">
                <span class="distribution-row-copy">
                  <span class="distribution-dot" aria-hidden="true" />
                  <span class="distribution-rank">{{ String(index + 1).padStart(2, '0') }}</span>
                  <span class="distribution-label" :title="item.label">{{ item.label }}</span>
                  <span class="distribution-amount" :title="distributionTitle(item)">{{ currentMetric === 'actual_cost' ? money(item.value) : compactNumber(item.value ?? NaN) }}</span>
                  <span class="distribution-share">{{ (item.share * 100).toFixed(1) }}%</span>
                  <ChevronDown :size="14" aria-hidden="true" />
                </span>
                <span class="distribution-rail" aria-hidden="true"><span :style="{ width: `${item.share * 100}%` }" /></span>
              </button>
              <div v-if="expandedId === item.id" class="distribution-details">
                <strong>{{ item.label }}</strong>
                <span>{{ distributionTitle(item) }}</span>
                <button v-if="admin" type="button" @click="openBreakdown(item)">查看用户明细</button>
              </div>
            </div>
          </div>
        </div>
      </PearlAnalyticsCarousel>
    </UiCraftCard>
  </div>
  <DialogRoot v-if="admin" v-model:open="breakdownOpen"><DialogPortal><DialogOverlay class="pearl-analytics-overlay" /><DialogContent class="pearl-analytics-dialog"><header><div><DialogTitle>用户用量明细</DialogTitle><DialogDescription>{{ breakdownTarget?.label }} · {{ startDate }} — {{ endDate }}</DialogDescription></div><DialogClose aria-label="关闭用户用量明细"><X :size="18" /></DialogClose></header><div class="pearl-breakdown-content"><div v-if="breakdownLoading" class="analytics-empty" role="status">正在加载用户明细…</div><div v-else-if="breakdownError" class="analytics-empty" role="alert"><strong>用户明细加载失败</strong><button type="button" @click="loadBreakdown">重新加载</button></div><div v-else-if="!breakdownItems.length" class="analytics-empty">该范围暂无用户明细</div><div v-else class="pearl-breakdown-table"><table><thead><tr><th>用户</th><th>请求</th><th>Token</th><template v-if="showCosts"><th>{{ spendLabel }}</th><th>{{ t('usage.accountCost') }}</th></template></tr></thead><tbody><tr v-for="item in breakdownItems" :key="item.user_id"><td><button type="button" @click="inspectUser(item.user_id)">{{ item.email || `#${item.user_id}` }}</button></td><td>{{ compactNumber(item.requests) }}</td><td>{{ compactNumber(item.total_tokens) }}</td><template v-if="showCosts"><td>{{ money(item.actual_cost) }}</td><td>{{ money(item.account_cost) }}</td></template></tr></tbody></table></div></div></DialogContent></DialogPortal></DialogRoot>
</template>

<style scoped>
.chart-legend .legend-rate{background:var(--usage-rate-color,#b53e65);width:12px;height:2px;border-radius:1px}.dark .chart-legend .legend-rate{background:var(--usage-rate-color,#f3a6b6)}
.pearl-usage-charts{--token-input:#2c745c;--token-output:#7c5b9f;--token-cache:#267582;--token-creation:#ad7738;--usage-rate-color:#b53e65;--analytics-footer-height:24px;container:usage-charts / inline-size;display:grid;grid-template-columns:minmax(0,42fr) minmax(0,58fr);gap:0;padding:0;min-width:0;color:var(--text)}.dark .pearl-usage-charts{--token-input:#9adabd;--token-output:#d0b8ee;--token-cache:#91dce4;--token-creation:#ecc38e;--usage-rate-color:#f3a6b6}.usage-craft-panel{min-width:0}.pearl-usage-charts:not(.separate-panels)>.usage-craft-panel{padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important}.pearl-usage-charts:not(.separate-panels)>.usage-craft-panel::before,.pearl-usage-charts:not(.separate-panels)>.usage-craft-panel::after{display:none!important}.pearl-usage-charts:not(.separate-panels)>.usage-craft-panel :deep(.ui-craft-card-inner){border:0;border-radius:0;background:transparent;box-shadow:none}.pearl-usage-charts:not(.separate-panels)>.distribution-column{border-left:1px solid var(--pearl-divider,var(--border))!important}.usage-craft-panel :deep(.analytics-carousel){padding:14px 20px 10px;border:0;border-radius:inherit;background:transparent;box-shadow:none}.chart-modes{display:flex;align-items:center;gap:2px;padding:2px;background:transparent;border:0;border-radius:var(--radius-control,8px);box-shadow:none}.chart-modes button{display:grid;place-items:center;width:28px;height:26px;background:transparent;border:1px solid transparent;border-radius:var(--radius-control-inner,7px);color:var(--muted);padding:0;font-size:12px;font-weight:450}.chart-modes button:hover{color:var(--text)}.chart-modes button[aria-pressed=true]{background:var(--ui-btn-bg,var(--surface));border-color:var(--ui-btn-border,var(--border));color:var(--text);font-weight:500;box-shadow:var(--ui-btn-shadow,none)}.metric-modes button{width:auto;padding-inline:8px}.chart-legend{display:flex;align-items:center;flex:none;flex-wrap:wrap;min-height:26px;gap:4px 12px;font-size:10.8px;color:var(--muted)}.chart-legend>span{display:flex;align-items:center;gap:5px;white-space:nowrap}.chart-legend i{height:5px;width:5px;border-radius:50%;background:var(--token-input)}.chart-legend .legend-output{background:var(--token-output)}.chart-legend .legend-creation{background:var(--token-creation)}.chart-legend .legend-cache{background:var(--token-cache)}.analytics-canvas{position:relative;flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;padding-bottom:4px}.analytics-canvas :deep(.ui-trend),.analytics-canvas :deep(.ui-mbar){width:100%;max-height:100%}.analytics-canvas :deep(.ui-trend-svg),.analytics-canvas :deep(.ui-mbar-vsvg){display:block;width:100%;height:auto;max-height:100%;overflow:visible}.analytics-canvas :deep(.ui-viz-grid){vector-effect:non-scaling-stroke}.analytics-canvas :deep(.ui-trend-svg .ui-viz-axis){font-size:var(--trend-axis-font,10.5px)}.analytics-canvas :deep(.ui-mbar-vsvg .ui-viz-axis){font-size:var(--bar-axis-font,10.5px)}.analytics-canvas :deep(.ui-trend-svg>.ui-viz-axis:first-of-type:not(:last-of-type)){text-anchor:start}.analytics-canvas :deep(.ui-trend-svg>.ui-viz-axis:last-of-type:not(:first-of-type)){text-anchor:end}.analytics-empty{min-height:160px;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;color:var(--muted);font-size:12px}.analytics-empty>svg{opacity:.65}.analytics-empty strong{font-size:12.5px;font-weight:500;color:var(--text)}.analytics-empty>span{font-size:12.5px}.analytics-empty button{padding:6px 11px;border:1px solid var(--border);border-radius:7px;color:var(--text);background:var(--surface)}.analytics-loading{display:grid;gap:19px;padding:22px 4px}.analytics-loading span{height:18px;border-radius:5px;background:var(--surface-soft);animation:usage-shimmer 1.1s ease-in-out infinite alternate}.analytics-loading span:nth-child(2){width:80%}.analytics-loading span:nth-child(3){width:90%}.distribution-source{display:flex;align-items:center;gap:4px;height:30px;margin-bottom:5px;font-size:12.5px;color:var(--muted)}.distribution-source button{padding:4px 8px;border:0;border-radius:var(--radius-control-inner,5px);background:transparent;color:var(--muted);font-size:12.5px;white-space:nowrap}.distribution-source button[aria-pressed=true]{color:var(--accent);background:var(--accent-soft)}.distribution-stage{display:flex;align-items:center;gap:18px;height:var(--analytics-content-height,224px);min-width:0}.distribution-stage.with-source{height:calc(var(--analytics-content-height,224px) - 34px)}.distribution-ring-pane{flex:none;display:flex;align-items:center;justify-content:center}.distribution-ring-pane :deep(.ui-kring){gap:0}.distribution-ring-pane :deep(.ui-kring-visual){width:136px;height:136px}.distribution-ring-pane :deep(.ui-kring-center){padding:16px 14px;gap:2px}.distribution-ring-pane :deep(.ui-kring-center>span:first-of-type){display:block;font-size:9.5px;line-height:1.25;max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.distribution-ring-pane :deep(.ui-kring-center-val){font-size:.94rem;line-height:1.2;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums;margin-top:0}.distribution-ring-pane :deep(.ui-kring-center>span:last-of-type:not(:first-of-type)){display:block;font-size:10px;line-height:1.2;max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:0}.distribution-ring-pane :deep(.ui-kring-legend){display:none}.distribution-list{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;gap:0;padding:2px 4px 10px 2px;overflow:auto;scrollbar-width:thin}.distribution-row{min-width:0}.distribution-row-copy{display:flex;align-items:center;gap:7px;font-size:12px;line-height:1.4;min-width:0}.distribution-dot{width:6px;height:6px;border-radius:999px;flex:none;background:var(--row-color,var(--accent))}.distribution-rank{color:var(--muted);font-family:var(--font-mono,monospace);font-size:11px;min-width:16px;font-variant-numeric:tabular-nums}.distribution-label{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:left;padding:0;border:0;background:none;color:var(--text);font:inherit}
.distribution-toggle{display:block;width:100%;min-height:36px;padding:6px 4px;border:0;border-radius:6px;color:var(--text);background:none;cursor:pointer}
.distribution-toggle:hover,.distribution-toggle[aria-expanded=true]{background:var(--surface-soft)}
.distribution-toggle:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.distribution-toggle svg{flex:none;color:var(--muted)}
.distribution-toggle[aria-expanded=true] svg{transform:rotate(180deg)}
.distribution-details{display:grid;gap:4px;padding:6px 10px 10px;overflow-wrap:anywhere;font-size:12px;color:var(--muted);background:var(--surface-soft)}
.distribution-details strong{color:var(--text)}
.distribution-details button{justify-self:start;min-height:32px;color:var(--accent)}
@media(pointer:coarse){.distribution-toggle{min-height:44px}}
.distribution-amount{font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12px}.distribution-share{min-width:40px;text-align:right;color:var(--muted);font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums;font-size:11.5px}.distribution-rail{display:block;height:2px;margin:4px 0 0 29px;background:color-mix(in srgb,var(--border) 68%,transparent);border-radius:999px;overflow:hidden}.distribution-rail>span{display:block;height:100%;border-radius:inherit;background:var(--row-color,var(--accent));opacity:.85;transition:width .32s cubic-bezier(.22,1,.36,1)}.analytics-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
@keyframes usage-shimmer{to{opacity:.4}}
.trend-column :deep(.carousel-slide){display:flex;flex-direction:column}
.chart-legend-series{display:flex;align-items:center;flex-wrap:wrap;gap:5px 12px;min-width:0}.chart-legend-series>span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.chart-legend .trend-cache-rate{margin-left:auto;gap:5px;font-size:12.5px}.trend-cache-rate b{color:var(--token-cache);font-weight:560;font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums}.cache-rate-calculation{font-size:12.5px;color:var(--muted);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.spend-label-short{display:none}
@container analytics-carousel (max-width:360px){.distribution-ring-pane{display:none}}
@container analytics-carousel (max-width:280px){.metric-modes button{padding-inline:4px}.spend-label{display:none}.spend-label-short{display:inline}}
@container pearl-usage (max-width:850px){.pearl-usage-charts{grid-template-columns:minmax(0,1fr)}.pearl-usage-charts:not(.separate-panels)>.distribution-column{border-left:0;border-top:1px solid var(--pearl-divider,var(--border))}}
@media(max-width:1050px){.pearl-usage-charts{grid-template-columns:minmax(0,1fr)}.pearl-usage-charts:not(.separate-panels)>.distribution-column{border-left:0;border-top:1px solid var(--pearl-divider,var(--border))}}
@media(max-width:500px){.pearl-usage-charts:not(.separate-panels){padding:0}.usage-craft-panel :deep(.analytics-carousel){padding-inline:16px}.distribution-ring-pane{display:none}.distribution-rank{display:none}.distribution-rail{margin-left:13px}.distribution-share{min-width:35px}.distribution-row-copy{gap:6px}.chart-legend>span{gap:3px}}
@media(prefers-reduced-motion:reduce){.distribution-rail>span,.analytics-loading span{animation:none;transition:none}}
.pearl-usage-charts.separate-panels{--analytics-content-height:214px;--analytics-footer-height:24px;gap:var(--section-gap,14px);padding:0}
.pearl-usage-charts.separate-panels .usage-craft-panel :deep(.analytics-carousel){padding:14px 18px 8px}
</style>

<style>
.pearl-analytics-overlay{position:fixed;inset:0;z-index:180;background:#142b3a66}.pearl-analytics-dialog{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:181;width:min(760px,calc(100vw - 28px));max-height:calc(100dvh - 48px);border:1px solid var(--border);border-radius:var(--radius-overlay,18px);background:var(--surface);color:var(--text);box-shadow:0 24px 80px #142b3a30;overflow:hidden}.pearl-analytics-dialog>header{display:flex;align-items:flex-start;gap:20px;justify-content:space-between;padding:22px;border-bottom:1px solid var(--border)}.pearl-analytics-dialog>header>div{min-width:0}.pearl-analytics-dialog h2{font-size:18px;font-weight:550}.pearl-analytics-dialog header p{font-size:12px;color:var(--muted);margin-top:8px;overflow-wrap:anywhere}.pearl-analytics-dialog header>button{display:grid;place-items:center;flex:none;width:28px;height:28px;border:0;border-radius:7px;background:var(--surface-soft);color:var(--muted)}.pearl-breakdown-content{padding:20px;max-height:calc(100dvh - 190px);overflow:auto}.pearl-breakdown-table{overflow:auto}.pearl-breakdown-table table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums}.pearl-breakdown-table th,.pearl-breakdown-table td{padding:11px 13px;text-align:right;border-bottom:1px solid var(--border)}.pearl-breakdown-table th{font-weight:450;color:var(--muted)}.pearl-breakdown-table th:first-child,.pearl-breakdown-table td:first-child{text-align:left}.pearl-breakdown-table button{padding:0;background:none;border:0;color:var(--accent)}
</style>
