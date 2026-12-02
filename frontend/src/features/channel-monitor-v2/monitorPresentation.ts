import type { HealthState, MonitorCoverage, MonitorHealth, MonitorMatrixBucket, MonitorMetric } from '@/api/channelMonitorV2'

const severity: Record<HealthState, number> = { unknown: 0, healthy: 1, warning: 2, critical: 3 }

/** Use the API's threshold states; a blended score must not hide a failing signal. */
export function monitorStatus(health?: MonitorHealth | HealthState, unavailable = false, metrics?: Pick<MonitorMetric, 'ttft'>): HealthState {
  if (unavailable) return 'critical'
  if (!health) return 'unknown'
  if (typeof health === 'string') return health in severity ? health : 'unknown'
  // Match v0.2.4 TTFT display semantics, including redacted sample counts. A missing
  // p50 is not evidence of slow first tokens; retain all other observed failures.
  const ttft = metrics !== undefined && metrics.ttft?.p50_ms == null ? 'unknown' : health.ttft
  const states = [health.overall, health.error_rate, ttft].filter((state): state is HealthState => state in severity)
  if (states.some(state => state !== 'unknown')) {
    return states.reduce((worst, state) => severity[state] > severity[worst] ? state : worst, 'unknown')
  }
  // Older payloads may carry a score without coarse labels. Match backend scoreBand.
  const score = health.score
  if (score == null || !Number.isFinite(score)) return 'unknown'
  return score >= 80 ? 'healthy' : score >= 50 ? 'warning' : 'critical'
}

/** User metrics redact volume to zero, so request_count alone cannot mean no data. */
export function monitorHasObservations(metrics: MonitorMetric, health?: MonitorHealth): boolean {
  return (Number.isFinite(metrics.request_count) && metrics.request_count > 0) ||
    (Number.isFinite(metrics.error_rate) && metrics.error_rate > 0) ||
    (Number.isFinite(metrics.success_rate) && (metrics.success_rate ?? 0) > 0) ||
    Number.isFinite(metrics.ttft?.avg_ms) || Number.isFinite(metrics.ttft?.p50_ms) ||
    Number.isFinite(metrics.duration?.avg_ms) || Number.isFinite(metrics.duration?.p50_ms) ||
    monitorStatus(health, false, metrics) !== 'unknown'
}

/** Health ignores configured categories; actual success must use the separate API rate. */
export function monitorSuccessRate(metrics: MonitorMetric, health?: MonitorHealth): number | null {
  return monitorObservedSuccessRate(metrics, health)
}

/** Historical outcomes are separate from health, which excludes configured errors. */
export function monitorObservedSuccessRate(metrics?: MonitorMetric, health?: MonitorHealth): number | null {
  if (!metrics || !monitorHasObservations(metrics, health)) return null
  if (metrics.success_rate != null) {
    return Number.isFinite(metrics.success_rate) && metrics.success_rate >= 0 && metrics.success_rate <= 1
      ? metrics.success_rate : null
  }
  if (Number.isFinite(metrics.request_count) && metrics.request_count > 0 && Number.isFinite(metrics.success_requests) &&
      metrics.success_requests >= 0 && metrics.success_requests <= metrics.request_count) {
    return metrics.success_requests / metrics.request_count
  }
  // Redacted/older payloads cannot reconstruct actual successes from filtered error_rate.
  return null
}

/**
 * Success after applying the monitor's configured error-category exclusions.
 *
 * `success_rate` is the all-request rate, while `error_rate` is adjusted by
 * the monitor's ignored-error categories. Both use the same original request
 * denominator, so their ratio removes the configured categories from the sample
 * instead of counting them as successes. Operators may exclude any supported
 * category: this is not a channel/execution success rate or live availability.
 */
export function monitorFilteredSuccessRate(metrics?: MonitorMetric, health?: MonitorHealth): number | null {
  const observed = monitorObservedSuccessRate(metrics, health)
  if (observed == null || !metrics) return null
  const filteredError = metrics?.error_rate
  if (filteredError == null || !Number.isFinite(filteredError) || filteredError < 0 || filteredError > 1) return null
  // Visible counts can detect inconsistent data, but are not required for this
  // rate-based calculation: user/older payloads may redact or omit them entirely.
  if (Number.isInteger(metrics.request_count) && metrics.request_count > 0 &&
      Number.isInteger(metrics.success_requests) && metrics.success_requests >= 0 &&
      (metrics.success_requests > metrics.request_count ||
      Math.abs(metrics.success_requests / metrics.request_count - observed) > 1e-9)) return null
  const denominator = observed + filteredError
  if (denominator <= 0 || denominator > 1 + 1e-9) return null
  const rate = observed / denominator
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : null
}

export function monitorOutcomeThresholds(thresholds?: Partial<NonNullable<MonitorHealth['thresholds']>>) {
  const warningRate = thresholds?.warning_error_rate
  const criticalRate = thresholds?.critical_error_rate
  const warning = warningRate != null && Number.isFinite(warningRate) && warningRate > 0 && warningRate <= 1 ? warningRate : 0.05
  const critical = criticalRate != null && Number.isFinite(criticalRate) && criticalRate >= warning && criticalRate <= 1 ? criticalRate : Math.max(warning, 0.2)
  return { warning, critical }
}

/** Color the same configured-filter outcome as the card; latency/cache do not affect it. */
export function monitorOutcomeStatus(metrics?: MonitorMetric, health?: MonitorHealth, thresholds: Partial<NonNullable<MonitorHealth['thresholds']>> | undefined = health?.thresholds): HealthState {
  const rate = monitorFilteredSuccessRate(metrics, health)
  if (rate == null) return 'unknown'
  const { warning, critical } = monitorOutcomeThresholds(thresholds)
  // Compare success directly to avoid floating-point errors at e.g. 95%.
  return rate <= 1 - critical ? 'critical' : rate <= 1 - warning ? 'warning' : 'healthy'
}

export function monitorDataIsStale(coverage?: MonitorCoverage | null, refreshSeconds = 300, now = Date.now()): boolean {
  if (!coverage) return false
  const dataThrough = Date.parse(coverage.data_through)
  const computedAt = Date.parse(coverage.computed_at)
  const lags = [coverage.aggregation_lag_seconds, (computedAt - dataThrough) / 1000, (now - dataThrough) / 1000]
  return lags.some(lag => Number.isFinite(lag) && lag > Math.max(120, refreshSeconds * 3))
}

export function monitorBarHeight(state: HealthState): string {
  return `${({ healthy: 100, warning: 65, critical: 35, unknown: 15 } as const)[state]}%`
}

/** Stable across polling responses with unchanged observations, independent of computed_at. */
export function monitorTimelineKey(buckets: MonitorMatrixBucket[], thresholds?: Partial<NonNullable<MonitorHealth['thresholds']>>): string {
  return JSON.stringify(buckets.map(bucket => [
    bucket.bucket_start, monitorObservedSuccessRate(bucket.metrics, bucket.health),
    bucket.metrics.error_rate, monitorFilteredSuccessRate(bucket.metrics, bucket.health),
    monitorOutcomeThresholds(thresholds || bucket.health.thresholds),
  ]))
}
