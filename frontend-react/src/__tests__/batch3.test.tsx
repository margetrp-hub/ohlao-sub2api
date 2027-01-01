import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { KeysPage } from '@/features/keys/KeysPage'
import { RedeemPage } from '@/features/redeem/RedeemPage'
import { AffiliatePage } from '@/features/affiliate/AffiliatePage'
import { TicketsPage } from '@/features/tickets/TicketsPage'
import { MediaShowcasePage } from '@/features/media-showcase/MediaShowcasePage'
import { dashboardDomain } from '@/api/domains/dashboard'
import { usageDomain } from '@/api/domains/usage'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import { keysDomain } from '@/api/domains/keys'
import { channelsDomain } from '@/api/domains/channels'
import { redeemDomain } from '@/api/domains/redeem'
import { affiliateDomain } from '@/api/domains/affiliate'
import { ticketsDomain } from '@/api/domains/tickets'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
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

describe('Batch 3 user core workbench 1:1 parity', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    useAppStore.setState({ isSubsite: false, paymentEnabled: true, subscriptionEnabled: true })
    useAuthStore.setState({
      isAuthenticated: true,
      isAdmin: false,
      user: { id: 7, email: 'demo@ohlao.ai', username: 'Demo', role: 'user', balance: 42.5, concurrency: 20 },
    })
    vi.restoreAllMocks()
  })

  it('DashboardPage renders quickbar, metrics, wallet, and recent usage', async () => {
    vi.spyOn(dashboardDomain, 'getStats').mockResolvedValueOnce({
      total_api_keys: 3,
      active_api_keys: 2,
      total_requests: 1200,
      total_input_tokens: 10000,
      total_output_tokens: 5000,
      total_cache_creation_tokens: 0,
      total_cache_read_tokens: 0,
      total_tokens: 15000,
      total_cost: 1.5,
      total_actual_cost: 1.2,
      today_requests: 42,
      today_input_tokens: 1000,
      today_output_tokens: 500,
      today_cache_creation_tokens: 0,
      today_cache_read_tokens: 0,
      today_tokens: 1500,
      today_cost: 0.2,
      today_actual_cost: 0.15,
      average_duration_ms: 820,
      rpm: 2.5,
      tpm: 1200,
    })
    vi.spyOn(usageDomain, 'getDashboardSnapshotV2').mockResolvedValueOnce({
      generated_at: '2026-12-29T00:00:00Z',
      start_date: '2026-12-23',
      end_date: '2026-12-29',
      granularity: 'day',
      trend: [],
      models: [],
    })
    vi.spyOn(usageDomain, 'query').mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 5 })
    vi.spyOn(dashboardDomain, 'getPlatformQuotas').mockResolvedValueOnce({ platform_quotas: [] })
    vi.spyOn(dashboardDomain, 'listMyBonusWallets').mockResolvedValueOnce([])
    vi.spyOn(subscriptionsDomain, 'getActiveSubscriptions').mockResolvedValueOnce([])

    renderPage('/dashboard', <DashboardPage />)
    expect(await screen.findByText('42')).toBeInTheDocument()
    expect(screen.getByText('42.50')).toBeInTheDocument()
  })

  it('KeysPage renders streamlined row actions without inline CLI button', async () => {
    vi.spyOn(channelsDomain, 'getAvailableGroups').mockResolvedValueOnce([])
    vi.spyOn(keysDomain, 'list').mockResolvedValueOnce({
      items: [
        {
          id: 9,
          key: 'sk-1234567890abcdef',
          name: 'Prod Key',
          group_id: 1,
          group: { id: 1, name: 'GPT Fast', platform: 'openai' },
          status: 'active',
          quota_used: 0,
          created_at: '2026-12-28T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    })
    vi.spyOn(keysDomain, 'getBatchUsage').mockResolvedValueOnce({
      stats: { '9': { api_key_id: 9, today_actual_cost: 0.12, total_actual_cost: 4.5 } },
    })

    renderPage('/keys', <KeysPage />)
    expect(await screen.findByText('Prod Key')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '一键接入' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '编辑' })).toBeInTheDocument()
    expect(screen.getByTitle('查看用量')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '禁用' })).toBeInTheDocument()
    expect(screen.queryByText('CLI 配置')).not.toBeInTheDocument()
  })

  it('RedeemPage renders balance card and history', async () => {
    vi.spyOn(redeemDomain, 'getHistory').mockResolvedValueOnce({
      items: [{ id: 1, code: 'GIFT-2026', type: 'balance', value: 10, status: 'used', used_at: '2026-12-28T00:00:00Z', created_at: '2026-12-28T00:00:00Z' }],
      total: 1,
      page: 1,
      page_size: 20,
    })
    vi.spyOn(dashboardDomain, 'listMyBonusWallets').mockResolvedValueOnce([])
    renderPage('/redeem', <RedeemPage />)
    expect(await screen.findByText('GIFT-2026')).toBeInTheDocument()
  })

  it('AffiliatePage renders invite code and summary', async () => {
    vi.spyOn(affiliateDomain, 'getDetail').mockResolvedValueOnce({
      aff_code: 'OHLAO888',
      aff_count: 5,
      aff_quota: 12.5,
      aff_history_quota: 80,
      aff_frozen_quota: 0,
      effective_rebate_rate_percent: 15,
      invitees: [],
    })
    renderPage('/affiliate', <AffiliatePage />)
    expect(await screen.findByText('OHLAO888')).toBeInTheDocument()
  })

  it('TicketsPage renders filter pills and empty state', async () => {
    vi.spyOn(ticketsDomain, 'list').mockResolvedValueOnce({
      items: [],
      total: 0,
      page: 1,
      page_size: 20,
      summary: { total: 0, open: 0, in_progress: 0, waiting_user: 0, resolved: 0, closed: 0, unread: 0 },
    })
    renderPage('/tickets', <TicketsPage />)
    expect(await screen.findByTestId('user-tickets-summary-pills')).toBeInTheDocument()
  })

  it('MediaShowcasePage renders image and video editorial sections', () => {
    renderPage('/image', <MediaShowcasePage kind="image" />)
    expect(screen.getByText('生成工具箱')).toBeInTheDocument()
  })
})
