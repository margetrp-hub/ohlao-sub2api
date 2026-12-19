import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PearlAppearance from '../components/PearlAppearance.vue'
import { setPearlDark, setPearlPalette } from '../appearance'
import { cancelPearlAppearanceMotion, transitionPearlAppearance } from '../appearance-motion'

const originalAnimate = HTMLElement.prototype.animate
let media: EventTarget & { matches: boolean }
let effects: Array<{ finished: Promise<void>; cancel: ReturnType<typeof vi.fn>; finish: () => void; fail: () => void }>
let wrapper: ReturnType<typeof mount> | undefined
const click = () => new MouseEvent('click', { detail: 1 })
const layer = () => document.querySelector('.pearl-appearance-veil')

beforeEach(() => {
  vi.useFakeTimers()
  effects = []
  media = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', vi.fn(() => media))
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  HTMLElement.prototype.animate = vi.fn(() => {
    let finish!: () => void
    let fail!: () => void
    const finished = new Promise<void>((resolve, reject) => { finish = resolve; fail = () => reject(new Error('Animation cancelled')) })
    const effect = { finished, finish, fail, cancel: vi.fn(fail) }
    effects.push(effect)
    return effect as unknown as Animation
  })
  localStorage.clear()
  setPearlDark(false)
  setPearlPalette('black-gold')
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  cancelPearlAppearanceMotion()
  if (originalAnimate) HTMLElement.prototype.animate = originalAnimate
  else Reflect.deleteProperty(HTMLElement.prototype, 'animate')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('appearance effect lifecycle', () => {
  it('preserves typed input and focus while the real control reverses an active transition', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: { template: '<div />' } }] })
    await router.push('/')
    wrapper = mount({ components: { PearlAppearance }, template: '<section><input aria-label="Draft" /><PearlAppearance /></section>' }, { attachTo: document.body, global: { plugins: [router] } })
    const input = wrapper.get('input')
    await input.setValue('unchanged draft')
    const original = input.element
    const darkButton = wrapper.get('[aria-label="深色模式"]')
    const lightButton = wrapper.get('[aria-label="浅色模式"]')
    await darkButton.trigger('click')
    expect(layer()?.getAttribute('aria-hidden')).toBe('true')
    ;(lightButton.element as HTMLButtonElement).focus()
    await lightButton.trigger('click')
    expect(effects[0].cancel).toHaveBeenCalledOnce()
    effects[0].finish()
    await flushPromises()
    expect(layer()).not.toBeNull()
    expect(document.querySelectorAll('.pearl-appearance-veil')).toHaveLength(1)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    expect(wrapper.get('input').element).toBe(original)
    expect((original as HTMLInputElement).value).toBe('unchanged draft')
    expect(document.activeElement).toBe(lightButton.element)
    effects[1].finish()
    await flushPromises()
    expect(layer()).toBeNull()
  })

  it('keeps the latest palette and removes stale layers after a rejected animation', async () => {
    setPearlPalette('wasteland-industrial', click())
    effects[0].fail()
    await flushPromises()
    expect(layer()).toBeNull()
    expect(document.documentElement.dataset.palette).toBe('wasteland-industrial')
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe('wasteland-industrial')
  })

  it('settles without leaving an overlay if the animation engine throws', () => {
    vi.mocked(HTMLElement.prototype.animate).mockImplementationOnce(() => { throw new Error('Unsupported animation') })
    setPearlDark(true, click())
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(layer()).toBeNull()
  })

  it('cleans up on hidden tabs, reduced motion and navigation disposal', () => {
    setPearlDark(true, click())
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(layer()).toBeNull()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    setPearlDark(false, click())
    media.matches = true
    media.dispatchEvent(new Event('change'))
    expect(layer()).toBeNull()
    setPearlDark(true, click())
    expect(layer()).toBeNull()
    media.matches = false
    setPearlDark(false, click())
    cancelPearlAppearanceMotion()
    expect(layer()).toBeNull()
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('has a finite cleanup deadline even when an engine never settles its promise', () => {
    setPearlDark(true, click())
    vi.advanceTimersByTime(1000)
    expect(layer()).toBeNull()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('preserves an application update error while cleaning decorative state', () => {
    expect(() => transitionPearlAppearance(() => { throw new Error('Update failed') }, click())).toThrow('Update failed')
    expect(layer()).toBeNull()
  })
})
