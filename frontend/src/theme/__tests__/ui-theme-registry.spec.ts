import { describe, expect, it, vi } from 'vitest'
import { UI_THEMES, UI_THEME_STORAGE_KEY, initializeUiTheme, migrateUiThemeId, resolveUiThemeBrandName, setUiTheme, useUiTheme, warmUiThemeAssets } from '../ui-theme-registry'

describe('single Pearl layout after legacy retirement', () => {
  it('exposes one layout and migrates saved legacy selections', () => {
    expect(UI_THEMES.map(theme => theme.id)).toEqual(['pearl'])
    for (const id of ['pearl', 'sub2api-original', 'space-relay', 'wasteland-industrial', 'cute-space', 'liquid-glass', 'apophis', 'star-route', 'ohlao-industrial']) {
      expect(migrateUiThemeId(id)).toBe('pearl')
    }
    expect(migrateUiThemeId('unknown')).toBeNull()
    expect(migrateUiThemeId(null)).toBeNull()
  })
  it('clears old root state, preserves the palette, and cannot reactivate archived layouts', () => {
    localStorage.setItem(UI_THEME_STORAGE_KEY, 'liquid-glass')
    document.documentElement.classList.add('ohlao-theme-system', 'ohlao-theme-active')
    document.documentElement.dataset.palette = 'black-gold'
    document.documentElement.dataset.workspaceUi = ''
    initializeUiTheme()
    setUiTheme('cute-space')
    expect(useUiTheme().activeThemeId.value).toBe('pearl')
    expect(localStorage.getItem(UI_THEME_STORAGE_KEY)).toBe('pearl')
    expect(document.documentElement.dataset.palette).toBe('black-gold')
    expect(document.documentElement.classList.contains('ohlao-theme-system')).toBe(false)
    expect(document.documentElement.hasAttribute('data-workspace-ui')).toBe(false)
  })
  it('uses configured branding and never fetches archived artwork', () => {
    expect(resolveUiThemeBrandName('liquid-glass', 'Tenant API')).toBe('Tenant API')
    expect(resolveUiThemeBrandName('pearl', ' ')).toBe('Sub2API')
    const image = vi.spyOn(window, 'Image')
    try { warmUiThemeAssets('cute-space'); expect(image).not.toHaveBeenCalled() }
    finally { image.mockRestore() }
  })
})
