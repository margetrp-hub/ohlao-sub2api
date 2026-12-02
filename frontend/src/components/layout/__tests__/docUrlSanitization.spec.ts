import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PearlNavigation from '@/ui/pearl/components/PearlNavigation.vue'
import { PUBLIC_WEBSITE_URL, resolvePublicWebsiteUrl } from '@/ui/pearl/brand'

const app = vi.hoisted(() => ({ siteName: 'Test', siteLogo: '', mobileOpen: false, cachedPublicSettings: { doc_url: '' }, setMobileOpen: vi.fn() }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { username: 'User' }, logout: vi.fn() }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/keys', query: {} }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock('vue-i18n', async importOriginal => ({ ...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { app.cachedPublicSettings.doc_url = '' })

const mountNavigation = () => mount(PearlNavigation, {
  props: { items: [], admin: false, homePath: '/dashboard' },
  global: { stubs: { LocaleSwitcher: true, VersionBadge: true, RouterLink: { template: '<a><slot /></a>' } } },
})
const dir = dirname(fileURLToPath(import.meta.url))
const keyUsageViewSource = readFileSync(resolve(dir, '../../../views/KeyUsageView.vue'), 'utf8')
const homeViewSource = readFileSync(resolve(dir, '../../../views/HomeView.vue'), 'utf8')

describe('workspace documentation URL safety', () => {
  it.each(['javascript:alert(1)', 'data:text/html,<h1>unsafe</h1>', '//unsafe.example/docs', ''])('does not render an unsafe or absent documentation link: %s', url => {
    app.cachedPublicSettings.doc_url = url
    expect(mountNavigation().get('a[target="_blank"]').attributes('href')).toBe('/docs')
  })

  it('renders an allowed documentation URL with isolated external navigation', () => {
    app.cachedPublicSettings.doc_url = ' https://docs.example/guide '
    const link = mountNavigation().get('a[target="_blank"]')
    expect(link.attributes('href')).toBe('https://docs.example/guide')
    expect(link.attributes('rel')).toBe('noopener noreferrer')
    expect(link.text()).toContain('nav.docs')
  })

  it('keeps public key-usage documentation behind the URL sanitizer', () => {
    expect(keyUsageViewSource).toContain("import { sanitizeUrl } from '@/utils/url'")
    expect(keyUsageViewSource).toContain('sanitizeUrl(appStore.cachedPublicSettings?.doc_url || appStore.docUrl')
  })

  it('ships the public homepage inside the same application', () => {
    expect(PUBLIC_WEBSITE_URL).toBe('/')
    expect(homeViewSource).toContain('PublicHome')
    expect(homeViewSource).not.toContain('window.location.replace')
    expect(homeViewSource).not.toMatch(/doc_url|docUrl|v-html|cachedPublicSettings/)
  })

  it('defaults public website link to relative root path when no override is configured', () => {
    expect(resolvePublicWebsiteUrl('api.example.com')).toBe('/')
    expect(resolvePublicWebsiteUrl('localhost')).toBe('/')
  })
})
