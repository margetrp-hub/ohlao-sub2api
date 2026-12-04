import { computed, ref, watch } from 'vue'
import { keysAPI } from '@/api/keys'
import { useAuthStore } from '@/stores/auth'
import type { ApiKey } from '@/types'

const loaded = ref(false)
const loading = ref(false)
const allowed = ref(false)
let owner = ''
let generation = 0
let pending: Promise<boolean> | null = null
const identity = () => {
  const auth = useAuthStore()
  return auth.isAuthenticated ? `${auth.user?.id}:${auth.user?.role}` : ''
}
const allows = (key: ApiKey) => key.status === 'active' && key.group?.platform === 'gemini' && key.group.allow_batch_image_generation === true

function load(force = false): Promise<boolean> {
  const session = identity()
  if (owner !== session) {
    owner = session
    generation++
    loaded.value = false
    loading.value = false
    allowed.value = false
    pending = null
  }
  if (!session) return Promise.resolve(false)
  if (pending && !force) return pending
  if (loaded.value && !force) return Promise.resolve(allowed.value)
  const current = ++generation
  const isCurrent = () => current === generation && identity() === session
  loading.value = true
  pending = (async () => {
    for (let page = 1; ; page++) {
      const result = await keysAPI.list(page, 100, { status: 'active', sort_by: 'created_at', sort_order: 'desc' })
      if (!isCurrent()) return false
      const hasAccess = (result.items || []).some(allows)
      if (hasAccess || page >= result.pages || !result.items?.length) {
        allowed.value = hasAccess
        loaded.value = true
        return hasAccess
      }
    }
  })().catch(() => {
    if (isCurrent()) { loaded.value = false; allowed.value = false }
    return false
  }).finally(() => {
    if (isCurrent()) { loading.value = false; pending = null }
  })
  return pending
}

export function checkBatchImageAccess(force = false): Promise<boolean> {
  return load(force)
}

export function useBatchImageAccess() {
  // Shared navigation survives route changes. Scope cached permissions to the
  // signed-in identity and ignore responses from a retired session/request.
  watch(identity, () => { void load() }, { immediate: true, flush: 'sync' })
  return {
    canUseBatchImage: computed(() => Boolean(identity()) && identity() === owner && allowed.value),
    batchImageAccessLoaded: computed(() => identity() === owner && loaded.value),
    batchImageAccessLoading: computed(() => identity() === owner && loading.value),
    refreshBatchImageAccess: load,
  }
}
