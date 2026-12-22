import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, provide, ref } from 'vue'
import type { MonitorHealth, MonitorMatrixRow, MonitorMetric } from '@/api/channelMonitorV2'
import ChannelStatusCardsView from '../ChannelStatusCardsView.vue'
import { createWorkspaceHeaderController, workspaceHeaderKey } from '@/ui/pearl/workspaceHeader'
import { monitorDataKey, useMonitorData } from '@/features/channel-monitor-v2/useMonitorData'
const MonitorEntry = defineComponent({ setup() { provide(monitorDataKey, useMonitorData(ref(true), ref('cards'))); return () => h(ChannelStatusCardsView) } })

const api = vi.hoisted(() => ({ getDimensions: vi.fn(), getSnapshot: vi.fn(), getMatrix: vi.fn() }))
const groupRates = vi.hoisted(() => ({ getAvailable: vi.fn(), getUserGroupRates: vi.fn() }))
const replace = vi.hoisted(() => vi.fn())
vi.mock('@/api/channelMonitorV2', () => api)
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { view: 'cards', platform: 'openai' } }), useRouter: () => ({ replace }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, params?: { value?: string }) => params?.value ? `${key} ${params.value}` : key, locale: ref('en-US') }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAdmin: false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('@/api/groups', () => ({ userGroupsAPI: groupRates }))
vi.mock('@/utils/featureFlags', () => ({ isChannelMonitorThroughputHidden: () => true }))

const health = (state: MonitorHealth['overall'], score?: number): MonitorHealth => ({ overall: state, error_rate: state, ttft: state, minimum_sample: 20, score })
const metrics = (errorRate = 0): MonitorMetric => ({
  request_count: 0, success_requests: 0, error_requests: 0, token_count: 0, rpm: 0, tpm: 0,
  error_rate: errorRate, success_rate: 1 - errorRate, cache_rate: 0.6, cache_rate_numerator: 0, cache_rate_denominator: 0,
  ttft: { sample_count: 0, avg_ms: null, p50_ms: null, p95_ms: null },
  duration: { sample_count: 0, avg_ms: null, p50_ms: null, p95_ms: null },
})
const coverage = {
  requested_start: '2026-09-08T22:50:00Z', requested_end: '2026-09-09T00:20:00Z',
  data_through: '2026-09-09T00:20:00Z', bucket_seconds: 300, coverage_complete: true,
}
const rows = (): MonitorMatrixRow[] => [{
  platform: 'openai', group_id: 1, group_name: 'Observed group', metrics: { ...metrics(0.03), ttft: { ...metrics().ttft, p50_ms: 40000 } },
  health: { ...health('healthy', 88), ttft: 'warning' },
  buckets: ['healthy', 'warning', 'critical', 'unknown'].map((state, index) => ({
    bucket_start: `2026-09-09T00:${String(index * 5).padStart(2, '0')}:00Z`,
    metrics: { ...metrics(index === 2 ? 0.4 : index === 1 ? 0.1 : 0), success_rate: [1, 0.9, 0.6, 0][index] }, health: health(state as MonitorHealth['overall'], index === 3 ? undefined : 90 - index * 30),
  })),
}]
const mounted: ReturnType<typeof mount>[] = []
async function setup() {
  const wrapper = mount(MonitorEntry, { global: { stubs: {
    AppLayout: { template: '<main><slot /></main>' }, Icon: true, LoadingSpinner: true,
    Select: true, FilterMultiSelect: true, ChannelMonitorViewSwitch: true,
  } } })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks()
  groupRates.getAvailable.mockResolvedValue([])
  groupRates.getUserGroupRates.mockResolvedValue({})
  api.getDimensions.mockResolvedValue({ platforms: [], groups: [], models: [] })
  api.getSnapshot.mockResolvedValue({ coverage, config: { refresh_interval_seconds: 300 }, health: health('healthy', 88) })
  api.getMatrix.mockResolvedValue({ coverage, items: rows() })
})
afterEach(() => mounted.splice(0).forEach(wrapper => wrapper.unmount()))

describe('channel cards show observed health without cosmetic green defaults', () => {
  it('does not backfill empty windows from another time or platform', async () => {
    const row = rows()[0]
    row.metrics = { ...metrics(), success_rate: 0, cache_rate: 0 }
    row.health = health('unknown')
    row.buckets = []
    api.getMatrix.mockResolvedValue({ coverage, items: [row] })
    const wrapper = await setup()
    expect(wrapper.get('.monitor-status-badge').classes()).toContain('monitor-status-unknown')
    expect(wrapper.find('.monitor-verify-pill').exists()).toBe(false)
    expect(wrapper.findAll('.timeline-cell')).toHaveLength(0)
    expect(wrapper.get('.monitor-pending-band').exists()).toBe(true)
    expect(wrapper.get('.monitor-telemetry-strip').text()).not.toContain('0%')
  })
  it('keeps MiniMax readable and missing TTFT neutral in card status and history', async () => {
    const missing = { ...health('healthy', 90), ttft: 'critical' as const, ttft_score: null }
    api.getMatrix.mockResolvedValue({ coverage, items: [{ ...rows()[0], platform: 'minimax', metrics: metrics(), health: missing, buckets: [{ bucket_start: '2026-09-09T00:15:00Z', metrics: metrics(), health: missing }] }] })
    const wrapper = await setup()
    expect(wrapper.text()).toContain('MiniMax')
    const icon = wrapper.findComponent({ name: 'ProviderIcon' })
    expect(icon.props('provider')).toBe('minimax')
    expect(icon.find('svg path').exists()).toBe(true)
    expect(wrapper.get('.monitor-status-badge').classes()).toContain('monitor-status-healthy')
    const bar = wrapper.findAll('.timeline-bar').at(-1)!
    expect(bar.classes()).toContain('health-healthy')
    expect(bar.attributes('style')).toBe('height: 100%;')
    expect(wrapper.findAll('.timeline-cell').at(-1)!.attributes('title')).toContain('channelMonitorV2.history.status.healthy')
  })
  it('drops groups and models from another platform before loading changed filters', async () => {
    api.getDimensions.mockResolvedValue({ platforms: [{ value: 'openai', label: 'OpenAI' }, { value: 'gemini', label: 'Gemini' }], groups: [{ id: 1, name: 'OpenAI group', platform: 'openai' }, { id: 2, name: 'Gemini group', platform: 'gemini' }], models: [{ value: 'gpt-test', label: 'GPT', platform: 'openai' }, { value: 'gemini-test', label: 'Gemini', platform: 'gemini' }] })
    const wrapper = await setup()
    const filters = wrapper.findAllComponents({ name: 'FilterMultiSelect' })
    filters[1].vm.$emit('update:modelValue', ['1'])
    filters[2].vm.$emit('update:modelValue', ['gpt-test'])
    await flushPromises()
    filters[0].vm.$emit('update:modelValue', ['gemini'])
    await flushPromises()
    expect(replace).toHaveBeenLastCalledWith({ query: expect.objectContaining({ view: 'cards', platform: 'gemini', group: undefined, model: undefined }) })
    await new Promise(resolve => setTimeout(resolve, 220))
    await flushPromises()
    expect(api.getMatrix).toHaveBeenLastCalledWith(expect.objectContaining({ platforms: ['gemini'], groupIds: [], models: [] }), 'platform_group', false, expect.any(AbortSignal))
  })
  it('shows all requests beside the configured-filter result without turning exclusions into successes', async () => {
    const actual = rows()
    const total = 1089 + 47 + 2399
    actual[0].metrics = { ...metrics(), request_count: total, success_requests: 1089, error_requests: 2446, success_rate: 1089 / total, error_rate: 47 / total }
    actual[0].buckets = [{ bucket_start: '2026-09-09T00:15:00Z', metrics: actual[0].metrics, health: health('critical', 83) }]
    api.getMatrix.mockResolvedValue({ coverage, items: actual })
    const wrapper = await setup()
    expect(wrapper.get('.monitor-value-healthy').text()).toBe('95.9%')
    expect(wrapper.get('.monitor-observed-value').text()).toBe('30.8%')
    expect(wrapper.get('.monitor-observed-value').classes()).not.toContain('monitor-value-critical')
    expect(wrapper.text()).toContain('channelMonitorV2.history.filteredSuccessRate')
    expect(wrapper.text()).toContain('channelMonitorV2.history.allRequestSuccessRate')
    expect(wrapper.text()).not.toContain('channelMonitorV2.history.weightedScore')
    expect(wrapper.find('.monitor-current-state').exists()).toBe(false)
    const tooltip = wrapper.findAll('.timeline-cell').at(-1)!.attributes('title')
    expect(tooltip).toContain('channelMonitorV2.history.filteredSuccessRateValue 95.9%')
    expect(tooltip).toContain('channelMonitorV2.history.allRequestSuccessRateValue 30.8%')
    expect(tooltip).not.toContain('channelMonitorV2.history.filteredExplanation')
    expect(tooltip).not.toContain('channelMonitorV2.history.dimensionExplanation')
    expect(wrapper.findAll('.timeline-bar').at(-1)!.classes()).toContain('health-healthy')
    actual[0].metrics = { ...metrics(), request_count: 300, success_requests: 0, error_requests: 300, success_rate: 0, error_rate: 1 }
    api.getMatrix.mockResolvedValue({ coverage, items: actual })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('.monitor-value-critical').text()).toBe('0.00%')
  })
  it('renders real green, amber, red and gray buckets with stable state heights', async () => {
    const wrapper = await setup()
    const bars = wrapper.findAll('.timeline-bar').slice(-4)
    expect(bars.map(bar => bar.classes().find(name => name.startsWith('health-')))).toEqual(['health-healthy', 'health-warning', 'health-critical', 'health-unknown'])
    expect(bars.map(bar => bar.attributes('style'))).toEqual(['height: 100%;', 'height: 65%;', 'height: 35%;', 'height: 15%;'])
    expect(wrapper.get('.monitor-status-badge').text()).toBe('channelMonitorV2.history.status.healthy')
    expect(wrapper.get('.monitor-value-healthy').text()).toBe('97.0%')
    expect(wrapper.text()).toContain('channelMonitorV2.history.availabilityUnverified')
    expect(wrapper.get('.monitor-card').classes().some(name => name.startsWith('monitor-border-'))).toBe(false)
  })

  it('retains timeline nodes when polling returns unchanged observations', async () => {
    const wrapper = await setup()
    const original = wrapper.findAll('.timeline-bar').map(bar => bar.element)
    api.getMatrix.mockResolvedValue({ coverage, items: structuredClone(rows()) })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.timeline-bar').every((bar, index) => bar.element === original[index])).toBe(true)
    const changed = rows()
    changed[0].buckets[0].metrics.success_rate = 0.2
    changed[0].buckets[0].metrics.error_rate = 0.8
    api.getMatrix.mockResolvedValue({ coverage, items: changed })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.timeline-bar')[14].element).not.toBe(original[14])
    expect(wrapper.findAll('.timeline-bar')[14].classes()).toContain('health-critical')
  })

  it('replays once when only configured excluded-error results change', async () => {
    const initial = rows()
    initial[0].buckets[0].metrics = { ...metrics(), success_rate: 0.4, error_rate: 0.03 }
    api.getMatrix.mockResolvedValue({ coverage, items: initial })
    const wrapper = await setup()
    const before = wrapper.findAll('.timeline-bar')[14].element
    expect(wrapper.findAll('.timeline-bar')[14].classes()).toContain('health-warning')
    const changed = structuredClone(initial)
    changed[0].buckets[0].metrics.error_rate = 0.6
    api.getMatrix.mockResolvedValue({ coverage, items: changed })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    const after = wrapper.findAll('.timeline-bar')[14].element
    expect(after).not.toBe(before)
    expect(wrapper.findAll('.timeline-bar')[14].classes()).toContain('health-critical')
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.timeline-bar')[14].element).toBe(after)
  })

  it('uses the snapshot thresholds for badges and timeline without moving cards by health', async () => {
    api.getSnapshot.mockResolvedValue({ coverage, config: { refresh_interval_seconds: 300, health_thresholds: { warning_error_rate: 0.1, critical_error_rate: 0.3 } } })
    const initial = rows()
    initial[0].metrics = metrics(0.25)
    initial[0].buckets = [{ bucket_start: '2026-09-09T00:15:00Z', metrics: initial[0].metrics, health: { ...health('critical'), thresholds: { warning_error_rate: 0.01, critical_error_rate: 0.05 } as MonitorHealth['thresholds'] } }]
    const failed = { ...initial[0], group_id: 2, group_name: 'Retained failures', metrics: metrics(1) }
    api.getMatrix.mockResolvedValue({ coverage, items: [...initial, failed] })
    const wrapper = await setup()
    const cards = wrapper.findAll('.monitor-card')
    expect(cards[0].text()).toContain('Observed group')
    expect(cards[0].get('.monitor-status-badge').classes()).toContain('monitor-status-warning')
    expect(cards[0].findAll('.timeline-bar').at(-1)!.classes()).toContain('health-warning')
    expect(cards[1].text()).toContain('Retained failures')
  })

  it('keeps GPT, Claude, Gemini, Grok and domestic platform order regardless of response/configuration order', async () => {
    const platforms = ['minimax', 'zhipu', 'kimi', 'deepseek', 'grok', 'gemini', 'anthropic', 'openai']
    api.getSnapshot.mockResolvedValue({ coverage, config: { refresh_interval_seconds: 300, platforms: platforms.map(platform => ({ platform, enabled: true, models: [] })) } })
    api.getMatrix.mockResolvedValue({ coverage, items: platforms.map((platform, index) => ({ ...rows()[0], platform, group_id: index + 1 })) })
    const wrapper = await setup()
    expect(wrapper.findAll('section > header h2').map(heading => heading.text())).toEqual(['GPT', 'Claude', 'Gemini', 'Grok', 'DeepSeek', 'Kimi', '智谱', 'MiniMax'])
  })

  it('sorts displayed multipliers numerically, keeps zero, and leaves unknown rates last across refresh', async () => {
    groupRates.getAvailable.mockResolvedValue([
      { id: 1, rate_multiplier: 0.8 }, { id: 2, rate_multiplier: 0.1 },
      { id: 3, rate_multiplier: 1.6 }, { id: 4, rate_multiplier: 0 },
      { id: 5, rate_multiplier: 0.1 },
    ])
    groupRates.getUserGroupRates.mockResolvedValue({ 1: 0.05 })
    const initial = [
      { ...rows()[0], group_id: 3, group_name: 'Premium', metrics: metrics(1) },
      { ...rows()[0], group_id: 2, group_name: 'Group 10', metrics: metrics(0.3) },
      { ...rows()[0], group_id: 6, group_name: 'Absent rate' },
      { ...rows()[0], group_id: 1, group_name: 'Custom rate' },
      { ...rows()[0], group_id: 5, group_name: 'Group 2' },
      { ...rows()[0], group_id: 4, group_name: 'Free' },
    ]
    api.getMatrix.mockResolvedValue({ coverage, items: initial })
    const wrapper = await setup()
    const titles = () => wrapper.findAll('.monitor-card h2').map(heading => heading.text())
    expect(titles()).toEqual(['Free', 'Custom rate', 'Group 2', 'Group 10', 'Premium', 'Absent rate'])
    expect(wrapper.findAll('.monitor-card')[1].text()).toContain('0.05x')
    api.getMatrix.mockResolvedValue({ coverage, items: [...initial].reverse().map(row => ({ ...row, metrics: metrics(0) })) })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(titles()).toEqual(['Free', 'Custom rate', 'Group 2', 'Group 10', 'Premium', 'Absent rate'])
  })

  it('keeps fully excluded samples unknown while retaining their all-request rate', async () => {
    const observed = rows()
    observed[0].metrics = { ...metrics(), request_count: 50, success_requests: 0, error_requests: 50, success_rate: 0, error_rate: 0 }
    observed[0].health = health('healthy', 100)
    observed[0].buckets = [{ bucket_start: '2026-09-09T00:15:00Z', metrics: observed[0].metrics, health: observed[0].health }]
    api.getMatrix.mockResolvedValue({ coverage, items: observed })
    const wrapper = await setup()
    expect(wrapper.get('.monitor-value-unknown').text()).toBe('-')
    expect(wrapper.get('.monitor-observed-value').text()).toBe('0.00%')
    expect(wrapper.get('.monitor-status-badge').classes()).toContain('monitor-status-unknown')
    expect(wrapper.findAll('.timeline-bar').at(-1)!.classes()).toContain('health-unknown')
  })

  it('does not let cache-only healthy scores hide failures in low-volume historical buckets', async () => {
    const observed = rows()
    observed[0].metrics = { ...metrics(), request_count: 61, success_requests: 16, success_rate: 16 / 61, error_rate: 45 / 61 }
    observed[0].health = health('critical', 25)
    observed[0].buckets = [{ bucket_start: '2026-09-09T00:15:00Z', health: { ...health('healthy', 100), error_rate: 'unknown', ttft: 'unknown', minimum_sample: 50 }, metrics: { ...metrics(), request_count: 8, success_requests: 2, success_rate: 0.25, error_rate: 0.75 } }]
    api.getMatrix.mockResolvedValue({ coverage, items: observed })
    const wrapper = await setup()
    expect(wrapper.get('.monitor-status-badge').classes()).toContain('monitor-status-critical')
    expect(wrapper.findAll('.timeline-bar').at(-1)!.classes()).toContain('health-critical')
    expect(wrapper.findAll('.timeline-cell').at(-1)!.attributes('title')).toContain('channelMonitorV2.history.smallSample')
  })

  it.each([{ count: 24, seconds: 3600 }, { count: 30, seconds: 86400 }])('keeps all $count intervals in the same range as the card summary', async ({ count, seconds }) => {
    const start = Date.parse('2026-08-01T00:00:00Z')
    const fullCoverage = { ...coverage, requested_start: new Date(start).toISOString(), requested_end: new Date(start + count * seconds * 1000).toISOString(), bucket_seconds: seconds }
    api.getSnapshot.mockResolvedValue({ coverage: fullCoverage, config: { refresh_interval_seconds: 300 }, health: health('healthy', 88) })
    const observed = rows()
    observed[0].buckets = Array.from({ length: count }, (_, index) => ({ bucket_start: new Date(start + index * seconds * 1000).toISOString(), health: health('healthy', 100), metrics: metrics(index === 0 ? 1 : 0) }))
    api.getMatrix.mockResolvedValue({ coverage: fullCoverage, items: observed })
    const wrapper = await setup()
    const bars = wrapper.findAll('.timeline-bar')
    expect(bars).toHaveLength(count)
    expect(bars[0].classes()).toContain('health-critical')
    expect(bars.at(-1)!.classes()).toContain('health-healthy')
    expect(wrapper.get('.timeline-grid').attributes('style')).toContain(`--timeline-count: ${count}`)
  })

  it('marks delayed HTTP-successful data and leaves missing real rates unknown', async () => {
    api.getSnapshot.mockResolvedValue({ coverage: { ...coverage, aggregation_lag_seconds: 3600 }, config: { refresh_interval_seconds: 60 }, health: health('healthy', 100) })
    api.getMatrix.mockResolvedValue({ coverage, items: [{ ...rows()[0], metrics: { ...metrics(), success_rate: undefined }, health: health('healthy', 100) }] })
    const wrapper = await setup()
    expect(wrapper.text()).toContain('channelMonitorV2.history.delayed')
    expect(wrapper.get('.monitor-value-unknown').text()).toBe('-')
    expect(wrapper.get('.monitor-status-badge').classes()).toContain('monitor-status-unknown')
  })

  it('keeps card mode and filters in the shared URL when a range changes', async () => {
    const wrapper = await setup()
    const before = api.getMatrix.mock.calls.length
    await wrapper.findAll('button.tab')[1].trigger('click')
    expect(replace).toHaveBeenLastCalledWith({ query: expect.objectContaining({ view: 'cards', range: '24h', platform: 'openai' }) })
    expect(api.getMatrix).toHaveBeenCalledTimes(before)
    await new Promise(resolve => setTimeout(resolve, 220))
    await flushPromises()
    expect(replace).toHaveBeenLastCalledWith({ query: expect.objectContaining({ view: 'cards', range: '24h', platform: 'openai' }) })
    expect(wrapper.get('channel-monitor-view-switch-stub').attributes('current')).toBe('cards')
  })

  it('marks failed refreshes as stale and keeps the last observed colors', async () => {
    const wrapper = await setup()
    api.getMatrix.mockRejectedValueOnce(new Error('network unavailable'))
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('channelMonitorV2.refreshFailed')
    expect(wrapper.findAll('.timeline-bar')[16].classes()).toContain('health-critical')
    api.getMatrix.mockResolvedValue({ coverage, items: rows() })
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows confirmed idle intervals in green without changing real failures or hidden samples', async () => {
    const row = rows()[0]
    row.idle_bucket_starts = ['2026-09-08T23:50:00Z', '2026-09-09T00:10:00Z']
    api.getMatrix.mockResolvedValue({ coverage, items: [row] })
    const wrapper = await setup()
    const cells = wrapper.findAll('.timeline-cell')
    expect(cells.at(-6)!.get('.timeline-bar').classes()).toContain('health-healthy')
    expect(cells.at(-6)!.attributes('title')).toContain('channelMonitorV2.history.idle')
    expect(cells.at(-6)!.attributes('title')).not.toContain('%')
    expect(cells.at(-5)!.get('.timeline-bar').classes()).toContain('health-unknown')
    expect(cells.at(-2)!.get('.timeline-bar').classes()).toContain('health-critical')
    expect(wrapper.get('.monitor-value-healthy').text()).toBe('97.0%')
  })

  it('renders a sparse idle-only row without inventing a rate or completing a partial bucket', async () => {
    const row = { ...rows()[0], buckets: [], metrics: { ...metrics(), success_rate: 0 }, health: health('unknown'), idle_bucket_starts: ['2026-09-09T00:10:00Z'] }
    api.getMatrix.mockResolvedValue({ coverage: { ...coverage, requested_start: '2026-09-09T00:10:00Z', data_through: '2026-09-09T00:17:00Z' }, items: [row] })
    const wrapper = await setup()
    const bars = wrapper.findAll('.timeline-bar')
    expect(bars).toHaveLength(2)
    expect(bars[0].classes()).toContain('health-healthy')
    expect(bars[1].classes()).toContain('health-unknown')
    expect(wrapper.get('.monitor-value-unknown').text()).toBe('-')
  })

  it('does not report 100% success for a row with no observations', async () => {
    api.getMatrix.mockResolvedValue({ coverage, items: [{ ...rows()[0], metrics: { ...metrics(), success_rate: 0 }, health: health('unknown'), buckets: [] }] })
    const wrapper = await setup()
    expect(wrapper.get('.monitor-value-unknown').text()).toBe('-')
    expect(wrapper.findAll('.timeline-bar').every(bar => bar.classes().includes('health-unknown'))).toBe(true)
  })

  it('shows initial loading failure with retry instead of an empty-data claim', async () => {
    api.getMatrix.mockRejectedValueOnce(new Error('network unavailable'))
    const wrapper = await setup()
    expect(wrapper.get('[role="alert"]').text()).toContain('channelMonitorV2.refreshFailedEmpty')
    expect(wrapper.text()).not.toContain('channelMonitorV2.empty.title')
  })

  it('docks cleanly inside WorkspaceShell without TDZ errors and links authenticated empty state to /model-plaza', async () => {
    api.getMatrix.mockResolvedValue({ coverage, items: [] })
    const actionsHost = document.createElement('div')
    document.body.appendChild(actionsHost)
    const headerController = createWorkspaceHeaderController()
    headerController.setActionsTarget(actionsHost)
    const DockedEntry = defineComponent({
      setup() {
        provide(workspaceHeaderKey, headerController)
        provide(monitorDataKey, useMonitorData(ref(true), ref('cards')))
        return () => h(ChannelStatusCardsView)
      },
    })
    const wrapper = mount(DockedEntry, {
      global: {
        stubs: {
          AppLayout: { template: '<main><slot /></main>' },
          RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : JSON.stringify(to)"><slot /></a>' },
          Icon: true, LoadingSpinner: true, Select: true, FilterMultiSelect: true, ChannelMonitorViewSwitch: true,
        },
      },
    })
    mounted.push(wrapper)
    await flushPromises()
    expect(headerController.pageMeta.value?.title).toBe('nav.channelStatus')
    expect(actionsHost.querySelector('.pearl-service-actions')).not.toBeNull()
    const links = wrapper.findAll('a').map((a) => a.attributes('href'))
    expect(links).toContain('/model-plaza')
    expect(links).not.toContain('/catalog')
    actionsHost.remove()
  })
})
