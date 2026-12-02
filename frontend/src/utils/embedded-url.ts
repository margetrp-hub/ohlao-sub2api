/**
 * Shared URL builder for iframe-embedded pages.
 * Used by PurchaseSubscriptionView and CustomPageView to build consistent URLs
 * with user_id, token, theme, lang, ui_mode, src_host, and src parameters.
 */

const EMBEDDED_USER_ID_QUERY_KEY = 'user_id'
const EMBEDDED_AUTH_TOKEN_QUERY_KEY = 'token'
const EMBEDDED_THEME_QUERY_KEY = 'theme'
const EMBEDDED_LANG_QUERY_KEY = 'lang'
const EMBEDDED_UI_MODE_QUERY_KEY = 'ui_mode'
const EMBEDDED_UI_MODE_VALUE = 'embedded'
const EMBEDDED_SRC_HOST_QUERY_KEY = 'src_host'
const EMBEDDED_SRC_QUERY_KEY = 'src_url'

const TRUSTED_EMBEDDED_BASE_DOMAINS: string[] = String(
  import.meta.env.VITE_TRUSTED_EMBEDDED_DOMAINS || '',
)
  .split(',')
  .map((item) => item.trim().toLowerCase())
  .filter(Boolean)

/**
 * Only forward main session JWT to trusted first-party or platform origins.
 * Third-party origins never receive the user's bearer token in query strings.
 */
export function isTrustedEmbeddedOrigin(targetUrl: string): boolean {
  try {
    const target = new URL(targetUrl)
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return false
    const host = target.hostname.toLowerCase()
    if (typeof window !== 'undefined' && window.location?.origin) {
      const current = new URL(window.location.origin)
      if (target.origin === current.origin) return true
    }
    if (host === 'localhost' || host === '127.0.0.1') {
      return target.protocol === 'http:' || target.protocol === 'https:'
    }
    if (target.protocol !== 'https:') return false
    return TRUSTED_EMBEDDED_BASE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
  } catch {
    return false
  }
}

export function buildEmbeddedUrl(
  baseUrl: string,
  userId?: number,
  authToken?: string | null,
  theme: 'light' | 'dark' = 'light',
  lang?: string,
): string {
  if (!baseUrl) return baseUrl
  try {
    const url = new URL(baseUrl)
    if (userId) {
      url.searchParams.set(EMBEDDED_USER_ID_QUERY_KEY, String(userId))
    }
    if (authToken && isTrustedEmbeddedOrigin(baseUrl)) {
      url.searchParams.set(EMBEDDED_AUTH_TOKEN_QUERY_KEY, authToken)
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

export function detectTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}
