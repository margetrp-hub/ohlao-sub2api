/**
 * Single source of truth for site brand defaults, origin resolution, and release asset bases.
 * Runtime values from /api/v1/settings/public and /site-config.json always take precedence;
 * these defaults only apply when backend public settings omit a field or during SSR/dev bootstrap.
 */
export const SITE_DEFAULTS = {
  brandName: (import.meta.env.VITE_SITE_BRAND as string | undefined)?.trim() || 'OH LAO AI',
  brandSubtitle: (import.meta.env.VITE_SITE_SUBTITLE as string | undefined)?.trim() || 'AI API Gateway',
  primaryOrigin: (import.meta.env.VITE_PRIMARY_ORIGIN as string | undefined)?.trim() || 'https://ohlaoai.com',
  repoUrl: (import.meta.env.VITE_REPO_URL as string | undefined)?.trim() || 'https://github.com/ohlao/ohlao-sub2api',
  assistantReleaseBase:
    (import.meta.env.VITE_ASSISTANT_RELEASE_BASE as string | undefined)?.trim() ||
    'https://craft.ohlaoai.com/media/releases/assistant',
  defaultGatewayProviderName: 'Sub2API',
} as const

export function resolveBrandName(
  siteName: string | undefined,
  siteConfigBrandName: string | undefined,
  isSubsite: boolean,
): string {
  const fromStore = (siteName || '').trim()
  if (isSubsite) {
    return fromStore || 'API Gateway'
  }
  const fromConfig = (siteConfigBrandName || '').trim()
  if (fromConfig) return fromConfig
  if (fromStore && fromStore !== SITE_DEFAULTS.defaultGatewayProviderName) {
    return fromStore
  }
  return SITE_DEFAULTS.brandName
}

/**
 * Splits a brand wordmark ending in "AI" (e.g. "OH LAO AI" or "ACME AI")
 * into its serif body ("OH LAO") and carved cinnabar seal stamp ("AI").
 */
export function splitBrandSeal(brandName: string): { main: string; seal: string | null } {
  const trimmed = brandName.trim()
  const match = trimmed.match(/^(.+?)\s*(AI)$/i)
  if (match && match[1].trim()) {
    return { main: match[1].trim(), seal: match[2].toUpperCase() }
  }
  return { main: trimmed || SITE_DEFAULTS.brandName, seal: null }
}

export function resolveRuntimeOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin
  }
  return SITE_DEFAULTS.primaryOrigin
}
