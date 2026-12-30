/**
 * /purchase — 1:1 mirror of Vue PaymentView.vue (Top Up / Subscription Plans / Redeem tabs, bonus quotes, method limits, order launch).
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleAlert,
  CreditCard,
  Layers3,
  LoaderCircle,
  ReceiptText,
  Wallet,
} from 'lucide-react'
import { UiSegmentedControl, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { Markdown } from '@/components/Markdown'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { RedeemPanel } from '@/features/redeem/RedeemPage'
import {
  paymentDomain,
  writePaymentRecoverySnapshot,
  type SubscriptionPlan,
} from '@/api/domains/payment'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/lib/currency'
import { formatUsd } from '@/lib/format'
import { sanitizeUrl } from '@/lib/url'
import { useAuthStore } from '@/stores/auth'

const PRESET_AMOUNTS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]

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

  const [tab, setTab] = useState<'recharge' | 'subscription' | 'redeem'>(() => {
    const q = searchParams.get('tab')
    if (q === 'subscription') return 'subscription'
    if (q === 'redeem') return 'redeem'
    return 'recharge'
  })
  const [amountInput, setAmountInput] = useState(() => {
    const q = Number(searchParams.get('amount'))
    return Number.isFinite(q) && q > 0 ? String(q) : '100'
  })
  const [selectedMethod, setSelectedMethod] = useState('')
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null)
  const [submitting, setSubmitting] = useState(false)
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
    }
  }, [methodEntries, selectedMethod])

  useEffect(() => {
    if (checkout?.balance_disabled && (checkout.plans?.length ?? 0) > 0) {
      setTab('subscription')
    }
  }, [checkout?.balance_disabled, checkout?.plans?.length])

  const currentMethod = selectedMethod ? checkout?.methods?.[selectedMethod] : undefined
  const currency = normalizePaymentCurrency(currentMethod?.currency)
  const multiplier = checkout?.balance_recharge_multiplier || 1
  const parsedAmount = Math.max(0, Number(amountInput) || 0)
  const feeRate = (() => {
    const methodFee = Number(currentMethod?.fee_rate)
    if (Number.isFinite(methodFee) && methodFee > 0) return methodFee
    const globalFee = Number(checkout?.recharge_fee_rate)
    return Number.isFinite(globalFee) && globalFee > 0 ? globalFee : 0
  })()

  const bonusQuote = useMemo(() => {
    if (checkout?.recharge_bonus_ineligible_b2b) return { percent: 0, bonusUsd: 0, discount: 0 }
    const tiers = [...(checkout?.recharge_bonus_tiers ?? [])].sort((a, b) => b.min_amount - a.min_amount)
    const matched = tiers.find((tier) => parsedAmount >= tier.min_amount)
    if (!matched || matched.bonus_percent <= 0) return { percent: 0, bonusUsd: 0, discount: 0 }
    const mode = (checkout?.recharge_bonus_mode || 'bonus').toLowerCase()
    if (mode === 'discount') {
      const discount = Math.round(parsedAmount * (matched.bonus_percent / 100) * 100) / 100
      return { percent: matched.bonus_percent, bonusUsd: 0, discount }
    }
    const baseUsd = parsedAmount * multiplier
    const bonusUsd = Math.round(baseUsd * (matched.bonus_percent / 100) * 100) / 100
    return { percent: matched.bonus_percent, bonusUsd, discount: 0 }
  }, [checkout, multiplier, parsedAmount])

  const payableBase = Math.max(0, parsedAmount - bonusQuote.discount)
  const feeAmount =
    feeRate > 0 && payableBase > 0 ? Math.ceil(((payableBase * feeRate) / 100) * 100) / 100 : 0
  const totalPay = Math.round((payableBase + feeAmount) * 100) / 100
  const creditedUsd = Math.round((parsedAmount * multiplier + bonusQuote.bonusUsd) * 100) / 100

  const minAmt = currentMethod?.single_min || checkout?.global_min || 1
  const maxAmt = currentMethod?.single_max || checkout?.global_max || 0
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

  async function launchOrder(orderType: 'balance' | 'subscription', amountVal: number, planId?: number) {
    if (!selectedMethod || submitting) return
    setSubmitting(true)
    setErrorMessage('')
    try {
      const res = await paymentDomain.createOrder({
        amount: amountVal,
        payment_type: selectedMethod,
        order_type: orderType,
        plan_id: planId,
        return_url: `${window.location.origin}/payment/result`,
        is_mobile: typeof navigator !== 'undefined' && /Mobile|Android|iPhone/i.test(navigator.userAgent),
      })
      writePaymentRecoverySnapshot({
        orderId: res.order_id,
        outTradeNo: res.out_trade_no,
        resumeToken: res.resume_token,
        paymentType: res.payment_type || selectedMethod,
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
        window.location.assign(res.oauth.authorize_url)
        return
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

  const plans = checkout?.plans ?? []
  const safeHelpImg = sanitizeUrl(checkout?.help_image_url || '', { allowRelative: true })
  const tabOptions = useMemo(() => {
    const opts: Array<{ value: 'recharge' | 'subscription' | 'redeem'; label: string }> = []
    if (!checkout?.balance_disabled) {
      opts.push({ value: 'recharge', label: t('payment.tabTopUp') })
    }
    if (plans.length > 0) {
      opts.push({ value: 'subscription', label: t('payment.tabSubscribe') })
    }
    opts.push({ value: 'redeem', label: t('nav.redeem') })
    return opts
  }, [checkout?.balance_disabled, plans.length, t])

  return (
    <PearlAccountPage title={t('payment.title')} actions={headerActions}>
      <div className="pearl-checkout-page b3-stack">
        {!selectedPlan && tabOptions.length > 1 && (
          <UiSegmentedControl
            value={tab}
            label={t('payment.title')}
            options={tabOptions}
            onValueChange={(v) => setTab(String(v) as 'recharge' | 'subscription' | 'redeem')}
          />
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
                    <CreditCard size={26} style={{ opacity: 0.6 }} />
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
                      {checkout?.recharge_bonus_notice && !checkout.recharge_bonus_ineligible_b2b && (
                        <div className="pearl-checkout-promotion" data-testid="recharge-bonus-notice">
                          <Markdown source={checkout.recharge_bonus_notice} />
                        </div>
                      )}
                      <div className="pearl-checkout-amount">
                        <div className="pearl-checkout-amount-options">
                          {PRESET_AMOUNTS.map((val) => {
                            const active = parsedAmount === val
                            return (
                              <button
                                key={val}
                                type="button"
                                className="pearl-checkout-amount-option"
                                aria-pressed={active}
                                onClick={() => setAmountInput(String(val))}
                              >
                                <span className="pearl-checkout-amount-value">
                                  {formatPaymentAmount(val, currency)}
                                </span>
                                <span className="pearl-checkout-amount-credit">
                                  ≈ ${(val * multiplier).toFixed(2)}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                        <div className="pearl-checkout-custom-amount">
                          <span>{currency === 'USD' ? '$' : '¥'}</span>
                          <input
                            type="number"
                            min={minAmt}
                            step="any"
                            value={amountInput}
                            aria-label={t('payment.paymentAmount')}
                            onChange={(e) => setAmountInput(e.target.value)}
                          />
                          <small>{currency}</small>
                        </div>
                        {amountError && (
                          <p className="pearl-checkout-inline-error" role="status">
                            {amountError}
                          </p>
                        )}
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
                        <details open className="pearl-checkout-help">
                          <summary>
                            {t('common.info')}
                            <ChevronDown size={14} />
                          </summary>
                          <div className="pearl-checkout-help-body">
                            {safeHelpImg && <img src={safeHelpImg} alt="" style={{ maxWidth: 110, borderRadius: 8 }} />}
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
                          </div>
                          <span className="pearl-checkout-choice">
                            {selectedMethod === key && <Check size={11} />}
                          </span>
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <button
                    type="button"
                    className="btn btn-primary pearl-checkout-submit"
                    disabled={!selectedMethod || submitting}
                    onClick={() => void launchOrder('subscription', selectedPlan.price, selectedPlan.id)}
                  >
                    {submitting ? t('common.processing') : t('payment.createOrder')}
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
                    {plans.map((plan) => (
                      <article key={plan.id} className="pearl-purchase-plan">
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
                            {plan.features.map((f, idx) => (
                              <li key={idx}>
                                <Check size={13} />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary pearl-purchase-select"
                          onClick={() => setSelectedPlan(plan)}
                        >
                          <span>{isZh ? '立即订阅' : 'Select Plan'}</span>
                          <ArrowUpRight size={14} />
                        </button>
                      </article>
                    ))}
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
              </div>
            )}
          </>
        )}
      </div>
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
