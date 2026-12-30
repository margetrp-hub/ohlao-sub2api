/**
 * Plane boundary helper for the React 19 C-side SPA.
 * All C-side routes live permanently on React 19; only `/admin/*`, `/setup*`,
 * backend APIs, and static embedded sub-app files (`/studio/*`, `/game/*`)
 * cross out of the React SPA via full-page navigation.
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
 * Returns true if `targetPath` is handled inside the React 19 C-side SPA.
 * Every non-blocked path stays on React Router SPA; only Vue Admin (`/admin/*`),
 * `/setup*`, backend APIs, and static sub-app assets require full-page navigation.
 */
export function isTargetOnReactPlane(targetPath: string): boolean {
  const cleaned = cleanPath(targetPath)
  return !isBlockedReactPath(cleaned)
}
