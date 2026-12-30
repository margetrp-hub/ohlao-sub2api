/**
 * PlaneLink — dual-plane aware anchor/SPA link.
 * Uses React Router <Link> when destination is on the React plane (preserving
 * ?__plane=react in preview mode), and native <a> full-page navigation when
 * crossing back to Vue 3 (e.g. /admin/* or unmigrated routes).
 */
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { isReactPreviewSearch, isTargetOnReactPlane, withPreviewQuery } from './plane'
import { useAppStore } from '@/stores/app'

export interface PlaneLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  children: ReactNode
}

export function PlaneLink({ to, children, ...rest }: PlaneLinkProps) {
  const location = useLocation()
  const enabledRoutes = useAppStore((s) => s.frontendReactRoutes)
  const previewActive = isReactPreviewSearch(location.search)
  const devStandalone = Boolean(import.meta.env.DEV && !import.meta.env.VITEST)

  if (!to.startsWith('/') || to.startsWith('//')) {
    return (
      <a href={to} {...rest}>
        {children}
      </a>
    )
  }

  if (isTargetOnReactPlane(to, enabledRoutes, previewActive || devStandalone)) {
    const dest = previewActive ? withPreviewQuery(to, true) : to
    return (
      <Link to={dest} {...rest}>
        {children}
      </Link>
    )
  }

  return (
    <a href={to} {...rest}>
      {children}
    </a>
  )
}
