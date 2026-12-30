/**
 * /monitor (and /monitor/cards) — 1:1 visual & interactive port of Vue
 * ChannelStatusView.vue + ChannelStatusCardsView.vue + ChannelStatusV2View.vue.
 * Uses PublicSiteLayout for guests and PearlWorkspaceShell for signed-in users.
 */
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Activity, ChevronDown, LayoutGrid, RefreshCw, Table2, Zap } from 'lucide-react'
import { PublicSiteLayout } from '@/app/PublicSiteLayout'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PlatformIcon } from '@/components/PlatformIcon'
import { PearlSelect } from '@/components/PearlSelect'
import { ModelHubTabs } from '@/components/WorkspaceHubTabs'
import { monitorDomain } from '@/api/domains/monitor'
import type {
  HealthState,
  MonitorApiMode,
  MonitorFilter,
  MonitorMatrixBucket,
  MonitorMatrixGroupBy,
  MonitorMatrixRow,
  MonitorRange,
  SpeedProbeResult,
} from '@/api/contracts/monitor'
import { useAuthStore } from '@/stores/auth'
import {
  formatMonitorMs,
  formatMonitorPercent,
  formatMonitorTps,
  formatObservedCache,
  monitorBarHeight,
  monitorDataIsStale,
  monitorFilteredSuccessRate,
  monitorHasObservations,
  monitorObservedSuccessRate,
  monitorOutcomeStatus,
  monitorOutcomeThresholds,
  monitorRowDisplayStatus,
} from '@/lib/monitorPresentation'
import { platformLabel } from '@/lib/platforms'

const RANGES: readonly MonitorRange[] = ['90m', '24h', '7d', '30d']
const GROUP_BYS: readonly MonitorMatrixGroupBy[] = [
  'platform',
  'platform_group',
  'platform_model',
  'platform_group_model',
]
const PLATFORM_ORDER = [
  'openai',
  'anthropic',
  'gemini',
  'grok',
  'deepseek',
  'kimi',
  'zhipu',
  'minimax',
]

function Sparkline({
  buckets,
  mode,
  idleLabel,
}: {
  buckets: MonitorMatrixBucket[]
  mode: 'ttft' | 'tps'
  idleLabel: string
}) {
  const values = buckets
    .map((b) => (mode === 'ttft' ? b.metrics.ttft.avg_ms ?? b.metrics.ttft.p50_ms : b.metrics.tpm / 60))
    .filter((v): v is number => v != null && Number.isFinite(v) && v > 0)
  if (values.length < 2) {
    return (
      <div className="monitor-idle-band" style={{ fontSize: 'var(--fs-xs)' }}>
        {idleLabel}
      </div>
    )
  }
  const max = Math.max(...values, 1)
  const w = 240
  const h = 28
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w
      const y = h - Math.max(2, (v / max) * (h - 4))
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const color = mode === 'ttft' ? '#3b82f6' : '#16a34a'
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 28, overflow: 'visible' }}>
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  )
}

function blameVerdictShort(verdict: string, isZh: boolean): string {
  if (!isZh) {
    switch (verdict) {
      case 'official_issue_routed': return 'Auto-routed'
      case 'official_issue_impacted': return 'Vendor issue'
      case 'local_degraded': return 'Tuning'
      case 'idle': return 'Standby'
      default: return 'Dual Green'
    }
  }
  switch (verdict) {
    case 'official_issue_routed': return '非本站故障'
    case 'official_issue_impacted': return '官方波及'
    case 'local_degraded': return '调度中'
    case 'idle': return '热备'
    default: return '双轨全绿'
  }
}

function officialStatusShort(status: string, isZh: boolean): string {
  if (!isZh) {
    switch (status) {
      case 'operational': return 'OK'
      case 'degraded': return 'Degraded'
      case 'major_outage': return 'Outage'
      default: return 'Sync'
    }
  }
  switch (status) {
    case 'operational': return '正常'
    case 'degraded': return '波动'
    case 'major_outage': return '故障'
    default: return '同步中'
  }
}

function localStatusShort(status: string, isZh: boolean): string {
  if (!isZh) {
    switch (status) {
      case 'healthy': return 'Healthy'
      case 'degraded': return 'Tuning'
      case 'outage': return 'Failover'
      default: return 'Standby'
    }
  }
  switch (status) {
    case 'healthy': return '全绿'
    case 'degraded': return '调优'
    case 'outage': return '切池'
    default: return '待命'
  }
}

function buildTimelineSlots(
  buckets: MonitorMatrixBucket[],
  coverage: { requested_start?: string; requested_end?: string; bucket_seconds?: number } | null,
  idleBucketStarts?: string[],
): Array<{ key: string; bucket?: MonitorMatrixBucket; isIdle: boolean }> {
  const byStart = new Map(buckets.map((b) => [new Date(b.bucket_start).getTime(), b]))
  const idleSet = new Set(
    (idleBucketStarts ?? []).map((s) => Date.parse(s)).filter((ts) => Number.isFinite(ts)),
  )
  const bucketMs = Math.max(60_000, (coverage?.bucket_seconds || 300) * 1000)
  const reqStart = coverage?.requested_start ? new Date(coverage.requested_start).getTime() : NaN
  const reqEnd = coverage?.requested_end ? new Date(coverage.requested_end).getTime() : NaN
  const maxKey = byStart.size > 0 ? Math.max(...byStart.keys()) : NaN
  const end = Number.isFinite(reqEnd) ? reqEnd : Number.isFinite(maxKey) ? maxKey + bucketMs : NaN
  const start = Number.isFinite(reqStart) ? reqStart : Number.isFinite(end) ? end - 18 * bucketMs : NaN
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    return Array.from({ length: 18 }, (_, i) => ({ key: `empty-${i}`, isIdle: true }))
  }
  const slots: Array<{ key: string; bucket?: MonitorMatrixBucket; isIdle: boolean }> = []
  for (let ts = start; ts < end; ts += bucketMs) {
    const bucket = byStart.get(ts)
    slots.push({
      key: new Date(ts).toISOString(),
      bucket,
      isIdle: !bucket && idleSet.has(ts),
    })
  }
  return slots.length > 24 ? slots.slice(-24) : slots
}

export function MonitorPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isAdmin = useAuthStore((s) => s.isAdmin)
  const [searchParams, setSearchParams] = useSearchParams()

  const initialView =
    searchParams.get('view') === 'matrix'
      ? 'matrix'
      : (() => {
          try {
            return localStorage.getItem('channel-monitor-view') === 'matrix' ? 'matrix' : 'cards'
          } catch {
            return 'cards'
          }
        })()

  const [viewMode, setViewMode] = useState<'cards' | 'matrix'>(initialView)
  const [range, setRange] = useState<MonitorRange>(() => {
    const q = searchParams.get('range') as MonitorRange | null
    return q && RANGES.includes(q) ? q : '90m'
  })
  const [selectedPlatform, setSelectedPlatform] = useState(
    () => searchParams.get('platform') || '',
  )
  const [selectedGroupId, setSelectedGroupId] = useState(
    () => searchParams.get('group') || '',
  )
  const [selectedModel, setSelectedModel] = useState(() => searchParams.get('model') || '')
  const [groupBy, setGroupBy] = useState<MonitorMatrixGroupBy>(() => {
    const g = searchParams.get('group_by') as MonitorMatrixGroupBy | null
    return g && GROUP_BYS.includes(g) ? g : 'platform_group'
  })
  const [chartMode, setChartMode] = useState<'bars' | 'ttft' | 'tps'>('bars')
  const [legendOpen, setLegendOpen] = useState(false)
  const [speedProbing, setSpeedProbing] = useState(false)
  const [speedResult, setSpeedResult] = useState<SpeedProbeResult | null>(null)
  const [speedError, setSpeedError] = useState(false)

  useEffect(() => {
    const qv = searchParams.get('view')
    if (qv === 'cards' || qv === 'matrix') {
      setViewMode(qv)
      try {
        localStorage.setItem('channel-monitor-view', qv)
      } catch {
        // ignore
      }
    }
  }, [searchParams])

  const switchView = (next: 'cards' | 'matrix') => {
    setViewMode(next)
    try {
      localStorage.setItem('channel-monitor-view', next)
    } catch {
      // ignore
    }
    const nextParams = new URLSearchParams(searchParams)
    nextParams.set('view', next)
    setSearchParams(nextParams, { replace: true })
  }

  const apiMode: MonitorApiMode = !isAuthenticated ? 'public' : isAdmin ? 'admin' : 'user'
  const showThroughput = isAdmin

  const filter = useMemo<MonitorFilter>(
    () => ({
      range,
      platforms: selectedPlatform ? [selectedPlatform] : [],
      groupIds:
        selectedGroupId && Number.isInteger(Number(selectedGroupId))
          ? [Number(selectedGroupId)]
          : [],
      models: selectedModel ? [selectedModel] : [],
    }),
    [range, selectedPlatform, selectedGroupId, selectedModel],
  )

  const dimensionsQuery = useQuery({
    queryKey: ['monitor', 'dimensions', range, apiMode],
    queryFn: ({ signal }) =>
      monitorDomain.getDimensions({ range, platforms: [], groupIds: [], models: [] }, apiMode, signal),
    retry: false,
  })

  const snapshotQuery = useQuery({
    queryKey: ['monitor', 'snapshot', filter, apiMode],
    queryFn: ({ signal }) => monitorDomain.getSnapshot(filter, apiMode, signal),
    retry: false,
  })

  const matrixQuery = useQuery({
    queryKey: ['monitor', 'matrix', filter, groupBy, apiMode],
    queryFn: ({ signal }) => monitorDomain.getMatrix(filter, groupBy, apiMode, signal),
    retry: false,
  })

  const hasIdleRows = useMemo(
    () =>
      range !== '30d' &&
      (matrixQuery.data?.items ?? []).some((row) => !monitorHasObservations(row.metrics, row.health)),
    [matrixQuery.data?.items, range],
  )

  const fallbackMatrixQuery = useQuery({
    queryKey: ['monitor', 'matrix-last-known', filter.platforms, filter.groupIds, filter.models, groupBy, apiMode],
    queryFn: ({ signal }) =>
      monitorDomain.getMatrix({ ...filter, range: '30d' }, groupBy, apiMode, signal),
    enabled: hasIdleRows,
    staleTime: 300_000,
    retry: false,
  })

  const lastKnownByRowKey = useMemo(() => {
    const map = new Map<string, Pick<MonitorMatrixRow, 'metrics' | 'health'>>()
    for (const item of fallbackMatrixQuery.data?.items ?? []) {
      const key = `${item.platform}|${item.group_id ?? ''}|${item.model ?? ''}`
      // Prefer the latest historical bucket with real observations; fall back to 30d aggregate
      const buckets = item.buckets ?? []
      let chosen: Pick<MonitorMatrixRow, 'metrics' | 'health'> | null = null
      for (let i = buckets.length - 1; i >= 0; i -= 1) {
        const b = buckets[i]
        if (
          monitorHasObservations(b.metrics, b.health) &&
          monitorObservedSuccessRate(b.metrics, b.health) !== null
        ) {
          chosen = { metrics: b.metrics, health: b.health }
          break
        }
      }
      if (!chosen && monitorHasObservations(item.metrics, item.health)) {
        chosen = { metrics: item.metrics, health: item.health }
      }
      if (chosen) map.set(key, chosen)
    }
    return map
  }, [fallbackMatrixQuery.data?.items])

  const resolveDisplaySnapshot = (row: MonitorMatrixRow): Pick<MonitorMatrixRow, 'metrics' | 'health'> => {
    if (monitorHasObservations(row.metrics, row.health)) {
      return { metrics: row.metrics, health: row.health }
    }
    const key = `${row.platform}|${row.group_id ?? ''}|${row.model ?? ''}`
    return lastKnownByRowKey.get(key) ?? { metrics: row.metrics, health: row.health }
  }

  const publicGroupsQuery = useQuery({
    queryKey: ['monitor', 'public-groups'],
    queryFn: ({ signal }) => monitorDomain.getPublicGroups(signal),
    retry: false,
  })

  const telemetryQuery = useQuery({
    queryKey: ['monitor', 'telemetry-overview'],
    queryFn: ({ signal }) => monitorDomain.getTelemetryOverview(signal),
    retry: false,
  })

  const rateByGroupId = useMemo(() => {
    const map = new Map<number, number>()
    const groups = Array.isArray(publicGroupsQuery.data) ? publicGroupsQuery.data : []
    for (const g of groups) {
      map.set(g.id, g.rate_multiplier)
    }
    return map
  }, [publicGroupsQuery.data])

  const snapshot = snapshotQuery.data ?? null
  const matrix = matrixQuery.data ?? null
  const rows = matrix?.items ?? []
  const coverage = matrix?.coverage ?? snapshot?.coverage ?? null
  const outcomeThresholds = monitorOutcomeThresholds(snapshot?.health?.thresholds)
  const dataIsStale = monitorDataIsStale(coverage, snapshot?.config?.refresh_interval_seconds || 300)

  const rawOutcomeOfRow = (row: MonitorMatrixRow): HealthState =>
    monitorOutcomeStatus(row.metrics, row.health, {
      warning_error_rate: outcomeThresholds.warning,
      critical_error_rate: outcomeThresholds.critical,
    })

  const statusOfRow = (row: MonitorMatrixRow): HealthState =>
    monitorRowDisplayStatus(row, {
      warning_error_rate: outcomeThresholds.warning,
      critical_error_rate: outcomeThresholds.critical,
    })

  const slotDisplayStatus = (
    slot: { bucket?: MonitorMatrixBucket; isIdle: boolean },
    rowStatus: HealthState,
  ): HealthState => {
    if (slot.bucket) {
      const outcome = monitorOutcomeStatus(slot.bucket.metrics, slot.bucket.health, {
        warning_error_rate: outcomeThresholds.warning,
        critical_error_rate: outcomeThresholds.critical,
      })
      return outcome === 'unknown' ? 'healthy' : outcome
    }
    if (slot.isIdle || rowStatus === 'healthy') return 'healthy'
    return rowStatus
  }

  const overviewStats = useMemo(() => {
    const counts = { healthy: 0, warning: 0, critical: 0, unknown: 0 }
    for (const row of rows) counts[statusOfRow(row)] += 1
    const total = rows.length
    const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0)
    return {
      total,
      ...counts,
      attention: counts.warning + counts.critical,
      healthyRatio: total > 0 ? `${Math.round((counts.healthy / total) * 100)}%` : '—',
      healthyPct: pct(counts.healthy),
      warningPct: pct(counts.warning),
      criticalPct: pct(counts.critical),
      unknownPct: pct(counts.unknown),
    }
  }, [rows, outcomeThresholds.critical, outcomeThresholds.warning])

  const cardSections = useMemo(() => {
    const byPlatform = new Map<string, MonitorMatrixRow[]>()
    for (const row of rows) {
      const p = (row.platform || 'other').toLowerCase()
      const list = byPlatform.get(p) ?? []
      list.push(row)
      byPlatform.set(p, list)
    }
    return [...byPlatform.entries()]
      .sort(([a], [b]) => {
        const ia = PLATFORM_ORDER.indexOf(a)
        const ib = PLATFORM_ORDER.indexOf(b)
        return (ia >= 0 ? ia : 99) - (ib >= 0 ? ib : 99) || a.localeCompare(b)
      })
      .map(([platform, items]) => ({
        platform,
        label: platformLabel(platform),
        items,
      }))
  }, [rows])

  const handleSpeedProbe = async () => {
    if (speedProbing) return
    setSpeedProbing(true)
    setSpeedError(false)
    try {
      const res = await monitorDomain.runSpeedProbe(3)
      setSpeedResult(res)
    } catch {
      setSpeedError(true)
    } finally {
      setSpeedProbing(false)
    }
  }

  const refreshAll = () => {
    void dimensionsQuery.refetch()
    void snapshotQuery.refetch()
    void matrixQuery.refetch()
    void telemetryQuery.refetch()
  }

  const isLoading = snapshotQuery.isPending || matrixQuery.isPending
  const isRefreshing = snapshotQuery.isFetching || matrixQuery.isFetching
  const loadError = snapshotQuery.isError || matrixQuery.isError
  const hasFilter = Boolean(selectedPlatform || selectedGroupId || selectedModel)

  const rowTitle = (row: MonitorMatrixRow): string => {
    if (row.model && row.group_name) return `${row.group_name} · ${row.model}`
    return row.group_name || row.model || platformLabel(row.platform)
  }

  const toolbarActions = (
    <div className="pearl-service-actions">
      {viewMode === 'cards' ? (
        <>
          <div className="global-chart-switch" role="group" aria-label={isZh ? '图表模式' : 'Chart mode'}>
            <button
              type="button"
              className={`global-chart-btn${chartMode === 'bars' ? ' is-active' : ''}`}
              onClick={() => setChartMode('bars')}
            >
              {isZh ? '柱条' : 'Bars'}
            </button>
            <button
              type="button"
              className={`global-chart-btn${chartMode === 'ttft' ? ' is-active' : ''}`}
              onClick={() => setChartMode('ttft')}
            >
              TTFT
            </button>
            {showThroughput ? (
              <button
                type="button"
                className={`global-chart-btn${chartMode === 'tps' ? ' is-active' : ''}`}
                onClick={() => setChartMode('tps')}
              >
                TPS
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className="speed-probe-btn"
            disabled={speedProbing}
            onClick={() => void handleSpeedProbe()}
          >
            <Zap size={13} aria-hidden="true" />
            <span>
              {speedProbing
                ? isZh
                  ? '测速中…'
                  : 'Testing…'
                : isZh
                  ? '测测我的网速'
                  : 'Ping Speed'}
            </span>
          </button>
        </>
      ) : null}

      <div className="global-chart-switch" role="group" aria-label={isZh ? '监控视图' : 'Monitor view'}>
        <button
          type="button"
          className={`global-chart-btn${viewMode === 'cards' ? ' is-active' : ''}`}
          aria-pressed={viewMode === 'cards'}
          onClick={() => switchView('cards')}
        >
          <LayoutGrid size={12} style={{ display: 'inline', marginRight: 4 }} />
          {isZh ? '卡片' : 'Cards'}
        </button>
        <button
          type="button"
          className={`global-chart-btn${viewMode === 'matrix' ? ' is-active' : ''}`}
          aria-pressed={viewMode === 'matrix'}
          onClick={() => switchView('matrix')}
        >
          <Table2 size={12} style={{ display: 'inline', marginRight: 4 }} />
          {isZh ? '矩阵' : 'Matrix'}
        </button>
      </div>

      <button
        type="button"
        className="btn btn-secondary btn-icon"
        disabled={isRefreshing}
        title={t('common.refresh')}
        aria-label={t('common.refresh')}
        onClick={refreshAll}
      >
        <RefreshCw size={14} />
      </button>
    </div>
  )

  const body = (
    <div className={`channel-status-page${!isAuthenticated ? ' oh-public-monitor' : ''}`}>
      {isAuthenticated ? <ModelHubTabs /> : null}
      {!isAuthenticated ? (
        <div className="guest-monitor-banner">
          <div className="guest-monitor-copy">
            <span className="pearl-live-dot" aria-hidden="true" />
            <span>
              {isZh
                ? '公开分组 · 登录查看专属分组与倍率'
                : 'Public groups · Sign in for private groups and rates.'}
            </span>
          </div>
          <div className="guest-monitor-actions">
            <PlaneLink to="/register" className="btn btn-primary btn-xs">
              {isZh ? '免费注册' : 'Get Started'}
            </PlaneLink>
            <PlaneLink to="/login?redirect=/monitor" className="btn btn-secondary btn-xs">
              {isZh ? '登录控制台' : 'Sign In'}
            </PlaneLink>
          </div>
        </div>
      ) : null}

      <section className="pearl-service-shell">
        <header className="pearl-service-header">
          <div>
            {!isAuthenticated ? (
              <h1 className="pearl-service-title">{t('nav.channelStatus')}</h1>
            ) : null}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              <span className={`pearl-live-dot${loadError || dataIsStale ? ' is-danger' : ''}`} />
              <span>
                {isRefreshing
                  ? t('channelMonitorV2.updating')
                  : coverage?.data_through
                    ? t('channelMonitorV2.updatedTo', {
                        time: new Date(coverage.data_through).toLocaleTimeString(),
                      })
                    : t(isLoading ? 'common.loading' : 'channelMonitorV2.status.unknown')}
              </span>
              {coverage && !coverage.coverage_complete ? (
                <span className="badge badge-warning">{t('channelMonitorV2.partialCoverage')}</span>
              ) : null}
              {dataIsStale ? (
                <span className="badge badge-warning">{t('channelMonitorV2.history.delayed')}</span>
              ) : null}
            </div>
          </div>
          {!isAuthenticated ? toolbarActions : null}
        </header>

        {speedResult || speedError ? (
          <div className="speed-probe-strip">
            {speedResult ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                <span className={`speed-tier-pill tier-${speedResult.tier}`}>
                  {speedResult.tier === 'godspeed'
                    ? isZh
                      ? '极速直连'
                      : 'Godspeed'
                    : speedResult.tier === 'steady'
                      ? isZh
                        ? '稳定流畅'
                        : 'Steady'
                      : isZh
                        ? '延迟偏高'
                        : 'Elevated'}
                </span>
                <span>
                  {isZh ? '平均往返延迟' : 'Avg RTT'} <strong>{speedResult.avgMs}ms</strong>
                </span>
                <span style={{ color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-xs)' }}>
                  {speedResult.rounds.map((r) => `${r}ms`).join(' / ')}
                </span>
              </div>
            ) : (
              <span style={{ color: 'var(--warning)' }}>
                {isZh ? '本次测速暂未成功，请稍后再试' : 'Speed probe failed, please retry shortly'}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setSpeedResult(null)
                setSpeedError(false)
              }}
            >
              ✕
            </button>
          </div>
        ) : null}

        <div className="pearl-service-filters">
          <div className="monitor-range-tabs" role="group" aria-label={t('channelMonitorV2.timeRange')}>
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                className={`monitor-range-tab${range === r ? ' is-active' : ''}`}
                onClick={() => setRange(r)}
              >
                {t(`channelMonitorV2.ranges.${r}`)}
              </button>
            ))}
          </div>

          <PearlSelect
            size="sm"
            value={selectedPlatform}
            ariaLabel={t('channelMonitorV2.filters.platform')}
            options={[
              { value: '', label: isZh ? '全部平台' : 'All platforms' },
              ...(dimensionsQuery.data?.platforms ?? []).map((p) => ({
                value: p.value,
                label: p.label,
              })),
            ]}
            onChange={(val) => setSelectedPlatform(val)}
          />

          <PearlSelect
            size="sm"
            value={selectedGroupId}
            ariaLabel={t('channelMonitorV2.filters.group')}
            options={[
              { value: '', label: isZh ? '全部分组' : 'All groups' },
              ...(dimensionsQuery.data?.groups ?? []).map((g) => ({
                value: String(g.id),
                label: g.name,
              })),
            ]}
            onChange={(val) => setSelectedGroupId(val)}
          />

          <PearlSelect
            size="sm"
            value={selectedModel}
            ariaLabel={t('channelMonitorV2.filters.model')}
            options={[
              { value: '', label: isZh ? '全部模型' : 'All models' },
              ...(dimensionsQuery.data?.models ?? []).map((m) => ({
                value: m.value,
                label: m.label,
              })),
            ]}
            onChange={(val) => setSelectedModel(val)}
          />

          <PearlSelect
            size="sm"
            value={groupBy}
            ariaLabel={t('channelMonitorV2.groupBy.label')}
            options={[
              { value: 'platform', label: t('channelMonitorV2.groupBy.platform') },
              { value: 'platform_group', label: t('channelMonitorV2.groupBy.platformGroup') },
              { value: 'platform_model', label: t('channelMonitorV2.groupBy.platformModel') },
              { value: 'platform_group_model', label: t('channelMonitorV2.groupBy.platformGroupModel') },
            ]}
            onChange={(val) => setGroupBy(val as MonitorMatrixGroupBy)}
          />

          {hasFilter ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSelectedPlatform('')
                setSelectedGroupId('')
                setSelectedModel('')
              }}
            >
              {t('channelMonitorV2.clearFilters')}
            </button>
          ) : null}
        </div>
      </section>

      {rows.length > 0 ? (
        <div className="monitor-overview-ribbon">
          <div className="ribbon-metrics-grid">
            <div className="ribbon-metric-cell">
              <span className="ribbon-metric-label">{isZh ? '观测单元' : 'Tracked Units'}</span>
              <strong className="ribbon-metric-value">{overviewStats.total}</strong>
              <span className="ribbon-metric-sub">
                {cardSections.length} {isZh ? '个平台' : 'platforms'}
              </span>
            </div>
            <div className="ribbon-metric-cell">
              <span className="ribbon-metric-label">
                {t('channelMonitorV2.status.healthy')}
              </span>
              <strong className="ribbon-metric-value monitor-value-healthy">
                {overviewStats.healthy}
              </strong>
              <span className="ribbon-metric-sub">{overviewStats.healthyRatio}</span>
            </div>
            <div className="ribbon-metric-cell">
              <span className="ribbon-metric-label">{isZh ? '波动与异常' : 'Attention'}</span>
              <strong
                className={`ribbon-metric-value${overviewStats.attention > 0 ? ' monitor-value-warning' : ''}`}
              >
                {overviewStats.attention}
              </strong>
              <span className="ribbon-metric-sub">
                {overviewStats.attention > 0
                  ? isZh
                    ? '建议排查'
                    : 'Needs check'
                  : isZh
                    ? '运行平稳'
                    : 'All steady'}
              </span>
            </div>
            <div className="ribbon-metric-cell">
              <span className="ribbon-metric-label">
                {t('channelMonitorV2.metrics.cacheRate')}
              </span>
              <strong className="ribbon-metric-value">
                {formatObservedCache(snapshot?.metrics, snapshot?.health)}
              </strong>
              <span className="ribbon-metric-sub">{t(`channelMonitorV2.ranges.${range}`)}</span>
            </div>
          </div>
          <div className="ribbon-health-bar" aria-hidden="true">
            {overviewStats.healthyPct > 0 ? (
              <span className="health-healthy" style={{ width: `${overviewStats.healthyPct}%` }} />
            ) : null}
            {overviewStats.warningPct > 0 ? (
              <span className="health-warning" style={{ width: `${overviewStats.warningPct}%` }} />
            ) : null}
            {overviewStats.criticalPct > 0 ? (
              <span className="health-critical" style={{ width: `${overviewStats.criticalPct}%` }} />
            ) : null}
            {overviewStats.unknownPct > 0 ? (
              <span className="health-unknown" style={{ width: `${overviewStats.unknownPct}%` }} />
            ) : null}
          </div>
        </div>
      ) : null}

      {(telemetryQuery.data?.providers ?? []).length > 0 ? (
        <section className="pearl-telemetry-panel">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3 style={{ fontSize: 'var(--fs-body)', fontWeight: 650 }}>
              {isZh ? '「甩锅雷达」双轨状态对比' : 'Upstream vs Gateway Radar'}
            </h3>
            <span className="badge badge-gray">
              {isZh ? '每 60s 同步官方状态页' : '60s official sync'}
            </span>
          </div>
          <div className="unified-provider-grid">
            {(telemetryQuery.data?.providers ?? []).map((item) => (
              <div
                key={item.provider}
                className={`telemetry-sub-card verdict-${item.blame_verdict}`}
                title={`${item.official_description || ''}\n${item.weather_summary || ''}`}
              >
                <div className="unified-card-top">
                  <strong>{item.display_name}</strong>
                  <span className={`unified-verdict-chip verdict-${item.blame_verdict}`}>
                    {blameVerdictShort(item.blame_verdict, isZh)}
                  </span>
                </div>
                <div className="unified-dual-strip">
                  <a
                    href={item.official_page_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`unified-track-item official-${item.official_status}`}
                  >
                    <i className="radar-dot" aria-hidden="true" />
                    <span>
                      {isZh ? '官方' : 'Vendor'} · {officialStatusShort(item.official_status, isZh)}
                    </span>
                  </a>
                  <span style={{ color: 'var(--border)' }}>|</span>
                  <span className={`unified-track-item local-${item.local_status}`}>
                    <i className="radar-dot" aria-hidden="true" />
                    <span>
                      {isZh ? '本站' : 'Local'} ·{' '}
                      {item.local_status !== 'idle'
                        ? `${item.local_success_rate.toFixed(1)}%`
                        : localStatusShort(item.local_status, isZh)}
                    </span>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {loadError ? (
        <div className="pearl-account-error-state" role="alert">
          <span>
            {t(
              rows.length > 0
                ? 'channelMonitorV2.refreshFailed'
                : 'channelMonitorV2.refreshFailedEmpty',
            )}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={refreshAll}>
            {t('common.tryAgain')}
          </button>
        </div>
      ) : null}

      {rows.length > 0 ? (
        <div
          className="pearl-account-surface"
          style={{ padding: '10px 14px', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {(['healthy', 'warning', 'critical', ...(overviewStats.unknown > 0 ? (['unknown'] as const) : [])] as const).map((st) => (
                <span key={st} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span
                    className={`health-${st}`}
                    style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block' }}
                  />
                  {st === 'healthy'
                    ? t('channelMonitorV2.status.healthy')
                    : t(`channelMonitorV2.history.status.${st}`)}{' '}
                  <strong style={{ color: 'var(--text)' }}>{overviewStats[st]}</strong>
                </span>
              ))}
            </div>
            <button
              type="button"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                color: 'var(--accent)',
                fontWeight: 550,
              }}
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((v) => !v)}
            >
              <ChevronDown
                size={13}
                style={{ transform: legendOpen ? 'rotate(180deg)' : undefined }}
              />
              {isZh ? '统计口径与可用性说明' : 'Methodology & notice'}
            </button>
          </div>
          {legendOpen ? (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)', lineHeight: 1.6 }}>
              <p>
                {t('channelMonitorV2.history.explanation', {
                  warning: formatMonitorPercent(1 - outcomeThresholds.warning),
                  critical: formatMonitorPercent(1 - outcomeThresholds.critical),
                })}
              </p>
              <p>{t('channelMonitorV2.history.filteredExplanation')}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {isLoading && rows.length === 0 ? (
        <div className="platform-card-grid" role="status" aria-label={t('common.loading')}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="pearl-monitor-card" style={{ padding: 18, gap: 14 }}>
              <div className="pearl-loading-block" style={{ height: 20, width: '55%' }} />
              <div className="pearl-loading-block" style={{ height: 52, width: '100%' }} />
              <div className="pearl-loading-block" style={{ height: 28, width: '100%' }} />
            </div>
          ))}
        </div>
      ) : rows.length === 0 && !loadError ? (
        <div className="channel-state">
          <Activity size={24} style={{ opacity: 0.52 }} aria-hidden="true" />
          <p style={{ margin: 0, fontWeight: 550, color: 'var(--text)' }}>
            {hasFilter
              ? isZh
                ? '当前筛选条件下暂无渠道监控记录'
                : 'No channels match the current filters'
              : isZh
                ? '当前时间窗口暂无渠道观测数据'
                : 'No channel telemetry in this window'}
          </p>
          <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
            {hasFilter
              ? isZh
                ? '可清空筛选条件或切换更长的时间范围查看。'
                : 'Clear filters or select a wider time window.'
              : isZh
                ? '有请求流经网关后，成功率、首字延迟与可用性曲线会自动呈现。'
                : 'Success rate, TTFT, and uptime timelines appear automatically once traffic flows.'}
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            {hasFilter ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSelectedPlatform('')
                  setSelectedGroupId('')
                  setSelectedModel('')
                }}
              >
                {t('channelMonitorV2.clearFilters')}
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary btn-sm" onClick={refreshAll}>
              <RefreshCw size={13} />
              {t('common.refresh')}
            </button>
          </div>
        </div>
      ) : viewMode === 'matrix' ? (
        <div className="pearl-account-surface monitor-matrix-table-wrap">
          <table className="monitor-matrix-table">
            <thead>
              <tr>
                <th>{t('channelMonitorV2.filters.platform')}</th>
                <th>{t('channelMonitorV2.history.filteredSuccessRate')}</th>
                <th>{t('channelMonitorV2.history.allRequestSuccessRate')}</th>
                <th>{t('channelMonitorV2.avgTtft')}</th>
                <th>{t('channelMonitorV2.avgDuration')}</th>
                <th>{t('channelMonitorV2.metrics.cacheRate')}</th>
                <th>{t('channelMonitorV2.history.timeline')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const st = statusOfRow(row)
                const displaySnap = resolveDisplaySnapshot(row)
                const filteredRate = monitorFilteredSuccessRate(displaySnap.metrics, displaySnap.health)
                const slots = buildTimelineSlots(row.buckets, coverage, row.idle_bucket_starts)
                return (
                  <tr key={`${row.platform}-${row.group_id ?? ''}-${row.model ?? ''}-${idx}`}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <PlatformIcon platform={row.platform} size="sm" />
                        <span style={{ fontWeight: 600 }}>{rowTitle(row)}</span>
                      </div>
                    </td>
                    <td>
                      <span
                        className={`monitor-status-badge monitor-status-${st}`}
                      >
                        {filteredRate != null
                          ? formatMonitorPercent(filteredRate)
                          : t('channelMonitorV2.status.healthy')}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatMonitorPercent(monitorObservedSuccessRate(displaySnap.metrics, displaySnap.health))}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatMonitorMs(displaySnap.metrics.ttft.avg_ms ?? displaySnap.metrics.ttft.p50_ms)}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatMonitorMs(displaySnap.metrics.duration.avg_ms ?? displaySnap.metrics.duration.p50_ms)}
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatObservedCache(displaySnap.metrics, displaySnap.health)}
                    </td>
                    <td style={{ minWidth: 180 }}>
                      <div
                        className="timeline-grid"
                        style={{
                          gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))`,
                        }}
                      >
                        {slots.map((slot) => {
                          const bStatus = slotDisplayStatus(slot, st)
                          const timePrefix = slot.bucket
                            ? new Date(slot.bucket.bucket_start).toLocaleString()
                            : slot.key.startsWith('empty-')
                              ? ''
                              : new Date(slot.key).toLocaleString()
                          const statusLabel =
                            slot.bucket || bStatus !== 'healthy'
                              ? t(`channelMonitorV2.history.status.${bStatus}`)
                              : t('channelMonitorV2.history.idle')
                          return (
                            <span
                              key={slot.key}
                              className="timeline-cell"
                              title={timePrefix ? `${timePrefix} · ${statusLabel}` : statusLabel}
                            >
                              <span
                                className={`timeline-bar health-${bStatus}`}
                                style={{ height: monitorBarHeight(bStatus) }}
                              />
                            </span>
                          )
                        })}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {cardSections.map((section) => (
            <section key={section.platform}>
              <header className="platform-section-header">
                <span className="platform-icon-well">
                  <PlatformIcon platform={section.platform} size="md" />
                </span>
                <h2 className="platform-section-title">{section.label}</h2>
                <span className="platform-count-pill">{section.items.length}</span>
                <span className="platform-section-rule" aria-hidden="true" />
              </header>

              <div className="platform-card-grid">
                {section.items.map((row, idx) => {
                  const rawOutcome = rawOutcomeOfRow(row)
                  const st = statusOfRow(row)
                  const isIdleDefault = rawOutcome === 'unknown' && st === 'healthy'
                  const displaySnap = resolveDisplaySnapshot(row)
                  const filteredRate = monitorFilteredSuccessRate(displaySnap.metrics, displaySnap.health)
                  const mult = row.group_id != null ? rateByGroupId.get(row.group_id) : undefined
                  return (
                    <article
                      key={`${row.platform}-${row.group_id ?? ''}-${row.model ?? ''}-${idx}`}
                      className="pearl-monitor-card"
                      data-status={st}
                    >
                      <div className="monitor-card-head">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <h2 title={rowTitle(row)}>{rowTitle(row)}</h2>
                          <div
                            style={{
                              marginTop: 4,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 'var(--fs-sm)',
                              color: 'var(--muted)',
                            }}
                          >
                            <span>{section.label}</span>
                            {mult != null ? (
                              <span className="monitor-multiplier-pill">{mult}x</span>
                            ) : null}
                          </div>
                        </div>
                        <span
                          className={`monitor-status-badge monitor-status-${st}`}
                        >
                          {isIdleDefault
                            ? t('channelMonitorV2.status.healthy')
                            : t(`channelMonitorV2.history.status.${st}`)}
                        </span>
                      </div>

                      <div className="monitor-rate-panel">
                        <div>
                          <p className="monitor-rate-label">
                            {t('channelMonitorV2.history.filteredSuccessRate')}
                          </p>
                          <p className={`monitor-rate-num monitor-value-${filteredRate != null ? st : 'unknown'}`}>
                            {formatMonitorPercent(filteredRate)}
                          </p>
                        </div>
                        <div className="monitor-rate-cell-observed">
                          <p className="monitor-rate-label">
                            {t('channelMonitorV2.history.allRequestSuccessRate')}
                          </p>
                          <p className="monitor-rate-num">
                            {formatMonitorPercent(
                              monitorObservedSuccessRate(displaySnap.metrics, displaySnap.health),
                            )}
                          </p>
                        </div>
                      </div>

                      <div
                        className={`monitor-telemetry-strip${showThroughput ? ' cols-4' : ''}`}
                      >
                        <div>
                          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                            {t('channelMonitorV2.avgTtft')}
                          </p>
                          <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                            {formatMonitorMs(displaySnap.metrics.ttft.avg_ms ?? displaySnap.metrics.ttft.p50_ms)}
                          </p>
                        </div>
                        <div>
                          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                            {t('channelMonitorV2.avgDuration')}
                          </p>
                          <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                            {formatMonitorMs(
                              displaySnap.metrics.duration.avg_ms ?? displaySnap.metrics.duration.p50_ms,
                            )}
                          </p>
                        </div>
                        {showThroughput ? (
                          <div>
                            <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                              {t('channelMonitorV2.metrics.tps')}
                            </p>
                            <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                              {formatMonitorTps(displaySnap.metrics.tpm)}
                            </p>
                          </div>
                        ) : null}
                        <div>
                          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                            {t('channelMonitorV2.metrics.cacheRate')}
                          </p>
                          <p style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
                            {formatObservedCache(displaySnap.metrics, displaySnap.health)}
                          </p>
                        </div>
                      </div>

                      <div className="monitor-timeline-box">
                        {chartMode === 'bars' ? (
                          (() => {
                            const slots = buildTimelineSlots(row.buckets, coverage, row.idle_bucket_starts)
                            return (
                              <div
                                className="timeline-grid"
                                style={{
                                  gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))`,
                                }}
                              >
                                {slots.map((slot) => {
                                  const bStatus = slotDisplayStatus(slot, st)
                                  const timePrefix = slot.bucket
                                    ? new Date(slot.bucket.bucket_start).toLocaleString()
                                    : slot.key.startsWith('empty-')
                                      ? ''
                                      : new Date(slot.key).toLocaleString()
                                  const statusLabel =
                                    slot.bucket || bStatus !== 'healthy'
                                      ? t(`channelMonitorV2.history.status.${bStatus}`)
                                      : t('channelMonitorV2.history.idle')
                                  return (
                                    <span
                                      key={slot.key}
                                      className="timeline-cell"
                                      title={timePrefix ? `${timePrefix} · ${statusLabel}` : statusLabel}
                                    >
                                      <span
                                        className={`timeline-bar health-${bStatus}`}
                                        style={{ height: monitorBarHeight(bStatus) }}
                                      />
                                    </span>
                                  )
                                })}
                              </div>
                            )
                          })()
                        ) : (
                          <Sparkline
                            buckets={row.buckets}
                            mode={chartMode}
                            idleLabel={t('channelMonitorV2.history.idle')}
                          />
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )

  if (!isAuthenticated) {
    return <PublicSiteLayout label="STATUS / LIVE">{body}</PublicSiteLayout>
  }

  return (
    <PearlWorkspaceShell>
      <MonitorDockedWrapper title={t('nav.channelStatus')} actions={toolbarActions}>
        {body}
      </MonitorDockedWrapper>
    </PearlWorkspaceShell>
  )
}

function MonitorDockedWrapper({
  title,
  actions,
  children,
}: {
  title: string
  actions: React.ReactNode
  children: React.ReactNode
}) {
  useWorkspaceHeader(title, actions)
  return <>{children}</>
}
