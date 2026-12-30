/**
 * URL sanitizer — 1:1 mirror of Vue frontend/src/utils/url.ts.
 */
export interface SanitizeUrlOptions {
  allowRelative?: boolean
  allowDataUrl?: boolean
}

export function sanitizeUrl(value: string, options: SanitizeUrlOptions = {}): string {
  const trimmed = value.trim()
  if (!trimmed) return ''

  if (options.allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }

  if (options.allowDataUrl && trimmed.startsWith('data:image/')) {
    return trimmed
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return ''
  }

  try {
    const parsed = new URL(trimmed)
    const protocol = parsed.protocol.toLowerCase()
    if (protocol !== 'http:' && protocol !== 'https:') return ''
    return parsed.toString()
  } catch {
    return ''
  }
}

export const PUBLIC_WEBSITE_URL = '/'

/**
 * Strict same-origin relative redirect sanitizer.
 * Blocks protocol-relative (`//evil.com`), backslash bypass (`/\evil.com`),
 * control characters, and any absolute scheme (`javascript:`, `https://evil.com`).
 */
export function resolveSafeInternalRedirect(
  raw: string | null | undefined,
  fallback = '/dashboard',
): string {
  const trimmed = (raw || '').trim()
  if (!trimmed || !trimmed.startsWith('/')) return fallback
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || /[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return fallback
  }
  try {
    const parsed = new URL(trimmed, 'https://ohlao.local')
    if (parsed.origin !== 'https://ohlao.local') return fallback
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

const DANGEROUS_REDIRECT_SCHEMES = new Set([
  'javascript:',
  'vbscript:',
  'data:',
  'blob:',
  'file:',
])

/** Allows http(s) and RFC 8252 native OAuth loopback/custom schemes while blocking script/data schemes. */
export function sanitizeOAuthRedirectUrl(raw: string | null | undefined): string {
  const trimmed = (raw || '').trim()
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return ''
  try {
    const parsed = new URL(trimmed)
    const proto = parsed.protocol.toLowerCase()
    if (DANGEROUS_REDIRECT_SCHEMES.has(proto)) return ''
    return parsed.toString()
  } catch {
    return ''
  }
}
