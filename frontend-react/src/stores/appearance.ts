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
export type SidebarVariant =
  | 'floating-islands'
  | 'frameless'
  | 'magnetic-rail'
  | 'spatial-capsule'
  | 'fluid-ribbon'
export type AmbientBreath = 'off' | 'soft'
export type LiquidBackdrop = 'none' | 'fluid' | 'obsidian' | 'pastel' | 'nature'

const SIDEBAR_VARIANT_KEY = 'ohlao:pearl:sidebar-variant'
const AMBIENT_BREATH_KEY = 'ohlao:pearl:ambient-breath'
const LIQUID_BACKDROP_KEY = 'ohlao:pearl:liquid-backdrop'
const VALID_SIDEBAR_VARIANTS = new Set<SidebarVariant>([
  'floating-islands',
  'frameless',
  'magnetic-rail',
  'spatial-capsule',
  'fluid-ribbon',
])
const VALID_LIQUID_BACKDROPS = new Set<LiquidBackdrop>([
  'none',
  'fluid',
  'obsidian',
  'pastel',
  'nature',
])
const LEGACY_LIQUID_BACKDROP_MAP: Record<string, LiquidBackdrop> = {
  'tahoe-hd': 'fluid',
  'celadon-hd': 'nature',
  'caustic-live': 'pastel',
  'fluted-live': 'obsidian',
  aurora: 'fluid',
}

const MODE_CUSTOM_KEY = 'ohlao:pearl:mode-custom'
const MODE_AUTO_DEFAULT_KEY = 'ohlao:pearl:mode-site-default'
const MODE_PREF_KEY = 'ohlao:pearl:mode-preference'
const PALETTE_CUSTOM_KEY = 'ohlao:pearl:palette-custom'
const PALETTE_AUTO_DEFAULT_KEY = 'ohlao:pearl:palette-site-default'

export const DEFAULT_THEME_REV_KEY = 'ohlao:pearl:default-theme-rev'
export const SITE_DEFAULT_THEME_REV = 'liquid-pastel-v2'
const DEFAULT_SITE_DESIGN = 'ios'
const DEFAULT_SITE_PALETTE = 'ios'
const DEFAULT_SITE_PACK = 'liquid'
const DEFAULT_SITE_DECORATION = 'gradient'
const DEFAULT_SITE_SIDEBAR: SidebarVariant = 'fluid-ribbon'
const DEFAULT_SITE_LIQUID_BACKDROP: LiquidBackdrop = 'pastel'

export const LEGACY_THEME_RESET_KEYS = [
  'theme',
  MODE_PREF_KEY,
  MODE_CUSTOM_KEY,
  MODE_AUTO_DEFAULT_KEY,
  'ohlao:pearl:palette',
  PALETTE_CUSTOM_KEY,
  PALETTE_AUTO_DEFAULT_KEY,
  'ohlao:pearl:pack',
  'ohlao:pearl:design',
  'ohlao:pearl:decoration',
  'ohlao:pearl:glass-variant',
  'ohlao:pearl:transparency',
  'ohlao:pearl:density',
  'ohlao:pearl:font',
  'ohlao:pearl:font-size',
  'ohlao:pearl:material',
  SIDEBAR_VARIANT_KEY,
  AMBIENT_BREATH_KEY,
  LIQUID_BACKDROP_KEY,
  'ohlao:pearl:magnetic-pinned',
  'ohlao_home_layout_mode',
] as const

/**
 * Unconditionally wipe pre-v2 user appearance/layout overrides once per browser
 * when adopting the new Liquid Glass · Light · Clear · Pastel · Fluid-Ribbon default,
 * leaving auth tokens and locale untouched. Subsequent user changes after
 * `liquid-pastel-v2` is stamped are remembered normally.
 */
export function migrateDefaultThemeRevisionOnce(): boolean {
  if (read(DEFAULT_THEME_REV_KEY) === SITE_DEFAULT_THEME_REV) return false
  for (const key of LEGACY_THEME_RESET_KEYS) {
    removeKey(key)
  }
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  return true
}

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
  if (savedPref === 'system') {
    return { mode: readSystemDark() ? 'dark' : 'light', modePreference: 'system' }
  }
  if (hasExplicitMode()) {
    const explicit = read('theme') === 'dark' ? 'dark' : 'light'
    return { mode: explicit, modePreference: explicit }
  }
  const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ : undefined
  if (cfg?.is_subsite) {
    const subMode = String(cfg.subsite_default_theme_mode ?? '').toLowerCase()
    if (subMode === 'dark') return { mode: 'dark', modePreference: 'dark' }
    if (subMode === 'light') return { mode: 'light', modePreference: 'light' }
  }
  return { mode: 'light', modePreference: 'light' }
}

function resolveInitialPalette(): string {
  const saved = read('ohlao:pearl:palette')
  if (saved && (read(PALETTE_CUSTOM_KEY) === '1' || read(PALETTE_AUTO_DEFAULT_KEY) !== '1' || saved !== DEFAULT_SITE_PALETTE)) {
    return saved
  }
  const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ : undefined
  if (cfg?.is_subsite && cfg.subsite_default_theme_palette) {
    return String(cfg.subsite_default_theme_palette)
  }
  return saved || DEFAULT_SITE_PALETTE
}

function resolveInitialDesign(palette: string): string {
  const saved = read('ohlao:pearl:design')
  if (saved && CANONICAL_DESIGNS.has(saved)) return saved
  const cfg = typeof window !== 'undefined' ? window.__APP_CONFIG__ : undefined
  if (cfg?.is_subsite && cfg.subsite_default_theme_palette && palette !== DEFAULT_SITE_PALETTE && palette !== 'liquid-glass') {
    return 'astryx'
  }
  return DEFAULT_SITE_DESIGN
}

function resolveInitialPack(palette: string, design: string): string {
  const saved = read('ohlao:pearl:pack')
  if (saved !== null) return saved
  if (read(PALETTE_CUSTOM_KEY) === '1') return ''
  return design === DEFAULT_SITE_DESIGN && palette === DEFAULT_SITE_PALETTE ? DEFAULT_SITE_PACK : ''
}

function resolveInitialDecoration(pack: string): string {
  const saved = read('ohlao:pearl:decoration')
  if (saved) return saved
  if (pack === 'liquid') return DEFAULT_SITE_DECORATION
  if (pack === 'paper') return 'paper'
  return 'auto'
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

function resolveInitialSidebarVariant(): SidebarVariant {
  const saved = read(SIDEBAR_VARIANT_KEY) as SidebarVariant | null
  if (saved && VALID_SIDEBAR_VARIANTS.has(saved)) return saved
  return DEFAULT_SITE_SIDEBAR
}

function resolveInitialAmbientBreath(): AmbientBreath {
  const saved = read(AMBIENT_BREATH_KEY)
  if (saved === 'off' || saved === 'soft') return saved
  return 'soft'
}

function resolveInitialLiquidBackdrop(): LiquidBackdrop {
  const saved = read(LIQUID_BACKDROP_KEY)
  if (saved && VALID_LIQUID_BACKDROPS.has(saved as LiquidBackdrop)) {
    return saved as LiquidBackdrop
  }
  if (saved && LEGACY_LIQUID_BACKDROP_MAP[saved]) {
    return LEGACY_LIQUID_BACKDROP_MAP[saved]
  }
  return DEFAULT_SITE_LIQUID_BACKDROP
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
  sidebarVariant: SidebarVariant
  ambientBreath: AmbientBreath
  liquidBackdrop: LiquidBackdrop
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
  setSidebarVariant: (variant: SidebarVariant) => void
  setAmbientBreath: (ambient: AmbientBreath) => void
  setLiquidBackdrop: (backdrop: LiquidBackdrop) => void
  reset: () => void
}

const FONT_FAMILIES: Readonly<Record<string, string>> = {
  geist: "'Geist Variable', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  manrope: "'Manrope Variable', 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  'noto-sans': "'Noto Sans SC Variable', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  'noto-serif': "Georgia, 'Noto Serif SC Variable', 'Noto Serif SC', 'Songti SC', 'STSong', serif",
  wenkai: "'LXGW WenKai', 'Noto Serif SC Variable', 'Songti SC', serif",
  'space-grotesk': "'Space Grotesk Variable', 'Geist Variable', 'PingFang SC', 'Noto Sans SC', sans-serif",
  'plex-mono': "'IBM Plex Mono', 'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, monospace",
}

function syncRoot(state: Pick<
  AppearanceState,
  'mode' | 'modePreference' | 'design' | 'palette' | 'pack' | 'decoration' | 'glassVariant' | 'transparency' | 'density' | 'font' | 'fontSize' | 'sidebarVariant' | 'ambientBreath' | 'liquidBackdrop'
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
    { themeColor: state.mode === 'dark' ? '#121411' : '#f1efe8' },
  )
  // MUST come AFTER applyAppearanceToRoot (which resets data-ui-theme="true")
  // so every :root[data-ui-theme='pearl'] theme pack, liquid glass, spotlight,
  // density, and form control rule matches identically to Vue Pearl.
  root.dataset.uiTheme = 'pearl'
  root.dataset.uiDesign = state.design
  root.dataset.uiGlass = state.glassVariant
  root.dataset.uiGlassVariant = state.glassVariant
  if (state.pack) root.dataset.uiPack = state.pack
  else delete root.dataset.uiPack
  if (state.design === 'ios' || state.design === 'glass' || state.palette === 'liquid-glass') {
    root.dataset.uiForceGlass = 'true'
    const opacityPct = Math.max(0, Math.min(100, 100 - state.transparency))
    root.style.setProperty('--ui-glass-tint', `${opacityPct}%`)
    root.style.setProperty('--ui-glass-frost', String(opacityPct / 100))
  } else {
    delete root.dataset.uiForceGlass
  }
  root.classList.toggle('dark', state.mode === 'dark')
  root.dataset.theme = state.mode
  root.dataset.uiMode = state.mode
  root.dataset.themePreference = state.modePreference
  root.dataset.palette = state.palette
  root.dataset.uiPalette = state.palette
  root.dataset.uiDensity = state.density
  root.dataset.pearlDensity = state.density
  root.dataset.uiSidebar = state.sidebarVariant
  root.dataset.uiAmbient = state.ambientBreath
  root.dataset.uiLiquidBg = state.liquidBackdrop
  if (state.decoration === 'auto') {
    delete root.dataset.pearlDecoration
    delete root.dataset.uiDecoration
  } else {
    root.dataset.pearlDecoration = state.decoration
    root.dataset.uiDecoration = state.decoration
  }
  root.dataset.pearlFont = state.font
  const family = FONT_FAMILIES[state.font] || FONT_FAMILIES.geist
  const displayFamily =
    state.design === 'astryx' && state.font !== 'plex-mono'
      ? FONT_FAMILIES['noto-serif']
      : family
  root.style.setProperty('--font-sans', family)
  root.style.setProperty('--font-display', displayFamily)
  const fontPx = Number(((15 * state.fontSize) / 100).toFixed(2))
  root.style.setProperty('--font-scale', String(fontPx / 13))
  root.style.removeProperty('font-size')
}

function resolveAllInitialState(): Pick<
  AppearanceState,
  'mode' | 'modePreference' | 'design' | 'palette' | 'pack' | 'decoration' | 'glassVariant' | 'transparency' | 'density' | 'font' | 'fontSize' | 'sidebarVariant' | 'ambientBreath' | 'liquidBackdrop'
> {
  migrateDefaultThemeRevisionOnce()
  const modeInfo = resolveInitialMode()
  const palette = resolveInitialPalette()
  const design = resolveInitialDesign(palette)
  const pack = resolveInitialPack(palette, design)
  const decoration = resolveInitialDecoration(pack)
  return {
    mode: modeInfo.mode,
    modePreference: modeInfo.modePreference,
    design,
    palette,
    pack,
    decoration,
    glassVariant: resolveInitialGlassVariant(),
    transparency: resolveInitialTransparency(),
    density: read('ohlao:pearl:density') === 'compact' ? 'compact' : 'comfortable',
    font: resolveInitialFont(),
    fontSize: resolveInitialFontSize(),
    sidebarVariant: resolveInitialSidebarVariant(),
    ambientBreath: resolveInitialAmbientBreath(),
    liquidBackdrop: resolveInitialLiquidBackdrop(),
  }
}

const initialState = resolveAllInitialState()

export const useAppearanceStore = create<AppearanceState>((set, get) => ({
  ...initialState,

  applyToRoot: () => {
    syncRoot(get())
  },

  setModePreference: (pref) => {
    const nextMode = pref === 'system' ? (readSystemDark() ? 'dark' : 'light') : pref
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save(MODE_PREF_KEY, pref)
    if (pref === 'system') {
      removeKey('theme')
      removeKey(MODE_CUSTOM_KEY)
      save(MODE_AUTO_DEFAULT_KEY, '1')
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
    const nextDesign = CANONICAL_DESIGNS.has(bundle.design) ? bundle.design : DEFAULT_SITE_DESIGN
    const nextPalette = bundle.palette || DEFAULT_SITE_PALETTE
    const nextDecoration = bundle.decoration || 'auto'
    const nextGlass = bundle.glassVariant ?? get().glassVariant
    const nextFont = bundle.font && CANONICAL_FONTS.has(bundle.font) ? bundle.font : get().font
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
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
    const next = CANONICAL_DESIGNS.has(design) ? design : DEFAULT_SITE_DESIGN
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:design', next)
    save(PALETTE_CUSTOM_KEY, '1')
    removeKey('ohlao:pearl:pack')
    withThemeTransition(() => {
      set({ design: next, pack: '' })
      syncRoot(get())
    })
  },

  setPalette: (palette) => {
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:palette', palette)
    save(PALETTE_CUSTOM_KEY, '1')
    removeKey('ohlao:pearl:pack')
    withThemeTransition(() => {
      set({ palette, pack: '' })
      syncRoot(get())
    })
  },

  setDecoration: (decoration) => {
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:decoration', decoration)
    set({ decoration })
    syncRoot(get())
  },

  setGlassVariant: (glassVariant) => {
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:glass-variant', glassVariant)
    set({ glassVariant })
    syncRoot(get())
  },

  setTransparency: (transparency) => {
    const clamped = Math.max(0, Math.min(100, Math.round(transparency)))
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:transparency', String(clamped))
    set({ transparency: clamped })
    syncRoot(get())
  },

  setDensity: (density) => {
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:density', density)
    set({ density })
    syncRoot(get())
  },

  setFont: (font) => {
    const next = CANONICAL_FONTS.has(font) ? font : 'geist'
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:font', next)
    set({ font: next })
    syncRoot(get())
  },

  setFontSize: (fontSize) => {
    const clamped = Math.max(85, Math.min(125, Math.round(fontSize)))
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save('ohlao:pearl:font-size', String(clamped))
    set({ fontSize: clamped })
    syncRoot(get())
  },

  setSidebarVariant: (sidebarVariant) => {
    const next = VALID_SIDEBAR_VARIANTS.has(sidebarVariant) ? sidebarVariant : DEFAULT_SITE_SIDEBAR
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save(SIDEBAR_VARIANT_KEY, next)
    set({ sidebarVariant: next })
    syncRoot(get())
  },

  setAmbientBreath: (ambientBreath) => {
    const next: AmbientBreath = ambientBreath === 'off' ? 'off' : 'soft'
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save(AMBIENT_BREATH_KEY, next)
    set({ ambientBreath: next })
    syncRoot(get())
  },

  setLiquidBackdrop: (liquidBackdrop) => {
    const next = VALID_LIQUID_BACKDROPS.has(liquidBackdrop) ? liquidBackdrop : DEFAULT_SITE_LIQUID_BACKDROP
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    save(LIQUID_BACKDROP_KEY, next)
    set({ liquidBackdrop: next })
    syncRoot(get())
  },

  reset: () => {
    for (const key of LEGACY_THEME_RESET_KEYS) {
      removeKey(key)
    }
    save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
    const next = resolveAllInitialState()
    withThemeTransition(() => {
      set(next)
      syncRoot(get())
    })
  },
}))

/** Re-run revision migration and sync store state from localStorage (used by tests & cross-tab sync). */
export function rehydrateAppearanceFromStorage(): void {
  const next = resolveAllInitialState()
  useAppearanceStore.setState(next)
  syncRoot(useAppearanceStore.getState())
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (
      e.key === null ||
      e.key === 'theme' ||
      e.key === DEFAULT_THEME_REV_KEY ||
      e.key.startsWith('ohlao:pearl:')
    ) {
      rehydrateAppearanceFromStorage()
    }
  })
}

if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  try {
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    mql?.addEventListener?.('change', () => {
      const state = useAppearanceStore.getState()
      if (state.modePreference === 'system') {
        const nextMode = readSystemDark() ? 'dark' : 'light'
        useAppearanceStore.setState({ mode: nextMode })
        syncRoot(useAppearanceStore.getState())
      }
    })
  } catch {
    // ignore unsupported matchMedia listener
  }
}
