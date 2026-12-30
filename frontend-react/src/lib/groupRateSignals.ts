import type { GroupRecentRateChange } from '@/api/contracts/channels'

export function formatGroupRateValue(rate: number): string {
  if (!Number.isFinite(rate)) return '0'
  return Number(rate.toFixed(4)).toString()
}

export function formatGroupRateDelta(
  change: Pick<GroupRecentRateChange, 'direction' | 'delta'>,
): string {
  const arrow = change.direction === 'down' ? '↓' : '↑'
  return `${arrow} ${formatGroupRateValue(Math.abs(change.delta))}x`
}
