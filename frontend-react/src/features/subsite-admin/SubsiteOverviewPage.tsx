import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { UiBadge } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { subsiteAdminDomain, type SubsiteUsageDailyItem } from '@/api/domains/subsiteAdmin'
import {
  SubsiteWorkspaceShell,
  formatMoney,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

function formatPercent(rate: number): string {
  const pct = (Number(rate || 0) * 100).toFixed(2).replace(/\.?0+$/, '')
  return `${pct}%`
}

function formatUpstreamAmount(currency: string, total: number): string {
  const amount = Number(total || 0).toFixed(2)
  const code = (currency || 'USD').trim().toUpperCase()
  if (code === 'USD') return `$${amount}`
  if (code === 'CNY' || code === 'RMB') return `¥${amount}`
  return `${code} ${amount}`
}

function SubsiteOverviewContent() {
  const { t } = useLocale()
  const { overview, selfOperatedOverview } = useSubsiteWorkspace()
  const [usageDaily, setUsageDaily] = useState<SubsiteUsageDailyItem[]>([])
  const [usageLoading, setUsageLoading] = useState(false)

  const loadDailyUsage = useCallback(async () => {
    setUsageLoading(true)
    try {
      const list = await subsiteAdminDomain.getUsageSummary(14)
      setUsageDaily(list || [])
    } catch {
      setUsageDaily([])
    } finally {
      setUsageLoading(false)
    }
  }, [])

  useEffect(() => {
    if (overview) void loadDailyUsage()
  }, [loadDailyUsage, overview])

  const quickCards = useMemo(
    () => [
      { to: '/subsite-admin/site', title: t('nav.subsiteSite'), desc: t('subsite.workspace.overview.quickSiteDesc') },
      { to: '/subsite-admin/channels', title: t('nav.subsiteChannels'), desc: t('subsite.workspace.overview.quickChannelsDesc') },
      { to: '/subsite-admin/finance', title: t('nav.subsiteFinance'), desc: t('subsite.workspace.overview.quickFinanceDesc') },
      { to: '/subsite-admin/users', title: t('nav.subsiteUsers'), desc: t('subsite.workspace.overview.quickUsersDesc') },
      { to: '/subsite-admin/support', title: t('nav.subsiteSupport'), desc: t('subsite.workspace.overview.quickSupportDesc') },
    ],
    [t],
  )

  if (!overview) return null

  return (
    <div className="subsite-stack">
      <section className="pearl-account-surface subsite-pad">
        <div className="subsite-section-head">
          <div>
            <h2>{t('subsite.workspace.selfOperated.overviewTitle')}</h2>
            <p>{t('subsite.workspace.selfOperated.overviewDesc')}</p>
          </div>
          <div className="subsite-inline-actions">
            <UiBadge tone={selfOperatedOverview?.self_operated_enabled ? 'success' : 'warning'}>
              {selfOperatedOverview?.self_operated_enabled
                ? t('subsite.workspace.selfOperated.enabledBadge')
                : t('subsite.workspace.selfOperated.disabledBadge')}
            </UiBadge>
            <PlaneLink
              to={
                selfOperatedOverview?.self_operated_enabled
                  ? '/subsite-admin/channels?tab=selfGroups'
                  : '/subsite-admin/channels'
              }
              className="btn btn-primary btn-sm"
            >
              {t('subsite.workspace.selfOperated.manageChannelsBtn')}
            </PlaneLink>
          </div>
        </div>

        {selfOperatedOverview && !selfOperatedOverview.self_operated_enabled ? (
          <div className="subsite-banner is-warning">
            {t('subsite.workspace.selfOperated.disabledNotice')}
          </div>
        ) : null}

        {selfOperatedOverview && selfOperatedOverview.total_available_for_fee <= 1 ? (
          <div className="subsite-banner is-danger">
            {t('subsite.workspace.selfOperated.lowFeeReserveNotice', {
              total: formatMoney(selfOperatedOverview.total_available_for_fee),
            })}
          </div>
        ) : null}

        {selfOperatedOverview ? (
          <dl className="subsite-metrics-4">
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.selfOperated.accountQuota')}</dt>
              <dd className="font-mono">
                {selfOperatedOverview.used_accounts} / {selfOperatedOverview.max_accounts}
              </dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.selfOperated.groupQuota')}</dt>
              <dd className="font-mono">
                {selfOperatedOverview.used_groups} / {selfOperatedOverview.max_groups}
              </dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.selfOperated.effectiveRates')}</dt>
              <dd className="font-mono">
                {formatPercent(selfOperatedOverview.effective_balance_fee_rate)} /{' '}
                {formatPercent(selfOperatedOverview.effective_bonus_base_fee_rate)}
              </dd>
              <small>{t('subsite.workspace.selfOperated.effectiveRatesHint')}</small>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.selfOperated.feeReserveTotal')}</dt>
              <dd className="font-mono" style={{ color: 'var(--success)' }}>
                {formatMoney(selfOperatedOverview.total_available_for_fee)}
              </dd>
              <small className="font-mono">
                {formatMoney(selfOperatedOverview.available_commission)} +{' '}
                {formatMoney(selfOperatedOverview.owner_balance)}
              </small>
            </div>
          </dl>
        ) : null}

        {selfOperatedOverview?.upstream_balance ? (
          <div className="subsite-soft-panel">
            <div className="subsite-between">
              <div className="subsite-inline-actions">
                <strong style={{ fontSize: 12.5 }}>
                  {t('subsite.workspace.selfOperated.upstreamBalanceTitle')}
                </strong>
                {selfOperatedOverview.upstream_balance.currencies.map((c) => (
                  <UiBadge key={c.currency} mono>
                    {formatUpstreamAmount(c.currency, c.total)}
                  </UiBadge>
                ))}
                {selfOperatedOverview.upstream_balance.stale > 0 ? (
                  <UiBadge tone="warning">
                    {t('subsite.workspace.selfOperated.upstreamBalanceStale', {
                      count: selfOperatedOverview.upstream_balance.stale,
                    })}
                  </UiBadge>
                ) : null}
                {selfOperatedOverview.upstream_balance.probe_failed > 0 ? (
                  <UiBadge tone="danger">
                    {t('subsite.workspace.selfOperated.upstreamBalanceFailed', {
                      count: selfOperatedOverview.upstream_balance.probe_failed,
                    })}
                  </UiBadge>
                ) : null}
              </div>
              <PlaneLink to="/subsite-admin/channels?tab=selfAccounts" className="section-link">
                {t('subsite.workspace.selfOperated.upstreamBalanceManageLink')}
                <ArrowUpRight size={13} />
              </PlaneLink>
            </div>

            {selfOperatedOverview.upstream_balance.upstreams?.length ? (
              <div className="subsite-upstream-grid">
                {selfOperatedOverview.upstream_balance.upstreams.map((u) => (
                  <div key={`${u.upstream_host}-${u.currency}`} className="subsite-upstream-item">
                    <div className="subsite-truncate">
                      <div className="font-mono" title={u.upstream_host || t('subsite.workspace.selfOperated.upstreamDefaultHost')}>
                        {u.upstream_host || t('subsite.workspace.selfOperated.upstreamDefaultHost')}
                      </div>
                      <small>
                        {t('subsite.workspace.selfOperated.upstreamBalanceAccounts', { count: u.accounts })}
                      </small>
                    </div>
                    <strong className="font-mono">
                      {formatUpstreamAmount(u.currency, u.total)}
                    </strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="subsite-muted-note">{t('subsite.workspace.selfOperated.upstreamBalanceEmpty')}</p>
            )}
          </div>
        ) : null}
      </section>

      <section className="subsite-quick-grid">
        {quickCards.map((card) => (
          <PlaneLink key={card.to} to={card.to} className="pearl-account-surface subsite-quick-card">
            <div className="subsite-between">
              <h3>{card.title}</h3>
              <ArrowUpRight size={14} />
            </div>
            <p>{card.desc}</p>
          </PlaneLink>
        ))}
      </section>

      <section className="pearl-account-surface subsite-pad">
        <div className="subsite-between" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>
            {t('subsite.workspace.wallet.dailyTitle')}
          </h2>
          <PlaneLink to="/subsite-admin/finance" className="section-link">
            {t('nav.subsiteFinance')}
            <ArrowUpRight size={13} />
          </PlaneLink>
        </div>
        <div className="b3-table-wrap">
          <table className="b3-table">
            <thead>
              <tr>
                <th>{t('subsite.workspace.wallet.dateCol')}</th>
                <th>{t('subsite.workspace.wallet.requestsCol')}</th>
                <th>{t('subsite.workspace.wallet.billedCol')}</th>
                <th>{t('subsite.workspace.wallet.spreadCol')}</th>
                <th>{t('subsite.workspace.wallet.newUsersCol')}</th>
              </tr>
            </thead>
            <tbody>
              {usageLoading && !usageDaily.length ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    {t('subsite.common.loading')}
                  </td>
                </tr>
              ) : !usageDaily.length ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                    <p style={{ marginBottom: 10 }}>{t('subsite.common.empty')}</p>
                    <PlaneLink to="/subsite-admin/channels?tab=selfGroups" className="btn btn-secondary btn-sm">
                      {t('subsite.workspace.selfOperated.manageChannelsBtn')}
                    </PlaneLink>
                  </td>
                </tr>
              ) : (
                usageDaily.map((d) => (
                  <tr key={d.bucket_date}>
                    <td className="font-mono" data-cell="primary" data-label={t('subsite.workspace.wallet.dateCol')}>
                      {d.bucket_date}
                    </td>
                    <td className="font-mono" data-label={t('subsite.workspace.wallet.requestsCol')}>
                      {d.requests}
                    </td>
                    <td className="font-mono" data-label={t('subsite.workspace.wallet.billedCol')}>
                      {formatMoney(d.billed_amount)}
                    </td>
                    <td className="font-mono" data-label={t('subsite.workspace.wallet.spreadCol')} style={{ color: 'var(--success)' }}>
                      {formatMoney(d.spread_amount)}
                    </td>
                    <td className="font-mono" data-label={t('subsite.workspace.wallet.newUsersCol')}>
                      {d.new_users}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

export function SubsiteOverviewPage() {
  const { t } = useLocale()
  return (
    <SubsiteWorkspaceShell pageTitle={t('nav.subsiteOverview')}>
      <SubsiteOverviewContent />
    </SubsiteWorkspaceShell>
  )
}
