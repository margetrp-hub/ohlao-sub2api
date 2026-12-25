import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import PearlRollingNumber from '../PearlRollingNumber.vue'
import PearlLiveWave from '../PearlLiveWave.vue'
import PearlLiveBars from '../PearlLiveBars.vue'
import PearlMicroGauge from '../PearlMicroGauge.vue'

const reduced = ref('no-preference')
const visibility = ref('visible')
const inView = ref(true)
vi.mock('@vueuse/core', () => ({ usePreferredReducedMotion: () => reduced, useDocumentVisibility: () => visibility, useElementVisibility: () => inView }))
let sequence = 0
const pending = new Map<number, FrameRequestCallback>()
const wrappers: Array<{ unmount: () => void }> = []
beforeEach(() => {
  reduced.value = 'no-preference'; visibility.value = 'visible'; inView.value = true
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { pending.set(++sequence, callback); return sequence })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => pending.delete(id))
})
afterEach(() => { wrappers.splice(0).forEach(wrapper => wrapper.unmount()); pending.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('interruptible observed motion', () => {
  it('rolls in both directions from the painted digit and settles when hidden', async () => {
    const runs: Array<{ frames: Keyframe[]; cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null }> = []
    const animate = vi.fn((frames: Keyframe[]) => {
      const run = { frames, cancel: vi.fn(), onfinish: null as (() => void) | null }
      runs.push(run)
      return run as unknown as Animation
    })
    vi.stubGlobal('DOMMatrixReadOnly', class { m42 = -156.2 })
    vi.stubGlobal('getComputedStyle', () => ({ transform: 'matrix(1,0,0,1,0,-156.2)', fontSize: '10px' }))
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate })
    const wrapper = mount(PearlRollingNumber, { props: { value: 3 } }); wrappers.push(wrapper)
    await flushPromises()
    runs[0].onfinish?.()
    await wrapper.setProps({ value: 8 }); await flushPromises()
    expect(wrapper.attributes('aria-label')).toBe('8')
    const position = (frame: Keyframe) => -Number(String(frame.transform).match(/translateY\(([-\d.]+)em\)/)?.[1]) / 1.1
    expect(position(runs[1].frames[0])).toBeCloseTo(13)
    expect(position(runs[1].frames[1])).toBeCloseTo(18)
    await wrapper.setProps({ value: 2 }); await flushPromises()
    expect(runs[1].cancel).toHaveBeenCalledOnce()
    expect(position(runs[2].frames[0])).toBeCloseTo(14.2)
    expect(position(runs[2].frames[1])).toBeCloseTo(12)
    visibility.value = 'hidden'; await nextTick()
    expect(runs[2].cancel).toHaveBeenCalledOnce()
    expect(wrapper.get('.prn-tape').attributes('style')).toContain('translateY(-13.2')
    expect(pending.size).toBe(0)
    reduced.value = 'reduce'; visibility.value = 'visible'; await nextTick()
    await wrapper.setProps({ value: 0 }); await flushPromises()
    expect(animate).toHaveBeenCalledTimes(3)
    expect(wrapper.get('.prn-tape').attributes('style')).toContain('translateY(-11em)')
    expect(wrapper.attributes('data-align')).toBe('start')
    expect(wrapper.get('.prn-reserve').text()).toBe('0')
    wrapper.unmount(); expect(pending.size).toBe(0)
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
  })

  it('runs the decoration without JS frames and pauses for hidden, paused, missing or zero traffic', async () => {
    const wrapper = mount(PearlLiveWave, { props: { value: 2, label: 'QPS' } }); wrappers.push(wrapper)
    expect(wrapper.attributes('data-state')).toBe('moving')
    expect(wrapper.attributes('data-mode')).toBe('decorative')
    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(pending.size).toBe(0)
    inView.value = false; await nextTick()
    expect(wrapper.attributes('data-state')).toBe('paused')
    inView.value = true; visibility.value = 'hidden'; await nextTick()
    expect(wrapper.attributes('data-state')).toBe('paused')
    visibility.value = 'visible'; await nextTick()
    expect(wrapper.attributes('data-state')).toBe('moving')
    reduced.value = 'reduce'; await nextTick()
    expect(wrapper.attributes('data-state')).toBe('paused')
    reduced.value = 'no-preference'; await wrapper.setProps({ running: false })
    expect(wrapper.attributes('data-state')).toBe('paused')
    await wrapper.setProps({ value: NaN, running: true })
    expect(wrapper.find('.plw-flow').exists()).toBe(false)
    expect(wrapper.find('.plw-flat').exists()).toBe(false)
    await wrapper.setProps({ value: 0 })
    expect(wrapper.find('.plw-flat').exists()).toBe(true)
    expect(wrapper.attributes('data-state')).toBe('paused')
    await wrapper.setProps({ value: 4 })
    expect(wrapper.attributes('data-state')).toBe('moving')
    wrapper.unmount(); expect(pending.size).toBe(0)
  })
})

describe('dashboard instruments', () => {
  it('pauses the meter and balance bars offscreen, in the background and with reduced motion', async () => {
    const bars = mount(PearlLiveBars, { props: { bars: 4, tone: 'wallet' } })
    const meter = mount(PearlMicroGauge, { props: { mode: 'spectrum', values: [0, 4] } })
    wrappers.push(bars, meter)
    const moving = () => [bars, meter].map(item => item.classes('is-moving'))
    expect(moving()).toEqual([true, true])
    expect(bars.findAll('.pearl-live-bar')).toHaveLength(4)
    expect(meter.findAll('.dot-peak')).toHaveLength(8)
    inView.value = false; await nextTick()
    expect(moving()).toEqual([false, false])
    inView.value = true; visibility.value = 'hidden'; await nextTick()
    expect(moving()).toEqual([false, false])
    visibility.value = 'visible'; reduced.value = 'reduce'; await nextTick()
    expect(moving()).toEqual([false, false])
    reduced.value = 'no-preference'; await nextTick()
    expect(moving()).toEqual([true, true])
    expect(pending.size).toBe(0)
  })

  it('never animates invented traffic and follows the latest reading', async () => {
    const meter = mount(PearlMicroGauge, { props: { mode: 'spectrum' } })
    wrappers.push(meter)
    expect(meter.findAll('.dot-peak, .dot-on')).toHaveLength(0)
    await meter.setProps({ values: [0, -1, NaN] })
    expect(meter.classes('is-moving')).toBe(false)
    await meter.setProps({ mode: 'ruler', ratio: 0.5 })
    expect(meter.findAll('.is-active')).toHaveLength(12)
    expect(meter.classes('is-moving')).toBe(true)
    await meter.setProps({ ratio: 0 })
    expect(meter.findAll('.is-active, .ideal-beacon')).toHaveLength(0)
    expect(meter.classes('is-moving')).toBe(false)
  })
})
