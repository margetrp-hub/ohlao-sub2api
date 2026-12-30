import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { AvailableChannelsPage } from '@/features/available-channels/AvailableChannelsPage'
import { SubscriptionsPage } from '@/features/subscriptions/SubscriptionsPage'
import { OrdersPage } from '@/features/orders/OrdersPage'
import { UsagePage } from '@/features/usage/UsagePage'
import { MonitorPage } from '@/features/monitor/MonitorPage'
import { channelsDomain } from '@/api/domains/channels'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { ordersDomain } from '@/api/domains/orders'
import { usageDomain } from '@/api/domains/usage'
import { monitorDomain } from '@/api/domains/monitor'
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

describe('Batch 2 user pages 1:1 parity', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    useAuthStore.setState({
      isAuthenticated: true,
      isAdmin: false,
      user: { id: 7, email: 'demo@ohlao.ai', username: 'Demo', role: 'user', balance: 25.5 },
    })
    vi.restoreAllMocks()
  })

  it('AvailableChannelsPage renders KPI strip, channel cards, and filters by search', async () => {
    vi.spyOn(channelsDomain, 'getAvailable').mockResolvedValueOnce([
      {
        name: 'GPT Enterprise Pool',
        description: 'Low-latency OpenAI pool',
        platforms: [
          {
            platform: 'openai',
            groups: [
              {
                id: 11,
                name: 'GPT Fast',
                platform: 'openai',
                subscription_type: 'standard',
                rate_multiplier: 0.2,
                peak_rate_enabled: false,
                peak_start: '',
                peak_end: '',
                peak_rate_multiplier: 1,
                is_exclusive: false,
              },
            ],
            supported_models: [{ name: 'gpt-6.3-astra', platform: 'openai', pricing: null }],
          },
        ],
      },
    ])
    vi.spyOn(channelsDomain, 'getUserGroupRates').mockResolvedValueOnce({})

    renderPage('/available-channels', <AvailableChannelsPage />)
    expect(await screen.findByText('GPT Enterprise Pool')).toBeInTheDocument()
    expect(screen.getByText('gpt-6.3-astra')).toBeInTheDocument()

    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'nonexistent-model' } })
    expect(screen.queryByText('GPT Enterprise Pool')).not.toBeInTheDocument()
  })

  it('SubscriptionsPage renders active subscription cards and quota progress', async () => {
    vi.spyOn(subscriptionsDomain, 'getMySubscriptions').mockResolvedValueOnce([
      {
        id: 101,
        user_id: 7,
        group_id: 11,
        starts_at: '2026-12-01T00:00:00Z',
        expires_at: '2027-01-15T00:00:00Z',
        status: 'active',
        daily_usage_usd: 4.5,
        weekly_usage_usd: 12,
        monthly_usage_usd: 30,
        daily_window_start: '2026-12-29T00:00:00Z',
        weekly_window_start: null,
        monthly_window_start: null,
        group: {
          id: 11,
          name: 'Claude Pro Plan',
          platform: 'anthropic',
          rate_multiplier: 1,
          daily_limit_usd: 10,
        },
      },
    ])
    vi.spyOn(subscriptionsDomain, 'getPointsRedeemCatalog').mockResolvedValueOnce({
      redeemEnabled: false,
      redeemAvailable: false,
      redeemDailyLimit: 0,
      redeemTodayCount: 0,
      redeemRemainingToday: 0,
      balance: 0,
      items: [],
    })

    renderPage('/subscriptions', <SubscriptionsPage />)
    expect(await screen.findByText('Claude Pro Plan')).toBeInTheDocument()
    expect(screen.getByText('$4.50')).toBeInTheDocument()
  })

  it('OrdersPage renders KPI strip, expandable order row, and cancel dialog', async () => {
    vi.spyOn(ordersDomain, 'getMyOrders').mockResolvedValueOnce({
      items: [
        {
          id: 3100,
          out_trade_no: 'sub2_20261229_abc',
          order_type: 'balance',
          amount: 10,
          pay_amount: 72,
          currency: 'CNY',
          fee_rate: 0,
          payment_type: 'alipay',
          status: 'PENDING',
          created_at: '2026-12-29T08:00:00Z',
          refund_amount: 0,
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
      summary: {
        total_count: 1,
        completed_count: 0,
        completed_amount: 0,
        pending_count: 1,
        refund_count: 0,
      },
    })
    vi.spyOn(ordersDomain, 'getRefundEligibleProviders').mockResolvedValueOnce({
      provider_instance_ids: [],
    })

    renderPage('/orders', <OrdersPage />)
    expect(await screen.findByText('#3100')).toBeInTheDocument()
    expect(screen.getByText('sub2_20261229_abc')).toBeInTheDocument()
  })

  it('UsagePage renders summary metrics, charts, and usage records table', async () => {
    vi.spyOn(usageDomain, 'query').mockResolvedValueOnce({
      items: [
        {
          id: 501,
          model: 'gpt-6.3-astra',
          stream: true,
          input_tokens: 1200,
          output_tokens: 450,
          cache_creation_tokens: 0,
          cache_read_tokens: 800,
          total_tokens: 2450,
          total_cost: 0.05,
          actual_cost: 0.01,
          first_token_ms: 420,
          duration_ms: 1500,
          created_at: '2026-12-29T08:00:00Z',
          api_key: { id: 1, name: 'Main Key' },
          group: { id: 11, name: 'GPT Fast', platform: 'openai' },
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    })
    vi.spyOn(usageDomain, 'getStats').mockResolvedValueOnce({
      total_requests: 12,
      total_input_tokens: 12000,
      total_output_tokens: 4500,
      total_cache_creation_tokens: 0,
      total_cache_read_tokens: 8000,
      total_cache_tokens: 8000,
      total_tokens: 24500,
      total_cost: 0.5,
      total_actual_cost: 0.1,
      average_duration_ms: 820,
      endpoints: [],
    })
    vi.spyOn(usageDomain, 'getDashboardModels').mockResolvedValueOnce({
      models: [{ model: 'gpt-6.3-astra', requests: 12, total_tokens: 24500, actual_cost: 0.1 }],
      start_date: '2026-12-28',
      end_date: '2026-12-29',
    })
    vi.spyOn(usageDomain, 'getDashboardSnapshotV2').mockResolvedValueOnce({
      generated_at: '2026-12-29T08:00:00Z',
      start_date: '2026-12-28',
      end_date: '2026-12-29',
      granularity: 'hour',
      trend: [],
      groups: [],
    })
    vi.spyOn(usageDomain, 'listUserApiKeys').mockResolvedValueOnce({
      items: [{ id: 1, name: 'Main Key' }],
      total: 1,
      page: 1,
      page_size: 100,
    })
    vi.spyOn(channelsDomain, 'getAvailableGroups').mockResolvedValueOnce([
      { id: 11, name: 'GPT Fast', platform: 'openai' },
    ])

    renderPage('/usage', <UsagePage />)
    expect((await screen.findAllByText('gpt-6.3-astra')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Main Key').length).toBeGreaterThan(0)
  })

  it('MonitorPage renders public guest banner, overview ribbon, and channel cards', async () => {
    useAuthStore.setState({ isAuthenticated: false, isAdmin: false, user: null })
    vi.spyOn(monitorDomain, 'getDimensions').mockResolvedValueOnce({
      platforms: [{ value: 'openai', label: 'OpenAI', request_count: 100 }],
      groups: [],
      models: [],
    })
    vi.spyOn(monitorDomain, 'getSnapshot').mockResolvedValueOnce({
      config: { version: 2, enabled: true, refresh_interval_seconds: 60 },
      coverage: {
        requested_start: '2026-12-29T07:00:00Z',
        coverage_start: '2026-12-29T07:00:00Z',
        data_through: '2026-12-29T08:30:00Z',
        computed_at: '2026-12-29T08:30:00Z',
        aggregation_lag_seconds: 5,
        coverage_complete: true,
        bucket_seconds: 300,
      },
      metrics: {
        success_requests: 99,
        error_requests: 1,
        request_count: 100,
        token_count: 50000,
        rpm: 10,
        tpm: 6000,
        error_rate: 0.01,
        success_rate: 0.99,
        cache_rate: 0.72,
        cache_rate_numerator: 720,
        cache_rate_denominator: 1000,
        ttft: { sample_count: 99, p50_ms: 480, p95_ms: 920, avg_ms: 510 },
        duration: { sample_count: 99, p50_ms: 1200, p95_ms: 2100, avg_ms: 1300 },
      },
      health: { overall: 'healthy', error_rate: 'healthy', ttft: 'healthy', minimum_sample: 5 },
      trend: [],
    })
    vi.spyOn(monitorDomain, 'getMatrix').mockResolvedValueOnce({
      coverage: {
        requested_start: '2026-12-29T07:00:00Z',
        coverage_start: '2026-12-29T07:00:00Z',
        data_through: '2026-12-29T08:30:00Z',
        computed_at: '2026-12-29T08:30:00Z',
        aggregation_lag_seconds: 5,
        coverage_complete: true,
        bucket_seconds: 300,
      },
      group_by: 'platform_group',
      items: [
        {
          platform: 'openai',
          group_id: 11,
          group_name: 'GPT UltraFast',
          metrics: {
            success_requests: 99,
            error_requests: 1,
            request_count: 100,
            token_count: 50000,
            rpm: 10,
            tpm: 6000,
            error_rate: 0.01,
            success_rate: 0.99,
            cache_rate: 0.72,
            cache_rate_numerator: 720,
            cache_rate_denominator: 1000,
            ttft: { sample_count: 99, p50_ms: 480, p95_ms: 920, avg_ms: 510 },
            duration: { sample_count: 99, p50_ms: 1200, p95_ms: 2100, avg_ms: 1300 },
          },
          health: { overall: 'healthy', error_rate: 'healthy', ttft: 'healthy', minimum_sample: 5 },
          buckets: [],
        },
      ],
    })
    vi.spyOn(monitorDomain, 'getPublicGroups').mockResolvedValueOnce([
      { id: 11, name: 'GPT UltraFast', platform: 'openai', rate_multiplier: 0.2 },
    ])
    vi.spyOn(monitorDomain, 'getTelemetryOverview').mockResolvedValueOnce({
      generated_at: '2026-12-29T08:30:00Z',
      health_state: 'healthy',
      window_minutes: 60,
      providers: [],
      verification: {},
      group_verification: {},
    })

    renderPage('/monitor', <MonitorPage />)
    expect(await screen.findByText('GPT UltraFast')).toBeInTheDocument()
    expect(screen.getByText('0.2x')).toBeInTheDocument()
    expect(screen.getAllByText(/99\.0%/).length).toBeGreaterThanOrEqual(2)
  })

  it('MonitorPage defaults zero-traffic idle channels to all-green while keeping real failures critical', async () => {
    useAuthStore.setState({ isAuthenticated: false, isAdmin: false, user: null })
    vi.spyOn(monitorDomain, 'getDimensions').mockResolvedValueOnce({
      platforms: [
        { value: 'anthropic', label: 'Anthropic', request_count: 0 },
        { value: 'openai', label: 'OpenAI', request_count: 10 },
      ],
      groups: [],
      models: [],
    })
    const coverage = {
      requested_start: '2026-12-30T10:35:00Z',
      requested_end: '2026-12-30T12:05:00Z',
      coverage_start: '2026-12-30T10:35:00Z',
      data_through: '2026-12-30T12:02:00Z',
      computed_at: '2026-12-30T12:02:41Z',
      aggregation_lag_seconds: 41,
      coverage_complete: true,
      bucket_seconds: 300,
    }
    vi.spyOn(monitorDomain, 'getSnapshot').mockResolvedValueOnce({
      config: { version: 2, enabled: true, refresh_interval_seconds: 60 },
      coverage,
      metrics: {
        success_requests: 5,
        error_requests: 5,
        request_count: 10,
        token_count: 1000,
        rpm: 1,
        tpm: 100,
        error_rate: 0.5,
        success_rate: 0.5,
        cache_rate: 0,
        cache_rate_numerator: 0,
        cache_rate_denominator: 0,
        ttft: { sample_count: 5, p50_ms: 400, p95_ms: 600, avg_ms: 420 },
        duration: { sample_count: 5, p50_ms: 1000, p95_ms: 1500, avg_ms: 1100 },
      },
      health: { overall: 'critical', error_rate: 'critical', ttft: 'healthy', minimum_sample: 5 },
      trend: [],
    })
    vi.spyOn(monitorDomain, 'getMatrix').mockResolvedValueOnce({
      coverage,
      group_by: 'platform_group',
      items: [
        {
          platform: 'anthropic',
          group_id: 1,
          group_name: 'CC MAX',
          metrics: {
            success_requests: 0,
            error_requests: 0,
            request_count: 0,
            token_count: 0,
            rpm: 0,
            tpm: 0,
            error_rate: 0,
            success_rate: 0,
            cache_rate: 0,
            cache_rate_numerator: 0,
            cache_rate_denominator: 0,
            ttft: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null },
            duration: { sample_count: 0, p50_ms: null, p95_ms: null, avg_ms: null },
          },
          health: { overall: 'unknown', error_rate: 'unknown', ttft: 'unknown', minimum_sample: 50 },
          buckets: [],
          idle_bucket_starts: ['2026-12-30T10:35:00Z', '2026-12-30T10:40:00Z'],
        },
        {
          platform: 'openai',
          group_id: 2,
          group_name: 'OpenAI Degraded',
          metrics: {
            success_requests: 5,
            error_requests: 5,
            request_count: 10,
            token_count: 1000,
            rpm: 1,
            tpm: 100,
            error_rate: 0.5,
            success_rate: 0.5,
            cache_rate: 0,
            cache_rate_numerator: 0,
            cache_rate_denominator: 0,
            ttft: { sample_count: 5, p50_ms: 400, p95_ms: 600, avg_ms: 420 },
            duration: { sample_count: 5, p50_ms: 1000, p95_ms: 1500, avg_ms: 1100 },
          },
          health: { overall: 'critical', error_rate: 'critical', ttft: 'healthy', minimum_sample: 5 },
          buckets: [],
        },
      ],
    })
    vi.spyOn(monitorDomain, 'getPublicGroups').mockResolvedValueOnce([
      { id: 1, name: 'CC MAX', platform: 'anthropic', rate_multiplier: 1.2 },
    ])
    vi.spyOn(monitorDomain, 'getTelemetryOverview').mockResolvedValueOnce({
      generated_at: '2026-12-30T12:02:41Z',
      health_state: 'healthy',
      window_minutes: 60,
      providers: [],
      verification: {},
      group_verification: {},
    })

    const { container } = renderPage('/monitor', <MonitorPage />)
    const idleTitle = await screen.findByText('CC MAX')
    const idleCard = idleTitle.closest('article.pearl-monitor-card')
    expect(idleCard).toHaveAttribute('data-status', 'healthy')
    expect(idleCard?.querySelectorAll('.timeline-bar.health-healthy').length).toBe(18)
    expect(idleCard?.querySelector('.monitor-pending-band')).toBeNull()

    const criticalCard = screen.getByText('OpenAI Degraded').closest('article.pearl-monitor-card')
    expect(criticalCard).toHaveAttribute('data-status', 'critical')
    expect(criticalCard?.querySelectorAll('.timeline-bar.health-critical').length).toBe(18)
    expect(container.querySelector('.monitor-pending-band')).toBeNull()
  })
})
