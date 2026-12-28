/**
 * Route table (batch 0-1). Only batch-1 public routes are served by React;
 * everything else stays on Vue behind the backend route switch (plan §5).
 */
import { lazy, Suspense } from 'react'
import { createBrowserRouter, Link, Navigate } from 'react-router'
import { UiButton } from '@ai-design-system/react/primitives'
import { Shell } from './Shell'
import { EmptyView, LoadingView } from '@/components/StateViews'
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
    <EmptyView title="404" description={t('legal.notFoundDescription')} illustration="search">
      <Link to="/model-plaza">
        <UiButton variant="outline">{t('nav.modelPlaza')}</UiButton>
      </Link>
    </EmptyView>
  )
}

export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/model-plaza" replace /> },
  { path: '/model-plaza', element: <Page><ModelPlazaPage /></Page> },
  { path: '/catalog', element: <Page><ModelPlazaPage /></Page> },
  { path: '/models', element: <Navigate to="/catalog" replace /> },
  { path: '/key-usage', element: <Page><KeyUsagePage /></Page> },
  { path: '/legal/:documentId', element: <Page><LegalPage /></Page> },
  { path: '/docs', element: <Page><DocsPage /></Page> },
  { path: '/docs/:slug', element: <Page><DocsPage /></Page> },
  { path: '*', element: <Page><NotFoundPage /></Page> },
])
