import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { useAuthStore } from '../auth'
import { useAdminSettingsStore } from '../adminSettings'
import { usePaymentStore } from '../payment'
import { PAYMENT_RECOVERY_STORAGE_KEY } from '@/components/payment/paymentFlow'

const api = vi.hoisted(() => ({ getCurrentUser: vi.fn(), logout: vi.fn(), refreshToken: vi.fn(), getSettings: vi.fn(), getConfig: vi.fn() }))
vi.mock('@/api', () => ({
  authAPI: api,
  adminAPI: { settings: { getWorkspaceSettings: api.getSettings }, payment: { getConfig: api.getConfig } },
  isTotp2FARequired: () => false, passkeyAPI: {},
}))
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
let pinia: ReturnType<typeof createPinia>
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  pinia = createPinia(); setActivePinia(pinia)
  api.getConfig.mockResolvedValue({ data: { enabled: true } })
  api.logout.mockResolvedValue(undefined)
})
afterEach(() => { disposePinia(pinia); localStorage.clear() })

describe('workspace session cache ownership', () => {
  it('waits for the settings request already started by the shell', async () => {
    const first = deferred<object>()
    api.getSettings.mockReturnValueOnce(first.promise)
    const store = useAdminSettingsStore()
    const shell = store.fetch()
    let pageReady = false
    const page = store.fetch().then(() => { pageReady = true })
    await Promise.resolve(); await Promise.resolve()
    expect(pageReady).toBe(false)
    expect(api.getSettings).toHaveBeenCalledTimes(1)
    first.resolve({ ops_monitoring_enabled: false, payment_enabled: true })
    await Promise.all([shell, page])
    expect(pageReady).toBe(true)
    expect(store.opsMonitoringEnabled).toBe(false)
    expect(store.paymentEnabled).toBe(true)
    expect(api.getConfig).not.toHaveBeenCalled()
  })

  it('ignores old settings after reset while the new session is still loading', async () => {
    const a = deferred<object>(), b = deferred<object>()
    api.getSettings.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
    const store = useAdminSettingsStore()
    const old = store.fetch(); store.reset()
    const current = store.fetch()
    a.resolve({ custom_menu_items: [{ id: 'old' }] }); await old
    expect(store.customMenuItems).toEqual([])
    expect(store.loading).toBe(true)
    b.resolve({ custom_menu_items: [{ id: 'new' }] }); await current
    expect(store.customMenuItems).toEqual([{ id: 'new' }])
    expect(store.loading).toBe(false)
  })

  it.each(['success', 'unauthorized'] as const)('does not apply an old account refresh %s to a new identity', async outcome => {
    const old = deferred<any>()
    api.getCurrentUser.mockReturnValueOnce(old.promise)
    const store = useAuthStore()
    store.token = 'local-session-a'
    const request = store.refreshUser().catch(error => error)
    store.token = 'local-session-b'
    api.getCurrentUser.mockResolvedValueOnce({ data: { id: 2, role: 'user', balance: 20 } })
    await store.refreshUser()
    const stored = localStorage.getItem('auth_user')
    if (outcome === 'success') old.resolve({ data: { id: 1, role: 'admin', balance: 500 } })
    else old.reject({ status: 401 })
    await request
    expect(store.user?.id).toBe(2)
    expect(store.token).toBe('local-session-b')
    expect(localStorage.getItem('auth_user')).toBe(stored)
  })

  it('does not repopulate account data after logout or overwrite a newer refresh', async () => {
    const store = useAuthStore()
    store.token = 'local-session'
    const first = deferred<any>()
    api.getCurrentUser.mockReturnValueOnce(first.promise)
    const old = store.refreshUser()
    api.getCurrentUser.mockResolvedValueOnce({ data: { id: 1, balance: 10 } })
    await store.refreshUser()
    first.resolve({ data: { id: 1, balance: 100 } }); await old
    expect(store.user?.balance).toBe(10)
    const pending = deferred<any>()
    api.getCurrentUser.mockReturnValueOnce(pending.promise)
    const refresh = store.refreshUser()
    await store.logout()
    pending.resolve({ data: { id: 1, balance: 10 } }); await refresh
    expect(store.user).toBeNull()
    expect(localStorage.getItem('auth_user')).toBeNull()
  })

  it('clears stale refresh token immediately on 401 to stop refresh retry loops', async () => {
    localStorage.setItem('auth_token', 'expired-access-token')
    localStorage.setItem('auth_user', JSON.stringify({ id: 1, role: 'user' }))
    localStorage.setItem('refresh_token', 'stale-refresh-token')
    localStorage.setItem('token_expires_at', String(Date.now() - 10_000))
    api.refreshToken.mockRejectedValueOnce({ status: 401 })
    const store = useAuthStore()
    store.checkAuth()
    await Promise.resolve()
    await Promise.resolve()
    expect(api.refreshToken).toHaveBeenCalledOnce()
    expect(api.getCurrentUser).not.toHaveBeenCalled()
    expect(store.token).toBeNull()
    expect(localStorage.getItem('refresh_token')).toBeNull()
    expect(sessionStorage.getItem('auth_expired')).toBe('1')
  })

  it('clears payment recovery snapshot on logout and resets payment store state', async () => {
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify({ orderId: 123, userId: 1 }))
    const authStore = useAuthStore()
    authStore.token = 'session-a'
    await authStore.logout()
    expect(localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)).toBeNull()

    const paymentStore = usePaymentStore()
    paymentStore.currentOrder = { id: 123 } as any
    paymentStore.plans = [{ id: 1 } as any]
    paymentStore.configLoaded = true
    paymentStore.reset()
    expect(paymentStore.currentOrder).toBeNull()
    expect(paymentStore.plans).toEqual([])
    expect(paymentStore.config).toBeNull()
    expect(paymentStore.configLoaded).toBe(false)
  })
})
