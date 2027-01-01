/**
 * PublicSiteLayout — 1:1 visual & behavioral port of Vue
 * frontend/src/ui/public/PublicSiteLayout.vue (main editorial + subsite white-label).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { ArrowUpRight, Menu, Monitor, Moon, Sun, X } from 'lucide-react'
import { setLocale } from '@/i18n'
import { useLocale } from './useLocale'
import { PlaneLink } from './PlaneLink'
import { PaperGrid } from '@/components/PaperGrid'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore, type ModePreference } from '@/stores/appearance'
import { usePearlCraftEffects } from '@/hooks/usePearlCraftEffects'
import { defaultSiteConfig, siteConfigDomain, type SiteConfig } from '@/api/domains/siteConfig'
import { resolveBrandName, SITE_DEFAULTS, splitBrandSeal } from '@/config/brand'
import { sanitizeUrl } from '@/lib/url'

const PRIMARY_SITE_ORIGIN = SITE_DEFAULTS.primaryOrigin

function normalizeInternalPath(href: string): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  const [rawPath, rest] = href.split(/(?=[?#])/)
  const cleanPath = rawPath.replace(/\/+$/, '') || '/'
  return rest ? `${cleanPath}${rest}` : cleanPath
}

function isInternalHref(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//')
}

export function PublicSiteLayout({
  children,
}: {
  label?: string
  children: ReactNode
}) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const location = useLocation()
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const subsiteHomeTheme = useAppStore((s) => s.subsiteHomeTheme)
  const contactInfo = useAppStore((s) => s.contactInfo)
  const subsiteFooterText = useAppStore((s) => s.subsiteFooterText)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isAdmin = useAuthStore((s) => s.isAdmin)

  const modePreference = useAppearanceStore((s) => s.modePreference)
  const setModePreference = useAppearanceStore((s) => s.setModePreference)

  const [siteConfig, setSiteConfig] = useState<SiteConfig>(defaultSiteConfig)
  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement | null>(null)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const siteRootRef = useRef<HTMLDivElement | null>(null)
  usePearlCraftEffects(siteRootRef)

  useEffect(() => {
    let active = true
    void siteConfigDomain.getSiteConfig(isSubsite).then((cfg) => {
      if (active) setSiteConfig(cfg)
    })
    return () => {
      active = false
    }
  }, [isSubsite])

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!menuOpen) return
    const closeOutside = (event: Event) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const desktop = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1101px)')
      : null
    const closeMenu = () => setMenuOpen(false)
    desktop?.addEventListener('change', closeMenu)
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    return () => {
      desktop?.removeEventListener('change', closeMenu)
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
    }
  }, [menuOpen])

  useEffect(() => {
    if (isSubsite || typeof document === 'undefined') return
    const id = 'ohlao-editorial-fonts'
    if (!document.getElementById(id)) {
      const link = document.createElement('link')
      link.id = id
      link.rel = 'stylesheet'
      link.href = '/ohlao-home-assets/fonts-local-v3.css'
      document.head.appendChild(link)
    }
  }, [isSubsite])

  const resolvedTheme =
    subsiteHomeTheme === 'classic' || subsiteHomeTheme === 'terminal' || subsiteHomeTheme === 'editorial'
      ? subsiteHomeTheme
      : 'flagship'

  const brandName = resolveBrandName(siteName, siteConfig.brand.name, isSubsite)
  const brandWordmark = splitBrandSeal(brandName)
  const brandLogo = isSubsite
    ? sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })
    : siteConfig.brand.logo || sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })
  const footerText = subsiteFooterText || `© ${new Date().getFullYear()} ${brandName}`
  const consoleHref = isAuthenticated ? (isAdmin ? '/admin/dashboard' : '/dashboard') : '/login'

  const currentPath = location.pathname.replace(/\/+$/, '') || '/'
  const isModelsRoute = currentPath === '/catalog' || currentPath === '/model-plaza'
  const activeDocSlug = useMemo(() => {
    if (currentPath.startsWith('/docs/') && currentPath !== '/docs/batch-image') {
      return currentPath.slice('/docs/'.length)
    }
    const qp = new URLSearchParams(location.search).get('page')
    return currentPath === '/docs' && qp ? qp : ''
  }, [currentPath, location.search])

  const isAssistantDocsRoute = activeDocSlug === 'ohlao-assistant'
  const isAgentDocsRoute = activeDocSlug === 'agent-setup'
  const isGeneralDocsRoute =
    (currentPath === '/docs' || (currentPath.startsWith('/docs/') && currentPath !== '/docs/batch-image')) &&
    !isAssistantDocsRoute &&
    !isAgentDocsRoute

  const navigation = isSubsite
    ? [
        { label: '首页', href: '/' },
        { label: '模型广场', href: '/catalog' },
        { label: 'Agent 接入', href: '/docs/agent-setup' },
        { label: '开发文档', href: '/docs' },
      ]
    : siteConfig.navigation

  const navLabel = (link: { label: string; href: string }) => {
    if (isZh) return link.label
    const normalized = normalizeInternalPath(link.href)
    const enMap: Record<string, string> = {
      '/': 'Home',
      '/catalog': 'Models',
      '/image': 'Image',
      '/video': 'Video',
      '/docs/ohlao-assistant': 'Desktop App',
      '/docs?page=ohlao-assistant': 'Desktop App',
      '/docs/agent-setup': 'Agents',
      '/docs?page=agent-setup': 'Agents',
      '/docs': 'Docs',
    }
    return enMap[normalized] || link.label
  }

  const isNavActive = (href: string) => {
    const normalized = normalizeInternalPath(href)
    if (normalized === '/') return currentPath === '/' || currentPath === '/home'
    if (normalized === '/catalog') return isModelsRoute
    if (normalized === '/docs') return isGeneralDocsRoute
    if (normalized === '/docs/ohlao-assistant' || normalized === '/docs?page=ohlao-assistant') return isAssistantDocsRoute
    if (normalized === '/docs/agent-setup' || normalized === '/docs?page=agent-setup') return isAgentDocsRoute
    const clean = normalized.split(/[?#]/)[0].replace(/\/+$/, '') || '/'
    return currentPath === clean
  }

  const isLegacyMainHost =
    !isSubsite &&
    typeof window !== 'undefined' &&
    ['ohlao.cfd', 'www.ohlao.cfd'].includes(window.location.hostname.toLowerCase())

  const mainHref = (href: string) =>
    isLegacyMainHost && href.startsWith('/') ? `${PRIMARY_SITE_ORIGIN}${href}` : href

  const handleTheme = (next: ModePreference) => {
    setModePreference(next)
  }

  const handleLanguage = (next: 'zh' | 'en') => {
    try {
      window.localStorage.setItem('ohlao-language', next)
    } catch {
      // ignore
    }
    setLocale(next)
  }

  const renderSwitches = () => (
    <>
      <div className="ql-theme-switch theme-switch" role="group" aria-label={isZh ? '页面主题' : 'Page theme'}>
        <button
          type="button"
          className={modePreference === 'light' ? 'is-active' : undefined}
          aria-pressed={modePreference === 'light'}
          title={isZh ? '亮色主题' : 'Light theme'}
          onClick={() => handleTheme('light')}
        >
          <Sun size={13} />
        </button>
        <button
          type="button"
          className={modePreference === 'dark' ? 'is-active' : undefined}
          aria-pressed={modePreference === 'dark'}
          title={isZh ? '暗色主题' : 'Dark theme'}
          onClick={() => handleTheme('dark')}
        >
          <Moon size={13} />
        </button>
        <button
          type="button"
          className={modePreference === 'system' ? 'is-active' : undefined}
          aria-pressed={modePreference === 'system'}
          title={isZh ? '跟随系统' : 'System theme'}
          onClick={() => handleTheme('system')}
        >
          <Monitor size={13} />
        </button>
      </div>
      <div className="ql-lang-switch language-switch" role="group" aria-label={isZh ? '语言切换' : 'Language'}>
        <button
          type="button"
          className={isZh ? 'is-active' : undefined}
          aria-pressed={isZh}
          onClick={() => handleLanguage('zh')}
        >
          中
        </button>
        <button
          type="button"
          className={!isZh ? 'is-active' : undefined}
          aria-pressed={!isZh}
          onClick={() => handleLanguage('en')}
        >
          EN
        </button>
      </div>
    </>
  )

  return (
    <div
      ref={siteRootRef}
      className={`oh-site pearl-ui ${isSubsite ? 'is-subsite-shell' : 'oh-site-main-ql'}`}
      data-home-theme={isSubsite ? resolvedTheme : undefined}
      data-template={isSubsite ? (resolvedTheme === 'editorial' ? 'editorial' : 'minimal') : siteConfig.template}
    >
      <PaperGrid
        interactive={isSubsite ? resolvedTheme === 'editorial' : siteConfig.background.interactive}
        brand={brandName}
      />

      <header
        ref={headerRef}
        className={`gateway-bar ${isSubsite ? 'oh-sub-header' : 'oh-site-header'}`}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && menuOpen) {
            e.preventDefault()
            setMenuOpen(false)
            menuBtnRef.current?.focus()
          }
        }}
      >
        {isSubsite ? (
          <PlaneLink to="/" className="oh-sub-brand" onClick={() => setMenuOpen(false)}>
            {brandLogo ? (
              <img src={brandLogo} alt="" width={34} height={34} className="oh-sub-brand-logo" />
            ) : (
              <span className="oh-sub-brand-mark" aria-hidden="true">
                {brandName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span className="oh-sub-brand-name">{brandName}</span>
          </PlaneLink>
        ) : isLegacyMainHost ? (
          <a href={mainHref('/')} className="gate-word">
            <span className="gate-word-main">{brandWordmark.main}</span>
            {brandWordmark.seal && (
              <>
                {' '}
                <span className="gate-word-seal">{brandWordmark.seal}</span>
              </>
            )}
          </a>
        ) : (
          <PlaneLink to="/" className="gate-word" onClick={() => setMenuOpen(false)}>
            <span className="gate-word-main">{brandWordmark.main}</span>
            {brandWordmark.seal && (
              <>
                {' '}
                <span className="gate-word-seal">{brandWordmark.seal}</span>
              </>
            )}
          </PlaneLink>
        )}

        <nav
          id="public-navigation"
          className={`${isSubsite ? 'oh-sub-nav' : 'oh-site-nav'}${menuOpen ? ' is-open' : ''}`}
          aria-label={isZh ? '主导航' : 'Navigation'}
        >
          {navigation.map((link) => {
            const active = isNavActive(link.href)
            if (isLegacyMainHost && isInternalHref(link.href)) {
              return (
                <a
                  key={link.href}
                  href={mainHref(link.href)}
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'is-active' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {navLabel(link)}
                </a>
              )
            }
            if (isInternalHref(link.href)) {
              return (
                <PlaneLink
                  key={link.href}
                  to={normalizeInternalPath(link.href)}
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'is-active' : undefined}
                  onClick={() => setMenuOpen(false)}
                >
                  {navLabel(link)}
                </PlaneLink>
              )
            }
            return (
              <a key={link.href} href={link.href} rel="noopener noreferrer">
                {navLabel(link)}
                <ArrowUpRight size={12} />
              </a>
            )
          })}
          {isSubsite && /^https?:\/\//i.test(contactInfo) ? (
            <a href={contactInfo} target="_blank" rel="noopener noreferrer">
              {isZh ? '联系支持' : 'Support'} <ArrowUpRight size={13} />
            </a>
          ) : null}
          <div className="gate-mobile-tools">{renderSwitches()}</div>
        </nav>

        <div className="gate-tools">
          {renderSwitches()}
          {isAuthenticated ? (
            <PlaneLink className="gate-solid" to={consoleHref}>
              <span>{isZh ? '控制台' : 'Console'}</span>
              <ArrowUpRight size={14} />
            </PlaneLink>
          ) : (
            <>
              <PlaneLink to={consoleHref}>{isZh ? '登录' : 'Sign in'}</PlaneLink>
              <PlaneLink className="gate-solid" to="/register">
                {isZh ? '开始使用' : 'Get started'}
                <ArrowUpRight size={15} />
              </PlaneLink>
            </>
          )}
          <button
            ref={menuBtnRef}
            className="gate-menu"
            type="button"
            aria-controls="public-navigation"
            aria-expanded={menuOpen}
            aria-label={
              isZh
                ? menuOpen
                  ? '收起官网导航'
                  : '展开官网导航'
                : menuOpen
                  ? 'Close navigation'
                  : 'Open navigation'
            }
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <div className="oh-site-shell">
        <main className="oh-site-main">{children}</main>

        {isSubsite ? (
          <footer className="oh-sub-footer">
            <div className="oh-sub-footer-brand">
              <strong>{brandName}</strong>
              <span>
                {footerText}
                {contactInfo && !contactInfo.startsWith('http') ? ` · ${contactInfo}` : ''}
              </span>
            </div>
            <div className="oh-sub-footer-links">
              <PlaneLink to="/">{isZh ? '首页' : 'Home'}</PlaneLink>
              <PlaneLink to="/catalog">{isZh ? '模型广场' : 'Models'}</PlaneLink>
              <PlaneLink to="/docs">{isZh ? '开发文档' : 'Docs'}</PlaneLink>
              <PlaneLink to="/docs/agent-setup">{isZh ? 'Agent 配置' : 'Agent Setup'}</PlaneLink>
              <PlaneLink to={consoleHref}>
                {isAuthenticated ? (isZh ? '控制台' : 'Console') : isZh ? '登录' : 'Sign in'}
              </PlaneLink>
            </div>
          </footer>
        ) : (
          <footer className="oh-site-footer">
            <PlaneLink to="/">{brandName} · {new Date().getFullYear()}</PlaneLink>
            <span>{siteConfig.footer}</span>
            <div className="oh-site-footer-links">
              <PlaneLink to="/">{isZh ? '首页' : 'Home'}</PlaneLink>
              <PlaneLink to="/catalog">{isZh ? '模型广场' : 'Models'}</PlaneLink>
              <PlaneLink to="/image">{isZh ? 'AI 生图' : 'Image'}</PlaneLink>
              <PlaneLink to="/video">{isZh ? 'AI 视频' : 'Video'}</PlaneLink>
              <PlaneLink to="/docs/ohlao-assistant">{isZh ? '桌面助手' : 'Desktop App'}</PlaneLink>
              <PlaneLink to="/docs/agent-setup">{isZh ? 'Agent 接入' : 'Agents'}</PlaneLink>
              <PlaneLink to="/docs">{isZh ? '文档' : 'Docs'}</PlaneLink>
              <a
                href={SITE_DEFAULTS.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="oh-site-github-icon"
                aria-label={`${brandName} GitHub`}
                title={`GitHub · ${brandName}`}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                </svg>
              </a>
            </div>
          </footer>
        )}
      </div>
    </div>
  )
}
