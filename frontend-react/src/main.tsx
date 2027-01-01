/**
 * Entry — order mirrors Vue main.ts: injected config -> appearance -> i18n -> router -> mount.
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './app/router'
import { getLocale } from '@/i18n'
import { useAppearanceStore } from '@/stores/appearance'
import './styles/pearl.css'

document.documentElement.setAttribute('lang', getLocale())
useAppearanceStore.getState().applyToRoot()

// Stale-chunk recovery with 15s circuit breaker so real offline/CDN outages never loop-reload.
const CHUNK_RELOAD_GUARD_KEY = 'ohlao:chunk-reload-ts'
window.addEventListener('vite:preloadError', (event) => {
  try {
    const lastTs = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || 0)
    if (Date.now() - lastTs < 15_000) {
      return
    }
    sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(Date.now()))
  } catch {
    // ignore storage errors
  }
  event.preventDefault()
  window.location.reload()
})

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('#root not found')
createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
