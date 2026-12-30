/**
 * PlaneLink — boundary-aware SPA link.
 * All C-side routes navigate inside React Router <Link>; only external URLs
 * and reserved non-React paths (/admin/*, /setup*, static /game/* & /studio/*)
 * use native <a href> full-page navigation.
 */
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import { isTargetOnReactPlane } from './plane'

export interface PlaneLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  children: ReactNode
}

export function PlaneLink({ to, children, ...rest }: PlaneLinkProps) {
  if (!to.startsWith('/') || to.startsWith('//')) {
    return (
      <a href={to} {...rest}>
        {children}
      </a>
    )
  }

  if (isTargetOnReactPlane(to)) {
    return (
      <Link to={to} {...rest}>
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
