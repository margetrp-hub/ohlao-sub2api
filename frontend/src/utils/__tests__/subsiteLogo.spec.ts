import { describe, expect, it } from 'vitest'
import {
  SUBSITE_LOGO_MAX_BYTES,
  isValidSubsiteLogoURL,
  validateSubsiteLogoFile,
} from '../subsiteLogo'

describe('subsiteLogo validation helpers', () => {
  it('accepts valid raster bitmap files within 300KB and rejects SVG / oversized / unknown types', () => {
    expect(validateSubsiteLogoFile({ type: 'image/png', size: 120 * 1024, name: 'logo.png' })).toEqual({ ok: true })
    expect(validateSubsiteLogoFile({ type: 'image/jpeg', size: 200 * 1024, name: 'logo.jpg' })).toEqual({ ok: true })
    expect(validateSubsiteLogoFile({ type: 'image/webp', size: SUBSITE_LOGO_MAX_BYTES, name: 'logo.webp' })).toEqual({ ok: true })
    expect(validateSubsiteLogoFile({ type: 'image/gif', size: 1024, name: 'logo.gif' })).toEqual({ ok: true })

    expect(validateSubsiteLogoFile({ type: 'image/svg+xml', size: 1024, name: 'logo.svg' })).toEqual({
      ok: false,
      reason: 'svg_forbidden',
    })
    expect(validateSubsiteLogoFile({ type: 'text/plain', size: 1024, name: 'evil.svg' })).toEqual({
      ok: false,
      reason: 'svg_forbidden',
    })
    expect(validateSubsiteLogoFile({ type: 'image/png', size: SUBSITE_LOGO_MAX_BYTES + 1, name: 'big.png' })).toEqual({
      ok: false,
      reason: 'too_large',
    })
    expect(validateSubsiteLogoFile({ type: 'application/pdf', size: 1024, name: 'doc.pdf' })).toEqual({
      ok: false,
      reason: 'unsupported_type',
    })
  })

  it('validates https://, relative /, and bitmap data URIs while blocking unsafe schemes and SVG data URIs', () => {
    expect(isValidSubsiteLogoURL('')).toBe(true)
    expect(isValidSubsiteLogoURL('https://cdn.example.com/logo.png')).toBe(true)
    expect(isValidSubsiteLogoURL('/assets/logo.png')).toBe(true)
    expect(isValidSubsiteLogoURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==')).toBe(true)

    expect(isValidSubsiteLogoURL('http://cdn.example.com/logo.png')).toBe(false)
    expect(isValidSubsiteLogoURL('//evil.example.com/logo.png')).toBe(false)
    expect(isValidSubsiteLogoURL('javascript:alert(1)')).toBe(false)
    expect(isValidSubsiteLogoURL('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
  })
})
