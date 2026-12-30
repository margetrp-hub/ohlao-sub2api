export type MonitorRange = '90m' | '24h' | '7d' | '30d'
export type HealthState = 'unknown' | 'healthy' | 'warning' | 'critical'
export type MonitorMatrixGroupBy =
  | 'platform'
  | 'platform_group'
  | 'platform_model'
  | 'platform_group_model'
export type MonitorApiMode = 'admin' | 'user' | 'public'

export interface MonitorFilter {
  range: MonitorRange
  platforms: string[]
  groupIds: number[]
  models: string[]
}

export interface LatencyMetric {
  sample_count: number
  p50_ms: number | null
  p90_ms?: number | null
  p95_ms: number | null
  avg_ms: number | null
}

export interface MonitorMetric {
  success_requests: number
  error_requests: number
  request_count: number
  token_count: number
  rpm: number
  tpm: number
  error_rate: number
  success_rate?: number
  cache_rate: number
  cache_rate_numerator: number
  cache_rate_denominator: number
  ttft: LatencyMetric
  duration: LatencyMetric
  upstream_affected_requests?: number
  upstream_attempt_count?: number
}

export interface MonitorHealth {
  overall: HealthState
  error_rate: HealthState
  ttft: HealthState
  cache?: HealthState
  score?: number | null
  minimum_sample: number
  thresholds?: {
    minimum_sample?: number
    warning_error_rate: number
    critical_error_rate: number
    target_ttft_ms: number
    warning_ttft_ms: number
    critical_ttft_ms: number
    warning_cache_rate?: number
    critical_cache_rate?: number
    error_weight: number
    ttft_weight: number
    cache_weight?: number
  }
}

export interface MonitorBootstrap {
  active: boolean
  progress_percent: number
  covered_from?: string
  target_start?: string
}

export interface MonitorCoverage {
  requested_start: string
  requested_end?: string
  coverage_start: string
  data_through: string
  computed_at: string
  aggregation_lag_seconds: number
  coverage_complete: boolean
  bucket_seconds: number
  bootstrap?: MonitorBootstrap | null
}

export interface MonitorConfig {
  version: number
  enabled: boolean
  refresh_interval_seconds: 60 | 300
}

export interface MonitorSnapshot {
  config: MonitorConfig
  coverage: MonitorCoverage
  metrics: MonitorMetric
  health: MonitorHealth
  trend: Array<{ bucket_start: string; metrics: MonitorMetric; health: MonitorHealth }>
}

export interface MonitorMatrixBucket {
  bucket_start: string
  metrics: MonitorMetric
  health: MonitorHealth
}

export interface MonitorMatrixRow {
  platform: string
  group_id?: number
  group_name?: string
  model?: string
  metrics: MonitorMetric
  health: MonitorHealth
  buckets: MonitorMatrixBucket[]
  idle_bucket_starts?: string[]
}

export interface MonitorMatrixResponse {
  coverage: MonitorCoverage
  group_by: MonitorMatrixGroupBy
  items: MonitorMatrixRow[]
}

export interface MonitorDimensions {
  platforms: Array<{ value: string; label: string; request_count: number }>
  groups: Array<{ id: number; name: string; platform?: string; request_count: number }>
  models: Array<{ value: string; label: string; platform?: string; request_count: number }>
}

export interface PublicMonitorGroup {
  id: number
  name: string
  platform: string
  rate_multiplier: number
}

export interface PublicTelemetryProviderRadar {
  provider: string
  display_name: string
  official_status: string
  official_description: string
  official_page_url: string
  official_checked_at: string
  local_status: string
  local_success_rate: number
  avg_ttft_ms: number
  avg_tps: number
  cache_hit_rate: number
  blame_verdict: string
  weather_code: string
  weather_summary: string
  weather_advice: string
}

export interface PublicTelemetryVerification {
  model_match_rate: number
  cache_hit_rate: number
  ultrafast_rate: number
  stream_complete_rate: number
  avg_ttft_ms: number
  avg_tps: number
  verified: boolean
}

export interface PublicTelemetryOverview {
  generated_at: string
  success_rate?: number
  health_state: 'healthy' | 'degraded' | 'outage'
  window_minutes: number
  providers: PublicTelemetryProviderRadar[]
  verification: Record<string, PublicTelemetryVerification>
  group_verification: Record<string, PublicTelemetryVerification>
}

export interface SpeedProbeResult {
  rounds: number[]
  avgMs: number
  minMs: number
  maxMs: number
  tier: 'godspeed' | 'steady' | 'slow'
}
