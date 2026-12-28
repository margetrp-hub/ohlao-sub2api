import type { ReactNode } from 'react'
import {
  UiAlert,
  UiButton,
  UiEmptyState,
  UiSkeleton,
  type EmptyIllustration,
} from '@ai-design-system/react/primitives'
import { t } from '@/i18n'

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
  children,
}: {
  title: string
  description?: string
  illustration?: EmptyIllustration
  children?: ReactNode
}) {
  return (
    <UiEmptyState title={title} description={description} illustration={illustration}>
      {children}
    </UiEmptyState>
  )
}
