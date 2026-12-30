export interface UsageApiKeyRef {
  id: number
  name: string
}

export interface UsageGroupRef {
  id: number
  name: string
  platform?: string
}

export interface UsageLog {
  id: number
  user_id?: number
  api_key_id?: number
  group_id?: number | null
  request_id?: string | null
  client_request_id?: string | null
  session_id?: string | null
  message_id?: string | null
  model: string
  upstream_model?: string | null
  response_model?: string | null
  upstream_response_model?: string | null
  upstream_model_mismatch?: boolean | null
  model_mapping_chain?: string | null
  service_tier?: string | null
  reasoning_effort?: string | null
  upstream_reasoning_effort?: string | null
  inbound_endpoint?: string | null
  upstream_endpoint?: string | null
  ip_address?: string | null
  user_agent?: string | null
  stream?: boolean
  openai_ws_mode?: boolean
  request_type?: string | null
  native_compaction_v2?: boolean
  billing_mode?: string | null
  billing_type?: number | null
  image_count?: number | null
  image_size?: string | null
  image_input_size?: string | null
  image_output_size?: string | null
  image_size_source?: string | null
  image_size_breakdown?: Record<string, number> | null
  image_input_tokens?: number | null
  image_input_cost?: number | null
  image_output_tokens?: number | null
  image_output_cost?: number | null
  input_tokens: number
  output_tokens: number
  cache_creation_tokens: number
  cache_read_tokens: number
  cache_creation_5m_tokens?: number | null
  cache_creation_1h_tokens?: number | null
  cache_creation_30m_tokens?: number | null
  cache_creation_12h_tokens?: number | null
  cache_ttl_overridden?: boolean
  total_tokens?: number
  input_cost?: number | null
  output_cost?: number | null
  cache_creation_cost?: number | null
  cache_read_cost?: number | null
  rate_multiplier?: number | null
  membership_discount?: number | null
  membership_level?: number | null
  long_context_billing_applied?: boolean
  total_cost: number
  actual_cost: number
  first_token_ms?: number | null
  duration_ms?: number | null
  created_at: string
  api_key?: UsageApiKeyRef | null
  group?: UsageGroupRef | null
}

export interface UsagePaginated<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages?: number
}

export interface EndpointStat {
  endpoint: string
  requests: number
  input_tokens?: number
  output_tokens?: number
  total_tokens: number
  cost?: number
  actual_cost: number
}

export interface UsageStatsResponse {
  total_requests: number
  total_input_tokens: number
  total_output_tokens: number
  total_cache_creation_tokens?: number
  total_cache_read_tokens?: number
  total_cache_tokens: number
  total_tokens: number
  total_cost: number
  total_actual_cost: number
  average_duration_ms: number
  endpoints?: EndpointStat[]
}

export interface TrendDataPoint {
  date: string
  requests: number
  input_tokens: number
  output_tokens: number
  cache_creation_tokens?: number
  cache_read_tokens?: number
  cache_tokens?: number
  total_tokens: number
  cost: number
  actual_cost: number
}

export interface ModelStat {
  model: string
  requests: number
  input_tokens?: number
  output_tokens?: number
  total_tokens: number
  cost?: number
  actual_cost: number
}

export interface GroupStat {
  group_id: number
  group_name?: string
  requests: number
  total_tokens: number
  cost?: number
  actual_cost: number
}

export interface UsageDashboardSnapshotV2 {
  generated_at: string
  start_date: string
  end_date: string
  granularity: string
  trend?: TrendDataPoint[]
  models?: ModelStat[]
  groups?: GroupStat[]
}

export interface UsageQueryParams {
  page?: number
  page_size?: number
  api_key_id?: number | null
  request_id?: string | null
  model?: string | null
  group_id?: number | null
  start_date?: string
  end_date?: string
  start_time?: string
  end_time?: string
  request_type?: string | null
  stream?: boolean
  native_compaction_v2?: boolean | null
  billing_type?: number | null
  billing_mode?: string | null
  sort_by?: string
  sort_order?: 'asc' | 'desc'
  granularity?: 'day' | 'hour'
  include_trend?: boolean
  include_model_stats?: boolean
  include_group_stats?: boolean
  model_source?: 'requested'
}

export interface UserErrorRequest {
  id: number
  api_key_id?: number | null
  api_key_name?: string | null
  model?: string | null
  category?: string | null
  status_code?: number | null
  error_message?: string | null
  ip_address?: string | null
  duration_ms?: number | null
  created_at: string
}

export interface UserErrorRequestDetail extends UserErrorRequest {
  request_id?: string | null
  error_type?: string | null
  inbound_endpoint?: string | null
}

export interface UserErrorListParams {
  page?: number
  page_size?: number
  start_date?: string
  end_date?: string
  start_time?: string
  end_time?: string
  api_key_id?: number | null
  model?: string | null
  category?: string | null
  status_code?: number | null
  sort_by?: string
  sort_order?: 'asc' | 'desc'
}

export interface UserApiKeySummary {
  id: number
  name: string
  key?: string
  status?: string
  group_id?: number | null
}
