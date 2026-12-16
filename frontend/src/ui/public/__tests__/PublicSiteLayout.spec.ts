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
    expect(wrapper.find('.oh-sub-header').exists()).toBe(true)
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
          RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
          LocaleSwitcher: true,
          PearlAppearance: true,
          PaperGrid: true,
        },
      },
    })

    expect(wrapper.find('.oh-site.is-subsite-shell').exists()).toBe(false)
    expect(wrapper.find('.oh-site.oh-site-main-ql').exists()).toBe(true)
    expect(wrapper.find('.oh-site-header').exists()).toBe(true)
    expect(wrapper.findAll('.oh-site-nav a').length).toBe(7)
    expect(wrapper.find('.ql-theme-switch').exists()).toBe(true)
    expect(wrapper.find('.ql-lang-switch').exists()).toBe(true)
    wrapper.unmount()
  })
})
