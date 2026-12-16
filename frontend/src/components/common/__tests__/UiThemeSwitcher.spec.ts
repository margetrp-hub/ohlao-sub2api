import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('vue-router', () => ({ useRoute: () => ({ fullPath: '/' }) }))
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import UiThemeSwitcher from '../UiThemeSwitcher.vue'
import {
  initializePearlAppearance, pearlDark, pearlDensity, pearlDecoration, pearlDesign, pearlFontPixels, pearlFontSize, pearlPalette,
  resetPearlAppearance, setPearlFontSize, setPearlPalette,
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
  resetPearlAppearance()
  initializePearlAppearance()
})
afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('unified Pearl appearance controls', () => {
  it('offers canonical v1.21 theme packs, 18 palettes, 12 designs and decoration chips', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label="切换配色"]').trigger('click')
    await flushPromises()
    const bundles = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-bundle-grid .ui-ap-card'))
    expect(bundles).toHaveLength(12)
    const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-palette-card'))
    expect(choices).toHaveLength(18)
    const wastelandChoice = choices.find((item) => item.querySelector('.ui-ap-card-name')?.textContent?.trim() === '废土工业')!
    const vermilionChoice = choices.find((item) => item.querySelector('.ui-ap-card-name')?.textContent?.trim() === '和纸朱印')!
    await new DOMWrapper(wastelandChoice).trigger('click')
    expect(pearlPalette.value).toBe('wasteland-industrial')
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe('wasteland-industrial')
    expect(document.documentElement.dataset.palette).toBe('wasteland-industrial')
    expect(document.documentElement.dataset.uiTheme).toBe('pearl')
    expect(wastelandChoice.getAttribute('aria-pressed')).toBe('true')
    await new DOMWrapper(vermilionChoice).trigger('click')
    expect(pearlPalette.value).toBe('vermilion')
    expect(document.documentElement.dataset.palette).toBe('vermilion')
    expect(document.querySelectorAll('[data-theme-choice]')).toHaveLength(0)

    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-tab'))
    await new DOMWrapper(tabs[1]).trigger('click')
    await flushPromises()
    const designs = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-design-grid .ui-ap-card'))
    expect(designs).toHaveLength(12)
    await new DOMWrapper(designs[1]).trigger('click')
    expect(pearlDesign.value).toBe('ios')
    expect(document.documentElement.dataset.uiDesign).toBe('ios')
    const decorations = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-decoration-grid .ui-ap-decoration-chip'))
    expect(decorations.length).toBeGreaterThanOrEqual(6)
    const paperChip = decorations.find((item) => item.querySelector('.ui-ap-card-name')?.textContent?.trim() === '宣纸肌理')!
    await new DOMWrapper(paperChip).trigger('click')
    expect(pearlDecoration.value).toBe('paper')
    const densities = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-density-grid .ui-ap-card'))
    await new DOMWrapper(densities[1]).trigger('click')
    expect(pearlDensity.value).toBe('compact')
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
    expect(() => setPearlPalette('yellow-violet')).not.toThrow()
    expect(document.documentElement.dataset.palette).toBe('black-gold')
    expect(() => setPearlPalette('jade')).not.toThrow()
    expect(document.documentElement.dataset.palette).toBe('jade')
  })
})
