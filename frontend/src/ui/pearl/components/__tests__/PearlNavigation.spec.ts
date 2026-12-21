import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import PearlNavigation from '../PearlNavigation.vue'
import { setPearlPalette } from '../../appearance'
import type { WorkspaceNavItem } from '@/theme/workspace-navigation'

const app = reactive({
  siteName: 'Configured Site', siteLogo: '', siteVersion: '', cachedPublicSettings: {}, mobileOpen: false, sidebarCollapsed: false, sidebarScrollTop: 0,
  setMobileOpen: (open: boolean) => { app.mobileOpen = open }
})
const auth = { user: { username: 'Preview', email: 'preview@example.invalid' }, logout: vi.fn(async () => {}) }
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))

const item = (path: string, label = path): WorkspaceNavItem => ({ path, label, icon: null })
const items: WorkspaceNavItem[] = [
  item('/admin/risk-control', '内容审计'), item('/admin/prompt-audit', '提示词审计'), item('/admin/audit-logs', '操作日志'),
  item('/admin/orders/dashboard', '支付概览'), item('/admin/orders', '订单管理'), item('/admin/orders/plans', '订阅套餐'),
  item('/admin/channels/pricing', '渠道定价'), item('/admin/channels/monitor', '渠道监控'),
  item('/admin/affiliates/invites', '邀请记录'), item('/admin/affiliates/rebates', '返利记录'), item('/admin/affiliates/transfers', '提现记录'),
  item('/dashboard', '个人总览'), item('/usage', '使用记录'), item('/keys', 'API 密钥'), item('/batch-image', '生图 / 视频'),
  item('/purchase', '充值/订阅'), { ...item('/custom/payment-existing', '在线充值（备用）'), workspace: 'purchase' }
]
let view: VueWrapper | undefined
beforeEach(() => { app.mobileOpen = false; app.sidebarCollapsed = false; app.sidebarScrollTop = 0; setPearlPalette('liquid-glass'); auth.logout.mockClear() })
afterEach(() => { view?.unmount(); view = undefined; setPearlPalette('liquid-glass'); vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function openNavigation(path: string) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }] })
  await router.push(path)
  await router.isReady()
  view = mount(PearlNavigation, {
    attachTo: document.body,
    props: { items, admin: true, homePath: '/admin/dashboard' },
    global: { plugins: [router], stubs: { LocaleSwitcher: true, VersionBadge: true, PearlBrandMark: true, DialogPortal: { template: '<div><slot /></div>' }, DropdownMenuPortal: { template: '<div><slot /></div>' } } }
  })
  await flushPromises()
  return { view, router }
}

describe('Pearl navigation groups', () => {
  it('closes profile and mobile overlays after navigation from browser history or elsewhere', async () => {
    const { view, router } = await openNavigation('/dashboard')
    await view.get('.pearl-profile').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(view.find('.pearl-profile-menu').exists()).toBe(true)
    await router.push('/keys'); await flushPromises()
    expect(view.find('.pearl-profile-menu').exists()).toBe(false)
    app.mobileOpen = true; await flushPromises()
    router.back(); await flushPromises()
    expect(router.currentRoute.value.path).toBe('/dashboard')
    expect(app.mobileOpen).toBe(false)
  })
  it('stores the visible scroller position and restores it when returning from a public screen', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return (this.classList.contains('pearl-nav-scroll') ? { top: 0, bottom: 200 } : { top: 20, bottom: 60 }) as DOMRect
    })
    let result = await openNavigation('/dashboard')
    const nav = result.view.get('.pearl-sidebar .pearl-nav-scroll').element as HTMLElement
    nav.scrollTop = 180
    await result.view.get('.pearl-sidebar .pearl-nav-scroll').trigger('scroll')
    expect(app.sidebarScrollTop).toBe(180)
    result.view.unmount(); view = undefined
    result = await openNavigation('/dashboard')
    expect((result.view.get('.pearl-sidebar .pearl-nav-scroll').element as HTMLElement).scrollTop).toBe(180)
  })
  it('reveals a route changed elsewhere inside only the navigation scroller and leaves manual scrolling alone', async () => {
    const observations: Array<{ target?: Element; callback: IntersectionObserverCallback; disconnect: ReturnType<typeof vi.fn> }> = []
    vi.stubGlobal('IntersectionObserver', class {
      record: typeof observations[number]
      constructor(callback: IntersectionObserverCallback) { this.record = { callback, disconnect: vi.fn() }; observations.push(this.record) }
      observe(target: Element) { this.record.target = target }
      disconnect() { this.record.disconnect() }
    })
    const { view, router } = await openNavigation('/dashboard')
    const nav = view.get('.pearl-sidebar .pearl-nav-scroll').element as HTMLElement
    Object.defineProperty(nav, 'clientHeight', { configurable: true, value: 140 })
    vi.spyOn(nav, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 140 } as DOMRect)
    const link = view.get('.pearl-sidebar a[href="/usage"]').element
    vi.spyOn(link, 'getBoundingClientRect').mockReturnValue({ top: 300, bottom: 338 } as DOMRect)
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await router.push('/usage')
    await flushPromises()
    const observation = [...observations].reverse().find(entry => entry.target === link)!
    observation.callback([{ rootBounds: { top: 0, bottom: 140, height: 140 }, boundingClientRect: { top: 300, bottom: 338 } } as IntersectionObserverEntry], {} as IntersectionObserver)
    expect(nav.scrollTop).toBe(206)
    expect(observation.disconnect).toHaveBeenCalled()
    expect(windowScroll).not.toHaveBeenCalled()
    nav.scrollTop = 30
    await flushPromises()
    expect(nav.scrollTop).toBe(30)
  })
  it('opens invitation cashback for its active route and retains all three original records', async () => {
    const { view } = await openNavigation('/admin/affiliates/rebates')
    const group = view.get('.pearl-sidebar [data-group="admin:affiliate-menu"]')
    expect(group.get('button').text()).toBe('邀请返现')
    expect(group.get('button').attributes('aria-expanded')).toBe('true')
    expect(group.findAll('a').map(link => link.attributes('href'))).toEqual(['/admin/affiliates/invites', '/admin/affiliates/rebates', '/admin/affiliates/transfers'])
    expect(group.get('a[aria-current="page"]').text()).toContain('返利记录')
    app.mobileOpen = true
    await flushPromises()
    expect(view.get('.pearl-mobile-navigation [data-group="admin:affiliate-menu"] button').attributes('aria-expanded')).toBe('true')
  })

  it('opens the active group, lets users collapse it, then opens the new active route group', async () => {
    const { view, router } = await openNavigation('/admin/prompt-audit')
    const sidebar = view.get('.pearl-sidebar')
    const audit = sidebar.get('[data-group="admin:system-menu"]')
    expect(audit.get('button').attributes('aria-expanded')).toBe('true')
    expect(audit.get('a[aria-current="page"]').attributes('href')).toBe('/admin/prompt-audit')
    await audit.get('button').trigger('click')
    expect(audit.get('button').attributes('aria-expanded')).toBe('false')
    await router.push('/admin/orders/plans/31')
    await flushPromises()
    const payments = sidebar.get('[data-group="admin:billing-menu"]')
    expect(payments.get('button').attributes('aria-expanded')).toBe('true')
    expect(payments.get('a[aria-current="page"]').attributes('href')).toBe('/admin/orders/plans')
  })

  it('merges backup recharge and redeem into first purchase entry and orders top four user items', async () => {
    const { view } = await openNavigation('/redeem')
    const sidebar = view.get('.pearl-sidebar')
    const purchase = sidebar.get('[data-group="user:purchase"]')
    expect(purchase.find('button.pearl-nav-group-trigger').exists()).toBe(false)
    expect(sidebar.findAll('a[href="/custom/payment-existing"]')).toHaveLength(0)
    expect(purchase.get('a[aria-current="page"]').attributes('href')).toBe('/purchase')
    const personal = sidebar.findAll('.pearl-nav-section')[1]
    expect(personal.findAll('a').slice(0, 4).map(link => link.attributes('href'))).toEqual(['/purchase', '/dashboard', '/keys', '/usage'])
  })

  it('uses the same expandable groups on mobile and closes navigation after selecting a child', async () => {
    const { view, router } = await openNavigation('/dashboard')
    app.mobileOpen = true
    await flushPromises()
    const mobile = view.get('.pearl-mobile-navigation')
    const channels = mobile.get('[data-group="admin:resources-menu"]')
    expect(channels.get('button').attributes('aria-expanded')).toBe('false')
    await channels.get('button').trigger('click')
    expect(channels.get('button').attributes('aria-expanded')).toBe('true')
    await channels.get('a[href="/admin/channels/monitor"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/channels/monitor')
    expect(app.mobileOpen).toBe(false)
    expect(view.emitted('navigate')).toContainEqual(['/admin/channels/monitor'])
  })

  it('opens the personal menu by keyboard and routes the existing API keys action', async () => {
    const { view, router } = await openNavigation('/dashboard')
    await view.get('.pearl-profile').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const menu = view.get('.pearl-profile-menu')
    const keys = menu.findAll('[role="menuitem"]').find(entry => entry.text() === 'nav.apiKeys')!
    expect(keys.exists()).toBe(true)
    await keys.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/keys')
    await view.setProps({ items: items.filter(entry => entry.path !== '/keys') })
    await view.get('.pearl-profile').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(view.get('.pearl-profile-menu').findAll('[role="menuitem"]').map(entry => entry.text())).not.toContain('nav.apiKeys')
  })

  it('replaces native title attributes with arrow tooltips only while collapsed and flips side for right-docked palette', async () => {
    const { view } = await openNavigation('/dashboard')
    const sidebar = view.get('.pearl-sidebar')
    expect(sidebar.findAll('[title]')).toHaveLength(0)

    const keysLink = sidebar.get('a[href="/keys"]')
    await keysLink.trigger('pointermove', { pointerType: 'mouse' })
    await keysLink.trigger('focus')
    await new Promise(resolve => setTimeout(resolve, 20))
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).toBeNull()
    await keysLink.trigger('blur')
    await keysLink.trigger('pointerleave')

    app.sidebarCollapsed = true
    await flushPromises()
    expect(sidebar.findAll('[title]')).toHaveLength(0)

    await keysLink.trigger('focus')
    await vi.waitFor(() => {
      const tip = document.body.querySelector('.pearl-tooltip')
      expect(tip).not.toBeNull()
      expect(tip!.textContent).toContain('API 密钥')
      expect(tip!.querySelector('.pearl-tooltip-arrow')).not.toBeNull()
      expect(tip!.getAttribute('data-side')).toBe('right')
    })

    await keysLink.trigger('blur')
    await flushPromises()
    setPearlPalette('wasteland-industrial')
    await flushPromises()

    const groupBtn = sidebar.get('[data-group="admin:resources-menu"] button')
    await groupBtn.trigger('focus')
    await vi.waitFor(() => {
      const tip = document.body.querySelector('.pearl-tooltip')
      expect(tip).not.toBeNull()
      expect(tip!.querySelector('span')?.textContent).toBe('渠道管理')
      expect(tip!.getAttribute('data-side')).toBe('left')
    })
  })

  it('opens the bottom-left personal profile menu when clicked by mouse', async () => {
    const { view, router } = await openNavigation('/dashboard')
    const trigger = view.get('.pearl-profile')
    await trigger.trigger('click', { button: 0 })
    await flushPromises()

    const menu = view.find('.pearl-profile-menu')
    expect(menu.exists()).toBe(true)
    expect(trigger.attributes('aria-expanded')).toBe('true')

    const profileItem = menu.findAll('[role="menuitem"]').find(entry => entry.text() === 'nav.profile')!
    expect(profileItem.exists()).toBe(true)
    await profileItem.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/profile')
  })

  it('allows disabling the mascot and pinning a character from the personal menu', async () => {
    localStorage.clear()
    const { view } = await openNavigation('/dashboard')
    await view.get('.pearl-profile').trigger('click', { button: 0 })
    await flushPromises()
    const menu = view.get('.pearl-profile-menu')

    const select = menu.get<HTMLSelectElement>('[data-testid="mascot-pinned-select"]')
    await select.setValue('cmei')
    expect(localStorage.getItem('ohlao_ai_troupe_pinned_v1')).toBe('cmei')
    expect(localStorage.getItem('ohlao_ai_troupe_member_v1')).toBe('cmei')

    await menu.get('[data-testid="mascot-disable-btn"]').trigger('click')
    await flushPromises()
    expect(localStorage.getItem('ohlao_ai_troupe_enabled_v1')).toBe('0')
    expect(menu.find('[data-testid="mascot-pinned-select"]').exists()).toBe(false)

    await menu.get('[data-testid="mascot-enable-btn"]').trigger('click')
    await flushPromises()
    expect(localStorage.getItem('ohlao_ai_troupe_enabled_v1')).toBe('1')
    expect(menu.find('[data-testid="mascot-pinned-select"]').exists()).toBe(true)
  })
})
