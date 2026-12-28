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
}))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'auth_token' || e.key === 'auth_user' || e.key === null) {
      useAuthStore.getState().refreshFromStorage()
    }
  })
}
