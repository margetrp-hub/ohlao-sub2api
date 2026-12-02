import { computed, ref } from 'vue'
import { transitionPearlAppearance } from './appearance-motion'

export interface PearlPaletteDefinition {
  id: 'black-gold' | 'liquid-glass' | 'wasteland-industrial' | 'neutral-black'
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
  }
] as const

export type PearlPalette = PearlPaletteDefinition['id']

export const LEGACY_PALETTE_MAP: Readonly<Record<string, PearlPalette>> = {
  'powder-blue': 'liquid-glass',
  'dream-pink': 'liquid-glass',
  'yellow-violet': 'black-gold',
  'jade': 'wasteland-industrial'
}

export function resolvePearlPalette(value?: string | null): PearlPalette {
  if (!value) return 'liquid-glass'
  if (pearlPalettes.some(p => p.id === value)) return value as PearlPalette
  return LEGACY_PALETTE_MAP[value] ?? 'liquid-glass'
}

export const pearlPalette = ref<PearlPalette>('liquid-glass')
export const PEARL_DEFAULT_FONT_PX = 15
const PEARL_DESIGN_FONT_PX = 13
export const pearlFontSize = ref(100)
export const pearlFontPixels = computed(() => Number((PEARL_DEFAULT_FONT_PX * pearlFontSize.value / 100).toFixed(2)))
export const pearlDark = ref(true)
let visibilityBound = false
function syncMotionVisibility() {
  document.documentElement.dataset.pearlMotionPaused = String(document.visibilityState === 'hidden')
}
function read(key: string) { try { return localStorage.getItem(key) } catch { return null } }
function save(key: string, value: string) { try { localStorage.setItem(key, value) } catch { /* Preferences still work for this session. */ } }
function applyAppearance() {
  const root = document.documentElement
  root.dataset.palette = pearlPalette.value
  root.classList.toggle('dark', pearlDark.value)
  root.dataset.theme = pearlDark.value ? 'dark' : 'light'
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
export function initializePearlAppearance() {
  const savedTheme = read('theme')
  document.documentElement.dataset.uiTheme = 'pearl'
  document.documentElement.classList.remove('ohlao-theme-active')
  // The accepted material is now Pearl itself; old preview choices have no effect.
  delete document.documentElement.dataset.pearlMaterial
  setPearlPalette(read('ohlao:pearl:palette') || 'liquid-glass')
  setPearlFontSize(Number(read('ohlao:pearl:font-size') || 100))
  setPearlDark(savedTheme !== 'light')
  syncMotionVisibility()
  if (!visibilityBound) {
    document.addEventListener('visibilitychange', syncMotionVisibility)
    visibilityBound = true
  }
}
