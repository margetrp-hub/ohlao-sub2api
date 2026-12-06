import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installPearlScrollbarActivity } from '../scrollbarActivity'

function dispatchPointerMove(
  clientX: number,
  clientY: number,
  pointerType = 'mouse',
  target: EventTarget = window,
) {
  const evt = new Event('pointermove', { bubbles: true }) as PointerEvent
  Object.defineProperty(evt, 'clientX', { value: clientX })
  Object.defineProperty(evt, 'clientY', { value: clientY })
  Object.defineProperty(evt, 'pointerType', { value: pointerType })
  target.dispatchEvent(evt)
}

describe('installPearlScrollbarActivity', () => {
  let stop: (() => void) | undefined

  beforeEach(() => {
    vi.useFakeTimers()
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  })

  afterEach(() => {
    stop?.()
    stop = undefined
    delete document.documentElement.dataset.scrollbarActive
    delete document.documentElement.dataset.scrollbarEdge
    vi.useRealTimers()
  })

  it('reveals root scrollbar during scroll and fades out after 900ms idle', () => {
    stop = installPearlScrollbarActivity()
    expect(document.documentElement.dataset.scrollbarActive).toBeUndefined()

    window.dispatchEvent(new Event('scroll'))
    expect(document.documentElement.dataset.scrollbarActive).toBe('true')

    vi.advanceTimersByTime(899)
    expect(document.documentElement.dataset.scrollbarActive).toBe('true')

    vi.advanceTimersByTime(1)
    expect(document.documentElement.dataset.scrollbarActive).toBeUndefined()
  })

  it('reveals root scrollbar when mouse approaches right viewport edge and hides after leave', () => {
    stop = installPearlScrollbarActivity()

    dispatchPointerMove(1180, 300)
    expect(document.documentElement.dataset.scrollbarEdge).toBe('true')

    dispatchPointerMove(800, 300)
    expect(document.documentElement.dataset.scrollbarEdge).toBe('true')

    vi.advanceTimersByTime(350)
    expect(document.documentElement.dataset.scrollbarEdge).toBeUndefined()
  })

  it('ignores touch pointermove and marks scrolling on inner scrollable containers', () => {
    stop = installPearlScrollbarActivity()
    dispatchPointerMove(1190, 300, 'touch')
    expect(document.documentElement.dataset.scrollbarEdge).toBeUndefined()

    const box = document.createElement('div')
    document.body.appendChild(box)
    box.dispatchEvent(new Event('scroll'))
    expect(box.dataset.scrolling).toBe('true')

    vi.advanceTimersByTime(900)
    expect(box.dataset.scrolling).toBeUndefined()

    box.dispatchEvent(new Event('scroll'))
    expect(box.dataset.scrolling).toBe('true')
    stop()
    expect(box.dataset.scrolling).toBeUndefined()
    box.remove()
  })

  it('reveals inner container scrollbar only near its scrollable edges and hides after leave', () => {
    stop = installPearlScrollbarActivity()

    const verticalBox = document.createElement('div')
    verticalBox.style.overflowY = 'auto'
    Object.defineProperty(verticalBox, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(verticalBox, 'scrollHeight', { value: 600, configurable: true })
    Object.defineProperty(verticalBox, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(verticalBox, 'scrollWidth', { value: 400, configurable: true })
    verticalBox.getBoundingClientRect = () =>
      ({ left: 100, right: 500, top: 100, bottom: 300, width: 400, height: 200, x: 100, y: 100, toJSON: () => {} }) as DOMRect

    const horizontalBox = document.createElement('div')
    horizontalBox.style.overflowX = 'auto'
    Object.defineProperty(horizontalBox, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(horizontalBox, 'scrollHeight', { value: 200, configurable: true })
    Object.defineProperty(horizontalBox, 'clientWidth', { value: 400, configurable: true })
    Object.defineProperty(horizontalBox, 'scrollWidth', { value: 900, configurable: true })
    horizontalBox.getBoundingClientRect = () =>
      ({ left: 100, right: 500, top: 340, bottom: 540, width: 400, height: 200, x: 100, y: 340, toJSON: () => {} }) as DOMRect

    document.body.append(verticalBox, horizontalBox)

    dispatchPointerMove(300, 200, 'mouse', verticalBox)
    expect(verticalBox.dataset.scrollbarNear).toBeUndefined()

    dispatchPointerMove(490, 200, 'mouse', verticalBox)
    expect(verticalBox.dataset.scrollbarNear).toBe('true')

    dispatchPointerMove(300, 530, 'mouse', horizontalBox)
    expect(horizontalBox.dataset.scrollbarNear).toBe('true')
    vi.advanceTimersByTime(350)
    expect(verticalBox.dataset.scrollbarNear).toBeUndefined()

    dispatchPointerMove(300, 440, 'mouse', horizontalBox)
    vi.advanceTimersByTime(350)
    expect(horizontalBox.dataset.scrollbarNear).toBeUndefined()

    verticalBox.remove()
    horizontalBox.remove()
  })

  it('ignores collapsed pearl sidebar scroller so native scrollbar rail stays hidden', () => {
    stop = installPearlScrollbarActivity()
    const shell = document.createElement('div')
    shell.className = 'pearl-shell pearl-nav-collapsed'
    const nav = document.createElement('nav')
    nav.className = 'pearl-nav-scroll'
    nav.style.overflowY = 'auto'
    Object.defineProperty(nav, 'clientHeight', { value: 200, configurable: true })
    Object.defineProperty(nav, 'scrollHeight', { value: 600, configurable: true })
    Object.defineProperty(nav, 'clientWidth', { value: 52, configurable: true })
    Object.defineProperty(nav, 'scrollWidth', { value: 52, configurable: true })
    nav.getBoundingClientRect = () =>
      ({ left: 8, right: 60, top: 80, bottom: 280, width: 52, height: 200, x: 8, y: 80, toJSON: () => {} }) as DOMRect
    shell.appendChild(nav)
    document.body.appendChild(shell)

    dispatchPointerMove(56, 180, 'mouse', nav)
    nav.dispatchEvent(new Event('scroll'))
    expect(nav.dataset.scrollbarNear).toBeUndefined()
    expect(nav.dataset.scrolling).toBeUndefined()

    shell.remove()
  })
})
