import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import DashboardView from '../DashboardView.vue'
import PearlAdminOverview from '@/ui/pearl/components/overview/PearlAdminOverview.vue'
import DateRangePicker from '@/components/common/DateRangePicker.vue'

const api = vi.hoisted(() => ({ snapshot: vi.fn(), trend: vi.fn(), ranking: vi.fn(), error: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { dashboard: { getSnapshotV2: api.snapshot, getUserUsageTrend: api.trend, getUserSpendingRanking: api.ranking } } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError: api.error }) }))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({ canUseBatchImage: false, refreshBatchImageAccess: vi.fn() }) }))
vi.mock('vue-router', async original => ({ ...await original<typeof import('vue-router')>(), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof shallowMount>
const result = (time: string) => ({ generated_at: time, stats: { stats_updated_at: '2026-11-10T00:00:00Z' }, trend: [], models: [] })
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  api.snapshot.mockResolvedValue(result('2026-11-10T00:01:00Z'))
  api.trend.mockResolvedValue({ trend: [] })
  api.ranking.mockResolvedValue({ ranking: [] })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.restoreAllMocks() })
async function open() {
  wrapper = shallowMount(DashboardView, { global: { stubs: { AppLayout: { template: '<div><slot /></div>' } } } })
  await flushPromises()
  return wrapper
}
describe('dashboard accepted snapshot ownership', () => {
  it('updates the timestamp for date changes, discards an older response and retains the timestamp on failed refresh', async () => {
    await open()
    expect(wrapper.getComponent(PearlAdminOverview).props('snapshotAt')).toBe('2026-11-10T00:01:00Z')
    let finish!: (value: unknown) => void
    api.snapshot.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const picker = wrapper.getComponent(DateRangePicker)
    picker.vm.$emit('update:start-date', '2026-11-08')
    picker.vm.$emit('change', { startDate: '2026-11-08', endDate: '2026-11-10' })
    await flushPromises()
    api.snapshot.mockResolvedValueOnce(result('2026-11-10T00:03:00Z'))
    picker.vm.$emit('update:start-date', '2026-11-09')
    picker.vm.$emit('change', { startDate: '2026-11-09', endDate: '2026-11-10' })
    await flushPromises()
    finish(result('2026-11-10T00:02:00Z'))
    await flushPromises()
    expect(wrapper.getComponent(PearlAdminOverview).props('snapshotAt')).toBe('2026-11-10T00:03:00Z')
    api.snapshot.mockRejectedValueOnce(new Error('offline'))
    await wrapper.get('.instrument-filter-panel button').trigger('click')
    await flushPromises()
    expect(wrapper.getComponent(PearlAdminOverview).props()).toMatchObject({ snapshotAt: '2026-11-10T00:03:00Z', snapshotError: true })
  })
  it('polls visible snapshots, pauses in background, resumes on return and stops on unmount', async () => {
    await open()
    api.snapshot.mockResolvedValue(result('2026-11-10T00:04:00Z'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api.snapshot).toHaveBeenCalledTimes(2)
    expect(wrapper.getComponent(PearlAdminOverview).props('snapshotAt')).toBe('2026-11-10T00:04:00Z')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api.snapshot).toHaveBeenCalledTimes(2)
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(api.snapshot).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api.snapshot).toHaveBeenCalledTimes(3)
  })
})
