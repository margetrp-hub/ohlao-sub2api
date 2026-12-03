import { computed, ref, watch } from 'vue'
import { subsiteApplicationAPI } from '@/api/subsiteApplication'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const loaded = ref(false)
const loading = ref(false)
const allowed = ref(false)
let owner = ''
let generation = 0
let pending: Promise<boolean> | null = null

const identity = () => {
  const auth = useAuthStore()
  const app = useAppStore()
  const uid = auth.user?.id
  const subsiteEnabled =
    app.cachedPublicSettings?.subsite_enabled ?? app.subsiteEnabled
  if (!uid || app.isSubsite || subsiteEnabled === false) return ''
  return `${uid}:${auth.user?.role ?? ''}`
}

export function setOwnedSubsiteAccess(owns: boolean): void {
  const session = identity()
  if (!session) return
  owner = session
  generation++
  allowed.value = owns
  loaded.value = true
  loading.value = false
  pending = null
}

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
  pending = subsiteApplicationAPI
    .getApplicationStatus()
    .then((res) => {
      if (!isCurrent()) return false
      const owns = Boolean(
        res?.owned_subsite && res.owned_subsite.status !== 'closed',
      )
      allowed.value = owns
      loaded.value = true
      return owns
    })
    .catch(() => {
      if (isCurrent()) {
        loaded.value = false
        allowed.value = false
      }
      return false
    })
    .finally(() => {
      if (isCurrent()) {
        loading.value = false
        pending = null
      }
    })
  return pending
}

export function useSubsiteWorkspaceAccess() {
  watch(
    identity,
    () => {
      void load()
    },
    { immediate: true, flush: 'sync' },
  )
  return {
    canUseSubsiteWorkspace: computed(
      () => Boolean(identity()) && identity() === owner && allowed.value,
    ),
    subsiteAccessLoaded: computed(
      () => identity() === owner && loaded.value,
    ),
    refreshSubsiteWorkspaceAccess: load,
    setOwnedSubsiteAccess,
  }
}
