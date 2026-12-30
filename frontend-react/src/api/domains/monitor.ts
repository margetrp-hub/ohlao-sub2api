import { apiRequest, extractList } from '../transport'
import { buildApiUrl } from '../url'
import type {
  MonitorApiMode,
  MonitorDimensions,
  MonitorFilter,
  MonitorMatrixGroupBy,
  MonitorMatrixResponse,
  MonitorSnapshot,
  PublicMonitorGroup,
  PublicTelemetryOverview,
  SpeedProbeResult,
} from '../contracts/monitor'

function basePath(mode: MonitorApiMode): string {
  if (mode === 'admin') return '/admin/channel-monitor-v2'
  if (mode === 'public') return '/public/channel-monitor-v2'
  return '/channel-monitor-v2'
}

function buildFilterParams(filter: MonitorFilter, extra?: Record<string, string>) {
  return {
    range: filter.range,
    platform: filter.platforms.length ? filter.platforms : undefined,
    group_id: filter.groupIds.length ? filter.groupIds : undefined,
    model: filter.models.length ? filter.models : undefined,
    ...extra,
  }
}

export const monitorDomain = {
  getDimensions(
    filter: MonitorFilter,
    mode: MonitorApiMode = 'public',
    signal?: AbortSignal,
  ): Promise<MonitorDimensions> {
    return apiRequest<MonitorDimensions>(`${basePath(mode)}/dimensions`, {
      params: buildFilterParams(filter),
      anonymous: mode === 'public',
      signal,
    })
  },
  getSnapshot(
    filter: MonitorFilter,
    mode: MonitorApiMode = 'public',
    signal?: AbortSignal,
  ): Promise<MonitorSnapshot> {
    return apiRequest<MonitorSnapshot>(`${basePath(mode)}/snapshot`, {
      params: buildFilterParams(filter),
      anonymous: mode === 'public',
      signal,
    })
  },
  getMatrix(
    filter: MonitorFilter,
    groupBy: MonitorMatrixGroupBy,
    mode: MonitorApiMode = 'public',
    signal?: AbortSignal,
  ): Promise<MonitorMatrixResponse> {
    return apiRequest<MonitorMatrixResponse>(`${basePath(mode)}/matrix`, {
      params: buildFilterParams(filter, { group_by: groupBy }),
      anonymous: mode === 'public',
      signal,
    })
  },
  async getPublicGroups(signal?: AbortSignal): Promise<PublicMonitorGroup[]> {
    return extractList<PublicMonitorGroup>(
      await apiRequest<unknown>('/public/channel-monitor-v2/groups', {
        anonymous: true,
        signal,
      }),
    )
  },
  getTelemetryOverview(signal?: AbortSignal): Promise<PublicTelemetryOverview> {
    return apiRequest<PublicTelemetryOverview>('/public/telemetry/overview', {
      anonymous: true,
      signal,
    })
  },
  async runSpeedProbe(rounds = 3): Promise<SpeedProbeResult> {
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
      if (!res.ok) throw new Error(`ping status ${res.status}`)
      await res.text()
      samples.push(Math.max(1, Math.round(performance.now() - start)))
    }
    const avgMs = Math.round(samples.reduce((acc, v) => acc + v, 0) / samples.length)
    const minMs = Math.min(...samples)
    const maxMs = Math.max(...samples)
    const tier: SpeedProbeResult['tier'] = avgMs < 150 ? 'godspeed' : avgMs <= 400 ? 'steady' : 'slow'
    return { rounds: samples, avgMs, minMs, maxMs, tier }
  },
}
