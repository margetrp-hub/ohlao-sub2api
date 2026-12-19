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
  it('keeps mode outside the picker and preserves the selected design when changing accent', async () => {
    const wrapper = render()
    expect(wrapper.findAll('.pearl-mode-segment-btn')).toHaveLength(3)
    await wrapper.get('[aria-label="切换配色"]').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-ap-bundle-grid .ui-ap-card')).toHaveLength(4))
    const bundles = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-bundle-grid .ui-ap-card'))
    expect(bundles).toHaveLength(4)
    const gold = bundles.find(item => item.textContent?.includes('黑金奢曜'))!
    await new DOMWrapper(gold).trigger('click')
    expect(pearlPalette.value).toBe('black-gold')
    expect(pearlDesign.value).toBe('glass')
    expect(pearlDecoration.value).toBe('brushed')
    const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('.ui-ap-swatch-dot'))
    expect(choices).toHaveLength(6)
    const vermilionChoice = choices.find(item => item.getAttribute('aria-label') === '朱砂红')!
    await new DOMWrapper(vermilionChoice).trigger('click')
    expect(pearlDesign.value).toBe('glass')
    expect(pearlDecoration.value).toBe('brushed')
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe('vermilion')
    expect(document.documentElement.dataset.uiTheme).toBe('pearl')
    expect(vermilionChoice.getAttribute('aria-pressed')).toBe('true')
    expect(pearlPalette.value).toBe('vermilion')
    expect(document.documentElement.dataset.palette).toBe('vermilion')
    expect(document.querySelectorAll('[data-theme-choice]')).toHaveLength(0)

    expect(document.querySelector('.pearl-appearance-popover .pearl-mode-segment')).toBeNull()
    const densities = Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="信息密度"] .ui-ap-seg-btn'))
    await new DOMWrapper(densities[1]).trigger('click')
    expect(pearlDensity.value).toBe('compact')
  })

  it('changes only the font scale and provides a persisted reset', async () => {
    const wrapper = render()
    await wrapper.get('[aria-label="切换配色"]').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('.ui-ap-seg-btn[title="17px"]')).not.toBeNull())
    const large = document.querySelector<HTMLButtonElement>('.ui-ap-seg-btn[title="17px"]')!
    await new DOMWrapper(large).trigger('click')
    expect(pearlFontSize.value).toBe(115)
    expect(pearlFontPixels.value).toBe(17.25)
    expect(Number(document.documentElement.style.getPropertyValue('--font-scale'))).toBeCloseTo(17.25 / 13)
    expect(localStorage.getItem('ohlao:pearl:font-size')).toBe('115')
    expect(document.documentElement.style.getPropertyValue('zoom')).toBe('')
    const reset = document.querySelector<HTMLButtonElement>('.ui-ap-reset-btn')!
    await new DOMWrapper(reset).trigger('click')
    expect(pearlFontSize.value).toBe(100)
    expect(localStorage.getItem('ohlao:pearl:font-size')).toBe('100')
    expect(document.querySelector('.ui-ap-seg-btn[title="15px"]')?.getAttribute('aria-pressed')).toBe('true')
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
    await wrapper.get('[aria-label="浅色模式"]').trigger('click')
    expect(pearlDark.value).toBe(false)
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    await wrapper.get('[aria-label="深色模式"]').trigger('click')
    expect(pearlDark.value).toBe(true)
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('theme')).toBe('dark')
    await wrapper.get('[aria-label="跟随系统"]').trigger('click')
    expect(localStorage.getItem('theme')).toBeNull()
    expect(document.documentElement.dataset.themePreference).toBe('system')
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
