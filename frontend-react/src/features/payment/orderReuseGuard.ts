/**
 * Pure guards preventing duplicate-amount EasyPay / personal QR channel collisions
 * and detecting cross-settled sibling orders when an earlier same-amount order
 * receives the webhook while the user is watching a newer order.
 */
import type { PaymentOrder } from '@/api/contracts/orders'
import type { PaymentRecoverySnapshot } from '@/api/domains/payment'

const AMOUNT_MATCH_EPSILON = 0.01
const MIN_REMAINING_MS = 10_000
const CROSS_SETTLE_GRACE_MS = 30_000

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
): boolean {
  if (!snapshot || snapshot.orderId !== order.id) return false
  return Boolean(snapshot.payUrl || snapshot.qrCode || snapshot.clientSecret || snapshot.intentId)
}

export function findCrossSettledOrder(
  orders: readonly PaymentOrder[],
  currentOrderId: number,
  expectedPayAmount: number,
  currentCreatedAtMs: number,
): PaymentOrder | null {
  if (!currentOrderId || !Number.isFinite(expectedPayAmount) || expectedPayAmount <= 0) return null
  const earliestMs = Number.isFinite(currentCreatedAtMs)
    ? currentCreatedAtMs - CROSS_SETTLE_GRACE_MS
    : Date.now() - 15 * 60_000

  for (const order of orders) {
    if (!order || order.id === currentOrderId) continue
    const status = (order.status || '').toUpperCase()
    if (status !== 'COMPLETED' && status !== 'PAID') continue
    if (Math.abs((order.pay_amount ?? 0) - expectedPayAmount) >= AMOUNT_MATCH_EPSILON) continue
    const settledMs = parseMs(order.paid_at || order.completed_at)
    if (Number.isFinite(settledMs) && settledMs >= earliestMs) {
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
