import { apiRequest, extractList } from '../transport'
import { getAPIBaseURL } from '../url'
import type { AuthUser, NotifyEmailEntry, UserAuthProvider } from '../contracts/auth'

export interface TotpStatus {
  enabled: boolean
  feature_enabled: boolean
  enabled_at?: string | null
}

export interface TotpVerificationMethod {
  method: 'email' | 'password'
}

export interface TotpSetupResponse {
  secret: string
  qr_code_url: string
  setup_token: string
}

export interface PasskeyCredentialSummary {
  id: number
  name: string
  created_at: string
  last_used_at?: string
  backup: boolean
}

export interface UserPersonalAPIKey {
  id: string
  user_id: number
  name: string
  description: string
  key_prefix: string
  scopes: string[]
  allowed_ips: string[]
  enabled: boolean
  expires_at?: string | null
  last_used_at?: string | null
  last_used_ip?: string
  created_at: string
  updated_at: string
}

export interface ListPersonalAPIKeysResponse {
  items: UserPersonalAPIKey[]
  allowed_scopes: string[]
}

export interface CreatePersonalAPIKeyResponse {
  key: UserPersonalAPIKey
  plaintext_key: string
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

function creationOptionsFromJSON(value: Record<string, unknown>): PublicKeyCredentialCreationOptions {
  const options = { ...value } as Record<string, unknown>
  options.challenge = base64URLToBuffer(String(options.challenge))
  const user = { ...(options.user as Record<string, unknown>) }
  user.id = base64URLToBuffer(String(user.id))
  options.user = user
  if (Array.isArray(options.excludeCredentials)) {
    options.excludeCredentials = options.excludeCredentials.map((d) => ({
      ...(d as Record<string, unknown>),
      id: base64URLToBuffer(String((d as Record<string, unknown>).id)),
    }))
  }
  return options as unknown as PublicKeyCredentialCreationOptions
}

function serializeRegistrationCredential(credential: PublicKeyCredential): Record<string, unknown> {
  const response = credential.response as AuthenticatorAttestationResponse
  return {
    id: credential.id,
    rawId: bufferToBase64URL(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      attestationObject: bufferToBase64URL(response.attestationObject),
      clientDataJSON: bufferToBase64URL(response.clientDataJSON),
      transports: typeof response.getTransports === 'function' ? response.getTransports() : [],
    },
  }
}

export const profileDomain = {
  getProfile(signal?: AbortSignal): Promise<AuthUser> {
    return apiRequest<AuthUser>('/user/profile', { signal })
  },
  updateProfile(payload: {
    username?: string
    avatar_url?: string | null
    balance_notify_enabled?: boolean
    balance_notify_threshold?: number | null
    balance_notify_extra_emails?: NotifyEmailEntry[]
  }): Promise<AuthUser> {
    return apiRequest<AuthUser>('/user', { method: 'PUT', body: payload })
  },
  changePassword(oldPassword: string, newPassword: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>('/user/password', {
      method: 'PUT',
      body: { old_password: oldPassword, new_password: newPassword },
    })
  },
  sendNotifyEmailCode(email: string): Promise<void> {
    return apiRequest<void>('/user/notify-email/send-code', { method: 'POST', body: { email } })
  },
  verifyNotifyEmail(email: string, code: string): Promise<void> {
    return apiRequest<void>('/user/notify-email/verify', { method: 'POST', body: { email, code } })
  },
  removeNotifyEmail(email: string): Promise<void> {
    return apiRequest<void>('/user/notify-email', { method: 'DELETE', body: { email } })
  },
  toggleNotifyEmail(email: string, disabled: boolean): Promise<AuthUser> {
    return apiRequest<AuthUser>('/user/notify-email/toggle', { method: 'PUT', body: { email, disabled } })
  },
  sendEmailBindingCode(email: string): Promise<void> {
    return apiRequest<void>('/user/account-bindings/email/send-code', { method: 'POST', body: { email } })
  },
  bindEmailIdentity(payload: { email: string; verify_code: string; password: string }): Promise<AuthUser> {
    return apiRequest<AuthUser>('/user/account-bindings/email', { method: 'POST', body: payload })
  },
  unbindAuthIdentity(provider: Exclude<UserAuthProvider, 'email'>): Promise<AuthUser> {
    return apiRequest<AuthUser>(`/user/account-bindings/${provider}`, { method: 'DELETE' })
  },
  async startOAuthBinding(provider: Exclude<UserAuthProvider, 'email'>, redirectTo = '/profile'): Promise<void> {
    await apiRequest('/auth/oauth/bind/prepare', { method: 'POST', body: {} }).catch(() => undefined)
    const base = getAPIBaseURL().replace(/\/+$/, '')
    const params = new URLSearchParams({ redirect: redirectTo, intent: 'bind_current_user' })
    if (provider === 'wechat') {
      const mode = typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent) ? 'mp' : 'open'
      params.set('mode', mode)
    }
    window.location.href = `${base}/auth/oauth/${provider}/bind/start?${params.toString()}`
  },
  // TOTP
  getTotpStatus(signal?: AbortSignal): Promise<TotpStatus> {
    return apiRequest<TotpStatus>('/user/totp/status', { signal })
  },
  getTotpVerificationMethod(signal?: AbortSignal): Promise<TotpVerificationMethod> {
    return apiRequest<TotpVerificationMethod>('/user/totp/verification-method', { signal })
  },
  sendTotpCode(): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>('/user/totp/send-code', { method: 'POST' })
  },
  initiateTotpSetup(payload?: { email_code?: string; password?: string }): Promise<TotpSetupResponse> {
    return apiRequest<TotpSetupResponse>('/user/totp/setup', { method: 'POST', body: payload || {} })
  },
  enableTotp(payload: { totp_code: string; setup_token: string }): Promise<{ enabled: boolean }> {
    return apiRequest<{ enabled: boolean }>('/user/totp/enable', { method: 'POST', body: payload })
  },
  disableTotp(payload: { email_code?: string; password?: string }): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>('/user/totp/disable', { method: 'POST', body: payload })
  },
  // Passkeys
  isPasskeySupported(): boolean {
    return typeof window !== 'undefined' && Boolean(window.PublicKeyCredential && navigator.credentials)
  },
  async listPasskeys(signal?: AbortSignal): Promise<PasskeyCredentialSummary[]> {
    return extractList<PasskeyCredentialSummary>(await apiRequest<unknown>('/user/passkeys', { signal }))
  },
  async registerPasskey(name: string, password: string): Promise<PasskeyCredentialSummary> {
    if (!this.isPasskeySupported()) throw new Error('Passkeys are not supported by this browser')
    const begin = await apiRequest<{ session_token: string; options: { publicKey: Record<string, unknown> } }>(
      '/user/passkeys/register/begin',
      { method: 'POST', body: { password } },
    )
    const credential = await navigator.credentials.create({
      publicKey: creationOptionsFromJSON(begin.options.publicKey),
    })
    if (!(credential instanceof PublicKeyCredential)) throw new Error('Passkey creation was cancelled')
    return apiRequest<PasskeyCredentialSummary>('/user/passkeys/register/finish', {
      method: 'POST',
      body: {
        session_token: begin.session_token,
        name,
        credential: serializeRegistrationCredential(credential),
      },
    })
  },
  renamePasskey(id: number, name: string): Promise<void> {
    return apiRequest<void>(`/user/passkeys/${id}`, { method: 'PATCH', body: { name } })
  },
  removePasskey(id: number, password: string): Promise<void> {
    return apiRequest<void>(`/user/passkeys/${id}`, { method: 'DELETE', body: { password } })
  },
  // Personal API keys
  listPersonalKeys(signal?: AbortSignal): Promise<ListPersonalAPIKeysResponse> {
    return apiRequest<ListPersonalAPIKeysResponse>('/user/personal-keys', { signal })
  },
  createPersonalKey(payload: {
    name: string
    description?: string
    scopes: string[]
    allowed_ips?: string[]
    expires_at?: string | null
    password: string
  }): Promise<CreatePersonalAPIKeyResponse> {
    return apiRequest<CreatePersonalAPIKeyResponse>('/user/personal-keys', { method: 'POST', body: payload })
  },
  updatePersonalKey(
    id: string,
    payload: { name?: string; description?: string; enabled?: boolean },
  ): Promise<UserPersonalAPIKey> {
    return apiRequest<UserPersonalAPIKey>(`/user/personal-keys/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: payload,
    })
  },
  revokePersonalKey(id: string): Promise<{ revoked: boolean }> {
    return apiRequest<{ revoked: boolean }>(`/user/personal-keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },
}
