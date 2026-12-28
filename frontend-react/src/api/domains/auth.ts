/**
 * Auth domain (batch 0 skeleton): session read/clear + public settings.
 * Login/register/OAuth are batch 4 (plan §7) and intentionally absent;
 * /login stays on Vue until then, cross-boundary via full-page navigation.
 * Vue counterparts: api/auth.ts (getPublicSettings, logout), stores/auth.ts.
 */
import type { AuthUser } from '../contracts/auth'
import type { PublicSettings } from '../contracts/publicSettings'
import { apiRequest } from '../transport'
import {
  AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  REFRESH_TOKEN_KEY,
  clearAuthSession,
} from '../tokenRefresh'

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export function isAuthenticated(): boolean {
  return !!localStorage.getItem(AUTH_TOKEN_KEY)
}

/** Injected config first (no flash), API fallback — same order as Vue app store. */
export async function getPublicSettings(force = false): Promise<PublicSettings | null> {
  if (!force && typeof window !== 'undefined' && window.__APP_CONFIG__) {
    return window.__APP_CONFIG__
  }
  try {
    const data = await apiRequest<PublicSettings>('/settings/public', { anonymous: true })
    if (typeof window !== 'undefined') window.__APP_CONFIG__ = { ...data }
    return data
  } catch {
    return null
  }
}

export async function logout(): Promise<void> {
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  try {
    if (refreshToken) {
      await apiRequest('/auth/logout', { method: 'POST', body: { refresh_token: refreshToken } })
    }
  } finally {
    clearAuthSession()
  }
}

export const authDomain = { getStoredUser, isAuthenticated, getPublicSettings, logout }
