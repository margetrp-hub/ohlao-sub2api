/**
 * Key-usage DTO — gateway GET /v1/usage (Bearer = the user's API key, not the
 * login session). Fields as consumed by Vue `frontend/src/views/KeyUsageView.vue`;
 * the Vue view reads them untyped (any), so every field here is optional and
 * unknown fields pass through. Last verified against Vue source: 2026-12-28.
 */
export interface UsageTotals {
  requests?: number
  input_tokens?: number
  output_tokens?: number
  total_tokens?: number
  cache_creation_tokens?: number
  cache_read_tokens?: number
  actual_cost?: number
}

export interface KeyUsageDailyRow {
  date: string
  requests?: number
  input_tokens?: number
  output_tokens?: number
  cache_read_tokens?: number
  cache_creation_tokens?: number
  total_tokens?: number
  actual_cost?: number
  [key: string]: unknown
}

export interface KeyUsageModelRow {
  model: string
  requests?: number
  input_tokens?: number
  output_tokens?: number
  cache_creation_tokens?: number
  cache_read_tokens?: number
  total_tokens?: number
  actual_cost?: number
  [key: string]: unknown
}

export interface KeyUsageRateLimit {
  window: string
  used?: number
  limit?: number
  reset_at?: string | null
  [key: string]: unknown
}

export interface KeyUsageResponse {
  mode?: string
  isValid?: boolean
  status?: string
  planName?: string
  balance?: number | null
  remaining?: number | null
  expires_at?: string | null
  days_until_expiry?: number
  quota?: { used: number; limit: number; remaining: number } | null
  rate_limits?: KeyUsageRateLimit[]
  subscription?: {
    daily_usage_usd: number
    daily_limit_usd: number
    weekly_usage_usd: number
    weekly_limit_usd: number
    monthly_usage_usd: number
    monthly_limit_usd: number
    expires_at?: string | null
  } | null
  usage?: {
    today?: UsageTotals
    total?: UsageTotals
    rpm?: number
    tpm?: number
    average_duration_ms?: number
  }
  daily_usage?: KeyUsageDailyRow[]
  model_stats?: KeyUsageModelRow[]
  [key: string]: unknown
}
