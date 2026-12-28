/**
 * /legal/:documentId — batch 1. Vue counterpart: views/public/LegalDocumentView.vue.
 * Documents ride on public settings; admin-compliance body is a build-time
 * Markdown import in Vue (TODO in domains/legal.ts). Copy: legal.* keys only.
 */
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { legalDomain } from '@/api/domains/legal'
import { ErrorView, LoadingView } from '@/components/StateViews'
import { Markdown } from '@/components/Markdown'
import { useLocale } from '@/app/useLocale'

export function LegalPage() {
  const { documentId = '' } = useParams()
  const { t } = useLocale()

  const query = useQuery({
    queryKey: ['legal', documentId],
    queryFn: () =>
      legalDomain.getLegalDocument(documentId, {
        adminCompliance: t('adminCompliance.title'),
      }),
    retry: false,
  })

  if (query.isPending) return <LoadingView />
  if (query.isError || query.data?.loadFailed) {
    return (
      <ErrorView
        title={t('legal.loadFailed')}
        message={t('legal.retryLater')}
        onRetry={() => void query.refetch()}
      />
    )
  }

  const doc = query.data?.document
  if (!doc) {
    return (
      <div className="glass state-view" style={{ maxWidth: 760, margin: '0 auto' }}>
        <h2>{t('legal.notFound')}</h2>
        <p>{t('legal.notFoundDescription')}</p>
        <Link className="btn" to="/docs">
          {t('home.docs')}
        </Link>
      </div>
    )
  }

  return (
    <article className="glass" style={{ maxWidth: 860, margin: '0 auto', padding: 'clamp(24px, 5vw, 44px)' }}>
      <header style={{ marginBottom: 22 }}>
        <div className="page-kicker">
          {doc.kind === 'adminCompliance' ? t('legal.adminCompliance') : t('legal.loginAgreement')}
        </div>
        <h1 style={{ fontSize: 'clamp(24px, 4vw, 32px)', margin: '8px 0 0', overflowWrap: 'anywhere' }}>
          {doc.title}
        </h1>
        {doc.updatedAt ? (
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10 }}>
            {t('legal.updatedAt', { date: doc.updatedAt })}
          </p>
        ) : null}
      </header>
      {doc.contentMd.trim() ? (
        <Markdown source={doc.contentMd} />
      ) : (
        <div
          style={{
            border: '1px dashed var(--glass-edge)',
            borderRadius: 16,
            padding: '48px 20px',
            textAlign: 'center',
            color: 'var(--muted)',
          }}
        >
          {t('legal.empty')}
        </div>
      )}
    </article>
  )
}
