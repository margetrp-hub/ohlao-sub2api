/** Public pages ship with the same application; allow optional env override for split apex hosts. */
export const PUBLIC_WEBSITE_URL = '/'

export function resolvePublicWebsiteUrl(hostname?: string): string {
  const configured = (import.meta.env.VITE_PUBLIC_WEBSITE_URL as string | undefined)?.trim()
  if (configured) return configured
  const host = (hostname || (typeof window !== 'undefined' ? window.location.hostname : '')).toLowerCase()
  if (host === 'ohlao.cfd' || host === 'www.ohlao.cfd') {
    return 'https://ohlaoai.com/'
  }
  return PUBLIC_WEBSITE_URL
}

export function resolveCanonicalOrigin(fallback = 'https://ohlaoai.com'): string {
  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : fallback
  return rawOrigin.replace(/^https?:\/\/(?:www\.)?ohlao\.cfd$/i, fallback)
}
