/**
 * /orders — 1:1 visual & interactive port of Vue
 * frontend/src/views/user/UserOrdersView.vue + PearlOrderHistoryTable.vue.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  ChevronRight,
  DollarSign,
  LoaderCircle,
  ReceiptText,
  RefreshCw,
  Search,
  Wallet,
  X,
} from 'lucide-react'
import { UiDialog, UiDrawer, UiSkeleton, useToast } from '@ai-design-system/react/primitives'
import { UiOrderStatusTrack, type OrderStage } from '@ai-design-system/react/domain'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlPagination } from '@/components/PearlPagination'
import { PearlSelect } from '@/components/PearlSelect'
import { BillingHubTabs } from '@/components/WorkspaceHubTabs'
import { ordersDomain } from '@/api/domains/orders'
import type { PaymentOrder, UserRefundableSummary } from '@/api/contracts/orders'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/lib/currency'
import { readSavedPageSize, savePageSize } from '@/lib/persistence'
import { useAuthStore } from '@/stores/auth'

const ORDER_STATUSES = [
  'PENDING',
  'PAID',
  'RECHARGING',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED',
  'FAILED',
  'REFUND_REQUESTED',
  'REFUNDING',
  'REFUND_PENDING',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'REFUND_FAILED',
] as const

function fmtOrderDate(value?: string | null): string {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString()
}

function fmtMoney(value: number | undefined, currency = 'USD'): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatPaymentAmount(value, currency)
    : '—'
}

function buildOrderStages(
  order: PaymentOrder,
  t: (key: string) => string,
): OrderStage[] {
  const status = (order.status || '').toUpperCase()
  const isTerminalFail = status === 'CANCELLED' || status === 'EXPIRED' || status === 'FAILED'
  const isRefund = status.includes('REFUND')
  const isCompleted = status === 'COMPLETED' || isRefund
  const isPaid = isCompleted || status === 'PAID' || status === 'RECHARGING'

  const stages: OrderStage[] = [
    {
      id: 'created',
      label: t('payment.orders.createdAt'),
      time: order.created_at ? fmtOrderDate(order.created_at) : undefined,
      status: 'done',
    },
  ]

  if (isTerminalFail) {
    stages.push({
      id: status.toLowerCase(),
      label: t(`payment.status.${status.toLowerCase()}`),
      status: 'current',
    })
    return stages
  }

  stages.push({
    id: 'payment',
    label: status === 'PENDING' ? t('payment.status.pending') : t('payment.status.paid'),
    time: order.paid_at ? fmtOrderDate(order.paid_at) : undefined,
    status: isPaid ? 'done' : 'current',
  })

  stages.push({
    id: 'completed',
    label:
      status === 'RECHARGING'
        ? t('payment.status.recharging')
        : t('payment.status.completed'),
    time: order.completed_at ? fmtOrderDate(order.completed_at) : undefined,
    status: isCompleted ? 'done' : isPaid ? 'current' : 'pending',
  })

  if (isRefund) {
    stages.push({
      id: 'refund',
      label: t(`payment.status.${status.toLowerCase()}`),
      status:
        status === 'REFUNDED' || status === 'PARTIALLY_REFUNDED' ? 'done' : 'current',
    })
  }

  return stages
}

export function OrdersPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    void refreshUser().catch(() => null)
  }, [refreshUser])

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(() => readSavedPageSize(20))
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '')
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '')
  const [detailOrderId, setDetailOrderId] = useState<number | null>(() => {
    const raw = Number(searchParams.get('id'))
    return Number.isInteger(raw) && raw > 0 ? raw : null
  })

  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (statusFilter) next.set('status', statusFilter)
    else next.delete('status')
    if (searchQuery.trim()) next.set('q', searchQuery.trim())
    else next.delete('q')
    if (detailOrderId !== null) next.set('id', String(detailOrderId))
    else next.delete('id')
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true })
    }
  }, [detailOrderId, searchParams, searchQuery, setSearchParams, statusFilter])
  const [actionLoading, setActionLoading] = useState(false)

  const [cancelTargetId, setCancelTargetId] = useState<number | null>(null)
  const [refundTarget, setRefundTarget] = useState<PaymentOrder | null>(null)
  const [refundAmount, setRefundAmount] = useState(0)
  const [refundReason, setRefundReason] = useState('')
  const [refundableSummary, setRefundableSummary] = useState<UserRefundableSummary | null>(null)
  const refundAmountDirtyRef = useRef(false)
  const refundRequestSeqRef = useRef(0)
  const [appealTarget, setAppealTarget] = useState<PaymentOrder | null>(null)
  const [appealReason, setAppealReason] = useState('')

  const ordersQuery = useQuery({
    queryKey: ['user', 'orders', page, pageSize, statusFilter],
    queryFn: ({ signal }) =>
      ordersDomain.getMyOrders(
        { page, page_size: pageSize, status: statusFilter || undefined },
        signal,
      ),
    retry: false,
  })

  const eligibleQuery = useQuery({
    queryKey: ['user', 'refund-eligible-providers'],
    queryFn: ({ signal }) => ordersDomain.getRefundEligibleProviders(signal),
    retry: false,
  })

  const orders = ordersQuery.data?.items ?? []
  const total = ordersQuery.data?.total ?? 0
  const eligibleProviders = useMemo(
    () => new Set(eligibleQuery.data?.provider_instance_ids ?? []),
    [eligibleQuery.data],
  )

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return orders
    return orders.filter(
      (o) =>
        String(o.id).includes(q) ||
        String(o.out_trade_no || '').toLowerCase().includes(q) ||
        String(o.payment_type || '').toLowerCase().includes(q) ||
        String(o.status || '').toLowerCase().includes(q),
    )
  }, [orders, searchQuery])

  const detailOrderIndex = useMemo(
    () => (detailOrderId !== null ? filteredOrders.findIndex((o) => o.id === detailOrderId) : -1),
    [detailOrderId, filteredOrders],
  )
  const detailOrder =
    detailOrderIndex >= 0
      ? filteredOrders[detailOrderIndex]
      : detailOrderId !== null
        ? (orders.find((o) => o.id === detailOrderId) ?? null)
        : null

  const summary = useMemo(() => {
    const srv = ordersQuery.data?.summary
    if (srv) {
      return {
        totalCount: srv.total_count ?? total,
        completedCount: srv.completed_count ?? 0,
        completedAmount: Number(srv.completed_amount) || 0,
        pendingCount: srv.pending_count ?? 0,
        refundCount: srv.refund_count ?? 0,
      }
    }
    let completedCount = 0
    let completedAmount = 0
    let pendingCount = 0
    let refundCount = 0
    for (const o of orders) {
      if (o.status === 'COMPLETED') {
        completedCount += 1
        completedAmount += Number(o.amount) || 0
      } else if (o.status === 'PARTIALLY_REFUNDED') {
        completedCount += 1
        completedAmount += Math.max(0, (Number(o.amount) || 0) - (Number(o.refund_amount) || 0))
      } else if (['PENDING', 'PAID', 'RECHARGING'].includes(o.status)) {
        pendingCount += 1
      } else if (o.status.includes('REFUND')) {
        refundCount += 1
      }
    }
    return { totalCount: total, completedCount, completedAmount, pendingCount, refundCount }
  }, [orders, ordersQuery.data?.summary, total])

  const reviewStatusText = (status?: string | null): string => {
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

  const reviewStatusStyle = (status?: string | null): CSSProperties | undefined => {
    switch (status) {
      case 'subsite_approved':
        return {
          color: 'var(--success)',
          background: 'var(--success-soft)',
          borderColor: 'var(--success-border)',
        }
      case 'subsite_rejected':
        return {
          color: 'var(--danger)',
          background: 'var(--danger-soft)',
          borderColor: 'var(--danger-border)',
        }
      case 'pending_subsite':
      case 'escalated_to_admin':
        return {
          color: 'var(--warning)',
          background: 'var(--warning-soft)',
          borderColor: 'var(--warning-border)',
        }
      default:
        return undefined
    }
  }

  const canRequestRefund = (order: PaymentOrder): boolean => {
    if (order.status !== 'COMPLETED' && order.status !== 'PARTIALLY_REFUNDED') return false
    if (order.order_type !== 'balance') return false
    if (order.subsite_review_status === 'subsite_rejected') return false
    const refunded = order.status === 'PARTIALLY_REFUNDED' ? order.refund_amount || 0 : 0
    if (order.amount - refunded <= 0.005) return false
    if (!order.provider_instance_id) return false
    return eligibleProviders.has(order.provider_instance_id)
  }

  const canAppealRefund = (order: PaymentOrder): boolean =>
    (order.status === 'COMPLETED' || order.status === 'PARTIALLY_REFUNDED') &&
    order.subsite_review_status === 'subsite_rejected'

  const refundOrderRemaining = refundTarget
    ? Math.max(
        0,
        Number(
          (
            refundTarget.amount -
            (refundTarget.status === 'PARTIALLY_REFUNDED' ? refundTarget.refund_amount || 0 : 0)
          ).toFixed(2),
        ),
      )
    : 0
  const refundMaxAllowed = refundTarget
    ? refundableSummary
      ? Math.max(
          0,
          Number(
            Math.min(refundOrderRemaining, refundableSummary.online_refundable_balance).toFixed(2),
          ),
        )
      : refundOrderRemaining
    : 0
  const estimatedRefundFee =
    refundableSummary && refundableSummary.refund_fee_rate > 0 && refundAmount > 0
      ? Number((refundAmount * refundableSummary.refund_fee_rate).toFixed(2))
      : 0

  const openRefundDialog = async (order: PaymentOrder) => {
    if (actionLoading) return
    const reqId = ++refundRequestSeqRef.current
    refundAmountDirtyRef.current = false
    setRefundableSummary(null)
    setRefundTarget(order)
    setRefundReason('')
    const refunded = order.status === 'PARTIALLY_REFUNDED' ? order.refund_amount || 0 : 0
    const remaining = Math.max(0, Number((order.amount - refunded).toFixed(2)))
    setRefundAmount(remaining)
    try {
      const info = await ordersDomain.getRefundableSummary()
      if (refundRequestSeqRef.current !== reqId) return
      setRefundableSummary(info)
      if (!refundAmountDirtyRef.current) {
        setRefundAmount(
          Math.max(0, Number(Math.min(remaining, info.online_refundable_balance).toFixed(2))),
        )
      }
    } catch {
      if (refundRequestSeqRef.current === reqId) setRefundableSummary(null)
    }
  }

  const confirmCancel = async () => {
    if (!cancelTargetId || actionLoading) return
    setActionLoading(true)
    try {
      await ordersDomain.cancelOrder(cancelTargetId)
      toast.notify({ tone: 'success', title: t('common.success') })
      setCancelTargetId(null)
      void ordersQuery.refetch()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: (err as { message?: string })?.message || t('common.error'),
      })
    } finally {
      setActionLoading(false)
    }
  }

  const confirmRefund = async () => {
    if (!refundTarget || !refundReason.trim() || refundAmount <= 0 || actionLoading) return
    setActionLoading(true)
    try {
      await ordersDomain.requestRefund(refundTarget.id, {
        amount: Number(refundAmount.toFixed(2)),
        reason: refundReason.trim(),
      })
      toast.notify({ tone: 'success', title: t('common.success') })
      setRefundTarget(null)
      setRefundReason('')
      void ordersQuery.refetch()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: (err as { message?: string })?.message || t('common.error'),
      })
    } finally {
      setActionLoading(false)
    }
  }

  const confirmAppeal = async () => {
    if (!appealTarget || !appealReason.trim() || actionLoading) return
    setActionLoading(true)
    try {
      await ordersDomain.appealRefund(appealTarget.id, { reason: appealReason.trim() })
      toast.notify({ tone: 'success', title: t('payment.orders.appealSubmitted') })
      setAppealTarget(null)
      setAppealReason('')
      void ordersQuery.refetch()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: (err as { message?: string })?.message || t('common.error'),
      })
    } finally {
      setActionLoading(false)
    }
  }

  const actions = (
    <PlaneLink to="/purchase" className="btn btn-primary">
      <Wallet size={14} aria-hidden="true" />
      <span>{isZh ? '去充值' : 'Top Up'}</span>
      <ArrowUpRight size={14} aria-hidden="true" />
    </PlaneLink>
  )

  return (
    <PearlWorkspaceShell>
      <PearlAccountPage title={t('nav.myOrders')} actions={actions}>
        <BillingHubTabs />
        <section className="pearl-kpi-strip" aria-label={isZh ? '订单概览' : 'Order summary'}>
          <div className="pearl-kpi-card">
            <span>{isZh ? '历史订单总数' : 'Total Orders'}</span>
            <strong>{summary.totalCount}</strong>
            <small>
              {isZh
                ? `本页展示 ${filteredOrders.length} 笔`
                : `Showing ${filteredOrders.length} on page`}
            </small>
          </div>
          <div className="pearl-kpi-card is-success" data-testid="orders-kpi-completed">
            <span>{isZh ? '累计已完成金额' : 'Total Completed'}</span>
            <strong>${summary.completedAmount.toFixed(2)}</strong>
            <small>
              {isZh
                ? `共 ${summary.completedCount} 笔已完成`
                : `${summary.completedCount} completed total`}
            </small>
          </div>
          <div className={`pearl-kpi-card${summary.pendingCount > 0 ? ' is-warning' : ''}`}>
            <span>{isZh ? '待支付 / 处理中' : 'Pending / Active'}</span>
            <strong>{summary.pendingCount}</strong>
          </div>
          <div className={`pearl-kpi-card${summary.refundCount > 0 ? ' is-accent' : ''}`}>
            <span>{isZh ? '退款相关订单' : 'Refund Activity'}</span>
            <strong>{summary.refundCount}</strong>
            <small>{isZh ? '含退款中、部分与已退款' : 'Requested or refunded'}</small>
          </div>
        </section>

        <div className="pearl-account-surface pearl-order-workspace">
          <div className="pearl-order-toolbar">
            <div className="pearl-order-toolbar-filters">
              <PearlSelect
                className="pearl-order-filter"
                value={statusFilter}
                ariaLabel={t('payment.orders.status')}
                options={[
                  { value: '', label: t('common.all') },
                  ...ORDER_STATUSES.map((st) => ({
                    value: st,
                    label: t(`payment.status.${st.toLowerCase()}`),
                  })),
                ]}
                onChange={(val) => {
                  setStatusFilter(val)
                  setPage(1)
                }}
              />

              <div className="channel-search-wrap pearl-order-search">
                <Search size={14} className="channel-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  className="input"
                  placeholder={isZh ? '筛选本页单号/方式…' : 'Filter this page by order # / method…'}
                  aria-label={isZh ? '筛选本页订单' : 'Filter orders on this page'}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>

            <div className="pearl-order-toolbar-actions">
              <span className="pearl-order-count" role="status" aria-live="polite">
                {searchQuery.trim()
                  ? isZh
                    ? `本页匹配 ${filteredOrders.length} / ${orders.length}`
                    : `${filteredOrders.length} / ${orders.length} on page`
                  : `${t('common.total')} ${total}`}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={ordersQuery.isFetching}
                title={t('common.refresh')}
                aria-label={t('common.refresh')}
                onClick={() => void ordersQuery.refetch()}
              >
                <RefreshCw
                  size={14}
                  className={ordersQuery.isFetching ? 'animate-spin' : undefined}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {ordersQuery.isError ? (
            <div className="order-load-error" role="alert">
              <span>
                {(ordersQuery.error as { message?: string })?.message || t('common.error')}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => void ordersQuery.refetch()}
              >
                {isZh ? '重新加载' : 'Retry'}
              </button>
            </div>
          ) : null}

          <div className="order-table-scroll">
            <table className="order-table">
              <thead>
                <tr>
                  <th>{t('payment.orders.orderNo')}</th>
                  <th>{t('payment.orders.payAmount')}</th>
                  <th>{t('payment.orders.paymentMethod')}</th>
                  <th>{t('payment.orders.status')}</th>
                  <th>{t('payment.orders.createdAt')}</th>
                  <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {ordersQuery.isPending && filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '14px 16px' }}>
                      <UiSkeleton variant="table" rows={5} columns={6} label={t('common.loading')} />
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: 36, color: 'var(--muted)' }}>
                      <p style={{ marginBottom: 10 }}>
                        {statusFilter || searchQuery.trim()
                          ? isZh
                            ? '当前筛选条件下没有匹配的订单'
                            : 'No orders match your current filters'
                          : isZh
                            ? '暂无订单记录'
                            : 'No orders yet'}
                      </p>
                      {statusFilter || searchQuery.trim() ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() => {
                            setStatusFilter('')
                            setSearchQuery('')
                            setPage(1)
                          }}
                        >
                          {isZh ? '清空筛选条件' : 'Clear filters'}
                        </button>
                      ) : (
                        <PlaneLink to="/purchase" className="btn btn-primary btn-sm">
                          <Wallet size={14} aria-hidden="true" />
                          <span>{isZh ? '去充值' : 'Top Up'}</span>
                        </PlaneLink>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((row) => {
                    const reviewLabel = reviewStatusText(row.subsite_review_status)
                    const cur = normalizePaymentCurrency(row.currency)
                    return (
                      <tr key={row.id}>
                        <td data-cell="primary" data-label={t('payment.orders.orderNo')}>
                          <div className="order-identity">
                            <ReceiptText size={16} />
                            <div>
                              <strong>#{row.id}</strong>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <span>{row.out_trade_no || '—'}</span>
                                {row.out_trade_no ? (
                                  <CopyActionButton
                                    text={row.out_trade_no}
                                    iconOnly
                                    iconSize={12}
                                    className="btn btn-ghost btn-sm"
                                    ariaLabel={isZh ? '复制订单编号' : 'Copy order no.'}
                                    style={{ width: 24, height: 24, minHeight: 24, padding: 0 }}
                                  />
                                ) : null}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td data-label={t('payment.orders.payAmount')}>
                          <div className="order-amount">
                            <strong>
                              {fmtMoney(row.pay_amount, cur)} <small>{cur}</small>
                            </strong>
                            <span>
                              {t(
                                row.order_type === 'balance'
                                  ? 'payment.orders.creditedAmount'
                                  : 'payment.orders.amount',
                              )}{' '}
                              {fmtMoney(row.amount)} USD
                            </span>
                            {(row.bonus_amount ?? 0) > 0 ? (
                              <span className="order-bonus">
                                {t('payment.orders.bonusIncluded', {
                                  amount: `${fmtMoney(row.bonus_amount)} USD`,
                                })}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t('payment.orders.paymentMethod')}>
                          {(() => {
                            const methodKey =
                              row.payment_type ||
                              (row as unknown as { payment_method?: string }).payment_method
                            if (!methodKey) return '—'
                            const k = `payment.methods.${methodKey}`
                            const label = t(k)
                            return label === k ? methodKey : label
                          })()}
                        </td>
                        <td data-cell="status" data-label={t('payment.orders.status')}>
                          <div className="order-status-cell">
                            <span className="order-state" data-status={row.status.toUpperCase()}>
                              {t(`payment.status.${row.status.toLowerCase()}`)}
                            </span>
                            {reviewLabel ? (
                              <span
                                className="order-review-pill"
                                style={reviewStatusStyle(row.subsite_review_status)}
                              >
                                {reviewLabel}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t('payment.orders.createdAt')} style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>
                          {fmtOrderDate(row.created_at)}
                        </td>
                        <td data-cell="actions" data-label={t('common.actions')}>
                          <div className="order-actions">
                            <button
                              type="button"
                              className="order-details-trigger"
                              onClick={() => setDetailOrderId(row.id)}
                            >
                              {isZh ? '详情' : 'Details'}
                              <ChevronRight size={13} />
                            </button>
                            {['PENDING', 'PAID', 'RECHARGING'].includes(row.status) ? (
                              <PlaneLink
                                to={`/payment/result?order_id=${row.id}&out_trade_no=${encodeURIComponent(row.out_trade_no)}`}
                                className="order-action"
                              >
                                {t('payment.orders.viewProgress')}
                              </PlaneLink>
                            ) : null}
                            {row.status === 'PENDING' ? (
                              <button
                                type="button"
                                className="order-action order-action-cancel"
                                style={{ color: 'var(--danger)' }}
                                disabled={actionLoading}
                                onClick={() => setCancelTargetId(row.id)}
                              >
                                <X size={13} />
                                {t('payment.orders.cancel')}
                              </button>
                            ) : null}
                            {canRequestRefund(row) ? (
                              <button
                                type="button"
                                className="order-action"
                                disabled={actionLoading}
                                onClick={() => void openRefundDialog(row)}
                              >
                                <DollarSign size={13} />
                                {t('payment.orders.requestRefund')}
                              </button>
                            ) : null}
                            {canAppealRefund(row) ? (
                              <button
                                type="button"
                                className="order-action"
                                disabled={actionLoading}
                                onClick={() => {
                                  setAppealTarget(row)
                                  setAppealReason('')
                                }}
                              >
                                {t('payment.orders.appealRefund')}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>

          {total > 0 ? (
            <div className="pearl-order-pagination">
              <PearlPagination
                page={page}
                total={total}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPageSize(nextSize)
                  savePageSize(nextSize)
                  setPage(1)
                }}
              />
            </div>
          ) : null}
        </div>

        <UiDrawer
          open={Boolean(detailOrder)}
          side="right"
          onOpenChange={(open) => {
            if (!open) setDetailOrderId(null)
          }}
          title={
            detailOrder
              ? `${isZh ? '订单详情' : 'Order Details'} · #${detailOrder.id}`
              : isZh
                ? '订单详情'
                : 'Order Details'
          }
          pager={
            detailOrderIndex >= 0
              ? {
                  current: detailOrderIndex + 1,
                  total: filteredOrders.length,
                  prevLabel: isZh ? '上一笔' : 'Prev',
                  nextLabel: isZh ? '下一笔' : 'Next',
                }
              : undefined
          }
          onPrev={() => {
            if (detailOrderIndex > 0) setDetailOrderId(filteredOrders[detailOrderIndex - 1].id)
          }}
          onNext={() => {
            if (detailOrderIndex >= 0 && detailOrderIndex < filteredOrders.length - 1) {
              setDetailOrderId(filteredOrders[detailOrderIndex + 1].id)
            }
          }}
          footer={
            detailOrder ? (
              <div className="order-dialog-footer">
                {['PENDING', 'PAID', 'RECHARGING'].includes(detailOrder.status) ? (
                  <PlaneLink
                    to={`/payment/result?order_id=${detailOrder.id}&out_trade_no=${encodeURIComponent(detailOrder.out_trade_no)}`}
                    className="btn btn-secondary btn-sm"
                  >
                    {t('payment.orders.viewProgress')}
                  </PlaneLink>
                ) : null}
                {detailOrder.status === 'PENDING' ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={actionLoading}
                    onClick={() => {
                      setDetailOrderId(null)
                      setCancelTargetId(detailOrder.id)
                    }}
                  >
                    {t('payment.orders.cancel')}
                  </button>
                ) : null}
                {canRequestRefund(detailOrder) ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={actionLoading}
                    onClick={() => {
                      setDetailOrderId(null)
                      void openRefundDialog(detailOrder)
                    }}
                  >
                    {t('payment.orders.requestRefund')}
                  </button>
                ) : null}
                {canAppealRefund(detailOrder) ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={actionLoading}
                    onClick={() => {
                      setDetailOrderId(null)
                      setAppealTarget(detailOrder)
                      setAppealReason('')
                    }}
                  >
                    {t('payment.orders.appealRefund')}
                  </button>
                ) : null}
              </div>
            ) : undefined
          }
        >
          {detailOrder ? (
            <div className="order-dialog-stack">
              <UiOrderStatusTrack
                orderNo={String(detailOrder.id)}
                stages={buildOrderStages(detailOrder, t)}
              />
              <div className="order-detail" style={{ padding: 0, background: 'transparent' }}>
                <dl>
                  <div>
                    <dt>{t('payment.orders.orderNo')}</dt>
                    <dd
                      style={{
                        fontFamily: 'var(--font-mono)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <span>{detailOrder.out_trade_no || '—'}</span>
                      {detailOrder.out_trade_no ? (
                        <CopyActionButton
                          text={detailOrder.out_trade_no}
                          iconOnly
                          iconSize={12}
                          className="btn btn-ghost btn-sm"
                          ariaLabel={isZh ? '复制订单编号' : 'Copy order no.'}
                          style={{ width: 26, height: 26, minHeight: 26, padding: 0 }}
                        />
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('payment.orders.payAmount')}</dt>
                    <dd>
                      {fmtMoney(detailOrder.pay_amount, normalizePaymentCurrency(detailOrder.currency))}{' '}
                      {normalizePaymentCurrency(detailOrder.currency)}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {t(
                        detailOrder.order_type === 'balance'
                          ? 'payment.orders.creditedAmount'
                          : 'payment.orders.amount',
                      )}
                    </dt>
                    <dd>{fmtMoney(detailOrder.amount)} USD</dd>
                  </div>
                  <div>
                    <dt>{t('payment.admin.feeRate')}</dt>
                    <dd>{detailOrder.fee_rate}%</dd>
                  </div>
                  <div>
                    <dt>{t('payment.admin.expiresAt')}</dt>
                    <dd>{fmtOrderDate(detailOrder.expires_at)}</dd>
                  </div>
                  {detailOrder.paid_at ? (
                    <div>
                      <dt>{t('payment.admin.paidAt')}</dt>
                      <dd>{fmtOrderDate(detailOrder.paid_at)}</dd>
                    </div>
                  ) : null}
                  {detailOrder.completed_at ? (
                    <div>
                      <dt>{t('payment.admin.completedAt')}</dt>
                      <dd>{fmtOrderDate(detailOrder.completed_at)}</dd>
                    </div>
                  ) : null}
                  {detailOrder.refund_amount > 0 ? (
                    <div>
                      <dt>{t('payment.admin.refundAmount')}</dt>
                      <dd>{fmtMoney(detailOrder.refund_amount)} USD</dd>
                    </div>
                  ) : null}
                  {reviewStatusText(detailOrder.subsite_review_status) ? (
                    <div>
                      <dt>{t('payment.orders.reviewStatusLabel')}</dt>
                      <dd>{reviewStatusText(detailOrder.subsite_review_status)}</dd>
                    </div>
                  ) : null}
                  {detailOrder.subsite_review_note ? (
                    <div className="order-detail-reason">
                      <dt>{t('payment.orders.reviewNoteLabel')}</dt>
                      <dd>{detailOrder.subsite_review_note}</dd>
                    </div>
                  ) : null}
                  {detailOrder.refund_request_reason || detailOrder.refund_reason ? (
                    <div className="order-detail-reason">
                      <dt>{t('payment.admin.refundReason')}</dt>
                      <dd>{detailOrder.refund_request_reason || detailOrder.refund_reason}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>
            </div>
          ) : null}
        </UiDrawer>

        <UiDialog
          open={cancelTargetId !== null}
          preventClose={actionLoading}
          onOpenChange={(open) => {
            if (!open && !actionLoading) setCancelTargetId(null)
          }}
          title={t('payment.orders.cancel')}
          footer={
            <div className="order-dialog-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={actionLoading}
                onClick={() => setCancelTargetId(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={actionLoading}
                onClick={() => void confirmCancel()}
              >
                {actionLoading ? <LoaderCircle size={13} className="pearl-payment-spinner" /> : null}
                <span>{actionLoading ? t('common.processing') : t('payment.orders.cancel')}</span>
              </button>
            </div>
          }
        >
          <p style={{ fontSize: 'var(--fs-body)', lineHeight: 1.6, margin: 0 }}>
            {t('payment.confirmCancel')}
          </p>
        </UiDialog>

        <UiDialog
          open={refundTarget !== null}
          className="pearl-dialog-top"
          preventClose={actionLoading}
          onOpenChange={(open) => {
            if (!open && !actionLoading) setRefundTarget(null)
          }}
          title={t('payment.orders.requestRefund')}
          footer={
            <div className="order-dialog-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={actionLoading}
                onClick={() => setRefundTarget(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={
                  actionLoading ||
                  !refundReason.trim() ||
                  refundAmount <= 0 ||
                  refundAmount > refundMaxAllowed + 0.005
                }
                onClick={() => void confirmRefund()}
              >
                {actionLoading ? <LoaderCircle size={13} className="pearl-payment-spinner" /> : null}
                <span>{actionLoading ? t('common.processing') : t('payment.orders.requestRefund')}</span>
              </button>
            </div>
          }
        >
          {refundTarget ? (
            <div className="order-dialog-stack">
              <div className="order-refund-summary">
                <div>
                  <span>{t('payment.orders.orderId')}</span>
                  <strong>#{refundTarget.id}</strong>
                </div>
                <div>
                  <span>{t('payment.orders.amount')}</span>
                  <strong>${refundTarget.amount.toFixed(2)} USD</strong>
                </div>
                <div>
                  <span>{t('payment.orders.remainingRefundable')}</span>
                  <strong>${refundOrderRemaining.toFixed(2)} USD</strong>
                </div>
                {refundableSummary ? (
                  <div>
                    <span>{t('payment.orders.onlineRefundableBalance')}</span>
                    <strong>${refundableSummary.online_refundable_balance.toFixed(2)} USD</strong>
                  </div>
                ) : null}
              </div>
              <div>
                <label htmlFor="order-refund-amount" className="input-label">
                  {t('payment.orders.refundAmountLabel')}
                </label>
                <input
                  id="order-refund-amount"
                  type="number"
                  min="0.01"
                  max={refundMaxAllowed}
                  step="0.01"
                  value={refundAmount}
                  disabled={actionLoading}
                  className="input"
                  onChange={(e) => {
                    refundAmountDirtyRef.current = true
                    setRefundAmount(Number(e.target.value))
                  }}
                />
                {refundAmount > refundMaxAllowed + 0.005 ? (
                  <p role="alert" style={{ marginTop: 6, fontSize: 'var(--fs-sm)', color: 'var(--danger)' }}>
                    {isZh
                      ? `申请金额超出当前可退上限（最高 $${refundMaxAllowed.toFixed(2)} USD）`
                      : `Amount exceeds refundable limit (max $${refundMaxAllowed.toFixed(2)} USD)`}
                  </p>
                ) : null}
                {refundableSummary && refundableSummary.refund_fee_rate > 0 && refundAmount > 0 ? (
                  <p style={{ marginTop: 6, fontSize: 'var(--fs-sm)', color: 'var(--warning)' }}>
                    {t('payment.orders.refundFeeEstimate', {
                      rate: Number((refundableSummary.refund_fee_rate * 100).toFixed(2)),
                      fee: estimatedRefundFee.toFixed(2),
                      net: Math.max(0, refundAmount - estimatedRefundFee).toFixed(2),
                    })}
                  </p>
                ) : null}
              </div>
              <p className="pearl-callout" style={{ padding: '8px 12px', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {t('payment.orders.refundHoldHint')}
              </p>
              <div>
                <label htmlFor="order-refund-reason" className="input-label">
                  {t('payment.refundReason')}
                </label>
                <textarea
                  id="order-refund-reason"
                  rows={3}
                  value={refundReason}
                  disabled={actionLoading}
                  className="input"
                  placeholder={t('payment.refundReasonPlaceholder')}
                  onChange={(e) => setRefundReason(e.target.value)}
                />
              </div>
            </div>
          ) : null}
        </UiDialog>

        <UiDialog
          open={appealTarget !== null}
          className="pearl-dialog-top"
          preventClose={actionLoading}
          onOpenChange={(open) => {
            if (!open && !actionLoading) setAppealTarget(null)
          }}
          title={t('payment.orders.appealDialogTitle')}
          footer={
            <div className="order-dialog-footer">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={actionLoading}
                onClick={() => setAppealTarget(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={actionLoading || !appealReason.trim()}
                onClick={() => void confirmAppeal()}
              >
                {actionLoading ? <LoaderCircle size={13} className="pearl-payment-spinner" /> : null}
                <span>{actionLoading ? t('common.processing') : t('payment.orders.appealRefund')}</span>
              </button>
            </div>
          }
        >
          {appealTarget ? (
            <div className="order-dialog-stack">
              <div className="order-refund-summary">
                <div>
                  <span>{t('payment.orders.orderId')}</span>
                  <strong>#{appealTarget.id}</strong>
                </div>
                {appealTarget.subsite_review_note ? (
                  <div>
                    <span>{t('payment.orders.reviewNoteLabel')}</span>
                    <strong>{appealTarget.subsite_review_note}</strong>
                  </div>
                ) : null}
              </div>
              <div>
                <label htmlFor="order-appeal-reason" className="input-label">
                  {t('payment.orders.appealReasonLabel')}
                </label>
                <textarea
                  id="order-appeal-reason"
                  rows={3}
                  value={appealReason}
                  disabled={actionLoading}
                  className="input"
                  placeholder={t('payment.orders.appealReasonPlaceholder')}
                  onChange={(e) => setAppealReason(e.target.value)}
                />
              </div>
            </div>
          ) : null}
        </UiDialog>
      </PearlAccountPage>
    </PearlWorkspaceShell>
  )
}
