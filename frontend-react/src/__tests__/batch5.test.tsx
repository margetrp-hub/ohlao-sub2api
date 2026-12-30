import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { PurchasePage } from '@/features/payment/PurchasePage'
import { PaymentResultPage } from '@/features/payment/PaymentSubPages'
import { paymentDomain } from '@/api/domains/payment'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { useAppStore } from '@/stores/app'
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
    useAppStore.setState({
      isSubsite: false,
      paymentEnabled: true,
      subscriptionEnabled: true,
      publicSettings: {
        subscription_enabled: true,
        payment_enabled: true,
        custom_menu_items: [
          {
            id: 'backup-1',
            label: '在线充值（备用）',
            url: 'https://example.com/shop/ohlao',
            visibility: 'user',
            sort_order: 0,
          },
          {
            id: 'custom-tool-1',
            label: '智商检测（点新窗口打开）',
            url: 'https://example.com/tool',
            visibility: 'user',
            sort_order: 1,
          },
        ],
      },
    })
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
      recharge_bonus_tiers: [
        { min_amount: 100, bonus_percent: 2 },
        { min_amount: 500, bonus_percent: 4 },
        { min_amount: 1000, bonus_percent: 5 },
      ],
      help_text: '售后群：1104213764',
      help_image_url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
      stripe_publishable_key: '',
    })
    vi.spyOn(subscriptionsDomain, 'getActiveSubscriptions').mockResolvedValueOnce([])

    renderPage('/purchase?amount=100', <PurchasePage />)
    expect(await screen.findByText('支付宝')).toBeInTheDocument()
    expect(screen.queryByText('已停用渠道')).not.toBeInTheDocument()
    // Preset cards show plain numbers + bonus only (no currency symbol or ≈)
    const btn100 = screen.getByTestId('quick-amount-100')
    expect(btn100).toHaveTextContent('100')
    expect(btn100).toHaveTextContent('赠 2 (+2%)')
    expect(btn100.textContent).not.toMatch(/[¥$≈]/)
    const btn50 = screen.getByTestId('quick-amount-50')
    expect(btn50.textContent?.trim()).toBe('50')
    // Custom amount input defaults to empty with placeholder and appears above quick presets
    const customInput = screen.getByPlaceholderText('自定义金额') as HTMLInputElement
    expect(customInput.value).toBe('')
    expect(
      Boolean(customInput.compareDocumentPosition(btn100) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
    // Base64 data:image help image renders cleanly inside the help disclosure
    const helpImg = document.querySelector('.pearl-checkout-help-image img') as HTMLImageElement | null
    expect(helpImg).not.toBeNull()
    expect(helpImg?.getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    expect(screen.getByTestId('recharge-credited-row')).toHaveTextContent('$102.00')
    // Subscription tab renders whenever subscriptionEnabled is true (even when plans list is empty)
    expect(screen.getByRole('tab', { name: '订阅' })).toBeInTheDocument()
    // External backup recharge link renders beside checkout tabs, while non-purchase custom item renders in sidebar
    const extLink = screen.getByTestId('backup-recharge-link')
    expect(extLink).toHaveTextContent('在线充值（备用）')
    expect(extLink).toHaveAttribute('href', 'https://example.com/shop/ohlao')
    expect(screen.getByText('智商检测（点新窗口打开）')).toBeInTheDocument()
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
