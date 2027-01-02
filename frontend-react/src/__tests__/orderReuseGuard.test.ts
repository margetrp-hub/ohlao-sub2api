import { describe, expect, it, vi } from 'vitest'
import type { PaymentOrder } from '@/api/contracts/orders'
import { authDomain } from '@/api/domains/auth'
import {
  canResumeOrderFromSnapshot,
  findCrossSettledOrder,
  findReusableOrConflictingOrder,
  isAmountMatchedChannel,
} from '@/features/payment/orderReuseGuard'
import { useAuthStore } from '@/stores/auth'

function makeOrder(overrides: Partial<PaymentOrder>): PaymentOrder {
  return {
    id: 3146,
    out_trade_no: 'sub2_20270102NdvyGVuV',
    order_type: 'balance',
    amount: 204,
    pay_amount: 200,
    currency: 'CNY',
    fee_rate: 0,
    payment_type: 'alipay',
    status: 'PENDING',
    created_at: '2027-01-02T21:53:43+08:00',
    expires_at: '2027-01-02T22:03:43+08:00',
    refund_amount: 0,
    ...overrides,
  }
}

describe('orderReuseGuard', () => {
  const nowMs = Date.parse('2027-01-02T21:54:00+08:00')

  it('detects unexpired PENDING order with matching method and pay_amount', () => {
    const match = findReusableOrConflictingOrder([makeOrder({})], {
      orderType: 'balance',
      paymentType: 'alipay',
      expectedPayAmount: 200,
      nowMs,
    })
    expect(match?.kind).toBe('pending')
    expect(match?.order.id).toBe(3146)
    expect(match?.remainingMs).toBeGreaterThan(500_000)
  })

  it('ignores expired PENDING orders', () => {
    const match = findReusableOrConflictingOrder(
      [makeOrder({ expires_at: '2027-01-02T21:53:55+08:00' })],
      {
        orderType: 'balance',
        paymentType: 'alipay',
        expectedPayAmount: 200,
        nowMs,
      },
    )
    expect(match).toBeNull()
  })

  it('detects recently CANCELLED same-amount alipay order still within channel expiry window', () => {
    const match = findReusableOrConflictingOrder([makeOrder({ status: 'CANCELLED' })], {
      orderType: 'balance',
      paymentType: 'alipay',
      expectedPayAmount: 200,
      nowMs,
    })
    expect(match?.kind).toBe('recently_cancelled')
    expect(match?.order.id).toBe(3146)
  })

  it('does not flag recently CANCELLED Stripe orders as amount-matched collision', () => {
    const match = findReusableOrConflictingOrder(
      [makeOrder({ status: 'CANCELLED', payment_type: 'stripe' })],
      {
        orderType: 'balance',
        paymentType: 'stripe',
        expectedPayAmount: 200,
        nowMs,
      },
    )
    expect(match).toBeNull()
  })

  it('enforces userId, outTradeNo, and sanitized URL invariants before resuming a snapshot', () => {
    const order = makeOrder({ id: 3146, out_trade_no: 'sub2_3146' })
    expect(
      canResumeOrderFromSnapshot(
        order,
        {
          userId: 602,
          orderId: 3146,
          outTradeNo: 'sub2_3146',
          payUrl: 'https://pay.example.com/submit.php?x=1',
          createdAt: nowMs,
        },
        602,
      ),
    ).toBe(true)
    // Rejects cross-account snapshot leakage
    expect(
      canResumeOrderFromSnapshot(
        order,
        {
          userId: 999,
          orderId: 3146,
          outTradeNo: 'sub2_3146',
          payUrl: 'https://pay.example.com/submit.php?x=1',
          createdAt: nowMs,
        },
        602,
      ),
    ).toBe(false)
    // Rejects snapshot missing userId when authenticated
    expect(
      canResumeOrderFromSnapshot(
        order,
        {
          orderId: 3146,
          outTradeNo: 'sub2_3146',
          payUrl: 'https://pay.example.com/submit.php?x=1',
          createdAt: nowMs,
        },
        602,
      ),
    ).toBe(false)
    // Rejects dangerous javascript: scheme
    expect(
      canResumeOrderFromSnapshot(
        order,
        {
          userId: 602,
          orderId: 3146,
          outTradeNo: 'sub2_3146',
          payUrl: 'javascript:alert(1)',
          createdAt: nowMs,
        },
        602,
      ),
    ).toBe(false)
    // Rejects mismatched out_trade_no
    expect(
      canResumeOrderFromSnapshot(
        order,
        {
          userId: 602,
          orderId: 3146,
          outTradeNo: 'sub2_other',
          payUrl: 'https://pay.example.com/submit.php?x=1',
          createdAt: nowMs,
        },
        602,
      ),
    ).toBe(false)
  })

  it('detects cross-settled older FIFO sibling #3146 while rejecting false positives', () => {
    const sibling = makeOrder({
      id: 3146,
      status: 'COMPLETED',
      paid_at: '2027-01-02T21:54:40+08:00',
      completed_at: '2027-01-02T21:54:40+08:00',
    })
    const current = makeOrder({
      id: 3147,
      status: 'PENDING',
      created_at: '2027-01-02T21:54:00+08:00',
    })
    const found = findCrossSettledOrder([current, sibling], {
      currentOrderId: 3147,
      expectedPayAmount: 200,
      currentCreatedAtMs: Date.parse('2027-01-02T21:54:00+08:00'),
      paymentType: 'alipay',
      orderType: 'balance',
      currency: 'CNY',
    })
    expect(found?.id).toBe(3146)

    // Reject if earlier order settled BEFORE current order was created (legitimate second top-up)
    const settledBefore = makeOrder({
      id: 3146,
      status: 'COMPLETED',
      paid_at: '2027-01-02T21:53:50+08:00',
      completed_at: '2027-01-02T21:53:50+08:00',
    })
    expect(
      findCrossSettledOrder([current, settledBefore], {
        currentOrderId: 3147,
        expectedPayAmount: 200,
        currentCreatedAtMs: Date.parse('2027-01-02T21:54:00+08:00'),
        paymentType: 'alipay',
        orderType: 'balance',
        currency: 'CNY',
      }),
    ).toBeNull()

    // Reject different payment channel / currency / non-FIFO newer order / Stripe
    expect(
      findCrossSettledOrder([makeOrder({ id: 3148, status: 'COMPLETED', paid_at: '2027-01-02T21:54:40+08:00' })], {
        currentOrderId: 3147,
        expectedPayAmount: 200,
        currentCreatedAtMs: Date.parse('2027-01-02T21:54:00+08:00'),
        paymentType: 'alipay',
        orderType: 'balance',
        currency: 'CNY',
      }),
    ).toBeNull()
    expect(
      findCrossSettledOrder([makeOrder({ id: 3146, status: 'COMPLETED', payment_type: 'wxpay', paid_at: '2027-01-02T21:54:40+08:00' })], {
        currentOrderId: 3147,
        expectedPayAmount: 200,
        currentCreatedAtMs: Date.parse('2027-01-02T21:54:00+08:00'),
        paymentType: 'alipay',
        orderType: 'balance',
        currency: 'CNY',
      }),
    ).toBeNull()
    expect(
      findCrossSettledOrder([makeOrder({ id: 3146, status: 'COMPLETED', payment_type: 'stripe', paid_at: '2027-01-02T21:54:40+08:00' })], {
        currentOrderId: 3147,
        expectedPayAmount: 200,
        currentCreatedAtMs: Date.parse('2027-01-02T21:54:00+08:00'),
        paymentType: 'stripe',
        orderType: 'balance',
        currency: 'USD',
      }),
    ).toBeNull()
  })

  it('classifies amount-matched QR channels vs card channels accurately', () => {
    expect(isAmountMatchedChannel('alipay')).toBe(true)
    expect(isAmountMatchedChannel('wxpay')).toBe(true)
    expect(isAmountMatchedChannel('easypay')).toBe(true)
    expect(isAmountMatchedChannel('stripe')).toBe(false)
    expect(isAmountMatchedChannel('airwallex')).toBe(false)
  })

  it('deduplicates concurrent refreshUser calls and throttles refreshUserIfStale', async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      user: { id: 602, email: 'u@example.com', role: 'user', balance: 50 } as never,
      isAdmin: false,
    })
    const spy = vi.spyOn(authDomain, 'getCurrentUser').mockResolvedValue({
      id: 602,
      email: 'u@example.com',
      role: 'user',
      balance: 254,
    } as never)
    try {
      const [a, b] = await Promise.all([
        useAuthStore.getState().refreshUser(),
        useAuthStore.getState().refreshUser(),
      ])
      expect(spy).toHaveBeenCalledTimes(1)
      expect(a?.balance).toBe(254)
      expect(b?.balance).toBe(254)
      expect(useAuthStore.getState().user?.balance).toBe(254)

      await useAuthStore.getState().refreshUserIfStale(60_000)
      expect(spy).toHaveBeenCalledTimes(1)

      await useAuthStore.getState().refreshUserIfStale(0)
      expect(spy).toHaveBeenCalledTimes(2)
    } finally {
      spy.mockRestore()
    }
  })
})
