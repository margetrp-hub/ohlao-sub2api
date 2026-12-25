import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { getActivePinia } from 'pinia'
import {
  getPublicTelemetryOverview,
  type PublicTelemetryOverview,
} from '@/api/publicTelemetry'
import { useAppStore } from '@/stores/app'

const POLL_INTERVAL_MS = 60_000
const MIN_REFRESH_GAP_MS = 12_000

function isSubsiteTelemetryDisabled(): boolean {
  if (typeof window !== 'undefined') {
    const injected = (window as unknown as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__
    if (injected?.is_subsite) return true
  }
  const activePinia = getActivePinia()
  if (activePinia) {
    const appStore = useAppStore()
    if (appStore.isSubsite || appStore.cachedPublicSettings?.is_subsite) return true
  }
  return false
}

const overview = ref<PublicTelemetryOverview | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
const lastFetchedAt = ref(0)

let subscriberCount = 0
let pollTimer: ReturnType<typeof setInterval> | null = null
let inFlight: Promise<PublicTelemetryOverview | null> | null = null
let visibilityAttached = false

async function fetchOverview(force = false): Promise<PublicTelemetryOverview | null> {
  if (isSubsiteTelemetryDisabled()) {
    return null
  }
  const now = Date.now()
  if (!force && overview.value && now - lastFetchedAt.value < MIN_REFRESH_GAP_MS) {
    return overview.value
  }
  if (inFlight) {
    return inFlight
  }
  loading.value = !overview.value
  inFlight = getPublicTelemetryOverview()
    .then((data) => {
      overview.value = data
      error.value = null
      lastFetchedAt.value = Date.now()
      return data
    })
    .catch((err: unknown) => {
      error.value = err instanceof Error ? err.message : 'telemetry_fetch_failed'
      return overview.value
    })
    .finally(() => {
      loading.value = false
      inFlight = null
    })
  return inFlight
}

function handleVisibilityChange() {
  if (typeof document !== 'undefined' && document.visibilityState === 'visible' && subscriberCount > 0) {
    void fetchOverview(false)
  }
}

function startSharedPolling() {
  subscriberCount++
  if (subscriberCount === 1) {
    void fetchOverview(false)
    pollTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void fetchOverview(false)
      }
    }, POLL_INTERVAL_MS)
    if (typeof document !== 'undefined' && !visibilityAttached) {
      document.addEventListener('visibilitychange', handleVisibilityChange)
      visibilityAttached = true
    }
  }
}

function stopSharedPolling() {
  subscriberCount = Math.max(0, subscriberCount - 1)
  if (subscriberCount === 0) {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (typeof document !== 'undefined' && visibilityAttached) {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      visibilityAttached = false
    }
  }
}

export function usePublicTelemetryHealth() {
  onMounted(() => {
    startSharedPolling()
  })
  onBeforeUnmount(() => {
    stopSharedPolling()
  })

  const healthState = computed<'healthy' | 'degraded' | 'outage'>(() => {
    return overview.value?.health_state ?? 'healthy'
  })

  return {
    overview,
    loading,
    error,
    lastFetchedAt,
    healthState,
    refresh: (force = true) => fetchOverview(force),
  }
}
