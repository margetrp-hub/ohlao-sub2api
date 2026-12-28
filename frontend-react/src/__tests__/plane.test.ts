import { describe, expect, it } from 'vitest'
import { isBlockedReactPath, isTargetOnReactPlane } from '@/app/plane'

describe('React dual-plane navigation helper', () => {
  it('defaults to Batch 1 routes in standalone preview when enabledRoutes is null', () => {
    expect(isTargetOnReactPlane('/model-plaza', null)).toBe(true)
    expect(isTargetOnReactPlane('/docs/quick-start', null)).toBe(true)
    expect(isTargetOnReactPlane('/dashboard', null)).toBe(false)
    expect(isTargetOnReactPlane('/admin/settings', null)).toBe(false)
  })

  it('strictly follows backend enabledRoutes and permanently blocks Admin/API paths', () => {
    expect(isTargetOnReactPlane('/model-plaza', ['/docs'])).toBe(false)
    expect(isTargetOnReactPlane('/docs/codex', ['/docs'])).toBe(true)
    expect(isTargetOnReactPlane('/docs-extra', ['/docs'])).toBe(false)
    expect(isTargetOnReactPlane('/', ['/'])).toBe(true)
    expect(isTargetOnReactPlane('/dashboard', ['/'])).toBe(false)
    expect(isTargetOnReactPlane('/admin/settings', ['/admin'])).toBe(false)
    expect(isBlockedReactPath('/subsite-admin/overview')).toBe(true)
    expect(isBlockedReactPath('/setup')).toBe(true)
  })
})
