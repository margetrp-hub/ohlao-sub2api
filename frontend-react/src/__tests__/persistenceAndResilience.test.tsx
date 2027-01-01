import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { UiToastProvider } from '@ai-design-system/react/primitives'
import {
  readSavedPageSize,
  readStorageJson,
  readStorageString,
  removeStorageKey,
  savePageSize,
  writeStorageJson,
  writeStorageString,
} from '@/lib/persistence'
import { NetworkStatusBanner } from '@/components/NetworkStatusBanner'
import { RouteErrorFallback } from '@/components/RouteErrorFallback'
import { ThemeRoot } from '@/app/ThemeRoot'
import { useAppStore } from '@/stores/app'
import { useAITroupeStore, STORAGE_AI_TROUPE_ENABLED_KEY } from '@/stores/aiTroupe'
import { getLocale, LOCALE_KEY, setLocale } from '@/i18n'

describe('persistence utilities', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })

  it('reads, validates, writes, and clears JSON/string keys safely', () => {
    writeStorageJson('session', 'ohlao:draft:test', { subject: 'Billing', count: 2 })
    const parsed = readStorageJson(
      'session',
      'ohlao:draft:test',
      { subject: '', count: 0 },
      (raw): raw is { subject: string; count: number } =>
        Boolean(raw && typeof raw === 'object' && typeof (raw as { subject?: unknown }).subject === 'string'),
    )
    expect(parsed).toEqual({ subject: 'Billing', count: 2 })

    // Corrupt JSON falls back cleanly
    sessionStorage.setItem('ohlao:draft:test', '{bad-json')
    expect(readStorageJson('session', 'ohlao:draft:test', { subject: 'fallback', count: 0 })).toEqual({
      subject: 'fallback',
      count: 0,
    })

    writeStorageString('local', 'ohlao:pref:client', 'cursor')
    expect(readStorageString('local', 'ohlao:pref:client', 'claude')).toBe('cursor')
    removeStorageKey('local', 'ohlao:pref:client')
    expect(readStorageString('local', 'ohlao:pref:client', 'claude')).toBe('claude')
  })

  it('whitelists persisted table page sizes', () => {
    expect(readSavedPageSize(20)).toBe(20)
    savePageSize(50)
    expect(readSavedPageSize(20)).toBe(50)
    savePageSize(999)
    expect(readSavedPageSize(20)).toBe(50)
  })
})

describe('cross-tab storage synchronization', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
  })

  it('syncs sidebar collapse, mascot enabled, and locale across tabs via storage event', () => {
    localStorage.setItem('sidebar_collapsed', 'true')
    window.dispatchEvent(new StorageEvent('storage', { key: 'sidebar_collapsed', newValue: 'true' }))
    expect(useAppStore.getState().sidebarCollapsed).toBe(true)

    localStorage.setItem(STORAGE_AI_TROUPE_ENABLED_KEY, '0')
    window.dispatchEvent(
      new StorageEvent('storage', { key: STORAGE_AI_TROUPE_ENABLED_KEY, newValue: '0' }),
    )
    expect(useAITroupeStore.getState().mascotEnabled).toBe(false)

    localStorage.setItem(LOCALE_KEY, 'en')
    window.dispatchEvent(new StorageEvent('storage', { key: LOCALE_KEY, newValue: 'en' }))
    expect(getLocale()).toBe('en')
    expect(document.documentElement.getAttribute('lang')).toBe('en')
  })
})

describe('resilience UI components', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocale('zh')
  })

  afterEach(() => {
    cleanup()
  })

  it('shows offline banner on window offline event and hides on online', () => {
    render(
      <UiToastProvider>
        <NetworkStatusBanner />
      </UiToastProvider>,
    )
    expect(screen.queryByTestId('network-offline-banner')).toBeNull()

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByTestId('network-offline-banner')).toBeTruthy()

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByTestId('network-offline-banner')).toBeNull()
  })

  it('renders localized RouteErrorFallback inside router errorElement without throwing', () => {
    function Boom(): never {
      throw new Error('Failed to fetch dynamically imported module /assets/chunk.js')
    }
    const testRouter = createMemoryRouter(
      [
        {
          path: '/keys',
          element: (
            <ThemeRoot>
              <Boom />
            </ThemeRoot>
          ),
          errorElement: (
            <ThemeRoot>
              <RouteErrorFallback />
            </ThemeRoot>
          ),
        },
      ],
      { initialEntries: ['/keys'] },
    )
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={qc}>
        <RouterProvider router={testRouter} />
      </QueryClientProvider>,
    )
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(screen.getByText(/页面资源已更新/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /刷新页面/ })).toBeTruthy()
    expect(document.title).toContain('API 密钥')
  })
})
