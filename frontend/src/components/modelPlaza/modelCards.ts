import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { UserPricingInterval } from '@/api/channels'
import { BILLING_MODE_IMAGE, BILLING_MODE_TOKEN, BILLING_MODE_VIDEO } from '@/constants/channel'
import { resolveIntervalPrices } from '@/utils/pricing'

export interface ModelOffer {
  key: string
  group: ModelPlazaGroup
  model: PlazaModel
  rate: number
}

export interface ModelCard {
  name: string
  platforms: string[]
  offers: ModelOffer[]
}

export function groupRate(group: ModelPlazaGroup): number {
  return group.user_rate_multiplier ?? group.rate_multiplier
}

export function isTokenModel(model: PlazaModel): boolean {
  return !model.pricing?.billing_mode || model.pricing.billing_mode === BILLING_MODE_TOKEN
}

export function hasIndependentImageRate(group: ModelPlazaGroup, model: PlazaModel): boolean {
  return model.pricing?.billing_mode === BILLING_MODE_IMAGE && group.image_rate_independent === true
}

export function hasIndependentVideoRate(group: ModelPlazaGroup, model: PlazaModel): boolean {
  return model.pricing?.billing_mode === BILLING_MODE_VIDEO && group.video_rate_independent === true
}

export function modelRate(group: ModelPlazaGroup, model: PlazaModel): number {
  if (hasIndependentVideoRate(group, model)) return Math.max(0, group.video_rate_multiplier ?? 1)
  return hasIndependentImageRate(group, model) ? (group.image_rate_multiplier ?? 1) : groupRate(group)
}

/** Group only identical requested model names; every offer retains its own billing data. */
export function aggregateModelCards(groups: ModelPlazaGroup[]): ModelCard[] {
  const cards = new Map<string, ModelCard>()
  for (const group of groups) {
    for (const model of group.models) {
      let card = cards.get(model.name)
      if (!card) {
        card = { name: model.name, platforms: [], offers: [] }
        cards.set(model.name, card)
      }
      const platform = model.platform || group.platform
      if (!card.platforms.includes(platform)) card.platforms.push(platform)
      card.offers.push({ key: `${group.id}:${platform}:${model.name}`, group, model, rate: modelRate(group, model) })
    }
  }
  for (const card of cards.values()) {
    card.platforms.sort()
    card.offers.sort((a, b) => a.rate - b.rate || a.group.name.localeCompare(b.group.name) || a.group.id - b.group.id)
  }
  return [...cards.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

export interface PriceTier {
  label: string
  prices: Partial<UserPricingInterval> & { image_input_price?: number | null; image_output_price?: number | null }
}

export function tierLabel(interval: UserPricingInterval): string {
  if (interval.tier_label) return interval.tier_label
  const tokenCount = (n: number) => n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1_000 ? `${n / 1_000}K` : String(n)
  return interval.max_tokens == null ? `>${tokenCount(interval.min_tokens)}` : `≤${tokenCount(interval.max_tokens)}`
}

/** API intervals already reflect each group's long-context switch. Resolve relative tier prices here. */
export function paidTiers(model: PlazaModel): PriceTier[] {
  if (!model.pricing) return []
  const intervals = [...(model.pricing.intervals ?? [])].sort((a, b) => a.min_tokens - b.min_tokens)
  if (isTokenModel(model) && intervals.length) {
    return intervals.map((interval) => ({
      label: tierLabel(interval),
      prices: { ...model.pricing, ...resolveIntervalPrices(interval, model.pricing!) }
    }))
  }
  const requestTiers = intervals.filter((interval) => interval.per_request_price != null)
  if (!isTokenModel(model) && requestTiers.length) {
    return requestTiers.map((interval) => ({ label: tierLabel(interval), prices: interval }))
  }
  return [{ label: '', prices: model.pricing }]
}

export function officialTiers(model: PlazaModel): PriceTier[] {
  if (!model.official_pricing) return []
  const intervals = [...(model.official_pricing.intervals ?? [])].sort((a, b) => a.min_tokens - b.min_tokens)
  return intervals.length
    ? intervals.map((interval) => ({ label: tierLabel(interval), prices: resolveIntervalPrices(interval, model.official_pricing!) }))
    : [{ label: '', prices: model.official_pricing }]
}

export interface PriceField {
  key: string
  label: string
  value: number | null | undefined
}

export function priceFields(tier: PriceTier, token: boolean, summary = false): PriceField[] {
  const prices = tier.prices
  if (!token) return [{ key: 'request', label: 'modelPlaza.table.paidPrice', value: prices.per_request_price }]
  const fields: PriceField[] = [
    { key: 'input', label: 'modelPlaza.table.input', value: prices.input_price },
    { key: 'output', label: 'modelPlaza.table.output', value: prices.output_price }
  ]
  if (summary) return fields
  for (const [key, label] of [
    ['cache_write_price', 'modelPlaza.table.cacheWrite'],
    ['cache_write_1h_price', 'modelPlaza.cards.cacheWrite1h'],
    ['cache_write_12h_price', 'modelPlaza.cards.cacheWrite12h'],
    ['cache_read_price', 'modelPlaza.table.cacheRead'],
    ['image_input_price', 'modelPlaza.cards.imageInput'],
    ['image_output_price', 'modelPlaza.cards.imageOutput']
  ] as const) {
    if (prices[key] != null) fields.push({ key, label, value: prices[key] })
  }
  return fields
}
