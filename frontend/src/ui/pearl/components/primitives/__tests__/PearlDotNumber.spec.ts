import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import PearlDotNumber from '../PearlDotNumber.vue'

enableAutoUnmount(afterEach)

describe('PearlDotNumber', () => {
  it('renders 5x7 SVG dot matrix for numeric values with accessible fallback text', () => {
    const wrapper = mount(PearlDotNumber, {
      props: { value: '70', size: 'lg', tone: 'accent' },
    })
    const onDots = wrapper.findAll('circle.is-on')
    const offDots = wrapper.findAll('circle.is-off')
    // '7' has 11 dots + '0' has 19 dots (with diagonal slash) = 30 active dots, grid is (5 + 1 + 5) * 7 = 77 circles
    expect(onDots.length).toBe(30)
    expect(offDots.length).toBe(77 - 30)
    expect(wrapper.get('.sr-only').text()).toBe('70')
  })

  it('keeps overlapping active coordinates at 0ms delay and only staggers changed dots on diff', async () => {
    vi.useFakeTimers()
    const wrapper = mount(PearlDotNumber, {
      props: { value: '70' },
    })
    const beforeOnKeys = new Set(
      wrapper.findAll('circle.is-on').map(c => `${c.attributes('cx')}-${c.attributes('cy')}`),
    )

    await wrapper.setProps({ value: '67' })
    await nextTick()

    const circles = wrapper.findAll('circle')
    const afterOn = circles.filter(c => c.classes('is-on'))
    // '6' (17 dots) + '7' (11 dots) = 28 active dots
    expect(afterOn.length).toBe(28)

    // Coordinates that remained active between 70 and 67 keep zero stagger delay
    const preservedOn = afterOn.filter(c => beforeOnKeys.has(`${c.attributes('cx')}-${c.attributes('cy')}`))
    expect(preservedOn.length).toBeGreaterThan(0)
    for (const dot of preservedOn) {
      expect(dot.attributes('style') ?? '').not.toContain('transition-delay')
    }
    vi.runAllTimers()
    vi.useRealTimers()
  })

  it('renders em-dash safely for NaN, null, or undefined without leaking NaN text', () => {
    for (const bad of [Number.NaN, null, undefined, '']) {
      const wrapper = mount(PearlDotNumber, { props: { value: bad } })
      expect(wrapper.text()).toBe('—')
      expect(wrapper.text()).not.toContain('NaN')
      // '—' glyph activates exact middle row (5 dots)
      expect(wrapper.findAll('circle.is-on').length).toBe(5)
    }
  })
})
