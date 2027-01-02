/**
 * Pure guards preventing duplicate-amount EasyPay / personal QR channel collisions
 * and detecting cross-settled sibling orders when an earlier same-amount order
 * receives the webhook while the user is watching a newer order.
 *
 * Security invariants:
 * - Never trusts client-side state to credit balance; only surfaces server-confirmed
 *   COMPLETED orders belonging to the authenticated user.
 * - Enforces userId + outTradeNo + sanitized URL checks before resuming a local snapshot.
 * - Cross-settled detection is strictly limited to older (FIFO id < currentId) orders on
 *   the exact same amount-matched channel, order_type, currency, and pay_amount whose
 *   server paid_at/completed_at occurred strictly at or after the current order's created_at.
 */
import type { PaymentOrder } from '@/api/contracts/orders'
import type { PaymentRecoverySnapshot } from '@/api/domains/payment'
import { normalizePaymentCurrency } from '@/lib/currency'
import { sanitizeUrl } from '@/lib/url'

const AMOUNT_MATCH_EPSILON = 0.01
const MIN_REMAINING_MS = 10_000

const AMOUNT_MATCHED_CHANNELS = new Set([
  'alipay',
  'alipay_qr',
  'alipay_direct',
  'wxpay',
  'wxpay_qr',
  'wxpay_direct',
  'wechat',
  'easypay',
])

export type DuplicateOrderKind = 'pending' | 'recently_cancelled'

export interface DuplicateOrderMatch {
  kind: DuplicateOrderKind
  order: PaymentOrder
  remainingMs: number
}

export interface CrossSettleContext {
  currentOrderId: number
  expectedPayAmount: number
  currentCreatedAtMs: number
  paymentType: string
  orderType?: string
  currency?: string
}

export function isAmountMatchedChannel(paymentType: string): boolean {
  const key = (paymentType || '').trim().toLowerCase()
  if (!key) return false
  if (AMOUNT_MATCHED_CHANNELS.has(key)) return true
  return key.includes('alipay') || key.includes('wxpay') || key.includes('wechat') || key.includes('easypay')
}

function parseMs(iso?: string | null): number {
  if (!iso) return NaN
  return Date.parse(iso)
}

export function findReusableOrConflictingOrder(
  orders: readonly PaymentOrder[],
  criteria: {
    orderType: 'balance' | 'subscription'
    paymentType: string
    expectedPayAmount: number
    nowMs?: number
  },
): DuplicateOrderMatch | null {
  const nowMs = criteria.nowMs ?? Date.now()
  if (!Number.isFinite(criteria.expectedPayAmount) || criteria.expectedPayAmount <= 0) return null

  const normalizedType = (criteria.paymentType || '').trim().toLowerCase()
  let cancelledFallback: DuplicateOrderMatch | null = null

  for (const order of orders) {
    if (!order) continue
    if (order.order_type && order.order_type !== criteria.orderType) continue
    if ((order.payment_type || '').trim().toLowerCase() !== normalizedType) continue
    if (Math.abs((order.pay_amount ?? 0) - criteria.expectedPayAmount) >= AMOUNT_MATCH_EPSILON) continue

    const expiresMs = parseMs(order.expires_at)
    if (!Number.isFinite(expiresMs)) continue
    const remainingMs = expiresMs - nowMs
    if (remainingMs <= MIN_REMAINING_MS) continue

    const status = (order.status || '').toUpperCase()
    if (status === 'PENDING') {
      return { kind: 'pending', order, remainingMs }
    }
    if (status === 'CANCELLED' && !cancelledFallback && isAmountMatchedChannel(normalizedType)) {
      cancelledFallback = { kind: 'recently_cancelled', order, remainingMs }
    }
  }

  return cancelledFallback
}

export function canResumeOrderFromSnapshot(
  order: PaymentOrder,
  snapshot: PaymentRecoverySnapshot | null,
  currentUserId?: number,
): boolean {
  if (!snapshot || snapshot.orderId !== order.id) return false
  if (currentUserId && snapshot.userId && snapshot.userId !== currentUserId) return false
  if (currentUserId && !snapshot.userId) return false
  if (snapshot.outTradeNo && order.out_trade_no && snapshot.outTradeNo !== order.out_trade_no) {
    return false
  }
  const hasSafePayUrl = Boolean(snapshot.payUrl && sanitizeUrl(snapshot.payUrl))
  return Boolean(hasSafePayUrl || snapshot.qrCode || snapshot.clientSecret || snapshot.intentId)
}

export function findCrossSettledOrder(
  orders: readonly PaymentOrder[],
  ctx: CrossSettleContext,
): PaymentOrder | null {
  if (
    !ctx.currentOrderId ||
    !Number.isFinite(ctx.expectedPayAmount) ||
    ctx.expectedPayAmount <= 0 ||
    !Number.isFinite(ctx.currentCreatedAtMs) ||
    !isAmountMatchedChannel(ctx.paymentType)
  ) {
    return null
  }
  const normalizedType = ctx.paymentType.trim().toLowerCase()
  const normalizedCurrency = ctx.currency ? normalizePaymentCurrency(ctx.currency) : ''

  for (const order of orders) {
    if (!order || order.id >= ctx.currentOrderId) continue
    if ((order.status || '').toUpperCase() !== 'COMPLETED') continue
    if ((order.payment_type || '').trim().toLowerCase() !== normalizedType) continue
    if (ctx.orderType && order.order_type && order.order_type !== ctx.orderType) continue
    if (
      normalizedCurrency &&
      order.currency &&
      normalizePaymentCurrency(order.currency) !== normalizedCurrency
    ) {
      continue
    }
    if (Math.abs((order.pay_amount ?? 0) - ctx.expectedPayAmount) >= AMOUNT_MATCH_EPSILON) continue
    const settledMs = parseMs(order.paid_at || order.completed_at)
    if (Number.isFinite(settledMs) && settledMs >= ctx.currentCreatedAtMs) {
      return order
    }
  }
  return null
}

export function formatRemainingClock(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000))
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0')
  const ss = String(totalSec % 60).padStart(2, '0')
  return `${mm}:${ss}`
}
