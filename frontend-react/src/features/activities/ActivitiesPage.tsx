/**
 * /activities, /activities/checkin, /activities/game (/activities/haolema) —
 * 1:1 mirror of Vue ActivityCenterView, DailyCheckinView, PearlPointsAccount & PearlGameView.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Check, Coins, Link2, RefreshCw, Sparkles, Unlink } from 'lucide-react'
import { UiAlert, UiList, UiPopconfirm, UiSegmentedControl, useToast, type UiListItem } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import {
  pointsDomain,
  type PointsAccount,
  type PointsIdentity,
  type PointsRedeemCatalog,
  type PointsRedeemItem,
} from '@/api/domains/points'
import { AffiliatePanel } from '@/features/affiliate/AffiliatePage'
import { AffiliateRebatesPanel } from '@/features/affiliate/AffiliateRebatesPage'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/lib/format'

const POINTS_ENTRY_LABELS_ZH: Record<string, string> = {
  register: '开户奖励',
  check_in: '每日签到',
  checkin: '每日签到',
  invite: '邀请奖励',
  consumption_reward: '消费自动返积分',
  quest_reward: '每日任务 / 彩蛋奖励',
  points_redeem: '积分兑换',
  redemption: '积分兑换',
  lottery: '幸运转盘消耗',
  lottery_draw: '幸运转盘消耗',
  lottery_reward: '转盘返积分奖励',
  refund: '退款返还',
  adjustment: '系统调账',
  manual: '系统调账',
  manual_bonus: '系统调账',
}

const POINTS_ENTRY_LABELS_EN: Record<string, string> = {
  register: 'Welcome bonus',
  check_in: 'Daily check-in',
  checkin: 'Daily check-in',
  invite: 'Invitation reward',
  consumption_reward: 'Usage rebate',
  quest_reward: 'Daily quest reward',
  points_redeem: 'Points redeem',
  redemption: 'Points redeem',
  lottery: 'Lottery draw',
  lottery_draw: 'Lottery draw',
  lottery_reward: 'Lottery reward',
  refund: 'Refund credit',
  adjustment: 'System adjustment',
  manual: 'System adjustment',
  manual_bonus: 'System adjustment',
}

function pointsEntryLabel(entryType: string, isZh: boolean): string {
  const key = String(entryType || '').trim().toLowerCase()
  const dict = isZh ? POINTS_ENTRY_LABELS_ZH : POINTS_ENTRY_LABELS_EN
  return dict[key] || (isZh ? '积分变动' : 'Points adjustment')
}

export function PointsAccountPanel({
  embedded = false,
  showGameLink,
  onOpenGame,
}: {
  embedded?: boolean
  showGameLink?: boolean
  onOpenGame?: () => void
}) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const text = useCallback((zh: string, en: string) => (isZh ? zh : en), [isZh])
  const toast = useToast()
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const defaultGameEnabled =
    publicSettings?.game_enabled !== false && (!isSubsite || publicSettings?.game_enabled === true)
  const canShowGameLink = showGameLink ?? defaultGameEnabled

  const [account, setAccount] = useState<PointsAccount | null>(null)
  const [bindings, setBindings] = useState<PointsIdentity[]>([])
  const [catalog, setCatalog] = useState<PointsRedeemCatalog | null>(null)
  const [busy, setBusy] = useState(false)
  const [redeemBusyId, setRedeemBusyId] = useState('')
  const [revokingKey, setRevokingKey] = useState('')
  const [needsAccount, setNeedsAccount] = useState(false)
  const [error, setError] = useState('')
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null)
  const [showHistory, setShowHistory] = useState(true)

  const refresh = useCallback(
    async (offset = 0) => {
      if (!user?.id) return
      setBusy(true)
      setError('')
      try {
        const [accRes, bindRes, catRes] = await Promise.allSettled([
          pointsDomain.getPoints(offset),
          pointsDomain.getBindings(),
          pointsDomain.getRedeemCatalog().catch(() => null),
        ])
        if (catRes.status === 'fulfilled') setCatalog(catRes.value)
        if (bindRes.status === 'fulfilled') setBindings(bindRes.value)
        if (accRes.status === 'fulfilled') {
          setAccount(accRes.value)
          setNeedsAccount(false)
        } else {
          const r = accRes.reason as { reason?: string; code?: string; message?: string }
          if (r?.reason === 'points_account_required' || r?.code === 'points_account_required') {
            setNeedsAccount(true)
          } else {
            setError(r?.message || text('加载积分失败，请刷新重试', 'Failed to load points'))
          }
        }
      } finally {
        setBusy(false)
      }
    },
    [text, user?.id],
  )

  useEffect(() => {
    void refresh(0)
  }, [refresh])

  async function handleAction(kind: 'register' | 'checkin' | 'code') {
    if (busy || !user?.id) return
    setBusy(true)
    setError('')
    try {
      if (kind === 'register') {
        const res = await pointsDomain.registerPoints()
        setAccount(res)
        setNeedsAccount(false)
        toast.notify({ title: text('积分账户已开通', 'Points account opened'), tone: 'success' })
      } else if (kind === 'checkin') {
        const prevPts = account?.checkInPoints ?? 0
        const res = await pointsDomain.checkinPoints()
        setAccount(res.account)
        const earned = res.account.checkInPoints || prevPts
        toast.notify({
          title: res.awarded
            ? earned > 0
              ? text(`签到成功！+${earned} 积分已入账`, `Checked in! +${earned} pts credited`)
              : text('签到已入账', 'Check-in credited')
            : text('今天已经签到', 'Already checked in today'),
          tone: 'success',
        })
      } else if (kind === 'code') {
        setCode(await pointsDomain.createBindingCode())
      }
    } catch (e) {
      setError(
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : text('操作失败', 'Operation failed'),
      )
    } finally {
      setBusy(false)
    }
  }

  async function handleRevokeBinding(identity: PointsIdentity) {
    const rowKey = `${identity.transport}:${identity.instance}:${identity.subject}`
    if (busy || revokingKey) return
    setRevokingKey(rowKey)
    setError('')
    try {
      setBindings(await pointsDomain.revokeBinding(identity))
      setCode(null)
      toast.notify({ title: text('已解除关联', 'Unlinked'), tone: 'success' })
    } catch (e) {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : text('解除关联失败', 'Failed to unlink')
      setError(msg)
      toast.notify({ title: msg, tone: 'danger' })
    } finally {
      setRevokingKey('')
    }
  }

  async function handleRedeemItem(item: PointsRedeemItem) {
    if (busy || redeemBusyId) return
    setRedeemBusyId(item.id)
    setError('')
    try {
      const res = await pointsDomain.redeemItem(item.id)
      toast.notify({
        title:
          res.kind === 'subscription_pass'
            ? text(`兑换成功！已开通 ${res.groupName || ''}`, `Redeemed ${res.groupName || ''}`)
            : text(`兑换成功！+$${res.rewardUsd.toFixed(2)} 已入账`, `Redeemed +$${res.rewardUsd.toFixed(2)}`),
        tone: 'success',
      })
      void refreshUser().catch(() => null)
      void refresh(0)
    } catch (e) {
      const msg =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : text('兑换失败', 'Redeem failed')
      setError(msg)
      toast.notify({ title: msg, tone: 'danger' })
    } finally {
      setRedeemBusyId('')
    }
  }

  function redeemReason(item: PointsRedeemItem): string {
    if (!catalog?.redeemAvailable) return text('暂不可兑换', 'Unavailable')
    if (catalog.redeemRemainingToday <= 0) return text('今日次数已用完', 'Daily limit reached')
    if (!account || account.balance < item.cost_points) return text('积分不足', 'Insufficient points')
    return ''
  }

  const bindingCommand = code ? text(`/绑定账号 ${code.code}`, `/bind ${code.code}`) : ''
  const pointsListItems = useMemo<Array<UiListItem & { points: number }>>(
    () =>
      (account?.entries ?? []).map((entry) => ({
        id: entry.id,
        title: pointsEntryLabel(entry.type, isZh),
        subtitle: formatDateTime(entry.createdAt),
        statusTone: entry.points >= 0 ? 'success' : 'danger',
        points: entry.points,
      })),
    [account?.entries, isZh],
  )

  return (
    <section className="pearl-points" aria-busy={busy}>
      <header>
        <h3>
          <Coins size={18} />
          {text('积分与账号关联', 'Points & linked accounts')}
        </h3>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          aria-label={text('刷新积分与关联', 'Refresh points')}
          onClick={() => void refresh(0)}
        >
          <RefreshCw size={15} className={busy ? 'animate-spin' : undefined} />
        </button>
      </header>

      {error && (
        <UiAlert
          tone="danger"
          variant="accent-bar"
          live
          compact
          title={error}
          action={
            <button type="button" className="points-text" onClick={() => void refresh(0)}>
              {text('刷新核对', 'Refresh')}
            </button>
          }
        />
      )}

      <div className="points-grid">
        <div className="points-panel points-panel-balance">
          <div className="points-balance-heading">
            <h4>
              <Coins size={16} />
              {text('可用积分', 'Available points')}
            </h4>
            {needsAccount ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleAction('register')}
              >
                {text('开通积分', 'Open account')}
              </button>
            ) : account ? (
              <button
                type="button"
                className={account.checkedIn || !account.checkInEnabled ? 'btn btn-secondary' : 'btn btn-primary'}
                disabled={busy || account.checkedIn || !account.checkInEnabled}
                onClick={() => void handleAction('checkin')}
              >
                {account.checkedIn && <Check size={15} />}
                {account.checkedIn
                  ? text('今日已签到', 'Checked in')
                  : account.checkInEnabled
                    ? `${text('每日签到 +', 'Check in +')}${account.checkInPoints}`
                    : text('签到暂未开放', 'Check-in closed')}
              </button>
            ) : !busy ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void refresh(0)}
              >
                {text('同步积分状态', 'Sync points')}
              </button>
            ) : null}
          </div>
          <div className="points-balance">
            <strong>
              {account
                ? account.balance.toLocaleString()
                : needsAccount
                  ? '0'
                  : busy
                    ? '…'
                    : '0'}
            </strong>
            <small>
              {needsAccount
                ? text('点击右上角「开通积分」即可开启每日签到与兑换权益', 'Open your points account above to unlock daily check-ins and redemptions')
                : text('站内活动与外部机器人通用积分', 'Shared across site activities & bots')}
            </small>
          </div>
          <div className="points-balance-links">
            {account && (
              <button
                type="button"
                className="points-text"
                aria-expanded={showHistory}
                onClick={() => setShowHistory((v) => !v)}
              >
                {showHistory
                  ? text('收起明细', 'Hide history')
                  : text('积分明细', 'Points history')}
              </button>
            )}
            {canShowGameLink ? (
              embedded && onOpenGame ? (
                <button type="button" className="points-text" onClick={onOpenGame}>
                  {text('前往游戏中心 →', 'Go to Game Center →')}
                </button>
              ) : (
                <PlaneLink to="/activities/game" className="points-text">
                  {text('前往游戏中心 →', 'Go to Game Center →')}
                </PlaneLink>
              )
            ) : null}
          </div>
        </div>

        <div className="points-panel points-panel-bindings">
          <div className="points-binding-heading">
            <h4>
              <Link2 size={16} />
              {text('外部账号', 'External accounts')}
            </h4>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void handleAction('code')}
            >
              {text('生成绑定码', 'Create binding code')}
            </button>
          </div>
          {code && (
            <div className="points-code">
              <p>
                {text(
                  '将以下指令私聊发送给外部积分机器人。',
                  'Send this command privately to your trusted external points bot.',
                )}
              </p>
              <div>
                <code>{bindingCommand}</code>
                <CopyActionButton
                  text={bindingCommand}
                  iconOnly
                  ariaLabel={text('复制绑定指令', 'Copy binding command')}
                  toastMessage={text('绑定指令已复制', 'Binding command copied')}
                />
              </div>
              <small>
                {text('失效时间：', 'Expires: ')}
                {formatDateTime(code.expires_at)}
              </small>
            </div>
          )}
          {bindings.length > 0 ? (
            <ul className="points-bindings">
              {bindings.map((item) => {
                const rowKey = `${item.transport}:${item.instance}:${item.subject}`
                return (
                  <li key={rowKey}>
                    <div>
                      <strong>{item.transport === 'newapi' ? 'New API' : `QQ · ${item.transport}`}</strong>
                      <span>{item.subject}</span>
                      <small>{item.instance}</small>
                    </div>
                    {busy || revokingKey === rowKey ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled
                        aria-label={text('解除外部账号关联', 'Unlink external account')}
                      >
                        <Unlink size={14} />
                      </button>
                    ) : (
                      <UiPopconfirm
                        tone="danger"
                        title={text('解除此外部账号关联？', 'Unlink this external account?')}
                        description={text(
                          `将解除与 ${item.subject} 的积分关联，解除后可随时重新绑定。`,
                          `Unlink ${item.subject} from your points account. You can relink anytime.`,
                        )}
                        confirmLabel={text('解除关联', 'Unlink')}
                        cancelLabel={text('取消', 'Cancel')}
                        loading={revokingKey === rowKey}
                        disabled={busy || Boolean(revokingKey)}
                        onConfirm={() => void handleRevokeBinding(item)}
                        trigger={
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={text(`解除关联 ${item.subject}`, `Unlink ${item.subject}`)}
                            title={text('解除关联', 'Unlink')}
                          >
                            <Unlink size={14} />
                          </button>
                        }
                      />
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="points-empty">{text('尚未关联外部账号', 'No linked external account')}</p>
          )}
        </div>
      </div>

      {showHistory && (
        <div className="points-history-section">
          <div className="points-history-head">
            <h4>{text('积分变动明细', 'Points Ledger')}</h4>
            {account && (
              <nav>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy || account.offset === 0}
                  onClick={() => void refresh(Math.max(0, account.offset - account.limit))}
                >
                  {text('上一页', 'Previous')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busy || !account.hasMore}
                  onClick={() => void refresh(account.offset + account.limit)}
                >
                  {text('下一页', 'Next')}
                </button>
              </nav>
            )}
          </div>
          <div className="points-history">
            <UiList
              items={pointsListItems}
              variant="feed"
              density="compact"
              container="embedded"
              label={text('积分变动明细', 'Points Ledger')}
              emptyTitle={text('暂无积分记录', 'No points records yet')}
              emptyDescription={text(
                '完成每日签到、参与游戏中心或绑定外部机器人后，积分流水将自动记录在这里。',
                'Daily check-ins, game rewards, and linked bot points will appear here automatically.',
              )}
              renderTrailing={(row) => (
                <strong className={row.points >= 0 ? 'is-pos' : 'is-neg'}>
                  {row.points > 0 ? '+' : ''}
                  {row.points.toLocaleString()}
                </strong>
              )}
            />
          </div>
        </div>
      )}

      {catalog && catalog.redeemEnabled && catalog.items.length > 0 && (
        <div className="points-redeem-box">
          <div className="points-redeem-head">
            <div>
              <h4>
                <Sparkles size={15} />
                {text('积分兑换', 'Points redeem')}
              </h4>
              <small>
                {text(
                  `今日剩余 ${catalog.redeemRemainingToday} / ${catalog.redeemDailyLimit} 次`,
                  `${catalog.redeemRemainingToday} / ${catalog.redeemDailyLimit} left today`,
                )}
              </small>
            </div>
          </div>
          <div className="points-redeem-grid">
            {catalog.items.map((item) => {
              const reason = redeemReason(item)
              const rewardText =
                item.kind === 'subscription_pass'
                  ? text(`+${item.duration_hours || 0} 小时套餐权益`, `+${item.duration_hours || 0}h pass`)
                  : `+$${Number(item.reward_usd || 0).toFixed(2)}`
              const itemDisabled = busy || Boolean(redeemBusyId) || Boolean(reason)
              const btnLabel =
                redeemBusyId === item.id
                  ? text('兑换中…', 'Redeeming…')
                  : reason || text(`${item.cost_points} 积分兑换`, `${item.cost_points} pts`)
              return (
                <div key={item.id} className="points-redeem-item">
                  <div className="points-redeem-info">
                    <div className="points-redeem-title-row">
                      <strong>{item.label}</strong>
                      <span className="points-redeem-tag">
                        {item.kind === 'subscription_pass'
                          ? text(`+${item.duration_hours || 0}小时`, `+${item.duration_hours || 0}h`)
                          : `+$${Number(item.reward_usd || 0).toFixed(2)}`}
                      </span>
                    </div>
                    <small>{item.detail}</small>
                  </div>
                  {itemDisabled ? (
                    <button type="button" className="btn btn-secondary btn-sm" disabled>
                      {btnLabel}
                    </button>
                  ) : (
                    <UiPopconfirm
                      tone="warning"
                      title={text(`确认兑换「${item.label}」？`, `Redeem "${item.label}"?`)}
                      description={text(
                        `将消耗 ${item.cost_points.toLocaleString()} 积分，兑换 ${rewardText}，兑换后不可退回。`,
                        `Spends ${item.cost_points.toLocaleString()} points for ${rewardText}. Cannot be undone.`,
                      )}
                      confirmLabel={text('确认兑换', 'Redeem')}
                      cancelLabel={text('取消', 'Cancel')}
                      loading={redeemBusyId === item.id}
                      disabled={itemDisabled}
                      onConfirm={() => void handleRedeemItem(item)}
                      trigger={
                        <button type="button" className="btn btn-secondary btn-sm">
                          {btnLabel}
                        </button>
                      }
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}

function ActivitiesContent() {
  const { t } = useLocale()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const publicSettings = useAppStore((s) => s.publicSettings)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const affiliateEnabled = Boolean(publicSettings?.affiliate_enabled) && !isSubsite
  const gameEnabled =
    publicSettings?.game_enabled !== false && (!isSubsite || publicSettings?.game_enabled === true)

  const rawTab = (searchParams.get('tab') || 'checkin').toLowerCase()
  const activeTab =
    affiliateEnabled && (rawTab === 'affiliate' || rawTab === 'rebates') ? rawTab : 'checkin'

  const tabOptions = useMemo(() => {
    const opts = [{ value: 'checkin', label: t('nav.dailyCheckin') }]
    if (affiliateEnabled) {
      opts.push(
        { value: 'affiliate', label: t('nav.affiliate') },
        { value: 'rebates', label: t('nav.cashbackHistory') },
      )
    }
    return opts
  }, [affiliateEnabled, t])

  return (
    <PearlAccountPage title={t('nav.activityCenter')}>
      <div className="b3-stack">
        {tabOptions.length > 1 && (
          <UiSegmentedControl
            value={activeTab}
            label={t('nav.activityCenter')}
            block="responsive"
            options={tabOptions}
            onValueChange={(v) => {
              const next = String(v)
              if (next === 'checkin') setSearchParams({})
              else setSearchParams({ tab: next })
            }}
          />
        )}
        {activeTab === 'checkin' && (
          <PointsAccountPanel
            embedded
            showGameLink={gameEnabled}
            onOpenGame={gameEnabled ? () => void navigate('/activities/game') : undefined}
          />
        )}
        {activeTab === 'affiliate' && affiliateEnabled && (
          <AffiliatePanel onOpenRebates={() => setSearchParams({ tab: 'rebates' })} />
        )}
        {activeTab === 'rebates' && affiliateEnabled && <AffiliateRebatesPanel />}
      </div>
    </PearlAccountPage>
  )
}

export function ActivitiesPage() {
  return (
    <PearlWorkspaceShell>
      <ActivitiesContent />
    </PearlWorkspaceShell>
  )
}

function DailyCheckinContent() {
  const { t } = useLocale()
  return (
    <PearlAccountPage title={t('nav.dailyCheckin')}>
      <PointsAccountPanel />
    </PearlAccountPage>
  )
}

export function DailyCheckinPage() {
  return (
    <PearlWorkspaceShell>
      <DailyCheckinContent />
    </PearlWorkspaceShell>
  )
}

const LazyHaolemaBunkerView = lazy(() => import('./HaolemaBunkerView'))

function GameCenterContent() {
  const { locale } = useLocale()
  return (
    <Suspense
      fallback={
        <div className="ohlao-embedded-loading">
          {locale === 'zh' ? '正在载入 3A 地下算力地堡…' : 'Loading 3A Compute Bunker…'}
        </div>
      }
    >
      <LazyHaolemaBunkerView />
    </Suspense>
  )
}

export function GameCenterPage() {
  return (
    <PearlWorkspaceShell>
      <GameCenterContent />
    </PearlWorkspaceShell>
  )
}
