import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Shell } from '@/app/Shell'
import { ModelPlazaPage } from '@/features/model-plaza/ModelPlazaPage'
import { KeyUsagePage } from '@/features/key-usage/KeyUsagePage'
import { DocsPage } from '@/features/docs/DocsPage'
import { LegalPage } from '@/features/legal/LegalPage'
import { catalogDomain } from '@/api/domains/catalog'
import { keyUsageDomain } from '@/api/domains/keyUsage'
import { setLocale } from '@/i18n'

function renderWithApp(initialEntry: string, element: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Shell>{element}</Shell>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Batch 1 pages on CraftUI v1.45.1', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    window.__APP_CONFIG__ = {
      site_name: 'OHLao Test',
      site_logo: '',
      api_base_url: 'https://api.example.com',
      is_subsite: false,
    }
    vi.restoreAllMocks()
  })

  it('ModelPlazaPage renders CraftUI groups, badges, and filters by search', async () => {
    vi.spyOn(catalogDomain, 'getModelPlaza').mockResolvedValueOnce({
      description: '',
      groups: [
        {
          id: 1,
          name: 'OpenAI Pro',
          description: '',
          platform: 'openai',
          subscription_type: 'standard',
          rate_multiplier: 0.5,
          peak_rate_enabled: false,
          peak_start: '',
          peak_end: '',
          peak_rate_multiplier: 1,
          is_exclusive: true,
          image_rate_independent: false,
          image_rate_multiplier: 1,
          video_rate_independent: false,
          video_rate_multiplier: 1,
          long_context_pricing_enabled: false,
          models: [
            {
              name: 'gpt-6.3-astra',
              platform: 'openai',
              pricing: {
                billing_mode: 'token',
                input_price: 2.5e-6,
                output_price: 1.5e-5,
                cache_write_price: null,
                cache_read_price: 2.5e-7,
                image_input_price: null,
                image_output_price: null,
                per_request_price: null,
                intervals: [],
              },
              official_pricing: null,
            },
          ],
        },
        {
          id: 2,
          name: 'Claude Direct',
          description: '',
          platform: 'anthropic',
          subscription_type: 'standard',
          rate_multiplier: 1,
          peak_rate_enabled: false,
          peak_start: '',
          peak_end: '',
          peak_rate_multiplier: 1,
          is_exclusive: false,
          image_rate_independent: false,
          image_rate_multiplier: 1,
          video_rate_independent: false,
          video_rate_multiplier: 1,
          long_context_pricing_enabled: false,
          models: [
            {
              name: 'claude-sonnet-4-6',
              platform: 'anthropic',
              pricing: null,
              official_pricing: null,
            },
          ],
        },
      ],
    })

    renderWithApp('/model-plaza', <ModelPlazaPage />)
    expect((await screen.findAllByText('gpt-6.3-astra')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('claude-sonnet-4-6').length).toBeGreaterThan(0)

    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'astra' } })
    expect(screen.getAllByText('gpt-6.3-astra').length).toBeGreaterThan(0)
    expect(screen.queryByText('claude-sonnet-4-6')).not.toBeInTheDocument()
  })

  it('KeyUsagePage validates empty input and renders stat cards on query success', async () => {
    vi.spyOn(keyUsageDomain, 'getKeyUsage').mockResolvedValueOnce({
      balance: 42.5,
      remaining: 42.5,
      usage: {
        today: { requests: 12, total_tokens: 9500, actual_cost: 0.45 },
        total: { requests: 120, total_tokens: 95000, actual_cost: 4.5 },
        rpm: 2,
        tpm: 1200,
      },
      daily_usage: [{ date: '2026-12-28', requests: 12, actual_cost: 0.45 }],
      model_stats: [{ model: 'gpt-6.3-astra', requests: 12, actual_cost: 0.45 }],
    })

    renderWithApp('/key-usage', <KeyUsagePage />)
    const submitBtn = screen.getByRole('button', { name: /查询|Query/ })
    fireEvent.click(submitBtn)
    expect(screen.getByRole('status')).toBeInTheDocument()

    const input = screen.getByPlaceholderText(/API Key|sk-/i)
    fireEvent.change(input, { target: { value: 'sk-test-valid' } })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(screen.getAllByText('$42.50').length).toBeGreaterThan(0)
    })
    expect(screen.getByText('2026-12-28')).toBeInTheDocument()
  })

  it('DocsPage renders quick-start doc and filters directory by search', () => {
    renderWithApp(
      '/docs/quick-start',
      <Routes>
        <Route path="/docs/:slug" element={<DocsPage />} />
      </Routes>,
    )
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0)
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'codex' } })
    expect(screen.getByRole('link', { name: /Codex/i })).toBeInTheDocument()
  })

  it('LegalPage renders build-time admin-compliance markdown', async () => {
    renderWithApp(
      '/legal/admin-compliance',
      <Routes>
        <Route path="/legal/:documentId" element={<LegalPage />} />
      </Routes>,
    )
    await waitFor(() => {
      expect(screen.getAllByRole('heading').length).toBeGreaterThan(0)
    })
  })
})
