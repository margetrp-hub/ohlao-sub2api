import { computed, ref, watch } from 'vue'
import { subsiteApplicationAPI, type SubsiteApplicationStatusView } from '@/api/subsiteApplication'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const loaded = ref(false)
const loading = ref(false)
const allowed = ref(false)
const latestStatus = ref<SubsiteApplicationStatusView | null>(null)
let owner = ''
let generation = 0
let pending: Promise<boolean> | null = null
let pendingStatus: Promise<SubsiteApplicationStatusView | null> | null = null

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
  pendingStatus = null
}

function resetOwnerIfChanged(session: string) {
  if (owner !== session) {
    owner = session
    generation++
    loaded.value = false
    loading.value = false
    allowed.value = false
    latestStatus.value = null
    pending = null
    pendingStatus = null
  }
}

export function loadSubsiteApplicationStatus(force = false): Promise<SubsiteApplicationStatusView | null> {
  const session = identity()
  resetOwnerIfChanged(session)
  if (!session) return Promise.resolve(null)
  if (pendingStatus && !force) return pendingStatus
  if (loaded.value && latestStatus.value && !force) return Promise.resolve(latestStatus.value)
  const current = ++generation
  const isCurrent = () => current === generation && identity() === session
  loading.value = true
  pendingStatus = subsiteApplicationAPI
    .getApplicationStatus()
    .then((res) => {
      if (!isCurrent()) return null
      latestStatus.value = res
      const owns = Boolean(res?.owned_subsite && res.owned_subsite.status !== 'closed')
      allowed.value = owns
      loaded.value = true
      return res
    })
    .catch(() => {
      if (isCurrent()) {
        loaded.value = false
        allowed.value = false
      }
      return null
    })
    .finally(() => {
      if (isCurrent()) {
        loading.value = false
        pendingStatus = null
      }
    })
  return pendingStatus
}

function load(force = false): Promise<boolean> {
  const session = identity()
  resetOwnerIfChanged(session)
  if (!session) return Promise.resolve(false)
  if (pending && !force) return pending
  if (loaded.value && !force) return Promise.resolve(allowed.value)
  pending = loadSubsiteApplicationStatus(force)
    .then((res) => Boolean(res?.owned_subsite && res.owned_subsite.status !== 'closed'))
    .finally(() => {
      pending = null
    })
  return pending
}

export function checkSubsiteWorkspaceAccess(force = false): Promise<boolean> {
  return load(force)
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
    hasSubsiteTeamConflict: computed(
      () => Boolean(identity()) && identity() === owner && latestStatus.value?.ineligible_reason === 'team_conflict',
    ),
    subsiteAccessLoaded: computed(
      () => identity() === owner && loaded.value,
    ),
    refreshSubsiteWorkspaceAccess: load,
    setOwnedSubsiteAccess,
  }
}
