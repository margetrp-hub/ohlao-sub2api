/**
 * /subscriptions — 1:1 visual & interactive port of Vue
 * frontend/src/views/user/SubscriptionsView.vue + PearlSubscriptionQuota.vue.
 */
import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CreditCard, KeyRound, LoaderCircle, RefreshCw } from 'lucide-react'
import { UiPopconfirm, UiSkeleton, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { BillingHubTabs } from '@/components/WorkspaceHubTabs'
import { subscriptionsDomain } from '@/api/domains/subscriptions'
import type { PointsRedeemItem, UserSubscription } from '@/api/contracts/subscriptions'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { platformAccentColor, platformLabel } from '@/lib/platforms'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel } from '@/lib/peakRate'
import {
  formatDateTimeToMinute,
  getExpirationDateRelation,
  getRemainingDurationParts,
  isOneTimeDailyQuota,
  type RemainingDurationParts,
} from '@/lib/subscriptionQuota'

function formatMoney2(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(2)}` : '—'
}

function formatDurationParts(parts: RemainingDurationParts): string {
  if (parts.days > 0) return `${parts.days}d ${parts.hours}h`
  if (parts.hours > 0) return `${parts.hours}h ${parts.minutes}m`
  return `${parts.minutes}m`
}

function SubscriptionQuotaBar({
  label,
  used,
  limit,
  reset,
}: {
  label: string
  used?: number
  limit?: number | null
  reset?: string
}) {
  const ratio =
    typeof used === 'number' &&
    Number.isFinite(used) &&
    typeof limit === 'number' &&
    Number.isFinite(limit) &&
    limit > 0
      ? (used / limit) * 100
      : null
  const progress = ratio === null ? 0 : Math.min(100, Math.max(0, ratio))
  const tone =
    ratio === null ? 'unknown' : ratio >= 90 ? 'danger' : ratio >= 70 ? 'warning' : 'normal'

  return (
    <section className="subscription-quota" data-tone={tone}>
      <header>
        <span>{label}</span>
        <strong>{ratio === null ? '—' : `${Math.round(ratio)}%`}</strong>
      </header>
      <div className="subscription-quota-value">
        <strong>{formatMoney2(used)}</strong>
        <span>/ {formatMoney2(limit)}</span>
      </div>
      <div
        className="subscription-quota-track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(progress)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${formatMoney2(used)} / ${formatMoney2(limit)}`}
      >
        {Array.from({ length: 16 }, (_, i) => {
          const fill = Math.max(0, Math.min(100, ((progress / 100) * 16 - i) * 100))
          return (
            <i key={i}>
              <span style={{ width: `${fill}%` }} />
            </i>
          )
        })}
      </div>
      {reset ? <p>{reset}</p> : null}
    </section>
  )
}

export function SubscriptionsPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const serverUtcOffset = useAppStore((s) => s.serverUtcOffset)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const pointsSectionRef = useRef<HTMLElement | null>(null)
  const [redeemBusyId, setRedeemBusyId] = useState('')
  const [confirmRedeemId, setConfirmRedeemId] = useState('')

  const subsQuery = useQuery({
    queryKey: ['user', 'subscriptions'],
    queryFn: ({ signal }) => subscriptionsDomain.getMySubscriptions(signal),
    retry: false,
  })

  const catalogQuery = useQuery({
    queryKey: ['user', 'points-redeem-catalog'],
    queryFn: ({ signal }) => subscriptionsDomain.getPointsRedeemCatalog(signal),
    retry: false,
  })

  const subscriptions = Array.isArray(subsQuery.data) ? subsQuery.data : []
  const redeemCatalog = catalogQuery.data ?? null

  const passRedeemItems = useMemo(
    () =>
      redeemCatalog?.redeemEnabled
        ? (redeemCatalog.items ?? []).filter(
            (i) => i.kind === 'subscription_pass' && Number(i.group_id) > 0,
          )
        : [],
    [redeemCatalog],
  )
  const pointsPassGroupIds = useMemo(
    () => new Set(passRedeemItems.map((i) => Number(i.group_id))),
    [passRedeemItems],
  )
  const activeCount = useMemo(
    () => subscriptions.filter((s) => s.status === 'active').length,
    [subscriptions],
  )
  const unlimitedCount = useMemo(
    () =>
      subscriptions.filter(
        (s) =>
          s.group &&
          !s.group.daily_limit_usd &&
          !s.group.weekly_limit_usd &&
          !s.group.monthly_limit_usd,
      ).length,
    [subscriptions],
  )

  const tzLabel = serverTimezoneLabel(serverUtcOffset)

  const disabledReason = (item: PointsRedeemItem): string => {
    if (!redeemCatalog?.redeemAvailable) return isZh ? '暂不可兑换' : 'Unavailable'
    if ((redeemCatalog.redeemRemainingToday ?? 0) <= 0)
      return isZh ? '今日次数已用完' : 'Daily limit reached'
    if ((redeemCatalog.balance ?? 0) < item.cost_points)
      return isZh ? '积分不足' : 'Insufficient points'
    return ''
  }

  const handleRedeemPass = async (item: PointsRedeemItem) => {
    if (redeemBusyId) return
    setRedeemBusyId(item.id)
    try {
      const res = await subscriptionsDomain.redeemPointsItem(item.id)
      toast.notify({
        tone: 'success',
        title: isZh
          ? `兑换成功！已开通「${res.groupName || ''}」+${res.durationHours || 0} 小时`
          : `Redeemed ${res.groupName || ''} +${res.durationHours || 0}h`,
      })
      void refreshUser()
      void subsQuery.refetch()
      void catalogQuery.refetch()
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: (err as { message?: string })?.message || t('common.error'),
      })
    } finally {
      setRedeemBusyId('')
      setConfirmRedeemId('')
    }
  }

  const formatResetTime = (windowStart: string | null, hours: number): string => {
    if (!windowStart) return t('userSubscriptions.windowNotActive')
    const end = new Date(new Date(windowStart).getTime() + hours * 3_600_000)
    const parts = getRemainingDurationParts(end)
    return parts ? formatDurationParts(parts) : t('userSubscriptions.windowNotActive')
  }

  const formatDailyWindow = (sub: UserSubscription): string => {
    if (isOneTimeDailyQuota(sub) && sub.expires_at) {
      const parts = getRemainingDurationParts(sub.expires_at)
      if (!parts) return t('userSubscriptions.windowNotActive')
      return t('userSubscriptions.quotaEndsIn', { time: formatDurationParts(parts) })
    }
    return t('userSubscriptions.resetIn', {
      time: formatResetTime(sub.daily_window_start, 24),
    })
  }

  const formatExpiry = (expiresAt: string): string => {
    const now = new Date()
    const expires = new Date(expiresAt)
    const diff = expires.getTime() - now.getTime()
    const days = Math.ceil(diff / 86_400_000)
    const relation = getExpirationDateRelation(expires, now)
    if (relation === null) return ''
    if (relation === 'expired') return t('userSubscriptions.status.expired')
    const dateStr = formatDateTimeToMinute(expires)
    if (relation === 'today') return `${dateStr} (${t('common.today')})`
    if (relation === 'tomorrow') return `${dateStr} (${t('common.tomorrow')})`
    return `${t('userSubscriptions.daysRemaining', { days })} (${dateStr})`
  }

  const isRefreshing = subsQuery.isFetching || catalogQuery.isFetching

  const actions = (
    <>
      <PlaneLink to="/purchase?tab=subscription" className="btn btn-primary">
        {isZh ? '选购更多订阅' : 'Browse Plans'}
        <ArrowRight size={14} />
      </PlaneLink>
      <PlaneLink to="/keys" className="btn btn-secondary">
        <KeyRound size={14} />
        {isZh ? '去绑定 Key' : 'Manage Keys'}
      </PlaneLink>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={isRefreshing}
        onClick={() => {
          void subsQuery.refetch()
          void catalogQuery.refetch()
        }}
      >
        <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : undefined} aria-hidden="true" />
        {t('common.refresh')}
      </button>
    </>
  )

  return (
    <PearlWorkspaceShell>
      <PearlAccountPage title={t('nav.mySubscriptions')} actions={actions}>
        <BillingHubTabs />
        {passRedeemItems.length > 0 ? (
          <section ref={pointsSectionRef} className="pearl-account-surface points-pass-panel">
            <div className="points-pass-head">
              <div>
                <h2>
                  {isZh ? '积分专属畅享通道（仅限积分兑换）' : 'Points-Only Exclusive Passes'}
                </h2>
                <p>
                  {isZh
                    ? `当前可用积分：${redeemCatalog?.balance ?? 0} 分 · 今日剩余兑换 ${redeemCatalog?.redeemRemainingToday ?? 0}/${redeemCatalog?.redeemDailyLimit ?? 0} 次`
                    : `Available: ${redeemCatalog?.balance ?? 0} pts · ${redeemCatalog?.redeemRemainingToday ?? 0} left today`}
                </p>
              </div>
            </div>
            <div className="points-pass-grid">
              {passRedeemItems.map((item) => {
                const reason = disabledReason(item)
                const isBusy = redeemBusyId === item.id
                const isDisabled = redeemBusyId !== '' || Boolean(reason)
                return (
                  <div key={item.id} className="points-pass-item">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 'var(--fs-body)' }}>{item.label}</strong>
                        <span className="badge badge-primary">
                          +{item.duration_hours || 0}
                          {isZh ? '小时' : 'h'} · {item.group_name || `#${item.group_id}`}
                        </span>
                      </div>
                      <p style={{ marginTop: 4, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {item.detail ||
                          (isZh ? '有效期内免余额畅用' : 'Zero wallet charge while active')}
                      </p>
                    </div>
                    <UiPopconfirm
                      open={confirmRedeemId === item.id}
                      onOpenChange={(next) => {
                        if (isDisabled) return
                        setConfirmRedeemId(next ? item.id : '')
                      }}
                      tone="warning"
                      title={
                        isZh
                          ? `确认消耗 ${item.cost_points} 积分兑换？`
                          : `Redeem for ${item.cost_points} pts?`
                      }
                      description={
                        isZh
                          ? `将扣除 ${item.cost_points} 积分，开通「${item.group_name || `#${item.group_id}`}」+${item.duration_hours || 0} 小时有效期。`
                          : `Deducts ${item.cost_points} pts to activate "${item.group_name || `#${item.group_id}`}" for +${item.duration_hours || 0}h.`
                      }
                      confirmLabel={isZh ? '确认兑换' : 'Confirm Redeem'}
                      cancelLabel={t('common.cancel')}
                      loading={isBusy}
                      disabled={isDisabled}
                      onConfirm={() => void handleRedeemPass(item)}
                      trigger={
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={isDisabled}
                        >
                          {isBusy ? (
                            <LoaderCircle
                              size={13}
                              className="pearl-payment-spinner"
                              aria-hidden="true"
                            />
                          ) : null}
                          <span>
                            {isBusy
                              ? isZh
                                ? '兑换中…'
                                : 'Redeeming…'
                              : reason || `${item.cost_points} ${isZh ? '积分兑换' : 'pts'}`}
                          </span>
                        </button>
                      }
                    />
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}

        {subsQuery.isError ? (
          <div className="pearl-account-error-state" role="alert">
            <span>{t('userSubscriptions.failedToLoad')}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={subsQuery.isFetching}
              onClick={() => void subsQuery.refetch()}
            >
              {t('common.tryAgain')}
            </button>
          </div>
        ) : subsQuery.isPending && subscriptions.length === 0 ? (
          <UiSkeleton variant="card" cards={3} label={t('common.loading')} />
        ) : subscriptions.length === 0 ? (
          <div className="pearl-account-surface pearl-empty-cta">
            <CreditCard size={34} style={{ color: 'var(--muted)' }} />
            <h2 style={{ fontSize: 'var(--fs-subtitle)', fontWeight: 600 }}>
              {t('userSubscriptions.noActiveSubscriptions')}
            </h2>
            <p style={{ maxWidth: 420, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
              {isZh
                ? '开通后，请将订阅分组绑定至 API 密钥。'
                : 'Link the subscription group to an API key after activation.'}
            </p>
            <div className="pearl-empty-cta-actions">
              <PlaneLink to="/purchase?tab=subscription" className="btn btn-primary btn-sm">
                {isZh ? '选购订阅套餐' : 'Browse Plans'}
                <ArrowRight size={14} />
              </PlaneLink>
              <PlaneLink to="/redeem" className="btn btn-secondary btn-sm">
                {isZh ? '使用卡密兑换' : 'Redeem Code'}
              </PlaneLink>
            </div>
          </div>
        ) : (
          <>
            <section className="subscriptions-kpi-row">
              <div className="pearl-kpi-card is-accent">
                <span>{isZh ? '全部订阅' : 'Total plans'}</span>
                <strong>{subscriptions.length}</strong>
              </div>
              <div className="pearl-kpi-card is-success">
                <span>{t('userSubscriptions.status.active')}</span>
                <strong>{activeCount}</strong>
              </div>
              <div className="pearl-kpi-card">
                <span>{t('userSubscriptions.unlimited')}</span>
                <strong>{unlimitedCount}</strong>
              </div>
            </section>

            <div className="pearl-subscriptions-list">
              {subscriptions.map((sub) => {
                const group = sub.group
                const peak =
                  group && hasPeakRate(group)
                    ? formatPeakRateWindow(group, tzLabel)
                    : ''
                const badgeTone =
                  sub.status === 'active'
                    ? 'badge-success'
                    : sub.status === 'expired'
                      ? 'badge-gray'
                      : 'badge-danger'
                return (
                  <article key={sub.id} className="pearl-subscription-card">
                    <header className="pearl-subscription-head">
                      <div className="pearl-subscription-identity">
                        <div className="pearl-subscription-title">
                          <i
                            style={{
                              backgroundColor: platformAccentColor(group?.platform),
                            }}
                          />
                          <h2>{group?.name || `Group #${sub.group_id}`}</h2>
                        </div>
                        <div className="pearl-subscription-meta">
                          <span className="badge badge-gray">
                            {platformLabel(group?.platform)}
                          </span>
                          <span className="pearl-subscription-rate">
                            {t('payment.planCard.rate')} ×{group?.rate_multiplier ?? 1}
                          </span>
                        </div>
                        {group?.description ? (
                          <p className="pearl-subscription-description">{group.description}</p>
                        ) : null}
                        {peak ? (
                          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--warning)' }}>
                            {t('payment.planCard.peakRate')}: {peak}
                          </span>
                        ) : null}
                      </div>
                      <span className={`badge ${badgeTone}`}>
                        {t(`userSubscriptions.status.${sub.status}`)}
                      </span>
                    </header>

                    <div className="pearl-subscription-main">
                      <div className="pearl-subscription-quotas">
                        {group?.daily_limit_usd ? (
                          <SubscriptionQuotaBar
                            label={t('userSubscriptions.daily')}
                            used={sub.daily_usage_usd}
                            limit={group.daily_limit_usd}
                            reset={sub.daily_window_start ? formatDailyWindow(sub) : undefined}
                          />
                        ) : null}
                        {group?.weekly_limit_usd ? (
                          <SubscriptionQuotaBar
                            label={t('userSubscriptions.weekly')}
                            used={sub.weekly_usage_usd}
                            limit={group.weekly_limit_usd}
                            reset={
                              sub.weekly_window_start
                                ? t('userSubscriptions.resetIn', {
                                    time: formatResetTime(sub.weekly_window_start, 168),
                                  })
                                : undefined
                            }
                          />
                        ) : null}
                        {group?.monthly_limit_usd ? (
                          <SubscriptionQuotaBar
                            label={t('userSubscriptions.monthly')}
                            used={sub.monthly_usage_usd}
                            limit={group.monthly_limit_usd}
                            reset={
                              sub.monthly_window_start
                                ? t('userSubscriptions.resetIn', {
                                    time: formatResetTime(sub.monthly_window_start, 720),
                                  })
                                : undefined
                            }
                          />
                        ) : null}
                        {!group ? (
                          <div className="pearl-subscription-unlimited">
                            <span>{t('common.noData')}</span>
                          </div>
                        ) : !group.daily_limit_usd &&
                          !group.weekly_limit_usd &&
                          !group.monthly_limit_usd ? (
                          <div className="pearl-subscription-unlimited">
                            <strong>∞</strong>
                            <div>
                              <span>{t('userSubscriptions.unlimited')}</span>
                              <p>
                                {isZh
                                  ? '不限日 / 周 / 月额度，按套餐有效期畅用'
                                  : 'No daily, weekly, or monthly cap during active term'}
                              </p>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <footer className="pearl-subscription-footer">
                      <div className="pearl-subscription-expiry">
                        <span>{t('userSubscriptions.expires')}</span>
                        <strong>
                          {sub.expires_at
                            ? formatExpiry(sub.expires_at)
                            : t('userSubscriptions.noExpiration')}
                        </strong>
                      </div>
                      {sub.status === 'active' && pointsPassGroupIds.has(sub.group_id) ? (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            pointsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                          }
                        >
                          {isZh ? '积分续时' : 'Extend with Points'}
                          <ArrowRight size={14} />
                        </button>
                      ) : sub.status === 'active' ? (
                        <PlaneLink
                          to={`/purchase?tab=subscription&group=${sub.group_id}`}
                          className="btn btn-secondary"
                        >
                          {t('payment.renewNow')}
                          <ArrowRight size={14} />
                        </PlaneLink>
                      ) : sub.status === 'expired' ? (
                        pointsPassGroupIds.has(sub.group_id) ? (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() =>
                              pointsSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
                            }
                          >
                            {isZh ? '重新订阅' : 'Resubscribe'}
                            <ArrowRight size={14} />
                          </button>
                        ) : (
                          <PlaneLink
                            to={`/purchase?tab=subscription&group=${sub.group_id}`}
                            className="btn btn-secondary"
                          >
                            {isZh ? '重新订阅' : 'Resubscribe'}
                            <ArrowRight size={14} />
                          </PlaneLink>
                        )
                      ) : null}
                    </footer>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </PearlAccountPage>
    </PearlWorkspaceShell>
  )
}
