/**
 * Auth store (zustand) — mirrors the Vue Pinia auth store's persisted keys.
 * The session itself lives in localStorage (shared with Vue); this store is
 * only a reactive view of it. Re-read on cross-boundary navigation / storage
 * events so a Vue-side login is picked up without a reload.
 */
import { create } from 'zustand'
import { authDomain } from '@/api/domains/auth'
import { clearPaymentRecoverySnapshot } from '@/api/domains/payment'
import type { AuthUser } from '@/api/contracts/auth'

interface AuthState {
  user: AuthUser | null
  isAuthenticated: boolean
  isAdmin: boolean
  refreshFromStorage: () => void
  refreshUser: () => Promise<AuthUser | null>
  refreshUserIfStale: (maxAgeMs?: number) => Promise<AuthUser | null>
  refreshAccessToken: () => Promise<string | null>
  setToken: (token: string) => Promise<AuthUser | null>
  logout: () => Promise<void>
}

function readState(): Pick<AuthState, 'user' | 'isAuthenticated' | 'isAdmin'> {
  const user = authDomain.getStoredUser()
  return {
    user,
    isAuthenticated: authDomain.isAuthenticated(),
    isAdmin: user?.role === 'admin',
  }
}

let inFlightUserRefresh: Promise<AuthUser | null> | null = null
let lastUserRefreshedAt = 0

export const useAuthStore = create<AuthState>((set, get) => ({
  ...readState(),
  refreshFromStorage: () => set(readState()),
  refreshUser: async () => {
    if (inFlightUserRefresh) return inFlightUserRefresh
    const req = authDomain
      .getCurrentUser()
      .then((user) => {
        if (user) {
          lastUserRefreshedAt = Date.now()
          set({ user, isAuthenticated: true, isAdmin: user.role === 'admin' })
        }
        return user
      })
      .finally(() => {
        if (inFlightUserRefresh === req) inFlightUserRefresh = null
      })
    inFlightUserRefresh = req
    return req
  },
  refreshUserIfStale: async (maxAgeMs = 15_000) => {
    if (!get().isAuthenticated) return null
    if (Date.now() - lastUserRefreshedAt < maxAgeMs) return get().user
    return get().refreshUser()
  },
  refreshAccessToken: async () => authDomain.refreshAccessToken(),
  setToken: async (token: string) => {
    authDomain.persistAuthBundle({ access_token: token })
    set({ isAuthenticated: true })
    const user = await authDomain.getCurrentUser()
    if (user) {
      lastUserRefreshedAt = Date.now()
      set({ user, isAuthenticated: true, isAdmin: user.role === 'admin' })
    }
    return user
  },
  logout: async () => {
    inFlightUserRefresh = null
    lastUserRefreshedAt = 0
    clearPaymentRecoverySnapshot()
    await authDomain.logout()
    set({ user: null, isAuthenticated: false, isAdmin: false })
  },
}))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'auth_token' || e.key === 'auth_user' || e.key === null) {
      useAuthStore.getState().refreshFromStorage()
    }
  })
}
