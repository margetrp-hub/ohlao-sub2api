import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_THEME_REV_KEY,
  SITE_DEFAULT_THEME_REV,
  rehydrateAppearanceFromStorage,
  useAppearanceStore,
} from '@/stores/appearance'

describe('React appearance store — Liquid Glass Pastel Ribbon default & one-time reset', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )
    delete (window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__
  })

  afterEach(() => {
    delete (window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__
    vi.unstubAllGlobals()
  })

  it('defaults fresh visitors to Liquid Glass · Light · Clear · Pastel · Fluid-Ribbon even when OS prefers dark', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    )
    rehydrateAppearanceFromStorage()
    const s = useAppearanceStore.getState()
    expect(s.design).toBe('ios')
    expect(s.palette).toBe('ios')
    expect(s.pack).toBe('liquid')
    expect(s.mode).toBe('light')
    expect(s.modePreference).toBe('light')
    expect(s.glassVariant).toBe('clear')
    expect(s.transparency).toBe(86)
    expect(s.liquidBackdrop).toBe('pastel')
    expect(s.sidebarVariant).toBe('fluid-ribbon')
    expect(s.ambientBreath).toBe('soft')
    expect(s.decoration).toBe('gradient')
    expect(localStorage.getItem(DEFAULT_THEME_REV_KEY)).toBe(SITE_DEFAULT_THEME_REV)

    const root = document.documentElement
    expect(root.dataset.uiDesign).toBe('ios')
    expect(root.dataset.palette).toBe('ios')
    expect(root.dataset.uiPack).toBe('liquid')
    expect(root.dataset.theme).toBe('light')
    expect(root.dataset.uiGlass).toBe('clear')
    expect(root.dataset.uiLiquidBg).toBe('pastel')
    expect(root.dataset.uiSidebar).toBe('fluid-ribbon')
  })

  it('unconditionally wipes pre-v2 user theme preferences once while keeping auth tokens and locale', () => {
    localStorage.setItem(DEFAULT_THEME_REV_KEY, 'paper-v1')
    localStorage.setItem('theme', 'dark')
    localStorage.setItem('ohlao:pearl:mode-preference', 'dark')
    localStorage.setItem('ohlao:pearl:mode-custom', '1')
    localStorage.setItem('ohlao:pearl:palette', 'vermilion')
    localStorage.setItem('ohlao:pearl:palette-custom', '1')
    localStorage.setItem('ohlao:pearl:design', 'astryx')
    localStorage.setItem('ohlao:pearl:pack', 'paper')
    localStorage.setItem('ohlao:pearl:glass-variant', 'tinted')
    localStorage.setItem('ohlao:pearl:transparency', '20')
    localStorage.setItem('ohlao:pearl:sidebar-variant', 'floating-islands')
    localStorage.setItem('ohlao:pearl:liquid-backdrop', 'obsidian')
    localStorage.setItem('ohlao_home_layout_mode', 'vertical')
    localStorage.setItem('auth_token', 'jwt-must-survive')
    localStorage.setItem('locale', 'en')

    rehydrateAppearanceFromStorage()
    const s = useAppearanceStore.getState()
    expect(s.design).toBe('ios')
    expect(s.palette).toBe('ios')
    expect(s.pack).toBe('liquid')
    expect(s.mode).toBe('light')
    expect(s.glassVariant).toBe('clear')
    expect(s.transparency).toBe(86)
    expect(s.liquidBackdrop).toBe('pastel')
    expect(s.sidebarVariant).toBe('fluid-ribbon')
    expect(localStorage.getItem(DEFAULT_THEME_REV_KEY)).toBe(SITE_DEFAULT_THEME_REV)
    expect(localStorage.getItem('ohlao_home_layout_mode')).toBeNull()
    expect(localStorage.getItem('auth_token')).toBe('jwt-must-survive')
    expect(localStorage.getItem('locale')).toBe('en')
  })

  it('persists new user customizations made after liquid-pastel-v2 is stamped', () => {
    rehydrateAppearanceFromStorage()
    const store = useAppearanceStore.getState()
    store.setModePreference('dark')
    store.setPalette('black-gold')
    store.setSidebarVariant('floating-islands')
    store.setLiquidBackdrop('none')
    rehydrateAppearanceFromStorage()
    expect(useAppearanceStore.getState().liquidBackdrop).toBe('none')

    store.setLiquidBackdrop('nature')

    rehydrateAppearanceFromStorage()
    const reloaded = useAppearanceStore.getState()
    expect(reloaded.mode).toBe('dark')
    expect(reloaded.modePreference).toBe('dark')
    expect(reloaded.palette).toBe('black-gold')
    expect(reloaded.sidebarVariant).toBe('floating-islands')
    expect(reloaded.liquidBackdrop).toBe('nature')
  })

  it('honors subsite default palette and mode from window.__APP_CONFIG__', () => {
    ;(window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__ = {
      is_subsite: true,
      subsite_default_theme_palette: 'black-gold',
      subsite_default_theme_mode: 'dark',
    }
    rehydrateAppearanceFromStorage()
    const s = useAppearanceStore.getState()
    expect(s.palette).toBe('black-gold')
    expect(s.mode).toBe('dark')
    expect(s.modePreference).toBe('dark')
  })
})
