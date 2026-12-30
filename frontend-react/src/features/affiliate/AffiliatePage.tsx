/**
 * /affiliate — 1:1 mirror of Vue AffiliateView.vue.
 * Also exports AffiliatePanel for embedding inside /activities.
 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, DollarSign, ReceiptText, Users } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { affiliateDomain } from '@/api/domains/affiliate'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/lib/format'

function fmtUsd(v: number | null | undefined): string {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function AffiliatePanel({ onOpenRebates }: { onOpenRebates?: () => void }) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const [transferring, setTransferring] = useState(false)

  const query = useQuery({
    queryKey: ['affiliate-detail'],
    queryFn: ({ signal }) => affiliateDomain.getDetail(signal),
  })

  const detail = query.data
  const affCode = String(detail?.aff_code || '').trim()
  const inviteLink = useMemo(() => {
    if (!affCode) return ''
    if (typeof window === 'undefined') return `/register?aff=${encodeURIComponent(affCode)}`
    return `${window.location.origin}/register?aff=${encodeURIComponent(affCode)}`
  }, [affCode])

  const formattedRate = useMemo(() => {
    const rounded = Math.round((detail?.effective_rebate_rate_percent ?? 0) * 100) / 100
    return Number.isInteger(rounded) ? String(rounded) : String(rounded)
  }, [detail?.effective_rebate_rate_percent])

  async function copy(val: string, msg: string) {
    if (!val) return
    try {
      await navigator.clipboard.writeText(val)
      toast.notify({ title: msg, tone: 'success' })
    } catch {
      toast.notify({ title: t('common.copyFailed'), tone: 'danger' })
    }
  }

  async function handleTransfer() {
    if (!detail || detail.aff_quota <= 0 || transferring) return
    setTransferring(true)
    try {
      const res = await affiliateDomain.transferQuota()
      toast.notify({
        title: t('affiliate.transfer.success', { amount: fmtUsd(res.transferred_quota) }),
        tone: 'success',
      })
      await Promise.all([query.refetch(), refreshUser().catch(() => null)])
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('affiliate.transferFailed'),
        tone: 'danger',
      })
    } finally {
      setTransferring(false)
    }
  }

  if (query.isLoading) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }} role="status">
        {t('common.loading')}
      </div>
    )
  }

  if (!detail) {
    return (
      <div className="pearl-account-error-state" role="alert">
        <span>{t('affiliate.loadFailed')}</span>
        <button type="button" className="btn btn-secondary" onClick={() => void query.refetch()}>
          {t('common.tryAgain')}
        </button>
      </div>
    )
  }

  return (
    <div className="b3-stack">
      <div className="pearl-affiliate-layout">
        <section className="pearl-account-surface pearl-affiliate-invite">
          <h2>{t('affiliate.inviteLink')}</h2>
          <div className="pearl-affiliate-code-fields">
            <div>
              <p className="pearl-account-kicker">{t('affiliate.yourCode')}</p>
              <div className="pearl-affiliate-code-field">
                <code title={affCode || undefined}>{affCode || '—'}</code>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!affCode}
                  onClick={() => void copy(affCode, t('affiliate.codeCopied'))}
                >
                  <Copy size={14} />
                  {t('affiliate.copyCode')}
                </button>
              </div>
            </div>
            <div>
              <p className="pearl-account-kicker">{t('affiliate.inviteLink')}</p>
              <div className="pearl-affiliate-code-field">
                <code title={inviteLink || undefined}>{inviteLink || '—'}</code>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!inviteLink}
                  onClick={() => void copy(inviteLink, t('affiliate.linkCopied'))}
                >
                  <Copy size={14} />
                  {t('affiliate.copyLink')}
                </button>
              </div>
            </div>
          </div>
          <details className="pearl-affiliate-rules">
            <summary>{t('affiliate.tips.title')}</summary>
            <ul>
              <li>{t('affiliate.tips.line1')}</li>
              <li>{t('affiliate.tips.line2', { rate: `${formattedRate}%` })}</li>
              <li>{t('affiliate.tips.line3')}</li>
              {detail.aff_frozen_quota > 0 && <li>{t('affiliate.tips.line4')}</li>}
            </ul>
          </details>
        </section>

        <section className="pearl-affiliate-summary">
          <svg
            className="pearl-card-topo"
            viewBox="0 0 320 220"
            preserveAspectRatio="xMaxYMax slice"
            aria-hidden="true"
          >
            <g fill="none" stroke="currentColor" strokeWidth="1">
              <circle cx="290" cy="185" r="46" />
              <circle cx="290" cy="185" r="88" />
              <circle cx="290" cy="185" r="134" />
              <circle cx="290" cy="185" r="184" />
              <path d="M 10 38 C 110 88, 175 18, 310 68" strokeDasharray="3 5" opacity="0.7" />
              <path d="M 0 142 C 92 108, 178 164, 320 122" opacity="0.55" />
            </g>
          </svg>
          <p>{t('affiliate.stats.availableQuota')}</p>
          <strong>{fmtUsd(detail.aff_quota)}</strong>
          <dl>
            <div>
              <dt>{t('affiliate.stats.rebateRate')}</dt>
              <dd>{formattedRate}%</dd>
            </div>
            <div>
              <dt>{t('affiliate.stats.invitedUsers')}</dt>
              <dd>{(detail.aff_count ?? 0).toLocaleString()}</dd>
            </div>
            <div>
              <dt>{t('affiliate.stats.totalQuota')}</dt>
              <dd>{fmtUsd(detail.aff_history_quota)}</dd>
            </div>
            {(detail.aff_frozen_quota ?? 0) > 0 && (
              <div>
                <dt>{t('affiliate.stats.frozenQuota')}</dt>
                <dd>{fmtUsd(detail.aff_frozen_quota)}</dd>
              </div>
            )}
          </dl>
          <div className="pearl-affiliate-summary-actions">
            <button
              type="button"
              className="btn pearl-affiliate-transfer-btn"
              disabled={transferring || (detail.aff_quota ?? 0) <= 0}
              onClick={() => void handleTransfer()}
            >
              <DollarSign size={15} />
              <span>
                {transferring ? t('affiliate.transfer.transferring') : t('affiliate.transfer.button')}
              </span>
            </button>
            {(detail.aff_quota ?? 0) <= 0 && (
              <small className="pearl-affiliate-empty-hint">{t('affiliate.transfer.empty')}</small>
            )}
            {onOpenRebates && (
              <button
                type="button"
                className="btn pearl-affiliate-rebates-btn"
                onClick={onOpenRebates}
              >
                <ReceiptText size={14} />
                <span>{t('nav.cashbackHistory')}</span>
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="pearl-account-surface pearl-affiliate-invitees-card">
        <header className="pearl-account-section-heading">
          <h2>{t('affiliate.invitees.title')}</h2>
          <span>{Array.isArray(detail.invitees) ? detail.invitees.length : 0}</span>
        </header>
        {!Array.isArray(detail.invitees) || detail.invitees.length === 0 ? (
          <div className="pearl-empty-cta pearl-affiliate-empty-stage">
            <span className="pearl-affiliate-empty-icon" aria-hidden="true">
              <Users size={22} />
            </span>
            <p className="pearl-affiliate-empty-title">{t('affiliate.invitees.empty')}</p>
            <p className="pearl-affiliate-empty-desc">
              {isZh
                ? '分享上方专属邀请链接，好友注册并消费后返利将自动统计并可划转至余额。'
                : 'Share your invite link above; rebates accrue automatically once friends register and spend.'}
            </p>
            {inviteLink ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void copy(inviteLink, t('affiliate.linkCopied'))}
              >
                <Copy size={14} />
                <span>{t('affiliate.copyLink')}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="pearl-affiliate-table">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('affiliate.invitees.columns.email')}</th>
                  <th>{t('affiliate.invitees.columns.username')}</th>
                  <th style={{ textAlign: 'right' }}>{t('affiliate.invitees.columns.rebate')}</th>
                  <th>{t('affiliate.invitees.columns.joinedAt')}</th>
                </tr>
              </thead>
              <tbody>
                {detail.invitees.map((item) => (
                  <tr key={item.user_id}>
                    <td>{item.email || '—'}</td>
                    <td>{item.username || '—'}</td>
                    <td style={{ textAlign: 'right', color: 'var(--success)', fontWeight: 600 }}>
                      {fmtUsd(item.total_rebate)}
                    </td>
                    <td>{formatDateTime(item.created_at) || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function AffiliatePageContent() {
  const { t } = useLocale()
  const actions = useMemo(
    () => (
      <div className="b3-row">
        <PlaneLink to="/affiliate/rebates" className="btn btn-secondary">
          <ReceiptText size={15} />
          {t('nav.cashbackHistory')}
        </PlaneLink>
      </div>
    ),
    [t],
  )
  return (
    <PearlAccountPage title={t('affiliate.title')} actions={actions}>
      <AffiliatePanel />
    </PearlAccountPage>
  )
}

export function AffiliatePage() {
  return (
    <PearlWorkspaceShell>
      <AffiliatePageContent />
    </PearlWorkspaceShell>
  )
}
