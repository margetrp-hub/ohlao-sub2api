import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PublicSiteLayout from '../PublicSiteLayout.vue'

const appState = vi.hoisted(() => ({
  isSubsite: false,
  siteName: 'xmarch.xyz',
  siteLogo: '',
  contactInfo: '',
  subsiteFooterText: '© 2026 xmarch.xyz',
  subsiteHomeTheme: 'flagship' as 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom',
  publicSettingsLoaded: true,
  apiBaseUrl: 'https://xmarch.xyz',
  fetchPublicSettings: vi.fn(),
}))

const routeState = vi.hoisted(() => ({
  path: '/docs',
  query: {} as Record<string, string>,
}))

vi.mock('pinia', async (importOriginal) => ({
  ...await importOriginal<typeof import('pinia')>(),
  getActivePinia: () => ({}),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ locale: { value: 'zh-CN' } }),
}))

vi.mock('vue-router', () => ({
  useRoute: () => routeState,
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => appState,
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: false, isAdmin: false }),
}))

beforeEach(() => {
  appState.isSubsite = false
  appState.subsiteHomeTheme = 'flagship'
  routeState.path = '/docs'
  routeState.query = {}
})

describe('PublicSiteLayout subsite theme unification', () => {
  it('renders unified subsite shell matching PublicHome theme when isSubsite is true', () => {
    appState.isSubsite = true
    appState.subsiteHomeTheme = 'terminal'
    const wrapper = mount(PublicSiteLayout, {
      props: { label: 'DOCS / 03' },
      slots: { default: '<div class="slot-body">Docs</div>' },
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
          LocaleSwitcher: true,
          PearlAppearance: true,
          PaperGrid: true,
        },
      },
    })

    expect(wrapper.find('.oh-site.is-subsite-shell').exists()).toBe(true)
    expect(wrapper.get('.oh-site.is-subsite-shell').attributes('data-home-theme')).toBe('terminal')
    expect(wrapper.find('.oh-sub-header.gateway-bar').exists()).toBe(true)
    expect(wrapper.get('.oh-sub-nav .is-active').text()).toBe('开发文档')
    expect(wrapper.findAll('.oh-sub-nav a')).toHaveLength(4)
    expect(wrapper.find('.oh-site-header').exists()).toBe(false)
    expect(wrapper.get('.oh-sub-brand-name').text()).toBe('xmarch.xyz')
    wrapper.unmount()
  })

  it('preserves main-site editorial shell when isSubsite is false', () => {
    appState.isSubsite = false
    const wrapper = mount(PublicSiteLayout, {
      props: { label: 'DOCS / 03' },
      slots: { default: '<div class="slot-body">Docs</div>' },
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a data-spa-link="true" :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
          LocaleSwitcher: true,
          PearlAppearance: true,
          PaperGrid: true,
        },
      },
    })

    expect(wrapper.find('.oh-site.is-subsite-shell').exists()).toBe(false)
    expect(wrapper.find('.oh-site.oh-site-main-ql').exists()).toBe(true)
    expect(wrapper.find('.oh-site-header.gateway-bar').exists()).toBe(true)
    expect(wrapper.get('.oh-site-nav .is-active').text()).toBe('文档')
    expect(wrapper.findAll('.oh-site-nav a').length).toBe(7)
    // Keep all seven destinations in the persistent public shell.
    const spaNavHrefs = wrapper.findAll('.oh-site-nav a[data-spa-link="true"]').map((el) => el.attributes('href'))
    expect(spaNavHrefs).toEqual(['/', '/catalog', '/image', '/video', '/docs/ohlao-assistant', '/docs/agent-setup', '/docs'])
    expect(wrapper.find('.ql-theme-switch').exists()).toBe(true)
    expect(wrapper.find('.ql-lang-switch').exists()).toBe(true)
    wrapper.unmount()
  })

  it.each([
    ['/catalog', '', '模型广场'], ['/image/', '', 'AI 生图'], ['/video', '', 'AI 视频'],
    ['/docs/agent-setup', '', 'Agent 接入'], ['/docs/ohlao-assistant', '', '桌面助手'], ['/docs/codex', '', '文档'],
    ['/docs', 'agent-setup', 'Agent 接入'], ['/docs', 'ohlao-assistant', '桌面助手'], ['/docs', 'codex', '文档'],
  ])('keeps one active link at %s %s and closes the mobile menu on Escape', async (path, page, label) => {
    routeState.path = path
    routeState.query = { page }
    const wrapper = mount(PublicSiteLayout, {
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' }, PaperGrid: true } },
    })
    expect(wrapper.findAll('.gateway-bar nav a.is-active').map(a => a.text())).toEqual([label])
    await wrapper.get('.gate-menu').trigger('click')
    expect(wrapper.get('nav').classes()).toContain('is-open')
    await wrapper.get('header').trigger('keydown', { key: 'Escape' })
    expect(wrapper.get('.gate-menu').attributes('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('returns keyboard focus on Escape and closes on outside pointer or focus', async () => {
    const wrapper = mount(PublicSiteLayout, {
      attachTo: document.body,
      slots: { default: '<button id="outside">Docs</button>' },
      global: { stubs: { RouterLink: { template: '<a href="/"><slot /></a>' }, PaperGrid: true } },
    })
    try {
      const toggle = wrapper.get('.gate-menu')
      const first = wrapper.get('nav a')
      const outside = wrapper.get('#outside')
      expect(toggle.attributes('aria-controls')).toBe(wrapper.get('nav').attributes('id'))
      await toggle.trigger('click')
      await wrapper.vm.$nextTick()
      expect(document.activeElement).toBe(first.element)
      await first.trigger('keydown', { key: 'Escape' })
      expect(document.activeElement).toBe(toggle.element)
      for (const event of ['pointerdown', 'focusin']) {
        await toggle.trigger('click')
        expect(toggle.attributes('aria-expanded')).toBe('true')
        await outside.trigger(event)
        expect(toggle.attributes('aria-expanded')).toBe('false')
      }
    } finally {
      wrapper.unmount()
    }
  })

  it('acts as a transparent pass-through when already mounted inside a persistent PublicSiteLayout shell', () => {
    const wrapper = mount(PublicSiteLayout, {
      props: { label: 'IMAGE · 02' },
      slots: { default: '<div class="inner-content">Image Page</div>' },
      global: {
        provide: {
          // Verify nested PublicSiteLayout renders only one header when nested inside an outer PublicSiteLayout
        },
        stubs: {
          RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
          LocaleSwitcher: true,
          PearlAppearance: true,
          PaperGrid: true,
        },
      },
    })
    const nested = mount(
      {
        components: { PublicSiteLayout },
        template: '<PublicSiteLayout label="OUTER"><PublicSiteLayout label="INNER"><div class="inner-page">Hello</div></PublicSiteLayout></PublicSiteLayout>',
      },
      {
        global: {
          stubs: {
            RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
            LocaleSwitcher: true,
            PearlAppearance: true,
            PaperGrid: true,
          },
        },
      },
    )
    expect(nested.findAll('.oh-site-header')).toHaveLength(1)
    expect(nested.find('.inner-page').text()).toBe('Hello')
    wrapper.unmount()
    nested.unmount()
  })
})
