import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, provide, reactive, ref } from 'vue'
import type { MonitorMetric } from '@/api/channelMonitorV2'
import ChannelStatusV2View from '../ChannelStatusV2View.vue'
import { monitorDataKey, useMonitorData } from '@/features/channel-monitor-v2/useMonitorData'
const MonitorEntry = defineComponent({ setup() { provide(monitorDataKey, useMonitorData(ref(true))); return () => h(ChannelStatusV2View) } })

const api = vi.hoisted(() => ({ getDimensions: vi.fn(), getSnapshot: vi.fn(), getMatrix: vi.fn(), getModels: vi.fn(), getErrors: vi.fn(), getUsers: vi.fn() }))
const replace = vi.hoisted(() => vi.fn())
const viewer = reactive({ isAdmin: false })
const app = reactive({ cachedPublicSettings: { channel_monitor_hide_user_ranking: true }, showError: vi.fn() })
vi.mock('@/api/channelMonitorV2', () => api)
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<main><slot /></main>' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: { view: 'matrix', tab: 'users' } }), useRouter: () => ({ replace }) }))
vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, te: () => true, locale: ref('en-US') }),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => viewer }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))

const metrics: MonitorMetric = {
  request_count: 0, success_requests: 0, error_requests: 0, token_count: 0, rpm: 0, tpm: 0,
  error_rate: 0, success_rate: 1, cache_rate: 0.6, cache_rate_numerator: 0, cache_rate_denominator: 0,
  ttft: { sample_count: 0, avg_ms: null, p50_ms: null, p95_ms: null },
  duration: { sample_count: 0, avg_ms: 500, p50_ms: 500, p95_ms: 500 },
}
const health = { overall: 'healthy', error_rate: 'healthy', ttft: 'critical', minimum_sample: 20, score: 90, ttft_score: null }
const coverage = { requested_start: '2026-09-09T00:00:00Z', requested_end: '2026-09-09T01:30:00Z', data_through: '2026-09-09T01:30:00Z', coverage_complete: true, bucket_seconds: 300 }
const mounted: ReturnType<typeof mount>[] = []
async function setup() {
  const wrapper = mount(MonitorEntry, { global: { stubs: {
    Icon: true, LoadingSpinner: true, Select: true, FilterMultiSelect: true,
    MetricCell: true, MonitorRankBadge: true, MonitorTrendChart: true, RelayPulseMatrix: true, ChannelMonitorViewSwitch: true,
  } } })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.clearAllMocks()
  viewer.isAdmin = false
  app.cachedPublicSettings.channel_monitor_hide_user_ranking = true
  api.getDimensions.mockResolvedValue({ platforms: [], groups: [], models: [] })
  api.getSnapshot.mockResolvedValue({ metrics, health, coverage, trend: [], config: { refresh_interval_seconds: 300 } })
  api.getMatrix.mockResolvedValue({ coverage, items: [] })
  api.getModels.mockResolvedValue({ items: [{ platform: 'minimax', model: 'MiniMax-M2.5', metrics, health }] })
  api.getErrors.mockResolvedValue({ items: [] })
  api.getUsers.mockResolvedValue({ items: [{ rank: 1, display_label: 'Visible rank', metrics }] })
})
afterEach(() => mounted.splice(0).forEach(wrapper => wrapper.unmount()))

describe('channel monitor v0.2.4 compatibility', () => {
  it('never requests hidden user ranking through a direct tab=users URL', async () => {
    const wrapper = await setup()
    expect(api.getUsers).not.toHaveBeenCalled()
    expect(api.getModels).toHaveBeenCalled()
    expect(wrapper.findAll('[role="tab"]').map(tab => tab.text())).toEqual(['channelMonitorV2.tabs.models', 'channelMonitorV2.tabs.errors'])
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('channelMonitorV2.tabs.models')
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(api.getUsers).not.toHaveBeenCalled()
  })

  it('allows administrators to inspect ranking despite the public hide setting', async () => {
    viewer.isAdmin = true
    const wrapper = await setup()
    expect(api.getUsers).toHaveBeenCalledWith(expect.anything(), true, expect.any(AbortSignal))
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('channelMonitorV2.tabs.users')
    expect(wrapper.text()).toContain('Visible rank')
  })

  it('leaves ranking immediately when the public setting hides it', async () => {
    app.cachedPublicSettings.channel_monitor_hide_user_ranking = false
    const wrapper = await setup()
    expect(api.getUsers).toHaveBeenCalledTimes(1)
    app.cachedPublicSettings.channel_monitor_hide_user_ranking = true
    await flushPromises()
    expect(wrapper.text()).not.toContain('Visible rank')
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('channelMonitorV2.tabs.models')
    expect(replace).toHaveBeenLastCalledWith({ query: expect.objectContaining({ tab: 'models' }) })
    await wrapper.get('button[title="common.refresh"]').trigger('click')
    await flushPromises()
    expect(api.getUsers).toHaveBeenCalledTimes(1)
  })

  it('keeps no-sample TTFT neutral in both KPI and the model status dot', async () => {
    const wrapper = await setup()
    const ttft = wrapper.findAllComponents({ name: 'MetricCell' }).find(cell => cell.props('label') === 'channelMonitorV2.metrics.ttftP50')!
    expect(ttft.props('state')).toBe('unknown')
    expect(ttft.props('value')).toBe('-')
    expect(wrapper.get('tbody .status-dot').classes()).toContain('health-healthy')
    expect(app.showError).not.toHaveBeenCalled()
  })
})
