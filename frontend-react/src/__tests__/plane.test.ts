import { describe, expect, it } from 'vitest'
import { isBlockedReactPath, isTargetOnReactPlane } from '@/app/plane'

describe('React C-side single-plane navigation helper', () => {
  it('routes all C-side paths inside React 19 SPA by default', () => {
    for (const path of [
      '/',
      '/home',
      '/model-plaza',
      '/catalog',
      '/docs/quick-start',
      '/dashboard',
      '/keys',
      '/usage',
      '/purchase',
      '/studio',
      '/activities/game',
      '/subsite-admin/overview',
      '/subsite-apply',
      '/team',
      '/login',
    ]) {
      expect(isTargetOnReactPlane(path), path).toBe(true)
    }
  })

  it('keeps Admin, Setup, API, and static sub-app paths on full-page navigation', () => {
    for (const blocked of [
      '/admin',
      '/admin/dashboard',
      '/admin/settings',
      '/setup',
      '/api/v1/settings/public',
      '/studio/studio.html',
      '/studio/studio-assets/model.svg',
      '/game/index.html',
      '/react/assets/index.js',
    ]) {
      expect(isBlockedReactPath(blocked), blocked).toBe(true)
      expect(isTargetOnReactPlane(blocked), blocked).toBe(false)
    }
  })
})
