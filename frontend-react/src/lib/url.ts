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
