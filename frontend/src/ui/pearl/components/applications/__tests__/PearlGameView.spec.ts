import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import PearlGameView from '../PearlGameView.vue'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('PearlGameView iframe sandbox', () => {
  it('applies minimal sandbox and strict referrer policy on the embedded game frame', async () => {
    const wrapper = mount(PearlGameView, {
      global: {
        stubs: {
          AppLayout: { template: '<div><slot /></div>' },
        },
      },
    })
    const frame = wrapper.get('iframe')
    expect(frame.attributes('src')).toBe('/game/')
    expect(frame.attributes('sandbox')).toBe('allow-scripts allow-same-origin allow-forms')
    expect(frame.attributes('referrerpolicy')).toBe('no-referrer')

    document.documentElement.setAttribute('data-ui-theme', 'pearl')
    document.documentElement.setAttribute('data-palette', 'liquid-glass')
    document.documentElement.setAttribute('data-ui-design', 'glass')
    document.documentElement.setAttribute('data-theme', 'dark')
    const postMessage = vi.fn()
    Object.defineProperty(frame.element, 'contentWindow', {
      value: { postMessage },
      configurable: true,
    })
    await frame.trigger('load')
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'ohlao:theme-sync',
        theme: 'dark',
        scheme: 'dark',
        palette: 'liquid-glass',
        design: 'glass',
        uiTheme: 'pearl',
      }),
      window.location.origin,
    )

    wrapper.unmount()
  })
})
