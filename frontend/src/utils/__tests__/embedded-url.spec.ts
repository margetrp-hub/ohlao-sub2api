import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildEmbeddedUrl, detectTheme } from '../embedded-url'

describe('embedded-url', () => {
  const originalLocation = window.location

  beforeEach(() => {
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'https://app.example.com',
        href: 'https://app.example.com/user/purchase',
      },
      writable: true,
      configurable: true,
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    })
    document.documentElement.classList.remove('dark')
    vi.restoreAllMocks()
  })

  it('adds embedded query parameters on trusted origins while withholding tokens from third-party origins', () => {
    const trusted = buildEmbeddedUrl(
      'https://app.example.com/checkout?plan=pro',
      42,
      'token-123',
      'dark',
      'zh-CN',
    )
    const trustedUrl = new URL(trusted)
    expect(trustedUrl.searchParams.get('plan')).toBe('pro')
    expect(trustedUrl.searchParams.get('user_id')).toBe('42')
    expect(trustedUrl.searchParams.get('token')).toBe('token-123')
    expect(trustedUrl.searchParams.get('theme')).toBe('dark')
    expect(trustedUrl.searchParams.get('lang')).toBe('zh-CN')
    expect(trustedUrl.searchParams.get('ui_mode')).toBe('embedded')
    expect(trustedUrl.searchParams.get('src_host')).toBe('https://app.example.com')
    expect(trustedUrl.searchParams.get('src_url')).toBe('https://app.example.com/user/purchase')

    const thirdParty = buildEmbeddedUrl(
      'https://external.example.net/embed?plan=pro',
      42,
      'token-123',
      'dark',
      'zh-CN',
    )
    const thirdPartyUrl = new URL(thirdParty)
    expect(thirdPartyUrl.searchParams.has('token')).toBe(false)
    expect(thirdPartyUrl.searchParams.get('theme')).toBe('dark')
  })

  it('omits optional params when they are empty', () => {
    const result = buildEmbeddedUrl('https://pay.example.com/checkout', undefined, '', 'light')

    const url = new URL(result)
    expect(url.searchParams.get('theme')).toBe('light')
    expect(url.searchParams.get('ui_mode')).toBe('embedded')
    expect(url.searchParams.has('user_id')).toBe(false)
    expect(url.searchParams.has('token')).toBe(false)
    expect(url.searchParams.has('lang')).toBe(false)
  })

  it('returns original string for invalid url input', () => {
    expect(buildEmbeddedUrl('not a url', 1, 'token')).toBe('not a url')
  })

  it('detects dark mode from document root class', () => {
    document.documentElement.classList.add('dark')
    expect(detectTheme()).toBe('dark')
  })
})
