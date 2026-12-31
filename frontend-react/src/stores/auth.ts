/**
 * Auth store (zustand) — mirrors the Vue Pinia auth store's persisted keys.
 * The session itself lives in localStorage (shared with Vue); this store is
 * only a reactive view of it. Re-read on cross-boundary navigation / storage
 * events so a Vue-side login is picked up without a reload.
 */
import { create } from 'zustand'
import { authDomain } from '@/api/domains/auth'
import type { AuthUser } from '@/api/contracts/auth'

interface AuthState {
  user: AuthUser | null
  isAuthenticated: boolean
  isAdmin: boolean
  refreshFromStorage: () => void
  refreshUser: () => Promise<AuthUser | null>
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

export const useAuthStore = create<AuthState>((set) => ({
  ...readState(),
  refreshFromStorage: () => set(readState()),
  refreshUser: async () => {
    const user = await authDomain.getCurrentUser()
    if (user) {
      set({ user, isAuthenticated: true, isAdmin: user.role === 'admin' })
    }
    return user
  },
  refreshAccessToken: async () => authDomain.refreshAccessToken(),
  setToken: async (token: string) => {
    authDomain.persistAuthBundle({ access_token: token })
    set({ isAuthenticated: true })
    const user = await authDomain.getCurrentUser()
    if (user) {
      set({ user, isAuthenticated: true, isAdmin: user.role === 'admin' })
    }
    return user
  },
  logout: async () => {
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
