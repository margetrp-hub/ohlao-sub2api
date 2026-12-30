import type {
  HealthState,
  MonitorCoverage,
  MonitorHealth,
  MonitorMatrixRow,
  MonitorMetric,
} from '@/api/contracts/monitor'

const severity: Record<HealthState, number> = { unknown: 0, healthy: 1, warning: 2, critical: 3 }

export function monitorStatus(
  health?: MonitorHealth | HealthState,
  unavailable = false,
  metrics?: Pick<MonitorMetric, 'ttft'>,
): HealthState {
  if (unavailable) return 'critical'
  if (!health) return 'unknown'
  if (typeof health === 'string') return health in severity ? health : 'unknown'
  const ttft = metrics !== undefined && metrics.ttft?.p50_ms == null ? 'unknown' : health.ttft
  const states = [health.overall, health.error_rate, ttft].filter(
    (state): state is HealthState => state in severity,
  )
  if (states.some((state) => state !== 'unknown')) {
    return states.reduce(
      (worst, state) => (severity[state] > severity[worst] ? state : worst),
      'unknown',
    )
  }
  const score = health.score
  if (score == null || !Number.isFinite(score)) return 'unknown'
  return score >= 80 ? 'healthy' : score >= 50 ? 'warning' : 'critical'
}

export function monitorHasObservations(metrics: MonitorMetric, health?: MonitorHealth): boolean {
  return (
    (Number.isFinite(metrics.request_count) && metrics.request_count > 0) ||
    (Number.isFinite(metrics.error_rate) && metrics.error_rate > 0) ||
    (Number.isFinite(metrics.success_rate) && (metrics.success_rate ?? 0) > 0) ||
    Number.isFinite(metrics.ttft?.avg_ms) ||
    Number.isFinite(metrics.ttft?.p50_ms) ||
    Number.isFinite(metrics.duration?.avg_ms) ||
    Number.isFinite(metrics.duration?.p50_ms) ||
    monitorStatus(health, false, metrics) !== 'unknown'
  )
}

export function monitorObservedSuccessRate(
  metrics?: MonitorMetric,
  health?: MonitorHealth,
): number | null {
  if (!metrics || !monitorHasObservations(metrics, health)) return null
  if (metrics.success_rate != null) {
    return Number.isFinite(metrics.success_rate) &&
      metrics.success_rate >= 0 &&
      metrics.success_rate <= 1
      ? metrics.success_rate
      : null
  }
  if (
    Number.isFinite(metrics.request_count) &&
    metrics.request_count > 0 &&
    Number.isFinite(metrics.success_requests) &&
    metrics.success_requests >= 0 &&
    metrics.success_requests <= metrics.request_count
  ) {
    return metrics.success_requests / metrics.request_count
  }
  return null
}

export function monitorFilteredSuccessRate(
  metrics?: MonitorMetric,
  health?: MonitorHealth,
): number | null {
  const observed = monitorObservedSuccessRate(metrics, health)
  if (observed == null || !metrics) return null
  const filteredError = metrics.error_rate
  if (
    filteredError == null ||
    !Number.isFinite(filteredError) ||
    filteredError < 0 ||
    filteredError > 1
  ) {
    return null
  }
  const denominator = observed + filteredError
  if (denominator <= 0 || denominator > 1 + 1e-9) return null
  const rate = observed / denominator
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : null
}

export function monitorOutcomeThresholds(
  thresholds?: Partial<NonNullable<MonitorHealth['thresholds']>>,
) {
  const warningRate = thresholds?.warning_error_rate
  const criticalRate = thresholds?.critical_error_rate
  const warning =
    warningRate != null && Number.isFinite(warningRate) && warningRate > 0 && warningRate <= 1
      ? warningRate
      : 0.05
  const critical =
    criticalRate != null &&
    Number.isFinite(criticalRate) &&
    criticalRate >= warning &&
    criticalRate <= 1
      ? criticalRate
      : Math.max(warning, 0.2)
  return { warning, critical }
}

export function monitorOutcomeStatus(
  metrics?: MonitorMetric,
  health?: MonitorHealth,
  thresholds: Partial<NonNullable<MonitorHealth['thresholds']>> | undefined = health?.thresholds,
): HealthState {
  const rate = monitorFilteredSuccessRate(metrics, health)
  if (rate == null) return 'unknown'
  const { warning, critical } = monitorOutcomeThresholds(thresholds)
  return rate <= 1 - critical ? 'critical' : rate <= 1 - warning ? 'warning' : 'healthy'
}

export function monitorRowDisplayStatus(
  row: Pick<MonitorMatrixRow, 'metrics' | 'health'>,
  thresholds: Partial<NonNullable<MonitorHealth['thresholds']>> | undefined = row.health?.thresholds,
): HealthState {
  const outcome = monitorOutcomeStatus(row.metrics, row.health, thresholds)
  if (outcome !== 'unknown') return outcome
  const fallback = monitorStatus(row.health, false, row.metrics)
  if (fallback === 'warning' || fallback === 'critical') return fallback
  return 'healthy'
}

export function monitorDataIsStale(
  coverage?: MonitorCoverage | null,
  refreshSeconds = 300,
  now = Date.now(),
): boolean {
  if (!coverage) return false
  const dataThrough = Date.parse(coverage.data_through)
  const computedAt = Date.parse(coverage.computed_at)
  const lags = [
    coverage.aggregation_lag_seconds,
    (computedAt - dataThrough) / 1000,
    (now - dataThrough) / 1000,
  ]
  return lags.some((lag) => Number.isFinite(lag) && lag > Math.max(120, refreshSeconds * 3))
}

export function monitorBarHeight(state: HealthState): string {
  return `${({ healthy: 100, warning: 65, critical: 35, unknown: 15 } as const)[state]}%`
}

export function formatMonitorPercent(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${(value * 100).toFixed(1)}%`
}

export function formatMonitorMs(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  if (value >= 1000) return `${(value / 1000).toFixed(2)}s`
  return `${Math.round(value)}ms`
}

export function formatMonitorTps(tpm: number | null | undefined): string {
  if (tpm == null || !Number.isFinite(tpm) || tpm <= 0) return '—'
  const tps = tpm / 60
  if (tps >= 1000) return `${(tps / 1000).toFixed(1)}k/s`
  return `${tps.toFixed(1)}/s`
}

export function formatObservedCache(
  metrics?: MonitorMetric,
  health?: MonitorHealth,
): string {
  if (!metrics || !monitorHasObservations(metrics, health)) return '—'
  if (metrics.cache_rate_denominator <= 0 && !Number.isFinite(metrics.cache_rate)) return '—'
  if (!Number.isFinite(metrics.cache_rate)) return '—'
  return `${(metrics.cache_rate * 100).toFixed(1)}%`
}
