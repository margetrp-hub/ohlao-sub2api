export interface GroupRecentRateChange {
  previous_rate: number
  current_rate: number
  delta: number
  direction: 'up' | 'down' | string
  changed_at?: string
}

export interface UserAvailableGroup {
  id: number
  name: string
  platform: string
  subscription_type: string
  rate_multiplier: number
  image_rate_independent?: boolean
  image_rate_multiplier?: number
  video_rate_independent?: boolean
  video_rate_multiplier?: number
  peak_rate_enabled: boolean
  peak_start: string
  peak_end: string
  peak_rate_multiplier: number
  is_exclusive: boolean
  is_self_operated?: boolean
  self_operated_funding_mode?: 'balance_only' | 'bonus_only' | ''
  recent_rate_change?: GroupRecentRateChange | null
  is_new?: boolean
  launched_at?: string | null
  launch_rate?: number | null
}

export interface UserPricingInterval {
  min_tokens: number
  max_tokens: number | null
  tier_label?: string
  input_price: number | null
  output_price: number | null
  cache_write_price: number | null
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  per_request_price: number | null
}

export interface UserSupportedModelPricing {
  billing_mode: string
  input_price: number | null
  output_price: number | null
  cache_write_price: number | null
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  image_input_price: number | null
  image_output_price: number | null
  per_request_price: number | null
  intervals: UserPricingInterval[]
}

export interface UserSupportedModel {
  name: string
  platform: string
  pricing: UserSupportedModelPricing | null
}

export interface UserChannelPlatformSection {
  platform: string
  groups: UserAvailableGroup[]
  supported_models: UserSupportedModel[]
}

export interface UserAvailableChannel {
  name: string
  description: string
  platforms: UserChannelPlatformSection[]
}

export interface UserGroupItem {
  id: number
  name: string
  platform: string
  description?: string
  rate_multiplier?: number
  user_rate_multiplier?: number | null
  subscription_type?: string
  allow_messages_dispatch?: boolean
  is_activity_group?: boolean
  is_activity?: boolean
  is_self_operated?: boolean
  self_operated_funding_mode?: string
  is_new?: boolean
  recent_rate_change?: GroupRecentRateChange | null
  peak_rate_enabled?: boolean
  peak_start?: string
  peak_end?: string
  peak_rate_multiplier?: number
  image_rate_independent?: boolean
  image_rate_multiplier?: number
  video_rate_independent?: boolean
  video_rate_multiplier?: number
}
