import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Markdown } from '@/components/Markdown'
import { PlaneLink } from '@/app/PlaneLink'
import { ThemeRoot } from '@/app/ThemeRoot'
import { PearlWeatherBadge } from '@/components/PearlWeatherBadge'
import { PurchasePage } from '@/features/payment/PurchasePage'
import {
  resolveSafeInternalRedirect,
  sanitizeOAuthRedirectUrl,
  sanitizeUrl,
} from '@/lib/url'
import {
  AUTH_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  TOKEN_EXPIRES_AT_KEY,
  refreshAuthTokens,
} from '@/api/tokenRefresh'
import { paymentDomain } from '@/api/domains/payment'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { setLocale } from '@/i18n'

function renderWithProviders(initialEntry: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ThemeRoot>{element}</ThemeRoot>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('React defensive security (XSS / Injection / Open-Redirect / Isolation)', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    vi.restoreAllMocks()
  })

  it('neutralizes XSS payloads in Markdown (script, onerror, svg onload, javascript: URI, iframe)', () => {
    const hostileMd = [
      '<script>window.__xss=1</script>',
      '<img src="x" onerror="window.__xss=2" />',
      '<svg onload="window.__xss=3"></svg>',
      '[Click Me](javascript:alert(1))',
      '<iframe src="https://evil.example/phish"></iframe>',
      'Safe **bold** text',
    ].join('\n\n')

    const { container } = render(<Markdown source={hostileMd} />)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.innerHTML).not.toMatch(/onerror\s*=|onload\s*=|javascript:/i)
    expect(container.textContent).toContain('Safe bold text')
  })

  it('blocks Open-Redirect & dangerous protocol schemes across URL sanitizers', () => {
    // Internal redirects: reject protocol-relative, backslash bypass, absolute URLs, control chars
    expect(resolveSafeInternalRedirect('//evil.com/phish')).toBe('/dashboard')
    expect(resolveSafeInternalRedirect('/\\evil.com/phish')).toBe('/dashboard')
    expect(resolveSafeInternalRedirect('/foo\\bar')).toBe('/dashboard')
    expect(resolveSafeInternalRedirect('https://evil.com')).toBe('/dashboard')
    expect(resolveSafeInternalRedirect('javascript:alert(1)')).toBe('/dashboard')
    expect(resolveSafeInternalRedirect('/\n/evil.com')).toBe('/dashboard')
    // Legitimate internal routes preserved
    expect(resolveSafeInternalRedirect('/purchase?tab=subscription#top')).toBe(
      '/purchase?tab=subscription#top',
    )

    // External URL sanitizer
    expect(sanitizeUrl('javascript:alert(1)')).toBe('')
    expect(sanitizeUrl('vbscript:msgbox(1)')).toBe('')
    expect(sanitizeUrl('data:text/html,<script>alert(1)</script>', { allowDataUrl: true })).toBe('')
    expect(sanitizeUrl('data:image/png;base64,abc', { allowDataUrl: true })).toBe(
      'data:image/png;base64,abc',
    )
    expect(sanitizeUrl('//evil.com', { allowRelative: true })).toBe('')

    // MCP / OAuth redirect sanitizer
    expect(sanitizeOAuthRedirectUrl('javascript:alert(1)')).toBe('')
    expect(sanitizeOAuthRedirectUrl('data:text/html,hi')).toBe('')
    expect(sanitizeOAuthRedirectUrl('file:///etc/passwd')).toBe('')
    expect(sanitizeOAuthRedirectUrl('cursor://mcp/callback?code=123')).toBe(
      'cursor://mcp/callback?code=123',
    )
    expect(sanitizeOAuthRedirectUrl('https://client.example/cb?code=123')).toBe(
      'https://client.example/cb?code=123',
    )
  })

  it('sanitizes hostile PlaneLink href and enforces rel="noopener noreferrer" on _blank', () => {
    const { container } = render(
      <MemoryRouter>
        <PlaneLink to="javascript:alert(1)">Bad</PlaneLink>
        <PlaneLink to="https://example.com" target="_blank">
          External
        </PlaneLink>
      </MemoryRouter>,
    )
    const links = container.querySelectorAll('a')
    expect(links[0].getAttribute('href')).toBe('/')
    expect(links[1].getAttribute('rel')).toBe('noopener noreferrer')
  })

  it('enforces subsite whitelabel isolation on PearlWeatherBadge', () => {
    useAppStore.setState({ isSubsite: true, publicSettings: { is_subsite: true } })
    const { container } = renderWithProviders('/dashboard', <PearlWeatherBadge />)
    expect(container.querySelector('[data-testid="pearl-weather-badge"]')).toBeNull()
  })
})

describe('React concurrency & race-condition resilience', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    vi.restoreAllMocks()
  })

  it('deduplicates 12 simultaneous token refreshes into exactly 1 POST /auth/refresh (Single-Flight)', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'expired-jwt')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-token-1')
    localStorage.setItem(TOKEN_EXPIRES_AT_KEY, String(Date.now() - 5000))

    let fetchCalls = 0
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      fetchCalls += 1
      await new Promise((r) => setTimeout(r, 30))
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            access_token: 'fresh-jwt-2',
            refresh_token: 'refresh-token-2',
            expires_in: 3600,
            token_type: 'Bearer',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    })

    const results = await Promise.all(
      Array.from({ length: 12 }, () => refreshAuthTokens({ failedAccessToken: 'expired-jwt' })),
    )

    expect(fetchCalls).toBe(1)
    expect(results.every((r) => r.access_token === 'fresh-jwt-2')).toBe(true)
    fetchSpy.mockRestore()
  })

  it('prevents duplicate order creation under rapid same-tick concurrent double-clicks', async () => {
    useAppStore.setState({
      isSubsite: false,
      paymentEnabled: true,
      subscriptionEnabled: true,
      publicSettings: { payment_enabled: true, subscription_enabled: true },
    })
    useAuthStore.setState({
      isAuthenticated: true,
      isAdmin: false,
      user: { id: 9, email: 'c@ohlao.ai', username: 'C', role: 'user', balance: 10 },
    })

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
      },
      global_min: 10,
      global_max: 5000,
      plans: [],
      balance_disabled: false,
      balance_recharge_multiplier: 1,
      subscription_usd_to_cny_rate: 7.2,
      recharge_fee_rate: 0,
      recharge_bonus_tiers: [],
      help_text: '',
      help_image_url: '',
      stripe_publishable_key: '',
    })
    vi.spyOn(subscriptionsDomain, 'getActiveSubscriptions').mockResolvedValueOnce([])

    const createOrderSpy = vi.spyOn(paymentDomain, 'createOrder').mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 80))
      return {
        order_id: 9001,
        out_trade_no: 'ORD-CONC-1',
        payment_type: 'alipay',
        amount: 100,
        pay_amount: 100,
        currency: 'CNY',
        fee_rate: 0,
        expires_at: new Date(Date.now() + 900_000).toISOString(),
        qr_code: 'https://qr.alipay.com/test',
      }
    })

    renderWithProviders('/purchase?amount=100', <PurchasePage />)
    const submitBtn = await screen.findByRole('button', { name: /确认支付|Create Order/i })

    // Fire 5 rapid clicks in the exact same synchronous tick before React re-renders disabled state
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(submitBtn)
    }

    await new Promise((r) => setTimeout(r, 120))
    expect(createOrderSpy).toHaveBeenCalledTimes(1)
  })
})
