import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type NavigationGuard = (
  to: Record<string, any>,
  from: Record<string, any>,
  next: ReturnType<typeof vi.fn>
) => Promise<void>

const routerHarness = vi.hoisted(() => ({
  guard: null as NavigationGuard | null,
}))

const authStore = vi.hoisted(() => ({
  checkAuth: vi.fn(),
  isAuthenticated: true,
  isAdmin: false,
  isSimpleMode: false,
  hasPendingAuthSession: false,
}))

const appStore = vi.hoisted(() => ({
  siteName: 'Sub2API',
  backendModeEnabled: false,
  isSubsite: false,
  subsiteSelfApplyEnabled: true,
  publicSettingsLoaded: false,
  cachedPublicSettings: null as null | {
    payment_enabled?: boolean
    risk_control_enabled?: boolean
    subscription_enabled?: boolean
    ticket_enabled?: boolean
    team_enabled?: boolean
    affiliate_enabled?: boolean
    available_channels_enabled?: boolean
    subsite_enabled?: boolean
    subsite_self_apply_enabled?: boolean
    custom_menu_items?: []
  },
  fetchPublicSettings: vi.fn(),
}))

const adminSettingsStore = vi.hoisted(() => ({
  loaded: true,
  opsMonitoringEnabled: true,
  customMenuItems: [],
  fetch: vi.fn(),
}))

const subsiteAccessMock = vi.hoisted(() => ({
  checkSubsiteWorkspaceAccess: vi.fn().mockResolvedValue(false),
  loadSubsiteApplicationStatus: vi.fn().mockResolvedValue({ owned_subsite: null }),
}))

const batchImageAccessMock = vi.hoisted(() => ({
  checkBatchImageAccess: vi.fn().mockResolvedValue(false),
}))

const teamsApiMock = vi.hoisted(() => ({
  listMyTeams: vi.fn().mockResolvedValue([]),
}))

vi.mock('vue-router', () => ({
  createWebHistory: vi.fn(() => ({})),
  createRouter: vi.fn(() => ({
    beforeEach: vi.fn((guard: NavigationGuard) => {
      routerHarness.guard = guard
    }),
    beforeResolve: vi.fn(),
    afterEach: vi.fn(),
    onError: vi.fn(),
  })),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authStore,
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => appStore,
}))

vi.mock('@/stores/adminSettings', () => ({
  useAdminSettingsStore: () => adminSettingsStore,
}))

vi.mock('@/composables/useSubsiteWorkspaceAccess', () => subsiteAccessMock)
vi.mock('@/composables/useBatchImageAccess', () => batchImageAccessMock)
vi.mock('@/api/teams', () => teamsApiMock)

vi.mock('@/stores/adminCompliance', () => ({
  useAdminComplianceStore: () => ({
    initialized: true,
    fetchStatus: vi.fn(),
    requireAcknowledgement: vi.fn(),
  }),
}))

vi.mock('@/composables/useNavigationLoading', () => ({
  useNavigationLoadingState: () => ({
    startNavigation: vi.fn(),
    endNavigation: vi.fn(),
    isLoading: { value: false },
  }),
}))

vi.mock('@/composables/useRoutePrefetch', () => ({
  useRoutePrefetch: () => ({
    triggerPrefetch: vi.fn(),
    cancelPendingPrefetch: vi.fn(),
    resetPrefetchState: vi.fn(),
  }),
}))

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

function runGuard(meta: Record<string, unknown>, path: string) {
  if (!routerHarness.guard) {
    throw new Error('router guard was not registered')
  }

  const next = vi.fn()
  const navigation = routerHarness.guard(
    {
      path,
      fullPath: path,
      name: 'FeatureRoute',
      params: {},
      meta: { requiresAuth: true, ...meta },
    },
    {},
    next
  )
  return { navigation, next }
}

describe('feature route guard', () => {
  beforeAll(async () => {
    await import('@/router')
  })

  beforeEach(() => {
    authStore.isAuthenticated = true
    authStore.isAdmin = false
    authStore.isSimpleMode = false
    appStore.isSubsite = false
    appStore.subsiteSelfApplyEnabled = true
    appStore.publicSettingsLoaded = false
    appStore.cachedPublicSettings = null
    appStore.fetchPublicSettings.mockReset()
    adminSettingsStore.loaded = true
    adminSettingsStore.opsMonitoringEnabled = true
    adminSettingsStore.fetch.mockReset()
    subsiteAccessMock.checkSubsiteWorkspaceAccess.mockReset().mockResolvedValue(false)
    subsiteAccessMock.loadSubsiteApplicationStatus.mockReset().mockResolvedValue({ owned_subsite: null })
    batchImageAccessMock.checkBatchImageAccess.mockReset().mockResolvedValue(false)
    teamsApiMock.listMyTeams.mockReset().mockResolvedValue([])
  })

  it('waits for the first public-settings request before deciding payment access', async () => {
    const deferred = createDeferred<{ payment_enabled: boolean }>()
    appStore.fetchPublicSettings.mockImplementation(async () => {
      const settings = await deferred.promise
      appStore.cachedPublicSettings = settings
      appStore.publicSettingsLoaded = true
      return settings
    })

    const { navigation, next } = runGuard({ requiresPayment: true }, '/purchase')

    await vi.waitFor(() => expect(appStore.fetchPublicSettings).toHaveBeenCalledTimes(1))
    expect(next).not.toHaveBeenCalled()

    deferred.resolve({ payment_enabled: true })
    await navigation
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it.each([
    ['payment', { requiresPayment: true }, '/purchase'],
    ['risk control', { requiresRiskControl: true }, '/admin/risk-control'],
    ['subscription', { requiresSubscription: true }, '/subscriptions'],
  ])('does not treat a failed %s settings load as explicitly disabled', async (_name, meta, path) => {
    authStore.isAdmin = meta.requiresRiskControl === true
    appStore.fetchPublicSettings.mockResolvedValue(null)

    const { navigation, next } = runGuard(meta, path)
    await navigation

    expect(appStore.publicSettingsLoaded).toBe(false)
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it.each([
    ['payment', { requiresPayment: true }, { payment_enabled: false }, '/dashboard'],
    [
      'risk control',
      { requiresRiskControl: true },
      { risk_control_enabled: false },
      '/admin/settings',
    ],
    ['subscription', { requiresSubscription: true }, { subscription_enabled: false }, '/dashboard'],
  ])('redirects when loaded settings explicitly disable %s', async (_name, meta, settings, target) => {
    authStore.isAdmin = meta.requiresRiskControl === true
    appStore.cachedPublicSettings = settings
    appStore.publicSettingsLoaded = true

    const { navigation, next } = runGuard(meta, '/feature')
    await navigation

    expect(appStore.fetchPublicSettings).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith(target)
  })
})

describe('subscription route guard (opt-out flag)', () => {
  beforeEach(() => {
    authStore.isAdmin = false
    authStore.isSimpleMode = false
    appStore.publicSettingsLoaded = true
    appStore.fetchPublicSettings.mockReset()
  })

  it.each([
    ['missing key', {}],
    ['explicit true', { subscription_enabled: true }],
  ])('lets /subscriptions through when the flag is %s', async (_name, settings) => {
    appStore.cachedPublicSettings = settings

    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscriptions')
    await navigation

    expect(next).toHaveBeenCalledOnce()
    expect(next).toHaveBeenCalledWith()
  })

  it('sends admins to the admin dashboard when subscriptions are disabled', async () => {
    authStore.isAdmin = true
    appStore.cachedPublicSettings = { subscription_enabled: false }

    const { navigation, next } = runGuard({ requiresSubscription: true }, '/subscriptions')
    await navigation

    expect(next).toHaveBeenCalledWith('/admin/dashboard')
  })
})

describe('unified capability, subsite, simple-mode and backend-mode route guards', () => {
  beforeEach(() => {
    authStore.isAuthenticated = true
    authStore.isAdmin = false
    authStore.isSimpleMode = false
    appStore.isSubsite = false
    appStore.subsiteSelfApplyEnabled = true
    appStore.publicSettingsLoaded = true
    appStore.cachedPublicSettings = {
      payment_enabled: true,
      subscription_enabled: true,
      ticket_enabled: true,
      team_enabled: true,
      affiliate_enabled: true,
      available_channels_enabled: true,
      subsite_enabled: true,
      subsite_self_apply_enabled: true,
    }
    adminSettingsStore.loaded = true
    adminSettingsStore.opsMonitoringEnabled = true
  })

  it.each([
    ['/tickets', { ticket_enabled: false }],
    ['/team', { team_enabled: false }],
    ['/affiliate', { affiliate_enabled: false }],
    ['/affiliate/rebates', { affiliate_enabled: false }],
    ['/available-channels', { available_channels_enabled: false }],
    ['/subsite-admin', { subsite_enabled: false }],
    ['/subsite-admin/overview', { subsite_enabled: false }],
    ['/subsite-admin/channels', { subsite_enabled: false }],
    ['/subsite-apply', { subsite_enabled: false }],
  ])('blocks %s when its feature flag is disabled', async (path, overrides) => {
    appStore.cachedPublicSettings = {
      ...appStore.cachedPublicSettings,
      ...overrides,
    }
    const { navigation, next } = runGuard({}, path)
    await navigation
    expect(next).toHaveBeenCalledWith('/dashboard')
  })

  it('allows /subsite-admin only for main-site subsite owners', async () => {
    subsiteAccessMock.checkSubsiteWorkspaceAccess.mockResolvedValueOnce(false)
    let result = runGuard({}, '/subsite-admin')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/dashboard')

    subsiteAccessMock.checkSubsiteWorkspaceAccess.mockResolvedValueOnce(true)
    result = runGuard({}, '/subsite-admin')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith()

    subsiteAccessMock.checkSubsiteWorkspaceAccess.mockResolvedValueOnce(true)
    result = runGuard({}, '/subsite-admin/channels')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith()

    appStore.isSubsite = true
    result = runGuard({}, '/subsite-admin')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/dashboard')
  })

  it('blocks /subsite-apply for subsite owners and subsite users, while allowing team-conflict accounts to view precheck', async () => {
    subsiteAccessMock.loadSubsiteApplicationStatus.mockResolvedValueOnce({
      owned_subsite: { id: 1, status: 'active' },
    })
    let result = runGuard({}, '/subsite-apply')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/dashboard')

    subsiteAccessMock.loadSubsiteApplicationStatus.mockResolvedValueOnce({
      owned_subsite: null,
      ineligible_reason: 'subsite_user',
    })
    result = runGuard({}, '/subsite-apply')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/dashboard')

    subsiteAccessMock.loadSubsiteApplicationStatus.mockResolvedValueOnce({
      owned_subsite: null,
      ineligible_reason: 'team_conflict',
      can_apply: false,
    })
    result = runGuard({}, '/subsite-apply')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith()

    subsiteAccessMock.loadSubsiteApplicationStatus.mockResolvedValueOnce({ owned_subsite: null })
    result = runGuard({}, '/subsite-apply')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith()
  })

  it('blocks /batch-image without access and /admin/ops when ops monitoring is disabled', async () => {
    batchImageAccessMock.checkBatchImageAccess.mockResolvedValueOnce(false)
    let result = runGuard({}, '/batch-image')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/dashboard')

    authStore.isAdmin = true
    adminSettingsStore.opsMonitoringEnabled = false
    result = runGuard({ requiresAdmin: true }, '/admin/ops')
    await result.navigation
    expect(result.next).toHaveBeenCalledWith('/admin/dashboard')
  })

  it.each([
    '/purchase',
    '/orders',
    '/usage',
    '/batch-image',
    '/available-channels',
    '/affiliate',
    '/subsite-admin',
    '/subsite-apply',
    '/tickets',
    '/team',
  ])('blocks %s in simple mode for regular users', async (path) => {
    authStore.isSimpleMode = true
    const { navigation, next } = runGuard({}, path)
    await navigation
    expect(next).toHaveBeenCalledWith('/dashboard')
  })

  it.each([
    '/admin/users',
    '/admin/channels/pricing',
    '/admin/promo-codes',
    '/admin/affiliates/invites',
    '/admin/subsites',
    '/admin/tickets',
    '/admin/teams',
    '/admin/orders',
    '/admin/audit-logs',
  ])('blocks %s in simple mode for admins', async (path) => {
    authStore.isAdmin = true
    authStore.isSimpleMode = true
    const { navigation, next } = runGuard({ requiresAdmin: true }, path)
    await navigation
    expect(next).toHaveBeenCalledWith('/admin/dashboard')
  })

  it('enforces slash boundary and Stripe callback allowlist in backend mode', async () => {
    const { isBackendModePublicRouteAllowed } = await import('@/router')
    expect(isBackendModePublicRouteAllowed('/login', false)).toBe(true)
    expect(isBackendModePublicRouteAllowed('/loginfoo', false)).toBe(false)
    expect(isBackendModePublicRouteAllowed('/legal/privacy', false)).toBe(true)
    expect(isBackendModePublicRouteAllowed('/payment/stripe', false)).toBe(true)
    expect(isBackendModePublicRouteAllowed('/payment/stripe-popup', false)).toBe(true)
  })
})
