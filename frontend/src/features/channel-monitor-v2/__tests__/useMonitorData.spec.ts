import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { useMonitorData } from '../useMonitorData'

const api = vi.hoisted(() => ({ getDimensions: vi.fn(), getSnapshot: vi.fn(), getMatrix: vi.fn() }))
const showError = vi.hoisted(() => vi.fn())
vi.mock('@/api/channelMonitorV2', () => api)
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAdmin: false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ showError }) }))
let data: ReturnType<typeof useMonitorData>
let wrapper: ReturnType<typeof mount>
let hidden = false
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  api.getDimensions.mockResolvedValue({ platforms: [], groups: [], models: [] })
  api.getSnapshot.mockResolvedValue({ config: { refresh_interval_seconds: 60 } })
  api.getMatrix.mockResolvedValue({ items: [] })
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.restoreAllMocks() })
async function open(enabled = ref(true), viewMode = ref<'cards' | 'matrix'>('matrix')) {
  wrapper = mount(defineComponent({ setup() { data = useMonitorData(enabled, viewMode); return () => null } }))
  await flushPromises()
}
function visibility(value: boolean) { hidden = value; document.dispatchEvent(new Event('visibilitychange')) }

describe('monitor route data lifecycle', () => {
  it('does not fetch V2 data while V1 owns the route', async () => {
    await open(ref(false))
    expect(api.getSnapshot).not.toHaveBeenCalled()
  })
  it('pauses hidden polling, resumes once and does not replay missed ticks', async () => {
    await open()
    visibility(true)
    await vi.advanceTimersByTimeAsync(600_000)
    expect(api.getSnapshot).toHaveBeenCalledTimes(1)
    visibility(false)
    await vi.advanceTimersByTimeAsync(350)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(500)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
  })
  it('retains the successful snapshot on failure and recovers through the same refresh entry', async () => {
    await open()
    const previous = data.snapshot.value
    api.getSnapshot.mockRejectedValueOnce(new Error('network unavailable'))
    await data.reload()
    expect(data.loadError.value).toBe(true)
    expect(data.snapshot.value).toBe(previous)
    expect(showError).toHaveBeenCalledOnce()
    await data.reload()
    expect(data.loadError.value).toBe(false)
  })
  it('cancels stale filters immediately and loads dimensions only when the range changes', async () => {
    await open()
    let finish!: (value: unknown) => void
    api.getSnapshot.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const pending = data.reload()
    const signal = api.getSnapshot.mock.calls.at(-1)![2] as AbortSignal
    data.filter.value.platforms = ['gemini']
    await nextTick()
    expect(signal.aborted).toBe(true)
    finish({ stale: true })
    await pending
    expect(data.snapshot.value).not.toHaveProperty('stale')
    const count = api.getDimensions.mock.calls.length
    await vi.advanceTimersByTimeAsync(180)
    expect(api.getDimensions).toHaveBeenCalledTimes(count)
    expect(api.getSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ platforms: ['gemini'] }), false, expect.any(AbortSignal))
    data.filter.value.range = '24h'
    await nextTick()
    await vi.advanceTimersByTimeAsync(180)
    expect(api.getDimensions).toHaveBeenCalledTimes(count + 1)
  })
  it('refreshes a filter changed while hidden on return without waiting a full interval', async () => {
    await open()
    visibility(true)
    data.filter.value.platforms = ['anthropic']
    await nextTick()
    await vi.advanceTimersByTimeAsync(180)
    expect(api.getSnapshot).toHaveBeenCalledTimes(1)
    visibility(false)
    await vi.advanceTimersByTimeAsync(350)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
  })
  it('keeps bootstrap at ten seconds and returns to the configured cadence after completion', async () => {
    api.getSnapshot.mockResolvedValueOnce({ coverage: { bootstrap: { active: true } }, config: { refresh_interval_seconds: 60 } })
    await open()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(59_999)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.getSnapshot).toHaveBeenCalledTimes(3)
  })
  it('fetches matrix in cards view and reuses cached matrix when switching to matrix view', async () => {
    const viewMode = ref<'cards' | 'matrix'>('cards')
    await open(ref(true), viewMode)
    expect(api.getSnapshot).toHaveBeenCalledTimes(1)
    expect(api.getDimensions).toHaveBeenCalledTimes(1)
    expect(api.getMatrix).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api.getSnapshot).toHaveBeenCalledTimes(2)
    expect(api.getDimensions).toHaveBeenCalledTimes(1)
    expect(api.getMatrix).toHaveBeenCalledTimes(2)
    viewMode.value = 'matrix'
    await flushPromises()
    expect(api.getMatrix).toHaveBeenCalledTimes(2)
  })
})
