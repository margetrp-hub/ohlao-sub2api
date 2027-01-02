/**
 * /purchase — 1:1 mirror of Vue PaymentView.vue (Top Up / Subscription Plans / Redeem tabs, bonus quotes, method limits, order launch).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Check,
  CircleAlert,
  CreditCard,
  Gift,
  Layers3,
  LoaderCircle,
  ReceiptText,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react'
import { UiDialog, useToast } from '@ai-design-system/react/primitives'
import { UiGlowBorder } from '@ai-design-system/react/effects'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { Markdown } from '@/components/Markdown'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { RedeemPanel } from '@/features/redeem/RedeemPage'
import {
  clearPaymentRecoverySnapshot,
  paymentDomain,
  readPaymentRecoverySnapshot,
  writePaymentRecoverySnapshot,
  type PaymentRecoverySnapshot,
  type SubscriptionPlan,
} from '@/api/domains/payment'
import { ordersDomain } from '@/api/domains/orders'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import {
  canResumeOrderFromSnapshot,
  findReusableOrConflictingOrder,
  formatRemainingClock,
  isAmountMatchedChannel,
  type DuplicateOrderMatch,
} from '@/features/payment/orderReuseGuard'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/lib/currency'
import { formatUsd } from '@/lib/format'
import { sanitizeUrl } from '@/lib/url'
import { resolveBackupRechargeLinks } from '@/lib/workspaceNav'
import { useAppStore } from '@/stores/app'
import { readStorageString, writeStorageString } from '@/lib/persistence'
import { useAuthStore } from '@/stores/auth'

const PRESET_AMOUNTS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]

function formatPlainNumber(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const rounded = Math.round(n * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : String(rounded)
}

function quoteBonusForAmount(
  amount: number,
  checkout:
    | {
        recharge_bonus_ineligible_b2b?: boolean
        recharge_bonus_tiers?: Array<{ min_amount: number; bonus_percent: number }>
        recharge_bonus_mode?: string
      }
    | undefined,
  multiplier: number,
): { percent: number; bonusUsd: number; discount: number; mode: 'bonus' | 'discount' } {
  const mode: 'bonus' | 'discount' =
    (checkout?.recharge_bonus_mode || 'bonus').toLowerCase() === 'discount' ? 'discount' : 'bonus'
  if (checkout?.recharge_bonus_ineligible_b2b || amount <= 0) {
    return { percent: 0, bonusUsd: 0, discount: 0, mode }
  }
  const tiers = [...(checkout?.recharge_bonus_tiers ?? [])].sort((a, b) => b.min_amount - a.min_amount)
  const matched = tiers.find((tier) => amount >= tier.min_amount)
  if (!matched || matched.bonus_percent <= 0) {
    return { percent: 0, bonusUsd: 0, discount: 0, mode }
  }
  if (mode === 'discount') {
    const discount = Math.round(amount * (matched.bonus_percent / 100) * 100) / 100
    return { percent: matched.bonus_percent, bonusUsd: 0, discount, mode }
  }
  const bonusUsd = Math.round(amount * multiplier * (matched.bonus_percent / 100) * 100) / 100
  return { percent: matched.bonus_percent, bonusUsd, discount: 0, mode }
}

function methodDisplayName(key: string, displayName: string | undefined, isZh: boolean): string {
  if (displayName) return displayName
  if (key.includes('alipay')) return isZh ? '支付宝' : 'Alipay'
  if (key.includes('wxpay') || key.includes('wechat')) return isZh ? '微信支付' : 'WeChat Pay'
  if (key === 'stripe') return 'Stripe'
  if (key === 'airwallex') return 'Airwallex'
  if (key === 'easypay') return isZh ? '易支付' : 'EasyPay'
  return key
}

function PurchaseContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled) && !isSubsite
  const [previewImage, setPreviewImage] = useState('')
  const [duplicateGuard, setDuplicateGuard] = useState<{
    match: DuplicateOrderMatch
    request: { orderType: 'balance' | 'subscription'; amountVal: number; planId?: number }
    snapshot: PaymentRecoverySnapshot | null
  } | null>(null)
  const [cancellingDuplicate, setCancellingDuplicate] = useState(false)

  useEffect(() => {
    void refreshUser().catch(() => null)
  }, [refreshUser])

  const [tab, setTab] = useState<'recharge' | 'subscription' | 'redeem'>(() => {
    const q = searchParams.get('tab')
    if (q === 'subscription') return 'subscription'
    if (q === 'redeem') return 'redeem'
    return 'recharge'
  })
  const [selectedPreset, setSelectedPreset] = useState<number | null>(() => {
    const q = Number(searchParams.get('amount'))
    if (Number.isFinite(q) && q > 0) {
      return PRESET_AMOUNTS.includes(q) ? q : null
    }
    return 100
  })
  const [customAmountInput, setCustomAmountInput] = useState(() => {
    const q = Number(searchParams.get('amount'))
    if (Number.isFinite(q) && q > 0 && !PRESET_AMOUNTS.includes(q)) {
      return String(q)
    }
    return ''
  })
  const [selectedMethod, setSelectedMethod] = useState(() =>
    readStorageString('local', 'ohlao:pref:payment-method', ''),
  )
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null)
  const [amountTouched, setAmountTouched] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const autoSelectedGroupRef = useRef('')
  const [errorMessage, setErrorMessage] = useState('')

  const checkoutQuery = useQuery({
    queryKey: ['payment-checkout-info'],
    queryFn: ({ signal }) => paymentDomain.getCheckoutInfo(signal),
  })

  const activeSubsQuery = useQuery({
    queryKey: ['purchase-active-subs'],
    queryFn: ({ signal }) => subscriptionsDomain.getActiveSubscriptions(signal).catch(() => []),
  })

  const checkout = checkoutQuery.data
  const methodEntries = useMemo(() => {
    const raw = checkout?.methods ?? {}
    return Object.entries(raw).filter(([, m]) => Boolean(m) && m.available !== false)
  }, [checkout?.methods])

  useEffect(() => {
    if (methodEntries.length > 0 && !methodEntries.some(([k]) => k === selectedMethod)) {
      setSelectedMethod(methodEntries[0][0])
    } else if (selectedMethod && methodEntries.some(([k]) => k === selectedMethod)) {
      writeStorageString('local', 'ohlao:pref:payment-method', selectedMethod)
    }
  }, [methodEntries, selectedMethod])

  const paramTab = searchParams.get('tab')
  const paramAmount = searchParams.get('amount')
  const paramGroup = searchParams.get('group')
  const plans = useMemo(() => checkout?.plans ?? [], [checkout?.plans])

  useEffect(() => {
    if (paramTab === 'subscription' && subscriptionEnabled) {
      setTab('subscription')
    } else if (paramTab === 'redeem') {
      setTab('redeem')
      setSelectedPlan(null)
    } else if (paramTab === 'recharge' && !checkout?.balance_disabled) {
      setTab('recharge')
      setSelectedPlan(null)
    }
  }, [checkout?.balance_disabled, paramTab, subscriptionEnabled])

  useEffect(() => {
    if (!paramAmount) return
    const q = Number(paramAmount)
    if (Number.isFinite(q) && q > 0) {
      if (PRESET_AMOUNTS.includes(q)) {
        setSelectedPreset(q)
        setCustomAmountInput('')
      } else {
        setSelectedPreset(null)
        setCustomAmountInput(String(q))
      }
      setAmountTouched(false)
    }
  }, [paramAmount])

  useEffect(() => {
    if (!paramGroup || plans.length === 0) return
    if (autoSelectedGroupRef.current === paramGroup) return
    const gid = Number(paramGroup)
    if (!Number.isFinite(gid) || gid <= 0) return
    const matched = plans.find((p) => p.group_id === gid)
    if (matched) {
      autoSelectedGroupRef.current = paramGroup
      if (subscriptionEnabled) setTab('subscription')
      setSelectedPlan(matched)
    }
  }, [paramGroup, plans, subscriptionEnabled])

  useEffect(() => {
    if (checkout?.balance_disabled && subscriptionEnabled) {
      setTab('subscription')
    } else if (tab === 'subscription' && !subscriptionEnabled) {
      setTab('recharge')
      setSelectedPlan(null)
    }
  }, [checkout?.balance_disabled, subscriptionEnabled, tab])

  const currentMethod = selectedMethod ? checkout?.methods?.[selectedMethod] : undefined
  const currency = normalizePaymentCurrency(currentMethod?.currency)
  const multiplier = checkout?.balance_recharge_multiplier || 1
  const parsedAmount = useMemo(() => {
    const raw = customAmountInput.trim()
    if (raw !== '') {
      const n = Number(raw)
      return Number.isFinite(n) && n > 0 ? n : 0
    }
    return selectedPreset ?? 0
  }, [customAmountInput, selectedPreset])
  const feeRate = (() => {
    const methodFee = Number(currentMethod?.fee_rate)
    if (Number.isFinite(methodFee) && methodFee > 0) return methodFee
    const globalFee = Number(checkout?.recharge_fee_rate)
    return Number.isFinite(globalFee) && globalFee > 0 ? globalFee : 0
  })()

  const bonusQuote = useMemo(
    () => quoteBonusForAmount(parsedAmount, checkout, multiplier),
    [checkout, multiplier, parsedAmount],
  )

  const payableBase = Math.max(0, parsedAmount - bonusQuote.discount)
  const feeAmount =
    feeRate > 0 && payableBase > 0 ? Math.ceil(((payableBase * feeRate) / 100) * 100) / 100 : 0
  const totalPay = Math.round((payableBase + feeAmount) * 100) / 100
  const creditedUsd = Math.round((parsedAmount * multiplier + bonusQuote.bonusUsd) * 100) / 100

  const minAmt = currentMethod?.single_min || checkout?.global_min || 1
  const maxAmt = currentMethod?.single_max || checkout?.global_max || 0
  const visiblePresets = useMemo(
    () => PRESET_AMOUNTS.filter((a) => (minAmt <= 0 || a >= minAmt) && (maxAmt <= 0 || a <= maxAmt)),
    [minAmt, maxAmt],
  )
  const amountError = useMemo(() => {
    if (parsedAmount <= 0) return isZh ? '请输入有效金额' : 'Enter a valid amount'
    if (minAmt > 0 && parsedAmount < minAmt) {
      return isZh ? `最低充值金额为 ${formatPaymentAmount(minAmt, currency)}` : `Min amount is ${formatPaymentAmount(minAmt, currency)}`
    }
    if (maxAmt > 0 && parsedAmount > maxAmt) {
      return isZh ? `单笔最高充值 ${formatPaymentAmount(maxAmt, currency)}` : `Max amount is ${formatPaymentAmount(maxAmt, currency)}`
    }
    return ''
  }, [currency, isZh, maxAmt, minAmt, parsedAmount])

  const subCurrency = normalizePaymentCurrency(selectedPlan?.currency || currency)
  const subFeeAmount =
    selectedPlan && feeRate > 0 && selectedPlan.price > 0
      ? Math.ceil(((selectedPlan.price * feeRate) / 100) * 100) / 100
      : 0
  const subTotalPay = selectedPlan
    ? Math.round((selectedPlan.price + subFeeAmount) * 100) / 100
    : 0

  function resumeExistingOrder(order: DuplicateOrderMatch['order'], snapshot: PaymentRecoverySnapshot) {
    const payType = snapshot.paymentType || order.payment_type || selectedMethod
    if (payType === 'stripe' && snapshot.clientSecret) {
      void navigate(
        `/payment/stripe?order_id=${order.id}${snapshot.resumeToken ? `&resume_token=${encodeURIComponent(snapshot.resumeToken)}` : ''}`,
      )
      return
    }
    if (payType === 'airwallex' && snapshot.intentId) {
      void navigate(
        `/payment/airwallex?order_id=${order.id}${snapshot.resumeToken ? `&resume_token=${encodeURIComponent(snapshot.resumeToken)}` : ''}`,
      )
      return
    }
    const safePayUrl = snapshot.payUrl ? sanitizeUrl(snapshot.payUrl) : ''
    const isMobileUa =
      typeof navigator !== 'undefined' && /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent)
    if (!snapshot.qrCode && safePayUrl) {
      if (isMobileUa) {
        window.location.assign(safePayUrl)
        return
      }
      window.open(safePayUrl, '_blank', 'noopener,noreferrer')
    }
    const params = new URLSearchParams({
      order_id: String(order.id),
      payment_type: payType,
    })
    if (snapshot.qrCode) params.set('qr', snapshot.qrCode)
    if (snapshot.payUrl) params.set('pay_url', snapshot.payUrl)
    if (order.expires_at || snapshot.expiresAt) params.set('expires_at', order.expires_at || snapshot.expiresAt || '')
    if (order.out_trade_no || snapshot.outTradeNo) params.set('out_trade_no', order.out_trade_no || snapshot.outTradeNo || '')
    if (Number.isFinite(order.pay_amount) && order.pay_amount > 0) {
      params.set('pay_amount', String(order.pay_amount))
    }
    if (order.currency || snapshot.currency || currency) {
      params.set('currency', order.currency || snapshot.currency || currency)
    }
    void navigate(`/payment/qrcode?${params.toString()}`)
  }

  async function handleCancelDuplicateOrder() {
    if (!duplicateGuard || duplicateGuard.match.kind !== 'pending' || cancellingDuplicate) return
    const targetOrder = duplicateGuard.match.order
    const req = duplicateGuard.request
    setCancellingDuplicate(true)
    try {
      await ordersDomain.cancelOrder(targetOrder.id)
      const latest = await paymentDomain.getOrder(targetOrder.id).catch(() => null)
      const latestStatus = String(latest?.status || '').toUpperCase()
      const snap = readPaymentRecoverySnapshot()
      if (snap?.orderId === targetOrder.id) {
        clearPaymentRecoverySnapshot()
      }
      if (latestStatus === 'COMPLETED' || latestStatus === 'PAID') {
        void refreshUser().catch(() => null)
        setDuplicateGuard(null)
        toast.notify({
          title: isZh
            ? `订单 #${targetOrder.id} 已支付到账，无需重复下单`
            : `Order #${targetOrder.id} is already paid; no duplicate charge needed`,
          tone: 'success',
        })
        void navigate(`/payment/result?order_id=${targetOrder.id}&status=success`)
        return
      }
      toast.notify({
        title: isZh ? `已取消旧订单 #${targetOrder.id}` : `Cancelled order #${targetOrder.id}`,
        tone: 'success',
      })
      if (isAmountMatchedChannel(targetOrder.payment_type || selectedMethod)) {
        setDuplicateGuard({
          match: {
            kind: 'recently_cancelled',
            order: { ...targetOrder, status: 'CANCELLED' },
            remainingMs: duplicateGuard.match.remainingMs,
          },
          request: req,
          snapshot: null,
        })
      } else {
        setDuplicateGuard(null)
        void launchOrder(req.orderType, req.amountVal, req.planId, { bypassDuplicateCheck: true })
      }
    } catch (err) {
      void refreshUser().catch(() => null)
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('common.error')
      toast.notify({ title: msg, tone: 'danger' })
    } finally {
      setCancellingDuplicate(false)
    }
  }

  async function launchOrder(
    orderType: 'balance' | 'subscription',
    amountVal: number,
    planId?: number,
    options?: { bypassDuplicateCheck?: boolean },
  ) {
    if (orderType === 'balance') {
      setAmountTouched(true)
      if (!options?.bypassDuplicateCheck && amountError) return
    }
    if (!selectedMethod || submitting || submittingRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setErrorMessage('')
    try {
      if (!options?.bypassDuplicateCheck) {
        const expectedPayAmount = orderType === 'balance' ? totalPay : subTotalPay
        const recent = await ordersDomain.getMyOrders({ page: 1, page_size: 10 }).catch(() => null)
        const match = recent?.items
          ? findReusableOrConflictingOrder(recent.items, {
              orderType,
              paymentType: selectedMethod,
              expectedPayAmount,
            })
          : null
        if (match) {
          const snap = readPaymentRecoverySnapshot()
          setDuplicateGuard({
            match,
            request: { orderType, amountVal, planId },
            snapshot: canResumeOrderFromSnapshot(match.order, snap, user?.id) ? snap : null,
          })
          return
        }
      }

      const res = await paymentDomain.createOrder({
        amount: amountVal,
        payment_type: selectedMethod,
        order_type: orderType,
        plan_id: planId,
        return_url: `${window.location.origin}/payment/result`,
        is_mobile: typeof navigator !== 'undefined' && /Mobile|Android|iPhone/i.test(navigator.userAgent),
      })
      writePaymentRecoverySnapshot({
        userId: user?.id,
        orderId: res.order_id,
        outTradeNo: res.out_trade_no,
        resumeToken: res.resume_token,
        paymentType: res.payment_type || selectedMethod,
        orderType,
        payAmount: res.pay_amount,
        expiresAt: res.expires_at,
        clientSecret: res.client_secret,
        intentId: res.intent_id,
        currency: res.currency || currency,
        countryCode: res.country_code,
        paymentEnv: res.payment_env,
        payUrl: res.pay_url,
        qrCode: res.qr_code,
        createdAt: Date.now(),
      })

      if (res.result_type === 'oauth_required' && res.oauth?.authorize_url) {
        const safeOAuthUrl = sanitizeUrl(res.oauth.authorize_url)
        if (safeOAuthUrl) {
          window.location.assign(safeOAuthUrl)
          return
        }
      }
      if ((res.payment_type || selectedMethod) === 'stripe' && res.client_secret) {
        void navigate(`/payment/stripe?order_id=${res.order_id}${res.resume_token ? `&resume_token=${encodeURIComponent(res.resume_token)}` : ''}`)
        return
      }
      if ((res.payment_type || selectedMethod) === 'airwallex' && res.intent_id) {
        void navigate(`/payment/airwallex?order_id=${res.order_id}${res.resume_token ? `&resume_token=${encodeURIComponent(res.resume_token)}` : ''}`)
        return
      }
      if (res.qr_code || res.pay_url) {
        const safePayUrl = res.pay_url ? sanitizeUrl(res.pay_url) : ''
        const isMobileUa =
          typeof navigator !== 'undefined' && /Mobile|Android|iPhone|iPad/i.test(navigator.userAgent)
        if (!res.qr_code && safePayUrl) {
          if (isMobileUa) {
            window.location.assign(safePayUrl)
            return
          }
          window.open(safePayUrl, '_blank', 'noopener,noreferrer')
        }
        const params = new URLSearchParams({
          order_id: String(res.order_id),
          payment_type: res.payment_type || selectedMethod,
        })
        if (res.qr_code) params.set('qr', res.qr_code)
        if (res.pay_url) params.set('pay_url', res.pay_url)
        if (res.expires_at) params.set('expires_at', res.expires_at)
        if (res.out_trade_no) params.set('out_trade_no', res.out_trade_no)
        if (Number.isFinite(res.pay_amount) && res.pay_amount > 0) {
          params.set('pay_amount', String(res.pay_amount))
        }
        if (res.currency || currency) params.set('currency', res.currency || currency)
        void navigate(`/payment/qrcode?${params.toString()}`)
        return
      }
      void navigate(`/payment/result?order_id=${res.order_id}`)
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('payment.errors.createFailed')
      setErrorMessage(msg)
      toast.notify({ title: msg, tone: 'danger' })
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  const headerActions = useMemo(
    () => (
      <div className="b3-row">
        <PlaneLink to="/orders" className="btn btn-secondary">
          <ReceiptText size={15} />
          {t('nav.myOrders')}
        </PlaneLink>
      </div>
    ),
    [t],
  )

  const safeHelpImg = sanitizeUrl(checkout?.help_image_url || '', {
    allowRelative: true,
    allowDataUrl: true,
  })
  const backupRechargeLinks = useMemo(
    () => resolveBackupRechargeLinks(publicSettings, isSubsite, t('payment.tabBackupRecharge')),
    [isSubsite, publicSettings, t],
  )
  const tabOptions = useMemo(() => {
    const opts: Array<{ value: 'recharge' | 'subscription' | 'redeem'; label: string }> = []
    if (!checkout?.balance_disabled) {
      opts.push({ value: 'recharge', label: t('payment.tabTopUp') })
    }
    if (subscriptionEnabled) {
      opts.push({ value: 'subscription', label: t('payment.tabSubscribe') })
    }
    opts.push({ value: 'redeem', label: t('payment.tabRedeem') })
    return opts
  }, [checkout?.balance_disabled, subscriptionEnabled, t])

  return (
    <PearlAccountPage title={t('payment.title')} actions={headerActions}>
      <div className="pearl-checkout-page b3-stack">
        {!selectedPlan && (tabOptions.length > 1 || backupRechargeLinks.length > 0) && (
          <div className="pearl-checkout-tabs" role="tablist" aria-label={t('payment.title')}>
            {tabOptions.map((opt) => {
              const active = tab === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-active={active ? 'true' : undefined}
                  className={`pearl-checkout-tab${active ? ' is-active' : ''}`}
                  onClick={() => {
                    setTab(opt.value)
                    if (opt.value !== 'subscription') setSelectedPlan(null)
                  }}
                >
                  {opt.value === 'recharge' ? (
                    <Wallet size={15} />
                  ) : opt.value === 'subscription' ? (
                    <Layers3 size={15} />
                  ) : (
                    <Gift size={15} />
                  )}
                  <span>{opt.label}</span>
                </button>
              )
            })}
            {backupRechargeLinks.map((link) => (
              <a
                key={link.id}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="pearl-checkout-tab-external"
                data-testid="backup-recharge-link"
              >
                <ShoppingBag size={14} />
                <span>{link.label}</span>
                <ArrowUpRight size={13} className="pearl-checkout-tab-external-arrow" />
              </a>
            ))}
          </div>
        )}

        {tab === 'redeem' ? (
          <RedeemPanel />
        ) : checkoutQuery.isLoading ? (
          <div className="pearl-checkout-loading" role="status">
            <LoaderCircle size={18} className="pearl-payment-spinner" />
            <span>{t('common.loading')}</span>
          </div>
        ) : checkoutQuery.isError ? (
          <div className="pearl-checkout-error" role="alert">
            <CircleAlert size={20} />
            <div>
              <strong>{t('common.loadFailed')}</strong>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => void checkoutQuery.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <>
            {errorMessage && (
              <div className="pearl-checkout-error" role="alert" data-testid="checkout-order-error">
                <CircleAlert size={20} />
                <div style={{ flex: 1 }}>
                  <strong>{errorMessage}</strong>
                </div>
                <PlaneLink to="/orders" className="btn btn-secondary btn-sm">
                  {t('nav.myOrders')}
                </PlaneLink>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={t('common.close')}
                  onClick={() => setErrorMessage('')}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            )}

            {tab === 'recharge' && !checkout?.balance_disabled ? (
              <>
                <section className="pearl-checkout-account">
                  <svg className="pearl-card-topo" viewBox="0 0 640 120" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M-20 96 C 120 40, 260 116, 420 52 T 660 20" fill="none" stroke="currentColor" strokeWidth="1" />
                    <path d="M-20 64 C 150 18, 290 88, 460 26 T 660 -6" fill="none" stroke="currentColor" strokeWidth="0.9" />
                    <circle cx="560" cy="48" r="34" fill="none" stroke="currentColor" strokeWidth="0.85" strokeDasharray="3 4" />
                  </svg>
                  <div className="pearl-checkout-account-label">
                    <span className="pearl-checkout-account-icon">
                      <Wallet size={20} />
                    </span>
                    <div>
                      <p>{t('payment.rechargeAccount')}</p>
                      <strong>{user?.username || user?.email || '—'}</strong>
                    </div>
                  </div>
                  <div className="pearl-checkout-balance">
                    <span>{t('payment.currentBalance')}</span>
                    <strong>{formatUsd(user?.balance)}</strong>
                  </div>
                </section>

                {methodEntries.length === 0 ? (
                  <div className="pearl-checkout-empty">
                    <CreditCard size={26} style={{ color: 'var(--muted)' }} />
                    <p style={{ margin: 0, fontWeight: 550, color: 'var(--text)' }}>
                      {t('payment.notAvailable')}
                    </p>
                    <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {isZh
                        ? '当前暂未开启在线直充渠道，可使用卡密兑换即时到账余额。'
                        : 'Online checkout is currently unavailable. Redeem a top-up code to credit your balance instantly.'}
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setTab('redeem')}
                    >
                      {isZh ? '前往卡密兑换' : 'Redeem Code'}
                    </button>
                  </div>
                ) : (
                  <div className="pearl-checkout-grid">
                    <section className="pearl-checkout-entry">
                      <header className="pearl-checkout-section-heading">
                        <Wallet size={17} />
                        <h2>{t('payment.tabTopUp')}</h2>
                      </header>
                      {checkout?.recharge_bonus_ineligible_b2b ? (
                        <div className="pearl-checkout-promotion" data-testid="recharge-bonus-b2b-hint">
                          <p style={{ margin: 0, color: 'var(--muted)' }}>
                            {t('payment.rechargeBonus.ineligibleB2bHint')}
                          </p>
                        </div>
                      ) : checkout?.recharge_bonus_notice ? (
                        <div className="pearl-checkout-promotion" data-testid="recharge-bonus-notice">
                          <Markdown source={checkout.recharge_bonus_notice} />
                        </div>
                      ) : null}
                      <div className="pearl-checkout-amount">
                        <label htmlFor="pearl-custom-amount" className="pearl-checkout-field-heading">
                          <span>{t('payment.customAmount')}</span>
                          {minAmt > 0 || maxAmt > 0 ? (
                            <small>
                              {minAmt > 0 && maxAmt > 0
                                ? `${minAmt} - ${maxAmt}`
                                : minAmt > 0
                                  ? `≥ ${minAmt}`
                                  : `≤ ${maxAmt}`}
                            </small>
                          ) : null}
                        </label>
                        <div className="pearl-checkout-custom-amount">
                          <input
                            id="pearl-custom-amount"
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder={isZh ? '自定义金额' : 'Custom amount'}
                            value={customAmountInput}
                            aria-label={t('payment.customAmount')}
                            onBlur={() => {
                              if (customAmountInput.trim() !== '' || selectedPreset === null) {
                                setAmountTouched(true)
                              }
                            }}
                            onChange={(e) => {
                              const next = e.target.value
                              if (!/^\d*(\.\d{0,2})?$/.test(next)) return
                              setCustomAmountInput(next)
                              if (next.trim() !== '') {
                                setSelectedPreset(null)
                              } else {
                                setAmountTouched(false)
                              }
                            }}
                          />
                          <small>{currency}</small>
                        </div>
                        {amountTouched && amountError && (
                          <p className="pearl-checkout-inline-error" role="status">
                            {amountError}
                          </p>
                        )}
                        <div className="pearl-checkout-field-heading">
                          <span>{t('payment.quickAmounts')}</span>
                          <small>{currency}</small>
                        </div>
                        <div className="pearl-checkout-amount-options">
                          {visiblePresets.map((val) => {
                            const active = customAmountInput.trim() === '' && selectedPreset === val
                            const tierQuote = quoteBonusForAmount(val, checkout, multiplier)
                            const bonusLabel =
                              tierQuote.percent > 0
                                ? tierQuote.mode === 'discount'
                                  ? isZh
                                    ? `省 ${formatPlainNumber(tierQuote.discount)} (-${formatPlainNumber(tierQuote.percent)}%)`
                                    : `Save ${formatPlainNumber(tierQuote.discount)} (-${formatPlainNumber(tierQuote.percent)}%)`
                                  : isZh
                                    ? `赠 ${formatPlainNumber(tierQuote.bonusUsd)} (+${formatPlainNumber(tierQuote.percent)}%)`
                                    : `Bonus ${formatPlainNumber(tierQuote.bonusUsd)} (+${formatPlainNumber(tierQuote.percent)}%)`
                                : ''
                            return (
                              <button
                                key={val}
                                type="button"
                                className="pearl-checkout-amount-option"
                                data-testid={`quick-amount-${val}`}
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedPreset(val)
                                  setCustomAmountInput('')
                                  setAmountTouched(false)
                                }}
                              >
                                <span className="pearl-checkout-amount-value">{val}</span>
                                {bonusLabel ? (
                                  <span
                                    className="pearl-checkout-bonus"
                                    data-testid="quick-amount-bonus-badge"
                                  >
                                    {bonusLabel}
                                  </span>
                                ) : null}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </section>

                    <aside className="pearl-checkout-cashier">
                      <fieldset className="pearl-checkout-methods">
                        <legend>{t('payment.orders.paymentMethod')}</legend>
                        <div className="pearl-checkout-method-list">
                          {methodEntries.map(([key, info]) => {
                            const active = selectedMethod === key
                            return (
                              <button
                                key={key}
                                type="button"
                                className="pearl-checkout-method"
                                aria-pressed={active}
                                onClick={() => setSelectedMethod(key)}
                              >
                                <div className="pearl-checkout-method-copy">
                                  {methodDisplayName(key, info.display_name, isZh)}
                                  {info.fee_rate > 0 && (
                                    <small>
                                      {t('payment.fee')}: {info.fee_rate}%
                                    </small>
                                  )}
                                </div>
                                <span className="pearl-checkout-choice">
                                  {active && <Check size={11} />}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </fieldset>

                      <div className="pearl-checkout-recap">
                        <div className="pearl-checkout-total">
                          <span>{t('payment.actualPay')}</span>
                          <strong>{formatPaymentAmount(totalPay, currency)}</strong>
                        </div>
                        <dl className="pearl-checkout-lines">
                          <div>
                            <dt>{t('payment.paymentAmount')}</dt>
                            <dd className={bonusQuote.discount > 0 ? 'pearl-checkout-strike' : ''}>
                              {formatPaymentAmount(parsedAmount, currency)}
                            </dd>
                          </div>
                          {bonusQuote.discount > 0 && (
                            <div>
                              <dt>{isZh ? `满减优惠 (${bonusQuote.percent}%)` : `Discount (${bonusQuote.percent}%)`}</dt>
                              <dd className="pearl-checkout-saving">
                                -{formatPaymentAmount(bonusQuote.discount, currency)}
                              </dd>
                            </div>
                          )}
                          {feeRate > 0 && (
                            <div>
                              <dt>
                                {t('payment.fee')} ({feeRate}%)
                              </dt>
                              <dd>{formatPaymentAmount(feeAmount, currency)}</dd>
                            </div>
                          )}
                          {bonusQuote.bonusUsd > 0 && (
                            <div>
                              <dt>{isZh ? `充值赠送 (${bonusQuote.percent}%)` : `Bonus (${bonusQuote.percent}%)`}</dt>
                              <dd className="pearl-checkout-saving">+${bonusQuote.bonusUsd.toFixed(2)}</dd>
                            </div>
                          )}
                          <div className="pearl-checkout-credited" data-testid="recharge-credited-row">
                            <dt>{t('payment.creditedBalance')}</dt>
                            <dd>${creditedUsd.toFixed(2)}</dd>
                          </div>
                        </dl>
                        {multiplier !== 1 && (
                          <p className="pearl-checkout-rate">
                            {t('payment.rechargeRatePreview', {
                              currency,
                              usd: formatPlainNumber(multiplier),
                            })}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary pearl-checkout-submit"
                        disabled={Boolean(amountError) || !selectedMethod || submitting}
                        onClick={() => void launchOrder('balance', parsedAmount)}
                      >
                        {submitting ? (
                          <LoaderCircle size={16} className="pearl-payment-spinner" />
                        ) : null}
                        <span>{submitting ? t('common.processing') : t('payment.createOrder')}</span>
                        {!submitting && <span>{formatPaymentAmount(totalPay, currency)}</span>}
                        {!submitting && <ArrowUpRight size={15} />}
                      </button>

                      {(checkout?.help_text || safeHelpImg) && (
                        <details open className="pearl-checkout-help pearl-checkout-help-inline">
                          <summary>{t('common.info')}</summary>
                          <div className="pearl-checkout-help-body">
                            {safeHelpImg && (
                              <button
                                type="button"
                                className="pearl-checkout-help-image"
                                aria-label={t('common.expand')}
                                onClick={() => setPreviewImage(safeHelpImg)}
                              >
                                <img src={safeHelpImg} alt={isZh ? '帮助说明图片' : 'Help illustration'} />
                              </button>
                            )}
                            {checkout?.help_text && <Markdown source={checkout.help_text} />}
                          </div>
                        </details>
                      )}
                    </aside>
                  </div>
                )}
              </>
            ) : selectedPlan ? (
              <div className="pearl-checkout-grid">
                <section className="pearl-checkout-entry">
                  <header className="pearl-checkout-section-heading">
                    <Layers3 size={17} />
                    <h2>{t('payment.confirmSubscription')}</h2>
                  </header>
                  <span className="pearl-purchase-platform">{selectedPlan.group_platform || 'API'}</span>
                  <h3>{selectedPlan.name}</h3>
                  {selectedPlan.description && (
                    <p className="pearl-purchase-description">{selectedPlan.description}</p>
                  )}
                  <div className="pearl-purchase-price">
                    <strong>{formatPaymentAmount(selectedPlan.price, selectedPlan.currency || currency)}</strong>
                    <span>/ {selectedPlan.validity_days}d</span>
                  </div>
                </section>
                <aside className="pearl-checkout-cashier">
                  <fieldset className="pearl-checkout-methods">
                    <legend>{t('payment.orders.paymentMethod')}</legend>
                    <div className="pearl-checkout-method-list">
                      {methodEntries.map(([key, info]) => (
                        <button
                          key={key}
                          type="button"
                          className="pearl-checkout-method"
                          aria-pressed={selectedMethod === key}
                          onClick={() => setSelectedMethod(key)}
                        >
                          <div className="pearl-checkout-method-copy">
                            {methodDisplayName(key, info.display_name, isZh)}
                            {info.fee_rate > 0 && (
                              <small>
                                {t('payment.fee')}: {info.fee_rate}%
                              </small>
                            )}
                          </div>
                          <span className="pearl-checkout-choice">
                            {selectedMethod === key && <Check size={11} />}
                          </span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <div className="pearl-checkout-recap">
                    <div className="pearl-checkout-total">
                      <span>{t('payment.actualPay')}</span>
                      <strong>{formatPaymentAmount(subTotalPay, subCurrency)}</strong>
                    </div>
                    <dl className="pearl-checkout-lines">
                      <div>
                        <dt>{t('payment.paymentAmount')}</dt>
                        <dd>{formatPaymentAmount(selectedPlan.price, subCurrency)}</dd>
                      </div>
                      {feeRate > 0 && (
                        <div>
                          <dt>
                            {t('payment.fee')} ({feeRate}%)
                          </dt>
                          <dd>{formatPaymentAmount(subFeeAmount, subCurrency)}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary pearl-checkout-submit"
                    disabled={!selectedMethod || submitting}
                    onClick={() => void launchOrder('subscription', selectedPlan.price, selectedPlan.id)}
                  >
                    {submitting ? (
                      <LoaderCircle size={16} className="pearl-payment-spinner" />
                    ) : null}
                    <span>{submitting ? t('common.processing') : t('payment.createOrder')}</span>
                    {!submitting && <span>{formatPaymentAmount(subTotalPay, subCurrency)}</span>}
                    {!submitting && <ArrowUpRight size={15} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={submitting}
                    onClick={() => setSelectedPlan(null)}
                  >
                    {t('common.back')}
                  </button>
                </aside>
              </div>
            ) : (
              <div className="b3-stack">
                {plans.length === 0 ? (
                  <div className="pearl-checkout-empty">
                    <Layers3 size={24} />
                    <p>{t('payment.noPlans')}</p>
                  </div>
                ) : (
                  <div className="pearl-purchase-plans">
                    {plans.map((plan, idx) => {
                      const isFeatured = idx === 0 && plans.length > 1
                      return (
                      <UiGlowBorder
                        key={plan.id}
                        className="pearl-purchase-plan-glow"
                        frame="flush"
                        trigger="hover"
                        intensity="standard"
                        duration={7}
                      >
                      <article
                        className={`pearl-purchase-plan${isFeatured ? ' is-featured' : ''}`}
                      >
                        <div className="pearl-purchase-plan-heading">
                          <span className="pearl-purchase-platform">
                            {plan.group_platform || plan.group_name || 'Plan'}
                          </span>
                        </div>
                        <h3>{plan.name}</h3>
                        {plan.description && (
                          <p className="pearl-purchase-description">{plan.description}</p>
                        )}
                        <div className="pearl-purchase-price">
                          <strong>{formatPaymentAmount(plan.price, plan.currency || currency)}</strong>
                          <span>/ {plan.validity_days}d</span>
                        </div>
                        <dl className="pearl-purchase-limits">
                          <div>
                            <dt>{t('payment.planCard.rate')}</dt>
                            <dd>×{plan.rate_multiplier ?? 1}</dd>
                          </div>
                          {plan.daily_limit_usd != null && (
                            <div>
                              <dt>{t('payment.planCard.dailyLimit')}</dt>
                              <dd>${plan.daily_limit_usd}</dd>
                            </div>
                          )}
                        </dl>
                        {plan.features?.length > 0 && (
                          <ul className="pearl-purchase-features">
                            {plan.features.map((f, fIdx) => (
                              <li key={fIdx}>
                                <Check size={13} />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <button
                          type="button"
                          className={`btn ${isFeatured || plans.length === 1 ? 'btn-primary' : 'btn-secondary'} pearl-purchase-select`}
                          onClick={() => setSelectedPlan(plan)}
                        >
                          <span>{isZh ? '立即订阅' : 'Select Plan'}</span>
                          <ArrowUpRight size={14} />
                        </button>
                      </article>
                      </UiGlowBorder>
                      )
                    })}
                  </div>
                )}

                {(activeSubsQuery.data ?? []).length > 0 && (
                  <section className="pearl-purchase-active">
                    <header className="pearl-checkout-section-heading">
                      <h2>{t('payment.activeSubscription')}</h2>
                      <PlaneLink to="/subscriptions">
                        {t('userSubscriptions.title')}
                        <ArrowUpRight size={14} />
                      </PlaneLink>
                    </header>
                    {(activeSubsQuery.data ?? []).map((sub) => (
                      <div key={sub.id} className="b3-between" style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
                        <strong>{sub.group?.name || `#${sub.group_id}`}</strong>
                        <span className="pearl-purchase-current">{t('userSubscriptions.status.active')}</span>
                      </div>
                    ))}
                  </section>
                )}

                {(checkout?.help_text || safeHelpImg) && (
                  <details className="pearl-checkout-help">
                    <summary>{t('common.info')}</summary>
                    <div className="pearl-checkout-help-body">
                      {safeHelpImg && (
                        <button
                          type="button"
                          className="pearl-checkout-help-image"
                          aria-label={t('common.expand')}
                          onClick={() => setPreviewImage(safeHelpImg)}
                        >
                          <img src={safeHelpImg} alt={isZh ? '帮助说明图片' : 'Help illustration'} />
                        </button>
                      )}
                      {checkout?.help_text && <Markdown source={checkout.help_text} />}
                    </div>
                  </details>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <UiDialog
        open={Boolean(duplicateGuard)}
        onOpenChange={(open) => {
          if (!open && !cancellingDuplicate) setDuplicateGuard(null)
        }}
        title={
          duplicateGuard?.match.kind === 'pending'
            ? isZh
              ? '发现未过期的同金额订单'
              : 'Unexpired order found'
            : isZh
              ? '刚取消的同金额订单仍在通道有效期内'
              : 'Recently cancelled order still active at channel'
        }
        footer={
          duplicateGuard ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={cancellingDuplicate}
                onClick={() => {
                  const orderId = duplicateGuard.match.order.id
                  setDuplicateGuard(null)
                  void navigate(`/orders?id=${orderId}`)
                }}
              >
                {isZh ? '查看我的订单' : 'View orders'}
              </button>
              {duplicateGuard.match.kind === 'pending' ? (
                <button
                  type="button"
                  className={duplicateGuard.snapshot ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                  disabled={cancellingDuplicate}
                  onClick={() => void handleCancelDuplicateOrder()}
                >
                  {cancellingDuplicate ? (
                    <LoaderCircle size={13} className="pearl-payment-spinner" aria-hidden="true" />
                  ) : null}
                  <span>
                    {cancellingDuplicate
                      ? t('common.processing')
                      : isZh
                        ? '取消旧单'
                        : 'Cancel old order'}
                  </span>
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={cancellingDuplicate}
                onClick={() => {
                  const req = duplicateGuard.request
                  setDuplicateGuard(null)
                  void launchOrder(req.orderType, req.amountVal, req.planId, { bypassDuplicateCheck: true })
                }}
              >
                {duplicateGuard.match.kind === 'pending'
                  ? isZh
                    ? '仍创建新订单'
                    : 'Create new anyway'
                  : isZh
                    ? '仍按原金额继续'
                    : 'Continue with same amount'}
              </button>
              {duplicateGuard.match.kind === 'pending' && duplicateGuard.snapshot ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={cancellingDuplicate}
                  onClick={() => {
                    const { match, snapshot } = duplicateGuard
                    setDuplicateGuard(null)
                    if (snapshot) resumeExistingOrder(match.order, snapshot)
                  }}
                >
                  {isZh ? '继续支付原单' : 'Resume existing order'}
                </button>
              ) : duplicateGuard.match.kind === 'recently_cancelled' &&
                duplicateGuard.request.orderType === 'balance' &&
                (maxAmt <= 0 || duplicateGuard.request.amountVal + 1 <= maxAmt) ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const nextAmount = duplicateGuard.request.amountVal + 1
                    setDuplicateGuard(null)
                    setSelectedPreset(PRESET_AMOUNTS.includes(nextAmount) ? nextAmount : null)
                    setCustomAmountInput(PRESET_AMOUNTS.includes(nextAmount) ? '' : String(nextAmount))
                    void launchOrder('balance', nextAmount, undefined, { bypassDuplicateCheck: true })
                  }}
                >
                  {isZh
                    ? `改用 ${formatPaymentAmount(duplicateGuard.request.amountVal + 1, currency)} 下单`
                    : `Pay ${formatPaymentAmount(duplicateGuard.request.amountVal + 1, currency)} instead`}
                </button>
              ) : null}
            </div>
          ) : undefined
        }
      >
        {duplicateGuard ? (
          <div style={{ display: 'grid', gap: 10, fontSize: 13.5, lineHeight: 1.65 }}>
            {duplicateGuard.match.kind === 'pending' ? (
              <p style={{ margin: 0 }}>
                {isZh
                  ? `订单 #${duplicateGuard.match.order.id}（${formatPaymentAmount(duplicateGuard.match.order.pay_amount, normalizePaymentCurrency(duplicateGuard.match.order.currency || currency))}，剩余 ${formatRemainingClock(duplicateGuard.match.remainingMs)}）尚未支付。你可以直接继续支付原单，或点击「取消旧单」后再重新下单，避免同金额通道串单。`
                  : `Order #${duplicateGuard.match.order.id} (${formatPaymentAmount(duplicateGuard.match.order.pay_amount, normalizePaymentCurrency(duplicateGuard.match.order.currency || currency))}, ${formatRemainingClock(duplicateGuard.match.remainingMs)} left) is still pending. Resume it or cancel the old order before creating a new one.`}
              </p>
            ) : (
              <p style={{ margin: 0 }}>
                {isZh
                  ? `订单 #${duplicateGuard.match.order.id}（${formatPaymentAmount(duplicateGuard.match.order.pay_amount, normalizePaymentCurrency(duplicateGuard.match.order.currency || currency))}）已取消，但第三方收款通道还需约 ${formatRemainingClock(duplicateGuard.match.remainingMs)} 才会释放该金额匹配。立即重复下单同金额时，支付可能仍记入旧单；建议微调金额（如 +1）以秒级准确核销。`
                  : `Order #${duplicateGuard.match.order.id} (${formatPaymentAmount(duplicateGuard.match.order.pay_amount, normalizePaymentCurrency(duplicateGuard.match.order.currency || currency))}) was cancelled, but the payment channel keeps the same-amount slot for ${formatRemainingClock(duplicateGuard.match.remainingMs)}. Changing the amount slightly avoids cross-matching.`}
              </p>
            )}
          </div>
        ) : null}
      </UiDialog>

      <UiDialog
        open={Boolean(previewImage)}
        className="pearl-dialog-lightbox"
        onOpenChange={(open) => {
          if (!open) setPreviewImage('')
        }}
        title={isZh ? '帮助图片预览' : 'Help Preview'}
      >
        {previewImage ? (
          <img
            src={previewImage}
            alt={isZh ? '帮助说明大图预览' : 'Help preview image'}
            className="pearl-checkout-preview-image"
          />
        ) : null}
      </UiDialog>
    </PearlAccountPage>
  )
}

export function PurchasePage() {
  return (
    <PearlWorkspaceShell>
      <PurchaseContent />
    </PearlWorkspaceShell>
  )
}
