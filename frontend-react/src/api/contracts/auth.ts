/**
 * Auth DTOs (batch 0 skeleton). Endpoints verified in Vue source:
 * POST /auth/refresh (api/tokenRefresh.ts), POST /auth/logout (api/auth.ts),
 * GET /settings/public (api/auth.ts). Login/register land in batch 4.
 */
export interface NotifyEmailEntry {
  email: string
  verified: boolean
  disabled?: boolean
}

export type UserAuthProvider = 'email' | 'linuxdo' | 'wechat' | 'dingtalk' | 'oidc'

export interface UserAuthBinding {
  provider: UserAuthProvider
  bound: boolean
  identifier?: string
  display_name?: string
}

export interface AuthUser {
  id: number
  email?: string
  username?: string
  role?: string
  balance?: number | null
  frozen_balance?: number | null
  concurrency?: number
  rpm_limit?: number | null
  avatar_url?: string
  has_password?: boolean
  auth_providers?: UserAuthBinding[]
  balance_notify_enabled?: boolean
  balance_notify_threshold?: number | null
  balance_notify_extra_emails?: NotifyEmailEntry[]
  created_at?: string
  [key: string]: unknown
}

export interface RefreshTokenResponse {
  access_token: string
  refresh_token: string
  expires_in: number
  token_type: string
}
