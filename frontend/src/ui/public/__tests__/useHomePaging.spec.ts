import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { chapterStops, useHomePaging } from '../useHomePaging'

describe('homepage chapter stops', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('keeps every chapter on a short desktop, accounting for the sticky header', () => {
    expect(chapterStops([0, 586, 1222, 1808, 2394, 2980], 586, 2980)).toEqual([0, 586, 1222, 1808, 2394, 2980])
  })

  it('keeps the bottom of long chapters reachable in both directions', () => {
    const stops = chapterStops([0, 1087, 2175], 776, 2175)
    expect(stops).toEqual([0, 311, 1087, 1399, 2175])
    const veryTall = chapterStops([0, 2300], 500, 2400)
    expect(veryTall).toContain(1800)
    expect(veryTall.slice(1).every((y, i) => y - veryTall[i] <= 500)).toBe(true)
  })

  it('clamps an FAQ near the footer and merges rounding differences', () => {
    expect(chapterStops([-0.5, 824, 1360], 826, 1068)).toEqual([0, 824, 1068])
    expect(chapterStops([0, 660, 1320], 660, 1340)).toEqual([0, 660, 1340])
    expect(chapterStops([0], 660, 0)).toEqual([0])
  })

  it('turns chapters smoothly on wheel down and up without getting locked out', () => {
    let scrollY = 0
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(window, 'scrollTo').mockImplementation(((opts: ScrollToOptions | number, y?: number) => {
      scrollY = typeof opts === 'number' ? (y ?? 0) : (opts.top ?? 0)
    }) as typeof window.scrollTo)
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2400 })

    const rafQueue: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)

    const Comp = defineComponent({
      setup() {
        const landing = ref<HTMLElement>()
        useHomePaging(landing)
        return () => h('div', { ref: landing }, [
          h('section', { id: 'c1' }),
          h('section', { id: 'c2' }),
          h('section', { id: 'c3' }),
        ])
      },
    })
    const wrapper = mount(Comp, { attachTo: document.body })
    const sections = Array.from(wrapper.element.children) as HTMLElement[]
    sections.forEach((el, idx) => {
      vi.spyOn(el, 'getBoundingClientRect').mockImplementation(() => ({
        top: idx * 800 - scrollY,
        bottom: (idx + 1) * 800 - scrollY,
        height: 800,
        width: 1200,
        left: 0,
        right: 1200,
        x: 0,
        y: idx * 800 - scrollY,
        toJSON: () => ({}),
      }))
    })

    // First wheel notch turns from 0 -> 800
    const ev1 = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true })
    sections[0].dispatchEvent(ev1)
    expect(ev1.defaultPrevented).toBe(true)
    now += 600
    while (rafQueue.length) rafQueue.shift()!(now)
    expect(scrollY).toBe(800)

    // Immediate next discrete mouse-wheel notch turns 800 -> 1600 without 1050ms lockout
    now += 60
    const ev2 = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true })
    sections[1].dispatchEvent(ev2)
    expect(ev2.defaultPrevented).toBe(true)
    now += 600
    while (rafQueue.length) rafQueue.shift()!(now)
    expect(scrollY).toBe(1600)

    // Wheel up turns 1600 -> 800
    now += 60
    const ev3 = new WheelEvent('wheel', { deltaY: -100, cancelable: true, bubbles: true })
    sections[2].dispatchEvent(ev3)
    expect(ev3.defaultPrevented).toBe(true)
    now += 600
    while (rafQueue.length) rafQueue.shift()!(now)
    expect(scrollY).toBe(800)

    wrapper.unmount()
  })
})
