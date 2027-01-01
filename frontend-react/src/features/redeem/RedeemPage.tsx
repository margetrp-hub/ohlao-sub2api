/**
 * /redeem — 1:1 mirror of Vue RedeemView.vue + RedeemPanel.vue.
 */
import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Gift, LoaderCircle } from 'lucide-react'
import { UiSkeleton, useToast } from '@ai-design-system/react/primitives'
import { UiSuccessCheck } from '@ai-design-system/react/kinetic'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlPagination } from '@/components/PearlPagination'
import { dashboardDomain } from '@/api/domains/dashboard'
import { redeemDomain, type RedeemResult } from '@/api/domains/redeem'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/lib/format'

export function RedeemPanel() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const contactInfo = useAppStore((s) => s.contactInfo)

  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<RedeemResult | null>(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [rulesOpen, setRulesOpen] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth > 768,
  )
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const historyQuery = useQuery({
    queryKey: ['redeem-history', page, pageSize],
    queryFn: ({ signal }) => redeemDomain.getHistory(page, pageSize, signal),
  })

  const bonusWalletsQuery = useQuery({
    queryKey: ['dashboard-bonus-wallets'],
    queryFn: ({ signal }) => dashboardDomain.listMyBonusWallets(signal).catch(() => []),
  })

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = code.trim()
    if (!trimmed || submitting) return
    setSubmitting(true)
    setErrorMsg('')
    setResult(null)
    try {
      const res = await redeemDomain.redeem(trimmed)
      setResult(res)
      setCode('')
      toast.notify({
        title: t('redeem.redeemSuccess'),
        description: res.message || undefined,
        tone: 'success',
      })
      await Promise.all([
        refreshUser().catch(() => null),
        queryClient.invalidateQueries({ queryKey: ['redeem-history'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-bonus-wallets'] }),
      ])
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('redeem.redeemFailed')
      setErrorMsg(msg)
      toast.notify({ title: msg, tone: 'danger' })
    } finally {
      setSubmitting(false)
    }
  }

  const history = historyQuery.data?.items ?? []
  const bonusWallets = bonusWalletsQuery.data ?? []

  return (
    <div className="pearl-redeem-layout">
        <div className="pearl-redeem-entry">
          <section className="pearl-redeem-balance">
            <svg className="pearl-card-topo" viewBox="0 0 320 180" preserveAspectRatio="none" aria-hidden="true">
              <path d="M-20 150 C 60 95, 140 175, 220 105 T 350 45" fill="none" stroke="currentColor" strokeWidth="1" />
              <path d="M-20 110 C 75 55, 155 140, 245 68 T 350 15" fill="none" stroke="currentColor" strokeWidth="0.9" />
              <circle cx="272" cy="42" r="26" fill="none" stroke="currentColor" strokeWidth="0.85" strokeDasharray="3 4" />
            </svg>
            <span>{t('redeem.currentBalance')}</span>
            <strong>
              {typeof user?.balance === 'number'
                ? `$${user.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : '—'}
            </strong>
            <div className="pearl-redeem-balance-footer">
              <span>{t('redeem.concurrency')}</span>
              <span>
                {user?.concurrency ?? '—'} {t('redeem.requests')}
              </span>
            </div>
          </section>

          {bonusWallets.length > 0 && (
            <section className="pearl-account-surface b3-pad b3-stack">
              <strong style={{ fontSize: 'var(--fs-sm)' }}>{t('redeem.subsiteBonusWalletTitle')}</strong>
              {bonusWallets.map((bw) => (
                <div key={bw.subsite_id} className="b3-between b3-soft-box">
                  <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                    {bw.site_name || `#${bw.subsite_id}`}
                  </span>
                  <strong className="font-mono" style={{ color: 'var(--accent)' }}>
                    ${bw.balance.toFixed(2)}
                  </strong>
                </div>
              ))}
            </section>
          )}

          <div className="pearl-account-surface">
            <div className="pearl-redeem-form">
              <form onSubmit={(e) => void handleSubmit(e)} className="b3-stack">
                <div className="b3-field">
                  <label htmlFor="redeem-code-input">{t('redeem.redeemCodeLabel')}</label>
                  <div className="b3-row" style={{ gap: 8 }}>
                    <Gift size={16} style={{ color: 'var(--muted)' }} />
                    <input
                      id="redeem-code-input"
                      type="text"
                      required
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value)
                        if (errorMsg) setErrorMsg('')
                      }}
                      placeholder={t('redeem.redeemCodePlaceholder')}
                      disabled={submitting}
                      className="input"
                      style={{ flex: 1 }}
                    />
                  </div>
                  <p className="input-hint">{t('redeem.redeemCodeHint')}</p>
                </div>
                <button
                  type="submit"
                  disabled={!code.trim() || submitting}
                  className="btn btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  {submitting ? (
                    <LoaderCircle size={16} className="pearl-payment-spinner" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  )}
                  <span>{submitting ? t('redeem.redeeming') : t('redeem.redeemButton')}</span>
                </button>
              </form>
            </div>
          </div>

          {result && (
            <div className="pearl-account-surface b3-pad" role="status">
              <div className="b3-row" style={{ alignItems: 'flex-start' }}>
                <UiSuccessCheck size={30} tone="success" label={t('redeem.redeemSuccess')} />
                <div className="b3-stack" style={{ gap: 6, flex: 1 }}>
                  <strong style={{ color: 'var(--success)' }}>{t('redeem.redeemSuccess')}</strong>
                  <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>{result.message}</p>
                  {result.new_balance !== undefined && (
                    <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>
                      {t('redeem.newBalance')}: <strong>${result.new_balance.toFixed(2)}</strong>
                    </p>
                  )}
                  <div className="b3-row" style={{ marginTop: 6 }}>
                    <PlaneLink to="/keys/connect" className="btn btn-primary btn-sm">
                      {isZh ? '立即接入' : 'Start Connecting'}
                    </PlaneLink>
                    <PlaneLink to="/keys" className="btn btn-secondary btn-sm">
                      {isZh ? '管理 API 密钥' : 'Manage API Keys'}
                    </PlaneLink>
                  </div>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="pearl-callout pearl-callout--danger" role="alert" style={{ padding: '12px 14px' }}>
              <strong>{t('redeem.redeemFailed')}</strong>
              <p style={{ margin: '6px 0 0', fontSize: 'var(--fs-body)' }}>{errorMsg}</p>
            </div>
          )}

          <details
            open={rulesOpen}
            onToggle={(e) => setRulesOpen(e.currentTarget.open)}
            className="pearl-redeem-rules"
            aria-label={t('redeem.aboutCodes')}
          >
            <summary>{t('redeem.aboutCodes')}</summary>
            <div>
              <ul style={{ paddingLeft: 18, margin: 0, display: 'grid', gap: 6 }}>
                <li>{t('redeem.codeRule1')}</li>
                <li>{t('redeem.codeRule2')}</li>
                <li>
                  {t('redeem.codeRule3')} {contactInfo && <span>{contactInfo}</span>}
                </li>
                <li>{t('redeem.codeRule4')}</li>
              </ul>
            </div>
          </details>
        </div>

        <section className="pearl-account-surface pearl-redeem-history">
          <div className="pearl-account-section-heading">
            <h2>{t('redeem.recentActivity')}</h2>
            {(historyQuery.data?.total ?? 0) > 0 && (
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {isZh ? `共 ${historyQuery.data?.total} 条` : `${historyQuery.data?.total} total`}
              </span>
            )}
          </div>
          <div className="pearl-redeem-history-body">
            {historyQuery.isLoading ? (
              <div style={{ padding: 18 }}>
                <UiSkeleton variant="lines" lines={5} label={t('common.loading')} />
              </div>
            ) : historyQuery.isError ? (
              <div className="b3-stack" style={{ padding: 24, alignItems: 'center' }} role="alert">
                <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>{t('redeem.historyLoadFailed')}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void historyQuery.refetch()}
                >
                  {isZh ? '重试' : 'Retry'}
                </button>
              </div>
            ) : history.length === 0 ? (
              <p style={{ padding: 32, textAlign: 'center', color: 'var(--muted)', fontSize: 'var(--fs-body)' }}>
                {t('redeem.historyWillAppear')}
              </p>
            ) : (
              <div className="pearl-redeem-history-list">
                {history.map((item) => (
                  <div key={item.id} className="pearl-redeem-history-row">
                    <div>
                      <strong className="font-mono" style={{ fontSize: 'var(--fs-body)' }}>
                        {item.code || item.notes || item.type}
                      </strong>
                      <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginTop: 2 }}>
                        {item.group?.name ? `${item.group.name} · ` : ''}
                        {formatDateTime(item.used_at || item.created_at)}
                      </div>
                    </div>
                    <strong
                      className="font-mono"
                      style={{ color: item.value >= 0 ? 'var(--success)' : 'var(--danger)' }}
                    >
                      {item.type.includes('concurrency')
                        ? `${item.value >= 0 ? '+' : ''}${item.value}`
                        : `${item.value >= 0 ? '+' : '-'}$${Math.abs(item.value).toFixed(2)}`}
                    </strong>
                  </div>
                ))}
              </div>
            )}
            {(historyQuery.data?.total ?? 0) > pageSize && (
              <PearlPagination
                page={page}
                pageSize={pageSize}
                total={historyQuery.data?.total ?? 0}
                onPageChange={setPage}
                onPageSizeChange={(s) => {
                  setPageSize(s)
                  setPage(1)
                }}
              />
            )}
          </div>
        </section>
      </div>
  )
}

function RedeemContent() {
  const { t } = useLocale()
  return (
    <PearlAccountPage title={t('nav.redeem')}>
      <RedeemPanel />
    </PearlAccountPage>
  )
}

export function RedeemPage() {
  return (
    <PearlWorkspaceShell>
      <RedeemContent />
    </PearlWorkspaceShell>
  )
}
