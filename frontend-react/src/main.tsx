/**
 * Entry — order mirrors Vue main.ts: injected config -> i18n -> router -> mount.
 * (i18n locale is resolved synchronously in @/i18n; public settings hydrate
 * in the Shell via the app store, injected config first.)
 */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { router } from './app/router'
import { getLocale } from '@/i18n'
import './styles/global.css'

document.documentElement.setAttribute('lang', getLocale())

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
