/**
 * /subsite-apply — 1:1 mirror of Vue SubsiteApplyView.vue.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { UiBadge, UiPopconfirm, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { readStorageJson, removeStorageKey, writeStorageJson } from '@/lib/persistence'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { subsiteApplyDomain } from '@/api/domains/subsiteApply'
import { useAppStore } from '@/stores/app'
import { formatDateTime } from '@/lib/format'

function fmtUsd(v: number | null | undefined): string {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function appStatusMeta(
  status: string,
  isZh: boolean,
): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  const s = (status || '').toLowerCase()
  if (s === 'approved') return { label: isZh ? '已通过' : 'Approved', tone: 'success' }
  if (s === 'pending') return { label: isZh ? '审核中' : 'Pending', tone: 'warning' }
  if (s === 'rejected') return { label: isZh ? '已拒绝' : 'Rejected', tone: 'danger' }
  return { label: status || '—', tone: 'neutral' }
}

const SUBSITE_APPLY_DRAFT_KEY = 'ohlao:draft:subsite-apply'

interface SubsiteApplyDraft {
  siteName: string
  applyReason: string
}

function isSubsiteApplyDraft(raw: unknown): raw is SubsiteApplyDraft {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  return typeof obj.siteName === 'string' && typeof obj.applyReason === 'string'
}

function SubsiteApplyContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const isSubsite = useAppStore((s) => s.isSubsite)

  const savedDraft = useMemo(
    () =>
      readStorageJson<SubsiteApplyDraft>(
        'session',
        SUBSITE_APPLY_DRAFT_KEY,
        { siteName: '', applyReason: '' },
        isSubsiteApplyDraft,
      ),
    [],
  )
  const [siteName, setSiteName] = useState(savedDraft.siteName)
  const [applyReason, setApplyReason] = useState(savedDraft.applyReason)
  const [submitting, setSubmitting] = useState(false)
  const [feeConfirmOpen, setFeeConfirmOpen] = useState(false)

  useEffect(() => {
    if (!siteName.trim() && !applyReason.trim()) {
      removeStorageKey('session', SUBSITE_APPLY_DRAFT_KEY)
      return
    }
    writeStorageJson<SubsiteApplyDraft>('session', SUBSITE_APPLY_DRAFT_KEY, {
      siteName,
      applyReason,
    })
  }, [applyReason, siteName])

  const query = useQuery({
    queryKey: ['subsite-application-status'],
    enabled: !isSubsite,
    queryFn: ({ signal }) => subsiteApplyDomain.getStatus(signal),
  })

  const statusView = query.data
  const requiresBalanceFee = Boolean(
    statusView && !statusView.meets_cumulative_recharge && statusView.required_balance_fee > 0,
  )
  const canSubmitNow = Boolean(
    statusView?.can_apply && !submitting && siteName.trim() && applyReason.trim(),
  )

  async function doSubmit() {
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
      removeStorageKey('session', SUBSITE_APPLY_DRAFT_KEY)
      setFeeConfirmOpen(false)
      await query.refetch()
      toast.notify({ title: isZh ? '分站申请已提交' : 'Application submitted', tone: 'success' })
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : isZh
              ? '提交失败'
              : 'Submit failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmitNow) return
    if (requiresBalanceFee) {
      setFeeConfirmOpen(true)
      return
    }
    void doSubmit()
  }

  const actions = useMemo(
    () => (
      <button
        type="button"
        className="btn btn-secondary"
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        <RefreshCw size={15} className={query.isFetching ? 'animate-spin' : undefined} />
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
      ) : query.isError && !statusView ? (
        <div className="pearl-account-surface pearl-account-error-state" role="alert">
          <span>{isZh ? '分站申请信息加载失败，请重试。' : 'Failed to load subsite application status.'}</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void query.refetch()}>
            {t('common.tryAgain')}
          </button>
        </div>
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
          <div className="b3-grid-2" style={{ alignItems: 'start' }}>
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

              {statusView.latest_application && (() => {
                const st = appStatusMeta(statusView.latest_application.status, isZh)
                return (
                  <section className="pearl-account-surface b3-pad">
                    <h2 style={{ margin: '0 0 8px', fontSize: 'var(--fs-title)' }}>{t('subsite.apply.latestAppTitle')}</h2>
                    <div className="b3-row" style={{ gap: 8 }}>
                      <strong style={{ fontSize: 'var(--fs-body)' }}>{statusView.latest_application.site_name}</strong>
                      <UiBadge variant="dot" tone={st.tone}>
                        {st.label}
                      </UiBadge>
                    </div>
                    {statusView.latest_application.review_note && (
                      <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {statusView.latest_application.review_note}
                      </p>
                    )}
                    <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {formatDateTime(statusView.latest_application.created_at)}
                    </p>
                  </section>
                )
              })()}
            </div>

            <section className="pearl-account-surface b3-pad">
              <h2 style={{ margin: '0 0 14px', fontSize: 'var(--fs-title)' }}>{t('subsite.apply.formTitle')}</h2>
              <form onSubmit={handleFormSubmit} className="b3-stack">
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
                {requiresBalanceFee && canSubmitNow ? (
                  <UiPopconfirm
                    tone="warning"
                    open={feeConfirmOpen}
                    onOpenChange={setFeeConfirmOpen}
                    title={
                      isZh
                        ? `确认扣除 ${fmtUsd(statusView.required_balance_fee)} 并提交申请？`
                        : `Deduct ${fmtUsd(statusView.required_balance_fee)} and submit?`
                    }
                    description={
                      isZh
                        ? `提交后将从当前账户余额扣除 ${fmtUsd(statusView.required_balance_fee)} 作为分站开通费。`
                        : `${fmtUsd(statusView.required_balance_fee)} will be deducted from your current balance to submit this application.`
                    }
                    confirmLabel={isZh ? '确认扣费并提交' : 'Confirm & Submit'}
                    cancelLabel={t('common.cancel')}
                    loading={submitting}
                    disabled={submitting}
                    onConfirm={() => void doSubmit()}
                    trigger={
                      <button type="button" className="btn btn-primary">
                        {t('subsite.apply.submitWithFee', { fee: fmtUsd(statusView.required_balance_fee) })}
                      </button>
                    }
                  />
                ) : (
                  <button type="submit" className="btn btn-primary" disabled={!canSubmitNow}>
                    {submitting
                      ? isZh
                        ? '提交中…'
                        : 'Submitting…'
                      : requiresBalanceFee
                        ? t('subsite.apply.submitWithFee', { fee: fmtUsd(statusView.required_balance_fee) })
                        : t('subsite.apply.submitBtn')}
                  </button>
                )}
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
