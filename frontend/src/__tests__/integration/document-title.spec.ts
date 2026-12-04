import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '@/App.vue'
import { i18n, loadLocaleMessages, setLocale } from '@/i18n'
import { setUiTheme } from '@/theme/ui-theme-registry'

const stores = vi.hoisted(() => ({
  app: {
    siteName: 'Tenant - API',
    siteLogo: '',
    cachedPublicSettings: null as { custom_menu_items?: [] } | null,
    fetchPublicSettings: vi.fn().mockResolvedValue(undefined),
    setMobileOpen: vi.fn(),
  },
  auth: {
    isAuthenticated: false,
    isAdmin: false,
  },
  subscriptions: {
    fetchActiveSubscriptions: vi.fn().mockResolvedValue(undefined),
    startPolling: vi.fn(),
    stopPolling: vi.fn(),
    clear: vi.fn(),
  },
  announcements: {
    fetchAnnouncements: vi.fn().mockResolvedValue(undefined),
    reset: vi.fn(),
  },
  adminCompliance: {
    fetchStatus: vi.fn().mockResolvedValue(undefined),
    requireAcknowledgement: vi.fn(),
    reset: vi.fn(),
  },
  adminSettings: {
    customMenuItems: [] as [],
    reset: vi.fn(),
  },
  payment: {
    reset: vi.fn(),
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => stores.app,
  useAuthStore: () => stores.auth,
  usePaymentStore: () => stores.payment,
  useSubscriptionStore: () => stores.subscriptions,
  useAnnouncementStore: () => stores.announcements,
  useAdminComplianceStore: () => stores.adminCompliance,
  useAdminSettingsStore: () => stores.adminSettings,
}))

vi.mock('@/stores/userDashboard', () => ({ useUserDashboardStore: () => ({ reset: vi.fn() }) }))
vi.mock('@/components/layout/PearlRouteOutlet.vue', () => ({ default: { render: () => null } }))
vi.mock('@/ui/pearl/motion/PearlNavigationProgress.vue', () => ({ default: { render: () => null } }))

vi.mock('@/stores/app', () => ({ useAppStore: () => stores.app }))

vi.mock('@/api/setup', () => ({
  getSetupStatus: vi.fn().mockResolvedValue({ needs_setup: false }),
}))

vi.mock('@/styles/ohlao-console-brutalist.css?inline', () => ({
  default: ':root[data-ui-theme="space-relay"] { --legacy-theme-test: 1; }',
}))

vi.mock('@/components/common/Toast.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/common/NavigationProgress.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/common/AnnouncementPopup.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/admin/AdminComplianceDialog.vue', () => ({ default: { render: () => null } }))

function createTitleRouter() {
  const EmptyView = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/dashboard',
        component: EmptyView,
        meta: { title: 'Dashboard', titleKey: 'dashboard.title' },
      },
      {
        path: '/keys',
        component: EmptyView,
        meta: { title: 'API Keys', titleKey: 'keys.title' },
      },
    ],
  })
}

async function mountAt(path: string): Promise<{ router: ReturnType<typeof createTitleRouter>, wrapper: VueWrapper }> {
  const router = createTitleRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    global: {
      plugins: [router, i18n],
    },
  })
  await flushPromises()
  return { router, wrapper }
}

describe('document title theme contract', () => {
  beforeAll(async () => {
    await Promise.all([loadLocaleMessages('en'), loadLocaleMessages('zh')])
    i18n.global.setLocaleMessage('en', {
      dashboard: { title: () => 'Dashboard' },
      keys: { title: () => 'API Keys' },
    })
    i18n.global.setLocaleMessage('zh', {
      dashboard: { title: () => '仪表盘' },
      keys: { title: () => 'API 密钥' },
    })
  })

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    stores.app.siteName = 'Tenant - API'
    document.title = ''
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('keeps the single Pearl theme free of retired styles', async () => {
    const { wrapper } = await mountAt('/dashboard')
    for (const theme of ['pearl', 'sub2api-original', 'space-relay'] as const) {
      setUiTheme(theme)
      await flushPromises()
      expect(document.title).toBe('Dashboard - Tenant - API')
      expect(document.querySelector('style[data-ohlao-legacy]')).toBeNull()
    }
    wrapper.unmount()
  })

  it('does not attach a stale legacy stylesheet after a theme change or unmount', async () => {
    setUiTheme('pearl')
    const { wrapper } = await mountAt('/dashboard')

    setUiTheme('sub2api-original')
    setUiTheme('pearl')
    await flushPromises()
    expect(document.querySelector('style[data-ohlao-legacy]')).toBeNull()

    setUiTheme('sub2api-original')
    wrapper.unmount()
    await flushPromises()
    expect(document.querySelector('style[data-ohlao-legacy]')).toBeNull()
  })

  it('keeps the configured brand through navigation and locale changes', async () => {
    setUiTheme('space-relay')
    const { router, wrapper } = await mountAt('/dashboard')

    expect(document.title).toBe('Dashboard - Tenant - API')

    await router.push('/keys')
    await flushPromises()
    expect(document.title).toBe('API Keys - Tenant - API')

    await setLocale('zh')
    await flushPromises()
    expect(document.title).toBe('API 密钥 - Tenant - API')

    wrapper.unmount()
  })

  it('keeps the configured brand when migrating retired theme preferences', async () => {
    setUiTheme('sub2api-original')
    const { wrapper } = await mountAt('/dashboard')

    expect(document.title).toBe('Dashboard - Tenant - API')

    for (const themeId of ['space-relay', 'wasteland-industrial', 'cute-space', 'liquid-glass'] as const) {
      setUiTheme(themeId)
      await flushPromises()
      expect(document.title).toBe('Dashboard - Tenant - API')
    }

    setUiTheme('sub2api-original')
    await flushPromises()
    expect(document.title).toBe('Dashboard - Tenant - API')

    wrapper.unmount()
  })
})
