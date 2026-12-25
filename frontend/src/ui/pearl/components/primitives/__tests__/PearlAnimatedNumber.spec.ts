import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import PearlAnimatedNumber from '../PearlAnimatedNumber.vue'

const frames = new Map<number, FrameRequestCallback>()
const wrappers: Array<{ unmount: () => void }> = []
let frameId = 0
let reduced = false
let hidden = false
let motionChanged: (() => void) | undefined
async function paint(at: number) {
  const callbacks = [...frames.values()]
  frames.clear()
  callbacks.forEach(callback => callback(at))
  await nextTick()
}
async function finish(at: number) {
  for (let i = 0; i < 65; i++) await paint(at + i * 16)
}
beforeEach(() => {
  reduced = false
  hidden = false
  motionChanged = undefined
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return reduced },
    addEventListener: (_event: string, listener: () => void) => { motionChanged = listener },
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++frameId, callback); return frameId })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
})
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  frames.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('number presentation during page loading', () => {
  it('starts on the first paint and does not jump to the result after a blocked frame', async () => {
    const wrapper = mount(PearlAnimatedNumber, { props: { value: NaN, precision: 2, duration: 560 } })
    wrappers.push(wrapper)
    const visible = () => Number(wrapper.get('.animated-number-content').text().replaceAll(',', ''))
    await wrapper.setProps({ value: 100 })
    await paint(10000)
    expect(visible()).toBe(0)
    await paint(10016)
    expect(visible()).toBeGreaterThan(0)
    const beforeBlock = visible()
    await paint(10516)
    expect(visible()).toBeGreaterThan(beforeBlock)
    expect(visible()).toBeLessThan(10)
    await finish(10532)
    expect(visible()).toBe(100)
    expect(frames.size).toBe(0)
  })

  it('retargets from the painted value and cancels motion when reduced or hidden', async () => {
    const wrapper = mount(PearlAnimatedNumber, { props: { value: 100, precision: 2, duration: 560 } })
    wrappers.push(wrapper)
    const visible = () => Number(wrapper.get('.animated-number-content').text())
    await paint(0)
    for (let i = 1; i <= 15; i++) await paint(i * 16)
    const intermediate = visible()
    expect(intermediate).toBeGreaterThan(20)
    expect(intermediate).toBeLessThan(100)
    await wrapper.setProps({ value: 20 })
    expect(visible()).toBe(intermediate)
    await paint(300)
    await paint(316)
    expect(visible()).toBeLessThan(intermediate)
    expect(visible()).toBeGreaterThan(20)
    reduced = true
    motionChanged?.()
    await nextTick()
    expect(visible()).toBe(20)
    expect(frames.size).toBe(0)
    reduced = false
    await wrapper.setProps({ value: 80 })
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await nextTick()
    expect(visible()).toBe(80)
    expect(frames.size).toBe(0)
    hidden = false
    await wrapper.setProps({ value: 90 })
    wrapper.unmount()
    expect(frames.size).toBe(0)
  })

  it('does not replay the count when a cached page is reactivated', async () => {
    const shown = ref(true)
    const host = defineComponent({
      components: { PearlAnimatedNumber },
      setup: () => ({ shown }),
      template: '<KeepAlive><PearlAnimatedNumber v-if="shown" :value="42" :duration="560" /></KeepAlive>',
    })
    const wrapper = mount(host)
    wrappers.push(wrapper)
    await finish(0)
    expect(wrapper.get('.animated-number-content').text()).toBe('42')
    shown.value = false
    await nextTick()
    shown.value = true
    await nextTick()
    expect(wrapper.get('.animated-number-content').text()).toBe('42')
    expect(frames.size).toBe(0)
  })

  it('keeps left alignment and releases stale wide reserve width after toggling from total back to today', async () => {
    const wrapper = mount(PearlAnimatedNumber, {
      props: { value: 3.8344, prefix: '$', precision: 4, duration: 280 },
    })
    wrappers.push(wrapper)
    await finish(0)
    expect(wrapper.attributes('data-align')).toBe('start')
    expect(wrapper.get('.animated-number-content').text()).toBe('$3.8344')

    await wrapper.setProps({ value: 123456.789 })
    await finish(1000)
    expect(wrapper.get('.animated-number-content').text()).toBe('$123,456.7890')

    await wrapper.setProps({ value: 3.8344 })
    await finish(2000)
    expect(wrapper.get('.animated-number-content').text()).toBe('$3.8344')
    const reserves = wrapper.findAll('.animated-number-reserve').map(el => el.text())
    expect(reserves.every(text => text === '$3.8344')).toBe(true)
  })
})
