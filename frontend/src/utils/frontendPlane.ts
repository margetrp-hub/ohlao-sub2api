/**
 * Dual-plane frontend route matching & safety helpers.
 * Mirrors backend `internal/config/frontend_react_routes.go` 1:1.
 */
export const BLOCKED_REACT_ROUTE_PREFIXES = [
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

export interface ReactRouteOption {
  path: string
  labelKey: string
  previewPath: string
}

export const BATCH_1_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/model-plaza', labelKey: 'nav.modelPlaza', previewPath: '/model-plaza?__plane=react' },
  { path: '/catalog', labelKey: 'admin.settings.features.reactRoutes.routeCatalog', previewPath: '/catalog?__plane=react' },
  { path: '/key-usage', labelKey: 'keyUsage.title', previewPath: '/key-usage?__plane=react' },
  { path: '/docs', labelKey: 'home.docs', previewPath: '/docs?__plane=react' },
  { path: '/legal', labelKey: 'admin.settings.features.reactRoutes.routeLegal', previewPath: '/legal/admin-compliance?__plane=react' },
] as const

export const BATCH_2_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/available-channels', labelKey: 'nav.availableChannels', previewPath: '/available-channels?__plane=react' },
  { path: '/monitor', labelKey: 'nav.channelStatus', previewPath: '/monitor?__plane=react' },
  { path: '/usage', labelKey: 'usage.title', previewPath: '/usage?__plane=react' },
  { path: '/subscriptions', labelKey: 'nav.mySubscriptions', previewPath: '/subscriptions?__plane=react' },
  { path: '/orders', labelKey: 'nav.myOrders', previewPath: '/orders?__plane=react' },
] as const

export const BATCH_3_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/dashboard', labelKey: 'dashboard.title', previewPath: '/dashboard?__plane=react' },
  { path: '/keys', labelKey: 'keys.title', previewPath: '/keys?__plane=react' },
  { path: '/profile', labelKey: 'nav.profile', previewPath: '/profile?__plane=react' },
  { path: '/redeem', labelKey: 'nav.redeem', previewPath: '/redeem?__plane=react' },
  { path: '/affiliate', labelKey: 'affiliate.title', previewPath: '/affiliate?__plane=react' },
  { path: '/activities', labelKey: 'nav.activityCenter', previewPath: '/activities?__plane=react' },
  { path: '/tickets', labelKey: 'nav.tickets', previewPath: '/tickets?__plane=react' },
  { path: '/team', labelKey: 'nav.team', previewPath: '/team?__plane=react' },
  { path: '/settings/mcp', labelKey: 'mcp.title', previewPath: '/settings/mcp?__plane=react' },
  { path: '/subsite-apply', labelKey: 'nav.subsiteApply', previewPath: '/subsite-apply?__plane=react' },
  { path: '/batch-image', labelKey: 'batchImageGuide.title', previewPath: '/batch-image?__plane=react' },
  { path: '/studio', labelKey: 'nav.creativeStudio', previewPath: '/studio?__plane=react' },
  { path: '/custom', labelKey: 'customPage.title', previewPath: '/custom?__plane=react' },
  { path: '/image', labelKey: 'nav.creativeStudio', previewPath: '/image?__plane=react' },
  { path: '/video', labelKey: 'nav.creativeStudio', previewPath: '/video?__plane=react' },
] as const

export const BATCH_4_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/login', labelKey: 'auth.signIn', previewPath: '/login?__plane=react' },
  { path: '/register', labelKey: 'auth.createAccount', previewPath: '/register?__plane=react' },
  { path: '/email-verify', labelKey: 'auth.verifyYourEmail', previewPath: '/email-verify?__plane=react' },
  { path: '/forgot-password', labelKey: 'auth.forgotPasswordTitle', previewPath: '/forgot-password?__plane=react' },
  { path: '/reset-password', labelKey: 'auth.resetPasswordTitle', previewPath: '/reset-password?__plane=react' },
  { path: '/auth', labelKey: 'auth.oauthCallbackPageTitle', previewPath: '/auth/callback?__plane=react' },
  { path: '/oauth/mcp/authorize', labelKey: 'mcp.consentTitle', previewPath: '/oauth/mcp/authorize?__plane=react' },
] as const

export const BATCH_5_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/purchase', labelKey: 'nav.buySubscription', previewPath: '/purchase?__plane=react' },
  { path: '/payment', labelKey: 'payment.result.title', previewPath: '/payment/result?__plane=react' },
] as const

export const BATCH_6_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/', labelKey: 'admin.settings.features.reactRoutes.routeHome', previewPath: '/?__plane=react' },
  { path: '/home', labelKey: 'admin.settings.features.reactRoutes.routeHome', previewPath: '/home?__plane=react' },
] as const

export const BATCH_7_REACT_ROUTES: readonly ReactRouteOption[] = [
  { path: '/subsite-admin', labelKey: 'subsite.nav.subsiteWorkspace', previewPath: '/subsite-admin/overview?__plane=react' },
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
  if (cleaned.startsWith('/studio/')) return true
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
