import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildEmbeddedUrl,
  detectTheme,
  EMBEDDED_AUTH_MESSAGE_TYPE,
  isTrustedEmbeddedOrigin,
  postEmbeddedAuthContext,
} from '../embedded-url'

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

  it('never leaks session tokens in query parameters even for trusted origins', () => {
    const trusted = buildEmbeddedUrl(
      'https://app.example.com/checkout?plan=pro&token=stale-token',
      42,
      'token-123',
      'dark',
      'zh-CN',
    )
    const trustedUrl = new URL(trusted)
    expect(trustedUrl.searchParams.get('plan')).toBe('pro')
    expect(trustedUrl.searchParams.get('user_id')).toBe('42')
    expect(trustedUrl.searchParams.has('token')).toBe(false)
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

  it('rejects wildcard subdomains and untrusted origins while accepting exact allowlisted origins', () => {
    expect(isTrustedEmbeddedOrigin('https://app.example.com/embed')).toBe(true)
    expect(isTrustedEmbeddedOrigin('https://sub.app.example.com/embed')).toBe(false)
    expect(isTrustedEmbeddedOrigin('https://studio.example.net/embed', 'studio.example.net')).toBe(true)
    expect(isTrustedEmbeddedOrigin('https://evil.studio.example.net/embed', 'studio.example.net')).toBe(false)
    expect(isTrustedEmbeddedOrigin('https://evil.studio.example.net/embed', '*.studio.example.net')).toBe(false)
    expect(isTrustedEmbeddedOrigin('http://studio.example.net/embed', 'studio.example.net')).toBe(false)
  })

  it('posts auth context only via strict targetOrigin postMessage for trusted origins', () => {
    const postMessage = vi.fn()
    const frameWindow = { postMessage } as unknown as Window

    expect(
      postEmbeddedAuthContext(
        frameWindow,
        'https://external.example.net/embed',
        { token: 'jwt-secret', userId: 7, theme: 'dark', lang: 'zh' },
      ),
    ).toBe(false)
    expect(postMessage).not.toHaveBeenCalled()

    expect(
      postEmbeddedAuthContext(
        frameWindow,
        'https://studio.example.net/embed?foo=1',
        { token: 'jwt-secret', userId: 7, theme: 'dark', lang: 'zh' },
        'studio.example.net',
      ),
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledOnce()
    expect(postMessage).toHaveBeenCalledWith(
      {
        type: EMBEDDED_AUTH_MESSAGE_TYPE,
        userId: 7,
        token: 'jwt-secret',
        theme: 'dark',
        lang: 'zh',
      },
      'https://studio.example.net',
    )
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
