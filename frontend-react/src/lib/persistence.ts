/**
 * Safe, SSR/private-mode-tolerant browser storage helpers for user drafts,
 * view preferences, table page size, and Cmd+K recent jumps.
 * All keys use the `ohlao:pref:*` / `ohlao:draft:*` / `ohlao:cmd:*` namespaces
 * so they never collide with Pearl theme reset keys or Vue auth keys.
 */

export type StorageArea = 'local' | 'session'

const VALID_PAGE_SIZES = new Set([10, 20, 50, 100])
export const TABLE_PAGE_SIZE_KEY = 'ohlao:pref:table-page-size'

function resolveStorage(area: StorageArea): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return area === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

export function readStorageJson<T>(
  area: StorageArea,
  key: string,
  fallback: T,
  validate?: (raw: unknown) => raw is T,
): T {
  const store = resolveStorage(area)
  if (!store) return fallback
  try {
    const raw = store.getItem(key)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (validate) return validate(parsed) ? parsed : fallback
    return parsed as T
  } catch {
    return fallback
  }
}

export function writeStorageJson<T>(area: StorageArea, key: string, value: T): void {
  const store = resolveStorage(area)
  if (!store) return
  try {
    store.setItem(key, JSON.stringify(value))
  } catch {
    // ignore quota / private-mode storage errors
  }
}

export function removeStorageKey(area: StorageArea, key: string): void {
  const store = resolveStorage(area)
  if (!store) return
  try {
    store.removeItem(key)
  } catch {
    // ignore
  }
}

export function readStorageString(area: StorageArea, key: string, fallback = ''): string {
  const store = resolveStorage(area)
  if (!store) return fallback
  try {
    return store.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

export function writeStorageString(area: StorageArea, key: string, value: string): void {
  const store = resolveStorage(area)
  if (!store) return
  try {
    if (!value) store.removeItem(key)
    else store.setItem(key, value)
  } catch {
    // ignore
  }
}

export function readSavedPageSize(fallback = 20): number {
  const raw = readStorageString('local', TABLE_PAGE_SIZE_KEY, '')
  const parsed = Number(raw)
  return VALID_PAGE_SIZES.has(parsed) ? parsed : fallback
}

export function savePageSize(size: number): void {
  if (!VALID_PAGE_SIZES.has(size)) return
  writeStorageString('local', TABLE_PAGE_SIZE_KEY, String(size))
}
