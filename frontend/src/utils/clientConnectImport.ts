import type { GroupPlatform } from '@/types'

export interface OhlaoConnectDeeplinkInput {
  baseUrl: string
  apiKey: string
  label?: string | null
  platform?: GroupPlatform | null
  apps?: string[]
}

export interface MagpieImportDeeplinkInput {
  baseUrl: string
  websiteUrl?: string | null
  apiKey: string
  providerName?: string | null
  providerId?: string | null
}

function normalizeGatewayBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '').replace(/\/v1$/i, '')
}

function normalizeWebsiteBase(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

export function resolveDefaultConnectApps(platform?: GroupPlatform | null): string[] {
  switch (platform) {
    case 'openai':
      return ['codex', 'opencode', 'dsh']
    case 'anthropic':
      return ['claude', 'opencode', 'dsh']
    case 'gemini':
      return ['gemini', 'opencode']
    case 'antigravity':
      return ['antigravity', 'claude', 'gemini']
    default:
      return ['antigravity', 'claude', 'codex']
  }
}

export function sanitizeProviderSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'sub2api'
}

/**
 * 构造 `ohlao://connect?...` 深链，唤起本机 OHLAO 助手并弹出域名白名单安全确认窗。
 */
export function buildOhlaoConnectDeeplink(input: OhlaoConnectDeeplinkInput): string {
  const endpoint = normalizeGatewayBase(input.baseUrl)
  const apps = (input.apps && input.apps.length > 0 ? input.apps : resolveDefaultConnectApps(input.platform))
    .map((item) => item.trim())
    .filter(Boolean)
  const params = new URLSearchParams()
  params.set('key', input.apiKey.trim())
  params.set('endpoint', endpoint)
  if (input.label && input.label.trim()) {
    params.set('label', input.label.trim())
  }
  if (apps.length > 0) {
    params.set('apps', apps.join(','))
  }
  return `ohlao://connect?${params.toString()}`
}

/**
 * 构造 `magpie://import?...` 官方协议链接，支持 Chat / Responses / Anthropic / Gemini v1beta 四协议一步到位。
 */
export function buildMagpieImportDeeplink(input: MagpieImportDeeplinkInput): string {
  const ep = normalizeGatewayBase(input.baseUrl)
  const website = normalizeWebsiteBase(input.websiteUrl || ep)
  const name = (input.providerName || '').trim() || 'OHLAO'
  const id = (input.providerId || '').trim() || sanitizeProviderSlug(name)

  const params = new URLSearchParams()
  params.set('name', name)
  params.set('id', id)
  params.set('chat', `${ep}/v1`)
  params.set('responses', `${ep}/v1`)
  params.set('anthropic', ep)
  params.set('gemini', `${ep}/v1beta`)
  params.set('website', website)
  params.set('keys', `${website}/keys`)
  if (input.apiKey && input.apiKey.trim()) {
    params.set('key', input.apiKey.trim())
  }
  return `magpie://import?${params.toString()}`
}
