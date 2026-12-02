import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PearlNavigation from '@/ui/pearl/components/PearlNavigation.vue'
import PearlAuthLayout from '@/ui/pearl/components/header/PearlAuthLayout.vue'
import keyUsageViewSource from '@/views/KeyUsageView.vue?raw'

const app = vi.hoisted(() => ({ siteName: 'Test brand', siteLogo: '', mobileOpen: false, cachedPublicSettings: { doc_url: '' }, setMobileOpen: vi.fn(), fetchPublicSettings: vi.fn() }))
vi.mock('@/theme/ui-theme-registry', () => ({ useUiTheme: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { username: 'User' }, logout: vi.fn() }) }))
vi.mock('vue-router', () => ({ RouterView: { template: '<div />' }, useRoute: () => ({ path: '/keys', query: {} }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ locale: { value: 'en' }, t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { app.siteLogo = '' })
const global = { stubs: { LocaleSwitcher: true, VersionBadge: true, PearlAppearance: true, PearlTypewriter: true, PearlPointerTrail: true, RouterLink: { template: '<a><slot /></a>' } } }
const surfaces = [
  { name: 'workspace navigation', logoSelector: 'img', mount: () => mount(PearlNavigation, { props: { items: [], admin: false, homePath: '/dashboard' }, global }) },
  { name: 'authentication layout', logoSelector: '.pearl-auth-wordmark img', mount: () => mount(PearlAuthLayout, { global }) },
]

it('keeps the public key-usage logo behind the same image URL policy', () => {
  expect(keyUsageViewSource).toContain('sanitizeUrl(appStore.cachedPublicSettings?.site_logo || appStore.siteLogo')
  expect(keyUsageViewSource).toContain('allowRelative: true, allowDataUrl: true')
  expect(keyUsageViewSource).toContain(':src="siteLogo ||')
})

describe.each(surfaces)('$name logo safety', surface => {
  it.each(['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', '//unsafe.example/logo.svg'])('rejects unsafe logo schemes: %s', logo => {
    app.siteLogo = logo
    const wrapper = surface.mount()
    expect(wrapper.find(surface.logoSelector).exists()).toBe(false)
    expect(wrapper.text()).toContain('Test brand')
  })

  it.each(['https://assets.example/logo.png', '/assets/logo.svg', 'data:image/png;base64,aGVsbG8='])('allows supported image URLs: %s', logo => {
    app.siteLogo = logo
    const wrapper = surface.mount()
    expect(wrapper.findAll(surface.logoSelector).length).toBeGreaterThan(0)
    expect(wrapper.findAll(surface.logoSelector).every(image => image.attributes('src') === logo)).toBe(true)
  })

  it('preserves the brand with an icon fallback when the image fails', async () => {
    app.siteLogo = '/assets/missing.png'
    const wrapper = surface.mount()
    await wrapper.get(surface.logoSelector).trigger('error')
    expect(wrapper.find(surface.logoSelector).exists()).toBe(false)
    expect(wrapper.text()).toContain('Test brand')
  })
})
