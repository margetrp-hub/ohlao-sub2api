/**
 * App store (zustand) — public settings, mirroring Vue stores/app.ts:
 * injected window.__APP_CONFIG__ first, then GET /settings/public, cached.
 */
import { create } from 'zustand'
import { authDomain } from '@/api/domains/auth'
import type { PublicSettings } from '@/api/contracts/publicSettings'

interface AppState {
  publicSettings: PublicSettings | null
  publicSettingsLoaded: boolean
  siteName: string
  siteLogo: string
  apiBaseUrl: string
  isSubsite: boolean
  frontendReactRoutes: string[] | null
  fetchPublicSettings: (force?: boolean) => Promise<PublicSettings | null>
}

let inflight: Promise<PublicSettings | null> | null = null

export const useAppStore = create<AppState>((set, get) => ({
  publicSettings: null,
  publicSettingsLoaded: false,
  siteName: 'Sub2API',
  siteLogo: '',
  apiBaseUrl: '',
  isSubsite: false,
  frontendReactRoutes:
    typeof window !== 'undefined' && Array.isArray(window.__APP_CONFIG__?.frontend_react_routes)
      ? [...window.__APP_CONFIG__.frontend_react_routes]
      : null,
  fetchPublicSettings: (force = false) => {
    if (inflight) return inflight
    if (!force && get().publicSettingsLoaded) return Promise.resolve(get().publicSettings)
    inflight = authDomain
      .getPublicSettings(force)
      .then((settings) => {
        if (settings) {
          set({
            publicSettings: settings,
            publicSettingsLoaded: true,
            siteName: settings.site_name || 'Sub2API',
            siteLogo: settings.site_logo || '',
            apiBaseUrl: settings.api_base_url || '',
            isSubsite: Boolean(settings.is_subsite),
            frontendReactRoutes: Array.isArray(settings.frontend_react_routes)
              ? [...settings.frontend_react_routes]
              : get().frontendReactRoutes,
          })
        }
        return settings
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  },
}))
