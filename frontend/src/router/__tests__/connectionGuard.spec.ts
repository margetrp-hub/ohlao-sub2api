import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  guard: undefined as unknown as (to: unknown, from: unknown, next: (target?: unknown) => void) => Promise<void>,
  auth: { isAuthenticated: true, isAdmin: false, isSimpleMode: false, checkAuth: vi.fn() },
  app: { publicSettingsLoaded: true, cachedPublicSettings: { model_plaza_enabled: true, model_plaza_require_auth: false }, backendModeEnabled: false, fetchPublicSettings: vi.fn() }
}))
vi.mock('vue-router', () => ({ createWebHistory: vi.fn(), createRouter: () => ({ beforeEach: (guard: typeof state.guard) => { state.guard = guard }, beforeResolve: vi.fn(), afterEach: vi.fn(), onError: vi.fn() }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => state.app }))
vi.mock('@/stores/adminCompliance', () => ({ useAdminComplianceStore: vi.fn() }))
vi.mock('@/composables/useNavigationLoading', () => ({ useNavigationLoadingState: () => ({ startNavigation: vi.fn(), endNavigation: vi.fn() }) }))
vi.mock('@/composables/useRoutePrefetch', () => ({ useRoutePrefetch: vi.fn() }))
vi.mock('@/api/setup', () => ({ getSetupStatus: vi.fn() }))
import '../index'

beforeEach(() => {
  state.auth.isAuthenticated = true
  state.app.publicSettingsLoaded = true
  state.app.cachedPublicSettings.model_plaza_enabled = true
  state.app.cachedPublicSettings.model_plaza_require_auth = false
  state.app.fetchPublicSettings.mockReset()
})
const destination = { path: '/keys/connect', fullPath: '/keys/connect?model=a&group=11', meta: { requiresAuth: true } }
describe('real connection route guard', () => {
  it('redirects authenticated visitors to keys when the model catalog is disabled', async () => {
    state.app.cachedPublicSettings.model_plaza_enabled = false
    const next = vi.fn()
    await state.guard(destination, {}, next)
    expect(next).toHaveBeenCalledWith('/keys')
  })
  it('waits for settings on direct navigation before applying the toggle', async () => {
    state.app.publicSettingsLoaded = false
    state.app.fetchPublicSettings.mockImplementation(async () => { state.app.publicSettingsLoaded = true; state.app.cachedPublicSettings.model_plaza_enabled = false })
    const next = vi.fn()
    await state.guard(destination, {}, next)
    expect(state.app.fetchPublicSettings).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith('/keys')
  })
  it('keeps model/group through the login redirect', async () => {
    state.auth.isAuthenticated = false
    const next = vi.fn()
    await state.guard(destination, {}, next)
    expect(next).toHaveBeenCalledWith({ path: '/login', query: { redirect: destination.fullPath } })
  })
  it('allows enabled authenticated connection navigation', async () => {
    const next = vi.fn()
    await state.guard(destination, {}, next)
    expect(next).toHaveBeenCalledWith()
  })
  it.each(['/catalog', '/model-plaza'])('keeps catalog access rules on %s', async path => {
    const target = { path, fullPath: path, meta: { requiresAuth: false } }
    const next = vi.fn()
    state.auth.isAuthenticated = false
    state.app.cachedPublicSettings.model_plaza_require_auth = true
    await state.guard(target, {}, next)
    expect(next).toHaveBeenCalledWith({ path: '/login', query: { redirect: path } })
    next.mockClear()
    state.app.cachedPublicSettings.model_plaza_enabled = false
    await state.guard(target, {}, next)
    expect(next).toHaveBeenCalledWith('/home')
  })
})
