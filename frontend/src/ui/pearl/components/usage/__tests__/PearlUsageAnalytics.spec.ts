import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh/dashboard'
import { UiKineticRing, UiMetricBarChart, UiTrendChart } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import PearlUsageMetrics from '../PearlUsageMetrics.vue'
import PearlUsageCharts from '../PearlUsageCharts.vue'
import PearlAnalyticsCarousel from '../PearlAnalyticsCarousel.vue'
import { cacheHitRate, cacheHitRateCalculation, formatCacheHitRate } from '../usageAnalytics'

const { getUserBreakdown } = vi.hoisted(() => ({ getUserBreakdown: vi.fn() }))
vi.mock('@/api/admin/dashboard', () => ({ getUserBreakdown }))
enableAutoUnmount(afterEach)
beforeAll(() => {
  const previous = config.global.plugins
  config.global.plugins = [...previous, createI18n({ legacy: false, locale: 'zh', messages: { zh } })]
  return () => { config.global.plugins = previous }
})
beforeEach(() => { vi.clearAllMocks(); getUserBreakdown.mockResolvedValue({ users: [] }) })
const stats = { total_requests: 6, total_actual_cost: 3, total_cost: 999, total_account_cost: 1.25, total_tokens: 1050, total_input_tokens: 100, total_output_tokens: 50, total_cache_tokens: 900, total_cache_creation_tokens: 50, total_cache_read_tokens: 850, average_duration_ms: 2500 }
const model = { model: 'test-model', requests: 6, total_tokens: 1050, input_tokens: 100, output_tokens: 50, cache_creation_tokens: 50, cache_read_tokens: 850, cost: 999, actual_cost: 3, account_cost: 1.25 }
const trend = { date: '2026-11-09 12:00', requests: 6, input_tokens: 100, output_tokens: 50, cache_creation_tokens: 50, cache_read_tokens: 850, total_tokens: 1050, cost: 999, actual_cost: 3 }
const chartProps = { trendData: [trend], modelStats: [model], groupStats: [], endpointStats: [], startDate: '2026-11-09', endDate: '2026-11-09' }
const slotStub = { template: '<div><slot /></div>' }
const dialogStubs = { DialogRoot: { props: ['open'], template: '<div v-if="open"><slot /></div>' }, DialogPortal: slotStub, DialogContent: slotStub, DialogOverlay: true, DialogTitle: slotStub, DialogDescription: slotStub, DialogClose: slotStub }

describe('Pearl usage analytics real accounting', () => {
  it('renders porcelain craft panels with UiTrendChart and UiKineticRing, updates reactively, and switches to bar mode', async () => {
    const wrapper = mount(PearlUsageCharts, { props: chartProps })
    await flushPromises()
    expect(wrapper.findAllComponents(UiCraftCard)).toHaveLength(2)
    const trendChart = wrapper.findComponent(UiTrendChart)
    expect(trendChart.exists()).toBe(true)
    expect(trendChart.props('curve')).toBe('smooth')
    expect(trendChart.props('series')[0].data).toEqual([3])
    expect(wrapper.findComponent(UiKineticRing).exists()).toBe(true)
    await wrapper.setProps({ trendData: [{ ...trend, actual_cost: 7 }] })
    await flushPromises()
    expect(wrapper.findComponent(UiTrendChart).props('series')[0].data).toEqual([7])
    await wrapper.get('[aria-label="柱状图"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(UiTrendChart).exists()).toBe(false)
    expect(wrapper.findComponent(UiMetricBarChart).exists()).toBe(true)
    expect(wrapper.findComponent(UiMetricBarChart).props('items')[0].value).toBe(7)
    wrapper.unmount()
  })

  it('uses CSS tokens without synchronous style reads when palette attributes change', async () => {
    const wrapper = mount(PearlUsageCharts, { props: chartProps })
    await flushPromises()
    const style = vi.spyOn(window, 'getComputedStyle')
    const before = document.documentElement.dataset.palette
    try {
      document.documentElement.dataset.palette = 'black-gold'
      await flushPromises()
      document.documentElement.dataset.palette = 'neutral-black'
      await flushPromises()
      expect(style).not.toHaveBeenCalled()
      expect(wrapper.find('.ui-trend-svg').exists()).toBe(true)
      expect(wrapper.find('.ui-kring-svg').exists()).toBe(true)
    } finally {
      wrapper.unmount()
      style.mockRestore()
      if (before === undefined) delete document.documentElement.dataset.palette
      else document.documentElement.dataset.palette = before
    }
  })

  it('shows exact personal request counts and only crosses out a discounted standard price', async () => {
    const values = { ...stats, total_requests: 12345, total_actual_cost: 123.4567, total_cost: 12000.0001 }
    const user = mount(PearlUsageMetrics, { props: { stats: values } })
    expect(user.get('.metric-requests .animated-number-accessible').text()).toBe('12,345')
    expect(user.get('.metric-primary .animated-number-accessible').text()).toBe('$123.4567')
    expect(user.get('.standard-price s').text()).toBe('$12,000.0001')
    for (const amount of [values.total_actual_cost, 0]) {
      await user.setProps({ stats: { ...values, total_cost: amount } })
      expect(user.find('.standard-price s').exists()).toBe(false)
    }
  })

  it('separates user spend, account cost and standard charge without leaking admin data', async () => {
    const user = mount(PearlUsageMetrics, { props: { stats } })
    expect(user.get('.metric-primary .animated-number-accessible').text()).toBe('$3')
    expect(user.find('.metric-cost').exists()).toBe(false)
    expect(user.find('.metric-primary button').exists()).toBe(false)
    expect(user.text()).not.toContain('账号成本')
    expect(user.get('.metric-duration .animated-number-accessible').text()).toBe('2.5s')
    expect(user.get('.cache-rate .animated-number-accessible').text()).toBe('85%')
    const admin = mount(PearlUsageMetrics, { attachTo: document.body, props: { stats, admin: true } })
    expect(admin.get('.metric-primary .metric-value .animated-number-accessible').text()).toBe('$3')
    expect(admin.findAll('.metric-cost dt').map(item => item.text())).toEqual(['成本', '标准'])
    expect(admin.findAll('.metric-cost .animated-number-accessible').map(item => item.text())).toEqual(['$1.25', '$999'])
    expect(admin.findAll('.metric-primary .animated-number-fraction').every(item => /^\.\d{4}$/.test(item.text()))).toBe(true)
    expect(admin.text()).not.toContain('上游成本')
    const trigger = admin.get('[aria-label="费用明细"]')
    await trigger.trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.cost-rows')).not.toBeNull())
    expect(Array.from(document.querySelectorAll('.cost-rows dt'), item => item.textContent)).toEqual(['用户消费', '账号成本', '标准计费'])
    expect(Array.from(document.querySelectorAll('.cost-rows dd'), item => item.textContent)).toEqual(['$3', '$1.25', '$999'])
    expect(document.querySelector('.pearl-usage-popover p')).toBeNull()
    await trigger.trigger('keydown', { key: 'Escape' })
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await admin.setProps({ stats: { ...stats, total_account_cost: 0 } })
    expect(admin.get('.metric-cost .animated-number-accessible').text()).toBe('$0')
    await admin.setProps({ stats: null })
    expect(admin.findAll('.metric-cost .animated-number-accessible').map(item => item.text())).toEqual(['—', '—'])
  })

  it('abbreviates admin amounts with K/M/B while preserving cents, tiny charges and exact details', async () => {
    const values = { ...stats, total_actual_cost: 1000, total_account_cost: 0.00000001234, total_cost: 7819.0574 }
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {
      const wrapper = mount(PearlUsageMetrics, { attachTo: document.body, props: { stats: values, admin: true } })
      const amounts = () => wrapper.findAll('.metric-primary .animated-number-content').map(el => el.text().replace(/\s/g, ''))
      await flushPromises()
      expect(amounts()).toEqual(['$1K', '$0.00000001234', '$7.82K'])
      const original = ['$1,000', '$0.00000001234', '$7,819.0574']
      expect(wrapper.findAll('.metric-primary .animated-number').map(el => el.attributes('title'))).toEqual(original)
      expect(wrapper.findAll('.metric-primary .animated-number-accessible').map(el => el.text())).toEqual(original)
      const trigger = wrapper.get('[aria-label="费用明细"]')
      await trigger.trigger('click')
      await vi.waitFor(() => expect(Array.from(document.querySelectorAll('.cost-rows dd'), el => el.textContent)).toEqual(original))
      await trigger.trigger('keydown', { key: 'Escape' })
      await wrapper.setProps({ stats: { ...stats, total_actual_cost: 689.2471, total_account_cost: 953.24339081, total_cost: 7819.0574 } })
      expect(amounts()).toEqual(['$689.2471', '$953.2434', '$7.82K'])
      await wrapper.setProps({ stats: { ...stats, total_actual_cost: 1250000, total_account_cost: 2000000000, total_cost: 1000 } })
      expect(amounts()).toEqual(['$1.25M', '$2B', '$1K'])
      await wrapper.setProps({ stats: { ...stats, total_actual_cost: 999.9999, total_account_cost: 0, total_cost: 0.00005 } })
      expect(amounts()).toEqual(['$999.9999', '$0.0000', '$0.0001'])
      await wrapper.setProps({ stats: null })
      expect(amounts()).toEqual(['—', '—', '—'])
      await wrapper.setProps({ stats: values, admin: false })
      expect(amounts()).toEqual(['$1,000.0000'])
    } finally {
      hidden.mockRestore()
    }
  })

  it('keeps missing stats unknown and exposes a working failed-load retry', async () => {
    const wrapper = mount(PearlUsageMetrics, { props: { stats: null, error: true } })
    expect(wrapper.get('.metric-primary .animated-number-accessible').text()).toBe('—')
    await wrapper.get('.metrics-error button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ stats, error: false })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('.metric-primary .animated-number-accessible').text()).toBe('$3')
  })

  it('uses the API cache fields without treating cached input as uncached input', () => {
    expect(cacheHitRate(100, 50, 850)).toBe(85)
    expect(cacheHitRate(0, 0, 0)).toBeNull()
    expect(cacheHitRate(100, undefined, 50)).toBeNull()
    expect(cacheHitRate(-1, 0, 3)).toBeNull()
    expect(formatCacheHitRate(100, 0, 0)).toBe('0%')
    expect(formatCacheHitRate(0, 0, 0)).toBe('—')
    expect(cacheHitRateCalculation(100, 50, 850)).toBe('850 ÷ (100 + 50 + 850) × 100%')
  })

  it('charts backend time buckets and actual cost without summing table pages', async () => {
    const wrapper = mount(PearlUsageCharts, { props: chartProps })
    await flushPromises()
    const series = wrapper.findComponent(UiTrendChart).props('series')
    expect(series[0].data).toEqual([3])
    expect(series[0].label).toBe('费用')
    expect(wrapper.get('.distribution-amount').attributes('title')).not.toContain('账号成本')
    expect(wrapper.text()).not.toContain('999')
    expect(wrapper.find('.distribution-source').exists()).toBe(false)
    const row = wrapper.get('.distribution-toggle')
    await wrapper.get('.distribution-rail').trigger('click')
    expect(row.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('.distribution-details').text()).toContain('6 次请求')
    expect(wrapper.find('.distribution-details button').exists()).toBe(false)
    expect(wrapper.get('.distribution-details').text()).not.toContain('账号成本')
    await wrapper.get('.distribution-amount').trigger('click')
    expect(wrapper.find('.distribution-details').exists()).toBe(false)
    expect(wrapper.find('.trend-cache-rate').exists()).toBe(false)
    expect(getUserBreakdown).not.toHaveBeenCalled()
    await wrapper.get('[aria-label="下一张趋势分析"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(UiTrendChart).props('series').map((item: { data: number[] }) => item.data)).toEqual([[100], [50], [50], [850], [85]])
  })

  it.each([false, true])('weights the range cache rate by total input for admin=%s, with exact detail and bucket rates', async admin => {
    const wrapper = mount(PearlUsageCharts, {
      attachTo: document.body,
      props: { ...chartProps, admin, showCosts: false, trendData: [trend, { ...trend, date: '2026-11-09 13:00', input_tokens: 8900, cache_creation_tokens: 0, cache_read_tokens: 100 }] },
    })
    await flushPromises()
    expect(wrapper.get('.trend-cache-rate b').text()).toBe('9.5%')
    const rate = wrapper.findComponent(UiTrendChart).props('series').at(-1)
    expect(rate).toMatchObject({ label: '缓存率', yAxis: 'right', unit: '%', data: [85, 100 / 9000 * 100] })
    await wrapper.get('[aria-label="柱状图"]').trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(UiMetricBarChart).exists()).toBe(true)
    await wrapper.get('[aria-label="当前范围缓存率"]').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('.pearl-usage-popover')).not.toBeNull())
    const detail = document.querySelector('.pearl-usage-popover')
    expect(detail?.textContent).toContain('缓存读取 ÷（未缓存输入 + 缓存创建 + 缓存读取）× 100%')
    expect(detail?.textContent).toContain('950 ÷ (9,000 + 50 + 950) × 100%')
  })

  it('keeps incomplete or empty cache denominators unknown instead of reporting a zero rate', async () => {
    const incomplete = { ...trend, cache_creation_tokens: undefined } as unknown as typeof trend
    const wrapper = mount(PearlUsageCharts, { props: { ...chartProps, showCosts: false, trendData: [trend, incomplete] } })
    await flushPromises()
    expect(wrapper.get('.trend-cache-rate b').text()).toBe('—')
    expect(wrapper.findComponent(UiTrendChart).props('series').at(-1).data).toEqual([85, 0])
    await wrapper.setProps({ trendData: [{ ...trend, input_tokens: 0, cache_creation_tokens: 0, cache_read_tokens: 0 }] })
    await flushPromises()
    expect(wrapper.get('.trend-cache-rate b').text()).toBe('—')
    expect(wrapper.findComponent(UiTrendChart).props('series').some((s: { id?: string }) => s.id === 'cache_rate')).toBe(false)
    await wrapper.setProps({ trendData: [{ ...trend, input_tokens: 100, cache_creation_tokens: 0, cache_read_tokens: 0 }] })
    await flushPromises()
    expect(wrapper.get('.trend-cache-rate b').text()).toBe('0%')
  })

  it('distinguishes loading, empty and failed charts and routes retries to the owning API', async () => {
    const wrapper = mount(PearlUsageCharts, { props: { ...chartProps, trendData: [], modelStats: [], loading: true } })
    expect(wrapper.find('[aria-label="正在加载趋势"]').exists()).toBe(true)
    await wrapper.setProps({ loading: false })
    expect(wrapper.text()).toContain('暂无趋势数据')
    await wrapper.setProps({ error: true, modelError: true })
    const retry = wrapper.findAll('[role="alert"] button')
    await retry[0].trigger('click')
    await retry[1].trigger('click')
    expect(wrapper.emitted('retry')).toEqual([['trend'], ['model']])
    await wrapper.setProps({ error: false, modelError: false, trendData: [trend], modelStats: [model] })
    await flushPromises()
    expect(wrapper.find('.ui-trend-svg').exists()).toBe(true)
    expect(wrapper.find('.ui-kring-svg').exists()).toBe(true)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0)
  })

  it('keeps the simple-mode dashboard free of cost and unavailable distribution tabs', async () => {
    const wrapper = mount(PearlUsageCharts, { props: { ...chartProps, showCosts: false, distributionKinds: ['model'] } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('费用')
    expect(wrapper.text()).not.toContain('$')
    expect(wrapper.text()).not.toContain('端点分布')
    expect(wrapper.findComponent(UiTrendChart).props('series').map((item: { data: number[] }) => item.data)).toEqual([[100], [50], [50], [850], [85]])
  })

  it('keeps admin breakdown filters and recovers a failed request', async () => {
    getUserBreakdown.mockRejectedValueOnce(new Error('temporary'))
    const wrapper = mount(PearlUsageCharts, { props: { ...chartProps, admin: true, filters: { user_id: 42, api_key_id: 7 } }, global: { stubs: dialogStubs } })
    await flushPromises()
    expect(wrapper.findComponent(UiTrendChart).props('series')[0]).toMatchObject({ label: '用户消费', data: [3] })
    expect(wrapper.get('.chart-legend').text()).toContain('用户消费')
    expect(wrapper.get('.analytics-sr-only thead').text()).toContain('用户消费')
    expect(wrapper.get('.distribution-amount').attributes('title')).toContain('用户消费 $3.0000 · 账号成本 $1.2500')
    await wrapper.get('.distribution-toggle').trigger('click')
    await wrapper.get('.distribution-details button').trigger('click')
    await flushPromises()
    expect(getUserBreakdown).toHaveBeenCalledWith({ user_id: 42, api_key_id: 7, start_date: '2026-11-09', end_date: '2026-11-09', model: 'test-model', model_source: 'requested' })
    expect(wrapper.text()).toContain('用户明细加载失败')
    getUserBreakdown.mockResolvedValueOnce({ users: [{ user_id: 42, email: 'test@example.test', requests: 6, total_tokens: 1050, actual_cost: 3, account_cost: 1.25 }] })
    await wrapper.get('.pearl-breakdown-content [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.pearl-breakdown-table th').slice(-2).map(cell => cell.text())).toEqual(['用户消费', '账号成本'])
    expect(wrapper.findAll('.pearl-breakdown-table td').slice(-2).map(cell => cell.text())).toEqual(['$3.0000', '$1.2500'])
    await wrapper.setProps({ showCosts: false })
    expect(wrapper.get('.pearl-breakdown-table').text()).not.toContain('$')
    expect(wrapper.get('.distribution-amount').attributes('title')).not.toContain('$')
    await wrapper.get('.pearl-breakdown-table button').trigger('click')
    expect(wrapper.emitted('userClick')).toEqual([[42]])
  })

  it('closes a pending breakdown when the date scope changes and ignores its late result', async () => {
    let resolve!: (value: unknown) => void
    getUserBreakdown.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    const wrapper = mount(PearlUsageCharts, { props: { ...chartProps, admin: true }, global: { stubs: dialogStubs } })
    await wrapper.get('.distribution-toggle').trigger('click')
    await wrapper.get('.distribution-details button').trigger('click')
    await wrapper.setProps({ startDate: '2026-11-08' })
    resolve({ users: [{ user_id: 99, email: 'stale@example.test' }] })
    await flushPromises()
    expect(wrapper.find('.pearl-breakdown-content').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('stale@example.test')
  })

  it('formats hovered ring amounts compactly while adapting trend SVG height to wide containers', async () => {
    const callbacks: ResizeObserverCallback[] = []
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) { callbacks.push(cb) }
      observe() {}
      disconnect() {}
    }
    const prevRO = globalThis.ResizeObserver
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver
    try {
      const wrapper = mount(PearlUsageCharts, {
        props: {
          ...chartProps,
          separatePanels: true,
          modelStats: [{ ...model, model: 'gemini-4-carbon-high', actual_cost: 14.264159 }],
        },
      })
      await flushPromises()
      const ring = wrapper.findComponent(UiKineticRing)
      expect(ring.props('centerValue')).toBe('$14.26')
      const formatValue = ring.props('formatValue') as (v: number) => string
      expect(formatValue(14.264159)).toBe('$14.26')
      expect(wrapper.get('.distribution-amount').text()).toBe('$14.264159')

      callbacks.at(-1)?.([{ contentRect: { width: 820 } } as ResizeObserverEntry], {} as ResizeObserver)
      await flushPromises()
      const height = wrapper.findComponent(UiTrendChart).props('height') as number
      expect(height).toBeGreaterThanOrEqual(100)
      expect((820 * height) / 560).toBeLessThanOrEqual(184)
      expect(wrapper.get('.analytics-canvas').attributes('style')).toContain('--trend-axis-font:')
    } finally {
      globalThis.ResizeObserver = prevRO
    }
  })
})

describe('Pearl analytics carousel', () => {
  it('supports keyboard navigation, bounded arrows and cancelled gestures', async () => {
    const wrapper = mount(PearlAnalyticsCarousel, { props: { pages: [{ id: 'first', title: '第一张' }, { id: 'second', title: '第二张' }], label: '分析', modelValue: 0 } })
    expect(wrapper.get('[aria-label="上一张分析"]').attributes('disabled')).toBeDefined()
    await wrapper.get('.carousel-viewport').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('update:modelValue')).toEqual([[1]])
    await wrapper.setProps({ modelValue: 1 })
    expect(wrapper.get('[aria-label="下一张分析"]').attributes('disabled')).toBeDefined()
    await wrapper.get('.carousel-viewport').trigger('pointerdown', { isPrimary: true, pointerType: 'touch', pointerId: 1, clientX: 100, clientY: 100 })
    await wrapper.get('.carousel-viewport').trigger('pointermove', { pointerId: 1, clientX: 180, clientY: 100 })
    await wrapper.get('.carousel-viewport').trigger('pointercancel')
    expect(wrapper.emitted('update:modelValue')).toHaveLength(1)
    expect(wrapper.find('.is-dragging').exists()).toBe(false)
  })
})
