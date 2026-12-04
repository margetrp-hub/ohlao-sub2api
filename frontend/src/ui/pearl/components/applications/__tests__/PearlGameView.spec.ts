import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PearlGameView from '../PearlGameView.vue'

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

describe('PearlGameView iframe sandbox', () => {
  it('applies minimal sandbox and strict referrer policy on the embedded game frame', () => {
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
    wrapper.unmount()
  })
})
