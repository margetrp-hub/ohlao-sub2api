import { describe, expect, it } from 'vitest'
import { isBlockedReactPath, isReactPreviewSearch, isTargetOnReactPlane, withPreviewQuery } from '@/app/plane'

describe('React dual-plane navigation helper', () => {
  it('defaults to implemented React routes in standalone preview when enabledRoutes is null', () => {
    expect(isTargetOnReactPlane('/model-plaza', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/docs/quick-start', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/dashboard', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/purchase', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/home', null, false)).toBe(true)
    expect(isTargetOnReactPlane('/admin/settings', null, false)).toBe(false)
  })

  it('strictly follows backend enabledRoutes and permanently blocks Admin/API paths', () => {
    expect(isTargetOnReactPlane('/model-plaza', ['/docs'], false)).toBe(false)
    expect(isTargetOnReactPlane('/docs/codex', ['/docs'], false)).toBe(true)
    expect(isTargetOnReactPlane('/docs-extra', ['/docs'], false)).toBe(false)
    expect(isTargetOnReactPlane('/', ['/'], false)).toBe(true)
    expect(isTargetOnReactPlane('/dashboard', ['/'], false)).toBe(false)
    expect(isTargetOnReactPlane('/admin/settings', ['/admin'], false)).toBe(false)
    expect(isBlockedReactPath('/subsite-admin/overview')).toBe(false)
    expect(isTargetOnReactPlane('/subsite-admin/overview', ['/subsite-admin'], false)).toBe(true)
    expect(isTargetOnReactPlane('/subsite-admin/overview', ['/dashboard'], false)).toBe(false)
    expect(isBlockedReactPath('/setup')).toBe(true)
  })

  it('keeps implemented routes on React SPA when ?__plane=react preview mode is active', () => {
    expect(isReactPreviewSearch('?__plane=react')).toBe(true)
    expect(isReactPreviewSearch('?__plane=vue')).toBe(false)
    expect(isTargetOnReactPlane('/model-plaza', [], true)).toBe(true)
    expect(isTargetOnReactPlane('/docs/codex', [], true)).toBe(true)
    expect(isTargetOnReactPlane('/dashboard', [], true)).toBe(true)
    expect(isTargetOnReactPlane('/purchase', [], true)).toBe(true)
    expect(isTargetOnReactPlane('/admin/settings', [], true)).toBe(false)
    expect(withPreviewQuery('/docs/codex#gateway', true)).toBe('/docs/codex?__plane=react#gateway')
    expect(withPreviewQuery('/admin/settings', true)).toBe('/admin/settings')
  })
})
