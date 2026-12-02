import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import PaperGrid from '../PaperGrid.vue'

let wrapper: VueWrapper | undefined
let reduced = false
let fine = true
let hidden = false
let changes: Array<() => void>
beforeEach(() => {
  vi.useFakeTimers()
  reduced = false; fine = true; hidden = false; changes = []
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query.includes('reduced-motion') ? !reduced : fine },
    addEventListener: (_: string, callback: () => void) => changes.push(callback),
    removeEventListener: vi.fn()
  }))
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(Date.now()), 16))
  vi.stubGlobal('cancelAnimationFrame', clearTimeout)
})
afterEach(() => { wrapper?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('shared paper background motion', () => {
  it('starts autonomous motion without pointer input, including on touch devices', () => {
    fine = false
    wrapper = mount(PaperGrid)
    expect(wrapper.classes()).toContain('has-motion')
    expect(wrapper.findAll('.oh-paper-ambient i')).toHaveLength(4)
    expect(wrapper.classes()).not.toContain('is-hovering')
  })
  it('settles pointer feedback and cancels queued work on unmount', async () => {
    wrapper = mount(PaperGrid)
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 120, clientY: 140 }))
    await vi.advanceTimersByTimeAsync(16)
    expect(wrapper.classes()).toContain('is-hovering')
    expect(wrapper.findAll('.oh-paper-cells i').length).toBeLessThanOrEqual(9)
    await vi.advanceTimersByTimeAsync(2300)
    expect(wrapper.classes()).not.toContain('is-hovering')
    expect(wrapper.classes()).toContain('has-motion')
    await vi.advanceTimersByTimeAsync(4000)
    expect(wrapper.findAll('.oh-paper-cells i')).toHaveLength(0)
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 160, clientY: 140 }))
    wrapper.unmount(); wrapper = undefined
    expect(vi.getTimerCount()).toBe(0)
  })
  it('keeps tiles anchored and gently transfers lift across a cell boundary', async () => {
    wrapper = mount(PaperGrid)
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 112, clientY: 144 }))
    await vi.advanceTimersByTimeAsync(320)
    const tile = wrapper.find('.oh-paper-cells i[style*="left: 96px"][style*="top: 128px"]').element as HTMLElement
    const raised = Number(tile.style.opacity)
    expect(raised).toBeGreaterThan(.5)
    const centreLift = Number(tile.style.getPropertyValue('--lift'))
    const neighbours = wrapper.findAll('.oh-paper-cells i').filter(cell => cell.element !== tile)
    expect(neighbours.every(cell => Number((cell.element as HTMLElement).style.getPropertyValue('--lift')) < centreLift)).toBe(true)
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 144, clientY: 144 }))
    await vi.advanceTimersByTimeAsync(16)
    expect(tile.style.left).toBe('96px')
    expect(tile.style.top).toBe('128px')
    expect(Number(tile.style.opacity)).toBeGreaterThan(raised * .9)
    await vi.advanceTimersByTimeAsync(500)
    expect(Number(tile.style.getPropertyValue('--lift'))).toBeLessThan(centreLift)
    window.dispatchEvent(new Event('blur'))
    await vi.advanceTimersByTimeAsync(600)
    expect(Number(tile.style.getPropertyValue('--lift'))).toBeLessThan(centreLift / 2)
  })
  it('pauses when hidden, reduced motion is enabled, or configuration disables it', async () => {
    wrapper = mount(PaperGrid)
    hidden = true; document.dispatchEvent(new Event('visibilitychange'))
    expect(wrapper.classes()).not.toContain('has-motion')
    hidden = false; document.dispatchEvent(new Event('visibilitychange'))
    expect(wrapper.classes()).toContain('has-motion')
    reduced = true; changes.forEach(change => change())
    expect(wrapper.classes()).not.toContain('has-motion')
    reduced = false; changes.forEach(change => change())
    await wrapper.setProps({ interactive: false })
    expect(wrapper.classes()).not.toContain('has-motion')
  })
})
