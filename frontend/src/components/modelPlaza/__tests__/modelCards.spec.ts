import { describe, expect, it } from 'vitest'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { UserSupportedModelPricing, UserPricingInterval } from '@/api/channels'
import { aggregateModelCards, modelRate, paidTiers, officialTiers, priceFields } from '../modelCards'

export function model(overrides: Partial<PlazaModel> = {}): PlazaModel {
  return {
    name: 'gpt-test', platform: 'openai', official_pricing: null,
    pricing: { billing_mode: 'token', input_price: 0.000002, output_price: 0.000008, cache_write_price: null, cache_read_price: 0.000001, image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] },
    ...overrides
  }
}

export function group(overrides: Partial<ModelPlazaGroup> = {}): ModelPlazaGroup {
  return { id: 1, name: 'Standard', description: '', platform: 'openai', subscription_type: 'standard', rate_multiplier: 0.2,
    peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false, image_rate_independent: false,
    image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1,
    long_context_pricing_enabled: true, models: [model()], ...overrides }
}

describe('model-first plaza pricing', () => {
  it('aggregates exact model names across platforms while retaining each group and pricing mode', () => {
    const token = model()
    const image = model({ platform: 'gemini', pricing: { ...token.pricing!, billing_mode: 'image', per_request_price: 0.4 } })
    const groups = [group({ models: [token] }), group({ id: 2, platform: 'gemini', user_rate_multiplier: 0.01, image_rate_independent: true, image_rate_multiplier: 0.5, models: [image] })]
    const cards = aggregateModelCards(groups)
    expect(cards).toHaveLength(1)
    expect(cards[0].platforms).toEqual(['gemini', 'openai'])
    expect(cards[0].offers.map((offer) => offer.rate)).toEqual([0.2, 0.5])
    expect(cards[0].offers[0].model).toBe(token)
    expect(cards[0].offers[1].model).toBe(image)
    expect(groups[1].user_rate_multiplier).toBe(0.01)
  })

  it('uses a personal zero rate and applies an independent image rate only to image billing', () => {
    const personal = group({ user_rate_multiplier: 0, image_rate_independent: true, image_rate_multiplier: 0.4 })
    expect(modelRate(personal, model())).toBe(0)
    expect(modelRate(personal, model({ pricing: { ...model().pricing!, billing_mode: 'per_request' } }))).toBe(0)
    expect(modelRate(personal, model({ pricing: { ...model().pricing!, billing_mode: 'image' } }))).toBe(0.4)
  })

  it('matches upstream video pricing without applying video overrides to token or image billing', () => {
    const video = model({ pricing: { ...model().pricing!, billing_mode: 'video' } })
    const independent = group({ user_rate_multiplier: 0.1, video_rate_independent: true, video_rate_multiplier: 0.4 })
    expect(modelRate(independent, video)).toBe(0.4)
    expect(modelRate(independent, model())).toBe(0.1)
    expect(modelRate(independent, model({ pricing: { ...model().pricing!, billing_mode: 'image' } }))).toBe(0.1)
    expect(modelRate({ ...independent, video_rate_independent: false }, video)).toBe(0.1)
    expect(modelRate({ ...independent, video_rate_multiplier: -0.4 }, video)).toBe(0)
  })

  it('does not collapse differently versioned model identifiers', () => {
    const cards = aggregateModelCards([group({ models: [model({ name: 'gpt-5.6' }), model({ name: 'gpt-5.6-2026-09-01' })] })])
    expect(cards).toHaveLength(2)
  })

  it('resolves absolute and multiplier token tiers without substituting official or other group prices', () => {
    const base = model().pricing!
    const pricing: UserSupportedModelPricing = { ...base, cache_write_price: 0.000004, cache_write_1h_price: 0.00001,
      intervals: [
        { min_tokens: 100_000, max_tokens: null, input_multiplier: 2, output_price: 0.00003, cache_write_multiplier: 2 } as UserPricingInterval,
        { min_tokens: 0, max_tokens: 100_000, input_price: 0.000003 } as UserPricingInterval
      ] }
    const tiers = paidTiers(model({ pricing }))
    expect(tiers.map((tier) => tier.label)).toEqual(['≤100K', '>100K'])
    expect(tiers[0].prices.input_price).toBe(0.000003)
    expect(tiers[1].prices).toMatchObject({ input_price: 0.000004, output_price: 0.00003, cache_write_price: 0.000008, cache_write_1h_price: 0.00002 })
    expect(pricing.intervals[0].input_price).toBeUndefined()
    expect(priceFields(tiers[1], true).find((field) => field.key === 'cache_write_1h_price')?.value).toBe(0.00002)
  })

  it('keeps image resolutions and missing prices, without turning an absent price into free', () => {
    const pricing = { ...model().pricing!, billing_mode: 'image' as const, per_request_price: 0.2, intervals: [
      { min_tokens: 0, max_tokens: null, tier_label: '1K', per_request_price: 0.2 },
      { min_tokens: 0, max_tokens: null, tier_label: '4K', per_request_price: 0.8 }
    ] as UserPricingInterval[] }
    expect(paidTiers(model({ pricing })).map((tier) => [tier.label, priceFields(tier, false)[0].value])).toEqual([['1K', 0.2], ['4K', 0.8]])
    expect(paidTiers(model({ pricing: null }))).toEqual([])
    expect(priceFields(paidTiers(model({ pricing: { ...model().pricing!, input_price: null } }))[0], true, true)[0].value).toBeNull()
  })

  it('keeps official tiers independent of a group with long-context billing disabled', () => {
    const value = model({ official_pricing: { input_price: 0.00001, output_price: 0.00004, cache_write_price: null, cache_read_price: null,
      intervals: [{ min_tokens: 0, max_tokens: 100_000, input_price: 0.00001 }, { min_tokens: 100_000, max_tokens: null, input_price: 0.00002 }] as UserPricingInterval[] } })
    expect(paidTiers(value)).toHaveLength(1)
    expect(officialTiers(value)).toHaveLength(2)
    expect(officialTiers(value)[1].prices.input_price).toBe(0.00002)
  })
})
