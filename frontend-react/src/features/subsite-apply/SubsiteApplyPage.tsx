/**
 * /subsite-apply — 1:1 mirror of Vue SubsiteApplyView.vue.
 */
import { useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { subsiteApplyDomain } from '@/api/domains/subsiteApply'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/lib/format'

function fmtUsd(v: number | null | undefined): string {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function SubsiteApplyContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const isSubsite = useAppStore((s) => s.isSubsite)

  const [siteName, setSiteName] = useState('')
  const [applyReason, setApplyReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const query = useQuery({
    queryKey: ['subsite-application-status'],
    enabled: !isSubsite,
    queryFn: ({ signal }) => subsiteApplyDomain.getStatus(signal),
  })

  const statusView = query.data

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!statusView?.can_apply || !siteName.trim() || !applyReason.trim() || submitting) return
    setSubmitting(true)
    try {
      await subsiteApplyDomain.submit({
        site_name: siteName.trim(),
        apply_reason: applyReason.trim(),
        max_fee_amount: statusView.meets_cumulative_recharge
          ? 0
          : statusView.required_balance_fee,
      })
      setSiteName('')
      setApplyReason('')
      await query.refetch()
      toast.notify({ title: isZh ? '分站申请已提交' : 'Application submitted', tone: 'success' })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : 'Submit failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const actions = useMemo(
    () => (
      <button
        type="button"
        className="btn btn-secondary"
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        <RefreshCw size={15} />
        <span>{t('subsite.common.refresh')}</span>
      </button>
    ),
    [query, t],
  )

  return (
    <PearlAccountPage title={t('subsite.apply.title')} actions={actions}>
      {isSubsite ? (
        <section className="pearl-account-surface b3-pad" style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center' }}>
          <h2>{t('subsite.apply.mainSiteOnlyTitle')}</h2>
          <p style={{ color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>{t('subsite.apply.mainSiteOnlyDesc')}</p>
        </section>
      ) : query.isLoading && !statusView ? (
        <p style={{ textAlign: 'center', padding: 48, color: 'var(--muted)' }}>{t('common.loading')}</p>
      ) : statusView?.owned_subsite ? (
        <section className="pearl-account-surface b3-pad" style={{ maxWidth: 560, margin: '0 auto', textAlign: 'center' }}>
          <h2>{t('subsite.apply.alreadyOwnerTitle')}</h2>
          <p style={{ color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>{t('subsite.apply.alreadyOwnerDesc')}</p>
          <div style={{ marginTop: 18 }}>
            <PlaneLink to="/subsite-admin/overview" className="btn btn-primary">
              {t('subsite.apply.goWorkspace')}
            </PlaneLink>
          </div>
        </section>
      ) : statusView ? (
        <div className="b3-stack">
          <div className="b3-grid-2">
            <div className="b3-stack">
              <section className="pearl-account-surface b3-pad">
                <h2 style={{ margin: '0 0 10px', fontSize: 'var(--fs-title)' }}>{t('subsite.apply.policyCardTitle')}</h2>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--fs-body)', color: 'var(--muted)', display: 'grid', gap: 6 }}>
                  <li>{t('subsite.apply.qualCumulative', { amount: fmtUsd(statusView.config?.min_total_recharged) })}</li>
                  <li>{t('subsite.apply.qualBalanceFee', { fee: fmtUsd(statusView.config?.balance_fee) })}</li>
                  <li>
                    {statusView.config?.auto_approve
                      ? t('subsite.apply.autoApproveHint')
                      : t('subsite.apply.manualReviewHint')}
                  </li>
                </ul>
              </section>

              <section className="pearl-account-surface b3-pad b3-stack">
                <h2 style={{ margin: 0, fontSize: 'var(--fs-title)' }}>{t('subsite.apply.myStatusTitle')}</h2>
                <div className="b3-grid-2">
                  <div className="b3-soft-box">
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {t('subsite.apply.totalRecharged')}
                    </span>
                    <div className="font-mono" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600, marginTop: 4 }}>
                      {fmtUsd(statusView.user_total_recharged)}
                    </div>
                  </div>
                  <div className="b3-soft-box">
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {t('subsite.apply.currentBalance')}
                    </span>
                    <div className="font-mono" style={{ fontSize: 'var(--fs-lg)', fontWeight: 600, marginTop: 4 }}>
                      {fmtUsd(statusView.user_balance)}
                    </div>
                  </div>
                </div>
                <div className="b3-between">
                  <span style={{ fontSize: 'var(--fs-sm)', color: statusView.can_apply ? 'var(--success)' : 'var(--warning)' }}>
                    {statusView.meets_cumulative_recharge
                      ? t('subsite.apply.qualMet')
                      : statusView.user_balance >= statusView.required_balance_fee
                        ? t('subsite.apply.qualPayFee', { fee: fmtUsd(statusView.required_balance_fee) })
                        : t('subsite.apply.qualInsufficient', { fee: fmtUsd(statusView.required_balance_fee) })}
                  </span>
                  {!statusView.can_apply && (
                    <PlaneLink to="/purchase" className="btn btn-primary btn-sm">
                      {isZh ? '前往充值' : 'Top Up Now'}
                    </PlaneLink>
                  )}
                </div>
              </section>

              {statusView.latest_application && (
                <section className="pearl-account-surface b3-pad">
                  <h2 style={{ margin: '0 0 8px', fontSize: 'var(--fs-title)' }}>{t('subsite.apply.latestAppTitle')}</h2>
                  <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>
                    <strong>{statusView.latest_application.site_name}</strong> ·{' '}
                    {statusView.latest_application.status}
                  </p>
                  {statusView.latest_application.review_note && (
                    <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {statusView.latest_application.review_note}
                    </p>
                  )}
                  <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                    {formatDateTime(statusView.latest_application.created_at)}
                  </p>
                </section>
              )}
            </div>

            <section className="pearl-account-surface b3-pad">
              <h2 style={{ margin: '0 0 14px', fontSize: 'var(--fs-title)' }}>{t('subsite.apply.formTitle')}</h2>
              <form onSubmit={(e) => void handleSubmit(e)} className="b3-stack">
                <div className="b3-field">
                  <label>{t('subsite.apply.siteNameLabel')} *</label>
                  <input
                    type="text"
                    required
                    className="input"
                    value={siteName}
                    disabled={!statusView.can_apply || submitting}
                    placeholder={t('subsite.apply.siteNamePlaceholder')}
                    onChange={(e) => setSiteName(e.target.value)}
                  />
                </div>
                <div className="b3-field">
                  <label>{t('subsite.apply.reasonLabel')} *</label>
                  <textarea
                    rows={5}
                    required
                    className="input"
                    value={applyReason}
                    disabled={!statusView.can_apply || submitting}
                    placeholder={t('subsite.apply.reasonPlaceholder')}
                    onChange={(e) => setApplyReason(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!statusView.can_apply || submitting || !siteName.trim() || !applyReason.trim()}
                >
                  {!statusView.meets_cumulative_recharge && statusView.required_balance_fee > 0
                    ? t('subsite.apply.submitWithFee', { fee: fmtUsd(statusView.required_balance_fee) })
                    : t('subsite.apply.submitBtn')}
                </button>
              </form>
            </section>
          </div>
        </div>
      ) : null}
    </PearlAccountPage>
  )
}

export function SubsiteApplyPage() {
  return (
    <PearlWorkspaceShell>
      <SubsiteApplyContent />
    </PearlWorkspaceShell>
  )
}
