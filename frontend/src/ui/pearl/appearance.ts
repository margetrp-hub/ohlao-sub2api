import { computed, ref } from 'vue'
import { transitionPearlAppearance } from './appearance-motion'

export type PearlPalette =
  | 'black-gold'
  | 'liquid-glass'
  | 'wasteland-industrial'
  | 'neutral-black'
  | 'vermilion'
  | 'mineral'
  | 'cobalt'
  | 'iris'

export type PearlDensity = 'comfortable' | 'compact'
export type PearlDecoration = 'auto' | 'paper' | 'brushed' | 'grid' | 'fluted' | 'halftone' | 'none'
export type PearlFontStyle = 'geist' | 'system' | 'editorial' | 'mono'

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
    id: 'black-gold',
    name: '黑金奢曜',
    nameEn: 'Obsidian Gold',
    layoutHint: '经典左栏 · 鎏金陶瓷',
    layoutHintEn: 'Classic sidebar · warm gold',
    swatch: 'linear-gradient(135deg,#181510 42%,#d6b879)'
  },
  {
    id: 'liquid-glass',
    name: '液态琉璃',
    nameEn: 'Liquid Glass',
    layoutHint: '冰川液态玻璃 · 悬浮岛屿',
    layoutHintEn: 'Glacier Liquid Glass · floating islands',
    swatch: 'linear-gradient(135deg,#e8f3ff 0%,#7dd3fc 46%,#0b66e4 100%)'
  },
  {
    id: 'wasteland-industrial',
    name: '废土工业',
    nameEn: 'Industrial Command',
    layoutHint: '右侧指挥台 · 工程网格',
    layoutHintEn: 'Right command rail · grid',
    swatch: 'linear-gradient(135deg,#1d2228 48%,#f59e0b 52%)'
  },
  {
    id: 'neutral-black',
    name: '瑞士极简',
    nameEn: 'Swiss Minimal',
    layoutHint: '居中编辑室 · 纯净线框',
    layoutHintEn: 'Centered editorial · crisp hairlines',
    swatch: 'linear-gradient(135deg,#0c0c0e 50%,#f4f4f6 50%)'
  },
  {
    id: 'vermilion',
    name: '和纸朱印',
    nameEn: 'Washi Vermilion',
    layoutHint: '温润宣纸 · 朱砂印泥',
    layoutHintEn: 'Warm paper · vermilion ink',
    swatch: 'linear-gradient(135deg,#f4efe4 48%,#b83828 52%)'
  },
  {
    id: 'mineral',
    name: '烟岚石青',
    nameEn: 'Mineral Slate',
    layoutHint: '矿物石青 · 雅致留白',
    layoutHintEn: 'Mineral teal · serene parchment',
    swatch: 'linear-gradient(135deg,#f3f1ec 48%,#355a66 52%)'
  },
  {
    id: 'cobalt',
    name: '深海钴蓝',
    nameEn: 'Cobalt Workbench',
    layoutHint: '高密工作台 · 皇家钴蓝',
    layoutHintEn: 'High-density rail · cobalt',
    swatch: 'linear-gradient(135deg,#f4f6fc 48%,#355ae8 52%)'
  },
  {
    id: 'iris',
    name: '暮紫星云',
    nameEn: 'Iris Studio',
    layoutHint: '数字光场 · 柔雾暮紫',
    layoutHintEn: 'Digital halo · muted iris',
    swatch: 'linear-gradient(135deg,#f6f5f9 48%,#675bb2 52%)'
  }
] as const

export const pearlDecorations = [
  { value: 'auto', label: '智能匹配', labelEn: 'Auto', description: '随外观语言自动切换材质' },
  { value: 'paper', label: '宣纸肌理', labelEn: 'Paper', description: '温润细密纸张纤维感' },
  { value: 'brushed', label: '拉丝金属', labelEn: 'Brushed', description: '横向拉丝金属光影纹理' },
  { value: 'grid', label: '工程坐标', labelEn: 'Grid', description: '24px 精密辅助坐标网格' },
  { value: 'fluted', label: '长虹玻璃', labelEn: 'Fluted', description: '纵向棱镜玻璃折射纹' },
  { value: 'halftone', label: '光学点阵', labelEn: 'Halftone', description: '半调数字微点阵工作面' },
] as const

export const pearlFontFamilies: Readonly<Record<PearlFontStyle, string>> = {
  geist: "'Geist Variable', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans SC', 'Microsoft YaHei UI', sans-serif",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', sans-serif",
  editorial: "Georgia, 'Noto Serif SC', 'Songti SC', 'STSong', serif",
  mono: "'JetBrains Mono', 'SF Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, monospace",
}

export const LEGACY_PALETTE_MAP: Readonly<Record<string, PearlPalette>> = {
  'powder-blue': 'liquid-glass',
  'dream-pink': 'liquid-glass',
  'yellow-violet': 'black-gold',
  'jade': 'wasteland-industrial',
  'glacier': 'liquid-glass',
}

export function resolvePearlPalette(value?: string | null): PearlPalette {
  if (!value) return 'liquid-glass'
  if (pearlPalettes.some(p => p.id === value)) return value as PearlPalette
  return LEGACY_PALETTE_MAP[value] ?? 'liquid-glass'
}

export function resolvePearlDensity(value?: string | null): PearlDensity {
  return value === 'compact' ? 'compact' : 'comfortable'
}

export function resolvePearlDecoration(value?: string | null): PearlDecoration {
  if (value === 'paper' || value === 'brushed' || value === 'grid' || value === 'fluted' || value === 'halftone' || value === 'none') {
    return value
  }
  return 'auto'
}

export function resolvePearlFont(value?: string | null): PearlFontStyle {
  if (value === 'system' || value === 'editorial' || value === 'mono') return value
  return 'geist'
}

export const pearlPalette = ref<PearlPalette>('liquid-glass')
export const PEARL_DEFAULT_FONT_PX = 15
const PEARL_DESIGN_FONT_PX = 13
export const pearlFontSize = ref(100)
export const pearlFontPixels = computed(() => Number((PEARL_DEFAULT_FONT_PX * pearlFontSize.value / 100).toFixed(2)))
export const pearlDark = ref(true)
export const pearlDensity = ref<PearlDensity>('comfortable')
export const pearlDecoration = ref<PearlDecoration>('auto')
export const pearlFont = ref<PearlFontStyle>('geist')

let visibilityBound = false
function syncMotionVisibility() {
  document.documentElement.dataset.pearlMotionPaused = String(document.visibilityState === 'hidden')
}
function read(key: string) { try { return localStorage.getItem(key) } catch { return null } }
function save(key: string, value: string) { try { localStorage.setItem(key, value) } catch { /* Preferences still work for this session. */ } }

function applyAppearance() {
  const root = document.documentElement
  root.classList.add('ui-theme')
  root.dataset.uiTheme = 'pearl'
  root.dataset.palette = pearlPalette.value
  root.dataset.uiPalette = pearlPalette.value
  root.classList.toggle('dark', pearlDark.value)
  root.dataset.theme = pearlDark.value ? 'dark' : 'light'
  root.dataset.uiMode = pearlDark.value ? 'dark' : 'light'
  root.dataset.uiDensity = pearlDensity.value
  root.dataset.pearlDensity = pearlDensity.value
  if (pearlDecoration.value === 'auto') {
    delete root.dataset.pearlDecoration
    delete root.dataset.uiDecoration
  } else {
    root.dataset.pearlDecoration = pearlDecoration.value
    root.dataset.uiDecoration = pearlDecoration.value
  }
  root.dataset.pearlFont = pearlFont.value
  const family = pearlFontFamilies[pearlFont.value]
  root.style.setProperty('--font-sans', family)
  root.style.setProperty('--font-display', family)
}

export function setPearlPalette(value: string, event?: MouseEvent) {
  const previous = pearlPalette.value
  pearlPalette.value = resolvePearlPalette(value)
  save('ohlao:pearl:palette', pearlPalette.value)
  if (event && previous === pearlPalette.value) return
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
  pearlDark.value = value
  save('theme', value ? 'dark' : 'light')
  if (event && previous === value) return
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

export function resetPearlAppearance() {
  pearlPalette.value = 'liquid-glass'
  pearlDark.value = true
  pearlDensity.value = 'comfortable'
  pearlDecoration.value = 'auto'
  pearlFont.value = 'geist'
  save('ohlao:pearl:palette', 'liquid-glass')
  save('theme', 'dark')
  save('ohlao:pearl:density', 'comfortable')
  save('ohlao:pearl:decoration', 'auto')
  save('ohlao:pearl:font', 'geist')
  setPearlFontSize(100)
  applyAppearance()
}

export function initializePearlAppearance() {
  const savedTheme = read('theme')
  document.documentElement.dataset.uiTheme = 'pearl'
  document.documentElement.classList.remove('ohlao-theme-active')
  // The accepted material is now Pearl itself; old preview choices have no effect.
  delete document.documentElement.dataset.pearlMaterial
  pearlPalette.value = resolvePearlPalette(read('ohlao:pearl:palette') || 'liquid-glass')
  save('ohlao:pearl:palette', pearlPalette.value)
  pearlDensity.value = resolvePearlDensity(read('ohlao:pearl:density'))
  pearlDecoration.value = resolvePearlDecoration(read('ohlao:pearl:decoration'))
  pearlFont.value = resolvePearlFont(read('ohlao:pearl:font'))
  setPearlFontSize(Number(read('ohlao:pearl:font-size') || 100))
  pearlDark.value = savedTheme !== 'light'
  save('theme', pearlDark.value ? 'dark' : 'light')
  applyAppearance()
  syncMotionVisibility()
  if (!visibilityBound) {
    document.addEventListener('visibilitychange', syncMotionVisibility)
    visibilityBound = true
  }
}
