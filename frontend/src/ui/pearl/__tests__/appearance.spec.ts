import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

function readCssWithLocalImports(filePath: string, seen = new Set<string>()): string {
  const absPath = resolve(filePath)
  if (seen.has(absPath)) return ''
  seen.add(absPath)
  const raw = readFileSync(absPath, 'utf8')
  const baseDir = dirname(absPath)
  return raw.replace(
    /^\s*@import\s+['"](\.[^'"]+)['"]\s*;\s*$/gm,
    (_match, relTarget: string) => readCssWithLocalImports(resolve(baseDir, relTarget), seen),
  )
}
vi.mock('vue-router', () => ({ useRoute: () => ({ fullPath: '/' }) }))
import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import PearlAppearance from '../components/PearlAppearance.vue'
import { initializePearlAppearance, pearlDark, pearlDensity, pearlDecoration, pearlDesign, pearlPack, pearlPalette, pearlFontSize, pearlFontPixels, setPearlDark, setPearlPalette, setPearlFontSize, resetPearlAppearance, applySiteDefaultAppearanceIfUnset } from '../appearance'

const root = document.documentElement
const click = () => new MouseEvent('click', { detail: 1, clientX: 145, clientY: 32 })
let wrapper: ReturnType<typeof mount> | undefined

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: false }))
  resetPearlAppearance()
  setPearlDark(false)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  setPearlDark(false)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Pearl interactive appearance transitions', () => {
  it('offers unified theme packs sole entry, zero tabs, and preserves the active form during style changes', async () => {
    initializePearlAppearance()
    wrapper = mount({
      components: { PearlAppearance },
      template: '<section><input aria-label="Filter" /><PearlAppearance /></section>',
    }, { attachTo: document.body })
    const input = wrapper.get('input')
    await input.setValue('preserved group filter')
    const originalInput = input.element
    await wrapper.get('[aria-label="切换配色"]').trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelectorAll('.ui-ap-bundle-grid .ui-ap-card').length).toBeGreaterThanOrEqual(12))
    expect(document.querySelector('.pearl-materials')).toBeNull()
    expect(document.querySelector('[role="tablist"]')).toBeNull()
    const bundles = [...document.querySelectorAll<HTMLButtonElement>('.ui-ap-bundle-grid .ui-ap-card')]
    expect(bundles.length).toBeGreaterThanOrEqual(12)
    const liquidBundle = bundles.find((item) => item.textContent?.includes('液态玻璃'))!
    const paperBundle = bundles.find((item) => item.textContent?.includes('温润纸墨'))!
    await new DOMWrapper(liquidBundle).trigger('click')
    expect(root.dataset.palette).toBe('ios')
    expect(wrapper.get('input').element).toBe(originalInput)
    expect((originalInput as HTMLInputElement).value).toBe('preserved group filter')
    expect(pearlFontPixels.value).toBe(15)
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('ios')
    await new DOMWrapper(paperBundle).trigger('click')
    expect(root.dataset.palette).toBe('vermilion')
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe('vermilion')

    const frostGoldBundle = bundles.find((item) => item.textContent?.includes('黑金奢曜'))!
    await new DOMWrapper(frostGoldBundle).trigger('click')
    expect(root.dataset.palette).toBe('black-gold')
    expect(root.dataset.theme).toBe('dark')
    expect(pearlDesign.value).toBe('glass')
    expect(pearlDecoration.value).toBe('brushed')
    expect(root.dataset.pearlDecoration).toBe('brushed')

    const densityBtns = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="密度"] .ui-ap-seg-btn')]
    expect(densityBtns).toHaveLength(2)
    await new DOMWrapper(densityBtns[1]).trigger('click')
    expect(pearlDensity.value).toBe('compact')
    expect(root.dataset.pearlDensity).toBe('compact')

    // Topbar 3-state mode segmented pill syncs light / dark / system
    const modeBtns = wrapper.findAll('.pearl-mode-segment-btn')
    expect(modeBtns).toHaveLength(3)
    await modeBtns[0].trigger('click')
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.themePreference).toBe('light')
  })

  it.each([
    ['yellow-violet', 'black-gold'],
    ['workspace', 'cobalt'],
    ['warm', 'vermilion'],
    ['default', 'vermilion'],
  ])('migrates legacy palette %s smoothly to %s', (legacy, next) => {
    localStorage.setItem('ohlao:pearl:palette', legacy)
    localStorage.setItem('ohlao:pearl:palette-custom', '1')
    initializePearlAppearance()
    expect(root.dataset.palette).toBe(next)
    expect(pearlPalette.value).toBe(next)
    expect(localStorage.getItem('ohlao:pearl:palette')).toBe(next)
  })

  it.each(['classic', 'luster'])('ignores the retired %s preview preference and preserves color and type', (legacy) => {
    localStorage.setItem('ohlao:pearl:material', legacy)
    root.dataset.pearlMaterial = legacy
    localStorage.setItem('ohlao:pearl:palette', 'neutral-black')
    localStorage.setItem('ohlao:pearl:font-size', '120')
    initializePearlAppearance()
    expect(root.dataset.pearlMaterial).toBeUndefined()
    expect(root.dataset.uiTheme).toBe('pearl')
    expect(root.dataset.palette).toBe('neutral-black')
    expect(pearlFontPixels.value).toBe(18)
  })

  it('restores the chosen palette, dark mode and font scale without animating startup', () => {
    localStorage.setItem('ohlao:pearl:palette', 'wasteland-industrial')
    localStorage.setItem('ohlao:pearl:font-size', '120')
    root.classList.add('dark')
    localStorage.setItem('theme', 'dark')
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('wasteland-industrial')
    expect(root.dataset.theme).toBe('dark')
    expect(Number(root.style.getPropertyValue('--font-scale')) * 13).toBeCloseTo(18)
    expect(pearlFontSize.value).toBe(120)
    expect(pearlDark.value).toBe(true)
    expect(root.dataset.pearlAppearanceMotion).toBeUndefined()
  })

  it('adopts Liquid Glass light clear pastel default, resets legacy user prefs once, and keeps post-v2 overrides', () => {
    localStorage.clear()
    root.classList.remove('dark')
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('ios')
    expect(pearlDesign.value).toBe('ios')
    expect(pearlPack.value).toBe('liquid')
    expect(pearlDecoration.value).toBe('gradient')
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.uiLiquidBg).toBe('pastel')
    expect(root.dataset.uiSidebar).toBe('fluid-ribbon')
    expect(localStorage.getItem('ohlao:pearl:default-theme-rev')).toBe('liquid-pastel-v2')
    expect(localStorage.getItem('theme')).toBeNull()
    expect(pearlFontPixels.value).toBe(15)
    expect(root.dataset.pearlAppearanceMotion).toBeUndefined()

    // Pre-v2 returning users (even with manual paper-v1 / dark / custom flags) get wiped once to start fresh.
    localStorage.setItem('ohlao:pearl:default-theme-rev', 'paper-v1')
    localStorage.setItem('ohlao:pearl:palette', 'vermilion')
    localStorage.setItem('ohlao:pearl:design', 'astryx')
    localStorage.setItem('ohlao:pearl:pack', 'paper')
    localStorage.setItem('ohlao:pearl:palette-custom', '1')
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('ohlao:pearl:mode-custom', '1')
    localStorage.setItem('ohlao:pearl:sidebar-variant', 'floating-islands')
    localStorage.setItem('ohlao:pearl:liquid-backdrop', 'fluid')
    localStorage.setItem('ohlao_home_layout_mode', 'vertical')
    localStorage.setItem('auth_token', 'keep-session-token')
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('ios')
    expect(pearlDesign.value).toBe('ios')
    expect(pearlPack.value).toBe('liquid')
    expect(root.dataset.theme).toBe('light')
    expect(localStorage.getItem('ohlao:pearl:default-theme-rev')).toBe('liquid-pastel-v2')
    expect(localStorage.getItem('ohlao:pearl:sidebar-variant')).toBeNull()
    expect(localStorage.getItem('ohlao:pearl:liquid-backdrop')).toBeNull()
    expect(localStorage.getItem('ohlao_home_layout_mode')).toBeNull()
    expect(localStorage.getItem('auth_token')).toBe('keep-session-token')

    // After liquid-pastel-v2 is stamped, choosing another theme manually IS permanently preserved.
    localStorage.setItem('ohlao:pearl:palette', 'glacier')
    localStorage.setItem('ohlao:pearl:design', 'glass')
    localStorage.setItem('ohlao:pearl:pack', 'frost')
    localStorage.setItem('ohlao:pearl:palette-custom', '1')
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('glacier')
    expect(pearlDesign.value).toBe('glass')
    expect(pearlPack.value).toBe('frost')

    // Default stays light even if OS prefers dark, until user explicitly chooses system mode.
    localStorage.clear()
    vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }))
    initializePearlAppearance()
    expect(root.dataset.theme).toBe('light')

    localStorage.setItem('ohlao:pearl:mode-preference', 'system')
    initializePearlAppearance()
    expect(root.dataset.theme).toBe('dark')
  })

  it('keeps explicit light and color preferences and pauses hidden decoration', () => {
    localStorage.setItem('theme', 'light')
    localStorage.setItem('ohlao:pearl:palette', 'liquid-glass')
    localStorage.setItem('ohlao:pearl:palette-custom', '1')
    initializePearlAppearance()
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.palette).toBe('liquid-glass')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(root.dataset.pearlMotionPaused).toBe('true')
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    expect(root.dataset.pearlMotionPaused).toBe('false')
  })

  it('starts at 15px, scales type without changing root layout size, and resets to 15px', () => {
    localStorage.clear()
    initializePearlAppearance()
    expect(pearlFontSize.value).toBe(100)
    expect(pearlFontPixels.value).toBe(15)
    expect(Number(root.style.getPropertyValue('--font-scale')) * 13).toBeCloseTo(15)
    expect(root.style.fontSize).toBe('')
    setPearlFontSize(120)
    expect(pearlFontPixels.value).toBe(18)
    setPearlFontSize(100)
    expect(pearlFontPixels.value).toBe(15)
    expect(localStorage.getItem('ohlao:pearl:font-size')).toBe('100')
  })

  it('keeps the real theme control active during consecutive opposite clicks', async () => {
    vi.useFakeTimers()
    wrapper = mount(PearlAppearance, { attachTo: document.body })
    const lightBtn = wrapper.get('[aria-label="浅色模式"]')
    const darkBtn = wrapper.get('[aria-label="深色模式"]')
    ;(darkBtn.element as HTMLButtonElement).focus()
    await darkBtn.trigger('click')
    expect(darkBtn.attributes('aria-pressed')).toBe('true')
    expect(root.dataset.theme).toBe('dark')
    await lightBtn.trigger('click')
    expect(lightBtn.attributes('aria-pressed')).toBe('true')
    expect(lightBtn.attributes('disabled')).toBeUndefined()
    expect(root.dataset.theme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    vi.advanceTimersByTime(900)
    expect(root.dataset.pearlAppearanceMotion).toBeUndefined()
  })

  it('commits consecutive preferences when animation support is unavailable', () => {
    setPearlDark(true, click())
    setPearlPalette('liquid-glass', click())
    setPearlDark(false, click())
    setPearlPalette('wasteland-industrial', click())
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.palette).toBe('wasteland-industrial')
    expect(pearlPalette.value).toBe('wasteland-industrial')
    expect(document.querySelector('.pearl-appearance-veil')).toBeNull()
  })

  it('does not animate hidden tabs', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    setPearlDark(true, click())
    expect(root.dataset.theme).toBe('dark')
    expect(root.dataset.pearlAppearanceMotion).toBeUndefined()
  })

  it('retains safe defaults and session changes if saved preferences cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    setPearlPalette('unknown')
    setPearlFontSize(Number.NaN)
    setPearlDark(true)
    expect(root.dataset.palette).toBe('ios')
    expect(Number(root.style.getPropertyValue('--font-scale')) * 13).toBeCloseTo(15)
    expect(root.dataset.theme).toBe('dark')
  })

  it('inherits upstream @ai-design-system/tokens radii forward and bridges Tailwind utilities without reverse --ui-radius overrides', () => {
    const pearlCss = readFileSync(resolve(__dirname, '../pearl.css'), 'utf8')
    const tailwindCfg = readFileSync(resolve(__dirname, '../../../../tailwind.config.js'), 'utf8')
    expect(pearlCss).toContain("@import '@ai-design-system/styles/tailwind-bridge.css';")
    expect(pearlCss).toContain(":root.ui-theme[data-ui-theme='pearl'][data-palette][data-theme]")
    expect(pearlCss).toContain('--radius-control: var(--ui-radius-control, 10px);')
    expect(pearlCss).toContain('--radius-panel: var(--ui-panel-radius, 14px);')
    expect(tailwindCfg).toContain("var(--ui-radius-control-capped")
    expect(tailwindCfg).toContain("var(--ui-panel-radius")
    expect(root.dataset.uiUnifiedControls).toBe('true')

    const styleLayoutsCss = readCssWithLocalImports(resolve(__dirname, '../style-layouts.css'))
    expect(styleLayoutsCss).toContain(":root[data-ui-theme='pearl'][data-palette] .pearl-popover.pearl-appearance-popover")
    expect(styleLayoutsCss).toContain('padding: 0;')
  })

  it('enforces thin manifest boundary on style-layouts.css and verifies all 5 modular theme stylesheets exist', () => {
    const manifestPath = resolve(__dirname, '../style-layouts.css')
    const manifestRaw = readFileSync(manifestPath, 'utf8')
    const manifestLines = manifestRaw.trimEnd().split(/\r?\n/)
    expect(manifestLines.length).toBeLessThanOrEqual(25)
    expect(manifestRaw).not.toContain('{')

    const expectedModules = [
      './styles/pearl-theme-frost-gold.css',
      './styles/pearl-theme-liquid.css',
      './styles/pearl-theme-minimal.css',
      './styles/pearl-density-effects.css',
      './styles/pearl-theme-packs.css',
    ]

    for (const relModule of expectedModules) {
      expect(manifestRaw).toContain(`@import '${relModule}';`)
      const moduleContent = readFileSync(resolve(__dirname, '..', relModule), 'utf8').trim()
      expect(moduleContent.length).toBeGreaterThan(0)
    }
  })

  it('applies subsite default palette and color mode only when user has not customized them', () => {
    localStorage.clear()
    ;(window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__ = {
      is_subsite: true,
      subsite_default_theme_palette: 'black-gold',
      subsite_default_theme_mode: 'light',
    }
    initializePearlAppearance()
    expect(root.dataset.palette).toBe('black-gold')
    expect(root.dataset.theme).toBe('light')

    applySiteDefaultAppearanceIfUnset(true, 'vermilion', 'dark')
    expect(root.dataset.palette).toBe('vermilion')
    expect(root.dataset.theme).toBe('dark')

    // User customizes palette manually -> subsequent subsite default updates do not overwrite palette.
    setPearlPalette('cobalt')
    applySiteDefaultAppearanceIfUnset(true, 'iris', 'light')
    expect(root.dataset.palette).toBe('cobalt')
    expect(root.dataset.theme).toBe('light')

    resetPearlAppearance()
    expect(root.dataset.palette).toBe('black-gold')
    expect(root.dataset.theme).toBe('light')
    delete (window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__
  })

  it('prevents segmented clipping, double-tray glow banners, and mixed pill/square control radii across header, dashboard, and ops cards', () => {
    const readPearl = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8')
    const readView = (rel: string) => readFileSync(resolve(__dirname, '../../../views', rel), 'utf8')

    // 1. Segmented granularity control must expand to fit labels instead of locking to 86px/96px/108px
    const pearlCss = readPearl('pearl.css')
    const surfacesCss = readPearl('surfaces.css')
    const usageSurface = readPearl('components/usage/PearlUsageSurface.vue')
    expect(pearlCss).toContain('.pearl-header-page-actions .usage-granularity { width: auto; flex: none; }')
    expect(surfacesCss).toContain(":root[data-ui-theme='pearl'][data-palette] .usage-granularity { width: auto; }")
    expect(usageSurface).toContain('.pearl-usage-surface :deep(.usage-granularity){width:auto;')

    // 2. User Dashboard glow banner must stay flush (no outer 18px double-nested tray)
    const userDash = readPearl('components/overview/PearlUserDashboard.vue')
    expect(userDash).toContain('<UiGlowBorder class="workspace-quickbar-glow" frame="flush"')
    expect(userDash).not.toMatch(/\.quickbar-(?:copy|chip)\{[^}]*border-radius:\s*[78]px/)
    expect(userDash).toContain('border-radius:var(--radius-control,10px)')

    // 3. Header & chart interactive controls share --radius-control (zero hardcoded mixed pill/square drift)
    expect(readPearl('components/PearlHeader.vue')).toContain('border-radius: var(--radius-control, 8px);')
    expect(readPearl('components/header/PearlAnnouncementCenter.vue')).toContain('border-radius:var(--radius-control,9px)')
    expect(readPearl('components/header/PearlAccountOverview.vue')).toContain('border-radius:var(--radius-control,8px)')
    expect(readPearl('components/overview/PearlUserCharts.vue')).toContain('border-radius:var(--radius-control,8px)')
    expect(readPearl('components/usage/PearlUsageCharts.vue')).toContain('border-radius:var(--radius-control,8px)')

    // 4. Ops Dashboard card toolbar buttons follow --radius-control rather than hardcoded Tailwind rounded-lg
    for (const file of [
      'admin/ops/components/OpsGPTDegradeCard.vue',
      'admin/ops/components/OpsConcurrencyCard.vue',
      'admin/ops/components/OpsThroughputTrendChart.vue',
      'admin/ops/components/OpsErrorDistributionChart.vue',
      'admin/ops/components/OpsErrorTrendChart.vue',
      'admin/ops/components/OpsAlertRulesCard.vue',
    ]) {
      expect(readView(file)).toContain('rounded-[var(--radius-control,')
    }

    // 5. Plan A bare-track ceramic segment controls across Liquid Glass & all themes (crisp --text ink on ceramic tile)
    const densityCss = readPearl('styles/pearl-density-effects.css')
    expect(densityCss).toContain('--segment-fill: var(--ui-btn-bg, var(--ios-glass-strong, var(--surface)));')
    expect(densityCss).toContain('color: var(--text);')

    // 6. Unified Plan A ceramic secondary buttons, bare-track segments, transparent table headers & clean key tiles
    expect(surfacesCss).toContain('.po-button:not(.po-primary)')
    expect(surfacesCss).toContain('.po-icon-button')
    expect(surfacesCss).toContain('background: transparent;')
    expect(readPearl('styles/pearl-theme-packs.css')).toContain('.pearl-table-scroll.is-scrollable :is(th.pearl-sticky-cell, td.pearl-sticky-cell)')
    const backToTop = readFileSync(resolve(__dirname, '../../../components/common/BackToTopButton.vue'), 'utf8')
    expect(backToTop).toContain('data-ui-shape="circle"')
    expect(backToTop).toContain('border-radius: 9999px !important')
    expect(backToTop).toContain('is-relay')
    expect(backToTop).toContain('is-launching')
  })
})
