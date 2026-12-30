import { PlatformIcon } from './PlatformIcon'
import { platformMeta } from '@/lib/platforms'

export function PearlGroupBadge({
  name,
  platform,
  subscriptionType,
  rateMultiplier,
  userRateMultiplier,
  alwaysShowRate = false,
}: {
  name?: string | null
  platform?: string | null
  subscriptionType?: string | null
  rateMultiplier?: number | null
  userRateMultiplier?: number | null
  alwaysShowRate?: boolean
}) {
  const meta = platformMeta(platform)
  const effectiveRate = userRateMultiplier ?? rateMultiplier
  const hasCustomRate =
    userRateMultiplier != null &&
    rateMultiplier != null &&
    Math.abs(userRateMultiplier - rateMultiplier) > 1e-6
  const showRate =
    effectiveRate != null && (alwaysShowRate || Math.abs(effectiveRate - 1) > 1e-6)

  return (
    <span
      className={`pearl-group-badge${subscriptionType === 'subscription' ? ' is-subscription' : ''}`}
      data-platform={meta.key}
      title={name || undefined}
    >
      <span className="pearl-group-badge-icon" style={{ color: meta.color }}>
        <PlatformIcon platform={platform ?? undefined} size="xs" />
      </span>
      <span className="pearl-group-badge-name">{name || '—'}</span>
      {showRate ? (
        <span className="pearl-group-badge-rate">
          {hasCustomRate ? (
            <>
              <s>{rateMultiplier}x</s>
              <strong>{userRateMultiplier}x</strong>
            </>
          ) : (
            <>{effectiveRate}x</>
          )}
        </span>
      ) : null}
    </span>
  )
}
