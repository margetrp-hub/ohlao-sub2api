import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Award, Check, Crown, Gem, Medal, RefreshCw, Shield, Sparkles } from 'lucide-react'
import { UiGlowBorder } from '@ai-design-system/react/effects'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlHint } from '@/components/PearlHint'
import { useAppStore } from '@/stores/app'
import { membershipDomain, type MembershipTier } from '@/api/domains/membership'

const TIER_ICONS = [Award, Medal, Shield, Crown, Gem, Sparkles] as const

function formatDollars(value: number): string {
  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
}

function formatMoney2(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function PearlMembershipSummary({
  userId,
  identity,
  accountFacts,
}: {
  userId?: number
  identity?: ReactNode
  accountFacts?: ReactNode
}) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const text = (zh: string, en: string) => (isZh ? zh : en)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const gameEnabled = useAppStore((s) => s.publicSettings?.game_enabled !== false)

  const query = useQuery({
    queryKey: ['user', 'membership', userId ?? 0],
    enabled: Boolean(userId && userId > 0),
    queryFn: ({ signal }) => membershipDomain.getMembership(signal),
    staleTime: 60_000,
    retry: false,
  })

  const member = query.data ?? null
  const loading = query.isFetching
  const failed = query.isError

  const isDedicatedTrack = (member?.tiers?.length ?? 0) === 1
  const isSubsiteOwnerTrack = Boolean(member?.tier?.name?.includes('站长'))
  const showCheckinLink = !isSubsiteOwnerTrack && (!isSubsite || gameEnabled)

  const dedicatedTrackHint = (() => {
    const tier = member?.tier
    if (!tier) return ''
    if (tier.name.includes('站长')) {
      return (tier.discount ?? 1) < 1
        ? text(
            `分站站长专属拿货折扣率 ×${(tier.discount ?? 1).toFixed(2)}，站内消耗与分润均按此底价结算。`,
            `Subsite owner dedicated cost rate ×${(tier.discount ?? 1).toFixed(2)}; personal API keys and spread profit settle at this base rate.`,
          )
        : text(
            '分站站长专属费率轨道，不叠加 C 端消费阶梯与充值阶梯赠金。',
            'Subsite owner dedicated track; C2C membership tiers and recharge bonus tiers do not apply.',
          )
    }
    if (tier.name.includes('团队')) {
      return text(
        `企业团队专属共享折扣 ×${(tier.discount ?? 1).toFixed(2)}，已替代个人阶梯成长体系。`,
        `Enterprise team shared discount ×${(tier.discount ?? 1).toFixed(2)} replaces individual membership tiers.`,
      )
    }
    return text(
      '当前账户按所在站点定价与费率规则独立结算。',
      "Your account is billed according to this site's pricing rules.",
    )
  })()

  const CurrentIcon =
    member != null
      ? TIER_ICONS[Math.max(0, Math.min(TIER_ICONS.length - 1, member.tier.level ?? 0))]
      : Award

  return (
    <UiGlowBorder
      className="member-card-glow"
      data-level={member?.tier.level}
      frame="flush"
      intensity="standard"
      trigger="hover"
      color="var(--member-accent, #f1cb72)"
      duration={8}
    >
      <section
        className="pearl-member-card"
        data-testid="profile-overview-hero"
        data-level={member?.tier.level}
        aria-busy={loading || !userId}
      >
      <header className="pmc-header">
        <div className="pmc-identity">{identity}</div>
        <div className="pmc-membership">
          {member ? (
            <span className="pmc-badge" data-testid="membership-badge">
              <CurrentIcon size={17} aria-hidden="true" />
              <span>{member.tier.name}</span>
              {!isDedicatedTrack ? <small>V{member.tier.level + 1}</small> : null}
            </span>
          ) : (
            <span className="pmc-badge pmc-muted">
              {failed
                ? text('等级暂不可用', 'Membership unavailable')
                : text('读取会员信息', 'Loading membership')}
            </span>
          )}
          <button
            type="button"
            className="pmc-refresh"
            disabled={loading || !userId}
            aria-label={text('刷新会员信息', 'Refresh membership')}
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={15} className={loading ? 'pmc-spin' : undefined} />
          </button>
        </div>
      </header>

      {failed ? (
        <div className="pmc-error" role="alert">
          <span>{text('消费信息读取失败', 'Could not load consumption')}</span>
          {member ? <span> · {text('保留上次结果', 'Showing previous result')}</span> : null}
          <button type="button" onClick={() => void query.refetch()}>
            {text('重试', 'Retry')}
          </button>
        </div>
      ) : null}

      <div className="pmc-facts">
        <div className="pmc-consumption">
          <span className="pmc-label">
            {text('累计消费', 'Total consumption')}
            {member && !member.history_complete ? (
              <PearlHint
                align="left"
                label={text('累计消费统计说明', 'Total consumption note')}
                text={`${text(
                  '按现存记录及后续实际扣费累计；已清理的历史尚未计入。记录起于 ',
                  'Retained history plus subsequent charges; deleted history is not included. Records from ',
                )}${new Date(member.history_from).toLocaleDateString()}`}
              />
            ) : null}
          </span>
          {member ? (
            <strong data-testid="membership-total">{formatMoney2(member.total_consumption)}</strong>
          ) : (
            <span className="pmc-placeholder" aria-hidden="true">
              —
            </span>
          )}
        </div>

        <div className="pmc-next">
          <span className="pmc-label">
            {isDedicatedTrack
              ? text('计费轨道', 'Billing track')
              : member?.next_tier
                ? text('距下一等级', 'To next level')
                : member
                  ? text('会员成长', 'Membership')
                  : text('距下一等级', 'To next level')}
          </span>
          {isDedicatedTrack ? (
            <strong>{text('专属费率轨道', 'Dedicated rate track')}</strong>
          ) : member?.next_tier ? (
            <strong>{formatMoney2(member.remaining)}</strong>
          ) : member ? (
            <strong>{text('已达最高等级', 'Highest level reached')}</strong>
          ) : (
            <span className="pmc-placeholder">—</span>
          )}
        </div>

        <div className="pmc-account-facts">{accountFacts}</div>
      </div>

      {member ? (
        <>
          <div className="pmc-discount-row">
            <p className="pmc-discount-pill" data-testid="membership-discount">
              {text('消费折扣', 'Usage discount')}{' '}
              <strong>×{(member.tier.discount ?? 1).toFixed(2)}</strong>
            </p>
            {showCheckinLink ? (
              <PlaneLink
                to="/activities/checkin"
                className="pmc-checkin-link"
                data-testid="membership-checkin-link"
              >
                {text('前往积分签到 →', 'Daily Check-in & Points →')}
              </PlaneLink>
            ) : null}
          </div>

          {isDedicatedTrack ? (
            <div className="pmc-dedicated-note" data-testid="membership-dedicated-track">
              {dedicatedTrackHint}
            </div>
          ) : (
            <>
              <div
                className="pmc-progress"
                role="progressbar"
                aria-label={text('当前等级成长进度', 'Progress to next level')}
                aria-valuenow={Math.round(member.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span style={{ width: `${Math.max(0, Math.min(100, member.progress * 100))}%` }} />
              </div>
              <div className="pmc-progress-labels">
                <span>{member.tier.name}</span>
                <span>
                  {member.next_tier
                    ? `${member.next_tier.name} · ${formatDollars(member.next_tier.threshold)}`
                    : member.tier.name}
                </span>
              </div>
              <ol className="pmc-tier-track" aria-label={text('会员等级', 'Membership tiers')}>
                {member.tiers.map((tier: MembershipTier) => {
                  const Icon =
                    TIER_ICONS[Math.max(0, Math.min(TIER_ICONS.length - 1, tier.level ?? 0))]
                  const isCurrent = tier.level === member.tier.level
                  const isReached = tier.level <= member.tier.level
                  return (
                    <li
                      key={tier.level}
                      data-current={isCurrent ? 'true' : 'false'}
                      data-reached={isReached ? 'true' : 'false'}
                      aria-current={isCurrent ? 'step' : undefined}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>
                        {tier.name}
                        <small>{formatDollars(tier.threshold)}</small>
                      </span>
                      {tier.level < member.tier.level ? (
                        <span className="pmc-tier-check" aria-hidden="true">
                          <Check size={10} strokeWidth={2.6} />
                        </span>
                      ) : tier.level === member.tier.level ? (
                        <span className="pmc-tier-now" aria-hidden="true" />
                      ) : null}
                    </li>
                  )
                })}
              </ol>
            </>
          )}
        </>
      ) : !failed ? (
        <div className="pmc-skeleton" aria-hidden="true" />
      ) : null}
      </section>
    </UiGlowBorder>
  )
}
