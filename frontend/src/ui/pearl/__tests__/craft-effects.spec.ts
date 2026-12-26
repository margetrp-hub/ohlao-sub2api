import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { installPearlSpotlight } from '../motion/spotlight'
import { usePearlCraftEffects } from '../composables/usePearlCraftEffects'

let wrapper: ReturnType<typeof mount>

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  wrapper = mount({
    setup() {
      const shell = ref<HTMLElement | null>(null)
      usePearlCraftEffects(shell)
      return { shell }
    },
    template: '<main ref="shell"><div class="period-switch" data-state="foreign"></div></main>',
  }, { attachTo: document.body })
})

afterEach(() => {
  wrapper.unmount()
  vi.unstubAllGlobals()
})

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })

describe('Pearl segmented controls', () => {
  it('tracks a dynamically mounted aria-pressed group and disconnects it on removal', async () => {
    const group = document.createElement('div')
    group.className = 'chart-modes'
    const buttons = [2, 32].map((left, index) => {
      const button = document.createElement('button')
      button.setAttribute('aria-pressed', String(index === 0))
      button.getBoundingClientRect = () => new DOMRect(left, 0, 28, 28)
      group.append(button)
      return button
    })
    wrapper.element.append(group)
    await flushPromises()
    await nextFrame()
    expect(group.dataset.indicatorReady).toBe('true')
    expect(group.style.getPropertyValue('--ui-tab-indicator-x')).toBe('2.00px')
    buttons[0].setAttribute('aria-pressed', 'false')
    buttons[1].setAttribute('aria-pressed', 'true')
    await flushPromises()
    await nextFrame()
    expect(group.style.getPropertyValue('--ui-tab-indicator-x')).toBe('32.00px')
    expect(group.style.getPropertyValue('--ui-tab-indicator-w')).toBe('28.00px')
    group.remove()
    await flushPromises()
    await nextFrame()
    expect(group.dataset.indicatorReady).toBeUndefined()
    expect(group.dataset.state).toBeUndefined()
  })

  it('does not claim a control already managed by another component', () => {
    const existing = wrapper.get('.period-switch')
    expect(existing.attributes('data-state')).toBe('foreign')
    expect(existing.attributes('data-pearl-segment')).toBeUndefined()
  })

  it('does not toggle data-ui-scrolling on documentElement during scroll', () => {
    delete document.documentElement.dataset.uiScrolling
    window.dispatchEvent(new Event('scroll'))
    expect(document.documentElement.dataset.uiScrolling).toBeUndefined()
  })
})

it('tracks one hovered card per frame and ignores touch input', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: !query.includes('reduced-motion') }))
  const card = document.createElement('div')
  const stop = installPearlSpotlight(card)
  card.className = 'wallet-card'
  card.getBoundingClientRect = () => new DOMRect(30, 20, 260, 120)
  wrapper.element.append(card)
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn))
  const move = (clientX: number, pointerType: string) => {
    const event = new MouseEvent('pointermove', { bubbles: true, clientX, clientY: 40 })
    card.dispatchEvent(Object.assign(event, { pointerType }))
  }
  move(70, 'touch')
  expect(frames).toHaveLength(0)
  expect(card.style.getPropertyValue('--ui-spot-x')).toBe('')
  // First entry snaps immediately to pointer and binds upstream soft optical surface
  move(90, 'mouse')
  expect(card.getAttribute('data-ui-spotlight')).toBe('soft')
  expect(card.style.getPropertyValue('--ui-spot-x')).toBe('60.0px')
  expect(card.style.getPropertyValue('--ui-spot-y')).toBe('20.0px')
  // Subsequent pointer move schedules damped rAF interpolation and settles cleanly
  move(120, 'mouse')
  expect(frames).toHaveLength(1)
  for (let i = 0; i < 40 && frames.length; i++) {
    const fn = frames.shift()!
    fn((i + 1) * 16)
  }
  expect(card.style.getPropertyValue('--ui-spot-x')).toBe('90.0px')
  expect(card.style.getPropertyValue('--ui-spot-y')).toBe('20.0px')
  stop()
  move(80, 'mouse')
  expect(frames).toHaveLength(0)
})
