/**
 * Pricing formatters & tier interval resolution — 1:1 mirror of Vue frontend/src/utils/pricing.ts.
 */
import type { PricingInterval } from '@/api/contracts/catalog'

export const BILLING_MODE_TOKEN = 'token'
export const BILLING_MODE_IMAGE = 'image'
export const BILLING_MODE_VIDEO = 'video'
export const REASONING_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

export function formatScaled(value: number | null | undefined, scale: number, minFractionDigits = 0): string {
  if (value == null || !Number.isFinite(value)) return '-'
  let s = Number((value * scale).toPrecision(10)).toString()
  if (minFractionDigits > 0 && !s.includes('e')) {
    const dot = s.indexOf('.')
    const digits = dot === -1 ? 0 : s.length - dot - 1
    if (digits < minFractionDigits) {
      s = (dot === -1 ? `${s}.` : s) + '0'.repeat(minFractionDigits - digits)
    }
  }
  return `$${s}`
}

type TokenPrices = Pick<
  PricingInterval,
  'input_price' | 'output_price' | 'cache_write_price' | 'cache_write_1h_price' | 'cache_write_12h_price' | 'cache_read_price'
>

export function resolveIntervalPrices(iv: PricingInterval, base: TokenPrices): PricingInterval {
  const price = (
    absolute: number | null | undefined,
    multiplier: number | null | undefined,
    fallback: number | null | undefined,
  ) => absolute ?? (fallback == null ? null : fallback * (multiplier ?? 1))

  return {
    ...iv,
    input_price: price(iv.input_price, iv.input_multiplier, base.input_price),
    output_price: price(iv.output_price, iv.output_multiplier, base.output_price),
    cache_write_price: price(iv.cache_write_price, iv.cache_write_multiplier, base.cache_write_price),
    cache_write_1h_price:
      iv.cache_write_1h_price ?? iv.cache_write_price ?? price(null, iv.cache_write_multiplier, base.cache_write_1h_price),
    cache_write_12h_price:
      iv.cache_write_12h_price ??
      (base.cache_write_12h_price == null
        ? null
        : iv.cache_write_price ?? price(null, iv.cache_write_multiplier, base.cache_write_12h_price)),
    cache_read_price: price(iv.cache_read_price, iv.cache_read_multiplier, base.cache_read_price),
  }
}
