import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useAuthStore } from '@/stores/auth'
import { RouteProgressFallback } from './StateViews'

/**
 * Auth guard for React C-side protected routes.
 * Hydrates /auth/me when a stored token exists; redirects unauthenticated visitors
 * cleanly to /login?redirect=<current>.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)

  useEffect(() => {
    if (!isAuthenticated) {
      const target = `${location.pathname}${location.search}`
      window.location.assign(`/login?redirect=${encodeURIComponent(target)}`)
      return
    }
    if (!user) {
      void refreshUser()
    }
  }, [isAuthenticated, location.pathname, location.search, refreshUser, user])

  if (!isAuthenticated) {
    return <RouteProgressFallback />
  }
  return <>{children}</>
}
