import { computed, ref } from 'vue'
import {
  ALL_FONTS,
  DEFAULT_DESIGNS,
  applyAppearanceToRoot,
  type AppearanceBundleOption,
} from '@ai-design-system/tokens/appearance-presets'
import { transitionPearlAppearance } from './appearance-motion'

export type PearlPalette =
  | 'ios'
  | 'google'
  | 'glacier'
  | 'liquid-glass'
  | 'cobalt'
  | 'bento'
  | 'obsidian'
  | 'black-gold'
  | 'wasteland-industrial'
  | 'neutral-black'
  | 'nexus'
  | 'pop'
  | 'vermilion'
  | 'mineral'
  | 'jade'
  | 'iris'
  | 'dream-pink'
  | 'powder-blue'

export type PearlDesign =
  | 'base'
  | 'ios'
  | 'material'
  | 'glass'
  | 'geist'
  | 'carbon'
  | 'atelier'
  | 'astryx'
  | 'brutal'
  | 'nexus'
  | 'bento'
  | 'obsidian'

export type PearlDensity = 'comfortable' | 'compact'
export type PearlGlassVariant = 'clear' | 'regular' | 'tinted'
export type PearlDecoration = 'auto' | 'none' | 'gradient' | 'aurora' | 'paper' | 'brushed' | 'grid' | 'fluted' | 'halftone'
export type PearlFontStyle =
  | 'geist'
  | 'system'
  | 'manrope'
  | 'noto-sans'
  | 'noto-serif'
  | 'wenkai'
  | 'space-grotesk'
  | 'plex-mono'

export interface PearlPaletteDefinition {
  id: PearlPalette
  name: string
  nameEn: string
  layoutHint: string
  layoutHintEn: string
  swatch: string
}

export const pearlPalettes: readonly PearlPaletteDefinition[] = [
  {
    id: 'ios',
    name: '晴空蓝',
    nameEn: 'Sky Blue',
    layoutHint: '原生液态折射 · 晴空亮蓝',
    layoutHintEn: 'Liquid optics · sky blue',
    swatch: 'linear-gradient(135deg,#e6eefb 46%,#0a4ec2 54%)',
  },
  {
    id: 'google',
    name: '彩阶蓝',
    nameEn: 'Tonal Blue',
    layoutHint: 'Material 3 彩阶 · 柔和浮层',
    layoutHintEn: 'Material 3 tonal · soft elevation',
    swatch: 'linear-gradient(135deg,#eef3fc 46%,#0b57d0 54%)',
  },
  {
    id: 'glacier',
    name: '冰川蓝',
    nameEn: 'Glacier Frost',
    layoutHint: '冷调霜透磨砂 · 冰晶棱线',
    layoutHintEn: 'Frost glass · glacier edge',
    swatch: 'linear-gradient(135deg,#eef5fc 46%,#0e63e5 54%)',
  },
  {
    id: 'liquid-glass',
    name: '液态琉璃',
    nameEn: 'Liquid Glass',
    layoutHint: '冰川液态玻璃 · 悬浮岛屿',
    layoutHintEn: 'Glacier Liquid Glass · floating islands',
    swatch: 'linear-gradient(135deg,#e8f3ff 0%,#7dd3fc 46%,#0b66e4 100%)',
  },
  {
    id: 'cobalt',
    name: '深海钴蓝',
    nameEn: 'Cobalt Workbench',
    layoutHint: '高密工作台 · 皇家钴蓝',
    layoutHintEn: 'High-density rail · cobalt',
    swatch: 'linear-gradient(135deg,#f4f6fc 48%,#355ae8 52%)',
  },
  {
    id: 'bento',
    name: '便当暖白',
    nameEn: 'Bento Warm',
    layoutHint: '暖白圆角便当 · 柔影卡片',
    layoutHintEn: 'Warm bento cards · soft shadow',
    swatch: 'linear-gradient(135deg,#f8f7f4 46%,#4f46e5 54%)',
  },
  {
    id: 'obsidian',
    name: '曜石极光',
    nameEn: 'Obsidian Aurora',
    layoutHint: '纯黑终端面 · 极光紫描边',
    layoutHintEn: 'Obsidian console · aurora glow',
    swatch: 'linear-gradient(135deg,#0c0c12 46%,#a78bfa 54%)',
  },
  {
    id: 'black-gold',
    name: '黑金奢曜',
    nameEn: 'Obsidian Gold',
    layoutHint: '经典左栏 · 鎏金陶瓷',
    layoutHintEn: 'Classic sidebar · warm gold',
    swatch: 'linear-gradient(135deg,#181510 42%,#d6b879)',
  },
  {
    id: 'wasteland-industrial',
    name: '废土工业',
    nameEn: 'Industrial Command',
    layoutHint: '右侧指挥台 · 工程网格',
    layoutHintEn: 'Right command rail · grid',
    swatch: 'linear-gradient(135deg,#1d2228 48%,#f59e0b 52%)',
  },
  {
    id: 'neutral-black',
    name: '瑞士极简',
    nameEn: 'Swiss Minimal',
    layoutHint: '居中编辑室 · 纯净线框',
    layoutHintEn: 'Centered editorial · crisp hairlines',
    swatch: 'linear-gradient(135deg,#0c0c0e 50%,#f4f4f6 50%)',
  },
  {
    id: 'nexus',
    name: '玄枢炭墨',
    nameEn: 'Nexus Charcoal',
    layoutHint: '浅灰石面 · 玄炭经营中台',
    layoutHintEn: 'Stone canvas · charcoal ops',
    swatch: 'linear-gradient(135deg,#f4f4f2 46%,#282828 54%)',
  },
  {
    id: 'pop',
    name: '波普撞色',
    nameEn: 'Pop Contrast',
    layoutHint: '纯黑粗描边 · 亮黄撞色',
    layoutHintEn: 'Hard ink border · vivid pop',
    swatch: 'linear-gradient(135deg,#fffef6 46%,#ffd400 54%)',
  },
  {
    id: 'vermilion',
    name: '和纸朱印',
    nameEn: 'Washi Vermilion',
    layoutHint: '温润宣纸 · 朱砂印泥',
    layoutHintEn: 'Warm paper · vermilion ink',
    swatch: 'linear-gradient(135deg,#f4efe4 48%,#b83828 52%)',
  },
  {
    id: 'mineral',
    name: '烟岚石青',
    nameEn: 'Mineral Slate',
    layoutHint: '矿物石青 · 雅致留白',
    layoutHintEn: 'Mineral teal · serene parchment',
    swatch: 'linear-gradient(135deg,#f3f1ec 48%,#355a66 52%)',
  },
  {
    id: 'jade',
    name: '翡翠绿',
    nameEn: 'Jade Green',
    layoutHint: '温润翠玉 · 静谧长读',
    layoutHintEn: 'Serene jade · balanced focus',
    swatch: 'linear-gradient(135deg,#eef6f2 46%,#35765d 54%)',
  },
  {
    id: 'iris',
    name: '暮紫星云',
    nameEn: 'Iris Studio',
    layoutHint: '数字光场 · 柔雾暮紫',
    layoutHintEn: 'Digital halo · muted iris',
    swatch: 'linear-gradient(135deg,#f6f5f9 48%,#675bb2 52%)',
  },
  {
    id: 'dream-pink',
    name: '梦境粉',
    nameEn: 'Dream Rose',
    layoutHint: '柔雾玫粉 · 轻盈光感',
    layoutHintEn: 'Soft rose · luminous surface',
    swatch: 'linear-gradient(135deg,#fdf2f7 46%,#c84b82 54%)',
  },
  {
    id: 'powder-blue',
    name: '粉末天青',
    nameEn: 'Powder Blue',
    layoutHint: '清透粉青 · 舒朗面板',
    layoutHintEn: 'Powder azure · airy panels',
    swatch: 'linear-gradient(135deg,#eef5fb 46%,#2b6cb0 54%)',
  },
] as const

export const pearlDecorations = [
  { value: 'auto', label: '智能匹配', labelEn: 'Auto', description: '随外观语言自动切换材质' },
  { value: 'none', label: '纯净平面', labelEn: 'Clean', description: '无额外背景肌理装饰' },
  { value: 'gradient', label: '渐变光晕', labelEn: 'Gradient', description: '柔和氛围色域光晕' },
  { value: 'paper', label: '宣纸肌理', labelEn: 'Paper', description: '温润细密纸张纤维感' },
  { value: 'brushed', label: '拉丝金属', labelEn: 'Brushed', description: '横向拉丝金属光影纹理' },
  { value: 'grid', label: '工程坐标', labelEn: 'Grid', description: '24px 精密辅助坐标网格' },
  { value: 'fluted', label: '长虹玻璃', labelEn: 'Fluted', description: '纵向棱镜玻璃折射纹' },
  { value: 'halftone', label: '光学点阵', labelEn: 'Halftone', description: '半调数字微点阵工作面' },
] as const

const CANONICAL_DESIGN_SET = new Set<string>(DEFAULT_DESIGNS.map((d) => d.value))
const CANONICAL_FONT_SET = new Set<string>(ALL_FONTS.map((f) => f.value))

// `astryx` and `ios` (plus shared base rules) are statically imported in pearl.css;
// load non-default visual languages lazily on demand to trim critical CSS.
const loadedDesignStyles = new Set<PearlDesign>(['astryx', 'ios', 'base'])
const LAZY_DESIGN_STYLE_LOADERS: Readonly<
  Partial<Record<PearlDesign, () => Promise<unknown>>>
> = {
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

function ensureDesignLanguageStyles(design: PearlDesign) {
  if (loadedDesignStyles.has(design)) return
  const loader = LAZY_DESIGN_STYLE_LOADERS[design]
  if (!loader) return
  loadedDesignStyles.add(design)
  void loader().catch(() => {
    loadedDesignStyles.delete(design)
  })
}

export const pearlFontFamilies: Readonly<Record<PearlFontStyle, string>> = {
  geist: "'Geist Variable', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  manrope: "'Manrope Variable', 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  'noto-sans': "'Noto Sans SC Variable', 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  'noto-serif': "Georgia, 'Noto Serif SC Variable', 'Noto Serif SC', 'Songti SC', 'STSong', serif",
  wenkai: "'LXGW WenKai', 'Noto Serif SC Variable', 'Songti SC', serif",
  'space-grotesk': "'Space Grotesk Variable', 'Geist Variable', 'PingFang SC', 'Noto Sans SC', sans-serif",
  'plex-mono': "'IBM Plex Mono', 'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, monospace",
}

export const LEGACY_PALETTE_MAP: Readonly<Record<string, PearlPalette>> = {
  'yellow-violet': 'black-gold',
  workspace: 'cobalt',
  warm: 'vermilion',
  default: 'vermilion',
}

export const LEGACY_FONT_MAP: Readonly<Record<string, PearlFontStyle>> = {
  editorial: 'noto-serif',
  mono: 'plex-mono',
  fraunces: 'noto-serif',
}

export function resolvePearlPalette(value?: string | null): PearlPalette {
  if (!value) return DEFAULT_SITE_PALETTE
  if (pearlPalettes.some((p) => p.id === value)) return value as PearlPalette
  return LEGACY_PALETTE_MAP[value] ?? DEFAULT_SITE_PALETTE
}

export function resolvePearlDesign(value?: string | null): PearlDesign {
  if (value && CANONICAL_DESIGN_SET.has(value)) return value as PearlDesign
  return DEFAULT_SITE_DESIGN
}

export function resolvePearlDensity(value?: string | null): PearlDensity {
  return value === 'compact' ? 'compact' : 'comfortable'
}

export function resolvePearlGlassVariant(value?: string | null): PearlGlassVariant {
  if (value === 'clear' || value === 'regular' || value === 'tinted') return value
  return 'clear'
}

export function resolvePearlTransparency(value?: unknown): number {
  if (value === null || value === undefined || value === '') return 86
  const n = Number(value)
  if (!Number.isFinite(n)) return 86
  return Math.max(0, Math.min(100, Math.round(n)))
}

export function resolvePearlDecoration(value?: string | null): PearlDecoration {
  if (
    value === 'none' ||
    value === 'gradient' ||
    value === 'aurora' ||
    value === 'paper' ||
    value === 'brushed' ||
    value === 'grid' ||
    value === 'fluted' ||
    value === 'halftone'
  ) {
    return value
  }
  return 'auto'
}

export function resolvePearlFont(value?: string | null): PearlFontStyle {
  if (!value) return 'geist'
  if (CANONICAL_FONT_SET.has(value)) return value as PearlFontStyle
  return LEGACY_FONT_MAP[value] ?? 'geist'
}

export const pearlPalette = ref<PearlPalette>('ios')
export const PALETTE_DITHER_COLOR: Readonly<Record<string, string>> = {
  'black-gold': '#d6b879',
  'liquid-glass': '#38bdf8',
  'wasteland-industrial': '#f59e0b',
  'neutral-black': '#71717a',
  vermilion: '#b83828',
  mineral: '#355a66',
  cobalt: '#355ae8',
  iris: '#675bb2',
}
export const pearlDesign = ref<PearlDesign>('ios')
export const pearlPack = ref<string>('liquid')
export const PEARL_DEFAULT_FONT_PX = 15
const PEARL_DESIGN_FONT_PX = 13
export const pearlFontSize = ref(100)
export const pearlFontPixels = computed(() => Number((PEARL_DEFAULT_FONT_PX * pearlFontSize.value / 100).toFixed(2)))
export type PearlModePreference = 'light' | 'dark' | 'system'
export const pearlDark = ref(false)
export const pearlModePreference = ref<PearlModePreference>('light')
export const pearlDensity = ref<PearlDensity>('comfortable')
export const pearlGlassVariant = ref<PearlGlassVariant>('clear')
export const pearlTransparency = ref<number>(86)
export const pearlDecoration = ref<PearlDecoration>('gradient')
export const pearlFont = ref<PearlFontStyle>('geist')

const PALETTE_CUSTOM_KEY = 'ohlao:pearl:palette-custom'
const MODE_CUSTOM_KEY = 'ohlao:pearl:mode-custom'
const MODE_PREF_KEY = 'ohlao:pearl:mode-preference'
const PALETTE_AUTO_DEFAULT_KEY = 'ohlao:pearl:palette-site-default'
const MODE_AUTO_DEFAULT_KEY = 'ohlao:pearl:mode-site-default'
const DEFAULT_THEME_REV_KEY = 'ohlao:pearl:default-theme-rev'
const SITE_DEFAULT_THEME_REV = 'liquid-pastel-v2'
const DEFAULT_SITE_DESIGN: PearlDesign = 'ios'
const DEFAULT_SITE_PALETTE: PearlPalette = 'ios'
const DEFAULT_SITE_PACK = 'liquid'
const DEFAULT_SITE_DECORATION: PearlDecoration = 'gradient'

const LEGACY_THEME_RESET_KEYS = [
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
  'ohlao:pearl:sidebar-variant',
  'ohlao:pearl:ambient-breath',
  'ohlao:pearl:liquid-backdrop',
  'ohlao:pearl:magnetic-pinned',
  'ohlao_home_layout_mode',
] as const

function migrateDefaultThemeRevisionOnce(): boolean {
  if (read(DEFAULT_THEME_REV_KEY) === SITE_DEFAULT_THEME_REV) return false
  for (const key of LEGACY_THEME_RESET_KEYS) {
    removeKey(key)
  }
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  return true
}

let visibilityBound = false
let systemSchemeBound = false
function syncMotionVisibility() {
  document.documentElement.dataset.pearlMotionPaused = String(document.visibilityState === 'hidden')
}
function read(key: string) { try { return localStorage.getItem(key) } catch { return null } }
function save(key: string, value: string) { try { localStorage.setItem(key, value) } catch { /* Preferences still work for this session. */ } }
function removeKey(key: string) { try { localStorage.removeItem(key) } catch { /* ignore */ } }

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  try {
    return Boolean(window.matchMedia('(prefers-color-scheme: dark)')?.matches)
  } catch {
    return false
  }
}

function hasExplicitThemeOverride(): boolean {
  const saved = read('theme')
  if (saved !== 'light' && saved !== 'dark') return false
  if (read(MODE_CUSTOM_KEY) === '1') return true
  // Legacy sessions wrote theme='dark' + MODE_AUTO_DEFAULT_KEY='1' automatically even when the user
  // never touched the theme control. Treat non-auto-flagged 'theme' (e.g. set on homepage) as explicit.
  return read(MODE_AUTO_DEFAULT_KEY) !== '1'
}

interface InjectedThemeDefaults {
  is_subsite?: boolean
  subsite_default_theme_palette?: string
  subsite_default_theme_mode?: string
}

function readInjectedSubsiteTheme(): InjectedThemeDefaults {
  if (typeof window === 'undefined') return {}
  return ((window as { __APP_CONFIG__?: InjectedThemeDefaults }).__APP_CONFIG__) || {}
}

function isKnownPearlPalette(value?: string | null): value is PearlPalette {
  return Boolean(value && pearlPalettes.some(p => p.id === value))
}

export function getSiteDefaultPalette(override?: { isSubsite?: boolean; palette?: string | null }): PearlPalette {
  const cfg = readInjectedSubsiteTheme()
  const isSubsite = override?.isSubsite ?? Boolean(cfg.is_subsite)
  const raw = override?.palette !== undefined ? override.palette : cfg.subsite_default_theme_palette
  if (isSubsite && isKnownPearlPalette(raw)) return raw
  return DEFAULT_SITE_PALETTE
}

export function getSiteDefaultDark(override?: { isSubsite?: boolean; mode?: string | null }): boolean {
  const cfg = readInjectedSubsiteTheme()
  const isSubsite = override?.isSubsite ?? Boolean(cfg.is_subsite)
  const raw = String((override?.mode !== undefined ? override.mode : cfg.subsite_default_theme_mode) ?? '').toLowerCase()
  if (isSubsite) {
    if (raw === 'light') return false
    if (raw === 'dark') return true
  }
  return false
}

function syncDocumentColorSchemeMeta(isDark: boolean, explicit: boolean) {
  if (typeof document === 'undefined') return
  const cs = document.querySelector('meta[name="color-scheme"]')
  if (cs) cs.setAttribute('content', explicit ? (isDark ? 'dark' : 'light') : 'light dark')
  const tc = document.querySelector('meta[name="theme-color"]')
  if (tc) tc.setAttribute('content', isDark ? '#121411' : '#f1efe8')
}

function applyAppearance() {
  ensureDesignLanguageStyles(pearlDesign.value)
  const root = document.documentElement
  root.classList.add('ui-theme')
  root.dataset.uiUnifiedControls = 'true'
  applyAppearanceToRoot(
    {
      mode: pearlDark.value ? 'dark' : 'light',
      design: pearlDesign.value,
      palette: pearlPalette.value,
      density: pearlDensity.value,
      font: pearlFont.value,
      glassVariant: pearlGlassVariant.value,
      transparency: pearlTransparency.value,
      decoration: pearlDecoration.value === 'auto' ? undefined : pearlDecoration.value,
      pack: pearlPack.value || null,
    },
    root,
    { themeColor: pearlDark.value ? '#121411' : '#f1efe8' },
  )
  root.dataset.uiTheme = 'pearl'
  root.dataset.uiDesign = pearlDesign.value
  root.dataset.uiGlass = pearlGlassVariant.value
  root.dataset.uiGlassVariant = pearlGlassVariant.value
  if (pearlPack.value) root.dataset.uiPack = pearlPack.value
  else delete root.dataset.uiPack
  if (pearlDesign.value === 'ios' || pearlDesign.value === 'glass' || pearlPalette.value === 'liquid-glass') {
    root.dataset.uiForceGlass = 'true'
    const frost = Math.max(0, Math.min(100, 100 - pearlTransparency.value))
    root.style.setProperty('--ui-glass-tint', `${frost}%`)
    root.style.setProperty('--ui-glass-frost', String(frost / 100))
  } else {
    delete root.dataset.uiForceGlass
  }
  root.dataset.palette = pearlPalette.value
  root.dataset.uiPalette = pearlPalette.value
  root.classList.toggle('dark', pearlDark.value)
  root.dataset.theme = pearlDark.value ? 'dark' : 'light'
  root.dataset.uiMode = pearlDark.value ? 'dark' : 'light'
  root.dataset.themePreference = pearlModePreference.value
  root.dataset.uiDensity = pearlDensity.value
  root.dataset.pearlDensity = pearlDensity.value
  root.dataset.uiSidebar = read('ohlao:pearl:sidebar-variant') || 'fluid-ribbon'
  root.dataset.uiAmbient = read('ohlao:pearl:ambient-breath') || 'soft'
  root.dataset.uiLiquidBg = read('ohlao:pearl:liquid-backdrop') || 'pastel'
  if (pearlDecoration.value === 'auto') {
    delete root.dataset.pearlDecoration
    delete root.dataset.uiDecoration
  } else {
    root.dataset.pearlDecoration = pearlDecoration.value
    root.dataset.uiDecoration = pearlDecoration.value
  }
  root.dataset.pearlFont = pearlFont.value
  const family = pearlFontFamilies[pearlFont.value]
  const displayFamily =
    pearlDesign.value === 'astryx' && pearlFont.value !== 'plex-mono'
      ? pearlFontFamilies['noto-serif']
      : family
  root.style.setProperty('--font-sans', family)
  root.style.setProperty('--font-display', displayFamily)
  syncDocumentColorSchemeMeta(pearlDark.value, hasExplicitThemeOverride())
}

export function setPearlPalette(value: string, event?: MouseEvent) {
  const previous = pearlPalette.value
  pearlPalette.value = resolvePearlPalette(value)
  pearlPack.value = ''
  save('ohlao:pearl:palette', pearlPalette.value)
  save(PALETTE_CUSTOM_KEY, '1')
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  removeKey(PALETTE_AUTO_DEFAULT_KEY)
  removeKey('ohlao:pearl:pack')
  if (event && previous === pearlPalette.value) return
  transitionPearlAppearance(applyAppearance, event)
}

export function setPearlDesign(value: string, event?: MouseEvent) {
  const next = resolvePearlDesign(value)
  const previous = pearlDesign.value
  pearlDesign.value = next
  pearlPack.value = ''
  save('ohlao:pearl:design', next)
  save(PALETTE_CUSTOM_KEY, '1')
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  removeKey(PALETTE_AUTO_DEFAULT_KEY)
  removeKey('ohlao:pearl:pack')
  if (event && previous === next) return
  transitionPearlAppearance(applyAppearance, event)
}

export function applyPearlBundle(bundle: AppearanceBundleOption, event?: MouseEvent) {
  pearlPalette.value = resolvePearlPalette(bundle.palette)
  pearlDesign.value = resolvePearlDesign(bundle.design)
  pearlDark.value = bundle.mode === 'dark'
  pearlModePreference.value = bundle.mode === 'dark' ? 'dark' : 'light'
  if (bundle.decoration) {
    pearlDecoration.value = resolvePearlDecoration(bundle.decoration)
  } else {
    pearlDecoration.value = 'auto'
  }
  if (bundle.font) {
    pearlFont.value = resolvePearlFont(bundle.font)
  }
  if (bundle.glassVariant) {
    pearlGlassVariant.value = resolvePearlGlassVariant(bundle.glassVariant)
    save('ohlao:pearl:glass-variant', pearlGlassVariant.value)
  }
  if (bundle.transparency !== undefined && Number.isFinite(bundle.transparency)) {
    pearlTransparency.value = resolvePearlTransparency(bundle.transparency)
    save('ohlao:pearl:transparency', String(pearlTransparency.value))
  }
  pearlPack.value = bundle.packId || bundle.id || ''
  save('ohlao:pearl:palette', pearlPalette.value)
  save('ohlao:pearl:design', pearlDesign.value)
  save('ohlao:pearl:decoration', pearlDecoration.value)
  save('ohlao:pearl:font', pearlFont.value)
  if (pearlPack.value) save('ohlao:pearl:pack', pearlPack.value)
  else removeKey('ohlao:pearl:pack')
  save('theme', pearlDark.value ? 'dark' : 'light')
  save(MODE_PREF_KEY, pearlDark.value ? 'dark' : 'light')
  save(PALETTE_CUSTOM_KEY, '1')
  save(MODE_CUSTOM_KEY, '1')
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  removeKey(PALETTE_AUTO_DEFAULT_KEY)
  removeKey(MODE_AUTO_DEFAULT_KEY)
  transitionPearlAppearance(applyAppearance, event)
}

export function setPearlFontSize(value: number) {
  pearlFontSize.value = Number.isFinite(value) ? Math.min(120, Math.max(90, Math.round(value / 5) * 5)) : 100
  // Scale type only: retain the original rem layout geometry and the saved percentage.
  document.documentElement.style.setProperty('--font-scale', String(pearlFontPixels.value / PEARL_DESIGN_FONT_PX))
  save('ohlao:pearl:font-size', String(pearlFontSize.value))
}

export function setPearlDark(value: boolean, event?: MouseEvent) {
  const previous = pearlDark.value
  const prevPref = pearlModePreference.value
  pearlDark.value = value
  pearlModePreference.value = value ? 'dark' : 'light'
  save('theme', value ? 'dark' : 'light')
  save(MODE_PREF_KEY, value ? 'dark' : 'light')
  save(MODE_CUSTOM_KEY, '1')
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  removeKey(MODE_AUTO_DEFAULT_KEY)
  if (event && previous === value && prevPref === pearlModePreference.value) return
  transitionPearlAppearance(applyAppearance, event)
}

export function setPearlModePreference(pref: PearlModePreference, event?: MouseEvent) {
  const prevDark = pearlDark.value
  const prevPref = pearlModePreference.value
  pearlModePreference.value = pref
  save(MODE_PREF_KEY, pref)
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  if (pref === 'system') {
    pearlDark.value = readSystemPrefersDark()
    removeKey('theme')
    removeKey(MODE_CUSTOM_KEY)
    save(MODE_AUTO_DEFAULT_KEY, '1')
  } else {
    pearlDark.value = pref === 'dark'
    save('theme', pref)
    save(MODE_CUSTOM_KEY, '1')
    removeKey(MODE_AUTO_DEFAULT_KEY)
  }
  if (event && prevDark === pearlDark.value && prevPref === pref) return
  transitionPearlAppearance(applyAppearance, event)
}

export function setPearlDensity(value: string, event?: MouseEvent) {
  const next = resolvePearlDensity(value)
  const previous = pearlDensity.value
  pearlDensity.value = next
  save('ohlao:pearl:density', next)
  if (event && previous === next) return
  applyAppearance()
}

export function setPearlDecoration(value: string) {
  const next = resolvePearlDecoration(value)
  pearlDecoration.value = next
  save('ohlao:pearl:decoration', next)
  applyAppearance()
}

export function setPearlFont(value: string) {
  const next = resolvePearlFont(value)
  pearlFont.value = next
  save('ohlao:pearl:font', next)
  applyAppearance()
}

export function setPearlGlassVariant(value: string) {
  const next = resolvePearlGlassVariant(value)
  pearlGlassVariant.value = next
  save('ohlao:pearl:glass-variant', next)
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    root.setAttribute('data-ui-glass', next)
    root.setAttribute('data-ui-glass-variant', next)
    root.setAttribute('data-ui-force-glass', 'true')
  }
}

export function setPearlTransparency(value: number) {
  const next = resolvePearlTransparency(value)
  pearlTransparency.value = next
  save('ohlao:pearl:transparency', String(next))
  if (typeof document !== 'undefined') {
    const frost = 100 - next
    document.documentElement.style.setProperty('--ui-glass-tint', `${frost}%`)
    document.documentElement.style.setProperty('--ui-glass-frost', String(frost / 100))
    document.documentElement.setAttribute('data-ui-force-glass', 'true')
  }
}

export function resetPearlAppearance() {
  for (const key of LEGACY_THEME_RESET_KEYS) {
    removeKey(key)
  }
  const defaultPalette = getSiteDefaultPalette()
  const defaultDark = getSiteDefaultDark()
  const isDefaultLiquid = defaultPalette === DEFAULT_SITE_PALETTE
  const defaultDesign: PearlDesign = isDefaultLiquid ? DEFAULT_SITE_DESIGN : 'astryx'
  const defaultPack = isDefaultLiquid ? DEFAULT_SITE_PACK : ''
  const defaultDecoration: PearlDecoration = isDefaultLiquid ? DEFAULT_SITE_DECORATION : 'auto'
  pearlPalette.value = defaultPalette
  pearlDesign.value = defaultDesign
  pearlPack.value = defaultPack
  pearlDark.value = defaultDark
  pearlModePreference.value = defaultDark ? 'dark' : 'light'
  pearlDensity.value = 'comfortable'
  pearlGlassVariant.value = 'clear'
  pearlTransparency.value = 86
  pearlDecoration.value = defaultDecoration
  pearlFont.value = 'geist'
  save('ohlao:pearl:palette', defaultPalette)
  save('ohlao:pearl:design', defaultDesign)
  if (defaultPack) save('ohlao:pearl:pack', defaultPack)
  else removeKey('ohlao:pearl:pack')
  const cfg = readInjectedSubsiteTheme()
  if (cfg.is_subsite && cfg.subsite_default_theme_mode) {
    save('theme', defaultDark ? 'dark' : 'light')
  } else {
    removeKey('theme')
  }
  removeKey(PALETTE_CUSTOM_KEY)
  removeKey(MODE_CUSTOM_KEY)
  save(PALETTE_AUTO_DEFAULT_KEY, '1')
  save(MODE_AUTO_DEFAULT_KEY, '1')
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  save('ohlao:pearl:density', 'comfortable')
  save('ohlao:pearl:glass-variant', 'clear')
  save('ohlao:pearl:transparency', '86')
  save('ohlao:pearl:decoration', defaultDecoration)
  save('ohlao:pearl:font', 'geist')
  setPearlFontSize(100)
  applyAppearance()
}

export function applySiteDefaultAppearanceIfUnset(isSubsite: boolean, palette?: string | null, mode?: string | null) {
  if (!isSubsite) return
  const hasSavedPalette = Boolean(read('ohlao:pearl:palette'))
  const paletteAuto = read(PALETTE_AUTO_DEFAULT_KEY) === '1'
  const paletteCustom = read(PALETTE_CUSTOM_KEY) === '1'
  if (!paletteCustom && (!hasSavedPalette || paletteAuto)) {
    const targetPalette = getSiteDefaultPalette({ isSubsite, palette })
    const isDefaultLiquid = targetPalette === DEFAULT_SITE_PALETTE
    const targetDesign: PearlDesign = isDefaultLiquid ? DEFAULT_SITE_DESIGN : 'astryx'
    const targetPack = isDefaultLiquid ? DEFAULT_SITE_PACK : ''
    const targetDecoration: PearlDecoration = isDefaultLiquid ? DEFAULT_SITE_DECORATION : 'auto'
    pearlPalette.value = targetPalette
    pearlDesign.value = targetDesign
    pearlPack.value = targetPack
    pearlDecoration.value = targetDecoration
    save('ohlao:pearl:palette', targetPalette)
    save('ohlao:pearl:design', targetDesign)
    if (targetPack) save('ohlao:pearl:pack', targetPack)
    else removeKey('ohlao:pearl:pack')
    save('ohlao:pearl:decoration', targetDecoration)
    save(PALETTE_AUTO_DEFAULT_KEY, '1')
  }
  const hasSavedMode = read('theme') === 'dark' || read('theme') === 'light'
  const modeAuto = read(MODE_AUTO_DEFAULT_KEY) === '1'
  const modeCustom = read(MODE_CUSTOM_KEY) === '1'
  if (!modeCustom && (!hasSavedMode || modeAuto)) {
    const explicitMode = mode === 'dark' || mode === 'light' ? mode : ''
    const targetDark = getSiteDefaultDark({ isSubsite, mode: explicitMode || undefined })
    pearlDark.value = targetDark
    pearlModePreference.value = targetDark ? 'dark' : 'light'
    if (explicitMode) {
      save('theme', targetDark ? 'dark' : 'light')
    } else {
      removeKey('theme')
    }
    save(MODE_AUTO_DEFAULT_KEY, '1')
  }
  applyAppearance()
}

export function initializePearlAppearance() {
  // Unconditionally reset pre-v2 saved theme preferences once per browser so every visitor
  // starts fresh on the Liquid Glass · Light · Clear · Pastel · Fluid-Ribbon default.
  migrateDefaultThemeRevisionOnce()
  const cfg = readInjectedSubsiteTheme()
  const savedPalette = read('ohlao:pearl:palette')
  const savedDesign = read('ohlao:pearl:design')
  const savedPack = read('ohlao:pearl:pack')
  const savedTheme = read('theme')
  const savedModePref = read(MODE_PREF_KEY)
  const paletteCustom = read(PALETTE_CUSTOM_KEY) === '1'
  const paletteAuto = read(PALETTE_AUTO_DEFAULT_KEY) === '1'
  const shouldAdoptSiteDefault =
    !savedPalette || (!paletteCustom && paletteAuto && savedPalette === DEFAULT_SITE_PALETTE)
  document.documentElement.dataset.uiTheme = 'pearl'
  document.documentElement.classList.remove('ohlao-theme-active')
  // The accepted material is now Pearl itself; old preview choices have no effect.
  delete document.documentElement.dataset.pearlMaterial
  if (shouldAdoptSiteDefault) {
    const defaultPalette = getSiteDefaultPalette()
    const isDefaultLiquid = defaultPalette === DEFAULT_SITE_PALETTE
    const defaultDesign: PearlDesign = isDefaultLiquid ? DEFAULT_SITE_DESIGN : 'astryx'
    const defaultPack = isDefaultLiquid ? DEFAULT_SITE_PACK : ''
    const defaultDecoration: PearlDecoration = isDefaultLiquid ? DEFAULT_SITE_DECORATION : 'auto'
    pearlPalette.value = defaultPalette
    pearlDesign.value = defaultDesign
    pearlPack.value = defaultPack
    pearlDecoration.value = defaultDecoration
    removeKey(PALETTE_CUSTOM_KEY)
    save(PALETTE_AUTO_DEFAULT_KEY, '1')
    save('ohlao:pearl:design', defaultDesign)
    if (defaultPack) save('ohlao:pearl:pack', defaultPack)
    else removeKey('ohlao:pearl:pack')
    save('ohlao:pearl:decoration', defaultDecoration)
  } else {
    pearlPalette.value = resolvePearlPalette(savedPalette)
    pearlDesign.value = resolvePearlDesign(savedDesign)
    pearlPack.value = savedPack || ''
    pearlDecoration.value = resolvePearlDecoration(read('ohlao:pearl:decoration'))
  }
  save('ohlao:pearl:palette', pearlPalette.value)
  save(DEFAULT_THEME_REV_KEY, SITE_DEFAULT_THEME_REV)
  pearlDensity.value = resolvePearlDensity(read('ohlao:pearl:density'))
  pearlGlassVariant.value = resolvePearlGlassVariant(read('ohlao:pearl:glass-variant'))
  pearlTransparency.value = resolvePearlTransparency(read('ohlao:pearl:transparency') ?? 86)
  pearlFont.value = resolvePearlFont(read('ohlao:pearl:font'))
  setPearlFontSize(Number(read('ohlao:pearl:font-size') || 100))
  if (savedModePref === 'system') {
    pearlModePreference.value = 'system'
    pearlDark.value = readSystemPrefersDark()
  } else if (hasExplicitThemeOverride() && (savedTheme === 'light' || savedTheme === 'dark')) {
    pearlDark.value = savedTheme === 'dark'
    pearlModePreference.value = savedTheme
  } else {
    pearlDark.value = getSiteDefaultDark()
    pearlModePreference.value = pearlDark.value ? 'dark' : 'light'
    save(MODE_AUTO_DEFAULT_KEY, '1')
    if (cfg.is_subsite && cfg.subsite_default_theme_mode) {
      save('theme', pearlDark.value ? 'dark' : 'light')
    } else if (read(MODE_CUSTOM_KEY) !== '1') {
      removeKey('theme')
    }
  }
  applyAppearance()
  syncMotionVisibility()
  if (!visibilityBound) {
    document.addEventListener('visibilitychange', syncMotionVisibility)
    visibilityBound = true
  }
  if (!systemSchemeBound && typeof window !== 'undefined') {
    systemSchemeBound = true
    try {
      const mql = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
      mql?.addEventListener?.('change', () => {
        if (pearlModePreference.value === 'system') {
          pearlDark.value = readSystemPrefersDark()
          applyAppearance()
        }
      })
      window.addEventListener('storage', (e) => {
        if (e.key === 'theme' || e.key === MODE_CUSTOM_KEY || e.key === MODE_PREF_KEY || e.key === null) {
          const nextPref = read(MODE_PREF_KEY)
          const nextSaved = read('theme')
          if (nextPref === 'system') {
            pearlModePreference.value = 'system'
            pearlDark.value = readSystemPrefersDark()
          } else if (nextSaved === 'light' || nextSaved === 'dark') {
            pearlDark.value = nextSaved === 'dark'
            pearlModePreference.value = nextSaved
          } else {
            pearlDark.value = getSiteDefaultDark()
            pearlModePreference.value = pearlDark.value ? 'dark' : 'light'
          }
          applyAppearance()
        }
      })
    } catch { /* ignore unsupported matchMedia listener */ }
  }
}
