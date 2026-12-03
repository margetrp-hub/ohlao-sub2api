import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import HomeView from '../HomeView.vue'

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

  it('mounts real PublicHome on root path without reload or replace loop', () => {
    setActivePinia(createPinia())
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
    const wrapper = mount(HomeView)
    expect(reload).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(wrapper.find('.oh-site.subsite-home').exists()).toBe(true)
    expect(wrapper.find('.oh-paper-grid').exists()).toBe(true)
    expect(wrapper.find('.pearl-public-redirect').exists()).toBe(false)
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
