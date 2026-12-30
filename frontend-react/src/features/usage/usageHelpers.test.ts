import { describe, expect, it } from 'vitest'
import type { UsageLog } from '@/api/contracts/usage'
import { isPrivateIp } from '@/lib/ipGeoLookup'
import {
  cacheHitRateCalculation,
  durationSeverity,
  exactDuration,
  firstTokenSeverity,
  formatCacheHitRate,
  formatCacheTokens,
  formatDurationShort,
  formatMultiplier,
  formatReasoningEffort,
  formatUsageDateTime,
  formatUsageOutputRate,
  getBillingModeLabel,
  getDisplayBillingMode,
  getRequestTypeLabel,
  hasFirstTokenMetric,
} from './usageHelpers'

const zhDict: Record<string, string> = {
  'usage.sync': '同步',
  'usage.stream': '流式',
  'usage.ws': 'WS',
  'usage.live': 'Live',
  'usage.cyber': '安全策略',
  'usage.unknown': '未知',
  'admin.usage.billingModeToken': '按量',
  'admin.usage.billingModePerRequest': '按次',
  'admin.usage.billingModeImage': '图片',
  'admin.usage.billingModeVideo': '视频',
}

const t = (key: string) => zhDict[key] ?? key

function makeRow(overrides: Partial<UsageLog> = {}): UsageLog {
  return {
    id: 1,
    model: 'grok-4.6',
    input_tokens: 100,
    output_tokens: 41,
    cache_creation_tokens: 0,
    cache_read_tokens: 1200,
    total_cost: 0.000177,
    actual_cost: 0.000177,
    rate_multiplier: 1,
    duration_ms: 1299,
    first_token_ms: null,
    stream: false,
    request_type: 'sync',
    billing_mode: 'token',
    created_at: '2026-12-29T15:51:18Z',
    ...overrides,
  }
}

describe('usageHelpers (Vue 1:1 parity)', () => {
  it('localizes request type badges instead of raw English Sync/Stream', () => {
    expect(getRequestTypeLabel(makeRow({ request_type: 'sync', stream: false }), t)).toBe('同步')
    expect(getRequestTypeLabel(makeRow({ request_type: 'stream', stream: true }), t)).toBe('流式')
    expect(getRequestTypeLabel(makeRow({ request_type: 'ws_v2' }), t)).toBe('WS')
    expect(getRequestTypeLabel(makeRow({ request_type: 'live' }), t)).toBe('Live')
    expect(getRequestTypeLabel(makeRow({ request_type: null, stream: false }), t)).toBe('同步')
  })

  it('resolves billing mode labels cleanly', () => {
    expect(getBillingModeLabel(getDisplayBillingMode(makeRow({ billing_mode: 'token' })), t)).toBe('按量')
    expect(getBillingModeLabel(getDisplayBillingMode(makeRow({ billing_mode: 'per_request' })), t)).toBe('按次')
    expect(getBillingModeLabel(getDisplayBillingMode(makeRow({ billing_mode: null, image_count: 2 })), t)).toBe('图片')
    expect(getBillingModeLabel(getDisplayBillingMode(makeRow({ billing_mode: 'video' })), t)).toBe('视频')
  })

  it('matches Vue cache hit rate, exact duration, and output TPS formulas', () => {
    const syncRow = makeRow({ input_tokens: 100, output_tokens: 41, cache_read_tokens: 1200, duration_ms: 1299 })
    expect(formatCacheTokens(1200)).toBe('1.2K')
    expect(formatCacheHitRate(100, 0, 1200)).toBe('92.3%')
    expect(cacheHitRateCalculation(100, 0, 1200)).toBe('1,200 ÷ (100 + 0 + 1,200) × 100%')
    expect(formatDurationShort(1299)).toBe('1.30s')
    expect(formatDurationShort(855)).toBe('855ms')
    expect(exactDuration(1299)).toBe('1,299 ms · 1.299 s')
    expect(formatUsageOutputRate(syncRow)).toBe('31.6 tok/s')
    expect(hasFirstTokenMetric(syncRow)).toBe(false)

    const streamRow = makeRow({
      request_type: 'stream',
      stream: true,
      first_token_ms: 2470,
      duration_ms: 16380,
      output_tokens: 900,
    })
    expect(hasFirstTokenMetric(streamRow)).toBe(true)
    expect(formatDurationShort(streamRow.first_token_ms)).toBe('2.47s')
    expect(formatDurationShort(streamRow.duration_ms)).toBe('16.38s')
    expect(formatUsageOutputRate(streamRow)).toBe('54.9 tok/s')
  })

  it('classifies latency severities and formats reasoning effort / multiplier / private IPs', () => {
    expect(firstTokenSeverity(2470)).toBe('good')
    expect(firstTokenSeverity(12000)).toBe('warn')
    expect(firstTokenSeverity(35000)).toBe('slow')
    expect(firstTokenSeverity(65000)).toBe('critical')
    expect(durationSeverity(16380)).toBe('good')
    expect(durationSeverity(65000)).toBe('warn')
    expect(durationSeverity(200000)).toBe('slow')
    expect(durationSeverity(320000)).toBe('critical')
    expect(formatReasoningEffort('xhigh')).toBe('XHigh')
    expect(formatReasoningEffort('minimal')).toBe('-')
    expect(formatMultiplier(1)).toBe('1.00')
    expect(formatMultiplier(0.035)).toBe('0.035')
    expect(isPrivateIp('192.168.1.1')).toBe(true)
    expect(isPrivateIp('168.110.17.212')).toBe(false)
    expect(formatUsageDateTime('2026-12-29T15:51:18Z')).toMatch(/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/)
  })
})
