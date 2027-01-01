/**
 * App store (zustand) — public settings + workspace sidebar state,
 * mirroring Vue stores/app.ts (hydrated immediately from window.__APP_CONFIG__).
 */
import { create } from 'zustand'
import { authDomain } from '@/api/domains/auth'
import type { PublicSettings } from '@/api/contracts/publicSettings'
import { SITE_DEFAULTS } from '@/config/brand'

const SIDEBAR_COLLAPSED_KEY = 'sidebar_collapsed'
const DEV_SUBSITE_PREVIEW_KEY = 'ohlao_dev_subsite_preview'
const PUBLIC_SETTINGS_CACHE_PREFIX = 'ohlao:public-settings-cache:'
export type DevSubsiteTheme = 'flagship' | 'classic' | 'terminal' | 'editorial'

function isDevPreviewSupported(): boolean {
  return Boolean(import.meta.env.DEV && !import.meta.env.VITEST && typeof window !== 'undefined')
}

function normalizeDevSubsiteTheme(raw: string | null): DevSubsiteTheme | null {
  if (!raw) return null
  const v = raw.trim().toLowerCase()
  if (v === '1' || v === 'true' || v === 'flagship') return 'flagship'
  if (v === 'classic' || v === 'terminal' || v === 'editorial') return v
  return null
}

function readDevSubsitePreview(): DevSubsiteTheme | null {
  if (!isDevPreviewSupported()) return null
  try {
    const params = new URLSearchParams(window.location.search)
    if (params.has('preview_subsite')) {
      const q = params.get('preview_subsite')
      if (!q || q === '0' || q === 'false' || q === 'off' || q === 'main') {
        sessionStorage.removeItem(DEV_SUBSITE_PREVIEW_KEY)
        return null
      }
      const normalized = normalizeDevSubsiteTheme(q) ?? 'flagship'
      sessionStorage.setItem(DEV_SUBSITE_PREVIEW_KEY, normalized)
      return normalized
    }
    return normalizeDevSubsiteTheme(sessionStorage.getItem(DEV_SUBSITE_PREVIEW_KEY))
  } catch {
    return null
  }
}

function publicSettingsCacheKey(): string {
  if (typeof window === 'undefined') return `${PUBLIC_SETTINGS_CACHE_PREFIX}default`
  return `${PUBLIC_SETTINGS_CACHE_PREFIX}${window.location.origin}`
}

function readCachedPublicSettings(): PublicSettings | null {
  if (typeof window === 'undefined' || import.meta.env.VITEST) return null
  try {
    const raw = localStorage.getItem(publicSettingsCacheKey())
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PublicSettings>
    if (!parsed || typeof parsed !== 'object') return null
    return parsed as PublicSettings
  } catch {
    return null
  }
}

function writeCachedPublicSettings(settings: PublicSettings): void {
  if (typeof window === 'undefined' || import.meta.env.VITEST) return
  try {
    const slim: Partial<PublicSettings> = {
      site_name: settings.site_name,
      site_logo: settings.site_logo,
      api_base_url: settings.api_base_url,
      doc_url: settings.doc_url,
      is_subsite: settings.is_subsite,
      subsite_home_theme: settings.subsite_home_theme,
      subsite_footer_text: settings.subsite_footer_text,
      subscription_enabled: settings.subscription_enabled,
      payment_enabled: settings.payment_enabled,
    }
    localStorage.setItem(publicSettingsCacheKey(), JSON.stringify(slim))
  } catch {
    // ignore quota errors
  }
}

function readInjected(): PublicSettings | null {
  if (typeof window === 'undefined' || !window.__APP_CONFIG__) return null
  return window.__APP_CONFIG__
}

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  } catch {
    return false
  }
}

interface AppState {
  publicSettings: PublicSettings | null
  publicSettingsLoaded: boolean
  siteName: string
  siteLogo: string
  apiBaseUrl: string
  docUrl: string
  contactInfo: string
  serverUtcOffset: string
  isSubsite: boolean
  subsiteHomeTheme: string
  subsiteFooterText: string
  devSubsitePreview: DevSubsiteTheme | null
  subscriptionEnabled: boolean
  paymentEnabled: boolean
  frontendReactRoutes: string[] | null
  sidebarCollapsed: boolean
  mobileOpen: boolean
  fetchPublicSettings: (force?: boolean) => Promise<PublicSettings | null>
  setDevSubsitePreview: (theme: DevSubsiteTheme | null) => void
  toggleSidebar: () => void
  setMobileOpen: (open: boolean) => void
}

let inflight: Promise<PublicSettings | null> | null = null

function extractFields(settings: PublicSettings | null, devPreview: DevSubsiteTheme | null) {
  return {
    siteName: devPreview ? `分站预览 · ${devPreview}` : settings?.site_name || SITE_DEFAULTS.brandName,
    siteLogo: settings?.site_logo || '',
    apiBaseUrl: settings?.api_base_url || '',
    docUrl: settings?.doc_url || '',
    contactInfo: settings?.contact_info || '',
    serverUtcOffset: typeof settings?.server_utc_offset === 'string' ? settings.server_utc_offset : '',
    isSubsite: devPreview ? true : Boolean(settings?.is_subsite),
    subsiteHomeTheme: devPreview
      ? devPreview
      : typeof settings?.subsite_home_theme === 'string'
        ? settings.subsite_home_theme
        : 'flagship',
    subsiteFooterText: devPreview
      ? '分站预览模式（仅本地开发可见，生产环境不生效）'
      : typeof settings?.subsite_footer_text === 'string'
        ? settings.subsite_footer_text
        : '',
    subscriptionEnabled: settings?.subscription_enabled !== false,
    paymentEnabled: settings?.payment_enabled !== false,
    frontendReactRoutes: Array.isArray(settings?.frontend_react_routes)
      ? [...settings.frontend_react_routes]
      : null,
  }
}

const injected = readInjected()
const cached = injected ? null : readCachedPublicSettings()
const initialDevPreview = readDevSubsitePreview()
const initial = extractFields(injected ?? cached, initialDevPreview)

export const useAppStore = create<AppState>((set, get) => ({
  publicSettings: injected,
  publicSettingsLoaded: Boolean(injected),
  devSubsitePreview: initialDevPreview,
  ...initial,
  sidebarCollapsed: readSidebarCollapsed(),
  mobileOpen: false,

  fetchPublicSettings: (force = false) => {
    if (inflight) return inflight
    if (!force && get().publicSettingsLoaded && !get().publicSettings?.login_agreement_content_deferred) {
      return Promise.resolve(get().publicSettings)
    }
    inflight = authDomain
      .getPublicSettings(force)
      .then((settings) => {
        if (settings) {
          writeCachedPublicSettings(settings)
          const next = extractFields(settings, get().devSubsitePreview)
          set({
            publicSettings: settings,
            publicSettingsLoaded: true,
            ...next,
            frontendReactRoutes: next.frontendReactRoutes ?? get().frontendReactRoutes,
          })
        }
        return settings
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  },

  setDevSubsitePreview: (theme) => {
    if (!isDevPreviewSupported()) return
    try {
      if (theme) sessionStorage.setItem(DEV_SUBSITE_PREVIEW_KEY, theme)
      else sessionStorage.removeItem(DEV_SUBSITE_PREVIEW_KEY)
    } catch {
      // ignore
    }
    const next = extractFields(get().publicSettings, theme)
    set({
      devSubsitePreview: theme,
      ...next,
      frontendReactRoutes: next.frontendReactRoutes ?? get().frontendReactRoutes,
    })
  },

  toggleSidebar: () => {
    const next = !get().sidebarCollapsed
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next))
    } catch {
      // ignore
    }
    set({ sidebarCollapsed: next })
  },

  setMobileOpen: (mobileOpen) => set({ mobileOpen }),
}))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === SIDEBAR_COLLAPSED_KEY || e.key === null) {
      useAppStore.setState({ sidebarCollapsed: readSidebarCollapsed() })
    }
  })
}
