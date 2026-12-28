/**
 * Dual-plane navigation helper for the React 19 C-side SPA.
 * Mirrors backend `config.MatchesFrontendReactRoute` so links inside the React
 * plane use SPA navigation when the destination is also active on React, and
 * full-page navigation when crossing back to the Vue 3 plane (including Admin).
 */
const BLOCKED_REACT_PREFIXES = [
  '/admin',
  '/subsite-admin',
  '/setup',
  '/api',
  '/v1',
  '/v1beta',
  '/backend-api',
  '/antigravity',
  '/internal',
  '/.well-known',
  '/studio',
  '/studio-api',
  '/game',
  '/react',
  '/assets',
  '/health',
  '/agent-setup',
  '/models',
] as const

const BATCH_1_LOCAL_PREFIXES = ['/model-plaza', '/catalog', '/key-usage', '/docs', '/legal'] as const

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
  return BLOCKED_REACT_PREFIXES.some((blocked) => matchesSegmentPrefix(lower, blocked))
}

/**
 * Returns true if `targetPath` should be navigated via React Router SPA instead
 * of a full-page reload to Vue 3.
 * - When `enabledRoutes` is `null` (standalone preview / unit test without
 *   backend route config), Batch 1 routes stay on React SPA.
 * - When `enabledRoutes` is provided by backend `window.__APP_CONFIG__`, only
 *   routes matching `enabledRoutes` stay on React SPA.
 */
export function isTargetOnReactPlane(
  targetPath: string,
  enabledRoutes: readonly string[] | null,
): boolean {
  const cleaned = cleanPath(targetPath)
  if (isBlockedReactPath(cleaned)) return false
  const routes = enabledRoutes === null ? BATCH_1_LOCAL_PREFIXES : enabledRoutes
  return routes.some((prefix) => {
    const norm = cleanPath(prefix)
    return !isBlockedReactPath(norm) && matchesSegmentPrefix(cleaned, norm)
  })
}
