import { describe, expect, it } from 'vitest'
import {
  isBlockedFrontendReactRoute,
  matchesFrontendReactRoute,
  normalizeFrontendReactRoutes,
  validateFrontendReactRoute,
} from '../frontendPlane'

describe('frontendPlane', () => {
  it('matches segment boundaries and root exact-only, while never matching Admin/API routes', () => {
    const routes = ['/model-plaza', '/docs', '/legal', '/']
    expect(matchesFrontendReactRoute('/', routes)).toBe(true)
    expect(matchesFrontendReactRoute('/model-plaza', routes)).toBe(true)
    expect(matchesFrontendReactRoute('/docs/quick-start', routes)).toBe(true)
    expect(matchesFrontendReactRoute('/docs-extra', routes)).toBe(false)
    expect(matchesFrontendReactRoute('/dashboard', routes)).toBe(false)
    expect(matchesFrontendReactRoute('/admin/settings', routes)).toBe(false)
    expect(matchesFrontendReactRoute('/subsite-admin', routes)).toBe(false)
    expect(matchesFrontendReactRoute('/setup', routes)).toBe(false)
    expect(matchesFrontendReactRoute('/admin/settings', ['/admin'])).toBe(false)
  })

  it('rejects blocked and malformed route prefixes', () => {
    expect(isBlockedFrontendReactRoute('/admin/settings')).toBe(true)
    expect(isBlockedFrontendReactRoute('/subsite-admin')).toBe(false)
    expect(matchesFrontendReactRoute('/subsite-admin/overview', ['/subsite-admin'])).toBe(true)
    expect(validateFrontendReactRoute('/admin').valid).toBe(false)
    expect(validateFrontendReactRoute('docs').valid).toBe(false)
    expect(validateFrontendReactRoute('/docs?page=1').valid).toBe(false)
    expect(normalizeFrontendReactRoutes([' /docs/ ', '/docs', '/admin', '/catalog'])).toEqual([
      '/docs',
      '/catalog',
    ])
  })
})
