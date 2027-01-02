/**
 * Payment sub-pages — 1:1 mirrors of Vue:
 * - /payment/qrcode (PaymentQRCodeView.vue)
 * - /payment/result (PaymentResultView.vue)
 * - /payment/stripe (StripePaymentView.vue)
 * - /payment/airwallex (AirwallexPaymentView.vue)
 * - /payment/stripe-popup (StripePopupView.vue)
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import QRCode from 'qrcode'
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Clock,
  CreditCard,
  LoaderCircle,
  RefreshCw,
} from 'lucide-react'
import { UiBadge, UiPopconfirm, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell, useWorkspaceHeader } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import {
  clearPaymentRecoverySnapshot,
  paymentDomain,
  readPaymentRecoverySnapshot,
  type PaymentOrderDetail,
  type PublicOrderVerifyResult,
} from '@/api/domains/payment'
import { ordersDomain } from '@/api/domains/orders'
import { findCrossSettledOrder } from '@/features/payment/orderReuseGuard'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/lib/currency'
import { sanitizeUrl } from '@/lib/url'
import { useAuthStore } from '@/stores/auth'

function PaymentDocument({
  title,
  meta,
  standalone = false,
  actions,
  children,
}: {
  title: string
  meta?: ReactNode
  standalone?: boolean
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className={`pearl-payment-document${standalone ? ' pearl-payment-document-public' : ''}`}>
      <div className="pearl-payment-document-content">
        <header className="pearl-payment-document-header">
          <span className="pearl-payment-document-mark">
            <CreditCard size={18} />
          </span>
          <h1>{title}</h1>
          {meta && <div className="pearl-payment-document-meta">{meta}</div>}
        </header>
        <section className="pearl-payment-document-surface">{children}</section>
        {actions && <div className="pearl-payment-document-actions">{actions}</div>}
      </div>
    </div>
  )
}

function PaymentState({
  state,
  title,
  description,
}: {
  state: 'loading' | 'pending' | 'success' | 'error'
  title: string
  description?: string
}) {
  return (
    <div className="pearl-payment-document-state" data-state={state}>
      <span className="pearl-payment-document-state-icon">
        {state === 'loading' ? (
          <LoaderCircle size={24} className="pearl-payment-spinner" />
        ) : state === 'success' ? (
          <CheckCircle2 size={24} />
        ) : state === 'error' ? (
          <CircleAlert size={24} />
        ) : (
          <Clock size={24} />
        )}
      </span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
    </div>
  )
}

/* ==================== /payment/qrcode ==================== */
function PaymentQrCodeContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const navigate = useNavigate()
  const toast = useToast()
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const [searchParams] = useSearchParams()

  const orderId = Number(searchParams.get('order_id') || 0)
  const qrRaw = searchParams.get('qr') || ''
  const payUrlRaw = searchParams.get('pay_url') || ''
  const expiresAtRaw = searchParams.get('expires_at') || ''
  const payAmountRaw = Number(searchParams.get('pay_amount') || 0)
  const payCurrency = normalizePaymentCurrency(searchParams.get('currency') || undefined)
  const safePayUrl = sanitizeUrl(payUrlRaw)

  const pageTitle = qrRaw ? t('payment.qr.scanToPay') : t('payment.qr.payInNewWindow')
  useWorkspaceHeader(pageTitle)

  const isDirectImageQr = Boolean(
    qrRaw &&
      (qrRaw.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(qrRaw)),
  )
  const [qrDataUrl, setQrDataUrl] = useState<string>(() => (isDirectImageQr ? qrRaw : ''))

  useEffect(() => {
    if (!qrRaw) {
      setQrDataUrl('')
      return
    }
    if (isDirectImageQr) {
      setQrDataUrl(qrRaw)
      return
    }
    let cancelled = false
    void QRCode.toDataURL(qrRaw, { width: 220, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [isDirectImageQr, qrRaw])

  const [remaining, setRemaining] = useState(() => {
    if (!expiresAtRaw) return 900
    const diff = Math.floor((Date.parse(expiresAtRaw) - Date.now()) / 1000)
    return Number.isFinite(diff) ? Math.max(0, diff) : 900
  })
  const [expired, setExpired] = useState(remaining <= 0)
  const [cancelling, setCancelling] = useState(false)
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false)

  useEffect(() => {
    if (expired) return
    const timer = window.setInterval(() => {
      setRemaining((sec) => {
        if (sec <= 1) {
          setExpired(true)
          return 0
        }
        return sec - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [expired])

  useEffect(() => {
    if (!orderId || expired) return
    let active = true
    let pollCount = 0
    const controller = new AbortController()
    const timer = window.setInterval(async () => {
      pollCount += 1
      try {
        const order = await paymentDomain.getOrder(orderId, controller.signal)
        if (!active) return
        if (order.status === 'COMPLETED' || order.status === 'PAID') {
          clearPaymentRecoverySnapshot()
          void refreshUser().catch(() => null)
          void navigate(`/payment/result?order_id=${orderId}&status=success`, { replace: true })
          return
        }
        if (['EXPIRED', 'CANCELLED', 'FAILED'].includes(order.status)) {
          setExpired(true)
          return
        }
        const expectedAmount =
          Number.isFinite(order.pay_amount) && order.pay_amount > 0 ? order.pay_amount : payAmountRaw
        if (pollCount % 3 === 0 && expectedAmount > 0) {
          const recent = await ordersDomain
            .getMyOrders({ page: 1, page_size: 6 }, controller.signal)
            .catch(() => null)
          if (!active || !recent?.items) return
          const matched = findCrossSettledOrder(recent.items, {
            currentOrderId: orderId,
            expectedPayAmount: expectedAmount,
            currentCreatedAtMs: Date.parse(order.created_at),
            paymentType: order.payment_type || searchParams.get('payment_type') || '',
            orderType: order.order_type,
            currency: order.currency || payCurrency,
          })
          if (matched) {
            clearPaymentRecoverySnapshot()
            void refreshUser().catch(() => null)
            toast.notify({
              title: isZh
                ? `已检测到同金额订单 #${matched.id} 完成入账，余额已更新`
                : `Same-amount order #${matched.id} settled; balance updated`,
              tone: 'success',
            })
            void navigate(`/payment/result?order_id=${matched.id}&status=success`, { replace: true })
          }
        }
      } catch {
        // retry on next tick
      }
    }, 3000)
    return () => {
      active = false
      controller.abort()
      window.clearInterval(timer)
    }
  }, [expired, isZh, navigate, orderId, payAmountRaw, refreshUser, toast])

  const countdownText = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`

  async function handleCancel() {
    if (!orderId || cancelling) return
    setCancelling(true)
    try {
      await paymentDomain.cancelOrder(orderId)
      toast.notify({ title: t('payment.qr.cancelled'), tone: 'success' })
      void navigate('/purchase', { replace: true })
    } catch {
      toast.notify({ title: t('common.error'), tone: 'danger' })
    } finally {
      setCancelling(false)
      setCancelConfirmOpen(false)
    }
  }

  return (
    <PaymentDocument
      title={pageTitle}
      meta={orderId ? `${t('payment.orders.orderId')} #${orderId}` : undefined}
      actions={
        <>
          {expired ? (
            <button type="button" className="btn btn-primary" onClick={() => void navigate('/purchase')}>
              {t('payment.result.backToRecharge')}
            </button>
          ) : (
            <>
              {safePayUrl && (
                <a href={safePayUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                  {t('payment.qr.openPayWindow')}
                  <ArrowUpRight size={15} />
                </a>
              )}
              {orderId > 0 && (
                <UiPopconfirm
                  open={cancelConfirmOpen}
                  onOpenChange={(next) => {
                    if (!cancelling) setCancelConfirmOpen(next)
                  }}
                  tone="danger"
                  title={t('payment.qr.cancelOrder')}
                  description={t('payment.confirmCancel')}
                  confirmLabel={t('payment.qr.cancelOrder')}
                  cancelLabel={t('common.cancel')}
                  loading={cancelling}
                  disabled={cancelling}
                  onConfirm={() => void handleCancel()}
                  trigger={
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={cancelling}
                    >
                      {cancelling ? (
                        <LoaderCircle size={14} className="pearl-payment-spinner" aria-hidden="true" />
                      ) : null}
                      <span>{cancelling ? t('common.processing') : t('payment.qr.cancelOrder')}</span>
                    </button>
                  }
                />
              )}
            </>
          )}
        </>
      }
    >
      {expired ? (
        <PaymentState state="error" title={t('payment.qr.expired')} />
      ) : (
        <>
          {payAmountRaw > 0 && (
            <div style={{ textAlign: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 24, fontVariantNumeric: 'tabular-nums' }}>
                {formatPaymentAmount(payAmountRaw, payCurrency)}
              </strong>
            </div>
          )}
          {qrRaw ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
              <div className="pearl-payment-qr">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={t('payment.qr.scanToPay')} style={{ width: 220, height: 220 }} />
                ) : (
                  <code className="font-mono" style={{ maxWidth: 240, wordBreak: 'break-all', fontSize: 'var(--fs-sm)' }}>
                    {qrRaw}
                  </code>
                )}
              </div>
            </div>
          ) : (
            <PaymentState
              state="pending"
              title={t('payment.qr.payInNewWindow')}
              description={t('payment.qr.payInNewWindowHint')}
            />
          )}
          <div className="pearl-payment-document-timer">
            <span>{t('payment.qr.expiresIn')}</span>
            <strong>{countdownText}</strong>
          </div>
          <p style={{ textAlign: 'center', margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
            {t('payment.qr.waitingPayment')}
          </p>
        </>
      )}
    </PaymentDocument>
  )
}

export function PaymentQrCodePage() {
  return (
    <PearlWorkspaceShell>
      <PaymentQrCodeContent />
    </PearlWorkspaceShell>
  )
}

/* ==================== /payment/result ==================== */
const TERMINAL = new Set(['COMPLETED', 'CANCELLED', 'EXPIRED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'])

export function PaymentResultPage() {
  const { t } = useLocale()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const user = useAuthStore((s) => s.user)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const refreshUser = useAuthStore((s) => s.refreshUser)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [order, setOrder] = useState<PaymentOrderDetail | PublicOrderVerifyResult | null>(null)
  const [statusError, setStatusError] = useState('')

  const fetchOrder = useCallback(async () => {
    const rawSnap = readPaymentRecoverySnapshot()
    const snap =
      rawSnap && isAuthenticated && user?.id && rawSnap.userId && rawSnap.userId !== user.id
        ? null
        : rawSnap
    const orderId = Number(searchParams.get('order_id') || snap?.orderId || 0)
    const outTradeNo = searchParams.get('out_trade_no') || snap?.outTradeNo || ''
    const resumeToken = searchParams.get('resume_token') || snap?.resumeToken || ''

    try {
      let resolved: PaymentOrderDetail | PublicOrderVerifyResult | null = null
      if (isAuthenticated && outTradeNo) {
        resolved = await paymentDomain.verifyOrder(outTradeNo).catch(() => null)
      }
      if (!resolved && isAuthenticated && orderId > 0) {
        resolved = await paymentDomain.getOrder(orderId).catch(() => null)
      }
      if (!resolved && resumeToken) {
        resolved = await paymentDomain.resolveOrderPublicByResumeToken(resumeToken).catch(() => null)
      }
      if (!resolved && outTradeNo) {
        resolved = await paymentDomain.verifyOrderPublic(outTradeNo).catch(() => null)
      }
      if (
        resolved &&
        isAuthenticated &&
        String(resolved.status).toUpperCase() === 'PENDING' &&
        'id' in resolved &&
        'pay_amount' in resolved &&
        resolved.pay_amount > 0
      ) {
        const recent = await ordersDomain.getMyOrders({ page: 1, page_size: 6 }).catch(() => null)
        const matched = recent?.items
          ? findCrossSettledOrder(recent.items, {
              currentOrderId: resolved.id,
              expectedPayAmount: resolved.pay_amount,
              currentCreatedAtMs: Date.parse(resolved.created_at),
              paymentType: resolved.payment_type,
              orderType: resolved.order_type,
              currency: resolved.currency,
            })
          : null
        if (matched) {
          resolved = {
            id: matched.id,
            amount: matched.amount,
            pay_amount: matched.pay_amount,
            currency: matched.currency,
            fee_rate: matched.fee_rate,
            bonus_amount: matched.bonus_amount,
            payment_type: matched.payment_type,
            out_trade_no: matched.out_trade_no,
            status: matched.status,
            order_type: matched.order_type,
            created_at: matched.created_at,
            expires_at: matched.expires_at || '',
          }
        }
      }
      setOrder(resolved)
      if (resolved && String(resolved.status).toUpperCase() === 'COMPLETED') {
        clearPaymentRecoverySnapshot()
        if (isAuthenticated) void refreshUser().catch(() => null)
      }
    } catch {
      setStatusError(t('payment.result.statusUnavailable'))
    }
  }, [isAuthenticated, refreshUser, searchParams, t])

  useEffect(() => {
    setLoading(true)
    void fetchOrder().finally(() => setLoading(false))
  }, [fetchOrder])

  const normalizedStatus = String(order?.status || '').toUpperCase()
  const isSuccess = normalizedStatus === 'COMPLETED'
  const isTerminal = TERMINAL.has(normalizedStatus)
  const localizedStatus = (() => {
    const key = `payment.status.${(normalizedStatus || 'PENDING').toLowerCase()}`
    const translated = t(key)
    return translated === key ? normalizedStatus || 'PENDING' : translated
  })()

  useEffect(() => {
    if (loading || isTerminal || !order) return
    const timer = window.setInterval(() => {
      void fetchOrder()
    }, 2500)
    return () => window.clearInterval(timer)
  }, [fetchOrder, isTerminal, loading, order])

  const detailOrder = order && 'pay_amount' in order ? order : null
  const currency = normalizePaymentCurrency(detailOrder?.currency)

  return (
    <PaymentDocument
      title={t('payment.title')}
      standalone
      actions={
        !loading ? (
          <>
            {!isTerminal && (
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="result-refresh-status"
                disabled={refreshing}
                onClick={() => {
                  setRefreshing(true)
                  void fetchOrder().finally(() => setRefreshing(false))
                }}
              >
                <RefreshCw size={15} className={refreshing ? 'pearl-payment-spinner' : ''} />
                {t('common.refresh')}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => void navigate('/purchase')}>
              <ArrowLeft size={15} />
              {t('payment.result.backToRecharge')}
            </button>
            <button
              type="button"
              className={`btn ${isSuccess ? 'btn-secondary' : 'btn-primary'}`}
              data-testid="result-view-orders"
              onClick={() => void navigate('/orders')}
            >
              {t('payment.result.viewOrders')}
              <ArrowUpRight size={15} />
            </button>
            {isSuccess && (
              <button
                type="button"
                className="btn btn-primary"
                data-testid="result-connect-now"
                onClick={() => void navigate('/keys/connect')}
              >
                {t('payment.result.connectNow')}
                <ArrowUpRight size={15} />
              </button>
            )}
          </>
        ) : undefined
      }
    >
      {loading ? (
        <PaymentState state="loading" title={t('common.loading')} />
      ) : !order ? (
        <PaymentState
          state="error"
          title={t('payment.result.statusUnavailable')}
          description={statusError || undefined}
        />
      ) : (
        <>
          <PaymentState
            state={isSuccess ? 'success' : !isTerminal ? 'pending' : 'error'}
            title={
              isSuccess
                ? t('payment.result.success')
                : !isTerminal
                  ? t('payment.result.processing')
                  : localizedStatus || t('payment.result.failed')
            }
            description={statusError || (!isTerminal ? t('payment.result.processingHint') : undefined)}
          />
          <div className="pearl-payment-document-details">
            <dl className="pearl-checkout-lines">
              {detailOrder && (
                <div>
                  <dt>{t('payment.orders.orderId')}</dt>
                  <dd>#{detailOrder.id}</dd>
                </div>
              )}
              {order.out_trade_no && (
                <div>
                  <dt>{t('payment.orders.orderNo')}</dt>
                  <dd className="font-mono">{order.out_trade_no}</dd>
                </div>
              )}
              {detailOrder && (
                <div className="pearl-checkout-credited">
                  <dt>{t('payment.orders.payAmount')}</dt>
                  <dd>{formatPaymentAmount(detailOrder.pay_amount, currency)}</dd>
                </div>
              )}
              <div>
                <dt>{t('payment.orders.status')}</dt>
                <dd>
                  <UiBadge variant="dot" tone={isSuccess ? 'success' : isTerminal ? 'danger' : 'warning'}>
                    {localizedStatus}
                  </UiBadge>
                </dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </PaymentDocument>
  )
}

/* ==================== /payment/stripe ==================== */
function StripePaymentContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const orderId = Number(searchParams.get('order_id') || 0)
  const snap = readPaymentRecoverySnapshot()
  const hasSecret = Boolean(orderId && snap?.orderId === orderId && snap.clientSecret)
  const safePayUrl = sanitizeUrl(snap?.payUrl || '')

  useWorkspaceHeader(t('payment.stripePay'))

  return (
    <PaymentDocument
      title={t('payment.stripePay')}
      meta={orderId ? `${t('payment.orders.orderId')} #${orderId}` : undefined}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => void navigate('/purchase')}>
            <ArrowLeft size={15} />
            {t('payment.result.backToRecharge')}
          </button>
          {safePayUrl && (
            <a href={safePayUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              {isZh ? '打开支付页面' : 'Open Payment Page'}
              <ArrowUpRight size={15} />
            </a>
          )}
          {orderId > 0 && (
            <button
              type="button"
              className={`btn ${safePayUrl ? 'btn-secondary' : 'btn-primary'}`}
              onClick={() => void navigate(`/payment/result?order_id=${orderId}`)}
            >
              {isZh ? '查看支付结果' : 'Check Payment Status'}
              <ArrowUpRight size={15} />
            </button>
          )}
        </>
      }
    >
      {!hasSecret ? (
        <PaymentState state="error" title={t('payment.stripeLoadFailed')} description={t('payment.stripeMissingParams')} />
      ) : (
        <PaymentState
          state="pending"
          title={isZh ? 'Stripe 收银台已就绪' : 'Stripe Checkout Ready'}
          description={
            safePayUrl
              ? isZh
                ? '请在新窗口完成 Stripe 支付，支付完成后系统会自动核销到账。'
                : 'Complete payment in the Stripe window; your balance will update automatically.'
              : isZh
                ? '请返回充值页或点击下方核对订单状态。'
                : 'Verify order status below or return to checkout.'
          }
        />
      )}
    </PaymentDocument>
  )
}

export function StripePaymentPage() {
  return (
    <PearlWorkspaceShell>
      <StripePaymentContent />
    </PearlWorkspaceShell>
  )
}

/* ==================== /payment/airwallex ==================== */
function AirwallexPaymentContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const orderId = Number(searchParams.get('order_id') || 0)
  const snap = readPaymentRecoverySnapshot()
  const valid = Boolean(snap && snap.paymentType === 'airwallex' && snap.intentId && snap.clientSecret)
  const safePayUrl = sanitizeUrl(snap?.payUrl || '')

  useWorkspaceHeader(t('payment.airwallexPay'))

  return (
    <PaymentDocument
      title={t('payment.airwallexPay')}
      meta={orderId ? `${t('payment.orders.orderId')} #${orderId}` : undefined}
      actions={
        <>
          <button type="button" className="btn btn-secondary" onClick={() => void navigate('/purchase')}>
            <ArrowLeft size={15} />
            {t('payment.result.backToRecharge')}
          </button>
          {safePayUrl && (
            <a href={safePayUrl} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
              {isZh ? '打开支付页面' : 'Open Payment Page'}
              <ArrowUpRight size={15} />
            </a>
          )}
          {orderId > 0 && (
            <button
              type="button"
              className={`btn ${safePayUrl ? 'btn-secondary' : 'btn-primary'}`}
              onClick={() => void navigate(`/payment/result?order_id=${orderId}`)}
            >
              {isZh ? '查看支付结果' : 'Check Payment Status'}
              <ArrowUpRight size={15} />
            </button>
          )}
        </>
      }
    >
      {!valid ? (
        <PaymentState
          state="error"
          title={t('payment.airwallexLoadFailed')}
          description={t('payment.airwallexMissingParams')}
        />
      ) : (
        <PaymentState
          state="pending"
          title={isZh ? 'Airwallex 支付处理中' : 'Airwallex Payment In Progress'}
          description={t('payment.qr.payInNewWindowHint')}
        />
      )}
    </PaymentDocument>
  )
}

export function AirwallexPaymentPage() {
  return (
    <PearlWorkspaceShell>
      <AirwallexPaymentContent />
    </PearlWorkspaceShell>
  )
}

/* ==================== /payment/stripe-popup ==================== */
export function StripePopupPage() {
  const { t } = useLocale()
  const [searchParams] = useSearchParams()
  const amount = searchParams.get('amount') || ''
  const currencyParam = normalizePaymentCurrency(searchParams.get('currency') || undefined)
  const orderId = searchParams.get('order_id') || ''
  const [error, setError] = useState('')
  const numericAmount = Number(amount)
  const formattedAmount =
    amount && Number.isFinite(numericAmount) && numericAmount > 0
      ? formatPaymentAmount(numericAmount, currencyParam)
      : amount

  useEffect(() => {
    if (typeof window !== 'undefined' && window.opener) {
      window.opener.postMessage({ type: 'STRIPE_POPUP_READY' }, window.location.origin)
    }
    const timer = window.setTimeout(() => {
      setError(t('payment.stripePopup.timeout'))
    }, 15_000)
    return () => window.clearTimeout(timer)
  }, [t])

  return (
    <PaymentDocument
      title={t('payment.stripePay')}
      meta={orderId ? `#${orderId}` : undefined}
      standalone
      actions={
        <button type="button" className="btn btn-secondary" onClick={() => window.close()}>
          {t('common.close')}
        </button>
      }
    >
      {formattedAmount && (
        <div className="pearl-payment-document-amount">
          <strong>{formattedAmount}</strong>
        </div>
      )}
      {error ? (
        <PaymentState state="error" title={error} />
      ) : (
        <PaymentState state="loading" title={t('payment.stripePopup.redirecting')} />
      )}
    </PaymentDocument>
  )
}
