/**
 * Auth domain — full login, register, 2FA, password reset, email verify, Passkey & OAuth flows.
 * Mirrors Vue `frontend/src/api/auth.ts` & `passkey.ts`.
 */
import type { AuthUser } from '../contracts/auth'
import type { PublicSettings } from '../contracts/publicSettings'
import { apiRequest } from '../transport'
import { getAPIBaseURL } from '../url'
import {
  AUTH_TOKEN_KEY,
  AUTH_USER_KEY,
  REFRESH_TOKEN_KEY,
  clearAuthSession,
  refreshAuthTokens,
} from '../tokenRefresh'

export interface AuthTokenBundle {
  access_token: string
  refresh_token?: string
  expires_in?: number
  token_type?: string
  user?: AuthUser
}

export interface TotpRequiredResponse {
  requires_2fa: true
  temp_token: string
  user_email_masked?: string
}

export type LoginResponse = AuthTokenBundle | TotpRequiredResponse

export type OAuthLoginProvider = 'github' | 'google' | 'linuxdo' | 'dingtalk' | 'wechat' | 'oidc'

export interface PendingOAuthResponse extends Partial<AuthTokenBundle> {
  auth_result?: string
  redirect?: string
  error?: string
  step?: string
  provider?: string
  email?: string
  resolved_email?: string
  invitation_required?: boolean
  existing_account_bindable?: boolean
  requires_2fa?: boolean
  temp_token?: string
  user_email_masked?: string
  adoption_required?: boolean
  suggested_display_name?: string
  suggested_avatar_url?: string
}

export function isTotp2FARequired(res: LoginResponse): res is TotpRequiredResponse {
  return 'requires_2fa' in res && res.requires_2fa === true
}

export function persistAuthBundle(bundle: Partial<AuthTokenBundle>): void {
  if (bundle.access_token) localStorage.setItem(AUTH_TOKEN_KEY, bundle.access_token)
  if (bundle.refresh_token) localStorage.setItem(REFRESH_TOKEN_KEY, bundle.refresh_token)
  if (bundle.expires_in) {
    localStorage.setItem('token_expires_at', String(Date.now() + bundle.expires_in * 1000))
  }
  if (bundle.user) localStorage.setItem(AUTH_USER_KEY, JSON.stringify(bundle.user))
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export function isAuthenticated(): boolean {
  return !!localStorage.getItem(AUTH_TOKEN_KEY)
}

export async function getPublicSettings(force = false): Promise<PublicSettings | null> {
  if (!force && typeof window !== 'undefined' && window.__APP_CONFIG__) {
    return window.__APP_CONFIG__
  }
  try {
    const data = await apiRequest<PublicSettings>('/settings/public', { anonymous: true })
    if (typeof window !== 'undefined') window.__APP_CONFIG__ = { ...data }
    return data
  } catch {
    return null
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  if (!isAuthenticated()) return null
  try {
    const data = await apiRequest<AuthUser>('/auth/me')
    if (data && typeof window !== 'undefined') {
      try {
        localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data))
      } catch {
        // ignore storage failures
      }
    }
    return data
  } catch {
    return null
  }
}

export async function login(payload: {
  email: string
  password: string
  turnstile_token?: string
}): Promise<LoginResponse> {
  const data = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
  if (!isTotp2FARequired(data)) {
    persistAuthBundle(data)
  }
  return data
}

export async function login2FA(payload: {
  temp_token: string
  totp_code: string
}): Promise<AuthTokenBundle> {
  const data = await apiRequest<AuthTokenBundle>('/auth/login/2fa', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
  persistAuthBundle(data)
  return data
}

export async function register(payload: {
  email: string
  password: string
  verify_code?: string
  invitation_code?: string
  promo_code?: string
  aff_code?: string
  turnstile_token?: string
}): Promise<AuthTokenBundle> {
  const data = await apiRequest<AuthTokenBundle>('/auth/register', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
  persistAuthBundle(data)
  return data
}

export function sendVerifyCode(payload: {
  email: string
  turnstile_token?: string
}): Promise<{ countdown?: number; message?: string }> {
  return apiRequest('/auth/send-verify-code', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function sendPendingOAuthVerifyCode(payload: {
  email: string
  turnstile_token?: string
}): Promise<{ countdown?: number; message?: string }> {
  return apiRequest('/auth/oauth/pending/send-verify-code', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function validatePromoCode(
  code: string,
): Promise<{ valid: boolean; bonus_amount?: number; message?: string }> {
  return apiRequest('/auth/validate-promo-code', {
    method: 'POST',
    body: { code },
    anonymous: true,
  })
}

export function validateInvitationCode(
  code: string,
): Promise<{ valid: boolean; error_code?: string }> {
  return apiRequest('/auth/validate-invitation-code', {
    method: 'POST',
    body: { code },
    anonymous: true,
  })
}

export function forgotPassword(payload: {
  email: string
  turnstile_token?: string
}): Promise<{ message: string }> {
  return apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function resetPassword(payload: {
  email: string
  token: string
  new_password: string
}): Promise<{ message: string }> {
  return apiRequest('/auth/reset-password', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function buildOAuthLoginStartURL(
  provider: OAuthLoginProvider,
  params: Record<string, string> = {},
): string {
  const base = getAPIBaseURL().replace(/\/+$/, '')
  const qs = new URLSearchParams(params).toString()
  return `${base}/auth/oauth/${provider}/start${qs ? `?${qs}` : ''}`
}

export function exchangePendingOAuth(decision?: {
  adopt_display_name?: boolean
  adopt_avatar?: boolean
}): Promise<PendingOAuthResponse> {
  return apiRequest<PendingOAuthResponse>('/auth/oauth/pending/exchange', {
    method: 'POST',
    body: decision || {},
    anonymous: true,
  })
}

export function completeProviderOAuthRegistration(
  provider: 'linuxdo' | 'oidc' | 'wechat' | 'dingtalk',
  payload: {
    invitation_code: string
    aff_code?: string
    adopt_display_name?: boolean
    adopt_avatar?: boolean
  },
): Promise<PendingOAuthResponse> {
  return apiRequest<PendingOAuthResponse>(`/auth/oauth/${provider}/complete-registration`, {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function bindExistingPendingOAuth(payload: {
  email: string
  password: string
  adopt_display_name?: boolean
  adopt_avatar?: boolean
}): Promise<PendingOAuthResponse> {
  return apiRequest<PendingOAuthResponse>('/auth/oauth/pending/bind-login', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

export function createPendingOAuthAccountWithEmail(payload: {
  email: string
  password: string
  verify_code?: string
  invitation_code?: string
  aff_code?: string
  adopt_display_name?: boolean
  adopt_avatar?: boolean
}): Promise<PendingOAuthResponse> {
  return apiRequest<PendingOAuthResponse>('/auth/oauth/pending/create-account', {
    method: 'POST',
    body: payload,
    anonymous: true,
  })
}

function base64URLToBuffer(value: string): ArrayBuffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  return bytes.buffer
}

function bufferToBase64URL(value: ArrayBuffer | null): string | null {
  if (value === null) return null
  const bytes = new Uint8Array(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export async function passkeyLogin(): Promise<AuthTokenBundle> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('Passkeys are not supported by this browser')
  }
  const begin = await apiRequest<{
    session_token: string
    options: { publicKey: Record<string, unknown> }
  }>('/auth/passkey/login/begin', { method: 'POST', anonymous: true })
  const pk = { ...begin.options.publicKey }
  pk.challenge = base64URLToBuffer(String(pk.challenge))
  if (Array.isArray(pk.allowCredentials)) {
    pk.allowCredentials = pk.allowCredentials.map((d) => ({
      ...(d as Record<string, unknown>),
      id: base64URLToBuffer(String((d as Record<string, unknown>).id)),
    }))
  }
  const cred = await navigator.credentials.get({
    publicKey: pk as unknown as PublicKeyCredentialRequestOptions,
  })
  if (!(cred instanceof PublicKeyCredential)) throw new Error('Passkey sign-in was cancelled')
  const resp = cred.response as AuthenticatorAssertionResponse
  const data = await apiRequest<AuthTokenBundle>('/auth/passkey/login/finish', {
    method: 'POST',
    anonymous: true,
    body: {
      session_token: begin.session_token,
      credential: {
        id: cred.id,
        rawId: bufferToBase64URL(cred.rawId),
        type: cred.type,
        authenticatorAttachment: cred.authenticatorAttachment,
        clientExtensionResults: cred.getClientExtensionResults(),
        response: {
          authenticatorData: bufferToBase64URL(resp.authenticatorData),
          clientDataJSON: bufferToBase64URL(resp.clientDataJSON),
          signature: bufferToBase64URL(resp.signature),
          userHandle: bufferToBase64URL(resp.userHandle),
        },
      },
    },
  })
  persistAuthBundle(data)
  return data
}

export async function refreshAccessToken(): Promise<string | null> {
  try {
    const bundle = await refreshAuthTokens()
    return bundle?.access_token || null
  } catch {
    return null
  }
}

export async function logout(): Promise<void> {
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  try {
    if (refreshToken) {
      await apiRequest('/auth/logout', { method: 'POST', body: { refresh_token: refreshToken } })
    }
  } finally {
    clearAuthSession()
  }
}

export const authDomain = {
  getStoredUser,
  isAuthenticated,
  getPublicSettings,
  getCurrentUser,
  login,
  login2FA,
  register,
  sendVerifyCode,
  sendPendingOAuthVerifyCode,
  validatePromoCode,
  validateInvitationCode,
  forgotPassword,
  resetPassword,
  buildOAuthLoginStartURL,
  exchangePendingOAuth,
  completeProviderOAuthRegistration,
  bindExistingPendingOAuth,
  createPendingOAuthAccountWithEmail,
  passkeyLogin,
  persistAuthBundle,
  refreshAccessToken,
  logout,
}
