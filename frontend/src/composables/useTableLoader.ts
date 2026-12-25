import { ref, reactive, onUnmounted, toRaw } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import type { BasePaginationResponse, FetchOptions } from '@/types'
import { getPersistedPageSize, setPersistedPageSize } from './usePersistedPageSize'

interface PaginationState {
  page: number
  page_size: number
  total: number
  pages: number
}

interface SnapshotEntry<T = unknown> {
  value: T
  expiresAt: number
}

const MAX_SESSION_SNAPSHOTS = 40
const DEFAULT_SNAPSHOT_TTL_MS = 5 * 60_000
const sessionSnapshots = new Map<string, SnapshotEntry>()

function getSessionToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const token = window.localStorage.getItem('auth_token')
    return token && token.trim().length > 0 ? token : null
  } catch {
    return null
  }
}

export function readSessionSnapshot<T>(
  key: string,
  scope: string = '',
  ttlMs: number = DEFAULT_SNAPSHOT_TTL_MS
): T | null {
  const token = getSessionToken()
  if (!token) return null
  const compositeKey = `${token}::${key}::${scope}`
  const entry = sessionSnapshots.get(compositeKey)
  if (!entry) return null
  if (entry.expiresAt <= Date.now() || ttlMs <= 0) {
    sessionSnapshots.delete(compositeKey)
    return null
  }
  return entry.value as T
}

export function writeSessionSnapshot<T>(
  key: string,
  value: T,
  scope: string = '',
  ttlMs: number = DEFAULT_SNAPSHOT_TTL_MS
): void {
  const token = getSessionToken()
  if (!token || ttlMs <= 0) return
  const compositeKey = `${token}::${key}::${scope}`
  if (sessionSnapshots.has(compositeKey)) {
    sessionSnapshots.delete(compositeKey)
  } else if (sessionSnapshots.size >= MAX_SESSION_SNAPSHOTS) {
    const oldestKey = sessionSnapshots.keys().next().value
    if (oldestKey !== undefined) sessionSnapshots.delete(oldestKey)
  }
  sessionSnapshots.set(compositeKey, {
    value,
    expiresAt: Date.now() + ttlMs
  })
}

export function clearSessionSnapshots(): void {
  sessionSnapshots.clear()
}

interface TableLoaderOptions<T, P> {
  fetchFn: (page: number, pageSize: number, params: P, options?: FetchOptions) => Promise<BasePaginationResponse<T>>
  initialParams?: P
  pageSize?: number
  debounceMs?: number
  clearOnScopeChange?: boolean
  staleWhileRevalidate?: boolean
  cacheKey?: string
}

/** Shared pagination, search debounce and request cancellation. */
export function useTableLoader<T, P extends Record<string, any>>(options: TableLoaderOptions<T, P>) {
  const { fetchFn, initialParams, pageSize, debounceMs = 300, cacheKey } = options
  const items = ref<T[]>([])
  const loading = ref(false)
  const ready = ref(false)
  const failed = ref(false)
  const params = reactive<P>({ ...(initialParams || {}) } as P)
  const pagination = reactive<PaginationState>({
    page: 1,
    page_size: pageSize ?? getPersistedPageSize(),
    total: 0,
    pages: 0
  })
  let abortController: AbortController | null = null
  const currentScopeKey = () => JSON.stringify([pagination.page, pagination.page_size, toRaw(params)])
  let requestScope = ''
  let committedScope = ''

  if (cacheKey) {
    const initScope = currentScopeKey()
    const cached = readSessionSnapshot<{ items: T[]; total: number; pages: number }>(cacheKey, initScope)
    if (cached) {
      items.value = cached.items
      pagination.total = cached.total
      pagination.pages = cached.pages
      ready.value = true
      requestScope = initScope
      committedScope = initScope
    }
  }

  const isAbortError = (error: any) =>
    error?.name === 'AbortError' || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError'

  const invalidateScope = () => {
    if (!options.clearOnScopeChange && !options.staleWhileRevalidate) return false
    const scope = currentScopeKey()
    if (requestScope === scope) return false
    requestScope = scope
    abortController?.abort()
    abortController = null
    if (cacheKey) {
      const cached = readSessionSnapshot<{ items: T[]; total: number; pages: number }>(cacheKey, scope)
      if (cached) {
        items.value = cached.items
        pagination.total = cached.total
        pagination.pages = cached.pages
        ready.value = true
        committedScope = scope
        failed.value = false
        loading.value = true
        return true
      }
    }
    if (options.staleWhileRevalidate) {
      failed.value = false
      loading.value = true
      return true
    }
    items.value = []
    pagination.total = 0
    pagination.pages = 0
    ready.value = false
    failed.value = false
    loading.value = true
    return true
  }
  const load = async () => {
    invalidateScope()
    abortController?.abort()
    const currentController = new AbortController()
    abortController = currentController
    const scope = currentScopeKey()
    const query = toRaw(params) as P
    loading.value = true
    failed.value = false
    try {
      const response = await fetchFn(pagination.page, pagination.page_size, query, {
        signal: currentController.signal
      })
      if (currentController.signal.aborted) return false
      const nextItems = response.items || []
      const nextTotal = response.total || 0
      const nextPages = response.pages || 0
      items.value = nextItems
      pagination.total = nextTotal
      pagination.pages = nextPages
      ready.value = true
      committedScope = scope
      if (cacheKey) {
        writeSessionSnapshot(cacheKey, { items: nextItems, total: nextTotal, pages: nextPages }, scope)
      }
      return true
    } catch (error) {
      if (!currentController.signal.aborted && !isAbortError(error)) {
        if (options.staleWhileRevalidate && committedScope !== scope) {
          items.value = []
          pagination.total = 0
          pagination.pages = 0
          ready.value = false
        }
        failed.value = true
        console.error('Table load error:', error)
      }
      return false
    } finally {
      if (abortController === currentController) loading.value = false
    }
  }

  const reload = () => {
    pagination.page = 1
    return load()
  }
  const debouncedReload = useDebounceFn(reload, debounceMs)
  const handlePageChange = (page: number) => {
    const validPage = Math.max(1, Math.min(page, pagination.pages || 1))
    pagination.page = validPage
    load()
  }
  const handlePageSizeChange = (size: number) => {
    pagination.page_size = size
    pagination.page = 1
    setPersistedPageSize(size)
    load()
  }
  onUnmounted(() => { abortController?.abort() })

  return {
    items, loading, ready, failed, params, pagination,
    invalidateScope, load, reload, debouncedReload, handlePageChange, handlePageSizeChange
  }
}
