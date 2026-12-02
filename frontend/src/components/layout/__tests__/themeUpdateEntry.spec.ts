import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { reactive } from 'vue'
import AppSidebar from '../AppSidebar.vue'
import VersionBadge from '@/components/common/VersionBadge.vue'
import { useUiTheme } from '@/theme/ui-theme-registry'

const app = reactive({ siteName: 'Sub2API', siteLogo: '', siteVersion: '0.2.21', sidebarScrollTop: 0, mobileOpen: false, backendModeEnabled: false, cachedPublicSettings: { custom_menu_items: [] }, setMobileOpen: vi.fn() })
const auth = reactive({ isAdmin: true, isSimpleMode: false, user: { id: 1, role: 'admin', username: 'Admin' } })
const settings = { customMenuItems: [], fetch: vi.fn(), opsMonitoringEnabled: true, paymentEnabled: true }
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth, useAdminSettingsStore: () => settings, useOnboardingStore: () => ({ isCurrentStep: () => false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({ canUseBatchImage: false, refreshBatchImageAccess: vi.fn() }) }))
vi.mock('@/utils/featureFlags', async original => ({ ...await original<typeof import('@/utils/featureFlags')>(), isFeatureFlagEnabled: () => true, makeSidebarFlag: () => () => true }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
let wrapper: ReturnType<typeof mount> | undefined
afterEach(() => { wrapper?.unmount(); auth.isAdmin = true })

describe('unified workspace branding', () => {
  it.each(['pearl', 'sub2api-original', 'space-relay', 'wasteland-industrial', 'cute-space', 'liquid-glass'] as const)('migrates %s to the same navigation and keeps one admin version entry', async theme => {
    useUiTheme().setUiTheme(theme)
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
    await router.push('/admin/dashboard')
    wrapper = mount(AppSidebar, { global: { plugins: [router], stubs: { VersionBadge: true, LocaleSwitcher: true } } })
    await flushPromises()
    expect(wrapper.findAll('.pearl-sidebar')).toHaveLength(1)
    expect(wrapper.get('.pearl-brand').attributes('href')).toBe('/admin/dashboard')
    expect(wrapper.get('.pearl-brand').text()).toBe('Sub2API')
    expect(wrapper.findAllComponents(VersionBadge)).toHaveLength(1)
    expect(wrapper.getComponent(VersionBadge).props('version')).toBe('0.2.21')
    auth.isAdmin = false
    await flushPromises()
    expect(wrapper.findComponent(VersionBadge).exists()).toBe(false)
    expect(wrapper.find('a[href="/admin/accounts"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/keys"]').exists()).toBe(true)
  })
})
