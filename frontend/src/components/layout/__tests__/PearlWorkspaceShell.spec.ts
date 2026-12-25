import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, onMounted, onUnmounted, reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import PearlRouteOutlet from '../PearlRouteOutlet.vue'
import AppLayout from '../AppLayout.vue'
import { resetPearlAppearance, setPearlPalette } from '@/ui/pearl/appearance'

const auth = reactive({ isAuthenticated: true, isAdmin: true, isSimpleMode: false, user: { id: 1, role: 'admin', balance: 100 } })
const app = reactive({ sidebarCollapsed: false })
const onboarding = { setReplayCallback: vi.fn(), getDriverInstance: vi.fn(() => null) }
const mounts = { page: 0, disposed: 0, sidebar: 0, header: 0 }
vi.mock('@/stores', () => ({ useAppStore: () => app, useAuthStore: () => auth, useOnboardingStore: () => onboarding }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/stores/onboarding', () => ({ useOnboardingStore: () => onboarding }))
vi.mock('@/composables/useOnboardingTour', () => ({ useOnboardingTour: () => ({ replayTour: vi.fn() }) }))
vi.mock('../AppSidebar.vue', () => ({ default: defineComponent({ setup() { onMounted(() => mounts.sidebar++); return () => h('aside', { class: 'pearl-sidebar' }) } }) }))
vi.mock('@/ui/pearl/components/PearlHeader.vue', () => ({ default: defineComponent({ setup() { onMounted(() => mounts.header++); return () => h('header', { class: 'pearl-header' }, String(auth.user.balance)) } }) }))
vi.mock('@/ui/pearl/components/PearlCommandPalette.vue', () => ({ default: defineComponent({ render: () => null }) }))
vi.mock('@/ui/pearl/components/feedback/PearlOfflineBanner.vue', () => ({ default: defineComponent({ render: () => null }) }))

const businessPage = (name: string) => defineComponent({
  setup() {
    onMounted(() => mounts.page++)
    onUnmounted(() => mounts.disposed++)
    return () => h(AppLayout, {}, () => h('section', { 'data-business': name }, name))
  },
})
let wrapper: VueWrapper | undefined
beforeEach(() => {
  Object.assign(auth, { isAuthenticated: true, isAdmin: true, user: { id: 1, role: 'admin', balance: 100 } })
  Object.assign(mounts, { page: 0, disposed: 0, sidebar: 0, header: 0 })
  resetPearlAppearance()
  vi.clearAllMocks()
})
afterEach(() => { wrapper?.unmount(); wrapper = undefined })

async function start(path = '/a') {
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/a', component: businessPage('a'), meta: { requiresAuth: true } },
    { path: '/b', component: businessPage('b'), meta: { requiresAuth: true } },
    { path: '/dashboard', component: businessPage('dashboard'), meta: { requiresAuth: true } },
    { path: '/keys', component: businessPage('keys'), meta: { requiresAuth: true } },
    { path: '/usage', component: businessPage('usage'), meta: { requiresAuth: true } },
    { path: '/admin/dashboard', component: businessPage('admin-dashboard'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/ops', name: 'AdminOps', component: businessPage('ops'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/accounts', component: businessPage('admin-accounts'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/admin/users', component: businessPage('admin-users'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/activities/game', name: 'Game', component: businessPage('game'), meta: { requiresAuth: true } },
    { path: '/login', component: { template: '<main>login</main>' }, meta: { requiresAuth: false } },
    { path: '/docs', component: { template: '<main>docs</main>' }, meta: { requiresAuth: false } },
    { path: '/mcp-authorize', name: 'MCPOAuthAuthorize', component: { template: '<main>authorize</main>' }, meta: { requiresAuth: true } },
    { path: '/model-plaza', alias: '/catalog', name: 'ModelPlaza', component: { template: '<section>models</section>' }, meta: { requiresAuth: false } },
    { path: '/stripe', name: 'StripePayment', component: { template: '<section>payment</section>' }, meta: { requiresAuth: false } },
  ] })
  await router.push(path)
  await router.isReady()
  wrapper = mount(PearlRouteOutlet, { global: { plugins: [router] } })
  await vi.waitFor(() => expect(wrapper!.find('main,section').exists()).toBe(true))
  await flushPromises()
  return router
}

describe('persistent workspace ownership', () => {
  it('replaces and disposes business pages while keeping one shell, sidebar and header', async () => {
    const router = await start()
    const shell = wrapper!.get('.pearl-shell').element
    const nav = wrapper!.get('.pearl-sidebar').element
    const header = wrapper!.get('.pearl-header').element
    await router.push('/b'); await flushPromises()
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    expect(wrapper!.get('.pearl-sidebar').element).toBe(nav)
    expect(wrapper!.get('.pearl-header').element).toBe(header)
    expect(mounts).toEqual({ page: 2, disposed: 1, sidebar: 1, header: 1 })
    expect(wrapper!.findAll('.pearl-shell')).toHaveLength(1)
    auth.user = { ...auth.user, balance: 85 }
    await flushPromises()
    expect(wrapper!.get('.pearl-header').text()).toBe('85')
    expect(wrapper!.get('.pearl-header').element).toBe(header)
    router.back(); await flushPromises()
    expect(wrapper!.get('[data-business]').attributes('data-business')).toBe('a')
    expect(mounts.disposed).toBe(2)
  })

  it('retains the current page through pending, cancelled and failed navigation', async () => {
    const router = await start()
    const shell = wrapper!.get('.pearl-shell').element
    let finish!: (allowed: boolean) => void
    const remove = router.beforeEach(to => to.path === '/b' ? new Promise<boolean>(resolve => { finish = resolve }) : true)
    const pending = router.push('/b'); await flushPromises()
    expect(wrapper!.get('[data-business]').attributes('data-business')).toBe('a')
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    finish(false); await pending; remove()
    expect(mounts.disposed).toBe(0)
    const error = vi.fn(); router.onError(error)
    router.addRoute({ path: '/broken', component: () => Promise.reject(new Error('chunk unavailable')), meta: { requiresAuth: true } })
    await expect(router.push('/broken')).rejects.toThrow('chunk unavailable')
    expect(error).toHaveBeenCalledOnce()
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    expect(mounts.disposed).toBe(0)
    await router.push('/b'); await flushPromises()
    expect(wrapper!.get('[data-business]').attributes('data-business')).toBe('b')
  })

  it('never remounts a protected business page after session expiry', async () => {
    const router = await start()
    auth.isAuthenticated = false
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/login')
    expect(wrapper!.find('.pearl-shell').exists()).toBe(false)
    expect(mounts.page).toBe(1)
    expect(mounts.disposed).toBe(1)
    expect(onboarding.setReplayCallback).toHaveBeenLastCalledWith(null)
  })

  it('rebuilds for a new identity but not for fullscreen query changes', async () => {
    const router = await start('/admin/ops')
    const shell = wrapper!.get('.pearl-shell').element
    await router.replace('/admin/ops?fullscreen=1'); await flushPromises()
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    expect(wrapper!.get('.pearl-shell').classes()).toContain('pearl-shell-fullscreen')
    auth.user = { id: 2, role: 'admin', balance: 20 }
    await flushPromises()
    expect(wrapper!.get('.pearl-shell').element).not.toBe(shell)
    expect(mounts.sidebar).toBe(2)
    auth.isAdmin = false; auth.user.role = 'user'
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/dashboard')
    expect(wrapper!.find('[data-business="ops"]').exists()).toBe(false)
  })

  it('leaves the shell for public or standalone screens and reuses it for signed-in model and payment pages', async () => {
    const router = await start()
    const shell = wrapper!.get('.pearl-shell').element
    await router.push('/model-plaza'); await flushPromises()
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    await router.push('/stripe'); await flushPromises()
    expect(wrapper!.get('.pearl-shell').element).toBe(shell)
    for (const path of ['/stripe?method=card', '/catalog', '/mcp-authorize', '/docs']) {
      await router.push(path); await flushPromises()
      expect(wrapper!.find('.pearl-shell').exists()).toBe(false)
    }
    await router.push('/a'); await flushPromises()
    expect(wrapper!.findAll('.pearl-shell')).toHaveLength(1)
  })

  it('switches multi-root AppLayout pages cleanly under real out-in Transition without blank screen', async () => {
    const multiRootPage = (name: string) => defineComponent({
      setup() {
        return () => h(AppLayout, {}, () => [
          h('section', { 'data-business': name }, name),
          h('div', { 'data-modal-sibling': name }, `${name}-modal`),
        ])
      },
    })
    const router = createRouter({ history: createMemoryHistory(), routes: [
      { path: '/multi-a', component: multiRootPage('multi-a'), meta: { requiresAuth: true } },
      { path: '/multi-b', component: multiRootPage('multi-b'), meta: { requiresAuth: true } },
    ] })
    await router.push('/multi-a')
    await router.isReady()
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      wrapper = mount(PearlRouteOutlet, { global: { plugins: [router], stubs: { transition: false } } })
      await vi.waitFor(() => expect(wrapper!.find('[data-business="multi-a"]').exists()).toBe(true))
      await flushPromises()
      await router.push('/multi-b')
      await vi.waitFor(() => expect(wrapper!.find('[data-business="multi-b"]').exists()).toBe(true))
      expect(wrapper!.find('[data-modal-sibling="multi-b"]').exists()).toBe(true)
      expect(wrapper!.find('[data-business="multi-a"]').exists()).toBe(false)
      await router.push('/multi-a')
      await vi.waitFor(() => expect(wrapper!.find('[data-business="multi-a"]').exists()).toBe(true))
      const transitionWarns = warnSpy.mock.calls.filter(args => String(args[0]).includes('non-element root node'))
      expect(transitionWarns).toHaveLength(0)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('renders theme-adaptive kinetic mobile UiBottomNav by role, opens mobile drawer on More, and hides in fullscreen or game mode', async () => {
    const router = await start('/admin/dashboard')
    const nav = () => wrapper!.get('.pearl-mobile-dock .ui-bottom-nav')
    expect(nav().attributes('data-kinetic')).toBe('true')
    expect(nav().findAll('.ui-bottom-nav-item').map(b => b.text())).toEqual(['仪表盘', '运维', '账号', '用户', '更多'])

    setPearlPalette('liquid-glass'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('frosted-lens')
    setPearlPalette('black-gold'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('spotlight')
    setPearlPalette('obsidian'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('notch-island')
    setPearlPalette('vermilion'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('drawer-bookmark')
    setPearlPalette('bento'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('expand-pill')
    setPearlPalette('wasteland-industrial'); await flushPromises()
    expect(nav().attributes('data-variant')).toBe('elastic-line')

    // Clicking a route tab navigates; clicking More safely triggers optional setMobileOpen without navigating away
    await nav().findAll('.ui-bottom-nav-item')[1].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/ops')

    // Safe even when setMobileOpen is absent on mocked app store
    await nav().findAll('.ui-bottom-nav-item')[4].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/admin/ops')

    const setMobileOpen = vi.fn()
    ;(app as Record<string, unknown>).setMobileOpen = setMobileOpen
    try {
      await nav().findAll('.ui-bottom-nav-item')[4].trigger('click')
      await flushPromises()
      expect(setMobileOpen).toHaveBeenCalledWith(true)
      expect(router.currentRoute.value.path).toBe('/admin/ops')
    } finally {
      delete (app as Record<string, unknown>).setMobileOpen
    }

    // Hidden in fullscreen and game surface modes
    await router.replace('/admin/ops?fullscreen=1'); await flushPromises()
    expect(wrapper!.find('.pearl-mobile-dock').exists()).toBe(false)
    await router.push('/activities/game'); await flushPromises()
    expect(wrapper!.find('.pearl-mobile-dock').exists()).toBe(false)

    // Switches to user navigation set for non-admin role
    auth.isAdmin = false; auth.user.role = 'user'
    await router.push('/dashboard'); await flushPromises()
    expect(nav().findAll('.ui-bottom-nav-item').map(b => b.text())).toEqual(['工作台', '密钥', '用量', '广场', '更多'])
  })
})
