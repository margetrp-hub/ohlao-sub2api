/**
 * Shared Pearl / CraftUI appearance store (zustand).
 * Reads and writes the exact same localStorage keys as Vue
 * `frontend/src/ui/pearl/appearance.ts` so cross-plane navigation preserves
 * design language, palette, light/dark mode, glass controls, and font settings.
 */
import { create } from 'zustand'
import {
  DEFAULT_DESIGNS,
  ALL_FONTS,
  applyAppearanceToRoot,
  withThemeTransition,
  type AppearanceBundleOption,
} from '@ai-design-system/react/primitives'

export type ModePreference = 'light' | 'dark' | 'system'
export type DensityOption = 'comfortable' | 'compact'
export type GlassVariant = 'clear' | 'regular' | 'tinted'

const MODE_CUSTOM_KEY = 'ohlao:pearl:mode-custom'
const MODE_AUTO_DEFAULT_KEY = 'ohlao:pearl:mode-site-default'
const MODE_PREF_KEY = 'ohlao:pearl:mode-preference'
const PALETTE_CUSTOM_KEY = 'ohlao:pearl:palette-custom'
const PALETTE_AUTO_DEFAULT_KEY = 'ohlao:pearl:palette-site-default'

const CANONICAL_DESIGNS = new Set<string>(DEFAULT_DESIGNS.map((d) => d.value))
const CANONICAL_FONTS = new Set<string>(ALL_FONTS.map((f) => f.value))

const loadedDesigns = new Set<string>(['astryx', 'ios', 'base'])
const LAZY_DESIGN_LOADERS: Readonly<Record<string, () => Promise<unknown>>> = {
  material: () => import('@ai-design-system/styles/languages/material.css'),
  glass: () => import('@ai-design-system/styles/languages/glass.css'),
  geist: () => import('@ai-design-system/styles/languages/geist.css'),
  carbon: () => import('@ai-design-system/styles/languages/carbon.css'),
  atelier: () => import('@ai-design-system/styles/languages/atelier.css'),
  brutal: () => import('@ai-design-system/styles/languages/brutal.css'),
  nexus: () => import('@ai-design-system/styles/languages/nexus.css'),
  bento: () => import('@ai-design-system/styles/languages/bento.css'),
  obsidian: () => import('@ai-design-system/styles/languages/obsidian.css'),
}

function ensureDesignStyles(design: string): void {
  if (loadedDesigns.has(design)) return
  const loader = LAZY_DESIGN_LOADERS[design]
  if (!loader) return
  loadedDesigns.add(design)
  void loader().catch(() => {
    loadedDesigns.delete(design)
  })
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore storage quota/privacy errors
  }
}

function removeKey(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore
  }
}

function readSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return Boolean(window.matchMedia('(prefers-color-scheme: dark)').matches)
  } catch {
    return false
  }
}

function hasExplicitMode(): boolean {
  const saved = read('theme')
  if (saved !== 'light' && saved !== 'dark') return false
  if (read(MODE_CUSTOM_KEY) === '1') return true
  return read(MODE_AUTO_DEFAULT_KEY) !== '1'
}

function resolveInitialMode(): { mode: 'light' | 'dark'; modePreference: ModePreference } {
  const savedPref = read(MODE_PREF_KEY)
  if (savedPref === 'light' || savedPref === 'dark') {
    return { mode: savedPref, modePreference: savedPref }
  }
  if (hasExplicitMode()) {
    const explicit = read('theme') === 'dark' ? 'dark' : 'light'
    return { mode: explicit, modePreference: explicit }
  }
  const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ : undefined
  if (cfg?.is_subsite) {
    const subMode = String(cfg.subsite_default_theme_mode ?? '').toLowerCase()
    if (subMode === 'dark') return { mode: 'dark', modePreference: 'system' }
    if (subMode === 'light') return { mode: 'light', modePreference: 'system' }
  }
  return { mode: readSystemDark() ? 'dark' : 'light', modePreference: 'system' }
}

function resolveInitialPalette(): string {
  const saved = read('ohlao:pearl:palette')
  if (saved && (read(PALETTE_CUSTOM_KEY) === '1' || read(PALETTE_AUTO_DEFAULT_KEY) !== '1')) {
    return saved
  }
  const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ : undefined
  if (cfg?.is_subsite && cfg.subsite_default_theme_palette) {
    return String(cfg.subsite_default_theme_palette)
  }
  return saved || 'vermilion'
}

function resolveInitialDesign(): string {
  const saved = read('ohlao:pearl:design')
  if (saved && CANONICAL_DESIGNS.has(saved)) return saved
  return 'astryx'
}

function resolveInitialGlassVariant(): GlassVariant {
  const saved = read('ohlao:pearl:glass-variant')
  if (saved === 'clear' || saved === 'regular' || saved === 'tinted') return saved
  return 'clear'
}

function resolveInitialTransparency(): number {
  const raw = read('ohlao:pearl:transparency')
  if (raw === null || raw === '') return 86
  const num = Number(raw)
  return Number.isFinite(num) ? Math.max(0, Math.min(100, Math.round(num))) : 86
}

function resolveInitialFont(): string {
  const saved = read('ohlao:pearl:font')
  return saved && CANONICAL_FONTS.has(saved) ? saved : 'geist'
}

function resolveInitialFontSize(): number {
  const raw = read('ohlao:pearl:font-size')
  const num = Number(raw)
  return Number.isFinite(num) && num >= 85 && num <= 125 ? Math.round(num) : 100
}

export interface AppearanceState {
  mode: 'light' | 'dark'
  modePreference: ModePreference
  design: string
  palette: string
  pack: string
  decoration: string
  glassVariant: GlassVariant
  transparency: number
  density: DensityOption
  font: string
  fontSize: number
  applyToRoot: () => void
  setModePreference: (pref: ModePreference) => void
  applyBundle: (bundle: AppearanceBundleOption) => void
  setDesign: (design: string) => void
  setPalette: (palette: string) => void
  setDecoration: (decoration: string) => void
  setGlassVariant: (variant: GlassVariant) => void
  setTransparency: (transparency: number) => void
  setDensity: (density: DensityOption) => void
  setFont: (font: string) => void
  setFontSize: (fontSize: number) => void
  reset: () => void
}

function syncRoot(state: Pick<
  AppearanceState,
  'mode' | 'modePreference' | 'design' | 'palette' | 'pack' | 'decoration' | 'glassVariant' | 'transparency' | 'density' | 'font' | 'fontSize'
>): void {
  if (typeof document === 'undefined') return
  ensureDesignStyles(state.design)
  const root = document.documentElement
  root.classList.add('ui-theme')
  root.dataset.uiUnifiedControls = 'true'
  applyAppearanceToRoot(
    {
      mode: state.mode,
      design: state.design,
      palette: state.palette,
      density: state.density,
      font: state.font,
      glassVariant: state.glassVariant,
      transparency: state.transparency,
      decoration: state.decoration === 'auto' ? undefined : state.decoration,
      pack: state.pack || null,
    },
    root,
  )
  if (state.design === 'ios' || state.design === 'glass') {
    root.dataset.uiForceGlass = 'true'
  } else {
    delete root.dataset.uiForceGlass
  }
  root.classList.toggle('dark', state.mode === 'dark')
  root.dataset.theme = state.mode
  root.dataset.uiMode = state.mode
  root.dataset.themePreference = state.modePreference
  root.dataset.palette = state.palette
  root.dataset.uiPalette = state.palette
  if (state.fontSize !== 100) {
    root.style.fontSize = `${((15 * state.fontSize) / 100).toFixed(2)}px`
  } else {
    root.style.removeProperty('font-size')
  }
}

const initialMode = resolveInitialMode()

export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  mode: initialMode.mode,
  modePreference: initialMode.modePreference,
  design: resolveInitialDesign(),
  palette: resolveInitialPalette(),
  pack: read('ohlao:pearl:pack') || 'paper',
  decoration: read('ohlao:pearl:decoration') || 'auto',
  glassVariant: resolveInitialGlassVariant(),
  transparency: resolveInitialTransparency(),
  density: read('ohlao:pearl:density') === 'compact' ? 'compact' : 'comfortable',
  font: resolveInitialFont(),
  fontSize: resolveInitialFontSize(),

  applyToRoot: () => {
    syncRoot(get())
  },

  setModePreference: (pref) => {
    const nextMode = pref === 'system' ? (readSystemDark() ? 'dark' : 'light') : pref
    save(MODE_PREF_KEY, pref)
    if (pref === 'system') {
      removeKey('theme')
      removeKey(MODE_CUSTOM_KEY)
    } else {
      save('theme', nextMode)
      save(MODE_CUSTOM_KEY, '1')
      removeKey(MODE_AUTO_DEFAULT_KEY)
    }
    withThemeTransition(() => {
      set({ mode: nextMode, modePreference: pref })
      syncRoot(get())
    })
  },

  applyBundle: (bundle) => {
    const nextMode = bundle.mode === 'dark' ? 'dark' : 'light'
    const nextDesign = CANONICAL_DESIGNS.has(bundle.design) ? bundle.design : 'astryx'
    const nextPalette = bundle.palette || 'vermilion'
    const nextDecoration = bundle.decoration || 'auto'
    const nextGlass = bundle.glassVariant ?? get().glassVariant
    const nextFont = bundle.font && CANONICAL_FONTS.has(bundle.font) ? bundle.font : get().font
    save('ohlao:pearl:pack', bundle.id)
    save('ohlao:pearl:design', nextDesign)
    save('ohlao:pearl:palette', nextPalette)
    save('ohlao:pearl:decoration', nextDecoration)
    save('ohlao:pearl:glass-variant', nextGlass)
    save('ohlao:pearl:font', nextFont)
    save('theme', nextMode)
    save(MODE_PREF_KEY, nextMode)
    save(MODE_CUSTOM_KEY, '1')
    save(PALETTE_CUSTOM_KEY, '1')
    removeKey(MODE_AUTO_DEFAULT_KEY)
    removeKey(PALETTE_AUTO_DEFAULT_KEY)
    withThemeTransition(() => {
      set({
        pack: bundle.id,
        design: nextDesign,
        palette: nextPalette,
        decoration: nextDecoration,
        glassVariant: nextGlass,
        font: nextFont,
        mode: nextMode,
        modePreference: nextMode,
      })
      syncRoot(get())
    })
  },

  setDesign: (design) => {
    const next = CANONICAL_DESIGNS.has(design) ? design : 'astryx'
    save('ohlao:pearl:design', next)
    save(PALETTE_CUSTOM_KEY, '1')
    removeKey('ohlao:pearl:pack')
    withThemeTransition(() => {
      set({ design: next, pack: '' })
      syncRoot(get())
    })
  },

  setPalette: (palette) => {
    save('ohlao:pearl:palette', palette)
    save(PALETTE_CUSTOM_KEY, '1')
    removeKey('ohlao:pearl:pack')
    withThemeTransition(() => {
      set({ palette, pack: '' })
      syncRoot(get())
    })
  },

  setDecoration: (decoration) => {
    save('ohlao:pearl:decoration', decoration)
    set({ decoration })
    syncRoot(get())
  },

  setGlassVariant: (glassVariant) => {
    save('ohlao:pearl:glass-variant', glassVariant)
    set({ glassVariant })
    syncRoot(get())
  },

  setTransparency: (transparency) => {
    const clamped = Math.max(0, Math.min(100, Math.round(transparency)))
    save('ohlao:pearl:transparency', String(clamped))
    set({ transparency: clamped })
    syncRoot(get())
  },

  setDensity: (density) => {
    save('ohlao:pearl:density', density)
    set({ density })
    syncRoot(get())
  },

  setFont: (font) => {
    const next = CANONICAL_FONTS.has(font) ? font : 'geist'
    save('ohlao:pearl:font', next)
    set({ font: next })
    syncRoot(get())
  },

  setFontSize: (fontSize) => {
    const clamped = Math.max(85, Math.min(125, Math.round(fontSize)))
    save('ohlao:pearl:font-size', String(clamped))
    set({ fontSize: clamped })
    syncRoot(get())
  },

  reset: () => {
    for (const key of [
      'theme',
      MODE_PREF_KEY,
      MODE_CUSTOM_KEY,
      PALETTE_CUSTOM_KEY,
      'ohlao:pearl:pack',
      'ohlao:pearl:design',
      'ohlao:pearl:palette',
      'ohlao:pearl:decoration',
      'ohlao:pearl:glass-variant',
      'ohlao:pearl:transparency',
      'ohlao:pearl:density',
      'ohlao:pearl:font',
      'ohlao:pearl:font-size',
    ]) {
      removeKey(key)
    }
    const modeInfo = resolveInitialMode()
    withThemeTransition(() => {
      set({
        mode: modeInfo.mode,
        modePreference: modeInfo.modePreference,
        design: 'astryx',
        palette: resolveInitialPalette(),
        pack: 'paper',
        decoration: 'auto',
        glassVariant: 'clear',
        transparency: 86,
        density: 'comfortable',
        font: 'geist',
        fontSize: 100,
      })
      syncRoot(get())
    })
  },
}))
