/**
 * Pure formatting and classification helpers for the Usage Records table.
 * Ported 1:1 from Vue's usageRequestType, billingMode, latencyHealth,
 * usageAnalytics, imageUsage, usagePricing, usageServiceTier, and formatters.
 */
import type { UsageLog } from '@/api/contracts/usage'

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string

export type UsageRequestType = 'unknown' | 'sync' | 'stream' | 'ws_v2' | 'cyber' | 'live'

const VALID_REQUEST_TYPES = new Set<UsageRequestType>([
  'unknown',
  'sync',
  'stream',
  'ws_v2',
  'cyber',
  'live',
])

export function resolveUsageRequestType(
  row: Pick<UsageLog, 'request_type' | 'stream' | 'openai_ws_mode'>,
): UsageRequestType {
  if (typeof row.request_type === 'string' && VALID_REQUEST_TYPES.has(row.request_type as UsageRequestType)) {
    return row.request_type as UsageRequestType
  }
  if (row.openai_ws_mode) return 'ws_v2'
  return row.stream ? 'stream' : 'sync'
}

export function getRequestTypeLabel(row: UsageLog, t: TranslateFn): string {
  const type = resolveUsageRequestType(row)
  if (type === 'cyber') return t('usage.cyber')
  if (type === 'live') return t('usage.live')
  if (type === 'ws_v2') return t('usage.ws')
  if (type === 'stream') return t('usage.stream')
  if (type === 'sync') return t('usage.sync')
  return t('usage.unknown')
}

export function getRequestTypeExportText(row: UsageLog): string {
  const type = resolveUsageRequestType(row)
  if (type === 'cyber') return 'Cyber'
  if (type === 'live') return 'Live'
  if (type === 'ws_v2') return 'WS'
  if (type === 'stream') return 'Stream'
  if (type === 'sync') return 'Sync'
  return 'Unknown'
}

export const BILLING_MODE_TOKEN = 'token'
export const BILLING_MODE_PER_REQUEST = 'per_request'
export const BILLING_MODE_IMAGE = 'image'
export const BILLING_MODE_VIDEO = 'video'

export function getDisplayBillingMode(
  row: Pick<UsageLog, 'billing_mode' | 'image_count'> | null | undefined,
): string {
  if (row?.billing_mode === BILLING_MODE_VIDEO || row?.billing_mode === BILLING_MODE_TOKEN) {
    return row.billing_mode
  }
  if ((row?.image_count ?? 0) > 0 && !row?.billing_mode) {
    return BILLING_MODE_IMAGE
  }
  return row?.billing_mode || BILLING_MODE_TOKEN
}

export function getBillingModeLabel(mode: string | null | undefined, t: TranslateFn): string {
  switch (mode) {
    case BILLING_MODE_PER_REQUEST:
      return t('admin.usage.billingModePerRequest')
    case BILLING_MODE_IMAGE:
      return t('admin.usage.billingModeImage')
    case BILLING_MODE_VIDEO:
      return t('admin.usage.billingModeVideo')
    default:
      return t('admin.usage.billingModeToken')
  }
}

export function isImageUsage(
  row: Pick<UsageLog, 'image_count' | 'billing_mode'> | null | undefined,
): boolean {
  return (
    (row?.image_count ?? 0) > 0 &&
    row?.billing_mode !== BILLING_MODE_TOKEN &&
    row?.billing_mode !== BILLING_MODE_VIDEO
  )
}

export function imageUnitPrice(
  row: Pick<UsageLog, 'image_count' | 'total_cost'> | null | undefined,
): number {
  const count = row?.image_count ?? 0
  if (!row || count <= 0) return 0
  const price = (row.total_cost ?? 0) / count
  return Number.isFinite(price) ? price : 0
}

export const hasImageInputTokens = (row: Pick<UsageLog, 'image_input_tokens'> | null | undefined): boolean =>
  (row?.image_input_tokens ?? 0) > 0

export const textInputTokens = (
  row: Pick<UsageLog, 'input_tokens' | 'image_input_tokens'> | null | undefined,
): number => Math.max(0, (row?.input_tokens ?? 0) - (row?.image_input_tokens ?? 0))

export const hasImageInputCost = (row: Pick<UsageLog, 'image_input_cost'> | null | undefined): boolean =>
  (row?.image_input_cost ?? 0) > 0

export const hasImageOutputTokens = (row: Pick<UsageLog, 'image_output_tokens'> | null | undefined): boolean =>
  (row?.image_output_tokens ?? 0) > 0

export const textOutputTokens = (
  row: Pick<UsageLog, 'output_tokens' | 'image_output_tokens'> | null | undefined,
): number => Math.max(0, (row?.output_tokens ?? 0) - (row?.image_output_tokens ?? 0))

export const hasImageOutputCost = (row: Pick<UsageLog, 'image_output_cost'> | null | undefined): boolean =>
  (row?.image_output_cost ?? 0) > 0

const KNOWN_IMAGE_SOURCES = new Set(['output', 'input', 'default', 'legacy'])
const KNOWN_IMAGE_SIZES = new Set(['1K', '2K', '4K', '8K', 'mixed'])

export function formatImageBillingSize(row: UsageLog, t: TranslateFn): string {
  const size = row.image_size?.trim() ?? ''
  if (!size) return t('usage.imageSizeNotRecorded')
  if (KNOWN_IMAGE_SIZES.has(size)) return size
  return `${t('usage.imageSizeLegacyUnstandardized')}: ${size}`
}

export function formatImageInputSize(row: UsageLog, t: TranslateFn): string {
  return row.image_input_size?.trim() || t('usage.imageSizeUnknown')
}

export function formatImageOutputSize(row: UsageLog, t: TranslateFn): string {
  return row.image_output_size?.trim() || t('usage.imageSizeUnknown')
}

export function formatImageSizeSource(row: UsageLog, t: TranslateFn): string {
  const source = row.image_size_source?.trim().toLowerCase() ?? ''
  if (KNOWN_IMAGE_SOURCES.has(source)) {
    return t(`usage.imageSizeSource${source.charAt(0).toUpperCase()}${source.slice(1)}`)
  }
  if (row.image_size?.trim()) return t('usage.imageSizeSourceLegacy')
  return t('usage.imageSizeSourceMissing')
}

export function formatImageSizeBreakdown(row: UsageLog): string {
  const breakdown = row.image_size_breakdown
  if (!breakdown || Object.keys(breakdown).length === 0) return ''
  return ['1K', '2K', '4K', '8K']
    .filter((tier) => (breakdown[tier] ?? 0) > 0)
    .map((tier) => `${tier} x ${breakdown[tier]}`)
    .join(', ')
}

export function formatReasoningEffort(effort: string | null | undefined): string {
  const raw = (effort ?? '').toString().trim()
  if (!raw) return '-'
  const normalized = raw.toLowerCase().replace(/[-_\s]/g, '')
  switch (normalized) {
    case 'low':
      return 'Low'
    case 'medium':
      return 'Medium'
    case 'high':
      return 'High'
    case 'xhigh':
    case 'extrahigh':
      return 'XHigh'
    case 'max':
      return 'Max'
    case 'persistent':
      return 'Persistent'
    case 'none':
    case 'minimal':
      return '-'
    default:
      return raw.length > 1 ? raw[0].toUpperCase() + raw.slice(1) : raw.toUpperCase()
  }
}

export function formatCacheTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}K`
  return tokens.toLocaleString()
}

export function formatMultiplier(val: number): string {
  if (!Number.isFinite(val)) return '1.00'
  if (val < 0.0001 && val > 0) return val.toPrecision(2)
  return val.toFixed(4).replace(/(\.\d{2}\d*?)0+$/, '$1')
}

export function formatMoneyFixed(value: number | null | undefined, digits: number): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `$${value.toFixed(digits)}`
}

export function formatTokenPricePerMillion(
  cost: number | null | undefined,
  tokens: number | null | undefined,
): string {
  if (
    typeof cost !== 'number' ||
    !Number.isFinite(cost) ||
    typeof tokens !== 'number' ||
    !Number.isFinite(tokens) ||
    tokens <= 0
  ) {
    return '-'
  }
  return `$${((cost / tokens) * 1_000_000).toFixed(4)}`
}

export function getUsageServiceTierLabel(
  serviceTier: string | null | undefined,
  t: TranslateFn,
): string {
  const val = serviceTier?.trim().toLowerCase()
  if (!val) return t('usage.tierUnrecorded')
  if (val === 'fast' || val === 'priority') return t('usage.serviceTierPriority')
  if (val === 'ultrafast') return t('usage.serviceTierUltrafast')
  if (val === 'flex') return t('usage.serviceTierFlex')
  if (val === 'default' || val === 'standard') return t('usage.serviceTierStandard')
  return val
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean' || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function cacheHitRate(input: unknown, creation: unknown, read: unknown): number | null {
  const parts = [input, creation, read].map(finiteNumber)
  if (parts.some((v) => v === null || v < 0)) return null
  const [i, c, r] = parts as number[]
  const denom = i + c + r
  return denom > 0 ? (r / denom) * 100 : null
}

export function formatCacheHitRate(input: unknown, creation: unknown, read: unknown): string {
  const rate = cacheHitRate(input, creation, read)
  return rate === null ? '—' : `${rate.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
}

export function cacheHitRateCalculation(input: unknown, creation: unknown, read: unknown): string {
  const exact = (value: unknown) => {
    const num = finiteNumber(value)
    return num === null || num < 0
      ? '—'
      : num.toLocaleString('en-US', { maximumFractionDigits: 0 })
  }
  return `${exact(read)} ÷ (${exact(input)} + ${exact(creation)} + ${exact(read)}) × 100%`
}

export type LatencySeverity = 'good' | 'warn' | 'slow' | 'critical'

export function firstTokenSeverity(ms: number): LatencySeverity {
  if (ms >= 60_000) return 'critical'
  if (ms >= 30_000) return 'slow'
  if (ms >= 10_000) return 'warn'
  return 'good'
}

export function durationSeverity(ms: number): LatencySeverity {
  if (ms >= 300_000) return 'critical'
  if (ms >= 180_000) return 'slow'
  if (ms >= 60_000) return 'warn'
  return 'good'
}

export function hasFirstTokenMetric(row: UsageLog): boolean {
  return row.first_token_ms != null || resolveUsageRequestType(row) !== 'sync'
}

export function formatDurationShort(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '-'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)}s`
  const totalSec = Math.round(ms / 1000)
  if (totalSec < 3600) return `${Math.floor(totalSec / 60)}m ${totalSec % 60}s`
  return `${Math.floor(totalSec / 3600)}h ${Math.floor((totalSec % 3600) / 60)}m`
}

export function exactDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  return `${Math.round(ms).toLocaleString()} ms · ${(ms / 1000).toFixed(3)} s`
}

export function formatUsageOutputRate(
  row: Pick<
    UsageLog,
    'output_tokens' | 'duration_ms' | 'image_count' | 'image_output_tokens' | 'billing_mode' | 'request_type'
  >,
): string {
  const outputTokens = row.output_tokens
  const durationMs = row.duration_ms
  if (
    (row.image_count ?? 0) > 0 ||
    (row.image_output_tokens ?? 0) > 0 ||
    row.billing_mode === 'image' ||
    (row.request_type && !['sync', 'stream', 'ws_v2', 'cyber'].includes(row.request_type)) ||
    !Number.isFinite(outputTokens) ||
    outputTokens <= 0 ||
    durationMs == null ||
    !Number.isFinite(durationMs) ||
    durationMs <= 0
  ) {
    return '—'
  }
  return `${((outputTokens * 1000) / durationMs).toFixed(1)} tok/s`
}

export function formatUsageDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
