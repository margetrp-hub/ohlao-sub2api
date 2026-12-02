import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { createVisiblePolling } from '@/utils/visiblePolling'
import { useAuthStore } from '../auth'
import { useSubscriptionStore } from '../subscriptions'

const api = vi.hoisted(() => ({ getCurrentUser: vi.fn(), getActiveSubscriptions: vi.fn() }))
vi.mock('@/api', () => ({ authAPI: api, isTotp2FARequired: () => false, passkeyAPI: {} }))
vi.mock('@/api/subscriptions', () => ({ default: api }))
let pinia: ReturnType<typeof createPinia>
let hidden = false
const identity = { id: 7, role: 'user', balance: 10 }
function visibility(value: boolean) { hidden = value; document.dispatchEvent(new Event('visibilitychange')) }
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-13T08:00:00Z'))
  vi.resetAllMocks(); localStorage.clear(); hidden = false
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  pinia = createPinia(); setActivePinia(pinia)
  api.getCurrentUser.mockResolvedValue({ data: { ...identity } })
  api.getActiveSubscriptions.mockResolvedValue([])
})
afterEach(() => { disposePinia(pinia); vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear() })

describe('workspace background recovery', () => {
  it('pauses global reads while hidden and resumes stale data once, without replacing unchanged user state', async () => {
    localStorage.setItem('auth_token', 'local-test-session')
    localStorage.setItem('auth_user', JSON.stringify(identity))
    const auth = useAuthStore(), subscriptions = useSubscriptionStore()
    auth.checkAuth(); await subscriptions.fetchActiveSubscriptions(); subscriptions.startPolling()
    await vi.advanceTimersByTimeAsync(0)
    const currentUser = auth.user
    const currentSubscriptions = subscriptions.activeSubscriptions
    visibility(true)
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(1)
    visibility(false)
    await vi.advanceTimersByTimeAsync(349)
    expect(api.getCurrentUser).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(api.getCurrentUser).toHaveBeenCalledTimes(2)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(550)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(2)
    expect(auth.user).toBe(currentUser)
    expect(subscriptions.activeSubscriptions).toBe(currentSubscriptions)
    for (let i = 0; i < 4; i++) { visibility(true); visibility(false) }
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.getCurrentUser).toHaveBeenCalledTimes(2)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(2)
  })

  it('joins forced subscription reads, preserves prior values on failure and permits retry', async () => {
    const subscriptions = useSubscriptionStore()
    await subscriptions.fetchActiveSubscriptions()
    let reject!: (error: Error) => void
    api.getActiveSubscriptions.mockImplementationOnce(() => new Promise((_, no) => { reject = no }))
    const first = subscriptions.fetchActiveSubscriptions(true).catch(error => error)
    const second = subscriptions.fetchActiveSubscriptions(true).catch(error => error)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(2)
    reject(new Error('temporary'))
    await Promise.all([first, second])
    expect(subscriptions.activeSubscriptions).toEqual([])
    expect(subscriptions.loaded).toBe(true)
    await subscriptions.fetchActiveSubscriptions(true)
    expect(api.getActiveSubscriptions).toHaveBeenCalledTimes(3)
  })

  it('does not queue missed ticks during a slow request or revive a stopped poller', async () => {
    let resolve!: () => void
    const refresh = vi.fn(() => new Promise<void>(yes => { resolve = yes }))
    const polling = createVisiblePolling({ intervalMs: 1000, refresh, isStale: () => true })
    polling.start()
    await vi.advanceTimersByTimeAsync(1000)
    visibility(true)
    await vi.advanceTimersByTimeAsync(60_000)
    visibility(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(refresh).toHaveBeenCalledTimes(1)
    polling.stop(); resolve()
    await vi.advanceTimersByTimeAsync(60_000)
    visibility(true); visibility(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('recovers a failed profile refresh on the next visible interval', async () => {
    localStorage.setItem('auth_token', 'local-test-session')
    localStorage.setItem('auth_user', JSON.stringify(identity))
    const auth = useAuthStore(); auth.checkAuth()
    await vi.advanceTimersByTimeAsync(0)
    api.getCurrentUser.mockRejectedValueOnce(new Error('offline'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(auth.user).toMatchObject(identity)
    api.getCurrentUser.mockResolvedValueOnce({ data: { ...identity, balance: 12 } })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(auth.user?.balance).toBe(12)
  })
})
