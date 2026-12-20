/**
 * Client-side IP / CIDR pattern parsing & validation matching backend ip.ValidateIPPatterns.
 */

export function parseIPList(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function isValidIPv4(ip: string): boolean {
  const parts = ip.split('.')
  if (parts.length !== 4) return false
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return false
    const num = Number(part)
    if (num < 0 || num > 255) return false
  }
  return true
}

function isValidIPv6(ip: string): boolean {
  if (!ip || ip.includes(':::')) return false
  const doubleColonParts = ip.split('::')
  if (doubleColonParts.length > 2) return false

  const parseGroups = (segment: string): { count: number; ok: boolean } => {
    if (!segment) return { count: 0, ok: true }
    const groups = segment.split(':')
    let count = 0
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i]
      if (i === groups.length - 1 && group.includes('.')) {
        if (!isValidIPv4(group)) return { count: 0, ok: false }
        count += 2
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return { count: 0, ok: false }
        count += 1
      }
    }
    return { count, ok: true }
  }

  if (doubleColonParts.length === 2) {
    const left = parseGroups(doubleColonParts[0])
    const right = parseGroups(doubleColonParts[1])
    if (!left.ok || !right.ok) return false
    // Compressed form must elide at least one 16-bit group (total < 8).
    return left.count + right.count < 8
  }

  const full = parseGroups(ip)
  return full.ok && full.count === 8
}

export function isValidIPPattern(raw: string): boolean {
  const pattern = raw.trim()
  if (!pattern) return false
  const slashIndex = pattern.indexOf('/')
  if (slashIndex === -1) {
    return isValidIPv4(pattern) || isValidIPv6(pattern)
  }
  // Reject multiple slashes
  if (pattern.indexOf('/', slashIndex + 1) !== -1) return false

  const host = pattern.slice(0, slashIndex)
  const prefixRaw = pattern.slice(slashIndex + 1)
  if (!/^(0|[1-9]\d{0,2})$/.test(prefixRaw)) return false
  const prefix = Number(prefixRaw)

  if (isValidIPv4(host)) {
    return prefix >= 0 && prefix <= 32
  }
  if (isValidIPv6(host)) {
    return prefix >= 0 && prefix <= 128
  }
  return false
}

export function findInvalidIPPatterns(entries: string[]): string[] {
  return entries.filter((entry) => !isValidIPPattern(entry))
}
