import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('vue-router', () => ({ useRoute: () => ({ fullPath: '/' }) }))
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import UiThemeSwitcher from '../UiThemeSwitcher.vue'
import {
  initializePearlAppearance, pearlDark, pearlFontPixels, pearlFontSize, pearlPalette,
  setPearlFontSize, setPearlPalette,
} from '@/ui/pearl/appearance'

const mounted: ReturnType<typeof mount>[] = []
function render() {
  const wrapper = mount(UiThemeSwitcher, { attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.classList.remove('dark')
  initializePearlAppearance()
})
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('unified Pearl appearance controls', () => {
  it('offers four style families with layout hints and persists the selected style', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label="切换配色"]').trigger('click')
    await flushPromises()
    const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('.pearl-palette-option'))
    expect(choices).toHaveLength(4)
    expect(choices.map(item => item.querySelector('strong')?.textContent?.trim())).toEqual(['黑金奢曜', '液态琉璃', '废土工业', '瑞士极简'])
    await new DOMWrapper(choices[2]).trigger('click')
    expect(pearlPalette.value).toBe('wasteland-industrial')
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe('wasteland-industrial')
    expect(document.documentElement.dataset.palette).toBe('wasteland-industrial')
    expect(document.documentElement.dataset.uiTheme).toBe('pearl')
    expect(choices[2].getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelectorAll('[data-theme-choice]')).toHaveLength(0)
  })

  it('changes only the font scale and provides a persisted reset', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label^="调整字体大小"]').trigger('click')
    await flushPromises()
    const slider = document.querySelector<HTMLInputElement>('#pearl-font-size')!
    await new DOMWrapper(slider).setValue('115')
    expect(pearlFontSize.value).toBe(115)
    expect(pearlFontPixels.value).toBe(17.25)
    expect(Number(document.documentElement.style.getPropertyValue('--font-scale'))).toBeCloseTo(17.25 / 13)
    expect(localStorage.getItem('ohlao:pearl:font-size')).toBe('115')
    expect(document.documentElement.style.getPropertyValue('zoom')).toBe('')
    const reset = document.querySelector<HTMLButtonElement>('.pearl-font-popover .pearl-text-button')!
    await new DOMWrapper(reset).trigger('click')
    expect(pearlFontSize.value).toBe(100)
    expect(localStorage.getItem('ohlao:pearl:font-size')).toBe('100')
    expect(reset.disabled).toBe(true)
  })

  it('restores saved style and font size when the appearance initializes again', () => {
    setPearlPalette('liquid-glass')
    setPearlFontSize(120)
    pearlPalette.value = 'black-gold'
    pearlFontSize.value = 100
    initializePearlAppearance()
    expect(pearlPalette.value).toBe('liquid-glass')
    expect(pearlFontSize.value).toBe(120)
    expect(document.documentElement.dataset.uiTheme).toBe('pearl')
  })

  it('keeps light and dark appearance synchronized with the existing theme preference', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label="切换浅色"]').trigger('click')
    expect(pearlDark.value).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    await wrapper.get('[aria-label="切换深色"]').trigger('click')
    expect(pearlDark.value).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('theme')).toBe('dark')
  })

  it('normalizes invalid font settings and migrates legacy palettes safely even when storage fails', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('storage unavailable') })
    expect(() => setPearlFontSize(Number.NaN)).not.toThrow()
    expect(pearlFontSize.value).toBe(100)
    setPearlFontSize(170)
    expect(pearlFontSize.value).toBe(120)
    setPearlFontSize(20)
    expect(pearlFontSize.value).toBe(90)
    expect(() => setPearlPalette('jade')).not.toThrow()
    expect(document.documentElement.dataset.palette).toBe('wasteland-industrial')
  })
})
