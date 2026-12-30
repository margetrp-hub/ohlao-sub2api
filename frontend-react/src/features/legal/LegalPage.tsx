/**
 * /legal/:documentId — 1:1 visual & behavioral port of Vue
 * frontend/src/views/public/LegalDocumentView.vue.
 */
import { useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { FileText, Globe, Settings, Shield } from 'lucide-react'
import { legalDomain } from '@/api/domains/legal'
import { Markdown } from '@/components/Markdown'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import { resolveBrandName } from '@/config/brand'
import { sanitizeUrl } from '@/lib/url'

function DocumentIcon({ title }: { title: string }) {
  if (title.includes('政策') || title.includes('隐私')) return <Shield size={22} />
  if (title.includes('国家') || title.includes('地区')) return <Globe size={22} />
  if (title.includes('特定')) return <Settings size={22} />
  return <FileText size={22} />
}

export function LegalPage() {
  const { documentId = '' } = useParams()
  const { locale, t } = useLocale()
  const siteName = useAppStore((s) => s.siteName)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const displayBrand = resolveBrandName(siteName, undefined, isSubsite)
  const safeLogo = sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })

  const query = useQuery({
    queryKey: ['legal', documentId, locale],
    queryFn: () =>
      legalDomain.getLegalDocument(documentId, {
        adminComplianceTitle: t('adminCompliance.title'),
        locale,
      }),
    retry: false,
  })

  const doc = query.data?.document

  return (
    <div className="legal-page-root public-composition">
      <header className="legal-page-header">
        <div className="legal-page-header-inner">
          <PlaneLink to="/" className="legal-page-brand">
            <span className="legal-page-logo">
              <img src={safeLogo || '/logo.svg'} alt="Logo" />
            </span>
            <span className="legal-page-brand-name">{displayBrand}</span>
          </PlaneLink>
          <PlaneLink to="/login" className="btn btn-primary btn-sm">
            {t('home.login')}
          </PlaneLink>
        </div>
      </header>

      <main className="legal-page-main public-main">
        {query.isPending ? (
          <div style={{ minHeight: 320, display: 'grid', placeItems: 'center' }} role="status">
            <span style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>{t('common.loading')}</span>
          </div>
        ) : query.isError || query.data?.loadFailed ? (
          <section className="pearl-account-surface legal-article-card" role="alert">
            <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{t('legal.loadFailed')}</h1>
            <p style={{ margin: '8px 0 16px', fontSize: 'var(--fs-md)', color: 'var(--muted)' }}>
              {t('legal.retryLater')}
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => void query.refetch()}>
              {t('common.retry')}
            </button>
          </section>
        ) : !doc ? (
          <section className="pearl-account-surface legal-article-card">
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              <span className="legal-article-icon" style={{ width: 40, height: 40 }}>
                <FileText size={18} />
              </span>
              <div>
                <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{t('legal.notFound')}</h1>
                <p style={{ margin: '8px 0 0', fontSize: 'var(--fs-md)', color: 'var(--muted)', lineHeight: 1.6 }}>
                  {t('legal.notFoundDescription')}
                </p>
              </div>
            </div>
          </section>
        ) : (
          <article className="pearl-account-surface legal-article-card">
            <div className="legal-article-header">
              <span className="legal-article-icon">
                <DocumentIcon title={doc.title} />
              </span>
              <div style={{ minWidth: 0 }}>
                <p className="legal-article-eyebrow">
                  {doc.kind === 'adminCompliance'
                    ? t('legal.adminCompliance')
                    : t('legal.loginAgreement')}
                </p>
                <h1 className="legal-article-title">{doc.title}</h1>
                {doc.updatedAt ? (
                  <p className="legal-article-updated">
                    {t('legal.updatedAt', { date: doc.updatedAt })}
                  </p>
                ) : null}
              </div>
            </div>

            {doc.contentMd.trim() ? (
              <div className="legal-document-content">
                <Markdown source={doc.contentMd} />
              </div>
            ) : (
              <div className="legal-empty-box">{t('legal.empty')}</div>
            )}
          </article>
        )}
      </main>
    </div>
  )
}
