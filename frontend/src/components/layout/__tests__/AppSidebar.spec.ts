import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppSidebar from '../AppSidebar.vue'
import { setOwnedSubsiteAccess } from '@/composables/useSubsiteWorkspaceAccess'
import type { CustomMenuItem } from '@/types'

const app = reactive({ siteName: 'Test', siteLogo: '', siteVersion: '', mobileOpen: false, backendModeEnabled: false, sidebarScrollTop: 0, isSubsite: false, subsiteSelfApplyEnabled: true, cachedPublicSettings: { subscription_enabled: true, payment_enabled: true, payment_balance_disabled: false, mcp_enabled: true, subsite_enabled: true, subsite_self_apply_enabled: true, team_enabled: true, custom_menu_items: [] as CustomMenuItem[] }, setMobileOpen: vi.fn() })
const auth = reactive({ isAdmin: true, isSimpleMode: false, user: { id: 7, role: 'user', username: 'Admin' } as { id?: number; role?: string; username: string } })
const adminSettings = { customMenuItems: [], fetch: vi.fn(), opsMonitoringEnabled: true, paymentEnabled: true }
const getApplicationStatusMock = vi.fn().mockResolvedValue({ owned_subsite: null })
vi.mock('@/api/subsiteApplication', () => ({
  subsiteApplicationAPI: { getApplicationStatus: (...args: unknown[]) => getApplicationStatusMock(...args) },
  default: { getApplicationStatus: (...args: unknown[]) => getApplicationStatusMock(...args) },
  getApplicationStatus: (...args: unknown[]) => getApplicationStatusMock(...args),
}))
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth, useAdminSettingsStore: () => adminSettings, useOnboardingStore: () => ({ isCurrentStep: () => false }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/composables/useBatchImageAccess', () => ({ useBatchImageAccess: () => ({ canUseBatchImage: ref(false) }) }))
vi.mock('vue-i18n', async original => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
let view: VueWrapper
beforeEach(() => {
  getApplicationStatusMock.mockReset().mockResolvedValue({ owned_subsite: null })
  Object.assign(auth, { isAdmin: true, isSimpleMode: false, user: { id: 7, role: 'user', username: 'Admin' } })
  Object.assign(app, { isSubsite: false, subsiteSelfApplyEnabled: true })
  Object.assign(app.cachedPublicSettings, { subscription_enabled: true, mcp_enabled: true, payment_balance_disabled: false, subsite_enabled: true, subsite_self_apply_enabled: true, team_enabled: true, custom_menu_items: [] })
  setOwnedSubsiteAccess(false)
})
afterEach(() => view?.unmount())
async function render() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
  await router.push('/subscriptions')
  view = mount(AppSidebar, { global: { plugins: [router], stubs: { VersionBadge: true, LocaleSwitcher: true } } })
  await flushPromises()
  return view.get('.pearl-sidebar')
}

describe('current navigation preserves upstream access rules', () => {
  it('updates subscription entries and purchase labels without rebuilding navigation', async () => {
    const sidebar = await render()
    expect(sidebar.find('a[href="/subscriptions"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/admin/subscriptions"]').exists()).toBe(true)
    app.cachedPublicSettings.subscription_enabled = false
    await flushPromises()
    expect(view.get('.pearl-sidebar').element).toBe(sidebar.element)
    expect(sidebar.find('a[href="/subscriptions"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/admin/subscriptions"]').exists()).toBe(false)
    expect(sidebar.get('a[href="/purchase"]').text()).toContain('nav.recharge')
    app.cachedPublicSettings.subscription_enabled = true
    app.cachedPublicSettings.payment_balance_disabled = true
    await flushPromises()
    expect(sidebar.get('a[href="/purchase"]').text()).toContain('nav.subscribe')
  })

  it('removes administrator and MCP entries when access changes', async () => {
    const sidebar = await render()
    expect(sidebar.find('a[href="/admin/accounts"]').exists()).toBe(true)
    auth.isAdmin = false
    app.cachedPublicSettings.mcp_enabled = false
    await flushPromises()
    expect(sidebar.find('a[href="/admin/accounts"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/settings/mcp"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/keys"]').exists()).toBe(true)
    auth.isSimpleMode = true
    await flushPromises()
    expect(sidebar.find('a[href="/usage"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/keys"]').exists()).toBe(true)
  })

  it('preserves custom SVG colors while stripping executable markup', async () => {
    app.cachedPublicSettings.custom_menu_items = [{ id: 'sample', label: 'Custom', url: 'https://example.invalid', visibility: 'user', sort_order: 0, icon_svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#ff6600" stroke="#112233" d="M0 0h10v10z" onclick="alert(1)"/></svg>' } as CustomMenuItem]
    const sidebar = await render()
    const path = sidebar.get('a[href="/custom/sample"] svg path')
    expect(path.attributes('fill')).toBe('#ff6600')
    expect(path.attributes('stroke')).toBe('#112233')
    expect(path.attributes('onclick')).toBeUndefined()
  })

  it('hides subsite workspace for non-owners and switches mutually with team', async () => {
    auth.isAdmin = false
    const sidebar = await render()
    expect(sidebar.find('a[href="/subsite-admin/overview"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/subsite-admin/channels"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/subsite-apply"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/team"]').exists()).toBe(true)

    setOwnedSubsiteAccess(true)
    await flushPromises()
    expect(sidebar.find('a[href="/subsite-admin/overview"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-admin/site"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-admin/channels"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-admin/users"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-admin/finance"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-admin/support"]').exists()).toBe(true)
    expect(sidebar.find('a[href="/subsite-apply"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/team"]').exists()).toBe(false)

    setOwnedSubsiteAccess(false)
    app.isSubsite = true
    app.cachedPublicSettings.team_enabled = false
    await flushPromises()
    expect(sidebar.find('a[href="/subsite-apply"]').exists()).toBe(false)
    expect(sidebar.find('a[href="/team"]').exists()).toBe(false)
  })
})
