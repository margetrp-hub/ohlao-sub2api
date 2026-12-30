/**
 * Dual-plane navigation helper for the React 19 C-side SPA.
 * Mirrors backend `config.MatchesFrontendReactRoute` so links inside the React
 * plane use SPA navigation when the destination is also active on React, and
 * full-page navigation when crossing back to the Vue 3 plane (including Admin).
 */
const BLOCKED_REACT_PREFIXES = [
  '/admin',
  '/setup',
  '/api',
  '/v1',
  '/v1beta',
  '/backend-api',
  '/antigravity',
  '/internal',
  '/.well-known',
  '/studio-api',
  '/game',
  '/react',
  '/assets',
  '/health',
  '/agent-setup',
  '/models',
] as const

export const IMPLEMENTED_REACT_PREFIXES = [
  '/',
  '/home',
  '/model-plaza',
  '/catalog',
  '/key-usage',
  '/docs',
  '/legal',
  '/available-channels',
  '/monitor',
  '/usage',
  '/subscriptions',
  '/orders',
  '/dashboard',
  '/keys',
  '/profile',
  '/redeem',
  '/affiliate',
  '/tickets',
  '/ip-whitelist',
  '/team',
  '/activities',
  '/settings/mcp',
  '/subsite-apply',
  '/subsite-admin',
  '/batch-image',
  '/studio',
  '/custom',
  '/image',
  '/video',
  '/login',
  '/register',
  '/email-verify',
  '/forgot-password',
  '/reset-password',
  '/auth',
  '/oauth/mcp/authorize',
  '/purchase',
  '/payment',
] as const

export function isReactPreviewSearch(search?: string): boolean {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '')
  if (!raw) return false
  try {
    const params = new URLSearchParams(raw)
    return (params.get('__plane') || '').trim().toLowerCase() === 'react'
  } catch {
    return false
  }
}

export function withPreviewQuery(targetPath: string, previewActive?: boolean): string {
  const active = previewActive ?? isReactPreviewSearch()
  if (!active || !targetPath.startsWith('/') || targetPath.startsWith('//')) return targetPath
  const [beforeHash, hash] = targetPath.split('#', 2)
  const [pathname, query] = beforeHash.split('?', 2)
  if (isBlockedReactPath(pathname)) return targetPath
  const params = new URLSearchParams(query || '')
  if (!params.has('__plane')) params.set('__plane', 'react')
  const qs = params.toString()
  return `${pathname}${qs ? `?${qs}` : ''}${hash !== undefined ? `#${hash}` : ''}`
}

function cleanPath(raw: string): string {
  const withoutQuery = raw.split(/[?#]/, 1)[0] ?? ''
  let cleaned = withoutQuery.trim().replace(/\/{2,}/g, '/')
  if (!cleaned) return '/'
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`
  if (cleaned.length > 1) cleaned = cleaned.replace(/\/+$/, '')
  return cleaned
}

function matchesSegmentPrefix(path: string, prefix: string): boolean {
  if (path === prefix) return true
  if (prefix === '/') return path === '/'
  return path.startsWith(`${prefix}/`)
}

export function isBlockedReactPath(rawPath: string): boolean {
  const lower = cleanPath(rawPath).toLowerCase()
  if (lower.startsWith('/studio/')) return true
  return BLOCKED_REACT_PREFIXES.some((blocked) => matchesSegmentPrefix(lower, blocked))
}

/**
 * Returns true if `targetPath` should be navigated via React Router SPA instead
 * of a full-page reload to Vue 3.
 * - When `enabledRoutes` is `null` (standalone preview / unit test without
 *   backend route config) or when `?__plane=react` preview mode is active,
 *   all implemented React routes stay on React SPA.
 * - Otherwise, only routes matching `enabledRoutes` stay on React SPA.
 */
export function isTargetOnReactPlane(
  targetPath: string,
  enabledRoutes: readonly string[] | null,
  previewActive?: boolean,
): boolean {
  const cleaned = cleanPath(targetPath)
  if (isBlockedReactPath(cleaned)) return false
  const inPreview = previewActive ?? isReactPreviewSearch()
  const routes = enabledRoutes === null || inPreview ? IMPLEMENTED_REACT_PREFIXES : enabledRoutes
  return routes.some((prefix) => {
    const norm = cleanPath(prefix)
    return !isBlockedReactPath(norm) && matchesSegmentPrefix(cleaned, norm)
  })
}
