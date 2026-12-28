/**
 * Dual-plane frontend route matching & safety helpers.
 * Mirrors backend `internal/config/frontend_react_routes.go` 1:1.
 */
export const BLOCKED_REACT_ROUTE_PREFIXES = [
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

export interface ReactRouteOption {
  path: string
  labelKey: string
  previewPath: string
}

export const BATCH_1_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/model-plaza', labelKey: 'nav.modelPlaza', previewPath: '/model-plaza' },
  { path: '/catalog', labelKey: 'admin.settings.features.reactRoutes.routeCatalog', previewPath: '/catalog' },
  { path: '/key-usage', labelKey: 'keyUsage.title', previewPath: '/key-usage' },
  { path: '/docs', labelKey: 'home.docs', previewPath: '/docs' },
  { path: '/legal', labelKey: 'admin.settings.features.reactRoutes.routeLegal', previewPath: '/legal/admin-compliance' },
] as const

export function cleanFrontendRoutePath(raw: string): string {
  let cleaned = raw.trim().replace(/\/{2,}/g, '/')
  if (cleaned.length > 1) {
    cleaned = cleaned.replace(/\/+$/, '')
  }
  return cleaned
}

function matchesPathSegmentPrefix(path: string, prefix: string): boolean {
  if (path === prefix) return true
  if (prefix === '/') return path === '/'
  return path.startsWith(`${prefix}/`)
}

export function isBlockedFrontendReactRoute(rawPath: string): boolean {
  const cleaned = cleanFrontendRoutePath(rawPath).toLowerCase()
  if (!cleaned) return false
  return BLOCKED_REACT_ROUTE_PREFIXES.some((blocked) =>
    matchesPathSegmentPrefix(cleaned, blocked),
  )
}

export function validateFrontendReactRoute(raw: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { valid: false, normalized: '', error: 'empty' }
  if (trimmed.includes('://') || /[?#*\\\s]/.test(trimmed)) {
    return { valid: false, normalized: '', error: 'invalidFormat' }
  }
  if (!trimmed.startsWith('/')) {
    return { valid: false, normalized: '', error: 'mustStartWithSlash' }
  }
  if (trimmed.includes('..')) {
    return { valid: false, normalized: '', error: 'invalidFormat' }
  }
  const normalized = cleanFrontendRoutePath(trimmed)
  if (isBlockedFrontendReactRoute(normalized)) {
    return { valid: false, normalized, error: 'reservedRoute' }
  }
  return { valid: true, normalized }
}

export function normalizeFrontendReactRoutes(entries: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of entries) {
    const res = validateFrontendReactRoute(raw)
    if (!res.valid || seen.has(res.normalized)) continue
    seen.add(res.normalized)
    out.push(res.normalized)
  }
  return out
}

export function matchesFrontendReactRoute(
  requestPath: string,
  enabledRoutes: readonly string[] | null | undefined,
): boolean {
  if (!enabledRoutes || enabledRoutes.length === 0) return false
  let cleaned = cleanFrontendRoutePath(requestPath)
  if (!cleaned) cleaned = '/'
  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`
  if (isBlockedFrontendReactRoute(cleaned)) return false
  for (const prefix of enabledRoutes) {
    const norm = cleanFrontendRoutePath(prefix)
    if (!norm || isBlockedFrontendReactRoute(norm)) continue
    if (matchesPathSegmentPrefix(cleaned, norm)) return true
  }
  return false
}
