import { useEffect, useState, type ReactNode } from 'react'
import {
  UiAlert,
  UiButton,
  UiEmptyState,
  UiSkeleton,
  type EmptyIllustration,
} from '@ai-design-system/react/primitives'
import { t } from '@/i18n'

/**
 * Quiet route-level Suspense fallback: stays invisible for the first 160ms so
 * fast chunk loads produce zero skeleton flash, then shows a subtle top hairline
 * progress bar without wiping the viewport with a fake 3-card dashboard skeleton.
 */
export function RouteProgressFallback() {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 160)
    return () => window.clearTimeout(timer)
  }, [])
  if (!visible) return null
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('common.loading')}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 2,
        zIndex: 9999,
        overflow: 'hidden',
        background: 'transparent',
        pointerEvents: 'none',
      }}
    >
      <div
        className="pearl-route-bar-inner"
        style={{
          width: '42%',
          height: '100%',
          background: 'var(--accent, #c44a2f)',
          borderRadius: 2,
          animation: 'pearl-route-bar 1.1s cubic-bezier(.4,0,.2,1) infinite',
        }}
      />
      <style>{`@keyframes pearl-route-bar{0%{transform:translateX(-100%)}100%{transform:translateX(340%)}}@media(prefers-reduced-motion:reduce){.pearl-route-bar-inner{animation:none!important;width:100%!important;opacity:.45}}`}</style>
    </div>
  )
}

export function LoadingView({ variant = 'page' }: { variant?: 'page' | 'card' | 'table' }) {
  return (
    <div role="status" aria-live="polite">
      <UiSkeleton
        variant={variant}
        cards={variant === 'page' ? 3 : undefined}
        panels={variant === 'page' ? 2 : undefined}
        label={t('common.loading')}
      />
    </div>
  )
}

export function ErrorView({
  title,
  message,
  onRetry,
}: {
  title: string
  message?: string
  onRetry?: () => void
}) {
  return (
    <UiAlert
      tone="danger"
      variant="accent-bar"
      title={title}
      description={message}
      live
      action={
        onRetry ? (
          <UiButton variant="outline" size="sm" onClick={onRetry}>
            {t('common.tryAgain')}
          </UiButton>
        ) : undefined
      }
    />
  )
}

export function EmptyView({
  title,
  description,
  illustration = 'empty',
  variant = 'card',
  size = 'md',
  children,
}: {
  title: string
  description?: string
  illustration?: EmptyIllustration
  variant?: 'page' | 'card' | 'inline'
  size?: 'sm' | 'md' | 'lg'
  children?: ReactNode
}) {
  return (
    <UiEmptyState
      title={title}
      description={description}
      illustration={illustration}
      variant={variant}
      size={size}
    >
      {children}
    </UiEmptyState>
  )
}
