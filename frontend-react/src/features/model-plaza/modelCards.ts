/**
 * Model Plaza aggregation, tier resolution, and platform grouping —
 * 1:1 mirror of Vue components/modelPlaza/modelCards.ts + ui/pearl/components/overview/modelPlatforms.ts.
 */
import type { ModelPlazaGroup, ModelPlazaResponse, PlazaModel, PricingInterval } from '@/api/contracts/catalog'
import { BILLING_MODE_IMAGE, BILLING_MODE_TOKEN, BILLING_MODE_VIDEO, resolveIntervalPrices } from '@/lib/pricing'
import { platformMeta } from '@/lib/platforms'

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

export interface PlatformGroupBucket {
  key: string
  label: string
  color: string
  groups: ModelPlazaGroup[]
  modelCount: number
}

export interface PriceTier {
  label: string
  prices: Partial<PricingInterval> & {
    image_input_price?: number | null
    image_output_price?: number | null
  }
}

export interface PriceField {
  key: string
  label: string
  value: number | null | undefined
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

export function aggregateModelCards(groups: ModelPlazaGroup[]): ModelCard[] {
  const cards = new Map<string, ModelCard>()
  for (const group of groups) {
    for (const model of group.models ?? []) {
      let card = cards.get(model.name)
      if (!card) {
        card = { name: model.name, platforms: [], offers: [] }
        cards.set(model.name, card)
      }
      const platform = model.platform || group.platform
      if (!card.platforms.includes(platform)) card.platforms.push(platform)
      card.offers.push({
        key: `${group.id}:${platform}:${model.name}`,
        group,
        model,
        rate: modelRate(group, model),
      })
    }
  }
  for (const card of cards.values()) {
    card.platforms.sort()
    card.offers.sort(
      (a, b) => a.rate - b.rate || a.group.name.localeCompare(b.group.name) || a.group.id - b.group.id,
    )
  }
  return [...cards.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  )
}

const PLATFORM_PRIORITY: Readonly<Record<string, number>> = {
  openai: 1,
  anthropic: 2,
  gemini: 3,
  grok: 4,
  deepseek: 5,
  zhipu: 6,
  kimi: 7,
  qwen: 8,
  minimax: 9,
}

export function modelPlatformGroups(
  response: ModelPlazaResponse | null | undefined,
  query = '',
): PlatformGroupBucket[] {
  const platforms = new Map<string, PlatformGroupBucket>()
  const search = query.trim().toLowerCase()
  for (const group of response?.groups ?? []) {
    for (const model of group.models ?? []) {
      const platform = platformMeta(model.platform || group.platform)
      if (
        search &&
        ![model.name, group.name, platform.label].some((v) => v.toLowerCase().includes(search))
      ) {
        continue
      }
      let entry = platforms.get(platform.key)
      if (!entry) {
        entry = { key: platform.key, label: platform.label, color: platform.color, groups: [], modelCount: 0 }
        platforms.set(platform.key, entry)
      }
      let platformGroup = entry.groups.find((item) => item.id === group.id)
      if (!platformGroup) {
        platformGroup = { ...group, models: [] }
        entry.groups.push(platformGroup)
      }
      platformGroup.models.push(model)
    }
  }
  for (const entry of platforms.values()) {
    entry.modelCount = new Set(entry.groups.flatMap((g) => g.models.map((m) => m.name))).size
  }
  return [...platforms.values()].sort((a, b) => {
    const pa = PLATFORM_PRIORITY[a.key] ?? 99
    const pb = PLATFORM_PRIORITY[b.key] ?? 99
    return pa - pb || b.modelCount - a.modelCount || a.label.localeCompare(b.label)
  })
}

const NOISE_MODEL_RE =
  /(legal|preview|auto-review|thinking|embed|moderation|whisper|tts|asr|ocr|search|fetch|compact|tiered|image|video|nano-banana|build-0\.|-low$|-medium$|-high$|-1017$|-0813$|-0309$|202\d{5})/i

function previewModelScore(name: string): number {
  const lower = name.toLowerCase()
  let score = 0
  if (/(opus|pro|max|codex|prime|astra|sol|reasoning|r1)/.test(lower)) score += 34
  if (/(sonnet|fable|flash|mini|v4|k3|k2)/.test(lower)) score += 18
  if (/2024\d{4}|3-5-|3\.5-/.test(lower)) score -= 28
  if (NOISE_MODEL_RE.test(lower)) score -= 42
  const versionMatch = lower.match(/(?:gpt-|opus-|sonnet-|fable-|gemini-|grok-|deepseek-v|kimi-k|glm-)(\d+)(?:[.-](\d+))?/)
  if (versionMatch) {
    const major = Number(versionMatch[1])
    const minor = versionMatch[2] ? Number(versionMatch[2]) : 0
    score += Math.min(30, major * 4 + minor * 0.5)
  } else {
    const fallbackVer = lower.match(/(\d+(?:\.\d+)?)/)
    if (fallbackVer) score += Math.min(20, Number(fallbackVer[1]) * 3)
  }
  return score - lower.length * 0.25
}

export function previewModels(bucket: PlatformGroupBucket, limit = 2): string[] {
  const seen = new Set<string>()
  const unique: string[] = []
  for (const g of bucket.groups) {
    for (const m of g.models) {
      const key = m.name.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      unique.push(m.name)
    }
  }
  return unique
    .map((name, index) => ({ name, index, score: previewModelScore(name) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.name)
}

export function tierLabel(interval: PricingInterval): string {
  if (interval.tier_label) return interval.tier_label
  const tokenCount = (n: number) =>
    n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1_000 ? `${n / 1_000}K` : String(n)
  return interval.max_tokens == null
    ? `>${tokenCount(interval.min_tokens)}`
    : `≤${tokenCount(interval.max_tokens)}`
}

export function paidTiers(model: PlazaModel): PriceTier[] {
  if (!model.pricing) return []
  const intervals = [...(model.pricing.intervals ?? [])].sort((a, b) => a.min_tokens - b.min_tokens)
  if (isTokenModel(model) && intervals.length) {
    return intervals.map((interval) => ({
      label: tierLabel(interval),
      prices: { ...model.pricing, ...resolveIntervalPrices(interval, model.pricing!) },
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
  const intervals = [...(model.official_pricing.intervals ?? [])].sort(
    (a, b) => a.min_tokens - b.min_tokens,
  )
  return intervals.length
    ? intervals.map((interval) => ({
        label: tierLabel(interval),
        prices: resolveIntervalPrices(interval, model.official_pricing!),
      }))
    : [{ label: '', prices: model.official_pricing }]
}

export function priceFields(tier: PriceTier, token: boolean, summary = false): PriceField[] {
  const prices = tier.prices
  if (!token) {
    return [{ key: 'request', label: 'modelPlaza.table.paidPrice', value: prices.per_request_price }]
  }
  const fields: PriceField[] = [
    { key: 'input', label: 'modelPlaza.table.input', value: prices.input_price },
    { key: 'output', label: 'modelPlaza.table.output', value: prices.output_price },
  ]
  if (summary) return fields
  for (const [key, label] of [
    ['cache_write_price', 'modelPlaza.table.cacheWrite'],
    ['cache_write_1h_price', 'modelPlaza.cards.cacheWrite1h'],
    ['cache_write_12h_price', 'modelPlaza.cards.cacheWrite12h'],
    ['cache_read_price', 'modelPlaza.table.cacheRead'],
    ['image_input_price', 'modelPlaza.cards.imageInput'],
    ['image_output_price', 'modelPlaza.cards.imageOutput'],
  ] as const) {
    if (prices[key] != null) fields.push({ key, label, value: prices[key] })
  }
  return fields
}
