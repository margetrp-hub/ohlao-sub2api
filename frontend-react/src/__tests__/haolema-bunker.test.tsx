import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BunkerErrorBoundary } from '@embedded-haolema/bunker/components/BunkerErrorBoundary'
import { ThemeRoot } from '@/app/ThemeRoot'
import { GameCenterPage } from '@/features/activities/ActivitiesPage'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useAppearanceStore } from '@/stores/appearance'
import { setLocale } from '@/i18n'

const mountTracker = vi.fn()
let shouldCrash = false

vi.mock('@embedded-haolema/bunker/BunkerApp', () => {
  function MockBunkerApp({
    nativeHost,
  }: {
    nativeHost?: { nativeEmbedded?: boolean; assetBase?: string; theme?: string; locale?: string }
  }) {
    useEffect(() => {
      mountTracker(nativeHost)
    }, [nativeHost])
    if (shouldCrash) {
      throw new Error('simulated bunker crash')
    }
    return (
      <div
        data-testid="mock-react19-bunker"
        data-embedded={String(Boolean(nativeHost?.nativeEmbedded))}
        data-asset-base={nativeHost?.assetBase ?? ''}
        data-theme={nativeHost?.theme ?? ''}
        data-locale={nativeHost?.locale ?? ''}
      >
        React 19 Native Bunker
      </div>
    )
  }
  return {
    BunkerApp: MockBunkerApp,
    BunkerErrorBoundary,
    default: MockBunkerApp,
  }
})

function renderGameCenter() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/activities/game']}>
        <ThemeRoot>
          <GameCenterPage />
        </ThemeRoot>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('HaolemaBunkerView native React 19 host alignment', () => {
  beforeEach(() => {
    localStorage.clear()
    mountTracker.mockReset()
    shouldCrash = false
    setLocale('zh')
    useAppStore.setState({ isSubsite: false, paymentEnabled: true, subscriptionEnabled: true })
    useAppearanceStore.setState({ mode: 'dark', palette: 'black-gold', design: 'glass' })
    useAuthStore.setState({
      isAuthenticated: true,
      isAdmin: false,
      user: { id: 101, email: 'user1@ohlao.ai', username: 'U1', role: 'user', balance: 10, concurrency: 5 },
    })
  })

  it('mounts BunkerApp directly in React 19 tree with StudioPage-parity header actions and remounts on user switch', async () => {
    renderGameCenter()

    const bunker = await screen.findByTestId('mock-react19-bunker', undefined, { timeout: 5000 })
    expect(bunker).toHaveAttribute('data-embedded', 'true')
    expect(bunker).toHaveAttribute('data-asset-base', '/game/assets/')
    expect(bunker).toHaveAttribute('data-theme', 'dark')
    expect(bunker).toHaveAttribute('data-locale', 'zh-CN')
    expect(document.querySelectorAll('iframe')).toHaveLength(0)

    // Header actions: Refresh & Fullscreen buttons registered in workspace header (via useWorkspaceHeader effect)
    const refreshBtns = await screen.findAllByRole('button', { name: '刷新' })
    expect(refreshBtns.length).toBeGreaterThanOrEqual(1)
    expect((await screen.findAllByRole('button', { name: '全屏' })).length).toBeGreaterThanOrEqual(1)
    await waitFor(() => expect(mountTracker).toHaveBeenCalledTimes(1))

    // Clicking Refresh forces clean React remount
    fireEvent.click(refreshBtns[0])
    await waitFor(() => expect(mountTracker).toHaveBeenCalledTimes(2))

    // Switching authenticated userId automatically remounts BunkerApp
    await act(async () => {
      useAuthStore.setState({
        user: { id: 202, email: 'user2@ohlao.ai', username: 'U2', role: 'user', balance: 99, concurrency: 5 },
      })
    })
    await waitFor(() => expect(mountTracker).toHaveBeenCalledTimes(3))
  })

  it('isolates runtime render errors with BunkerErrorBoundary and recovers inline', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    shouldCrash = true
    renderGameCenter()

    expect(await screen.findByText('3A 地下算力地堡遇到临时异常', undefined, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.getByText('simulated bunker crash')).toBeInTheDocument()

    shouldCrash = false
    fireEvent.click(screen.getByRole('button', { name: '立即恢复地堡' }))
    expect(await screen.findByTestId('mock-react19-bunker', undefined, { timeout: 5000 })).toBeInTheDocument()
    consoleSpy.mockRestore()
  })
})
