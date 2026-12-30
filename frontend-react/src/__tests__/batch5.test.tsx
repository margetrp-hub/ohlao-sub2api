import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { PurchasePage } from '@/features/payment/PurchasePage'
import { PaymentResultPage } from '@/features/payment/PaymentSubPages'
import { paymentDomain } from '@/api/domains/payment'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { useAuthStore } from '@/stores/auth'
import { setLocale } from '@/i18n'

function renderPage(initialEntry: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ThemeRoot>{element}</ThemeRoot>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Batch 5 payment pages 1:1 parity', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    useAuthStore.setState({
      isAuthenticated: true,
      isAdmin: false,
      user: { id: 7, email: 'demo@ohlao.ai', username: 'Demo', role: 'user', balance: 88.5 },
    })
    vi.restoreAllMocks()
  })

  it('PurchasePage renders checkout methods even when Go backend omits available field', async () => {
    vi.spyOn(paymentDomain, 'getCheckoutInfo').mockResolvedValueOnce({
      methods: {
        alipay: {
          payment_type: 'alipay',
          currency: 'CNY',
          display_name: '支付宝',
          daily_limit: 50000,
          single_min: 10,
          single_max: 5000,
          fee_rate: 0,
        },
        disabled_method: {
          payment_type: 'disabled_method',
          currency: 'CNY',
          display_name: '已停用渠道',
          daily_limit: 0,
          single_min: 0,
          single_max: 0,
          fee_rate: 0,
          available: false,
        },
      },
      global_min: 10,
      global_max: 5000,
      plans: [],
      balance_disabled: false,
      balance_recharge_multiplier: 1,
      subscription_usd_to_cny_rate: 7.2,
      recharge_fee_rate: 0,
      help_text: '',
      help_image_url: '',
      stripe_publishable_key: '',
    })
    vi.spyOn(subscriptionsDomain, 'getActiveSubscriptions').mockResolvedValueOnce([])

    renderPage('/purchase?amount=100', <PurchasePage />)
    expect(await screen.findByText('支付宝')).toBeInTheDocument()
    expect(screen.queryByText('已停用渠道')).not.toBeInTheDocument()
    expect(screen.getByTestId('recharge-credited-row')).toHaveTextContent('$100.00')
  })

  it('PaymentResultPage verifies completed order and renders connect CTA', async () => {
    vi.spyOn(paymentDomain, 'getOrder').mockResolvedValueOnce({
      id: 501,
      amount: 100,
      pay_amount: 100,
      currency: 'CNY',
      fee_rate: 0,
      payment_type: 'alipay',
      out_trade_no: 'ORD-501',
      status: 'COMPLETED',
      order_type: 'balance',
      created_at: '2026-12-29T00:00:00Z',
      expires_at: '2026-12-29T00:15:00Z',
    })
    renderPage('/payment/result?order_id=501', <PaymentResultPage />)
    expect(await screen.findByText('ORD-501')).toBeInTheDocument()
    expect(screen.getByTestId('result-connect-now')).toBeInTheDocument()
  })
})
