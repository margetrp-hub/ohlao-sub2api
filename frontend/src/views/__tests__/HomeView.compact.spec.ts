import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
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
})
