/**
 * Auth DTOs (batch 0 skeleton). Endpoints verified in Vue source:
 * POST /auth/refresh (api/tokenRefresh.ts), POST /auth/logout (api/auth.ts),
 * GET /settings/public (api/auth.ts). Login/register land in batch 4.
 */
export interface AuthUser {
  id: number
  email?: string
  username?: string
  role?: string
  [key: string]: unknown
}

export interface RefreshTokenResponse {
  access_token: string
  refresh_token: string
  expires_in: number
  token_type: string
}
