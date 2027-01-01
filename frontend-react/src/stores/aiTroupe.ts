/**
 * Shared AI Troupe Mascot preferences store (zustand) — shares exact
 * localStorage keys with Vue `useAITroupePreferences.ts` for seamless
 * Vue <-> React plane sync.
 */
import { create } from 'zustand'
import { AI_TROUPE_PERSONAS, type AITroupeMemberId } from '@/constants/aiTroupePersonas'

export const STORAGE_AI_TROUPE_ENABLED_KEY = 'ohlao_ai_troupe_enabled_v1'
export const STORAGE_AI_TROUPE_PINNED_KEY = 'ohlao_ai_troupe_pinned_v1'
export const STORAGE_AI_TROUPE_MEMBER_KEY = 'ohlao_ai_troupe_member_v1'

function isValidMemberId(raw: string | null | undefined): raw is AITroupeMemberId {
  return Boolean(raw && AI_TROUPE_PERSONAS.some((p) => p.id === raw))
}

function readSavedEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_AI_TROUPE_ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}

function readSavedPinned(): AITroupeMemberId | '' {
  try {
    const raw = localStorage.getItem(STORAGE_AI_TROUPE_PINNED_KEY)
    return isValidMemberId(raw) ? raw : ''
  } catch {
    return ''
  }
}

function readSavedMember(): AITroupeMemberId {
  const pinned = readSavedPinned()
  if (pinned) return pinned
  try {
    const raw = localStorage.getItem(STORAGE_AI_TROUPE_MEMBER_KEY)
    if (isValidMemberId(raw)) return raw
  } catch {
    // ignore
  }
  return 'hajimi'
}

interface AITroupeState {
  mascotEnabled: boolean
  pinnedMemberId: AITroupeMemberId | ''
  selectedMemberId: AITroupeMemberId
  setEnabled: (enabled: boolean) => void
  setPinnedMember: (memberId: AITroupeMemberId | '') => void
  setSelectedMember: (memberId: AITroupeMemberId) => void
}

export const useAITroupeStore = create<AITroupeState>((set, get) => ({
  mascotEnabled: readSavedEnabled(),
  pinnedMemberId: readSavedPinned(),
  selectedMemberId: readSavedMember(),

  setEnabled: (enabled) => {
    try {
      localStorage.setItem(STORAGE_AI_TROUPE_ENABLED_KEY, enabled ? '1' : '0')
    } catch {
      // ignore
    }
    set({ mascotEnabled: enabled })
  },

  setPinnedMember: (memberId) => {
    const nextPinned = isValidMemberId(memberId) ? memberId : ''
    try {
      if (nextPinned) {
        localStorage.setItem(STORAGE_AI_TROUPE_PINNED_KEY, nextPinned)
        localStorage.setItem(STORAGE_AI_TROUPE_MEMBER_KEY, nextPinned)
      } else {
        localStorage.removeItem(STORAGE_AI_TROUPE_PINNED_KEY)
      }
    } catch {
      // ignore
    }
    set(
      nextPinned
        ? { pinnedMemberId: nextPinned, selectedMemberId: nextPinned }
        : { pinnedMemberId: '' },
    )
  },

  setSelectedMember: (memberId) => {
    if (!isValidMemberId(memberId)) return
    const wasPinned = Boolean(get().pinnedMemberId)
    try {
      localStorage.setItem(STORAGE_AI_TROUPE_MEMBER_KEY, memberId)
      if (wasPinned) {
        localStorage.setItem(STORAGE_AI_TROUPE_PINNED_KEY, memberId)
      }
    } catch {
      // ignore
    }
    set(
      wasPinned
        ? { selectedMemberId: memberId, pinnedMemberId: memberId }
        : { selectedMemberId: memberId },
    )
  },
}))

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (
      e.key === null ||
      e.key === STORAGE_AI_TROUPE_ENABLED_KEY ||
      e.key === STORAGE_AI_TROUPE_PINNED_KEY ||
      e.key === STORAGE_AI_TROUPE_MEMBER_KEY
    ) {
      useAITroupeStore.setState({
        mascotEnabled: readSavedEnabled(),
        pinnedMemberId: readSavedPinned(),
        selectedMemberId: readSavedMember(),
      })
    }
  })
}
