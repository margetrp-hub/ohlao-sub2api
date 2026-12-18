import { describe, expect, it, vi } from 'vitest'
import { mount, RouterLinkStub } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { createPinia } from 'pinia'
import { ref } from 'vue'
import HomeView from '../HomeView.vue'

vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/', query: {} }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ isSubsite: false, publicSettingsLoaded: true }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false, isAdmin: false }) }))
vi.mock('@/composables/usePublicTelemetryHealth', () => ({ usePublicTelemetryHealth: () => ({ overview: ref(null) }) }))

describe('Public website entry', () => {
  it('renders the built-in PublicHome component directly without external location redirect', () => {
    const replace = vi.fn()
    vi.stubGlobal('location', { replace })
    const wrapper = mount(HomeView, {
      global: {
        stubs: { PublicHome: { template: '<div data-testid="public-home-stub" />' } },
      },
    })
    expect(replace).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="public-home-stub"]').exists()).toBe(true)
    expect(wrapper.find('iframe').exists()).toBe(false)
    wrapper.unmount()
    vi.unstubAllGlobals()
  })

  it('mounts real PublicHome on root path without reload or replace loop', async () => {
    const reload = vi.fn()
    const replace = vi.fn()
    vi.stubGlobal('location', {
      pathname: '/',
      origin: 'https://example.com',
      hostname: 'example.com',
      reload,
      replace,
    })
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: false,
      media: '',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
    const wrapper = mount(HomeView, {
      global: {
        plugins: [createPinia(), createI18n({ legacy: false, locale: 'zh' })],
        stubs: { RouterLink: RouterLinkStub, PublicStreamDemo: true, PublicHomeFilm: true },
      },
    })
    expect(reload).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(wrapper.find('.oh-site.oh-site-main-ql').exists()).toBe(true)
    expect(wrapper.findAll('.home-chapter')).toHaveLength(3)
    expect(wrapper.findAll('.chapter-no').map(n => n.text())).toEqual(['01', '02', '03', '04', '05', '06'])
    const demo = wrapper.getComponent({ name: 'PublicStreamDemo' })
    for (const [mode, title] of [['chat', '好懂'], ['image', '一张海报'], ['video', '镜头感'], ['code', '产品上线']]) {
      demo.vm.$emit('select', mode)
      await wrapper.vm.$nextTick()
      expect(wrapper.get('h1 .home-ink').text()).toBe(title)
    }
    expect(wrapper.findAll('.gateway-links h3').map(link => link.text())).toEqual(['调用前，看模型报价', '等待时，看通道状态', '收到回复，核对账单'])
    expect(wrapper.findAll('.gateway-links p')).toHaveLength(3)
    expect(wrapper.findAll('.home-routes a p')).toHaveLength(2)
    expect(wrapper.findAll('#philosophy .freedom-copy p')).toHaveLength(3)
    expect(wrapper.get('#philosophy .freedom-copy a').text()).toContain('开通 API 密钥')
    expect(wrapper.find('.oh-paper-grid').exists()).toBe(true)
    expect(wrapper.find('.pearl-public-redirect').exists()).toBe(false)
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
