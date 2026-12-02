export function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean' || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  for (const [scale, unit] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (Math.abs(value) >= scale) return `${(value / scale).toLocaleString('en-US', { maximumFractionDigits: 2 })}${unit}`
  }
  return value.toLocaleString('en-US', { maximumFractionDigits: 0 })
}

export function money(value: unknown): string {
  const parsed = finiteNumber(value)
  return parsed === null ? '—' : `$${parsed.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`
}

// The API stores uncached input, cache creation, and cache read separately.
export function cacheHitRate(input: unknown, creation: unknown, read: unknown): number | null {
  const parts = [input, creation, read].map(finiteNumber)
  if (parts.some(value => value === null || value < 0)) return null
  const [inputTokens, creationTokens, readTokens] = parts as number[]
  const denominator = inputTokens + creationTokens + readTokens
  return denominator > 0 ? readTokens / denominator * 100 : null
}

export const cacheHitRateFormula = '缓存读取 ÷（未缓存输入 + 缓存创建 + 缓存读取）× 100%'

export function formatCacheHitRate(input: unknown, creation: unknown, read: unknown): string {
  const rate = cacheHitRate(input, creation, read)
  return rate === null ? '—' : `${rate.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`
}

export function cacheHitRateCalculation(input: unknown, creation: unknown, read: unknown): string {
  const exact = (value: unknown) => {
    const number = finiteNumber(value)
    return number === null || number < 0 ? '—' : number.toLocaleString('en-US', { maximumFractionDigits: 0 })
  }
  return `${exact(read)} ÷ (${exact(input)} + ${exact(creation)} + ${exact(read)}) × 100%`
}
