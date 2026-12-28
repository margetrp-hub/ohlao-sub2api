/**
 * App shell backed by @ai-design-system/react primitives (UiTheme,
 * UiToastProvider, UiAppearancePicker, UiLocaleSwitcher).
 * Cross-plane links to routes served by Vue use full-page <a> navigation;
 * React-plane routes use SPA <NavLink>/<Link>.
 */
import { useEffect, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router'
import {
  DEFAULT_BUNDLES,
  DEFAULT_DECORATIONS,
  UiAppearancePicker,
  UiLocaleSwitcher,
  UiTheme,
  UiToastProvider,
  type LocaleOption,
  type UiLocale,
} from '@ai-design-system/react/primitives'
import type { Decoration, DesignStyle, FontFamily, Palette } from '@ai-design-system/tokens'
import { setLocale } from '@/i18n'
import { useLocale } from './useLocale'
import { isTargetOnReactPlane } from './plane'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'

function PlaneNavLink({
  to,
  enabledRoutes,
  className,
  children,
}: {
  to: string
  enabledRoutes: readonly string[] | null
  className?: string
  children: ReactNode
}) {
  if (isTargetOnReactPlane(to, enabledRoutes)) {
    return (
      <NavLink className={className} to={to}>
        {children}
      </NavLink>
    )
  }
  return (
    <a className={className} href={to}>
      {children}
    </a>
  )
}

const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中文', shortLabel: '中', dir: 'ltr' },
  { code: 'en-US', label: 'English', nativeLabel: 'English', shortLabel: 'EN', dir: 'ltr' },
]

export function Shell({ children }: { children: ReactNode }) {
  const { locale, t } = useLocale()
  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const frontendReactRoutes = useAppStore((s) => s.frontendReactRoutes)
  const fetchPublicSettings = useAppStore((s) => s.fetchPublicSettings)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const isAdmin = useAuthStore((s) => s.isAdmin)

  const mode = useAppearanceStore((s) => s.mode)
  const modePreference = useAppearanceStore((s) => s.modePreference)
  const design = useAppearanceStore((s) => s.design)
  const palette = useAppearanceStore((s) => s.palette)
  const pack = useAppearanceStore((s) => s.pack)
  const decoration = useAppearanceStore((s) => s.decoration)
  const glassVariant = useAppearanceStore((s) => s.glassVariant)
  const transparency = useAppearanceStore((s) => s.transparency)
  const density = useAppearanceStore((s) => s.density)
  const font = useAppearanceStore((s) => s.font)
  const fontSize = useAppearanceStore((s) => s.fontSize)
  const applyToRoot = useAppearanceStore((s) => s.applyToRoot)
  const setModePreference = useAppearanceStore((s) => s.setModePreference)
  const applyBundle = useAppearanceStore((s) => s.applyBundle)
  const setDesign = useAppearanceStore((s) => s.setDesign)
  const setPalette = useAppearanceStore((s) => s.setPalette)
  const setDecoration = useAppearanceStore((s) => s.setDecoration)
  const setGlassVariant = useAppearanceStore((s) => s.setGlassVariant)
  const setTransparency = useAppearanceStore((s) => s.setTransparency)
  const setDensity = useAppearanceStore((s) => s.setDensity)
  const setFont = useAppearanceStore((s) => s.setFont)
  const setFontSize = useAppearanceStore((s) => s.setFontSize)
  const resetAppearance = useAppearanceStore((s) => s.reset)

  useEffect(() => {
    applyToRoot()
    void fetchPublicSettings()
  }, [applyToRoot, fetchPublicSettings])

  const uiLocale: UiLocale = locale === 'zh' ? 'zh-CN' : 'en-US'
  const forceGlass = design === 'ios' || design === 'glass'

  return (
    <UiTheme
      mode={mode}
      design={design as DesignStyle}
      palette={palette as Palette}
      density={density}
      font={font as FontFamily}
      glassVariant={glassVariant}
      transparency={transparency}
      forceGlass={forceGlass}
      decoration={(decoration === 'auto' ? undefined : decoration) as Decoration | undefined}
      locale={uiLocale}
    >
      <UiToastProvider>
        <div className="react-shell">
          <header className="react-shell-header">
            <a className="react-shell-brand" href="/">
              {siteLogo ? (
                <img src={siteLogo} alt="" />
              ) : (
                <span className="react-shell-brand-mark" aria-hidden="true">
                  {siteName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span>{siteName}</span>
            </a>

            <nav className="react-shell-nav" aria-label="Primary">
              <PlaneNavLink
                className="react-shell-nav-link"
                to="/model-plaza"
                enabledRoutes={frontendReactRoutes}
              >
                {t('nav.modelPlaza')}
              </PlaneNavLink>
              <PlaneNavLink
                className="react-shell-nav-link"
                to="/key-usage"
                enabledRoutes={frontendReactRoutes}
              >
                {t('keyUsage.title')}
              </PlaneNavLink>
              <PlaneNavLink
                className="react-shell-nav-link"
                to="/docs"
                enabledRoutes={frontendReactRoutes}
              >
                {t('home.docs')}
              </PlaneNavLink>
              {isAuthenticated ? (
                <a className="react-shell-nav-link" href={isAdmin ? '/admin/dashboard' : '/dashboard'}>
                  {t('home.dashboard')}
                </a>
              ) : (
                <a className="react-shell-nav-link" href="/login">
                  {t('home.login')}
                </a>
              )}
            </nav>

            <div className="react-shell-actions">
              <UiAppearancePicker
                mode={mode}
                modePreference={modePreference}
                allowSystemMode
                design={design}
                palette={palette}
                pack={pack}
                decoration={decoration}
                decorations={DEFAULT_DECORATIONS}
                glassVariant={glassVariant}
                transparency={transparency}
                forceGlass={forceGlass}
                showGlassControls={forceGlass}
                font={font}
                fontSize={fontSize}
                density={density}
                bundles={DEFAULT_BUNDLES}
                locale={uiLocale}
                align="end"
                showReset
                onModePreferenceChange={setModePreference}
                onBundleSelect={applyBundle}
                onDesignChange={setDesign}
                onPaletteChange={setPalette}
                onDecorationChange={setDecoration}
                onGlassVariantChange={setGlassVariant}
                onTransparencyChange={setTransparency}
                onFontChange={setFont}
                onFontSizeChange={setFontSize}
                onDensityChange={setDensity}
                onReset={resetAppearance}
              />
              <UiLocaleSwitcher
                value={uiLocale}
                locales={LOCALE_OPTIONS}
                variant="pill"
                ariaLabel={locale === 'zh' ? '切换语言' : 'Switch language'}
                onValueChange={(next) => setLocale(next === 'zh-CN' ? 'zh' : 'en')}
              />
            </div>
          </header>

          <main className="react-shell-main">{children}</main>

          <footer className="react-shell-footer">
            <span>
              © {new Date().getFullYear()} {siteName}. {t('home.footer.allRightsReserved')}
            </span>
            <Link to="/docs">{t('home.viewDocs')}</Link>
          </footer>
        </div>
      </UiToastProvider>
    </UiTheme>
  )
}
