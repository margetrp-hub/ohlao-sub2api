/**
 * App shell: brand (from public settings) + batch-1 nav + locale switch.
 * Links to routes still on Vue are plain <a> (full-page, plan §5.1);
 * batch-1 routes use SPA <Link>.
 */
import { useEffect, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import { setLocale } from '@/i18n'
import { useLocale } from './useLocale'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

export function Shell({ children }: { children: ReactNode }) {
  const { locale, t } = useLocale()
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const fetchPublicSettings = useAppStore((s) => s.fetchPublicSettings)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  useEffect(() => {
    void fetchPublicSettings()
  }, [fetchPublicSettings])

  return (
    <div className="shell">
      <header className="shell-header">
        <a className="brand" href="/">
          {siteLogo ? (
            <img src={siteLogo} alt="" />
          ) : (
            <span className="brand-mark" aria-hidden="true">
              {siteName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span>{siteName}</span>
        </a>
        <nav className="shell-nav" aria-label="Primary">
          <NavLink to="/model-plaza">{t('nav.modelPlaza')}</NavLink>
          <NavLink to="/key-usage">{t('keyUsage.title')}</NavLink>
          <NavLink to="/docs">{t('home.docs')}</NavLink>
          {isAuthenticated ? (
            <a href="/dashboard">{t('home.dashboard')}</a>
          ) : (
            <a href="/login">{t('home.login')}</a>
          )}
          <button
            type="button"
            className="locale-switch"
            onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
            aria-label={locale === 'zh' ? 'Switch to English' : '切换到中文'}
          >
            {locale === 'zh' ? 'EN' : '中文'}
          </button>
        </nav>
      </header>
      <main className="shell-main">{children}</main>
      <footer className="shell-footer">
        <span>
          © {new Date().getFullYear()} {siteName}. {t('home.footer.allRightsReserved')}
        </span>
        <Link to="/docs">{t('home.viewDocs')}</Link>
      </footer>
    </div>
  )
}
