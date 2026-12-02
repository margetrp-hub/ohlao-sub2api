import { computed, readonly, ref } from 'vue'

// Former ids are accepted only for migration of saved preferences and callers.
export type UiThemeId = 'pearl' | 'sub2api-original' | 'space-relay' | 'wasteland-industrial' | 'cute-space' | 'liquid-glass'
export interface UiThemeDefinition {
  id: UiThemeId
  mode: 'native' | 'themed'
  label: string
  shortLabel: string
  description: string
  assets: readonly string[]
}
export const UI_THEME_STORAGE_KEY = 'ohlao:ui-theme:v1'
export const UI_THEMES: readonly UiThemeDefinition[] = [{
  id: 'pearl', mode: 'native', label: 'Pearl', shortLabel: 'Pearl',
  description: '统一工作空间，六种配色', assets: [],
}]
const savedThemeIds = new Set([
  'pearl', 'sub2api-original', 'space-relay', 'wasteland-industrial',
  'cute-space', 'liquid-glass', 'apophis', 'star-route', 'ohlao-industrial',
])
const activeThemeId = ref<UiThemeId>('pearl')
let initialized = false

export function migrateUiThemeId(value: unknown): UiThemeId | null {
  return typeof value === 'string' && savedThemeIds.has(value) ? 'pearl' : null
}
export function resolveUiThemeBrandName(_themeId: UiThemeId, configuredSiteName?: string): string {
  return configuredSiteName?.trim() || 'Sub2API'
}
// Compatibility API for old leaf components; archived artwork is never fetched.
export function warmUiThemeAssets(_themeId: UiThemeId): void {}

export function initializeUiTheme(): UiThemeId {
  if (!initialized && typeof window !== 'undefined') {
    initialized = true
    const root = document.documentElement
    root.dataset.uiTheme = 'pearl'
    root.classList.remove('ohlao-theme-system', 'ohlao-theme-active', 'ohlao-brutalist', 'ohlao-theme-switching')
    for (const name of ['data-workspace-ui', 'data-auth-surface', 'data-route-surface']) root.removeAttribute(name)
    try { localStorage.setItem(UI_THEME_STORAGE_KEY, 'pearl') } catch { /* Storage is optional. */ }
  }
  return activeThemeId.value
}
export function setUiTheme(themeId: UiThemeId): void {
  if (migrateUiThemeId(themeId)) initializeUiTheme()
}
export function useUiTheme() {
  initializeUiTheme()
  return {
    activeThemeId: readonly(activeThemeId),
    activeTheme: computed(() => UI_THEMES[0]),
    themes: UI_THEMES,
    setUiTheme,
  }
}
