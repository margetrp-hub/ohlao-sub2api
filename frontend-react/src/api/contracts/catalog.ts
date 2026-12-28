/**
 * Catalog DTOs — field-for-field mirror of Vue `frontend/src/api/modelPlaza.ts`
 * (+ pricing types from `frontend/src/api/channels.ts`).
 * Upstream: GET /api/v1/model-plaza (public; 404 when the plaza is disabled).
 * Last verified against Vue source: 2026-12-28.
 */
export interface PricingInterval {
  min_tokens: number
  max_tokens: number | null
  tier_label?: string
  input_price: number | null
  output_price: number | null
  cache_write_price: number | null
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  input_multiplier?: number | null
  output_multiplier?: number | null
  cache_write_multiplier?: number | null
  cache_read_multiplier?: number | null
  per_request_price: number | null
}

export interface SupportedModelPricing {
  billing_mode: string
  input_price: number | null
  output_price: number | null
  cache_write_price: number | null
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  reasoning_effort_multipliers?: Record<string, number> | null
  image_input_price: number | null
  image_output_price: number | null
  per_request_price: number | null
  intervals: PricingInterval[]
}

export interface PlazaOfficialPricing {
  input_price: number | null
  output_price: number | null
  cache_write_price: number | null
  cache_write_1h_price?: number | null
  cache_write_12h_price?: number | null
  cache_read_price: number | null
  intervals?: PricingInterval[]
}

export type PlazaLongContextBasis = 'whole_request' | 'marginal'

export interface PlazaTimePricingPeriod {
  start_time: string
  end_time: string
  multiplier: number
}

export interface PlazaTimePricing {
  timezone: string
  weekdays_only?: boolean
  periods: PlazaTimePricingPeriod[]
}

export interface PlazaModel {
  included_ultrafast_multiplier?: number
  name: string
  platform: string
  pricing: SupportedModelPricing | null
  official_pricing: PlazaOfficialPricing | null
  long_context_basis?: PlazaLongContextBasis
  time_pricing?: PlazaTimePricing
  reasoning_effort_multipliers_by_tier?: Record<string, Record<string, number>>
}

export interface ModelPlazaGroup {
  id: number
  name: string
  description: string
  platform: string
  subscription_type: string
  rate_multiplier: number
  user_rate_multiplier?: number
  peak_rate_enabled: boolean
  peak_start: string
  peak_end: string
  peak_rate_multiplier: number
  is_exclusive: boolean
  image_rate_independent: boolean
  image_rate_multiplier: number
  video_rate_independent: boolean
  video_rate_multiplier: number
  long_context_pricing_enabled: boolean
  models: PlazaModel[]
}

export interface ModelPlazaResponse {
  /** Admin-configured global pricing note (Markdown). */
  description: string
  groups: ModelPlazaGroup[]
}
