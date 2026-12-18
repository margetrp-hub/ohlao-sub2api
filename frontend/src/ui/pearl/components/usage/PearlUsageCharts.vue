<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Chart from 'chart.js/auto'
import type { ChartConfiguration } from 'chart.js'
import { ChartColumn, ChartLine, ChartNoAxesCombined, Layers, Network, Shapes, X } from '@lucide/vue'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { getUserBreakdown, type UserBreakdownParams } from '@/api/admin/dashboard'
import type { EndpointStat, GroupStat, ModelStat, TrendDataPoint, UserBreakdownItem } from '@/types'
import PearlAnalyticsCarousel from './PearlAnalyticsCarousel.vue'
import UsageMetricPopover from './UsageMetricPopover.vue'
import { cacheHitRate, cacheHitRateCalculation, cacheHitRateFormula, compactNumber, finiteNumber, formatCacheHitRate, money } from './usageAnalytics'
import { createAreaAuraGradient, createLineStrokeGradient, createPillarGradient, createTrendAtmospherePlugin, getPearlChartPalette, safeColorAlpha } from '@/ui/pearl/lib/chartCraft'
import PearlLiveBars from '@/ui/pearl/components/primitives/PearlLiveBars.vue'

defineOptions({ inheritAttrs: false })

type ModelSource = 'requested' | 'upstream' | 'mapping'
type EndpointSource = 'inbound' | 'upstream' | 'path'
type Metric = 'tokens' | 'actual_cost'
type DistributionKind = 'model' | 'group' | 'endpoint'
type DistributionItem = { id: string | number; label: string; value: number | null; requests: number; cost: number | null; accountCost: number | null; share: number }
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
const canvas = ref<HTMLCanvasElement | null>(null)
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
const exactInteger = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 })
const labelForDate = (value: string) => value.replace(/^\d{4}-/, '').replace('T', ' ').slice(0, 11)

let chart: Chart<'line' | 'bar', (number | null)[], string> | null = null
let revealAnimation: Animation | null = null
let renderVersion = 0
let paletteFrame = 0
let active = false
let disposed = false
let observer: MutationObserver | null = null
let motionQuery: MediaQueryList | null = null
const reducedMotion = ref(false)
const legendVars = ref<Record<string, string>>({})
function destroyChart() { revealAnimation?.cancel(); revealAnimation = null; chart?.stop(); chart?.destroy(); chart = null }
async function renderChart(animate = true) {
  const version = ++renderVersion
  await nextTick()
  if (!active || disposed || version !== renderVersion) return
  if (!canvas.value || props.loading || props.error || !trendHasValues.value) { destroyChart(); return }
  // Read palette before touching the canvas. Destroying it first invalidates its
  // layout and makes this style read synchronously lay out the whole usage page.
  const rootStyle = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string) => rootStyle.getPropertyValue(name).trim() || fallback
  const dark = document.documentElement.dataset.theme === 'dark'
  const fontSans = token('--font-sans', 'sans-serif')
  const accent = token('--accent', '#3c7a96')
  const text = token('--text', '#26363d')
  const muted = token('--muted', '#75858a')
  const border = token('--material-border', token('--border', dark ? '#28344b' : '#dce6eb'))
  const surface = token('--material-surface', token('--surface', dark ? '#121826' : '#ffffff'))
  const paletteColors = getPearlChartPalette(dark)
  const rateColor = paletteColors[Math.min(8, paletteColors.length - 1)] || (dark ? '#f3a6b6' : '#b53e65')
  legendVars.value = {
    '--token-input': paletteColors[3] || (dark ? '#9adabd' : '#2c745c'),
    '--token-output': paletteColors[2] || (dark ? '#d0b8ee' : '#7c5b9f'),
    '--token-creation': paletteColors[7] || (dark ? '#ecc38e' : '#ad7738'),
    '--token-cache': paletteColors[1] || (dark ? '#91dce4' : '#267582'),
    '--token-rate': rateColor,
  }
  const tokens = tokenTrend.value
  const bars = chartMode.value === 'bar'
  const singleCurve = !tokens && !bars
  const reusable = chart?.canvas === canvas.value && 'type' in chart.config && chart.config.type === (bars ? 'bar' : 'line')
  const shouldReveal = animate && !reducedMotion.value && !bars && !reusable
  const series: { key: keyof TrendDataPoint; label: string; color: string; dashed?: boolean }[] = tokens
    ? [
        { key: 'input_tokens', label: '输入', color: paletteColors[3] || '#2c745c' },
        { key: 'output_tokens', label: '输出', color: paletteColors[2] || '#7c5b9f' },
        { key: 'cache_creation_tokens', label: '缓存创建', color: paletteColors[7] || '#ad7738', dashed: true },
        { key: 'cache_read_tokens', label: '缓存读取', color: paletteColors[1] || '#267582', dashed: true }
      ]
    : [{ key: 'actual_cost', label: spendLabel.value, color: accent }]
  const tooltipBg = safeColorAlpha(surface, dark ? 0.92 : 0.96, dark ? 'rgba(18, 24, 38, 0.94)' : 'rgba(255, 255, 255, 0.96)')
  const gridLineColor = safeColorAlpha(border, dark ? 0.34 : 0.52, dark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.08)')
  const config: ChartConfiguration<'line' | 'bar', (number | null)[], string> = {
    type: bars ? 'bar' : 'line',
    data: { labels: props.trendData.map(row => labelForDate(row.date)), datasets: [...series.map(item => ({
      label: item.label, data: props.trendData.map(row => finiteNumber(row[item.key])),
      borderColor: singleCurve
        ? (ctx: any) => createLineStrokeGradient(ctx.chart?.ctx, ctx.chart?.chartArea, item.color, dark)
        : item.color,
      backgroundColor: bars
        ? (ctx: any) => createPillarGradient(ctx.chart?.ctx, ctx.chart?.chartArea, item.color, dark ? 0.92 : 0.88, dark ? 0.24 : 0.16)
        : !tokens
          ? (ctx: any) => createAreaAuraGradient(ctx.chart?.ctx, ctx.chart?.chartArea, item.color, dark)
          : safeColorAlpha(item.color, 0.1, 'rgba(56, 163, 255, 0.1)'),
      borderWidth: bars ? 0 : 2.5,
      borderDash: !bars && item.dashed ? [4, 4] : [],
      borderCapStyle: 'round' as const,
      borderJoinStyle: 'round' as const,
      borderRadius: bars ? { topLeft: 999, topRight: 999, bottomLeft: 4, bottomRight: 4 } : 0,
      borderSkipped: false,
      maxBarThickness: tokens ? 15 : 26,
      cubicInterpolationMode: !bars ? ('monotone' as const) : undefined,
      tension: .36,
      pointRadius: props.trendData.length === 1 ? 4 : 0,
      pointHoverRadius: 5.5,
      pointHoverBorderWidth: 2.5,
      pointHitRadius: 18,
      pointBackgroundColor: item.color, pointBorderColor: surface, pointBorderWidth: 2, fill: !tokens && !bars, spanGaps: false
    })), ...(tokens ? [{
      type: 'line' as const, label: '缓存率', yAxisID: 'cacheRate', order: -1,
      data: props.trendData.map(row => cacheHitRate(row.input_tokens, row.cache_creation_tokens, row.cache_read_tokens)),
      borderColor: rateColor, backgroundColor: rateColor, borderWidth: 2.5,
      borderCapStyle: 'round' as const,
      borderJoinStyle: 'round' as const,
      cubicInterpolationMode: 'monotone' as const,
      tension: .36, pointRadius: props.trendData.length === 1 ? 4 : 0, pointHoverRadius: 5.5, pointHoverBorderWidth: 2.5, pointHitRadius: 18,
      pointBackgroundColor: rateColor, pointBorderColor: surface, pointBorderWidth: 2,
      fill: false, spanGaps: false,
    }] : [])] },
    plugins: !bars ? [createTrendAtmospherePlugin({ accentColor: accent, surfaceColor: surface, dark, showAnchors: singleCurve })] : [],
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: bars && animate && !reducedMotion.value ? { duration: 560, easing: 'easeOutQuart' } : false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 10, right: 10 } },
      plugins: { legend: { display: false }, tooltip: {
        backgroundColor: tooltipBg, titleColor: text, bodyColor: muted, borderColor: border, borderWidth: 1,
        padding: 12, cornerRadius: 12, boxPadding: 5, displayColors: tokens,
        callbacks: {
          title: items => props.trendData[items[0]?.dataIndex]?.date || '',
          label: context => `${context.dataset.label}  ${context.dataset.yAxisID === 'cacheRate' ? context.parsed.y == null ? '—' : `${context.parsed.y.toLocaleString('en-US', { maximumFractionDigits: 1 })}%` : tokens ? exactInteger(context.parsed.y ?? 0) : money(context.parsed.y)}`
        }
      } },
      scales: {
        x: { border: { display: false }, grid: { display: false }, ticks: { color: muted, maxRotation: 0, maxTicksLimit: 5, autoSkipPadding: 18, font: { size: 11, family: fontSans }, padding: 8 } },
        y: { beginAtZero: true, border: { display: false, dash: [3, 4] }, grid: { color: gridLineColor, drawTicks: false }, ticks: { color: muted, maxTicksLimit: 4, padding: 8, font: { size: 11, family: fontSans }, callback: value => tokens ? compactNumber(Number(value)) : `$${Number(value).toLocaleString('en-US', { maximumFractionDigits: 4 })}` } },
        ...(tokens ? { cacheRate: { type: 'linear' as const, position: 'right' as const, min: 0, max: 100, border: { display: false }, grid: { drawOnChartArea: false, drawTicks: false }, ticks: { color: rateColor, stepSize: 50, padding: 5, font: { size: 11, family: fontSans }, callback: (value: string | number) => `${value}%` } } } : {})
      }
    }
  }
  if (reusable && chart) {
    // Theme/data refresh preserves the canvas, measured size and hit targets.
    // Only deliberate chart-mode changes need a new renderer and entrance.
    chart.stop()
    chart.data = config.data
    chart.options = config.options ?? {}
    chart.update('none')
  } else {
    destroyChart()
    chart = new Chart(canvas.value, config)
  }
  if (shouldReveal && typeof canvas.value.animate === 'function') {
    // Reveal the already drawn chart. Redrawing all labels/scales every frame
    // forced style resolution alongside table and number updates.
    const animation = canvas.value.animate([
      { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' },
    ], { duration: 1100, easing: 'cubic-bezier(.25,.5,.25,1)' })
    revealAnimation = animation
    void animation.finished.catch(() => {}).then(() => { if (revealAnimation === animation) revealAnimation = null })
  }
}
function updateMotion() { reducedMotion.value = motionQuery?.matches ?? false; void renderChart(false) }
function refreshPalette() {
  if (!active || disposed) return
  cancelAnimationFrame(paletteFrame)
  // MutationObserver runs inside the theme click's microtasks. Even reading a
  // root custom property there forces layout of container-query descendants.
  // Let the new palette paint first, and coalesce rapid reversals into one draw.
  paletteFrame = requestAnimationFrame(() => {
    paletteFrame = requestAnimationFrame(() => { paletteFrame = 0; void renderChart(false) })
  })
}
function pause() { active = false; renderVersion++; cancelAnimationFrame(paletteFrame); paletteFrame = 0; destroyChart() }
watch([() => props.trendData, () => props.loading, () => props.error, trendIndex, tokenTrend, chartMode, spendLabel], () => { void renderChart() })
onMounted(() => {
  active = true
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion.value = motionQuery.matches
  motionQuery.addEventListener('change', updateMotion)
  observer = new MutationObserver(refreshPalette)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette', 'data-theme', 'data-font-scale', 'data-pearl-appearance-motion'] })
  void renderChart()
})
onActivated(() => { if (!active) { active = true; void renderChart(false) } })
onDeactivated(pause)
onBeforeUnmount(() => { disposed = true; pause(); observer?.disconnect(); motionQuery?.removeEventListener('change', updateMotion); breakdownSequence++ })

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
  <div class="pearl-usage-charts" :class="{ 'separate-panels': separatePanels }" :style="legendVars" v-bind="$attrs">
    <PearlAnalyticsCarousel v-model="trendIndex" :pages="trendPages" label="趋势分析" class="trend-column">
      <template #actions><div class="chart-modes" role="group" aria-label="图表样式"><button type="button" :aria-pressed="chartMode === 'line'" aria-label="折线图" @click="chartMode = 'line'"><ChartLine :size="14" /></button><button type="button" :aria-pressed="chartMode === 'bar'" aria-label="柱状图" @click="chartMode = 'bar'"><ChartColumn :size="14" /></button></div></template>
      <div v-if="loading" class="analytics-loading" role="status" aria-label="正在加载趋势"><span v-for="n in 4" :key="n" /></div>
      <div v-else-if="error" class="analytics-empty" role="alert"><strong>趋势加载失败</strong><button type="button" @click="emit('retry', 'trend')">重新加载</button></div>
      <div v-else-if="!trendHasValues" class="analytics-empty"><component :is="trendPage.icon" :size="25" :stroke-width="1.3" /><strong>暂无趋势数据</strong><span>调整日期或筛选条件后查看</span></div>
      <template v-else>
        <div class="chart-legend">
          <PearlLiveBars :bars="5" speed="normal" />
          <template v-if="tokenTrend">
            <div class="chart-legend-series"><span><i />输入</span><span><i class="legend-output" />输出</span><span><i class="legend-creation" />缓存创建</span><span><i class="legend-cache" />缓存读取</span><span><i class="legend-rate" />缓存率</span></div>
            <span class="trend-cache-rate">缓存率 <b>{{ trendCacheRate }}</b><UsageMetricPopover title="当前范围缓存率" :description="cacheHitRateFormula"><dl><div><dt>按输入 Token 总量加权</dt><dd>{{ trendCacheRate }}</dd></div></dl><p class="cache-rate-calculation">{{ cacheHitRateCalculation(...trendCacheTotals) }}</p></UsageMetricPopover></span>
          </template>
          <span v-else>{{ spendLabel }}</span>
        </div>
        <div class="analytics-canvas"><canvas ref="canvas" role="img" :aria-label="`${trendPage.title}，${trendData.length} 个时间段。详细数据见图表数据表。`" /></div>
        <table class="analytics-sr-only"><caption>图表数据表：{{ trendPage.title }}</caption><thead><tr><th>时间</th><template v-if="tokenTrend"><th>输入</th><th>输出</th><th>缓存创建</th><th>缓存读取</th><th>缓存率</th></template><th v-else>{{ spendLabel }}</th></tr></thead><tbody><tr v-for="(row, index) in trendData" :key="`${row.date}-${index}`"><th>{{ row.date }}</th><template v-if="tokenTrend"><td>{{ row.input_tokens }}</td><td>{{ row.output_tokens }}</td><td>{{ row.cache_creation_tokens }}</td><td>{{ row.cache_read_tokens }}</td><td>{{ formatCacheHitRate(row.input_tokens, row.cache_creation_tokens, row.cache_read_tokens) }}</td></template><td v-else>{{ money(row.actual_cost) }}</td></tr></tbody></table>
      </template>
    </PearlAnalyticsCarousel>
    <PearlAnalyticsCarousel v-model="distributionIndex" :pages="distributionPages" label="分布分析" class="distribution-column">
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
      <div v-else-if="!distribution.length" class="analytics-empty"><component :is="distributionPages[distributionIndex].icon" :size="25" :stroke-width="1.3" /><strong>暂无分布数据</strong><span>当前筛选范围没有记录</span></div>
      <div v-else class="distribution-list" :class="{ 'with-source': admin && showSources && distributionKind !== 'group' }" tabindex="0" aria-label="分布排行">
        <div v-for="(item, index) in distribution" :key="`${distributionKind}-${item.id}`" class="distribution-row" :style="{ '--row-order': Math.min(index, 8) }">
          <div class="distribution-row-copy">
            <span class="distribution-rank">{{ String(index + 1).padStart(2, '0') }}</span>
            <button v-if="admin" type="button" class="distribution-label" :title="item.label" @click="openBreakdown(item)">{{ item.label }}</button>
            <span v-else class="distribution-label" :title="item.label">{{ item.label }}</span>
            <span class="distribution-amount" :title="distributionTitle(item)">{{ currentMetric === 'actual_cost' ? money(item.value) : compactNumber(item.value ?? NaN) }}</span>
            <span class="distribution-share">{{ (item.share * 100).toFixed(1) }}%</span>
          </div>
          <div class="distribution-track" aria-hidden="true"><span :style="{ width: `${item.share * 100}%` }" /></div>
        </div>
      </div>
    </PearlAnalyticsCarousel>
  </div>
  <DialogRoot v-if="admin" v-model:open="breakdownOpen"><DialogPortal><DialogOverlay class="pearl-analytics-overlay" /><DialogContent class="pearl-analytics-dialog"><header><div><DialogTitle>用户用量明细</DialogTitle><DialogDescription>{{ breakdownTarget?.label }} · {{ startDate }} — {{ endDate }}</DialogDescription></div><DialogClose aria-label="关闭用户用量明细"><X :size="18" /></DialogClose></header><div class="pearl-breakdown-content"><div v-if="breakdownLoading" class="analytics-empty" role="status">正在加载用户明细…</div><div v-else-if="breakdownError" class="analytics-empty" role="alert"><strong>用户明细加载失败</strong><button type="button" @click="loadBreakdown">重新加载</button></div><div v-else-if="!breakdownItems.length" class="analytics-empty">该范围暂无用户明细</div><div v-else class="pearl-breakdown-table"><table><thead><tr><th>用户</th><th>请求</th><th>Token</th><template v-if="showCosts"><th>{{ spendLabel }}</th><th>{{ t('usage.accountCost') }}</th></template></tr></thead><tbody><tr v-for="item in breakdownItems" :key="item.user_id"><td><button type="button" @click="inspectUser(item.user_id)">{{ item.email || `#${item.user_id}` }}</button></td><td>{{ compactNumber(item.requests) }}</td><td>{{ compactNumber(item.total_tokens) }}</td><template v-if="showCosts"><td>{{ money(item.actual_cost) }}</td><td>{{ money(item.account_cost) }}</td></template></tr></tbody></table></div></div></DialogContent></DialogPortal></DialogRoot>
</template>

<style scoped>
.chart-legend .legend-rate{background:var(--token-rate,#b53e65);width:12px;height:2px;border-radius:1px}.dark .chart-legend .legend-rate{background:var(--token-rate,#f3a6b6)}
.pearl-usage-charts{--token-input:#2c745c;--token-output:#7c5b9f;--token-cache:#267582;--token-creation:#ad7738;--analytics-footer-height:32px;container:usage-charts / inline-size;display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;padding:12px 24px 10px;min-width:0;color:var(--text)}.dark .pearl-usage-charts{--token-input:#9adabd;--token-output:#d0b8ee;--token-cache:#91dce4;--token-creation:#ecc38e}.chart-modes{display:flex;align-items:center;gap:2px;padding:2px;background:var(--surface-soft);border:1px solid var(--border);border-radius:8px;box-shadow:inset 0 1px 2px color-mix(in srgb,var(--accent) 4%,transparent)}.chart-modes button{display:grid;place-items:center;width:28px;height:25px;background:none;border:0;border-radius:5px;color:var(--muted);padding:0;font-size:12.5px}.chart-modes button[aria-pressed=true]{background:var(--surface);color:var(--accent);box-shadow:inset 0 1px 0 var(--glass-highlight),0 1px 4px color-mix(in srgb,var(--accent) 8%,transparent)}.metric-modes button{width:auto;padding-inline:8px}.chart-legend{display:flex;align-items:center;flex:none;flex-wrap:wrap;min-height:26px;gap:4px 12px;font-size:10.8px;color:var(--muted)}.chart-legend>span{display:flex;align-items:center;gap:5px;white-space:nowrap}.chart-legend i{height:5px;width:5px;border-radius:50%;background:var(--token-input)}.chart-legend .legend-output{background:var(--token-output)}.chart-legend .legend-creation{background:var(--token-creation)}.chart-legend .legend-cache{background:var(--token-cache)}.analytics-canvas{position:relative;height:0;flex:1;min-width:0;min-height:0}.analytics-canvas canvas{width:100%!important;height:100%!important}.analytics-empty{min-height:160px;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;color:var(--muted);font-size:12px}.analytics-empty>svg{opacity:.65}.analytics-empty strong{font-size:12.5px;font-weight:500;color:var(--text)}.analytics-empty>span{font-size:12.5px}.analytics-empty button{padding:6px 11px;border:1px solid var(--border);border-radius:7px;color:var(--text);background:var(--surface)}.analytics-loading{display:grid;gap:19px;padding:22px 4px}.analytics-loading span{height:18px;border-radius:5px;background:var(--surface-soft);animation:usage-shimmer 1.1s ease-in-out infinite alternate}.analytics-loading span:nth-child(2){width:80%}.analytics-loading span:nth-child(3){width:90%}.distribution-source{display:flex;align-items:center;gap:4px;height:30px;margin-bottom:5px;font-size:12.5px;color:var(--muted)}.distribution-source button{padding:4px 8px;border:0;border-radius:5px;background:transparent;color:var(--muted);font-size:12.5px;white-space:nowrap}.distribution-source button[aria-pressed=true]{color:var(--accent);background:var(--accent-soft)}.distribution-list{display:flex;flex-direction:column;gap:13px;padding:8px 2px 5px;height:var(--analytics-content-height,224px);overflow:auto;scrollbar-width:thin}.distribution-list.with-source{height:calc(var(--analytics-content-height,224px) - 34px)}.distribution-row{min-width:0}.distribution-row-copy{display:flex;align-items:center;gap:8px;font-size:12.5px;line-height:1.45;min-width:0}.distribution-rank{color:var(--muted);font-family:var(--font-mono,monospace);font-size:12px;min-width:18px;font-variant-numeric:tabular-nums}.distribution-label{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-align:left;padding:0;border:0;background:none;color:var(--text);font:inherit}.distribution-label:is(button){color:var(--accent);cursor:pointer}.distribution-amount{font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums;white-space:nowrap;font-size:12.5px}.distribution-share{min-width:44px;text-align:right;color:var(--muted);font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums;font-size:12px}.distribution-track{height:6px;margin:5px 0 0 26px;background:var(--surface-soft);border-radius:999px;overflow:hidden}.distribution-track>span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 55%,var(--glow-secondary,var(--accent))));box-shadow:inset 0 1px 0 #ffffff33;opacity:calc(1 - var(--row-order) * .06);transform-origin:left;animation:distribution-grow .42s cubic-bezier(.16,1,.3,1) backwards;animation-delay:calc(var(--row-order) * 20ms)}.analytics-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
@keyframes usage-shimmer{to{opacity:.4}}@keyframes distribution-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.pearl-usage-charts>.analytics-carousel{padding:12px 16px 4px;border:1px solid var(--border);border-radius:13px;background:var(--surface);box-shadow:var(--panel-shadow)}
.trend-column :deep(.carousel-slide){display:flex;flex-direction:column}
.chart-legend-series{display:flex;align-items:center;flex-wrap:wrap;gap:5px 12px;min-width:0}.chart-legend-series>span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}.chart-legend .trend-cache-rate{margin-left:auto;gap:5px;font-size:12.5px}.trend-cache-rate b{color:var(--token-cache);font-weight:560;font-family:var(--font-mono,monospace);font-variant-numeric:tabular-nums}.cache-rate-calculation{font-size:12.5px;color:var(--muted);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.spend-label-short{display:none}
@container analytics-carousel (max-width:280px){.metric-modes button{padding-inline:4px}.spend-label{display:none}.spend-label-short{display:inline}}
@container pearl-usage (max-width:850px){.pearl-usage-charts{grid-template-columns:minmax(0,1fr)}}
@media(max-width:1050px){.pearl-usage-charts{grid-template-columns:minmax(0,1fr)}}
@media(max-width:500px){.pearl-usage-charts{padding:12px 16px 10px}.pearl-usage-charts>.analytics-carousel{padding-inline:14px}.distribution-rank{display:none}.distribution-track{margin-left:0}.distribution-share{min-width:35px}.distribution-row-copy{gap:6px}.chart-legend>span{gap:3px}}
@media(prefers-reduced-motion:reduce){.distribution-track>span,.analytics-loading span{animation:none}}
.pearl-usage-charts.separate-panels{--analytics-content-height:192px;--analytics-footer-height:32px;gap:16px;padding:0}
</style>

<style>
.pearl-analytics-overlay{position:fixed;inset:0;z-index:180;background:#142b3a66}.pearl-analytics-dialog{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:181;width:min(760px,calc(100vw - 28px));max-height:calc(100dvh - 48px);border:1px solid var(--border);border-radius:var(--radius-overlay,18px);background:var(--surface);color:var(--text);box-shadow:0 24px 80px #142b3a30;overflow:hidden}.pearl-analytics-dialog>header{display:flex;align-items:flex-start;gap:20px;justify-content:space-between;padding:22px;border-bottom:1px solid var(--border)}.pearl-analytics-dialog>header>div{min-width:0}.pearl-analytics-dialog h2{font-size:18px;font-weight:550}.pearl-analytics-dialog header p{font-size:12px;color:var(--muted);margin-top:8px;overflow-wrap:anywhere}.pearl-analytics-dialog header>button{display:grid;place-items:center;flex:none;width:28px;height:28px;border:0;border-radius:7px;background:var(--surface-soft);color:var(--muted)}.pearl-breakdown-content{padding:20px;max-height:calc(100dvh - 190px);overflow:auto}.pearl-breakdown-table{overflow:auto}.pearl-breakdown-table table{width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums}.pearl-breakdown-table th,.pearl-breakdown-table td{padding:11px 13px;text-align:right;border-bottom:1px solid var(--border)}.pearl-breakdown-table th{font-weight:450;color:var(--muted)}.pearl-breakdown-table th:first-child,.pearl-breakdown-table td:first-child{text-align:left}.pearl-breakdown-table button{padding:0;background:none;border:0;color:var(--accent)}
</style>
