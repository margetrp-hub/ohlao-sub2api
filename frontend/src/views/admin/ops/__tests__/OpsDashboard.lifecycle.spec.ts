import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import OpsDashboard from '../OpsDashboard.vue'

const state = vi.hoisted(() => ({
  settings: { fetch: vi.fn(), opsMonitoringEnabled: true },
  api: Object.fromEntries(['getAdvancedSettings', 'getMetricThresholds', 'getDashboardSnapshotV2', 'getSwitchRateTrend', 'getLatencyHistogram', 'getErrorDistribution', 'getDashboardOverview', 'getThroughputTrend', 'getErrorTrend'].map(name => [name, vi.fn()])),
}))
vi.mock('@/stores', () => ({ useAdminSettingsStore: () => state.settings, useAppStore: () => ({ showError: vi.fn() }) }))
vi.mock('@/api/admin/ops', () => ({ opsAPI: state.api, default: state.api }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(yes => { resolve = yes })
  return { promise, resolve }
}
const advanced = { auto_refresh_enabled: true, auto_refresh_interval_seconds: 2, display_alert_events: false, display_openai_token_stats: false }
let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  state.settings.opsMonitoringEnabled = true
  state.settings.fetch.mockResolvedValue(undefined)
  for (const method of Object.values(state.api)) method.mockResolvedValue(null)
  state.api.getAdvancedSettings.mockResolvedValue(advanced)
  state.api.getDashboardSnapshotV2.mockResolvedValue({ overview: null, throughput_trend: null, error_trend: null })
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined; vi.useRealTimers() })
async function start() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
  await router.push('/admin/ops')
  wrapper = shallowMount(OpsDashboard, { global: { plugins: [router], renderStubDefaultSlot: true } })
  await flushPromises()
  return router
}
function leave() { wrapper!.unmount(); wrapper = undefined }

describe('OPS page disposal', () => {
  it('does not redirect or start requests after leaving during settings initialization', async () => {
    const pending = deferred<void>()
    state.settings.fetch.mockReturnValueOnce(pending.promise)
    const router = await start()
    leave()
    await router.push('/keys')
    state.settings.opsMonitoringEnabled = false
    pending.resolve(); await flushPromises()
    expect(router.currentRoute.value.path).toBe('/keys')
    expect(state.api.getAdvancedSettings).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not restart the countdown when presentation settings arrive after unmount', async () => {
    const pending = deferred<typeof advanced>()
    state.api.getAdvancedSettings.mockReturnValueOnce(pending.promise)
    await start(); leave()
    pending.resolve(advanced); await flushPromises()
    await vi.advanceTimersByTimeAsync(8000)
    expect(state.api.getDashboardSnapshotV2).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts an active snapshot and does not spawn deferred panels or polling after it settles', async () => {
    const pending = deferred<object>()
    state.api.getDashboardSnapshotV2.mockReturnValueOnce(pending.promise)
    await start()
    const signal = state.api.getDashboardSnapshotV2.mock.calls[0][1].signal as AbortSignal
    leave()
    expect(signal.aborted).toBe(true)
    pending.resolve({ overview: null, throughput_trend: null, error_trend: null }); await flushPromises()
    await vi.advanceTimersByTimeAsync(8000)
    expect(state.api.getLatencyHistogram).not.toHaveBeenCalled()
    expect(state.api.getErrorDistribution).not.toHaveBeenCalled()
    expect(state.api.getDashboardSnapshotV2).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('polls on the active page and stops after leaving, including a fresh re-entry', async () => {
    await start()
    expect(state.api.getDashboardSnapshotV2).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3500)
    expect(state.api.getDashboardSnapshotV2).toHaveBeenCalledTimes(2)
    leave()
    await vi.advanceTimersByTimeAsync(8000)
    expect(state.api.getDashboardSnapshotV2).toHaveBeenCalledTimes(2)
    await start()
    expect(state.api.getDashboardSnapshotV2).toHaveBeenCalledTimes(3)
    leave()
    expect(vi.getTimerCount()).toBe(0)
  })
})
