/**
 * Payment domain — checkout info, order creation, polling, verification, and local recovery snapshot.
 * Mirrors Vue `frontend/src/api/payment.ts`.
 */
import { apiRequest } from '../transport'

export interface RechargeBonusTier {
  min_amount: number
  bonus_percent: number
}

export interface MethodLimit {
  payment_type?: string
  currency?: string
  display_name?: string
  daily_limit: number
  daily_used?: number
  daily_remaining?: number
  single_min: number
  single_max: number
  fee_rate: number
  available?: boolean
}

export interface SubscriptionPlan {
  id: number
  group_id: number
  group_platform?: string
  group_name?: string
  rate_multiplier?: number
  daily_limit_usd?: number | null
  weekly_limit_usd?: number | null
  monthly_limit_usd?: number | null
  name: string
  description: string
  price: number
  original_price?: number
  currency?: string
  validity_days: number
  validity_unit: string
  features: string[]
  for_sale: boolean
  sort_order: number
}

export interface CheckoutInfoResponse {
  methods: Record<string, MethodLimit>
  global_min: number
  global_max: number
  plans: SubscriptionPlan[]
  balance_disabled: boolean
  balance_recharge_multiplier: number
  subscription_usd_to_cny_rate: number
  recharge_fee_rate: number
  recharge_bonus_tiers?: RechargeBonusTier[]
  recharge_bonus_mode?: string
  recharge_bonus_notice?: string
  recharge_bonus_ineligible_b2b?: boolean
  help_text: string
  help_image_url: string
  stripe_publishable_key: string
  alipay_force_qrcode?: boolean
  alipay_mobile_precreate_deep_link?: boolean
}

export interface PaymentConfig {
  payment_enabled: boolean
  stripe_publishable_key?: string
  min_amount?: number
  max_amount?: number
  balance_recharge_multiplier?: number
}

export interface CreateOrderRequest {
  amount: number
  payment_type: string
  order_type: 'balance' | 'subscription'
  plan_id?: number
  return_url?: string
  wechat_resume_token?: string
  openid?: string
  is_mobile?: boolean
}

export interface CreateOrderResult {
  order_id: number
  amount: number
  pay_url?: string
  qr_code?: string
  client_secret?: string
  intent_id?: string
  currency?: string
  country_code?: string
  payment_env?: string
  pay_amount: number
  fee_rate: number
  bonus_amount?: number
  expires_at: string
  result_type?: string
  payment_type?: string
  out_trade_no?: string
  resume_token?: string
  oauth?: { authorize_url?: string }
}

export interface PaymentOrderDetail {
  id: number
  amount: number
  pay_amount: number
  currency?: string
  fee_rate: number
  bonus_amount?: number
  payment_type: string
  out_trade_no: string
  status: string
  order_type: string
  created_at: string
  expires_at: string
}

export interface PublicOrderVerifyResult {
  out_trade_no: string
  status: string
  paid: boolean
  created_at: string
  expires_at: string
}

export const PAYMENT_RECOVERY_STORAGE_KEY = 'sub2api_payment_recovery_v1'

export interface PaymentRecoverySnapshot {
  userId?: number
  orderId: number
  outTradeNo?: string
  resumeToken?: string
  paymentType?: string
  orderType?: string
  payAmount?: number
  expiresAt?: string
  clientSecret?: string
  intentId?: string
  currency?: string
  countryCode?: string
  paymentEnv?: string
  payUrl?: string
  qrCode?: string
  createdAt: number
}

export function writePaymentRecoverySnapshot(snapshot: PaymentRecoverySnapshot): void {
  try {
    localStorage.setItem(PAYMENT_RECOVERY_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // ignore storage errors
  }
}

export function readPaymentRecoverySnapshot(): PaymentRecoverySnapshot | null {
  try {
    const raw = localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PaymentRecoverySnapshot
    if (!parsed || typeof parsed.orderId !== 'number') return null
    if (Date.now() - (parsed.createdAt || 0) > 2 * 3_600_000) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPaymentRecoverySnapshot(): void {
  try {
    localStorage.removeItem(PAYMENT_RECOVERY_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export const paymentDomain = {
  getConfig(signal?: AbortSignal): Promise<PaymentConfig> {
    return apiRequest<PaymentConfig>('/payment/config', { signal })
  },
  getCheckoutInfo(signal?: AbortSignal): Promise<CheckoutInfoResponse> {
    return apiRequest<CheckoutInfoResponse>('/payment/checkout-info', { signal })
  },
  createOrder(payload: CreateOrderRequest): Promise<CreateOrderResult> {
    return apiRequest<CreateOrderResult>('/payment/orders', { method: 'POST', body: payload })
  },
  getOrder(id: number, signal?: AbortSignal): Promise<PaymentOrderDetail> {
    return apiRequest<PaymentOrderDetail>(`/payment/orders/${id}`, { signal })
  },
  cancelOrder(id: number): Promise<void> {
    return apiRequest<void>(`/payment/orders/${id}/cancel`, { method: 'POST' })
  },
  verifyOrder(outTradeNo: string): Promise<PaymentOrderDetail> {
    return apiRequest<PaymentOrderDetail>('/payment/orders/verify', {
      method: 'POST',
      body: { out_trade_no: outTradeNo },
    })
  },
  verifyOrderPublic(outTradeNo: string): Promise<PublicOrderVerifyResult> {
    return apiRequest<PublicOrderVerifyResult>('/payment/public/orders/verify', {
      method: 'POST',
      body: { out_trade_no: outTradeNo },
      anonymous: true,
    })
  },
  resolveOrderPublicByResumeToken(resumeToken: string): Promise<PublicOrderVerifyResult> {
    return apiRequest<PublicOrderVerifyResult>('/payment/public/orders/resolve', {
      method: 'POST',
      body: { resume_token: resumeToken },
      anonymous: true,
    })
  },
}
