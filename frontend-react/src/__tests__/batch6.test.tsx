import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeRoot } from '@/app/ThemeRoot'
import { HomePage } from '@/features/home/HomePage'
import { NotFoundPage } from '@/features/not-found/NotFoundPage'
import { monitorDomain } from '@/api/domains/monitor'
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

describe('Batch 6 Home portal & 404 1:1 parity', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
    useAppStore.setState({
      isSubsite: false,
      siteName: 'OHLAO AI',
      apiBaseUrl: 'https://api.ohlaoai.com',
      subsiteHomeTheme: 'flagship',
    })
    useAuthStore.setState({ isAuthenticated: false, isAdmin: false, user: null })
    vi.restoreAllMocks()
  })

  it('HomePage renders main-site flagship chapters, interactive client bench, and telemetry counts', async () => {
    vi.spyOn(monitorDomain, 'getTelemetryOverview').mockResolvedValueOnce({
      window: '24h',
      success_rate: 99.6,
      verification: {
        overall: {
          avg_ttft_ms: 840,
          model_match_rate: 99.2,
          avg_tps: 78.4,
        },
      },
    } as never)

    renderPage('/', <HomePage />)
    expect(screen.getByText('接入工作台')).toBeInTheDocument()
    expect(await screen.findByText('99.6%')).toBeInTheDocument()

    // Switch client tab from Codex to Claude Code
    fireEvent.click(screen.getByRole('button', { name: /Claude Code/ }))
    expect(screen.getByText('ANTHROPIC_AUTH_TOKEN')).toBeInTheDocument()
  })

  it('HomePage renders subsite white-label theme without OHLAO chapters', () => {
    useAppStore.setState({
      isSubsite: true,
      siteName: 'Partner Cloud',
      subsiteHomeTheme: 'terminal',
    })
    renderPage('/', <HomePage />)
    expect(screen.getAllByText(/Partner Cloud/).length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Partner Cloud · 多模型 API')).toBeInTheDocument()
    expect(screen.queryByText('关于 OH LAO AI')).not.toBeInTheDocument()
  })

  it('NotFoundPage renders 404 card and navigation CTAs', () => {
    renderPage('/missing-route', <NotFoundPage />)
    expect(screen.getByText('ERROR · 404')).toBeInTheDocument()
    expect(screen.getByText('回到首页')).toBeInTheDocument()
  })
})
