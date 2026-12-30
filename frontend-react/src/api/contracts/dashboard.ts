export interface PlatformDashboardStats {
  platform: string
  total_requests: number
  total_tokens: number
  total_actual_cost: number
  today_requests: number
  today_tokens: number
  today_actual_cost: number
}

export interface UserDashboardStats {
  total_api_keys: number
  active_api_keys: number
  total_requests: number
  total_input_tokens: number
  total_output_tokens: number
  total_cache_creation_tokens: number
  total_cache_read_tokens: number
  total_tokens: number
  total_cost: number
  total_actual_cost: number
  today_requests: number
  today_input_tokens: number
  today_output_tokens: number
  today_cache_creation_tokens: number
  today_cache_read_tokens: number
  today_tokens: number
  today_cost: number
  today_actual_cost: number
  average_duration_ms: number
  rpm: number
  tpm: number
  by_platform?: PlatformDashboardStats[]
}

export interface PlatformQuotaItem {
  platform: string
  daily_limit_usd?: number | null
  daily_used_usd?: number
  monthly_limit_usd?: number | null
  monthly_used_usd?: number
  weekly_limit_usd?: number | null
  weekly_used_usd?: number
  total_limit_usd?: number | null
  total_used_usd?: number
}

export interface PlatformQuotasResponse {
  platform_quotas?: PlatformQuotaItem[]
}

export interface SubsiteBonusWalletView {
  subsite_id: number
  site_name?: string
  balance: number
}

export interface SubsiteBonusLedgerItem {
  id: number
  subsite_id: number
  action: string
  amount: number
  balance_before: number
  balance_after: number
  remark?: string
  created_at: string
}

export interface SubsiteBonusLedgerPage {
  items: SubsiteBonusLedgerItem[]
  total: number
  page: number
  page_size: number
}
