/**
 * transport.ts — the ONLY HTTP exit of the React frontend (plan §4.1).
 *
 * Semantics ported from Vue `frontend/src/api/client.ts` (axios -> fetch):
 * - base URL from api/url.ts (default /api/v1, VITE_API_BASE_URL override)
 * - Authorization: Bearer <auth_token>, Accept-Language = current locale,
 *   GET requests carry ?timezone=, admin/user UI marker headers
 * - { code, message, data } envelope: code===0 unwraps data, otherwise a
 *   normalized ApiError { status, code, message, reason, metadata,
 *   response: { status, data: { ..., detail } } } (Vue-compatible shape)
 * - 401: single-flight refresh via tokenRefresh.ts + one retry; auth
 *   endpoints and quota upstream failures never refresh; session-change
 *   protection; refresh failure clears the session and goes to /login
 *   (preserving ?redirect=, plan §4.2)
 * - special codes: ops-disabled 404, admin-compliance 423, Retry-After
 * - 30s timeout, credentials: 'include' (Vue withCredentials: true),
 *   caller AbortSignal honoured and never misreported as a network error
 *
 * features/ and components/ must NOT import this module — only api/domains/*
 * (enforced by scripts/check-boundaries.mjs).
 */
import { getLocale } from '@/i18n'
import {
  ADMIN_UI_REQUEST_HEADER,
  USER_UI_REQUEST_HEADER,
  shouldMarkAdminUIRequest,
  shouldMarkUserUIRequest,
} from './adminUIRequest'
import {
  AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  REFRESH_TOKEN_KEY,
  TokenRefreshError,
  clearAuthSession,
  refreshAuthTokens,
} from './tokenRefresh'
import { buildApiUrl, buildGatewayUrl } from './url'

export interface ApiError {
  status: number
  code: number | string
  message: string
  reason?: string
  metadata?: unknown
  error?: unknown
  retry_after_seconds?: number
  url?: string
  response?: {
    status: number
    data: {
      code?: number | string
      reason?: string
      error?: unknown
      message: string
      detail: string
      metadata?: unknown
    }
  }
}

export function isApiError(err: unknown): err is ApiError {
  return typeof err === 'object' && err !== null && 'status' in err && 'message' in err
}

export interface TransportOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** JSON body (serialized here) or a pre-built BodyInit via rawBody. */
  body?: unknown
  /** Raw BodyInit (e.g. FormData). Skips JSON serialization and Content-Type header. */
  rawBody?: BodyInit
  params?: Record<
    string,
    string | number | boolean | readonly (string | number | boolean)[] | undefined | null
  >
  headers?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
  /** Skip the stored auth_token (public endpoints that must stay anonymous). */
  anonymous?: boolean
}

const DEFAULT_TIMEOUT_MS = 30_000

function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return 'UTC'
  }
}

function parseRetryAfterSeconds(headers: Headers): number | undefined {
  const raw = headers.get('retry-after')
  if (!raw || !/^\d+$/.test(raw.trim())) return undefined
  return Number(raw.trim())
}

function abortError(): Error {
  const err = new Error('The operation was aborted')
  err.name = 'AbortError'
  return err
}

async function rawFetch(
  url: string,
  options: TransportOptions,
  bearer: string | null,
): Promise<Response> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {
    ...(options.rawBody ? {} : { 'Content-Type': 'application/json' }),
    'Accept-Language': getLocale(),
    ...options.headers,
  }
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  if (shouldMarkAdminUIRequest(url)) headers[ADMIN_UI_REQUEST_HEADER] = '1'
  if (shouldMarkUserUIRequest(url)) headers[USER_UI_REQUEST_HEADER] = '1'

  let fullUrl = url
  const params = new URLSearchParams()
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v === undefined || v === null) continue
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item !== undefined && item !== null && item !== '') params.append(k, String(item))
        }
      } else {
        params.set(k, String(v))
      }
    }
  }
  if (method === 'GET' && !params.has('timezone')) params.set('timezone', getUserTimezone())
  const qs = params.toString()
  if (qs) fullUrl += (fullUrl.includes('?') ? '&' : '?') + qs

  const controller = new AbortController()
  const timer = window.setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  )
  const onCallerAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) {
      window.clearTimeout(timer)
      throw abortError()
    }
    options.signal.addEventListener('abort', onCallerAbort, { once: true })
  }
  try {
    return await fetch(fullUrl, {
      method,
      credentials: 'include',
      headers,
      body:
        options.rawBody !== undefined
          ? options.rawBody
          : options.body === undefined
            ? undefined
            : JSON.stringify(options.body),
      signal: controller.signal,
    })
  } catch (err) {
    if (options.signal?.aborted) throw abortError()
    if (err instanceof Error && err.name === 'AbortError') {
      // Timeout (caller did not abort): normalized network-style error.
      throw {
        status: 0,
        code: 'ERR_TIMEOUT',
        message: 'Network error. Please check your connection.',
      } satisfies ApiError
    }
    throw {
      status: 0,
      code: 'ERR_NETWORK',
      message: 'Network error. Please check your connection.',
    } satisfies ApiError
  } finally {
    window.clearTimeout(timer)
    options.signal?.removeEventListener('abort', onCallerAbort)
  }
}

interface Envelope {
  code?: number | string
  message?: string
  detail?: string
  reason?: string
  metadata?: unknown
  error?: unknown
  data?: unknown
}

function redirectToLogin(): void {
  if (window.location.pathname.includes('/login')) return
  const redirect = window.location.pathname + window.location.search
  window.location.href = `/login?redirect=${encodeURIComponent(redirect)}`
}

async function handle401(
  path: string,
  options: TransportOptions,
  sentBearer: string | null,
  apiData: Envelope,
  retryAfter: number | undefined,
  retried: boolean,
): Promise<never> {
  const quotaAuthFailure =
    apiData.reason === 'OPENAI_QUOTA_UPSTREAM_ERROR' ||
    apiData.reason === 'OPENAI_QUOTA_RESET_UPSTREAM_ERROR'
  const isAuthEndpoint =
    path.includes('/auth/login') || path.includes('/auth/register') || path.includes('/auth/refresh')

  if (!quotaAuthFailure && !retried && !isAuthEndpoint) {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
    if (refreshToken) {
      const refreshSessionUser = localStorage.getItem(AUTH_USER_KEY)
      try {
        const tokens = await refreshAuthTokens({ failedAccessToken: sentBearer })
        return request(path, options, tokens.access_token, true)
      } catch (refreshError) {
        const sessionChanged =
          localStorage.getItem(REFRESH_TOKEN_KEY) !== refreshToken ||
          localStorage.getItem(AUTH_USER_KEY) !== refreshSessionUser
        if (sessionChanged) {
          throw {
            status: 401,
            code: 'AUTH_SESSION_CHANGED',
            message: 'Authentication session changed while refreshing.',
          } satisfies ApiError
        }
        if (refreshError instanceof TokenRefreshError) {
          const s = refreshError.status
          if (s === 0 || s === 429 || s >= 500) {
            throw {
              status: s,
              code: 'TOKEN_REFRESH_UNAVAILABLE',
              message: refreshError.message,
            } satisfies ApiError
          }
        }
        clearAuthSession()
        sessionStorage.setItem('auth_expired', '1')
        redirectToLogin()
        throw {
          status: 401,
          code: 'TOKEN_REFRESH_FAILED',
          message: 'Session expired. Please log in again.',
        } satisfies ApiError
      }
    }
  }

  // No refresh token / auth endpoint / already retried: clear + login,
  // exactly as the Vue interceptor does.
  const hasToken = !!localStorage.getItem(AUTH_TOKEN_KEY)
  clearAuthSession()
  if ((hasToken || sentBearer) && !isAuthEndpoint) {
    sessionStorage.setItem('auth_expired', '1')
  }
  if (!isAuthEndpoint) redirectToLogin()
  const errMsg = apiData.message || apiData.detail || 'Unauthorized'
  throw {
    status: 401,
    code: apiData.code ?? 401,
    reason: apiData.reason,
    error: apiData.error,
    message: errMsg,
    metadata: apiData.metadata,
    retry_after_seconds: retryAfter,
    response: {
      status: 401,
      data: {
        code: apiData.code,
        reason: apiData.reason,
        error: apiData.error,
        message: errMsg,
        detail: apiData.detail || errMsg,
        metadata: apiData.metadata,
      },
    },
  } satisfies ApiError
}

async function request<T>(
  path: string,
  options: TransportOptions,
  bearerOverride?: string,
  retried = false,
): Promise<T> {
  const bearer = options.anonymous
    ? null
    : (bearerOverride ?? localStorage.getItem(AUTH_TOKEN_KEY))
  const url = buildApiUrl(path)
  const response = await rawFetch(url, options, bearer)
  const payload = (await response.json().catch(() => null)) as Envelope | null
  const apiData: Envelope = payload && typeof payload === 'object' ? payload : {}

  if (response.ok) {
    if (payload && typeof payload === 'object' && 'code' in payload) {
      if (payload.code === 0) return payload.data as T
      const errMsg = payload.message || 'Unknown error'
      throw {
        status: response.status,
        code: payload.code as number,
        message: errMsg,
        reason: payload.reason,
        metadata: payload.metadata,
        response: {
          status: response.status,
          data: {
            code: payload.code,
            message: errMsg,
            detail: errMsg,
            reason: payload.reason,
            metadata: payload.metadata,
          },
        },
      } satisfies ApiError
    }
    return payload as T
  }

  const { status } = response
  if (status === 404 && apiData.message === 'Ops monitoring is disabled') {
    try {
      localStorage.setItem('ops_monitoring_enabled_cached', 'false')
      window.dispatchEvent(new CustomEvent('ops-monitoring-disabled'))
    } catch {
      // ignore
    }
    if (window.location.pathname.startsWith('/admin/ops')) {
      window.location.href = '/admin/settings'
    }
    throw {
      status,
      code: 'OPS_DISABLED',
      message: apiData.message || 'Ops monitoring is disabled',
      url: path,
    } satisfies ApiError
  }

  if (status === 423 && apiData.code === 'ADMIN_COMPLIANCE_ACK_REQUIRED') {
    try {
      window.dispatchEvent(
        new CustomEvent('admin-compliance-required', { detail: apiData.metadata || {} }),
      )
    } catch {
      // ignore
    }
    throw {
      status,
      code: apiData.code,
      message: apiData.message || 'Admin compliance acknowledgement required',
      metadata: apiData.metadata,
    } satisfies ApiError
  }

  if (status === 401) {
    return handle401(path, options, bearer, apiData, parseRetryAfterSeconds(response.headers), retried)
  }

  const errMsg = apiData.message || apiData.detail || `Request failed (${status})`
  throw {
    status,
    code: apiData.code ?? status,
    reason: apiData.reason,
    error: apiData.error,
    message: errMsg,
    metadata: apiData.metadata,
    retry_after_seconds: parseRetryAfterSeconds(response.headers),
    response: {
      status,
      data: {
        code: apiData.code,
        reason: apiData.reason,
        error: apiData.error,
        message: errMsg,
        detail: apiData.detail || errMsg,
        metadata: apiData.metadata,
      },
    },
  } satisfies ApiError
}

/** Domain-facing entry: api/domains/* call this; pages never do. */
export function apiRequest<T>(path: string, options: TransportOptions = {}): Promise<T> {
  return request<T>(path, options)
}

/**
 * Gateway request (outside /api/v1, e.g. GET /v1/usage with a user API key).
 * No envelope unwrapping and no session refresh — mirrors the Vue KeyUsage
 * bare-fetch behaviour, but kept inside the single HTTP exit.
 */
export async function gatewayRequest<T>(
  path: string,
  options: TransportOptions & { bearer: string },
): Promise<T> {
  const url = buildGatewayUrl(path)
  const response = await rawFetch(url, { ...options, anonymous: true }, options.bearer)
  const payload = (await response.json().catch(() => null)) as
    | (T & { error?: { message?: string }; message?: string })
    | null
  if (!response.ok) {
    const errMsg =
      payload?.error?.message || payload?.message || `Request failed (${response.status})`
    throw {
      status: response.status,
      code: response.status,
      message: errMsg,
      retry_after_seconds: parseRetryAfterSeconds(response.headers),
    } satisfies ApiError
  }
  return payload as T
}

/** Authenticated API request returning raw Blob (CSV exports, ticket attachments). */
export async function apiBlobRequest(
  path: string,
  options: TransportOptions = {},
): Promise<Blob> {
  const bearer = options.anonymous ? null : localStorage.getItem(AUTH_TOKEN_KEY)
  const url = buildApiUrl(path)
  const response = await rawFetch(url, options, bearer)
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as Envelope | null
    const errMsg = payload?.message || payload?.detail || `Request failed (${response.status})`
    throw {
      status: response.status,
      code: payload?.code ?? response.status,
      message: errMsg,
      retry_after_seconds: parseRetryAfterSeconds(response.headers),
    } satisfies ApiError
  }
  return response.blob()
}

/**
 * Defensively normalizes list payloads whether the backend returns a bare array,
 * a paginated `{ items: [...] }` wrapper, or an empty object/null.
 */
export function extractList<T>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[]
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    if (Array.isArray(obj.items)) return obj.items as T[]
    if (Array.isArray(obj.list)) return obj.list as T[]
    if (Array.isArray(obj.groups)) return obj.groups as T[]
    if (Array.isArray(obj.data)) return obj.data as T[]
  }
  return []
}

/** Gateway request returning raw Blob (batch-image ZIP / item binary). */
export async function gatewayBlobRequest(
  path: string,
  options: TransportOptions & { bearer: string },
): Promise<Blob> {
  const url = buildGatewayUrl(path)
  const response = await rawFetch(url, { ...options, anonymous: true }, options.bearer)
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { message?: string }; message?: string }
      | null
    const errMsg =
      payload?.error?.message || payload?.message || `Request failed (${response.status})`
    throw {
      status: response.status,
      code: response.status,
      message: errMsg,
      retry_after_seconds: parseRetryAfterSeconds(response.headers),
    } satisfies ApiError
  }
  return response.blob()
}
