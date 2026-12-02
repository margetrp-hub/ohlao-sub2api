import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PearlAuthCaptcha from '../PearlAuthCaptcha.vue'

let width = 254
let resize: (() => void) | undefined
const reset = vi.fn()
const verifyAction = vi.fn().mockResolvedValue({ token: 'fresh-ticket', randstr: 'fresh-rand' })
const challenge = defineComponent({
  props: ['turnstileSize', 'turnstileEnabled', 'tencentEnabled', 'tencentAppId'],
  emits: ['verify', 'expire', 'error'],
  setup(_, { expose }) { expose({ reset, verifyAction }) },
  template: '<div data-testid="real-challenge-adapter" />'
})
const mounted: ReturnType<typeof mount>[] = []
beforeEach(() => {
  width = 254
  reset.mockClear()
  verifyAction.mockReset().mockResolvedValue({ token: 'fresh-ticket', randstr: 'fresh-rand' })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ width } as DOMRect))
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function render(turnstileEnabled = true) {
  const wrapper = mount(PearlAuthCaptcha, {
    props: { turnstileEnabled, turnstileSiteKey: 'site-key', tencentEnabled: !turnstileEnabled, tencentAppId: 'tencent-id' },
    global: { stubs: { CaptchaChallenge: challenge } }
  })
  mounted.push(wrapper)
  return wrapper
}
describe('Pearl narrow authentication captcha', () => {
  it('uses the supported compact widget below 300px without expiring an initial proof', async () => {
    const wrapper = render()
    await flushPromises()
    expect(wrapper.getComponent(challenge).props('turnstileSize')).toBe('compact')
    expect(wrapper.emitted('expire')).toBeUndefined()
  })
  it('invalidates the old Turnstile proof only when resizing across the supported size boundary', async () => {
    const wrapper = render()
    await flushPromises()
    const old = wrapper.getComponent(challenge).element
    width = 340
    resize?.()
    await flushPromises()
    expect(wrapper.getComponent(challenge).props('turnstileSize')).toBe('flexible')
    expect(wrapper.getComponent(challenge).element).not.toBe(old)
    expect(wrapper.emitted('expire')).toHaveLength(1)
    width = 360
    resize?.()
    await flushPromises()
    expect(wrapper.emitted('expire')).toHaveLength(1)
  })
  it('preserves action-captcha proof and reset methods without remounting on resize', async () => {
    const wrapper = render(false)
    await flushPromises()
    const old = wrapper.getComponent(challenge).element
    expect(await wrapper.vm.verifyAction()).toEqual({ token: 'fresh-ticket', randstr: 'fresh-rand' })
    wrapper.vm.reset()
    expect(reset).toHaveBeenCalledOnce()
    width = 400
    resize?.()
    await flushPromises()
    expect(wrapper.getComponent(challenge).element).toBe(old)
    expect(wrapper.emitted('expire')).toBeUndefined()
  })
})
