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

// Stale-chunk recovery, parity with Vue main.ts vite:preloadError handling.
window.addEventListener('vite:preloadError', () => {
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
