import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Copy, Search } from 'lucide-react'
import { UiBadge, UiDialog, UiSegmentedControl, UiSelect, useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'
import { PearlPagination } from '@/components/PearlPagination'
import {
  subsiteAdminDomain,
  type SubsiteCommissionLedgerItem,
  type SubsiteOrderItem,
  type SubsiteRedeemCodeItem,
  type SubsiteRedeemCodeSummary,
  type SubsiteUsageDailyItem,
} from '@/api/domains/subsiteAdmin'
import {
  SubsiteWorkspaceShell,
  extractErrorCode,
  extractErrorText,
  formatCommission,
  formatMoney,
  formatSubsiteDateTime,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

type FinanceSubTab = 'wallet' | 'redeemCodes' | 'bonusCodes' | 'orders'

const EMPTY_SUMMARY: SubsiteRedeemCodeSummary = {
  total_count: 0,
  unused_count: 0,
  used_count: 0,
  unused_face_amount: 0,
}

function SubsiteFinanceContent({
  registerRefresh,
}: {
  registerRefresh: (fn: () => Promise<void>) => void
}) {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const ownerMainBalance = useAuthStore((s) => Number(s.user?.balance ?? 0))
  const refreshAuthUser = useAuthStore((s) => s.refreshUser)
  const {
    overview,
    isReadOnly,
    loadOverview,
    setOverviewDirect,
    ledgerSourceLabel,
    ledgerStatusLabel,
    redeemStatusLabel,
    orderStatusLabel,
    orderTypeLabel,
    paymentTypeLabel,
  } = useSubsiteWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()

  const rawTab = searchParams.get('tab')
  const initialTab: FinanceSubTab =
    rawTab === 'redeemCodes' || rawTab === 'bonusCodes' || rawTab === 'orders' ? rawTab : 'wallet'
  const [subTab, setSubTab] = useState<FinanceSubTab>(initialTab)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)

  // Wallet & Ledger
  const [ledgerItems, setLedgerItems] = useState<SubsiteCommissionLedgerItem[]>([])
  const [ledgerSearch, setLedgerSearch] = useState('')
  const [ledgerPage, setLedgerPage] = useState(1)
  const [ledgerTotal, setLedgerTotal] = useState(0)
  const [usageDaily, setUsageDaily] = useState<SubsiteUsageDailyItem[]>([])
  const [transferForm, setTransferForm] = useState({ amount: '', note: '' })

  // Pre-funded Redeem Codes
  const [redeemCodes, setRedeemCodes] = useState<SubsiteRedeemCodeItem[]>([])
  const [redeemSummary, setRedeemSummary] = useState<SubsiteRedeemCodeSummary>(EMPTY_SUMMARY)
  const [redeemStatus, setRedeemStatus] = useState('')
  const [redeemSearch, setRedeemSearch] = useState('')
  const [redeemPage, setRedeemPage] = useState(1)
  const [redeemTotal, setRedeemTotal] = useState(0)
  const [mintedRedeem, setMintedRedeem] = useState<SubsiteRedeemCodeItem[]>([])
  const [redeemForm, setRedeemForm] = useState<{
    count: number
    value: number
    funding_source: 'wallet' | 'balance'
    expires_in_days: number
    notes: string
  }>({
    count: 5,
    value: 10,
    funding_source: 'wallet',
    expires_in_days: 30,
    notes: '',
  })

  // Zero-cost Bonus Codes (SN-)
  const [bonusCodes, setBonusCodes] = useState<SubsiteRedeemCodeItem[]>([])
  const [bonusSummary, setBonusSummary] = useState<SubsiteRedeemCodeSummary>(EMPTY_SUMMARY)
  const [bonusStatus, setBonusStatus] = useState('')
  const [bonusSearch, setBonusSearch] = useState('')
  const [bonusPage, setBonusPage] = useState(1)
  const [bonusTotal, setBonusTotal] = useState(0)
  const [mintedBonus, setMintedBonus] = useState<SubsiteRedeemCodeItem[]>([])
  const [bonusForm, setBonusForm] = useState({
    count: 5,
    amount_per_code: 10,
    expires_in_days: 30,
    notes: '',
  })

  const [pendingRevoke, setPendingRevoke] = useState<{
    kind: 'redeem' | 'bonus'
    item: SubsiteRedeemCodeItem
  } | null>(null)

  // Downstream Orders + Refund initial review
  const [orders, setOrders] = useState<SubsiteOrderItem[]>([])
  const [orderStatus, setOrderStatus] = useState('')
  const [orderSearch, setOrderSearch] = useState(searchParams.get('search')?.trim() || '')
  const [ordersPage, setOrdersPage] = useState(1)
  const [ordersTotal, setOrdersTotal] = useState(0)
  const [reviewTarget, setReviewTarget] = useState<SubsiteOrderItem | null>(null)
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject'>('approve')
  const [reviewNote, setReviewNote] = useState('')

  const available = Number(overview?.wallet?.available_commission ?? 0)
  const debtBalance = Number(overview?.wallet?.debt_balance ?? 0)
  const transferLocked = saving || isReadOnly || debtBalance > 0
  const transferError = useMemo(() => {
    const raw = transferForm.amount
    if (!raw) return ''
    if (!/^(?:\d+|\d*\.\d{1,8})$/.test(raw) || Number(raw) <= 0) {
      return t('subsite.workspace.wallet.invalidAmount')
    }
    if (Number(raw) > available) {
      return t('subsite.workspace.wallet.exceedsAvailable', {
        amount: formatCommission(available),
      })
    }
    return ''
  }, [available, t, transferForm.amount])
  const canTransfer = !transferLocked && Boolean(transferForm.amount) && !transferError

  const redeemBatchTotal = Math.max(
    0,
    (Number(redeemForm.count) || 0) * (Number(redeemForm.value) || 0),
  )
  const selectedRedeemBalance =
    redeemForm.funding_source === 'balance' ? ownerMainBalance : available
  const isRedeemInsufficient =
    redeemBatchTotal > 0 && redeemBatchTotal > selectedRedeemBalance + 0.0001

  const loadWalletData = useCallback(
    async (page = 1, qOverride?: string) => {
      const target = Math.max(1, page)
      const q = (qOverride !== undefined ? qOverride : ledgerSearch).trim()
      setLoading(true)
      try {
        const [ledgerRes, dailyRes] = await Promise.all([
          subsiteAdminDomain.listCommissionLedger({ page: target, page_size: 30, search: q }),
          subsiteAdminDomain.getUsageSummary(14),
        ])
        setLedgerItems(ledgerRes.items || [])
        setLedgerTotal(ledgerRes.total || 0)
        setLedgerPage(ledgerRes.page || target)
        setUsageDaily(dailyRes || [])
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load commission ledger'),
        })
      } finally {
        setLoading(false)
      }
    },
    [ledgerSearch, toast],
  )

  const loadRedeemCodes = useCallback(
    async (page = 1, statusOverride?: string, qOverride?: string) => {
      const target = Math.max(1, page)
      setLoading(true)
      try {
        const res = await subsiteAdminDomain.listRedeemCodes({
          page: target,
          page_size: 20,
          status: statusOverride !== undefined ? statusOverride : redeemStatus,
          search: (qOverride !== undefined ? qOverride : redeemSearch).trim(),
        })
        setRedeemCodes(res.items || [])
        setRedeemTotal(res.total || 0)
        setRedeemPage(res.page || target)
        if (res.summary) setRedeemSummary(res.summary)
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load redeem codes'),
        })
      } finally {
        setLoading(false)
      }
    },
    [redeemSearch, redeemStatus, toast],
  )

  const loadBonusCodes = useCallback(
    async (page = 1, statusOverride?: string, qOverride?: string) => {
      const target = Math.max(1, page)
      setLoading(true)
      try {
        const res = await subsiteAdminDomain.listBonusCodes({
          page: target,
          page_size: 20,
          status: statusOverride !== undefined ? statusOverride : bonusStatus,
          search: (qOverride !== undefined ? qOverride : bonusSearch).trim(),
        })
        setBonusCodes(res.items || [])
        setBonusTotal(res.total || 0)
        setBonusPage(res.page || target)
        if (res.summary) setBonusSummary(res.summary)
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load bonus codes'),
        })
      } finally {
        setLoading(false)
      }
    },
    [bonusSearch, bonusStatus, toast],
  )

  const loadOrders = useCallback(
    async (page = 1, statusOverride?: string, qOverride?: string) => {
      const target = Math.max(1, page)
      setLoading(true)
      try {
        const res = await subsiteAdminDomain.listOrders({
          page: target,
          page_size: 20,
          status: statusOverride !== undefined ? statusOverride : orderStatus,
          search: (qOverride !== undefined ? qOverride : orderSearch).trim(),
        })
        setOrders(res.items || [])
        setOrdersTotal(res.total || 0)
        setOrdersPage(res.page || target)
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Failed to load orders'),
        })
      } finally {
        setLoading(false)
      }
    },
    [orderSearch, orderStatus, toast],
  )

  const loadTab = useCallback(
    async (tab: FinanceSubTab) => {
      if (tab === 'wallet') await loadWalletData(1)
      else if (tab === 'redeemCodes') await loadRedeemCodes(1)
      else if (tab === 'bonusCodes') await loadBonusCodes(1)
      else await loadOrders(1)
    },
    [loadBonusCodes, loadOrders, loadRedeemCodes, loadWalletData],
  )

  const bootedRef = useRef(false)
  useEffect(() => {
    if (!overview || bootedRef.current) return
    bootedRef.current = true
    void loadTab(subTab)
  }, [loadTab, overview, subTab])

  useEffect(() => {
    registerRefresh(async () => {
      const data = await loadOverview(true)
      if (data) await loadTab(subTab)
    })
  }, [loadOverview, loadTab, registerRefresh, subTab])

  const switchTab = (tab: FinanceSubTab) => {
    setSubTab(tab)
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
    void loadTab(tab)
  }

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.notify({ tone: 'success', title: t('subsite.common.copied') })
    } catch {
      toast.notify({ tone: 'danger', title: isZh ? '复制失败' : 'Copy failed' })
    }
  }

  const handleThaw = async () => {
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.thawDueCommissions()
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.wallet.thawDone', {
          count: res.thawed_count,
          amount: formatCommission(res.thawed_amount),
        }),
      })
      await Promise.all([loadOverview(true), loadWalletData(1)])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to thaw commissions'),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleTransferToBalance = async () => {
    if (!canTransfer) return
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.transferCommissionToBalance(
        Number(transferForm.amount),
        transferForm.note.trim(),
      )
      setTransferForm({ amount: '', note: '' })
      setOverviewDirect((o) => (o ? { ...o, wallet: res.wallet } : o))
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.wallet.transferSuccess', {
          balance: formatCommission(res.new_user_balance),
        }),
      })
      await Promise.all([
        loadOverview(true),
        loadWalletData(1).catch(() =>
          toast.notify({ tone: 'warning', title: t('subsite.workspace.wallet.refreshFailed') }),
        ),
        refreshAuthUser().catch(() => undefined),
      ])
    } catch (err) {
      if (extractErrorCode(err) === 'SUBSITE_INSUFFICIENT_BALANCE') {
        setTransferForm((f) => ({ ...f, amount: '' }))
        await loadOverview(false)
        toast.notify({ tone: 'danger', title: t('subsite.workspace.wallet.balanceChanged') })
      } else {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, 'Transfer failed'),
        })
      }
    } finally {
      setSaving(false)
    }
  }

  const handleIssueRedeem = async () => {
    if (isRedeemInsufficient) return
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.issueRedeemCodes({
        count: redeemForm.count,
        value: redeemForm.value,
        funding_source: redeemForm.funding_source,
        expires_in_days: redeemForm.expires_in_days,
        notes: redeemForm.notes.trim(),
      })
      const codes = res.codes || []
      setMintedRedeem(codes)
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.redeem.issueSuccess', { count: codes.length }),
      })
      await Promise.all([
        loadOverview(true),
        loadRedeemCodes(1),
        refreshAuthUser().catch(() => undefined),
      ])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to issue redeem codes'),
      })
    } finally {
      setSaving(false)
    }
  }

  const handleIssueBonus = async () => {
    setSaving(true)
    try {
      const expiresAt =
        bonusForm.expires_in_days > 0
          ? new Date(Date.now() + bonusForm.expires_in_days * 86400 * 1000).toISOString()
          : null
      const codes =
        (await subsiteAdminDomain.issueBonusCodes({
          count: bonusForm.count,
          amount_per_code: bonusForm.amount_per_code,
          expires_at: expiresAt,
          notes: bonusForm.notes.trim(),
        })) || []
      setMintedBonus(codes)
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.redeem.issueSuccess', { count: codes.length }),
      })
      await Promise.all([loadOverview(true), loadBonusCodes(1)])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to issue bonus codes'),
      })
    } finally {
      setSaving(false)
    }
  }

  const confirmRevoke = async () => {
    const target = pendingRevoke
    if (!target) return
    setPendingRevoke(null)
    setSaving(true)
    try {
      if (target.kind === 'redeem') {
        await subsiteAdminDomain.revokeRedeemCode(target.item.id)
        toast.notify({ tone: 'success', title: t('subsite.workspace.redeem.revokedSuccess') })
        await Promise.all([
          loadOverview(true),
          loadRedeemCodes(redeemPage),
          refreshAuthUser().catch(() => undefined),
        ])
      } else {
        await subsiteAdminDomain.revokeBonusCode(target.item.id)
        toast.notify({ tone: 'success', title: t('subsite.workspace.bonusCodes.revokedSuccess') })
        await loadBonusCodes(bonusPage)
      }
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to revoke code'),
      })
    } finally {
      setSaving(false)
    }
  }

  const submitRefundReview = async () => {
    if (!reviewTarget) return
    if (reviewAction === 'reject' && !reviewNote.trim()) return
    setSaving(true)
    try {
      await subsiteAdminDomain.reviewOrderRefund(reviewTarget.id, {
        action: reviewAction,
        note: reviewNote.trim(),
      })
      toast.notify({ tone: 'success', title: t('subsite.workspace.orders.reviewSuccess') })
      setReviewTarget(null)
      await loadOrders(ordersPage)
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to submit refund review'),
      })
    } finally {
      setSaving(false)
    }
  }

  const reviewLabel = (status?: string) => {
    switch (status) {
      case 'pending_subsite':
        return t('payment.orders.reviewPendingSubsite')
      case 'subsite_approved':
        return t('payment.orders.reviewSubsiteApproved')
      case 'subsite_rejected':
        return t('payment.orders.reviewSubsiteRejected')
      case 'escalated_to_admin':
        return t('payment.orders.reviewEscalatedToAdmin')
      default:
        return ''
    }
  }

  if (!overview) return null

  return (
    <div className="subsite-stack">
      <div className="subsite-between">
        <UiSegmentedControl
          value={subTab}
          label={t('nav.subsiteFinance')}
          options={[
            { value: 'wallet', label: t('subsite.workspace.tabs.wallet') },
            { value: 'redeemCodes', label: t('subsite.workspace.tabs.redeemCodes') },
            { value: 'bonusCodes', label: t('subsite.workspace.tabs.bonusCodes') },
            { value: 'orders', label: t('subsite.workspace.tabs.orders') },
          ]}
          onValueChange={(v) => switchTab(v as FinanceSubTab)}
        />
      </div>

      {/* ==================== Tab 1: Wallet & Ledger ==================== */}
      {subTab === 'wallet' ? (
        <div className="subsite-stack">
          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-section-head">
              <div>
                <h2>{t('subsite.workspace.wallet.transferTitle')}</h2>
                <p>
                  {t('subsite.workspace.wallet.available')}: {formatCommission(available)} ·{' '}
                  {t('subsite.workspace.wallet.frozen')}:{' '}
                  {formatCommission(overview.wallet.frozen_commission)} ·{' '}
                  {t('subsite.workspace.wallet.totalWithdrawn')}:{' '}
                  {formatCommission(overview.wallet.total_withdrawn)}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={saving || isReadOnly}
                onClick={() => void handleThaw()}
              >
                {t('subsite.workspace.wallet.thawBtn')}
              </button>
            </div>

            {debtBalance > 0 ? (
              <div className="subsite-banner is-warning">
                {t('subsite.workspace.wallet.debtNotice', { debt: formatCommission(debtBalance) })}
              </div>
            ) : null}

            <div className="subsite-form-grid">
              <label className="subsite-field">
                <span>{t('subsite.workspace.wallet.transferAmount')}</span>
                <div className="subsite-inline-form">
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input"
                    value={transferForm.amount}
                    disabled={transferLocked}
                    onChange={(e) => setTransferForm((f) => ({ ...f, amount: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={transferLocked || available <= 0}
                    onClick={() =>
                      setTransferForm((f) => ({
                        ...f,
                        amount: available.toFixed(8).replace(/0+$/, '').replace(/\.$/, ''),
                      }))
                    }
                  >
                    {t('subsite.workspace.wallet.transferAll')}
                  </button>
                </div>
                {transferError ? (
                  <small style={{ color: 'var(--danger, #dc2626)' }}>{transferError}</small>
                ) : null}
              </label>
              <label className="subsite-field">
                <span>{t('subsite.workspace.wallet.transferNote')}</span>
                <input
                  type="text"
                  className="input"
                  value={transferForm.note}
                  disabled={transferLocked}
                  onChange={(e) => setTransferForm((f) => ({ ...f, note: e.target.value }))}
                />
              </label>
            </div>
            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!canTransfer}
                onClick={() => void handleTransferToBalance()}
              >
                {t('subsite.workspace.wallet.transferBtn')}
              </button>
            </div>
          </section>

          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-between">
              <h2 style={{ margin: 0, fontSize: 15 }}>{t('subsite.workspace.wallet.ledgerTitle')}</h2>
              <div className="subsite-inline-form">
                <input
                  type="search"
                  className="input"
                  style={{ minWidth: 260 }}
                  value={ledgerSearch}
                  placeholder={t('subsite.workspace.wallet.searchUserPlaceholder')}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadWalletData(1)
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void loadWalletData(1)}
                >
                  <Search size={14} />
                </button>
              </div>
            </div>

            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{t('subsite.workspace.wallet.sourceType')}</th>
                    <th>{t('subsite.workspace.wallet.userCol')}</th>
                    <th>{t('subsite.workspace.wallet.billedCol')}</th>
                    <th>{t('subsite.workspace.wallet.costCol')}</th>
                    <th>{t('subsite.workspace.wallet.spreadCol')}</th>
                    <th>{t('subsite.workspace.wallet.statusCol')}</th>
                    <th>{t('subsite.common.time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                        {loading ? t('subsite.common.loading') : t('subsite.common.empty')}
                      </td>
                    </tr>
                  ) : (
                    ledgerItems.map((row) => {
                      const netThaw = Math.max(
                        0,
                        Number(row.spread_amount || 0) -
                          Number(row.reversed_amount || 0) -
                          Number(row.absorbed_amount || 0),
                      )
                      return (
                        <tr key={row.id}>
                          <td data-cell="primary" data-label={t('subsite.workspace.wallet.sourceType')}>
                            <strong>{ledgerSourceLabel(row.source_type)}</strong>
                            {row.note ? <div className="subsite-muted-note">{row.note}</div> : null}
                          </td>
                          <td data-label={t('subsite.workspace.wallet.userCol')}>
                            {row.user_email || (row.user_id ? `#${row.user_id}` : '—')}
                          </td>
                          <td data-label={t('subsite.workspace.wallet.billedCol')} className="b3-mono">
                            {formatCommission(row.billed_amount)}
                          </td>
                          <td data-label={t('subsite.workspace.wallet.costCol')} className="b3-mono">
                            {formatCommission(row.platform_cost)}
                          </td>
                          <td data-label={t('subsite.workspace.wallet.spreadCol')} className="b3-mono">
                            <strong>{formatCommission(row.spread_amount)}</strong>
                            {(row.reversed_amount ?? 0) > 0 || (row.absorbed_amount ?? 0) > 0 ? (
                              <div className="subsite-muted-note">
                                {(row.reversed_amount ?? 0) > 0
                                  ? `${t('subsite.workspace.wallet.ledgerReversedShort', {
                                      amount: formatCommission(row.reversed_amount),
                                    })} `
                                  : ''}
                                {(row.absorbed_amount ?? 0) > 0
                                  ? `${t('subsite.workspace.wallet.ledgerAbsorbedShort', {
                                      amount: formatCommission(row.absorbed_amount),
                                    })} `
                                  : ''}
                                ·{' '}
                                {t('subsite.workspace.wallet.ledgerNetThawableShort', {
                                  amount: formatCommission(netThaw),
                                })}
                              </div>
                            ) : null}
                          </td>
                          <td data-label={t('subsite.workspace.wallet.statusCol')}>
                            <UiBadge
                              tone={
                                row.status === 'thawed' || row.status === 'settled'
                                  ? 'success'
                                  : row.status === 'reversed'
                                    ? 'danger'
                                    : 'warning'
                              }
                            >
                              {ledgerStatusLabel(row.status)}
                            </UiBadge>
                          </td>
                          <td data-label={t('subsite.common.time')} className="b3-mono">
                            {formatSubsiteDateTime(row.created_at)}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
            {ledgerTotal > 30 ? (
              <PearlPagination
                page={ledgerPage}
                pageSize={30}
                total={ledgerTotal}
                onPageChange={(p) => void loadWalletData(p)}
              />
            ) : null}
          </section>

          {usageDaily.length > 0 ? (
            <section className="pearl-account-surface subsite-pad subsite-stack">
              <h2 style={{ margin: 0, fontSize: 15 }}>{t('subsite.workspace.wallet.dailyTitle')}</h2>
              <div className="b3-table-wrap">
                <table className="b3-table">
                  <thead>
                    <tr>
                      <th>{t('subsite.workspace.wallet.dateCol')}</th>
                      <th>{t('subsite.workspace.wallet.requestsCol')}</th>
                      <th>{t('subsite.workspace.wallet.billedCol')}</th>
                      <th>{t('subsite.workspace.wallet.costCol')}</th>
                      <th>{t('subsite.workspace.wallet.spreadCol')}</th>
                      <th>{t('subsite.workspace.wallet.newUsersCol')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageDaily.map((d) => (
                      <tr key={d.bucket_date}>
                        <td data-cell="primary" data-label={t('subsite.workspace.wallet.dateCol')} className="b3-mono">
                          {d.bucket_date}
                        </td>
                        <td data-label={t('subsite.workspace.wallet.requestsCol')} className="b3-mono">
                          {d.requests.toLocaleString()}
                        </td>
                        <td data-label={t('subsite.workspace.wallet.billedCol')} className="b3-mono">
                          {formatCommission(d.billed_amount)}
                        </td>
                        <td data-label={t('subsite.workspace.wallet.costCol')} className="b3-mono">
                          {formatCommission(d.platform_cost)}
                        </td>
                        <td data-label={t('subsite.workspace.wallet.spreadCol')} className="b3-mono">
                          {formatCommission(d.spread_amount)}
                        </td>
                        <td data-label={t('subsite.workspace.wallet.newUsersCol')} className="b3-mono">
                          {d.new_users}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {/* ==================== Tab 2: Pre-funded Redeem Codes ==================== */}
      {subTab === 'redeemCodes' ? (
        <div className="subsite-stack">
          <dl className="subsite-metrics-4">
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.totalCount')}</dt>
              <dd className="b3-mono">{redeemSummary.total_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.unusedCount')}</dt>
              <dd className="b3-mono">{redeemSummary.unused_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.usedCount')}</dt>
              <dd className="b3-mono">{redeemSummary.used_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.unusedAmount')}</dt>
              <dd className="b3-mono">{formatMoney(redeemSummary.unused_face_amount)}</dd>
            </div>
          </dl>

          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-section-head">
              <div>
                <h2>{t('subsite.workspace.redeem.issueTitle')}</h2>
                <p>
                  {t('subsite.workspace.redeem.fundingSourceBalanceHint', {
                    balance: formatMoney(selectedRedeemBalance),
                  })}
                </p>
              </div>
            </div>

            {debtBalance > 0 && redeemForm.funding_source === 'wallet' ? (
              <div className="subsite-banner is-warning">
                {t('subsite.workspace.redeem.fundingDebtWarning', {
                  debt: formatCommission(debtBalance),
                })}
              </div>
            ) : null}

            <div className="subsite-form-grid">
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.countLabel')}</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  className="input"
                  value={redeemForm.count}
                  disabled={isReadOnly}
                  onChange={(e) => setRedeemForm((f) => ({ ...f, count: Number(e.target.value) }))}
                />
              </label>
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.valueLabel')}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="input"
                  value={redeemForm.value}
                  disabled={isReadOnly}
                  onChange={(e) => setRedeemForm((f) => ({ ...f, value: Number(e.target.value) }))}
                />
              </label>
              <div className="subsite-field">
                <span>{t('subsite.workspace.redeem.fundingLabel')}</span>
                <UiSelect
                  label={t('subsite.workspace.redeem.fundingLabel')}
                  hideLabel
                  value={redeemForm.funding_source}
                  disabled={isReadOnly}
                  options={[
                    {
                      value: 'wallet',
                      label: `${t('subsite.workspace.redeem.fundingWallet')} (${formatMoney(available)})`,
                    },
                    {
                      value: 'balance',
                      label: `${t('subsite.workspace.redeem.fundingBalance')} (${formatMoney(ownerMainBalance)})`,
                    },
                  ]}
                  onValueChange={(val) =>
                    setRedeemForm((f) => ({
                      ...f,
                      funding_source: val as 'wallet' | 'balance',
                    }))
                  }
                />
              </div>
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.expiresDaysLabel')}</span>
                <input
                  type="number"
                  min="0"
                  className="input"
                  value={redeemForm.expires_in_days}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    setRedeemForm((f) => ({ ...f, expires_in_days: Number(e.target.value) }))
                  }
                />
              </label>
              <label className="subsite-field subsite-span-full">
                <span>{t('subsite.workspace.redeem.notesLabel')}</span>
                <input
                  type="text"
                  className="input"
                  value={redeemForm.notes}
                  disabled={isReadOnly}
                  onChange={(e) => setRedeemForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
            </div>

            {isRedeemInsufficient ? (
              <div className="subsite-banner is-danger">
                {t('subsite.workspace.redeem.fundingSourceInsufficient', {
                  cost: formatMoney(redeemBatchTotal),
                })}
              </div>
            ) : null}

            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving || isReadOnly || redeemBatchTotal <= 0 || isRedeemInsufficient}
                onClick={() => void handleIssueRedeem()}
              >
                {t('subsite.workspace.redeem.issueBtn')} ({formatMoney(redeemBatchTotal)})
              </button>
            </div>

            {mintedRedeem.length > 0 ? (
              <div className="subsite-minted-box">
                <div className="subsite-between">
                  <strong>{t('subsite.workspace.redeem.mintedTitle')}</strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void copyText(mintedRedeem.map((c) => c.code).join('\n'))}
                  >
                    <Copy size={13} />
                    <span>{t('subsite.workspace.redeem.copyAll')}</span>
                  </button>
                </div>
                <div className="subsite-code-chips">
                  {mintedRedeem.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="subsite-copy-chip b3-mono"
                      onClick={() => void copyText(c.code)}
                    >
                      <span>{c.code}</span>
                      <Copy size={12} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-inline-form">
              <input
                type="search"
                className="input"
                value={redeemSearch}
                placeholder={t('subsite.workspace.redeem.searchPlaceholder')}
                onChange={(e) => setRedeemSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadRedeemCodes(1)
                }}
              />
              <UiSelect
                label={t('subsite.workspace.redeem.statusCol')}
                hideLabel
                style={{ width: 'auto' }}
                value={redeemStatus}
                options={[
                  { value: '', label: t('subsite.common.all') },
                  { value: 'unused', label: t('subsite.workspace.redeem.statusUnused') },
                  { value: 'used', label: t('subsite.workspace.redeem.statusUsed') },
                  { value: 'disabled', label: t('subsite.workspace.redeem.statusDisabled') },
                ]}
                onValueChange={(val) => {
                  setRedeemStatus(val)
                  void loadRedeemCodes(1, val)
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadRedeemCodes(1)}
              >
                <Search size={14} />
              </button>
            </div>

            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{t('subsite.workspace.redeem.codeCol')}</th>
                    <th>{t('subsite.workspace.redeem.valueCol')}</th>
                    <th>{t('subsite.workspace.redeem.fundingCol')}</th>
                    <th>{t('subsite.workspace.redeem.statusCol')}</th>
                    <th>{t('subsite.workspace.redeem.usedByCol')}</th>
                    <th>{t('subsite.workspace.redeem.expiresCol')}</th>
                    <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {redeemCodes.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                        {loading ? t('subsite.common.loading') : t('subsite.common.empty')}
                      </td>
                    </tr>
                  ) : (
                    redeemCodes.map((rc) => (
                      <tr key={rc.id}>
                        <td data-cell="primary" data-label={t('subsite.workspace.redeem.codeCol')} className="b3-mono">
                          <strong>{rc.code}</strong>
                          {rc.notes ? <div className="subsite-muted-note">{rc.notes}</div> : null}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.valueCol')} className="b3-mono">
                          {formatMoney(rc.value)}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.fundingCol')}>
                          {rc.funding === 'balance'
                            ? t('subsite.workspace.redeem.fundingBalance')
                            : t('subsite.workspace.redeem.fundingWallet')}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.statusCol')}>
                          <UiBadge tone={rc.status === 'unused' ? 'success' : 'neutral'}>
                            {redeemStatusLabel(rc.status)}
                          </UiBadge>
                        </td>
                        <td data-label={t('subsite.workspace.redeem.usedByCol')}>
                          {rc.used_email || '—'}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.expiresCol')} className="b3-mono">
                          {rc.expires_at ? formatSubsiteDateTime(rc.expires_at) : '—'}
                        </td>
                        <td data-cell="actions" data-label={t('subsite.common.actions')}>
                          <div className="b3-key-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void copyText(rc.code)}
                            >
                              <Copy size={13} />
                              <span>{t('subsite.common.copy')}</span>
                            </button>
                            {rc.status === 'unused' ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isReadOnly || saving}
                                onClick={() => setPendingRevoke({ kind: 'redeem', item: rc })}
                              >
                                {t('subsite.workspace.redeem.revokeBtn')}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {redeemTotal > 20 ? (
              <PearlPagination
                page={redeemPage}
                pageSize={20}
                total={redeemTotal}
                onPageChange={(p) => void loadRedeemCodes(p)}
              />
            ) : null}
          </section>
        </div>
      ) : null}

      {/* ==================== Tab 3: Zero-Cost Bonus Codes (SN-) ==================== */}
      {subTab === 'bonusCodes' ? (
        <div className="subsite-stack">
          <div className="subsite-banner is-warning">
            {t('subsite.workspace.bonusCodes.zeroCostHint')}
          </div>

          <dl className="subsite-metrics-4">
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.totalCount')}</dt>
              <dd className="b3-mono">{bonusSummary.total_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.unusedCount')}</dt>
              <dd className="b3-mono">{bonusSummary.unused_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.usedCount')}</dt>
              <dd className="b3-mono">{bonusSummary.used_count}</dd>
            </div>
            <div className="subsite-metric-box">
              <dt>{t('subsite.workspace.redeem.unusedAmount')}</dt>
              <dd className="b3-mono">{formatMoney(bonusSummary.unused_face_amount)}</dd>
            </div>
          </dl>

          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-section-head">
              <h2>{t('subsite.workspace.bonusCodes.issueTitle')}</h2>
              <UiBadge tone="success">{t('subsite.workspace.bonusCodes.costZeroBadge')}</UiBadge>
            </div>
            <div className="subsite-form-grid">
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.countLabel')}</span>
                <input
                  type="number"
                  min="1"
                  max="100"
                  className="input"
                  value={bonusForm.count}
                  disabled={isReadOnly}
                  onChange={(e) => setBonusForm((f) => ({ ...f, count: Number(e.target.value) }))}
                />
              </label>
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.valueLabel')}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  className="input"
                  value={bonusForm.amount_per_code}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    setBonusForm((f) => ({ ...f, amount_per_code: Number(e.target.value) }))
                  }
                />
              </label>
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.expiresDaysLabel')}</span>
                <input
                  type="number"
                  min="0"
                  className="input"
                  value={bonusForm.expires_in_days}
                  disabled={isReadOnly}
                  onChange={(e) =>
                    setBonusForm((f) => ({ ...f, expires_in_days: Number(e.target.value) }))
                  }
                />
              </label>
              <label className="subsite-field">
                <span>{t('subsite.workspace.redeem.notesLabel')}</span>
                <input
                  type="text"
                  className="input"
                  value={bonusForm.notes}
                  disabled={isReadOnly}
                  onChange={(e) => setBonusForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </label>
            </div>
            <div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving || isReadOnly || bonusForm.count < 1 || bonusForm.amount_per_code <= 0}
                onClick={() => void handleIssueBonus()}
              >
                {t('subsite.workspace.bonusCodes.issueBtn')}
              </button>
            </div>

            {mintedBonus.length > 0 ? (
              <div className="subsite-minted-box">
                <div className="subsite-between">
                  <strong>{t('subsite.workspace.redeem.mintedTitle')}</strong>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void copyText(mintedBonus.map((c) => c.code).join('\n'))}
                  >
                    <Copy size={13} />
                    <span>{t('subsite.workspace.redeem.copyAll')}</span>
                  </button>
                </div>
                <div className="subsite-code-chips">
                  {mintedBonus.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="subsite-copy-chip b3-mono"
                      onClick={() => void copyText(c.code)}
                    >
                      <span>{c.code}</span>
                      <Copy size={12} />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          <section className="pearl-account-surface subsite-pad subsite-stack">
            <div className="subsite-inline-form">
              <input
                type="search"
                className="input"
                value={bonusSearch}
                placeholder={t('subsite.workspace.redeem.searchPlaceholder')}
                onChange={(e) => setBonusSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void loadBonusCodes(1)
                }}
              />
              <UiSelect
                label={t('subsite.workspace.redeem.statusCol')}
                hideLabel
                style={{ width: 'auto' }}
                value={bonusStatus}
                options={[
                  { value: '', label: t('subsite.common.all') },
                  { value: 'unused', label: t('subsite.workspace.redeem.statusUnused') },
                  { value: 'used', label: t('subsite.workspace.redeem.statusUsed') },
                  { value: 'disabled', label: t('subsite.workspace.redeem.statusDisabled') },
                ]}
                onValueChange={(val) => {
                  setBonusStatus(val)
                  void loadBonusCodes(1, val)
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadBonusCodes(1)}
              >
                <Search size={14} />
              </button>
            </div>

            <div className="b3-table-wrap">
              <table className="b3-table">
                <thead>
                  <tr>
                    <th>{t('subsite.workspace.redeem.codeCol')}</th>
                    <th>{t('subsite.workspace.redeem.valueCol')}</th>
                    <th>{t('subsite.workspace.redeem.statusCol')}</th>
                    <th>{t('subsite.workspace.redeem.usedByCol')}</th>
                    <th>{t('subsite.workspace.redeem.expiresCol')}</th>
                    <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {bonusCodes.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                        {loading ? t('subsite.common.loading') : t('subsite.common.empty')}
                      </td>
                    </tr>
                  ) : (
                    bonusCodes.map((bc) => (
                      <tr key={bc.id}>
                        <td data-cell="primary" data-label={t('subsite.workspace.redeem.codeCol')} className="b3-mono">
                          <strong>{bc.code}</strong>
                          {bc.notes ? <div className="subsite-muted-note">{bc.notes}</div> : null}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.valueCol')} className="b3-mono">
                          {formatMoney(bc.value)}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.statusCol')}>
                          <UiBadge tone={bc.status === 'unused' ? 'success' : 'neutral'}>
                            {redeemStatusLabel(bc.status)}
                          </UiBadge>
                        </td>
                        <td data-label={t('subsite.workspace.redeem.usedByCol')}>
                          {bc.used_email || '—'}
                        </td>
                        <td data-label={t('subsite.workspace.redeem.expiresCol')} className="b3-mono">
                          {bc.expires_at ? formatSubsiteDateTime(bc.expires_at) : '—'}
                        </td>
                        <td data-cell="actions" data-label={t('subsite.common.actions')}>
                          <div className="b3-key-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void copyText(bc.code)}
                            >
                              <Copy size={13} />
                              <span>{t('subsite.common.copy')}</span>
                            </button>
                            {bc.status === 'unused' ? (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isReadOnly || saving}
                                onClick={() => setPendingRevoke({ kind: 'bonus', item: bc })}
                              >
                                {t('subsite.workspace.bonusCodes.revokeBtn')}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {bonusTotal > 20 ? (
              <PearlPagination
                page={bonusPage}
                pageSize={20}
                total={bonusTotal}
                onPageChange={(p) => void loadBonusCodes(p)}
              />
            ) : null}
          </section>
        </div>
      ) : null}

      {/* ==================== Tab 4: Downstream Orders ==================== */}
      {subTab === 'orders' ? (
        <section className="pearl-account-surface subsite-pad subsite-stack">
          <div className="subsite-banner is-warning">
            {t('subsite.workspace.orders.refundTicketGuidance')}
          </div>

          <div className="subsite-inline-form">
            <input
              type="search"
              className="input"
              value={orderSearch}
              placeholder={t('subsite.workspace.orders.searchPlaceholder')}
              onChange={(e) => setOrderSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadOrders(1)
              }}
            />
            <UiSelect
              label={t('subsite.workspace.orders.statusCol')}
              hideLabel
              style={{ width: 'auto' }}
              value={orderStatus}
              options={[
                { value: '', label: t('subsite.common.all') },
                { value: 'COMPLETED', label: t('subsite.workspace.orders.statusCompleted') },
                { value: 'PENDING', label: t('subsite.workspace.orders.statusPending') },
                { value: 'REFUND_REQUESTED', label: t('payment.status.refund_requested') },
                { value: 'REFUNDED', label: t('subsite.workspace.orders.statusRefunded') },
                {
                  value: 'PARTIALLY_REFUNDED',
                  label: t('subsite.workspace.orders.statusPartiallyRefunded'),
                },
              ]}
              onValueChange={(val) => {
                setOrderStatus(val)
                void loadOrders(1, val)
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadOrders(1)}
            >
              <Search size={14} />
            </button>
          </div>

          <div className="b3-table-wrap">
            <table className="b3-table">
              <thead>
                <tr>
                  <th>{t('subsite.workspace.orders.orderNoCol')}</th>
                  <th>{t('subsite.workspace.orders.userCol')}</th>
                  <th>{t('subsite.workspace.orders.typeCol')}</th>
                  <th>{t('subsite.workspace.orders.amountCol')}</th>
                  <th>{t('subsite.workspace.orders.statusCol')}</th>
                  <th>{t('subsite.workspace.orders.rebateCol')}</th>
                  <th>{t('subsite.workspace.orders.timeCol')}</th>
                  <th style={{ textAlign: 'right' }}>{t('subsite.workspace.orders.actionsCol')}</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                      {loading ? t('subsite.common.loading') : t('subsite.common.empty')}
                    </td>
                  </tr>
                ) : (
                  orders.map((ord) => {
                    const rev = reviewLabel(ord.subsite_review_status)
                    return (
                      <tr key={ord.id}>
                        <td data-cell="primary" data-label={t('subsite.workspace.orders.orderNoCol')} className="b3-mono">
                          <strong>#{ord.id}</strong>
                          <div className="subsite-muted-note">{ord.out_trade_no}</div>
                        </td>
                        <td data-label={t('subsite.workspace.orders.userCol')}>
                          {ord.user_email || `#${ord.user_id}`}
                        </td>
                        <td data-label={t('subsite.workspace.orders.typeCol')}>
                          <div>{orderTypeLabel(ord.order_type)}</div>
                          <small className="subsite-muted-note">
                            {paymentTypeLabel(ord.payment_type)}
                          </small>
                        </td>
                        <td data-label={t('subsite.workspace.orders.amountCol')} className="b3-mono">
                          <div>{formatMoney(ord.amount)}</div>
                          <small className="subsite-muted-note">{formatMoney(ord.pay_amount)}</small>
                        </td>
                        <td data-label={t('subsite.workspace.orders.statusCol')}>
                          <div className="subsite-stack-sm" style={{ gap: 4 }}>
                            <UiBadge
                              tone={
                                ord.status === 'COMPLETED'
                                  ? 'success'
                                  : ord.status.includes('REFUND')
                                    ? 'warning'
                                    : 'neutral'
                              }
                            >
                              {orderStatusLabel(ord.status)}
                            </UiBadge>
                            {rev ? <UiBadge tone="accent">{rev}</UiBadge> : null}
                          </div>
                        </td>
                        <td data-label={t('subsite.workspace.orders.rebateCol')} className="b3-mono">
                          {formatCommission(ord.rebate_amount)}
                        </td>
                        <td data-label={t('subsite.workspace.orders.timeCol')} className="b3-mono">
                          {formatSubsiteDateTime(ord.created_at)}
                        </td>
                        <td data-cell="actions" data-label={t('subsite.workspace.orders.actionsCol')}>
                          {ord.subsite_review_status === 'pending_subsite' ? (
                            <div className="b3-key-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={isReadOnly}
                                onClick={() => {
                                  setReviewTarget(ord)
                                  setReviewAction('approve')
                                  setReviewNote('')
                                }}
                              >
                                {t('subsite.workspace.orders.reviewApproveBtn')}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={isReadOnly}
                                onClick={() => {
                                  setReviewTarget(ord)
                                  setReviewAction('reject')
                                  setReviewNote('')
                                }}
                              >
                                {t('subsite.workspace.orders.reviewRejectBtn')}
                              </button>
                            </div>
                          ) : (
                            <span className="subsite-muted-note">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
          {ordersTotal > 20 ? (
            <PearlPagination
              page={ordersPage}
              pageSize={20}
              total={ordersTotal}
              onPageChange={(p) => void loadOrders(p)}
            />
          ) : null}
        </section>
      ) : null}

      {/* ==================== Dialog: Refund Initial Review ==================== */}
      <UiDialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open) setReviewTarget(null)
        }}
        title={t('subsite.workspace.orders.reviewDialogTitle')}
      >
        {reviewTarget ? (
          <div className="subsite-stack-sm">
            <div className="subsite-soft-panel">
              <div>
                <strong>
                  #{reviewTarget.id} · {reviewTarget.user_email}
                </strong>
              </div>
              <div className="subsite-muted-note">
                {reviewAction === 'approve'
                  ? t('subsite.workspace.orders.reviewActionApprove')
                  : t('subsite.workspace.orders.reviewActionReject')}
              </div>
              {reviewTarget.refund_request_reason ? (
                <div className="subsite-muted-note" style={{ marginTop: 4 }}>
                  {reviewTarget.refund_request_reason}
                </div>
              ) : null}
            </div>
            {(reviewTarget.refund_fee_amount ?? 0) > 0 ? (
              <div className="subsite-muted-note">
                {t('subsite.workspace.orders.reviewRefundFee', {
                  amount: formatMoney(reviewTarget.refund_fee_amount),
                })}
              </div>
            ) : null}
            {reviewTarget.rebate_amount > 0 ? (
              <div className="subsite-banner is-warning">
                {t('subsite.workspace.orders.reviewRebateClawback', {
                  amount: formatCommission(reviewTarget.rebate_amount),
                })}
              </div>
            ) : null}
            <label className="subsite-field">
              <span>{t('subsite.workspace.orders.reviewNoteLabel')}</span>
              <textarea
                rows={3}
                className="input"
                value={reviewNote}
                placeholder={t('subsite.workspace.orders.reviewNotePlaceholder')}
                onChange={(e) => setReviewNote(e.target.value)}
              />
            </label>
          </div>
        ) : null}
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setReviewTarget(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className={reviewAction === 'reject' ? 'btn btn-danger' : 'btn btn-primary'}
            disabled={saving || (reviewAction === 'reject' && !reviewNote.trim())}
            onClick={() => void submitRefundReview()}
          >
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>

      {/* ==================== Confirm: Revoke Code ==================== */}
      <UiDialog
        open={Boolean(pendingRevoke)}
        onOpenChange={(open) => {
          if (!open) setPendingRevoke(null)
        }}
        title={
          pendingRevoke?.kind === 'bonus'
            ? t('subsite.workspace.bonusCodes.revokeBtn')
            : t('subsite.workspace.redeem.revokeBtn')
        }
      >
        <p className="subsite-muted-note">
          {pendingRevoke?.kind === 'bonus'
            ? t('subsite.workspace.bonusCodes.revokeConfirm', { code: pendingRevoke.item.code })
            : t('subsite.workspace.redeem.revokeConfirm', {
                code: pendingRevoke?.item.code || '',
              })}
        </p>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPendingRevoke(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button type="button" className="btn btn-danger" onClick={() => void confirmRevoke()}>
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>
    </div>
  )
}

export function SubsiteFinancePage() {
  const { t } = useLocale()
  const refreshRef = useRef<(() => Promise<void>) | null>(null)
  const registerRefresh = useCallback((fn: () => Promise<void>) => {
    refreshRef.current = fn
  }, [])
  return (
    <SubsiteWorkspaceShell
      pageTitle={t('nav.subsiteFinance')}
      onRefresh={() => refreshRef.current?.()}
    >
      <SubsiteFinanceContent registerRefresh={registerRefresh} />
    </SubsiteWorkspaceShell>
  )
}
