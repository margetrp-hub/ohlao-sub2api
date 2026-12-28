/**
 * /legal/:documentId — batch 1. Vue counterpart: views/public/LegalDocumentView.vue.
 * Documents ride on public settings; admin-compliance build-time imports
 * docs/legal/admin-compliance.{zh,en}.md?raw via legalDomain. Copy: legal.* keys only.
 */
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { UiBadge, UiButton, UiPageHeader, UiPanel } from '@ai-design-system/react/primitives'
import { legalDomain } from '@/api/domains/legal'
import { EmptyView, ErrorView, LoadingView } from '@/components/StateViews'
import { Markdown } from '@/components/Markdown'
import { useLocale } from '@/app/useLocale'

export function LegalPage() {
  const { documentId = '' } = useParams()
  const { locale, t } = useLocale()

  const query = useQuery({
    queryKey: ['legal', documentId, locale],
    queryFn: () =>
      legalDomain.getLegalDocument(documentId, {
        adminComplianceTitle: t('adminCompliance.title'),
        locale,
      }),
    retry: false,
  })

  if (query.isPending) return <LoadingView variant="card" />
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
      <div className="react-legal-container">
        <EmptyView
          title={t('legal.notFound')}
          description={t('legal.notFoundDescription')}
          illustration="search"
        >
          <Link to="/docs">
            <UiButton variant="outline">{t('home.docs')}</UiButton>
          </Link>
        </EmptyView>
      </div>
    )
  }

  return (
    <article className="react-legal-container react-stack">
      <UiPanel>
        <div className="react-stack">
          <UiPageHeader
            eyebrow={
              doc.kind === 'adminCompliance'
                ? t('legal.adminCompliance')
                : t('legal.loginAgreement')
            }
            title={doc.title}
            status={
              doc.updatedAt ? (
                <UiBadge variant="quiet" tone="neutral">
                  {t('legal.updatedAt', { date: doc.updatedAt })}
                </UiBadge>
              ) : undefined
            }
          />
          {doc.contentMd.trim() ? (
            <Markdown source={doc.contentMd} />
          ) : (
            <EmptyView title={t('legal.empty')} illustration="empty" />
          )}
        </div>
      </UiPanel>
    </article>
  )
}
