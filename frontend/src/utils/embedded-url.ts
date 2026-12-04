/**
 * Shared URL builder for iframe-embedded pages.
 * Used by CustomPageView to build consistent URLs without leaking session JWTs
 * in query parameters.
 */

const EMBEDDED_USER_ID_QUERY_KEY = 'user_id'
const EMBEDDED_THEME_QUERY_KEY = 'theme'
const EMBEDDED_LANG_QUERY_KEY = 'lang'
const EMBEDDED_UI_MODE_QUERY_KEY = 'ui_mode'
const EMBEDDED_UI_MODE_VALUE = 'embedded'
const EMBEDDED_SRC_HOST_QUERY_KEY = 'src_host'
const EMBEDDED_SRC_QUERY_KEY = 'src_url'

export const EMBEDDED_AUTH_MESSAGE_TYPE = 'sub2api:embedded-auth'

function parseTrustedEmbeddedDomains(rawDomains = String(import.meta.env.VITE_TRUSTED_EMBEDDED_DOMAINS || '')): string[] {
  return rawDomains
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => Boolean(item) && !item.includes('*') && !item.startsWith('.'))
}

/**
 * Only forward main session authorization context via postMessage to exact
 * first-party or explicitly allowlisted origins (never wildcard subdomains).
 */
export function isTrustedEmbeddedOrigin(targetUrl: string, trustedDomainsRaw?: string): boolean {
  try {
    const target = new URL(targetUrl)
    if (target.username || target.password) return false
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return false
    const host = target.hostname.toLowerCase()
    if (typeof window !== 'undefined' && window.location?.origin) {
      const current = new URL(window.location.origin)
      if (target.origin === current.origin) return true
    }
    if (import.meta.env.DEV && (host === 'localhost' || host === '127.0.0.1')) {
      return target.protocol === 'http:' || target.protocol === 'https:'
    }
    if (target.protocol !== 'https:') return false
    const trustedDomains = parseTrustedEmbeddedDomains(trustedDomainsRaw)
    return trustedDomains.some((domain) => host === domain)
  } catch {
    return false
  }
}

export function buildEmbeddedUrl(
  baseUrl: string,
  userId?: number,
  _authToken?: string | null,
  theme: 'light' | 'dark' = 'light',
  lang?: string,
): string {
  if (!baseUrl) return baseUrl
  try {
    const url = new URL(baseUrl)
    // Never pass bearer/session JWTs via URL query parameters.
    url.searchParams.delete('token')
    url.searchParams.delete('access_token')
    url.searchParams.delete('auth_token')
    if (userId) {
      url.searchParams.set(EMBEDDED_USER_ID_QUERY_KEY, String(userId))
    }
    url.searchParams.set(EMBEDDED_THEME_QUERY_KEY, theme)
    if (lang) {
      url.searchParams.set(EMBEDDED_LANG_QUERY_KEY, lang)
    }
    url.searchParams.set(EMBEDDED_UI_MODE_QUERY_KEY, EMBEDDED_UI_MODE_VALUE)
    // Source tracking: let the embedded page know where it's being loaded from
    if (typeof window !== 'undefined') {
      url.searchParams.set(EMBEDDED_SRC_HOST_QUERY_KEY, window.location.origin)
      url.searchParams.set(EMBEDDED_SRC_QUERY_KEY, window.location.href)
    }
    return url.toString()
  } catch {
    return baseUrl
  }
}

export function postEmbeddedAuthContext(
  frameWindow: Window | null | undefined,
  targetUrl: string,
  context: {
    token?: string | null
    userId?: number
    theme?: 'light' | 'dark'
    lang?: string
  },
  trustedDomainsRaw?: string,
): boolean {
  if (!frameWindow || !context.token || !isTrustedEmbeddedOrigin(targetUrl, trustedDomainsRaw)) {
    return false
  }
  try {
    const targetOrigin = new URL(targetUrl).origin
    if (!targetOrigin || targetOrigin === 'null') return false
    frameWindow.postMessage(
      {
        type: EMBEDDED_AUTH_MESSAGE_TYPE,
        userId: context.userId,
        token: context.token,
        theme: context.theme ?? 'light',
        lang: context.lang,
      },
      targetOrigin,
    )
    return true
  } catch {
    return false
  }
}

export function detectTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}
