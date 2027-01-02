/**
 * /dashboard — 1:1 mirror of Vue DashboardView.vue + PearlUserDashboard.vue.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Code2,
  Compass,
  Gauge,
  KeyRound,
  Layers3,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { UiDrawer, UiSegmentedControl, UiSkeleton } from '@ai-design-system/react/primitives'
import { UiDitherCanvas, UiGlowBorder } from '@ai-design-system/react/effects'
import { resolveRuntimeOrigin } from '@/config/brand'
import { UiMetricBarChart, UiTrendChart, type MetricBarItem, type TrendSeries } from '@ai-design-system/react/charts'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlGroupBadge } from '@/components/PearlGroupBadge'
import { PearlHint } from '@/components/PearlHint'
import { PearlSelect } from '@/components/PearlSelect'
import { PlatformIcon } from '@/components/PlatformIcon'
import { dashboardDomain } from '@/api/domains/dashboard'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { usageDomain } from '@/api/domains/usage'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateLocalInput, formatDateTime, formatUsd, formatUsdNumber } from '@/lib/format'

type ChartPreset = '24h' | '7d' | '30d'

function compactNum(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return '—'
  if (Math.abs(val) >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(2)}B`
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`
  return Math.round(val).toLocaleString()
}

function DashboardContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const publicSettings = useAppStore((s) => s.publicSettings)

  useEffect(() => {
    void refreshUser().catch(() => null)
  }, [refreshUser])
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled)
  const paymentEnabled = useAppStore((s) => s.paymentEnabled)

  const [preset, setPreset] = useState<ChartPreset>('7d')
  const [bonusLedgerOpen, setBonusLedgerOpen] = useState(false)
  const [selectedBonusSubsiteId, setSelectedBonusSubsiteId] = useState<number | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const plazaEnabled = publicSettings?.model_plaza_enabled !== false
  const canRenderCanvas =
    typeof window !== 'undefined' && !/jsdom/i.test(navigator.userAgent || '')
  const headline = useMemo(() => {
    const name = user?.username?.trim()
    if (isZh) return name ? `${name}，欢迎回到工作台` : '开发者工作台'
    return name ? `Welcome back, ${name}` : 'Developer Workbench'
  }, [isZh, user?.username])

  const headerActions = useMemo(
    () => (
      <PlaneLink
        to={plazaEnabled ? '/keys/connect' : '/keys'}
        className="btn btn-secondary btn-sm"
      >
        <Code2 size={15} />
        {t(plazaEnabled ? 'workbench.connect' : 'workbench.manageKeys')}
        <ArrowUpRight size={14} />
      </PlaneLink>
    ),
    [plazaEnabled, t],
  )
  useWorkspaceHeader(headline, headerActions)

  const gatewayBaseUrl = useMemo(() => {
    const configured = String(publicSettings?.api_base_url || apiBaseUrl || '').trim()
    if (configured) return `${configured.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`
    const origin = resolveRuntimeOrigin()
    return `${origin.replace(/\/+$/, '')}/v1`
  }, [apiBaseUrl, publicSettings?.api_base_url])

  const range = useMemo(() => {
    const now = new Date()
    const end = formatDateLocalInput(now)
    if (preset === '24h') {
      const start = new Date(now.getTime() - 24 * 3_600_000)
      return {
        start_date: formatDateLocalInput(start),
        end_date: end,
        start_time: start.toISOString(),
        end_time: now.toISOString(),
        granularity: 'hour' as const,
      }
    }
    const days = preset === '30d' ? 29 : 6
    const start = new Date(now.getTime() - days * 86_400_000)
    return {
      start_date: formatDateLocalInput(start),
      end_date: end,
      granularity: 'day' as const,
    }
  }, [preset])

  const statsQuery = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: ({ signal }) => dashboardDomain.getStats(signal),
    staleTime: 30_000,
  })

  const snapshotQuery = useQuery({
    queryKey: ['dashboard-snapshot', preset],
    queryFn: ({ signal }) =>
      usageDomain.getDashboardSnapshotV2(
        {
          ...range,
          include_trend: true,
          include_model_stats: true,
          include_group_stats: false,
        },
        signal,
      ),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  })

  const recentQuery = useQuery({
    queryKey: ['dashboard-recent-usage'],
    queryFn: ({ signal }) =>
      usageDomain.query({ page: 1, page_size: 5, sort_by: 'created_at', sort_order: 'desc' }, signal),
    staleTime: 30_000,
  })

  const quotasQuery = useQuery({
    queryKey: ['dashboard-platform-quotas'],
    queryFn: ({ signal }) => dashboardDomain.getPlatformQuotas(signal),
    staleTime: 60_000,
  })

  const bonusWalletsQuery = useQuery({
    queryKey: ['dashboard-bonus-wallets'],
    queryFn: ({ signal }) => dashboardDomain.listMyBonusWallets(signal).catch(() => []),
    staleTime: 60_000,
  })

  const activeSubsQuery = useQuery({
    queryKey: ['dashboard-active-subscriptions'],
    enabled: subscriptionEnabled,
    queryFn: ({ signal }) => subscriptionsDomain.getActiveSubscriptions(signal).catch(() => []),
    staleTime: 60_000,
  })

  const bonusWallets = useMemo(
    () => (Array.isArray(bonusWalletsQuery.data) ? bonusWalletsQuery.data : []),
    [bonusWalletsQuery.data],
  )
  const activeBonusSubsiteId = useMemo(() => {
    if (bonusWallets.length === 0) return undefined
    if (
      selectedBonusSubsiteId != null &&
      bonusWallets.some((w) => w.subsite_id === selectedBonusSubsiteId)
    ) {
      return selectedBonusSubsiteId
    }
    return bonusWallets[0]?.subsite_id
  }, [bonusWallets, selectedBonusSubsiteId])

  const bonusLedgerQuery = useQuery({
    queryKey: ['dashboard-bonus-ledger', activeBonusSubsiteId],
    enabled: bonusLedgerOpen,
    queryFn: ({ signal }) =>
      dashboardDomain.listMyBonusLedger(
        {
          page: 1,
          page_size: 30,
          ...(activeBonusSubsiteId ? { subsite_id: activeBonusSubsiteId } : {}),
        },
        signal,
      ),
  })

  const stats = statsQuery.data
  const recentUsage = Array.isArray(recentQuery.data?.items) ? recentQuery.data.items : []
  const activeSubs = Array.isArray(activeSubsQuery.data) ? activeSubsQuery.data : []
  const platformQuotas = Array.isArray(quotasQuery.data?.platform_quotas)
    ? quotasQuery.data.platform_quotas
    : []

  const sessions = useMemo(() => {
    const seen = new Set<string>()
    const out = []
    for (const row of recentUsage) {
      const key = `${row.model}::${row.group_id ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(row)
      if (out.length >= 4) break
    }
    return out
  }, [recentUsage])

  const contextAction = useMemo(() => {
    if (stats && stats.active_api_keys === 0) {
      return {
        tone: 'accent',
        title: isZh ? '暂无可用密钥' : 'No active API key yet',
        cta: isZh ? '创建密钥' : 'Create key',
        to: '/keys?action=create',
      }
    }
    const bal = user?.balance
    if (typeof bal === 'number' && bal < 2 && activeSubs.length === 0 && paymentEnabled) {
      return {
        tone: 'warning',
        title: isZh ? `余额偏低（$${bal.toFixed(2)} USD）` : `Low available balance ($${bal.toFixed(2)} USD)`,
        cta: isZh ? '快速充值' : 'Quick Top Up',
        to: '/purchase',
      }
    }
    return null
  }, [activeSubs.length, isZh, paymentEnabled, stats, user?.balance])

  const trendLabels = useMemo(
    () =>
      (snapshotQuery.data?.trend ?? []).map((p) => {
        const raw = String(p.date || '').trim()
        // 24h hourly ticks look like "2026-12-29 21:00" — keep compact "21:00" so rightmost tick never clips SVG bounds
        if (raw.length >= 16 && (raw[10] === ' ' || raw[10] === 'T')) {
          return raw.slice(11, 16)
        }
        return raw.length >= 10 ? raw.slice(5, 10) : raw
      }),
    [snapshotQuery.data?.trend],
  )
  const trendSeries = useMemo<TrendSeries[]>(() => {
    const pts = snapshotQuery.data?.trend ?? []
    if (!pts.length) return []
    return [
      {
        label: isZh ? '总 Token' : 'Tokens',
        tone: 'accent',
        data: pts.map((p) => p.total_tokens),
      },
      {
        label: isZh ? '请求数' : 'Requests',
        tone: 'teal',
        data: pts.map((p) => p.requests),
      },
    ]
  }, [isZh, snapshotQuery.data?.trend])

  const topModels = useMemo<MetricBarItem[]>(() => {
    return (snapshotQuery.data?.models ?? []).slice(0, 6).map((m) => {
      const val = Number((m.actual_cost ?? 0).toFixed(4))
      return {
        label: m.model,
        value: val,
        formattedValue: `$${val.toFixed(4)}`,
        tone: 'accent',
      }
    })
  }, [snapshotQuery.data?.models])

  const isRefreshing =
    refreshing ||
    statsQuery.isFetching ||
    snapshotQuery.isFetching ||
    recentQuery.isFetching ||
    quotasQuery.isFetching ||
    bonusWalletsQuery.isFetching ||
    (subscriptionEnabled && activeSubsQuery.isFetching)

  async function refreshAll() {
    setRefreshing(true)
    try {
      await Promise.all([
        refreshUser().catch(() => null),
        statsQuery.refetch(),
        snapshotQuery.refetch(),
        recentQuery.refetch(),
        quotasQuery.refetch(),
        bonusWalletsQuery.refetch(),
        ...(subscriptionEnabled ? [activeSubsQuery.refetch()] : []),
      ])
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="pearl-dashboard-view">
      {statsQuery.isError && (
        <div className="workspace-error" role="alert">
          <span>{t('workspace.loadFailed')}</span>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={isRefreshing}
            onClick={() => void refreshAll()}
          >
            {t('workspace.retry')}
          </button>
        </div>
      )}

      <div className="pearl-workspace">
        <UiGlowBorder
          className="workspace-quickbar-glow"
          frame="flush"
          intensity="standard"
          trigger="hover"
          color="var(--accent)"
          duration={7}
        >
          <div className="workspace-quickbar" data-pearl-spotlight="">
            <div className="quickbar-endpoint">
              <span className="quickbar-label">{isZh ? 'API 接入地址' : 'API Base URL'}</span>
              <code>{gatewayBaseUrl}</code>
              <CopyActionButton
                text={gatewayBaseUrl}
                label={isZh ? '复制' : 'Copy'}
                copiedLabel={isZh ? '已复制' : 'Copied'}
                ariaLabel={isZh ? '复制 API 接入地址' : 'Copy API Base URL'}
                toastMessage={isZh ? '已复制 API 接入地址' : 'API Base URL copied'}
                className="quickbar-copy"
                iconSize={13}
              />
            </div>
            <div className="quickbar-links">
              <PlaneLink to="/keys" className="quickbar-chip">
                <KeyRound size={13} />
                {t('workbench.manageKeys')}
              </PlaneLink>
              {plazaEnabled && (
                <PlaneLink to="/model-plaza" className="quickbar-chip">
                  <Sparkles size={13} />
                  {t('workbench.browse')}
                </PlaneLink>
              )}
              <PlaneLink to="/monitor" className="quickbar-chip">
                <Activity size={13} />
                {isZh ? '渠道监控' : 'Channel Health'}
              </PlaneLink>
            </div>
          </div>
        </UiGlowBorder>

        {contextAction && (
          <section
            className="workspace-intent-banner"
            data-tone={contextAction.tone}
            role="region"
            aria-label={contextAction.title}
          >
            <div className="intent-banner-copy">
              <strong>{contextAction.title}</strong>
            </div>
            <PlaneLink to={contextAction.to} className="btn btn-secondary btn-sm intent-banner-cta">
              <span>{contextAction.cta}</span>
              <ArrowRight size={14} aria-hidden="true" />
            </PlaneLink>
          </section>
        )}

        <dl className="workspace-metrics pearl-stagger">
          <div className="metric-with-gauge">
            <dt>
              <Activity size={14} />
              {t('dashboard.todayRequests')}
            </dt>
            <dd>{stats?.today_requests != null ? stats.today_requests.toLocaleString() : '—'}</dd>
            <small>
              {t('common.total')}{' '}
              {stats?.total_requests != null ? stats.total_requests.toLocaleString() : '—'}
            </small>
          </div>
          <div>
            <dt>
              <Layers3 size={14} />
              {t('dashboard.todayTokens')}
            </dt>
            <dd>{compactNum(stats?.today_tokens)}</dd>
            <small>
              {t('dashboard.totalTokens')} {compactNum(stats?.total_tokens)}
            </small>
          </div>
          <div>
            <dt>
              <Wallet size={14} />
              {t('dashboard.todayCost')}
              <PearlHint
                title={isZh ? '实际扣费' : 'Actual cost'}
                text={
                  isZh
                    ? '基准价 × 分组倍率 × 个人或会员折扣。缓存命中享折扣。'
                    : 'List price × group rate × discount. Cache rates apply.'
                }
                label={isZh ? '查看实际扣费说明' : 'Explain actual cost'}
              />
            </dt>
            <dd>
              {stats?.today_actual_cost != null ? `$${stats.today_actual_cost.toFixed(4)}` : '—'}
            </dd>
            <small>{t('dashboard.actual')} · USD</small>
          </div>
          <div className="metric-with-gauge">
            <dt>
              <Gauge size={14} />
              {t('dashboard.performance')}
              <PearlHint
                align="right"
                title={isZh ? '吞吐量' : 'Live Throughput'}
                text={
                  isZh
                    ? '每分钟请求数（RPM）和 Token 数（TPM）。'
                    : 'Requests (RPM) and tokens (TPM) per minute.'
                }
                label={isZh ? '查看 RPM/TPM 说明' : 'Explain RPM and TPM'}
              />
            </dt>
            <dd className="metric-dot-dd">
              {stats?.rpm != null ? stats.rpm.toFixed(1) : '—'}
              <span>RPM</span>
            </dd>
            <small>{compactNum(stats?.tpm)} TPM</small>
          </div>
        </dl>

        <div className="workspace-overview">
          <div className="workspace-primary">
            <section className="workspace-activity pearl-account-surface b3-pad">
              <div className="b3-between" style={{ marginBottom: 14 }}>
                <div className="b3-row" style={{ gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 'var(--fs-title)', fontWeight: 600 }}>
                    {isZh ? '用量趋势与热门模型' : 'Usage Trends & Top Models'}
                  </h2>
                  {snapshotQuery.isFetching && snapshotQuery.data ? (
                    <span
                      className="b3-row"
                      role="status"
                      aria-live="polite"
                      style={{ gap: 4, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}
                    >
                      <LoaderCircle size={13} className="pearl-payment-spinner" aria-hidden="true" />
                      <span>{t('common.loading')}</span>
                    </span>
                  ) : null}
                </div>
                <div className="b3-row">
                  <UiSegmentedControl
                    value={preset}
                    label={isZh ? '时间范围' : 'Range'}
                    size="sm"
                    options={[
                      { value: '24h', label: isZh ? '近24小时' : '24h' },
                      { value: '7d', label: isZh ? '近7天' : '7d' },
                      { value: '30d', label: isZh ? '近30天' : '30d' },
                    ]}
                    onValueChange={(v) => setPreset(v as ChartPreset)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={isRefreshing}
                    onClick={() => void refreshAll()}
                    aria-label={t('common.refresh')}
                  >
                    <RefreshCw
                      size={14}
                      className={isRefreshing ? 'animate-spin' : undefined}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
              {snapshotQuery.isPending && !snapshotQuery.data ? (
                <div className="b3-grid-2">
                  <UiSkeleton variant="block" height={210} label={t('common.loading')} />
                  <UiSkeleton variant="block" height={210} label={t('common.loading')} />
                </div>
              ) : (
                <div className="b3-grid-2">
                  <div>
                    <UiTrendChart
                      labels={trendLabels}
                      series={trendSeries}
                      height={210}
                      curve="smooth"
                      showGrid
                      showLegend
                      emptyText={isZh ? '暂无趋势数据' : 'No trend data'}
                    />
                  </div>
                  <div>
                    <UiMetricBarChart
                      items={topModels}
                      height={210}
                      prefix="$"
                      emptyText={isZh ? '暂无模型消耗' : 'No model usage'}
                    />
                  </div>
                </div>
              )}
            </section>

            <section className="workspace-models">
              <div className="section-heading">
                <h2>{t('workbench.recent')}</h2>
                {plazaEnabled ? (
                  <PlaneLink to="/model-plaza" className="section-link">
                    {t('workbench.browse')}
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                ) : (
                  <PlaneLink to="/available-channels" className="section-link">
                    {t('nav.availableChannels')}
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
              </div>
              {recentQuery.isLoading ? (
                <UiSkeleton variant="card" cards={4} label={t('common.loading')} />
              ) : sessions.length > 0 ? (
                <div className="session-grid pearl-stagger">
                  {sessions.map((session) => (
                    <PlaneLink
                      key={`${session.model}-${session.group_id ?? 0}`}
                      to={
                        plazaEnabled
                          ? `/keys/connect?model=${encodeURIComponent(session.model)}${session.group_id ? `&group=${session.group_id}` : ''}`
                          : '/keys'
                      }
                      className="session-card"
                      data-pearl-action="card"
                    >
                      <div className="session-top">
                        <span className="session-icon">
                          <PlatformIcon platform={session.group?.platform || 'unknown'} size="md" />
                        </span>
                        <ArrowUpRight size={15} />
                      </div>
                      <h3>{session.model}</h3>
                      <PearlGroupBadge
                        name={session.group?.name}
                        platform={session.group?.platform}
                      />
                      <p>
                        <Clock3 size={12} />
                        <time dateTime={session.created_at}>{formatDateTime(session.created_at)}</time>
                      </p>
                    </PlaneLink>
                  ))}
                </div>
              ) : (
                <div className="workspace-empty">
                  <h3>{t('workbench.welcome')}</h3>
                  <PlaneLink to={plazaEnabled ? '/keys/connect' : '/keys'} className="section-link">
                    {t(plazaEnabled ? 'workbench.connect' : 'workbench.manageKeys')}
                    <ArrowRight size={14} />
                  </PlaneLink>
                </div>
              )}
            </section>

            <section className="workspace-recent pearl-account-surface b3-pad">
              <div className="b3-between" style={{ marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 'var(--fs-title)', fontWeight: 600 }}>
                  {isZh ? '最近请求记录' : 'Recent Usage'}
                </h2>
                <PlaneLink to="/usage" className="section-link">
                  {isZh ? '查看全部' : 'View all'}
                  <ArrowUpRight size={13} />
                </PlaneLink>
              </div>
              {recentQuery.isLoading ? (
                <UiSkeleton variant="table" rows={5} columns={5} label={t('common.loading')} />
              ) : recentUsage.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>
                  {isZh ? '暂无调用记录' : 'No recent calls'}
                </p>
              ) : (
                <div className="b3-table-wrap">
                  <table className="b3-table">
                    <thead>
                      <tr>
                        <th>{isZh ? '模型' : 'Model'}</th>
                        <th>{isZh ? '分组' : 'Group'}</th>
                        <th>{isZh ? 'Token 用量' : 'Tokens'}</th>
                        <th>{isZh ? '扣费' : 'Cost'}</th>
                        <th>{isZh ? '时间' : 'Time'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentUsage.map((row) => (
                        <tr key={row.id}>
                          <td className="font-mono" data-cell="primary" data-label={isZh ? '模型' : 'Model'}>{row.model}</td>
                          <td data-label={isZh ? '分组' : 'Group'}>
                            <PearlGroupBadge
                              name={row.group?.name}
                              platform={row.group?.platform}
                            />
                          </td>
                          <td className="font-mono" data-label={isZh ? 'Token 用量' : 'Tokens'}>{(row.total_tokens ?? 0).toLocaleString()}</td>
                          <td className="font-mono" data-label={isZh ? '扣费' : 'Cost'}>${(row.actual_cost ?? 0).toFixed(5)}</td>
                          <td data-label={isZh ? '时间' : 'Time'} style={{ color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}>
                            {formatDateTime(row.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <aside className="workspace-account">
            <UiGlowBorder className="wallet-card-glow" frame="flush" trigger="hover" duration={7}>
              <section className="wallet-card">
                {canRenderCanvas && (
                  <UiDitherCanvas className="wallet-dither" color="var(--glow-primary)" intensity={0.26} paused />
                )}
                <svg className="pearl-card-topo" viewBox="0 0 320 220" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M-20 180 C 60 120, 140 210, 220 130 T 350 70" fill="none" stroke="currentColor" strokeWidth="1" />
                  <path d="M-20 140 C 70 80, 150 175, 240 95 T 350 35" fill="none" stroke="currentColor" strokeWidth="1" />
                  <path d="M-20 100 C 80 45, 160 140, 260 55 T 350 5" fill="none" stroke="currentColor" strokeWidth="1" />
                  <circle cx="272" cy="44" r="28" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 4" />
                </svg>
                <div className="wallet-heading">
                  <span className="wallet-icon" aria-hidden="true">
                    <Wallet size={18} strokeWidth={1.6} />
                  </span>
                  <span>{t('dashboard.balance')}</span>
                  <small>USD</small>
                </div>
                <p className="wallet-value">
                  <span>$</span>
                  <b className="wallet-number">{formatUsdNumber(user?.balance)}</b>
                </p>
                {(user?.frozen_balance ?? 0) > 0 && (
                  <dl className="wallet-frozen">
                    <dt>
                      <Clock3 size={13} />
                      <span>{isZh ? '冻结金额' : 'Frozen'}</span>
                    </dt>
                    <dd>{formatUsd(user?.frozen_balance)}</dd>
                  </dl>
                )}
                <PlaneLink
                  to={paymentEnabled ? '/purchase' : '/redeem'}
                  className="wallet-action"
                  data-pearl-action="primary"
                >
                  <span className="wallet-action-label">
                    {paymentEnabled ? (isZh ? '充值余额' : 'Top Up Balance') : t('dashboard.redeemCode')}
                  </span>
                  <ArrowRight size={15} aria-hidden="true" />
                </PlaneLink>
              </section>
            </UiGlowBorder>

            {bonusWallets.length > 0 && (
              <section className="account-card" data-pearl-spotlight="">
                <div className="section-heading">
                  <h2>{isZh ? '赠金钱包' : 'Bonus Wallets'}</h2>
                  <Wallet size={15} />
                </div>
                <dl className="account-facts">
                  {bonusWallets.map((bw) => (
                    <div key={bw.subsite_id}>
                      <dt>{bw.site_name || `#${bw.subsite_id}`}</dt>
                      <dd className="font-mono" style={{ color: 'var(--accent)', fontWeight: 600 }}>
                        {formatUsd(bw.balance)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <button
                  type="button"
                  className="section-link"
                  onClick={() => setBonusLedgerOpen(true)}
                >
                  {isZh ? '查看赠金明细' : 'View Bonus Ledger'}
                  <ArrowUpRight size={13} />
                </button>
              </section>
            )}

            <section className="account-card" data-pearl-spotlight="">
              <div className="section-heading">
                <h2>{t('workbench.account')}</h2>
                <KeyRound size={15} />
              </div>
              <dl className="account-facts">
                <div>
                  <dt>{t('dashboard.apiKeys')}</dt>
                  <dd>
                    {stats?.active_api_keys ?? '—'} / {stats?.total_api_keys ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt>{t('workbench.concurrency')}</dt>
                  <dd>{user?.concurrency ?? '—'}</dd>
                </div>
                <div>
                  <dt>{t('workbench.rpm')}</dt>
                  <dd>{user?.rpm_limit || t('workbench.unlimited')}</dd>
                </div>
              </dl>
              <PlaneLink to="/keys" className="section-link">
                {t('workbench.manageKeys')}
                <ArrowUpRight size={13} />
              </PlaneLink>
            </section>

            {subscriptionEnabled && (
              <section className="account-card subscriptions-card" data-pearl-spotlight="">
                <div className="section-heading">
                  <h2>{t('workbench.subscriptions')}</h2>
                  <Layers3 size={15} />
                </div>
                {activeSubs.length === 0 ? (
                  <p className="muted-note">{t('workbench.noSubscriptions')}</p>
                ) : (
                  activeSubs.map((sub) => (
                    <article key={sub.id} className="subscription-row">
                      <PearlGroupBadge
                        name={sub.group?.name}
                        platform={sub.group?.platform}
                      />
                      <dl className="account-facts">
                        {sub.group?.daily_limit_usd != null && (
                          <div>
                            <dt>{t('dashboard.platformQuota.daily')}</dt>
                            <dd>
                              ${sub.daily_usage_usd.toFixed(2)} / ${sub.group.daily_limit_usd.toFixed(2)}
                            </dd>
                          </div>
                        )}
                        <div>
                          <dt>{t('keys.expiresAt')}</dt>
                          <dd>
                            {sub.expires_at ? formatDateTime(sub.expires_at) : t('keys.noExpiration')}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))
                )}
                <PlaneLink to="/subscriptions" className="section-link">
                  {t('nav.mySubscriptions')}
                  <ArrowUpRight size={13} />
                </PlaneLink>
              </section>
            )}

            <section className="account-card quick-ecosystem-card" data-pearl-spotlight="">
              <div className="section-heading">
                <h2>{isZh ? '快捷入口' : 'Quick Links'}</h2>
                <Compass size={15} />
              </div>
              <nav className="ecosystem-links">
                {(publicSettings?.game_enabled !== false && (!isSubsite || publicSettings?.game_enabled === true)) && (
                  <PlaneLink to="/activities/game" className="ecosystem-link">
                    <span>{isZh ? '游戏中心' : 'Game Center'}</span>
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
                {(publicSettings?.studio_enabled !== false && (!isSubsite || publicSettings?.studio_enabled === true)) && (
                  <PlaneLink to="/studio" className="ecosystem-link">
                    <span>{isZh ? 'AI 创作工坊' : 'AI Studio'}</span>
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
                {isSubsite && plazaEnabled && (
                  <PlaneLink to="/model-plaza" className="ecosystem-link">
                    <span>{t('nav.modelPlaza')}</span>
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
                {isSubsite && publicSettings?.available_channels_enabled !== false && (
                  <PlaneLink to="/available-channels" className="ecosystem-link">
                    <span>{t('availableChannels.title')}</span>
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
                <PlaneLink to="/profile" className="ecosystem-link">
                  <span>
                    {isSubsite
                      ? isZh
                        ? '个人中心'
                        : 'Profile'
                      : isZh
                        ? '会员等级'
                        : 'Membership Tier'}
                  </span>
                  <ArrowUpRight size={13} />
                </PlaneLink>
                {(!isSubsite || publicSettings?.game_enabled === true) && (
                  <PlaneLink to="/activities/checkin" className="ecosystem-link">
                    <span>{isZh ? '签到积分' : 'Check-In Points'}</span>
                    <ArrowUpRight size={13} />
                  </PlaneLink>
                )}
                <PlaneLink to="/redeem" className="ecosystem-link">
                  <span>{isZh ? '兑换码 / 卡密激活' : 'Redeem Code'}</span>
                  <ArrowUpRight size={13} />
                </PlaneLink>
                <PlaneLink to="/docs" className="ecosystem-link">
                  <span>{isZh ? '接入指南与 SDK 示例' : 'API Docs & SDKs'}</span>
                  <ArrowUpRight size={13} />
                </PlaneLink>
              </nav>
            </section>

            <section className="account-card workspace-lifetime-card" data-pearl-spotlight="">
              <div className="section-heading">
                <h2>{isZh ? '累计消耗概览' : 'Lifetime Summary'}</h2>
                <Activity size={15} />
              </div>
              <dl className="account-facts">
                <div>
                  <dt>{isZh ? '累计消耗' : 'Total spend'}</dt>
                  <dd className="font-mono">
                    {stats?.total_actual_cost != null
                      ? `$${stats.total_actual_cost.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{isZh ? '累计请求' : 'Total requests'}</dt>
                  <dd className="font-mono">
                    {stats?.total_requests != null ? stats.total_requests.toLocaleString() : '—'}
                  </dd>
                </div>
                <div>
                  <dt>{isZh ? '平均响应' : 'Avg latency'}</dt>
                  <dd className="font-mono">
                    {stats?.average_duration_ms != null
                      ? stats.average_duration_ms < 1000
                        ? `${Math.round(stats.average_duration_ms)}ms`
                        : `${(stats.average_duration_ms / 1000).toFixed(2)}s`
                      : '—'}
                  </dd>
                </div>
              </dl>
              <div className="workspace-lifetime-links">
                <PlaneLink to="/usage" className="section-link">
                  {isZh ? '查看完整账单' : 'Usage records'}
                  <ArrowUpRight size={13} />
                </PlaneLink>
                <PlaneLink to="/monitor" className="section-link">
                  {isZh ? '渠道状态' : 'Channel status'}
                  <ArrowUpRight size={13} />
                </PlaneLink>
              </div>
            </section>
          </aside>
        </div>

        {platformQuotas.length > 0 && (
          <details className="workspace-details">
            <summary>{t('workbench.details')}</summary>
            <div className="details-body b3-grid-3">
              {platformQuotas.map((pq) => (
                <div key={pq.platform} className="b3-soft-box">
                  <strong style={{ textTransform: 'uppercase', fontSize: 'var(--fs-sm)' }}>{pq.platform}</strong>
                  <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                    {isZh ? '日限额' : 'Daily'}: ${(pq.daily_used_usd ?? 0).toFixed(2)} /{' '}
                    {pq.daily_limit_usd != null ? `$${pq.daily_limit_usd.toFixed(2)}` : '∞'}
                  </p>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      <UiDrawer
        open={bonusLedgerOpen}
        side="right"
        onOpenChange={setBonusLedgerOpen}
        title={isZh ? '赠金收支明细' : 'Bonus Ledger'}
      >
        <div className="b3-stack">
          {bonusWallets.length > 1 && (
            <div className="b3-field">
              <label>{isZh ? '选择赠金钱包' : 'Bonus Wallet'}</label>
              <PearlSelect
                value={activeBonusSubsiteId != null ? String(activeBonusSubsiteId) : ''}
                ariaLabel={isZh ? '选择赠金钱包' : 'Bonus Wallet'}
                style={{ width: '100%' }}
                options={bonusWallets.map((bw) => ({
                  value: String(bw.subsite_id),
                  label: bw.site_name || `#${bw.subsite_id}`,
                  badge: formatUsd(bw.balance),
                }))}
                onChange={(val) => setSelectedBonusSubsiteId(Number(val))}
              />
            </div>
          )}
          {bonusLedgerQuery.isLoading ? (
            <UiSkeleton variant="table" rows={5} columns={4} label={t('common.loading')} />
          ) : bonusLedgerQuery.isError ? (
            <div className="workspace-error" role="alert">
              <span>{t('workspace.loadFailed')}</span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={bonusLedgerQuery.isFetching}
                onClick={() => void bonusLedgerQuery.refetch()}
              >
                {t('workspace.retry')}
              </button>
            </div>
          ) : (bonusLedgerQuery.data?.items ?? []).length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>
              {isZh ? '暂无赠金流水' : 'No bonus ledger entries'}
            </p>
          ) : (
            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{isZh ? '类型' : 'Action'}</th>
                    <th>{isZh ? '变动' : 'Amount'}</th>
                    <th>{isZh ? '余额变化' : 'Balance'}</th>
                    <th>{isZh ? '时间' : 'Time'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(bonusLedgerQuery.data?.items ?? []).map((entry) => (
                    <tr key={entry.id}>
                      <td data-cell="primary" data-label={isZh ? '类型' : 'Action'}>
                        {entry.action}
                      </td>
                      <td
                        className="font-mono"
                        data-label={isZh ? '变动' : 'Amount'}
                        style={{ color: entry.amount >= 0 ? 'var(--success)' : 'var(--danger)' }}
                      >
                        {entry.amount >= 0 ? '+' : ''}
                        {entry.amount.toFixed(4)}
                      </td>
                      <td className="font-mono" data-label={isZh ? '余额变化' : 'Balance'}>
                        <span>${entry.balance_before.toFixed(2)}</span>
                        <ArrowRight
                          size={12}
                          aria-hidden="true"
                          style={{
                            display: 'inline',
                            verticalAlign: '-2px',
                            marginInline: 4,
                            color: 'var(--muted)',
                          }}
                        />
                        <span>${entry.balance_after.toFixed(2)}</span>
                      </td>
                      <td
                        data-label={isZh ? '时间' : 'Time'}
                        style={{ color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}
                      >
                        {formatDateTime(entry.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </UiDrawer>
    </div>
  )
}

export function DashboardPage() {
  return (
    <PearlWorkspaceShell>
      <DashboardContent />
    </PearlWorkspaceShell>
  )
}
