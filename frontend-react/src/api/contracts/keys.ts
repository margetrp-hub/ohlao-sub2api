export interface ApiKeyGroupRef {
  id: number
  name: string
  platform?: string
  rate_multiplier?: number
  subscription_type?: string
  allow_messages_dispatch?: boolean
}

export interface ApiKey {
  id: number
  user_id?: number
  key: string
  name: string
  group_id?: number | null
  group?: ApiKeyGroupRef | null
  status: 'active' | 'inactive' | string
  ip_whitelist?: string[]
  ip_blacklist?: string[]
  quota?: number
  quota_used: number
  rate_limit_5h?: number
  rate_limit_1d?: number
  rate_limit_7d?: number
  usage_5h?: number
  usage_1d?: number
  usage_7d?: number
  expires_at?: string | null
  last_used_at?: string | null
  last_used_ip?: string | null
  current_concurrency?: number
  max_concurrency?: number
  sticky_mode?: string
  group_fallback_enabled?: boolean
  fallback_group_ids?: number[]
  created_at: string
  updated_at?: string
}

export interface ApiKeyPaginated {
  items: ApiKey[]
  total: number
  page: number
  page_size: number
  pages?: number
}

export interface CreateApiKeyRequest {
  name: string
  group_id?: number | null
  custom_key?: string
  ip_whitelist?: string[]
  ip_blacklist?: string[]
  quota?: number
  expires_in_days?: number
  rate_limit_5h?: number
  rate_limit_1d?: number
  rate_limit_7d?: number
  group_fallback_enabled?: boolean
  fallback_group_ids?: number[]
  max_concurrency?: number
  sticky_mode?: string
}

export interface UpdateApiKeyRequest {
  name?: string
  group_id?: number | null
  status?: 'active' | 'inactive'
  ip_whitelist?: string[]
  ip_blacklist?: string[]
  quota?: number
  expires_at?: string | null
  expires_in_days?: number | null
  rate_limit_5h?: number
  rate_limit_1d?: number
  rate_limit_7d?: number
  group_fallback_enabled?: boolean
  fallback_group_ids?: number[]
  max_concurrency?: number
  sticky_mode?: string
}

export interface BatchApiKeyUsageStats {
  api_key_id: number
  today_actual_cost: number
  total_actual_cost: number
}

export interface BatchApiKeysUsageResponse {
  stats: Record<string, BatchApiKeyUsageStats>
}

export interface ApiKeyDailyUsagePoint {
  date: string
  requests: number
  input_tokens: number
  output_tokens: number
  cache_read_tokens: number
  cache_write_tokens: number
  total_tokens: number
  cost: number
  actual_cost: number
}

export interface ApiKeyDailyUsageResponse {
  items: ApiKeyDailyUsagePoint[]
  days: number
  start_date: string
  end_date: string
}
