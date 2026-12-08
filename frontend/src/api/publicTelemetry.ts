import { apiClient, buildApiUrl } from './client'

export interface PublicTelemetryTick {
  seq: number
  ts: string
  provider: string
  model: string
  total_tokens: number
  output_tokens: number
  ttft_ms: number
  duration_ms: number
  tps: number
  cache_hit: boolean
  ultrafast: boolean
  verified: boolean
}

export interface PublicTelemetryCumulative {
  total_tokens: number
  total_requests: number
  today_tokens: number
  today_requests: number
}

export interface PublicTelemetryProviderRadar {
  provider: string
  display_name: string
  official_status: 'operational' | 'degraded' | 'major_outage' | 'unknown' | string
  official_description: string
  official_page_url: string
  official_checked_at: string
  local_status: 'healthy' | 'degraded' | 'outage' | 'idle' | string
  local_success_rate: number
  avg_ttft_ms: number
  avg_tps: number
  cache_hit_rate: number
  sample_count: number
  error_count: number
  upstream_error_count: number
  blame_verdict:
    | 'both_healthy'
    | 'official_issue_routed'
    | 'official_issue_impacted'
    | 'local_degraded'
    | 'idle'
    | string
  weather_code: 'sunny' | 'breeze' | 'cloudy' | 'storm' | 'calm' | string
  weather_summary: string
  weather_advice: string
}

export interface PublicTelemetryVerification {
  sample_count: number
  checked_count: number
  mismatch_count: number
  model_match_rate: number
  cache_hit_rate: number
  ultrafast_rate: number
  stream_complete_rate: number
  avg_ttft_ms: number
  avg_tps: number
  verified: boolean
}

export interface PublicTelemetryGroupLastKnown {
  last_active_at: string
  success_rate: number
  sample_count: number
  avg_ttft_ms: number
  avg_duration_ms: number
  avg_tps: number
  cache_rate: number
  status: 'healthy' | 'warning' | 'critical' | string
}

export interface PublicTelemetryOverview {
  generated_at: string
  health_state: 'healthy' | 'degraded' | 'outage'
  active_pool_count: number
  window_minutes: number
  cumulative: PublicTelemetryCumulative
  providers: PublicTelemetryProviderRadar[]
  verification: Record<string, PublicTelemetryVerification>
  group_verification: Record<string, PublicTelemetryVerification>
  group_last_known?: Record<string, PublicTelemetryGroupLastKnown>
}

export interface SpeedProbeResult {
  rounds: number[]
  avgMs: number
  minMs: number
  maxMs: number
  tier: 'godspeed' | 'steady' | 'slow'
}

export async function getPublicTelemetryOverview(): Promise<PublicTelemetryOverview> {
  const { data } = await apiClient.get<PublicTelemetryOverview>('/public/telemetry/overview')
  return data
}

export function getPublicTelemetryStreamUrl(): string {
  return buildApiUrl('/public/telemetry/stream')
}

export function getMascotAssetUrl(filename: string): string {
  // 主站走 Nginx /ohlao-mascot/ 静态直出 + Cloudflare 边缘缓存（HIT）；分站前端零挂载。
  return `/ohlao-mascot/${encodeURIComponent(filename)}`
}

export async function runSpeedProbe(rounds = 3): Promise<SpeedProbeResult> {
  const url = buildApiUrl('/public/telemetry/ping')
  const samples: number[] = []
  for (let i = 0; i < rounds; i++) {
    const start = performance.now()
    const sep = url.includes('?') ? '&' : '?'
    const res = await fetch(`${url}${sep}_t=${Date.now()}_${i}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'same-origin',
    })
    if (!res.ok) {
      throw new Error(`ping status ${res.status}`)
    }
    await res.text()
    const elapsed = Math.max(1, Math.round(performance.now() - start))
    samples.push(elapsed)
  }
  const avgMs = Math.round(samples.reduce((acc, v) => acc + v, 0) / samples.length)
  const minMs = Math.min(...samples)
  const maxMs = Math.max(...samples)
  const tier: SpeedProbeResult['tier'] = avgMs < 150 ? 'godspeed' : avgMs <= 400 ? 'steady' : 'slow'
  return { rounds: samples, avgMs, minMs, maxMs, tier }
}
