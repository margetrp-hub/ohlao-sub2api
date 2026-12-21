import { ref } from 'vue'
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
    // ignore storage errors
  }
  return 'hajimi'
}

const mascotEnabled = ref<boolean>(readSavedEnabled())
const pinnedMemberId = ref<AITroupeMemberId | ''>(readSavedPinned())
const selectedMemberId = ref<AITroupeMemberId>(readSavedMember())

export function syncAITroupePreferencesFromStorage(): void {
  mascotEnabled.value = readSavedEnabled()
  pinnedMemberId.value = readSavedPinned()
  selectedMemberId.value = readSavedMember()
}

export function setAITroupeEnabled(enabled: boolean): void {
  mascotEnabled.value = enabled
  try {
    localStorage.setItem(STORAGE_AI_TROUPE_ENABLED_KEY, enabled ? '1' : '0')
  } catch {
    // ignore storage errors
  }
}

export function setAITroupePinnedMember(memberId: AITroupeMemberId | ''): void {
  const nextPinned = isValidMemberId(memberId) ? memberId : ''
  pinnedMemberId.value = nextPinned
  try {
    if (nextPinned) {
      localStorage.setItem(STORAGE_AI_TROUPE_PINNED_KEY, nextPinned)
      localStorage.setItem(STORAGE_AI_TROUPE_MEMBER_KEY, nextPinned)
      selectedMemberId.value = nextPinned
    } else {
      localStorage.removeItem(STORAGE_AI_TROUPE_PINNED_KEY)
    }
  } catch {
    if (nextPinned) selectedMemberId.value = nextPinned
  }
}

export function setAITroupeSelectedMember(memberId: AITroupeMemberId): void {
  if (!isValidMemberId(memberId)) return
  selectedMemberId.value = memberId
  try {
    localStorage.setItem(STORAGE_AI_TROUPE_MEMBER_KEY, memberId)
    // If user previously pinned a persona and explicitly picks another member, update pin target to match
    if (pinnedMemberId.value) {
      pinnedMemberId.value = memberId
      localStorage.setItem(STORAGE_AI_TROUPE_PINNED_KEY, memberId)
    }
  } catch {
    // ignore storage errors
  }
}

export function useAITroupePreferences() {
  return {
    mascotEnabled,
    pinnedMemberId,
    selectedMemberId,
    syncFromStorage: syncAITroupePreferencesFromStorage,
    setEnabled: setAITroupeEnabled,
    setPinnedMember: setAITroupePinnedMember,
    setSelectedMember: setAITroupeSelectedMember,
  }
}
