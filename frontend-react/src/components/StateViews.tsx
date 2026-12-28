import type { ReactNode } from 'react'
import { t } from '@/i18n'

export function LoadingView() {
  return (
    <div className="glass state-view" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <p>{t('common.loading')}</p>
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
    <div className="glass state-view" role="alert">
      <h2>{title}</h2>
      {message ? <p>{message}</p> : null}
      {onRetry ? (
        <button type="button" className="btn" onClick={onRetry}>
          {t('common.tryAgain')}
        </button>
      ) : null}
    </div>
  )
}

export function EmptyView({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="glass state-view">
      <h2>{title}</h2>
      {children}
    </div>
  )
}
