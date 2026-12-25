import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { OpsDashboardOverview } from '@/api/admin/ops'
import PearlOpsOverview from '../PearlOpsOverview.vue'
import PearlLiveWave from '@/ui/pearl/components/primitives/PearlLiveWave.vue'

const mocks = vi.hoisted(() => ({
  groups: vi.fn(), realtime: vi.fn(), setRealtime: vi.fn(),
  store: { opsRealtimeMonitoringEnabled: true }
}))
vi.mock('@/api', () => ({ adminAPI: { groups: { getAll: mocks.groups } } }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: { getRealtimeTrafficSummary: mocks.realtime } }))
vi.mock('@/stores', () => ({ useAdminSettingsStore: () => ({ ...mocks.store, setOpsRealtimeMonitoringEnabledLocal: mocks.setRealtime }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => params ? key + ':' + JSON.stringify(params) : key })
}))
const SelectStub = defineComponent({ name: 'TestSelect', props: ['modelValue', 'options'], emits: ['update:modelValue'], template: '<div />' })
const wrappers: ReturnType<typeof mount>[] = []
afterEach(async () => { for (const wrapper of wrappers.splice(0)) wrapper.unmount(); await flushPromises(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })
beforeEach(() => {
  vi.clearAllMocks()
  mocks.store.opsRealtimeMonitoringEnabled = true
  mocks.groups.mockResolvedValue([{ id: 71, name: 'Claude', platform: 'anthropic' }, { id: 81, name: 'GPT', platform: 'openai' }])
  mocks.realtime.mockResolvedValue({ enabled: true, summary: { qps: { current: 2.5, peak: 5, avg: 2 }, tps: { current: 45, peak: 60, avg: 42 } } })
})
const overview = {
  health_score: 96, request_count_total: 100, request_count_sla: 98, success_count: 97,
  token_consumed: 12345, sla: 97 / 98, error_rate: .01, upstream_error_rate: .02,
  error_count_sla: 1, business_limited_count: 2, upstream_error_count_excl_429_529: 2,
  upstream_429_count: 3, upstream_529_count: 1,
  qps: { current: 1, peak: 3, avg: 2 }, tps: { current: 40, peak: 50, avg: 42 },
  duration: { p50_ms: 1500, p90_ms: 2000, p95_ms: 2500, p99_ms: 3000, avg_ms: 1700, max_ms: 4000 },
  ttft: { p50_ms: 100, p90_ms: 200, p95_ms: 250, p99_ms: 300, avg_ms: 170, max_ms: 400 },
  system_metrics: { cpu_usage_percent: 12.4, memory_usage_percent: 20, memory_used_mb: 200, memory_total_mb: 1000, db_ok: true, db_conn_active: 4, db_conn_idle: 6, db_max_open_conns: 100, redis_ok: true, redis_conn_total: 10, redis_conn_idle: 8, redis_pool_size: 20, goroutine_count: 42, concurrency_queue_depth: 0 },
  job_heartbeats: [{ job_name: 'cleanup', last_success_at: '2026-11-09T00:00:00Z', last_error_at: '2026-11-08T00:00:00Z', last_result: 'success' }]
} as OpsDashboardOverview
function open(props: Record<string, unknown> = {}) {
  const wrapper = mount(PearlOpsOverview, {
    props: { overview, platform: '', groupId: null, timeRange: '1h', queryMode: 'auto', loading: false, lastUpdated: null, ...props },
    global: { stubs: {
      Select: SelectStub, HelpTooltip: true,
      BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' }
    } }
  })
  wrappers.push(wrapper)
  return wrapper
}
function select(wrapper: ReturnType<typeof open>, value: string) {
  return wrapper.findAllComponents(SelectStub).find(item => item.props('options').some((option: { value: unknown }) => option.value === value))!
}

describe('Pearl Ops operational overview', () => {
  it('keeps measured QPS/TPS polling independent from the decorative wave, including zero and scope changes', async () => {
    vi.useFakeTimers()
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => setTimeout(() => callback(Date.now()), 16) as unknown as number)
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(clearTimeout)
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }))
    const sample = (second: number, qps: number, tps: number) => ({ enabled: true, summary: {
      end_time: new Date(Date.UTC(2026, 10, 10, 0, 0, second)).toISOString(),
      qps: { current: qps }, tps: { current: tps }
    } })
    mocks.realtime.mockResolvedValueOnce(sample(0, 0, 0))
    const wrapper = open({ autoRefreshEnabled: true, autoRefreshCountdown: 10 })
    await flushPromises()
    const waves = () => wrapper.findAllComponents(PearlLiveWave)
    expect(waves()[0].props('value')).toBe(0)
    expect(wrapper.find('[data-testid="qps-wave"] .plw-flat').exists()).toBe(true)
    mocks.realtime.mockResolvedValueOnce(sample(10, 0, 80))
    await wrapper.setProps({ loading: true, autoRefreshCountdown: 120 })
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    await vi.advanceTimersByTimeAsync(1900)
    expect(waves()[0].props('value')).toBe(0)
    expect(waves()[1].props('value')).toBe(80)
    expect(wrapper.find('[data-testid="tps-wave"] .plw-flow').exists()).toBe(true)
    mocks.realtime.mockResolvedValueOnce(sample(20, 4, 120))
    await wrapper.setProps({ platform: 'openai' })
    await flushPromises()
    expect(waves()[0].props('value')).toBe(4)
    expect(waves()[1].props('value')).toBe(120)
  })

  it('pauses decoration on a failed poll, recovers on retry and hides invalid data', async () => {
    vi.useFakeTimers()
    const result = { enabled: true, summary: { end_time: '2026-11-10T00:00:00Z', qps: { current: 2 }, tps: { current: 60 } } }
    mocks.realtime.mockResolvedValueOnce(result)
    const wrapper = open({ autoRefreshEnabled: true, autoRefreshCountdown: 10 })
    await flushPromises()
    mocks.realtime.mockRejectedValueOnce(new Error('offline'))
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.findAllComponents(PearlLiveWave)[0].props('running')).toBe(false)
    mocks.realtime.mockResolvedValueOnce(result)
    await wrapper.get('.po-traffic [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAllComponents(PearlLiveWave)[0].props('running')).toBe(true)
    expect(wrapper.findAllComponents(PearlLiveWave)[0].props('value')).toBe(2)
    mocks.realtime.mockResolvedValueOnce({ enabled: true, summary: { ...result.summary, qps: { current: NaN } } })
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(wrapper.find('[data-testid="qps-wave"] .plw-flow').exists()).toBe(false)
  })

  it('keeps the last reading while polling, avoids overlapping requests, and stops when paused, hidden or unmounted', async () => {
    vi.useFakeTimers()
    const wrapper = open({ autoRefreshEnabled: true })
    await flushPromises()
    let finish!: (value: unknown) => void
    mocks.realtime.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await vi.advanceTimersByTimeAsync(15_000)
    expect(mocks.realtime).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="realtime-qps"]').text()).toContain('2.5')
    finish({ enabled: true, summary: { qps: { current: 3 }, tps: { current: 50 } } })
    await flushPromises()
    await wrapper.setProps({ autoRefreshEnabled: false })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.realtime).toHaveBeenCalledTimes(2)
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await wrapper.setProps({ autoRefreshEnabled: true })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.realtime).toHaveBeenCalledTimes(2)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(mocks.realtime).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(mocks.realtime).toHaveBeenCalledTimes(3)
  })

  it('changes the shared time range from the request card, including fullscreen', async () => {
    const wrapper = open({ fullscreen: true })
    await flushPromises()
    const range = wrapper.findComponent('.po-request-range')
    range.vm.$emit('update:modelValue', '6h')
    await flushPromises()
    expect(wrapper.emitted('update:timeRange')).toEqual([['6h']])
    await wrapper.setProps({ timeRange: 'custom', customStartTime: '2026-11-09T01:00:00Z', customEndTime: '2026-11-09T03:00:00Z' })
    range.vm.$emit('update:modelValue', 'custom')
    await flushPromises()
    const fields = wrapper.findAll<HTMLInputElement>('input[type="datetime-local"]')
    expect(new Date(fields[0].element.value).toISOString()).toBe('2026-11-09T01:00:00.000Z')
    expect(new Date(fields[1].element.value).toISOString()).toBe('2026-11-09T03:00:00.000Z')
    await wrapper.get('.po-custom-range button[type="button"]').trigger('click')
    expect(wrapper.emitted('update:customTimeRange')).toBeUndefined()
  })
  it('renders fraction-based SLA and preserves unknown and actual zero independently', async () => {
    const wrapper = open()
    await flushPromises()
    expect(wrapper.get('[data-testid="sla-value"]').text()).toBe('98.980%')
    expect(wrapper.get('[aria-label="CPU"]').attributes('aria-valuenow')).toBe('12.4')
    expect(wrapper.get('.po-traffic-heading [data-testid="realtime-avg-summary"]').text()).toContain('2.0')
    expect(wrapper.get('.po-traffic-heading [data-testid="realtime-avg-summary"]').text()).toContain('42.0')
    expect(wrapper.find('.po-traffic-footer').exists()).toBe(false)
    await wrapper.setProps({ overview: { request_count_total: 0, request_count_sla: 0, sla: 1 } as OpsDashboardOverview })
    expect(wrapper.get('[data-testid="sla-value"]').text()).toBe('—')
    expect(wrapper.get('[data-testid="request-count"] .animated-number-accessible').text()).toBe('0')
    expect(wrapper.get('.po-health-state').text()).toContain('common.unknown')
    expect(wrapper.get('[aria-label="CPU"]').attributes('aria-valuenow')).toBeUndefined()
    expect(wrapper.get('.po-resource-grid').text()).not.toContain('NaN')
  })

  it('routes requests, upstream errors and latency details to their original business actions', async () => {
    const wrapper = open()
    await flushPromises()
    await wrapper.get('[aria-label="admin.ops.upstreamErrors admin.ops.requestDetails.details"]').trigger('click')
    expect(wrapper.emitted('openErrorDetails')).toEqual([['upstream']])
    await wrapper.get('[aria-label="TTFT admin.ops.requestDetails.details"]').trigger('click')
    expect(wrapper.emitted('openRequestDetails')).toEqual([[{ title: 'admin.ops.ttftLabel', kind: 'success', sort: 'ttft_desc' }]])
    await wrapper.setProps({ fullscreen: true })
    expect(wrapper.find('[aria-label="TTFT admin.ops.requestDetails.details"]').exists()).toBe(false)
    await wrapper.get('[aria-label="admin.ops.fullscreen.exit"]').trigger('click')
    expect(wrapper.emitted('exitFullscreen')).toHaveLength(1)
  })

  it('shows missing realtime values instead of zeros and recovers with the visible retry', async () => {
    mocks.realtime.mockRejectedValueOnce(new Error('temporary'))
    const wrapper = open()
    await flushPromises()
    expect(wrapper.get('.po-traffic [role="alert"]').text()).toContain('common.loadFailed')
    expect(wrapper.get('[data-testid="realtime-qps"] .pearl-rolling-number').attributes('aria-label')).toBe('—')
    await wrapper.get('.po-traffic [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.po-traffic [role="alert"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="realtime-qps"] .pearl-rolling-number').attributes('aria-label')).toBe('2.5')
  })

  it('ignores a late realtime result after switching platform', async () => {
    let resolveOld!: (value: unknown) => void
    mocks.realtime.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve }))
    const wrapper = open()
    await flushPromises()
    await wrapper.setProps({ platform: 'openai' })
    await flushPromises()
    resolveOld({ enabled: true, summary: { qps: { current: 999 }, tps: { current: 999 } } })
    await flushPromises()
    expect(wrapper.get('[data-testid="realtime-qps"] .pearl-rolling-number').attributes('aria-label')).toBe('2.5')
  })

  it('keeps a disabled realtime monitor distinct from zero traffic and retains group retry', async () => {
    mocks.store.opsRealtimeMonitoringEnabled = false
    mocks.groups.mockRejectedValueOnce(new Error('temporary'))
    const wrapper = open()
    await flushPromises()
    expect(mocks.realtime).not.toHaveBeenCalled()
    expect(wrapper.get('.po-traffic').text()).toContain('common.disabled')
    expect(wrapper.get('[data-testid="realtime-qps"] .pearl-rolling-number').attributes('aria-label')).toBe('—')
    await wrapper.get('.po-toolbar .po-inline-error button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.po-toolbar .po-inline-error').exists()).toBe(false)
    select(wrapper, 'openai').vm.$emit('update:modelValue', 'openai')
    await flushPromises()
    expect(wrapper.emitted('update:platform')).toEqual([['openai']])
  })

  it('keeps output speed percentiles and sample counts separate from traffic TPS', async () => {
    const wrapper = open({ overview: { ...overview, output_tps: { p5: 2.35, p10: 3.7, p50: 55, avg: 277.75, sample_count: 4 } } })
    await flushPromises()
    const card = wrapper.get('[data-testid="output-tps-card"]')
    expect(card.get('[data-testid="output-tps-p50"]').text()).toBe('55.0')
    expect(card.get('[data-testid="output-tps-p5"]').text()).toBe('2.4')
    expect(card.get('[data-testid="output-tps-p10"]').text()).toBe('3.7')
    expect(card.get('[data-testid="output-tps-avg"]').text()).toBe('277.8')
    expect(card.get('[data-testid="output-tps-samples"]').text()).toContain('4')
    expect(card.text()).not.toContain('42.0')
    await wrapper.setProps({ overview: { ...overview, output_tps: null } })
    for (const metric of ['p50', 'p5', 'p10', 'avg']) expect(card.get('[data-testid="output-tps-' + metric + '"]').text()).toBe('—')
  })

  it('preserves timezone conversion, rejects reversed custom dates and submits corrected ranges', async () => {
    vi.stubEnv('TZ', 'Asia/Shanghai')
    vi.useFakeTimers()
    const now = new Date(2026, 10, 9, 0, 15)
    vi.setSystemTime(now)
    const wrapper = open()
    await flushPromises()
    select(wrapper, 'custom').vm.$emit('update:modelValue', 'custom')
    await flushPromises()
    const inputs = wrapper.findAll<HTMLInputElement>('input[type="datetime-local"]')
    expect(inputs.map(input => input.element.value)).toEqual(['2026-11-08T23:15', '2026-11-09T00:15'])
    await inputs[0].setValue('2026-11-09T01:00')
    await wrapper.get('.po-custom-range').trigger('submit')
    expect(wrapper.emitted('update:customTimeRange')).toBeUndefined()
    expect(wrapper.get('.po-custom-range [role="alert"]').exists()).toBe(true)
    await inputs[0].setValue('2026-11-08T23:15')
    await wrapper.get('.po-custom-range').trigger('submit')
    expect(wrapper.emitted('update:customTimeRange')).toEqual([[new Date(now.getTime() - 3600000).toISOString(), now.toISOString()]])
    expect(wrapper.emitted('update:timeRange')).toEqual([['custom']])
  })

  it('wires queryMode selector to emit update:queryMode', async () => {
    const wrapper = open({ queryMode: 'auto' })
    await flushPromises()
    select(wrapper, 'raw').vm.$emit('update:modelValue', 'raw')
    await flushPromises()
    expect(wrapper.emitted('update:queryMode')).toEqual([['raw']])
  })
})
