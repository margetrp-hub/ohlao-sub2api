/**
 * Route table (batch 0-1). Only batch-1 public routes are served by React;
 * everything else stays on Vue behind the backend route switch (plan §5).
 * Unknown paths here render NotFound — in production the backend switch
 * decides which SPA receives a path, so this only catches React-side misses.
 */
import { lazy, Suspense } from 'react'
import { createBrowserRouter, Link, Navigate } from 'react-router'
import { Shell } from './Shell'
import { LoadingView } from '@/components/StateViews'
import { useLocale } from './useLocale'

const ModelPlazaPage = lazy(() =>
  import('@/features/model-plaza/ModelPlazaPage').then((m) => ({ default: m.ModelPlazaPage })),
)
const KeyUsagePage = lazy(() =>
  import('@/features/key-usage/KeyUsagePage').then((m) => ({ default: m.KeyUsagePage })),
)
const LegalPage = lazy(() =>
  import('@/features/legal/LegalPage').then((m) => ({ default: m.LegalPage })),
)
const DocsPage = lazy(() =>
  import('@/features/docs/DocsPage').then((m) => ({ default: m.DocsPage })),
)

function Page({ children }: { children: React.ReactNode }) {
  return (
    <Shell>
      <Suspense fallback={<LoadingView />}>{children}</Suspense>
    </Shell>
  )
}

function NotFoundPage() {
  const { t } = useLocale()
  return (
    <div className="glass state-view" style={{ maxWidth: 640, margin: '0 auto' }}>
      <h2>404</h2>
      <p>{t('legal.notFoundDescription')}</p>
      <Link className="btn" to="/model-plaza">
        {t('nav.modelPlaza')}
      </Link>
    </div>
  )
}

export const router = createBrowserRouter([
  // Shadow/batch-1 entry: no Home yet (batch 7), land on the plaza.
  { path: '/', element: <Navigate to="/model-plaza" replace /> },
  { path: '/model-plaza', element: <Page><ModelPlazaPage /></Page> },
  { path: '/catalog', element: <Page><ModelPlazaPage /></Page> },
  // /models belongs to the API gateway; Vue redirects it to /catalog.
  { path: '/models', element: <Navigate to="/catalog" replace /> },
  { path: '/key-usage', element: <Page><KeyUsagePage /></Page> },
  { path: '/legal/:documentId', element: <Page><LegalPage /></Page> },
  { path: '/docs', element: <Page><DocsPage /></Page> },
  { path: '/docs/:slug', element: <Page><DocsPage /></Page> },
  { path: '*', element: <Page><NotFoundPage /></Page> },
])
