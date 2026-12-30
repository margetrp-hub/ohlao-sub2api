/**
 * PlaneLink — boundary-aware SPA link.
 * All C-side routes navigate inside React Router <Link>; only external URLs
 * and reserved non-React paths (/admin/*, /setup*, static /game/* & /studio/*)
 * use native <a href> full-page navigation.
 */
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { Link } from 'react-router'
import { sanitizeUrl } from '@/lib/url'
import { isTargetOnReactPlane } from './plane'

export interface PlaneLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string
  children: ReactNode
}

export function PlaneLink({ to, children, rel, target, ...rest }: PlaneLinkProps) {
  const safeRel = target === '_blank' ? (rel ?? 'noopener noreferrer') : rel

  if (!to.startsWith('/') || to.startsWith('//') || to.startsWith('/\\')) {
    const safeHref = sanitizeUrl(to) || '/'
    return (
      <a href={safeHref} target={target} rel={safeRel} {...rest}>
        {children}
      </a>
    )
  }

  if (isTargetOnReactPlane(to)) {
    return (
      <Link to={to} target={target} rel={safeRel} {...rest}>
        {children}
      </Link>
    )
  }

  return (
    <a href={to} target={target} rel={safeRel} {...rest}>
      {children}
    </a>
  )
}
