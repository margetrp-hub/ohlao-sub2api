/**
 * Route guards (batch 0 skeleton, plan §1.2/§3.1).
 * Batch-1 routes are public; these guards exist so later batches plug in
 * without restructuring. Cross-boundary targets (login/dashboard/admin stay
 * on Vue until their batch) use full-page navigation — same rule as plan §5.1.
 * TODO per batch: setup redirect, simple-mode hiding, feature flags,
 * admin compliance, batch-image/subsite access checks (Vue router/index.ts).
 */
import { useEffect, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useAuthStore } from '@/stores/auth'

function CrossBoundaryRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.href = to
  }, [to])
  return null
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const location = useLocation()
  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <CrossBoundaryRedirect to={`/login?redirect=${redirect}`} />
  }
  return <>{children}</>
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { isAuthenticated, isAdmin } = useAuthStore()
  const location = useLocation()
  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search)
    return <CrossBoundaryRedirect to={`/login?redirect=${redirect}`} />
  }
  if (!isAdmin) return <CrossBoundaryRedirect to="/dashboard" />
  return <>{children}</>
}
