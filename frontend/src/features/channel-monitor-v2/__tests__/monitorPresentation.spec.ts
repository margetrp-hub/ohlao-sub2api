import { describe, expect, it } from 'vitest'
import type { MonitorHealth, MonitorMatrixBucket, MonitorMetric } from '@/api/channelMonitorV2'
import { monitorBarHeight, monitorDataIsStale, monitorFilteredSuccessRate, monitorHasObservations, monitorOutcomeStatus, monitorStatus, monitorTimelineKey, monitorSuccessRate } from '../monitorPresentation'

const health = (overrides: Partial<MonitorHealth> = {}): MonitorHealth => ({ overall: 'unknown', error_rate: 'unknown', ttft: 'unknown', minimum_sample: 20, ...overrides })
const metrics = { request_count: 0, success_requests: 0, error_rate: 0, ttft: { avg_ms: null, p50_ms: null }, duration: { avg_ms: null, p50_ms: null } } as MonitorMetric

describe('channel status reflects observed health', () => {
  it('shows actual success rate independently of filtered health error rate, including zero', () => {
    expect(monitorSuccessRate({ ...metrics, error_rate: 0.03, success_rate: 0.4 }, health({ overall: 'warning' }))).toBe(0.4)
    expect(monitorSuccessRate({ ...metrics, success_rate: 0 }, health({ overall: 'critical' }))).toBe(0)
    expect(monitorSuccessRate({ ...metrics, success_rate: 0 }, health())).toBeNull()
    expect(monitorSuccessRate({ ...metrics, success_rate: 0.8 }, health())).toBe(0.8)
    expect(monitorSuccessRate({ ...metrics, error_rate: 0.03 }, health({ overall: 'warning' }))).toBeNull()
    expect(monitorSuccessRate(metrics, health())).toBeNull()
  })
  it('does not infer real successes from filtered errors, invalid values, or missing redacted counts', () => {
    expect(monitorSuccessRate({ ...metrics, request_count: 10, success_requests: 2, error_rate: 0 }, health())).toBe(0.2)
    expect(monitorSuccessRate({ ...metrics, request_count: 1, success_requests: 0 }, health())).toBe(0)
    expect(monitorSuccessRate({ ...metrics, success_rate: NaN }, health({ overall: 'healthy' }))).toBeNull()
    expect(monitorSuccessRate({ ...metrics, success_rate: 1.1 }, health({ overall: 'healthy' }))).toBeNull()
    expect(monitorSuccessRate({ ...metrics, success_rate: 0, ttft: { ...metrics.ttft, avg_ms: NaN } }, health())).toBeNull()
    expect(monitorOutcomeStatus({ ...metrics, error_rate: 0 }, health({ score: 100, overall: 'healthy' }))).toBe('unknown')
  })

  it('normalizes the configured-filter denominator instead of treating excluded errors as successes', () => {
    const total = 1089 + 47 + 2399
    const observed = { ...metrics, request_count: total, success_requests: 1089, error_requests: 2446, success_rate: 1089 / total, error_rate: 47 / total }
    expect(monitorSuccessRate(observed)).toBeCloseTo(0.3080622348)
    expect(monitorFilteredSuccessRate(observed)).toBeCloseTo(1089 / (1089 + 47))
    expect(monitorFilteredSuccessRate(observed)).not.toBeCloseTo(1 - observed.error_rate)
    expect(monitorOutcomeStatus(observed)).toBe('healthy')
    const privateObserved = { ...observed, request_count: 0, success_requests: 0, error_requests: 0 }
    expect(monitorFilteredSuccessRate(privateObserved)).toBe(monitorFilteredSuccessRate(observed))
    for (const hidden of [undefined, NaN, -1]) {
      expect(monitorFilteredSuccessRate({ ...observed, request_count: hidden, success_requests: hidden } as MonitorMetric)).toBe(monitorFilteredSuccessRate(observed))
    }
  })

  it('keeps fully excluded samples unknown and retained real failures red', () => {
    const excluded = { ...metrics, request_count: 40, success_requests: 0, error_requests: 40, success_rate: 0, error_rate: 0 }
    expect(monitorFilteredSuccessRate(excluded, health({ overall: 'healthy' }))).toBeNull()
    expect(monitorOutcomeStatus(excluded, health({ overall: 'healthy' }))).toBe('unknown')
    const failure = { ...excluded, error_rate: 1 }
    expect(monitorFilteredSuccessRate(failure)).toBe(0)
    expect(monitorOutcomeStatus(failure)).toBe('critical')
    expect(monitorOutcomeStatus({ ...failure, request_count: 0, success_requests: 0, error_requests: 0 })).toBe('critical')
  })

  it.each([
    { success_rate: 0.8, error_rate: undefined },
    { success_rate: 0.8, error_rate: NaN },
    { success_rate: 0.8, error_rate: Infinity },
    { success_rate: 0.8, error_rate: -0.1 },
    { success_rate: 0.8, error_rate: 1.1 },
    { success_rate: 0.8, error_rate: 0.3 },
    { success_rate: undefined, error_rate: 0.1 },
    { success_rate: NaN, error_rate: 0.1 },
    { success_rate: -0.1, error_rate: 0.1 },
    { success_rate: 1.1, error_rate: 0.1 },
    { success_rate: 0.8, error_rate: 0.1, request_count: 10, success_requests: 2 },
    { success_rate: 0.8, error_rate: 0.1, request_count: 10, success_requests: 11 },
  ])('rejects missing, invalid, or inconsistent filtered-rate inputs: %j', input => {
    const invalid = { ...metrics, ...input } as MonitorMetric
    expect(monitorFilteredSuccessRate(invalid, health({ overall: 'healthy' }))).toBeNull()
    expect(monitorOutcomeStatus(invalid, health({ overall: 'healthy' }))).toBe('unknown')
  })

  it('colors both small and large retained samples independently of cache and latency', () => {
    const configured = { ...health({ overall: 'healthy', error_rate: 'unknown', ttft: 'critical', score: 100 }), thresholds: { warning_error_rate: 0.05, critical_error_rate: 0.1 } } as MonitorHealth
    expect(monitorOutcomeStatus({ ...metrics, request_count: 4, success_requests: 1, success_rate: 0.25, error_rate: 0.75 }, configured)).toBe('critical')
    expect(monitorOutcomeStatus({ ...metrics, request_count: 400, success_requests: 100, success_rate: 0.25, error_rate: 0.75 }, configured)).toBe('critical')
    expect(monitorOutcomeStatus({ ...metrics, success_rate: 1, ttft: { ...metrics.ttft, p50_ms: 40000 } }, configured)).toBe('healthy')
    expect(monitorOutcomeStatus({ ...metrics, success_rate: 0.95, error_rate: 0.05 }, configured)).toBe('warning')
    expect(monitorOutcomeStatus({ ...metrics, success_rate: 0.9, error_rate: 0.1 }, configured)).toBe('critical')
    expect(monitorOutcomeStatus({ ...metrics, success_rate: 0, error_rate: 1 }, configured)).toBe('critical')
    expect(monitorOutcomeStatus({ ...metrics, success_rate: 0 }, health())).toBe('unknown')
  })

  it('marks an HTTP-successful but frozen watermark as delayed without using the future bucket end', () => {
    const now = Date.parse('2026-09-11T00:10:00Z')
    const current = { data_through: '2026-09-11T00:09:00Z', computed_at: '2026-09-11T00:09:30Z', requested_end: '2026-09-12T00:00:00Z', aggregation_lag_seconds: 60 } as import('@/api/channelMonitorV2').MonitorCoverage
    expect(monitorDataIsStale(current, 60, now)).toBe(false)
    expect(monitorDataIsStale({ ...current, aggregation_lag_seconds: 600 }, 60, now)).toBe(true)
    expect(monitorDataIsStale({ ...current, data_through: '2026-09-11T00:00:00Z', aggregation_lag_seconds: NaN }, 60, now)).toBe(true)
    expect(monitorDataIsStale({ ...current, data_through: '2026-09-11T00:00:00Z', computed_at: '2026-09-11T00:01:00Z', aggregation_lag_seconds: 60 }, 60, now)).toBe(true)
  })
  it.each([
    [{ overall: 'healthy', error_rate: 'critical', ttft: 'healthy', score: 90 }, 'critical'],
    [{ overall: 'healthy', error_rate: 'healthy', ttft: 'warning', score: 88 }, 'warning'],
    [{ overall: 'warning', error_rate: 'healthy', ttft: 'healthy', score: 75 }, 'warning'],
    [{ overall: 'healthy', error_rate: 'healthy', ttft: 'healthy', score: 95 }, 'healthy'],
    [{ overall: 'unknown' }, 'unknown'],
  ] as const)('does not let the blended score hide a threshold breach: %j', (input, expected) => {
    expect(monitorStatus(health(input))).toBe(expected)
  })

  it.each([[80, 'healthy'], [79.9, 'warning'], [65, 'warning'], [50, 'warning'], [49.9, 'critical'], [NaN, 'unknown']] as const)('matches backend fallback boundaries at %s', (score, expected) => {
    expect(monitorStatus(health({ score }))).toBe(expected)
  })

  it('keeps real health when user request counts are redacted', () => {
    expect(monitorHasObservations(metrics, health({ score: 94, overall: 'healthy' }))).toBe(true)
    expect(monitorHasObservations(metrics, health())).toBe(false)
    expect(monitorHasObservations({ ...metrics, request_count: 3 }, health())).toBe(true)
  })

  it('ignores only missing TTFT samples, preserving real latency and other failures', () => {
    const missingTtft = health({ overall: 'healthy', error_rate: 'healthy', ttft: 'critical', ttft_score: null })
    expect(monitorStatus(missingTtft, false, metrics)).toBe('healthy')
    expect(monitorStatus({ ...missingTtft, error_rate: 'warning' }, false, metrics)).toBe('warning')
    expect(monitorStatus({ ...missingTtft, overall: 'critical' }, false, metrics)).toBe('critical')
    expect(monitorStatus(missingTtft, true, metrics)).toBe('critical')
    expect(monitorStatus(missingTtft, false, { ttft: { ...metrics.ttft, p50_ms: 40000 } })).toBe('critical')
    expect(monitorSuccessRate(metrics, health({ ttft: 'critical' }))).toBeNull()
  })

  it('only applies current account unavailability to the current card, not historical observations', () => {
    expect(monitorStatus(health({ overall: 'healthy' }), true)).toBe('critical')
    expect(monitorStatus(health({ overall: 'healthy' }))).toBe('healthy')
  })

  it('encodes state in stable height and color with no randomness', () => {
    expect(['healthy', 'warning', 'critical', 'unknown'].map(state => monitorBarHeight(state as Parameters<typeof monitorBarHeight>[0]))).toEqual(['100%', '65%', '35%', '15%'])
  })

  it('replays only when observations change, not when an identical poll returns new objects', () => {
    const buckets = [{ bucket_start: '2026-09-09T00:00:00Z', health: health({ overall: 'healthy' }), metrics: { ...metrics, success_rate: 1 } }] as MonitorMatrixBucket[]
    expect(monitorTimelineKey(buckets)).toBe(monitorTimelineKey(structuredClone(buckets)))
    expect(monitorTimelineKey(buckets)).toBe(monitorTimelineKey([{ ...buckets[0], health: health({ overall: 'critical' }) }]))
    expect(monitorTimelineKey(buckets)).not.toBe(monitorTimelineKey([{ ...buckets[0], metrics: { ...metrics, success_rate: 0.4 } }]))
    expect(monitorTimelineKey(buckets)).not.toBe(monitorTimelineKey([{ ...buckets[0], metrics: { ...metrics, success_rate: 1, error_rate: 0.1 } }]))
    const thresholds = { warning_error_rate: 0.05, critical_error_rate: 0.2 }
    expect(monitorTimelineKey(buckets, thresholds)).toBe(monitorTimelineKey([{ ...buckets[0], health: { ...health(), thresholds: { ...thresholds, critical_error_rate: 0.4 } } as MonitorHealth }], thresholds))
    expect(monitorTimelineKey(buckets, thresholds)).not.toBe(monitorTimelineKey(buckets, { ...thresholds, critical_error_rate: 0.3 }))
  })
})
