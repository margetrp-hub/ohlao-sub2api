import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { MoreHorizontal, Search, Trash2 } from 'lucide-react'
import {
  UiBadge,
  UiDialog,
  UiDropdownMenu,
  UiSelect,
  UiSwitch,
  useToast,
  type UiMenuItem,
} from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { useAuthStore } from '@/stores/auth'
import { PearlPagination } from '@/components/PearlPagination'
import {
  subsiteAdminDomain,
  type SubsiteDownstreamUserItem,
  type SubsiteGroupConfigView,
  type SubsiteUserGroupRateItem,
  type SubsiteUserReclaimableView,
} from '@/api/domains/subsiteAdmin'
import {
  SubsiteWorkspaceShell,
  extractErrorCode,
  extractErrorText,
  formatMoney,
  useSubsiteWorkspace,
} from './SubsiteWorkspaceShell'

function SubsiteUsersContent({
  registerRefresh,
}: {
  registerRefresh: (fn: () => Promise<void>) => void
}) {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const ownerMainBalance = useAuthStore((s) => Number(s.user?.balance ?? 0))
  const refreshAuthUser = useAuthStore((s) => s.refreshUser)
  const { overview, isReadOnly, loadOverview, userStatusLabel } = useSubsiteWorkspace()
  const [searchParams, setSearchParams] = useSearchParams()

  const [users, setUsers] = useState<SubsiteDownstreamUserItem[]>([])
  const [ownerGroups, setOwnerGroups] = useState<SubsiteGroupConfigView[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState(searchParams.get('q') || searchParams.get('search') || '')
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1))
  const [total, setTotal] = useState(0)

  // L2 Custom Group Rates dialog
  const [ratesTarget, setRatesTarget] = useState<SubsiteDownstreamUserItem | null>(null)
  const [userRates, setUserRates] = useState<SubsiteUserGroupRateItem[]>([])
  const [rateGroupId, setRateGroupId] = useState<number>(0)
  const [rateMultiplier, setRateMultiplier] = useState<number>(1.5)

  // Transfer balance dialog
  const [transferTarget, setTransferTarget] = useState<SubsiteDownstreamUserItem | null>(null)
  const [transferForm, setTransferForm] = useState<{
    amount: number
    note: string
    funding_source: 'wallet' | 'balance'
  }>({ amount: 10, note: '', funding_source: 'wallet' })

  // Reclaim balance dialog
  const [reclaimBalanceTarget, setReclaimBalanceTarget] =
    useState<SubsiteDownstreamUserItem | null>(null)
  const [reclaimInfo, setReclaimInfo] = useState<SubsiteUserReclaimableView | null>(null)
  const [reclaimBalanceForm, setReclaimBalanceForm] = useState({ amount: 0, reason: '' })

  // Reclaim bonus dialog
  const [reclaimBonusTarget, setReclaimBonusTarget] =
    useState<SubsiteDownstreamUserItem | null>(null)
  const [reclaimBonusForm, setReclaimBonusForm] = useState({
    amount: 0,
    clear_all: true,
    reason: '',
  })

  const availableCommission = Number(overview?.wallet?.available_commission ?? 0)
  const selectedTransferBalance =
    transferForm.funding_source === 'balance' ? ownerMainBalance : availableCommission
  const isTransferInsufficient =
    transferForm.amount > 0 && transferForm.amount > selectedTransferBalance + 0.0001

  const selectedRateGroup = useMemo(
    () => (Array.isArray(ownerGroups) ? ownerGroups.find((g) => g.group_id === rateGroupId) : null) ?? null,
    [ownerGroups, rateGroupId],
  )
  const isCustomRateInvalid = useMemo(() => {
    if (!selectedRateGroup) return false
    const val = Number(rateMultiplier)
    if (!Number.isFinite(val) || val <= 0) return true
    if (val + 1e-9 < Number(selectedRateGroup.platform_base_rate)) return true
    if (
      Number(selectedRateGroup.max_allowed_rate) > 0 &&
      val - 1e-9 > Number(selectedRateGroup.max_allowed_rate)
    ) {
      return true
    }
    return false
  }, [rateMultiplier, selectedRateGroup])

  const loadUsers = useCallback(
    async (targetPage = 1, qOverride?: string) => {
      const nextPage = Math.max(1, targetPage)
      const q = (qOverride !== undefined ? qOverride : search).trim()
      setLoading(true)
      try {
        const res = await subsiteAdminDomain.listUsers({
          page: nextPage,
          page_size: 20,
          search: q,
        })
        setUsers(res.items || [])
        setTotal(res.total || 0)
        setPage(res.page || nextPage)
        const next = new URLSearchParams(searchParams)
        if (nextPage > 1) next.set('page', String(nextPage))
        else next.delete('page')
        if (q) next.set('q', q)
        else next.delete('q')
        setSearchParams(next, { replace: true })
      } catch (err) {
        toast.notify({
          tone: 'danger',
          title: extractErrorText(err, isZh ? '加载下级用户失败' : 'Failed to load users'),
        })
      } finally {
        setLoading(false)
      }
    },
    [isZh, search, searchParams, setSearchParams, toast],
  )

  const bootedRef = useRef(false)
  useEffect(() => {
    if (!overview || bootedRef.current) return
    bootedRef.current = true
    void Promise.all([
      loadUsers(page),
      subsiteAdminDomain
        .listGroups()
        .then((g) => setOwnerGroups(Array.isArray(g) ? g : []))
        .catch(() => undefined),
    ])
  }, [loadUsers, overview, page])

  useEffect(() => {
    registerRefresh(async () => {
      const data = await loadOverview(true)
      if (data) await loadUsers(page)
    })
  }, [loadOverview, loadUsers, page, registerRefresh])

  const toggleUserStatus = async (
    u: SubsiteDownstreamUserItem,
    nextStatus: 'active' | 'disabled',
    skipUndo = false,
  ) => {
    const prev = u.status
    setUsers((list) => list.map((item) => (item.id === u.id ? { ...item, status: nextStatus } : item)))
    try {
      await subsiteAdminDomain.updateUserStatus(u.id, nextStatus)
      const revertStatus: 'active' | 'disabled' = prev === 'active' ? 'active' : 'disabled'
      toast.notify({
        tone: 'success',
        title: skipUndo
          ? isZh
            ? '已撤销用户状态变更'
            : 'Reverted user status'
          : t('subsite.workspace.users.statusUpdated'),
        ...(skipUndo || revertStatus === nextStatus
          ? {}
          : {
              undoLabel: isZh ? '撤销' : 'Undo',
              onUndo: () => {
                void toggleUserStatus({ ...u, status: nextStatus }, revertStatus, true)
              },
            }),
      })
    } catch (err) {
      setUsers((list) => list.map((item) => (item.id === u.id ? { ...item, status: prev } : item)))
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to update user status'),
      })
    }
  }

  const openRatesDialog = async (u: SubsiteDownstreamUserItem) => {
    setRatesTarget(u)
    try {
      const fetchedGroups = ownerGroups.length ? ownerGroups : await subsiteAdminDomain.listGroups()
      const groups = Array.isArray(fetchedGroups) ? fetchedGroups : []
      if (!ownerGroups.length) setOwnerGroups(groups)
      const fetchedRates = await subsiteAdminDomain.listUserGroupRates(u.id)
      const rates = Array.isArray(fetchedRates) ? fetchedRates : []
      setUserRates(rates)
      if (groups.length) {
        const gid = groups[0].group_id
        setRateGroupId(gid)
        const existing = rates.find((r) => r.group_id === gid)
        setRateMultiplier(existing ? existing.rate_multiplier : groups[0].rate_multiplier)
      }
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to load custom rates'),
      })
    }
  }

  const handleRateGroupSelect = (gid: number) => {
    setRateGroupId(gid)
    const existing = userRates.find((r) => r.group_id === gid)
    if (existing) {
      setRateMultiplier(existing.rate_multiplier)
      return
    }
    const grp = ownerGroups.find((g) => g.group_id === gid)
    if (grp) setRateMultiplier(grp.rate_multiplier)
  }

  const saveCustomRate = async () => {
    if (!ratesTarget || !rateGroupId || isCustomRateInvalid) return
    setSaving(true)
    try {
      await subsiteAdminDomain.setUserGroupRate(ratesTarget.id, rateGroupId, rateMultiplier)
      toast.notify({ tone: 'success', title: t('subsite.workspace.users.rateUpdated') })
      const nextRates = (await subsiteAdminDomain.listUserGroupRates(ratesTarget.id)) || []
      setUserRates(nextRates)
      setUsers((list) =>
        list.map((u) =>
          u.id === ratesTarget.id ? { ...u, custom_rate_count: nextRates.length } : u,
        ),
      )
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to set custom rate'),
      })
    } finally {
      setSaving(false)
    }
  }

  const removeCustomRate = async (groupId: number) => {
    if (!ratesTarget) return
    const prev = userRates
    const next = prev.filter((r) => r.group_id !== groupId)
    setUserRates(next)
    setUsers((list) =>
      list.map((u) => (u.id === ratesTarget.id ? { ...u, custom_rate_count: next.length } : u)),
    )
    try {
      await subsiteAdminDomain.deleteUserGroupRate(ratesTarget.id, groupId)
      toast.notify({ tone: 'success', title: t('subsite.workspace.users.rateRemoved') })
    } catch (err) {
      setUserRates(prev)
      setUsers((list) =>
        list.map((u) => (u.id === ratesTarget.id ? { ...u, custom_rate_count: prev.length } : u)),
      )
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to delete custom rate'),
      })
    }
  }

  const openTransferDialog = (u: SubsiteDownstreamUserItem) => {
    const useMain = availableCommission < 0.01 && ownerMainBalance > 0
    const sourceBal = useMain ? ownerMainBalance : availableCommission
    setTransferTarget(u)
    setTransferForm({
      funding_source: useMain ? 'balance' : 'wallet',
      amount: sourceBal > 0 && sourceBal < 10 ? Math.floor(sourceBal * 100) / 100 : 10,
      note: '',
    })
  }

  const submitTransfer = async () => {
    if (!transferTarget || transferForm.amount <= 0 || isTransferInsufficient) return
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.transferBalanceToUser(
        transferTarget.id,
        transferForm.amount,
        transferForm.note.trim(),
        transferForm.funding_source,
      )
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.users.transferSuccess', {
          balance: formatMoney(res.new_target_balance),
        }),
      })
      setTransferTarget(null)
      await Promise.all([loadOverview(true), loadUsers(page), refreshAuthUser().catch(() => undefined)])
    } catch (err) {
      const code = extractErrorCode(err)
      const raw = extractErrorText(err, 'Failed to transfer balance')
      toast.notify({
        tone: 'danger',
        title:
          code === 'INSUFFICIENT_BALANCE' || /insufficient.*balance/i.test(raw)
            ? t('subsite.workspace.users.transferInsufficientBalance')
            : raw,
      })
    } finally {
      setSaving(false)
    }
  }

  const openReclaimBalanceDialog = async (u: SubsiteDownstreamUserItem) => {
    setReclaimBalanceTarget(u)
    setReclaimInfo(null)
    setReclaimBalanceForm({ amount: 0, reason: '' })
    try {
      const info = await subsiteAdminDomain.getUserReclaimable(u.id)
      setReclaimInfo(info)
      setReclaimBalanceForm({ amount: info.max_reclaimable_balance, reason: '' })
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to load reclaimable balance'),
      })
    }
  }

  const submitReclaimBalance = async () => {
    if (!reclaimBalanceTarget || reclaimBalanceForm.amount <= 0) return
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.reclaimUserBalance(reclaimBalanceTarget.id, {
        amount: reclaimBalanceForm.amount,
        reason: reclaimBalanceForm.reason.trim(),
      })
      toast.notify({
        tone: 'success',
        title:
          (res.debt_repaid ?? 0) > 0
            ? t('subsite.workspace.users.reclaimBalanceSuccessWithDebt', {
                amount: formatMoney(res.reclaimed_amount),
                debt: formatMoney(res.debt_repaid),
                wallet: formatMoney(res.returned_to_wallet),
                balance: formatMoney(res.returned_to_balance),
              })
            : t('subsite.workspace.users.reclaimBalanceSuccess', {
                amount: formatMoney(res.reclaimed_amount),
                wallet: formatMoney(res.returned_to_wallet),
                balance: formatMoney(res.returned_to_balance),
              }),
      })
      setReclaimBalanceTarget(null)
      await Promise.all([loadOverview(true), loadUsers(page), refreshAuthUser().catch(() => undefined)])
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to reclaim balance'),
      })
    } finally {
      setSaving(false)
    }
  }

  const openReclaimBonusDialog = (u: SubsiteDownstreamUserItem) => {
    setReclaimBonusTarget(u)
    setReclaimBonusForm({
      clear_all: true,
      amount: u.bonus_balance ?? 0,
      reason: '',
    })
  }

  const submitReclaimBonus = async () => {
    if (!reclaimBonusTarget) return
    setSaving(true)
    try {
      const res = await subsiteAdminDomain.reclaimUserBonus(reclaimBonusTarget.id, {
        amount: reclaimBonusForm.clear_all ? 0 : reclaimBonusForm.amount,
        clear_all: reclaimBonusForm.clear_all,
        reason: reclaimBonusForm.reason.trim(),
      })
      toast.notify({
        tone: 'success',
        title: t('subsite.workspace.users.reclaimBonusSuccess', {
          amount: formatMoney(res.reclaimed_bonus),
          remain: formatMoney(res.new_bonus_balance),
        }),
      })
      setReclaimBonusTarget(null)
      await loadUsers(page)
    } catch (err) {
      toast.notify({
        tone: 'danger',
        title: extractErrorText(err, 'Failed to reclaim bonus'),
      })
    } finally {
      setSaving(false)
    }
  }

  if (!overview) return null

  return (
    <div className="subsite-stack">
      <section className="pearl-account-surface subsite-pad subsite-stack">
        <div className="subsite-between">
          <div className="subsite-inline-form" style={{ flex: '1 1 280px' }}>
            <input
              type="search"
              className="input"
              value={search}
              placeholder={t('subsite.workspace.users.searchPlaceholder')}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loadUsers(1)
              }}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadUsers(1)}>
              <Search size={14} />
              <span>{isZh ? '搜索' : 'Search'}</span>
            </button>
          </div>
          <span className="subsite-muted-note">
            {t('common.total')} {total}
          </span>
        </div>

        <div className="b3-table-wrap">
          <table className="b3-table">
            <thead>
              <tr>
                <th>{t('subsite.workspace.users.userCol')}</th>
                <th>{t('subsite.workspace.users.statusCol')}</th>
                <th>{t('subsite.workspace.users.balanceCol')}</th>
                <th>{t('subsite.workspace.users.bonusBalanceCol')}</th>
                <th>{t('subsite.workspace.users.overridesCol')}</th>
                <th style={{ textAlign: 'right' }}>{t('subsite.common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--muted)' }}>
                    {loading ? t('subsite.common.loading') : t('subsite.common.empty')}
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td data-cell="primary" data-label={t('subsite.workspace.users.userCol')}>
                      <strong>{u.email}</strong>
                      <div className="subsite-muted-note b3-mono">
                        #{u.id} {u.username ? `· ${u.username}` : ''}
                      </div>
                    </td>
                    <td data-label={t('subsite.workspace.users.statusCol')}>
                      <UiBadge tone={u.status === 'active' ? 'success' : 'neutral'}>
                        {userStatusLabel(u.status)}
                      </UiBadge>
                    </td>
                    <td data-label={t('subsite.workspace.users.balanceCol')} className="b3-mono">
                      <div>
                        <strong>{formatMoney(u.balance)}</strong>
                      </div>
                      <small className="subsite-muted-note">
                        {formatMoney(u.total_recharged)}
                      </small>
                    </td>
                    <td data-label={t('subsite.workspace.users.bonusBalanceCol')} className="b3-mono">
                      {formatMoney(u.bonus_balance ?? 0)}
                    </td>
                    <td data-label={t('subsite.workspace.users.overridesCol')} className="b3-mono">
                      {u.custom_rate_count}
                    </td>
                    <td data-cell="actions" data-label={t('subsite.common.actions')}>
                      <div className="b3-key-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={isReadOnly}
                          onClick={() => openTransferDialog(u)}
                        >
                          {t('subsite.workspace.users.transferBtn')}
                        </button>
                        <UiDropdownMenu
                          label={isZh ? '用户操作' : 'User actions'}
                          items={[
                            {
                              id: 'rates',
                              label: t('subsite.workspace.users.customRates'),
                              disabled: isReadOnly,
                            },
                            {
                              id: 'reclaim-balance',
                              label: t('subsite.workspace.users.reclaimBalanceBtn'),
                              disabled: isReadOnly,
                            },
                            ...((u.bonus_balance ?? 0) > 0
                              ? [
                                  {
                                    id: 'reclaim-bonus',
                                    label: t('subsite.workspace.users.reclaimBonusBtn'),
                                    disabled: isReadOnly,
                                  } satisfies UiMenuItem,
                                ]
                              : []),
                            {
                              id: 'toggle-status',
                              label:
                                u.status === 'active'
                                  ? t('subsite.workspace.users.disableUser')
                                  : t('subsite.workspace.users.enableUser'),
                              disabled: isReadOnly,
                              danger: u.status === 'active',
                              separator: true,
                            },
                          ]}
                          onSelect={(actionId) => {
                            if (isReadOnly) return
                            if (actionId === 'rates') void openRatesDialog(u)
                            else if (actionId === 'reclaim-balance') void openReclaimBalanceDialog(u)
                            else if (actionId === 'reclaim-bonus') openReclaimBonusDialog(u)
                            else if (actionId === 'toggle-status') {
                              void toggleUserStatus(u, u.status === 'active' ? 'disabled' : 'active')
                            }
                          }}
                          trigger={
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={isZh ? '更多操作' : 'More actions'}
                              disabled={isReadOnly}
                            >
                              <MoreHorizontal size={15} />
                            </button>
                          }
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {total > 20 ? (
          <PearlPagination
            page={page}
            pageSize={20}
            total={total}
            onPageChange={(p) => void loadUsers(p)}
          />
        ) : null}
      </section>

      {/* ==================== Dialog: L2 Custom Group Rates ==================== */}
      <UiDialog
        open={Boolean(ratesTarget)}
        onOpenChange={(open) => {
          if (!open) setRatesTarget(null)
        }}
        title={`${t('subsite.workspace.users.customRatesTitle')} · ${ratesTarget?.email || ''}`}
      >
        <div className="subsite-stack-sm">
          <div className="subsite-form-grid">
            <div className="subsite-field">
              <span>{t('subsite.workspace.users.selectGroup')}</span>
              <UiSelect
                label={t('subsite.workspace.users.selectGroup')}
                hideLabel
                value={String(rateGroupId)}
                options={ownerGroups.map((g) => ({
                  value: String(g.group_id),
                  label: `${g.display_name || g.group_name} (${g.rate_multiplier}x)`,
                }))}
                onValueChange={(val) => handleRateGroupSelect(Number(val))}
              />
            </div>
            <label className="subsite-field">
              <span>{t('subsite.workspace.users.rateInput')}</span>
              <input
                type="number"
                step="0.01"
                className="input"
                value={rateMultiplier}
                onChange={(e) => setRateMultiplier(Number(e.target.value))}
              />
            </label>
          </div>
          {selectedRateGroup ? (
            <div className="subsite-muted-note">
              {t('subsite.workspace.users.currentL1RateHint', {
                subsite: selectedRateGroup.rate_multiplier,
                min: selectedRateGroup.platform_base_rate,
                max: selectedRateGroup.max_allowed_rate,
              })}
            </div>
          ) : null}
          {isCustomRateInvalid && selectedRateGroup ? (
            <div className="subsite-banner is-danger">
              {t('subsite.workspace.users.customRateOutOfRange', {
                min: selectedRateGroup.platform_base_rate,
                max: selectedRateGroup.max_allowed_rate,
              })}
            </div>
          ) : null}
          <div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving || !rateGroupId || isCustomRateInvalid}
              onClick={() => void saveCustomRate()}
            >
              {t('subsite.workspace.users.setRate')}
            </button>
          </div>

          {userRates.length > 0 ? (
            <div className="subsite-toggle-list" style={{ marginTop: 8 }}>
              {userRates.map((r) => (
                <div key={r.group_id} className="subsite-toggle-row">
                  <div>
                    <strong>{r.group_name}</strong>
                    <div className="subsite-muted-note b3-mono">
                      {t('subsite.workspace.users.baseRateShort')} {r.platform_base_rate}x ·{' '}
                      {t('subsite.workspace.users.subsiteRateShort')} {r.subsite_rate}x ·{' '}
                      <strong>
                        {t('subsite.workspace.users.customRateShort')} {r.rate_multiplier}x
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void removeCustomRate(r.group_id)}
                  >
                    <Trash2 size={13} />
                    <span>{t('subsite.workspace.users.removeRate')}</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="subsite-muted-note">{t('subsite.common.empty')}</p>
          )}
        </div>
      </UiDialog>

      {/* ==================== Dialog: Transfer Balance ==================== */}
      <UiDialog
        open={Boolean(transferTarget)}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null)
        }}
        title={`${t('subsite.workspace.users.transferTitle')} · ${transferTarget?.email || ''}`}
      >
        <div className="subsite-stack-sm">
          <div className="subsite-field">
            <span>{t('subsite.workspace.users.transferFundingSource')}</span>
            <UiSelect
              label={t('subsite.workspace.users.transferFundingSource')}
              hideLabel
              value={transferForm.funding_source}
              options={[
                {
                  value: 'wallet',
                  label: t('subsite.workspace.users.transferFundingWallet', {
                    balance: formatMoney(availableCommission),
                  }),
                },
                {
                  value: 'balance',
                  label: t('subsite.workspace.users.transferFundingBalance', {
                    balance: formatMoney(ownerMainBalance),
                  }),
                },
              ]}
              onValueChange={(val) =>
                setTransferForm((f) => ({
                  ...f,
                  funding_source: val as 'wallet' | 'balance',
                }))
              }
            />
          </div>
          <div className="subsite-muted-note">
            {t('subsite.workspace.users.transferSourceBalanceHint', {
              balance: formatMoney(selectedTransferBalance),
            })}
          </div>
          <label className="subsite-field">
            <span>{t('subsite.workspace.users.transferAmount')}</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="input"
              value={transferForm.amount}
              onChange={(e) =>
                setTransferForm((f) => ({ ...f, amount: Number(e.target.value) }))
              }
            />
          </label>
          <label className="subsite-field">
            <span>{t('subsite.workspace.users.transferNote')}</span>
            <input
              type="text"
              className="input"
              value={transferForm.note}
              onChange={(e) => setTransferForm((f) => ({ ...f, note: e.target.value }))}
            />
          </label>
          {isTransferInsufficient ? (
            <div className="subsite-banner is-danger">
              {t('subsite.workspace.users.transferInsufficientBalance')}
            </div>
          ) : null}
        </div>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setTransferTarget(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || transferForm.amount <= 0 || isTransferInsufficient}
            onClick={() => void submitTransfer()}
          >
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>

      {/* ==================== Dialog: Reclaim Balance ==================== */}
      <UiDialog
        open={Boolean(reclaimBalanceTarget)}
        onOpenChange={(open) => {
          if (!open) setReclaimBalanceTarget(null)
        }}
        title={`${t('subsite.workspace.users.reclaimBalanceTitle')} · ${reclaimBalanceTarget?.email || ''}`}
      >
        <div className="subsite-stack-sm">
          <p className="subsite-muted-note">{t('subsite.workspace.users.reclaimBalanceHint')}</p>
          {reclaimInfo ? (
            <div className="subsite-soft-panel">
              <div>
                <strong>{t('subsite.workspace.users.reclaimMaxCap')}: </strong>
                <span className="b3-mono">{formatMoney(reclaimInfo.max_reclaimable_balance)}</span>
              </div>
              <div className="subsite-muted-note">
                {t('subsite.workspace.users.reclaimIssuedDetail', {
                  net: formatMoney(reclaimInfo.reclaimable_net),
                  balance: formatMoney(reclaimInfo.user_balance),
                })}
              </div>
            </div>
          ) : (
            <p className="subsite-muted-note">{t('subsite.common.loading')}</p>
          )}
          <label className="subsite-field">
            <span>{t('subsite.workspace.users.reclaimAmountLabel')}</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={reclaimInfo?.max_reclaimable_balance ?? undefined}
              className="input"
              value={reclaimBalanceForm.amount}
              onChange={(e) =>
                setReclaimBalanceForm((f) => ({ ...f, amount: Number(e.target.value) }))
              }
            />
          </label>
          <label className="subsite-field">
            <span>{t('subsite.workspace.users.reclaimReasonLabel')}</span>
            <input
              type="text"
              className="input"
              value={reclaimBalanceForm.reason}
              onChange={(e) =>
                setReclaimBalanceForm((f) => ({ ...f, reason: e.target.value }))
              }
            />
          </label>
        </div>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setReclaimBalanceTarget(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={
              saving ||
              !reclaimInfo ||
              reclaimBalanceForm.amount <= 0 ||
              reclaimBalanceForm.amount > reclaimInfo.max_reclaimable_balance + 0.0001
            }
            onClick={() => void submitReclaimBalance()}
          >
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>

      {/* ==================== Dialog: Reclaim Bonus ==================== */}
      <UiDialog
        open={Boolean(reclaimBonusTarget)}
        onOpenChange={(open) => {
          if (!open) setReclaimBonusTarget(null)
        }}
        title={`${t('subsite.workspace.users.reclaimBonusTitle')} · ${reclaimBonusTarget?.email || ''}`}
      >
        <div className="subsite-stack-sm">
          <p className="subsite-muted-note">{t('subsite.workspace.users.reclaimBonusHint')}</p>
          <div className="subsite-soft-panel">
            <strong>{t('subsite.workspace.users.reclaimBonusCurrent')}: </strong>
            <span className="b3-mono">{formatMoney(reclaimBonusTarget?.bonus_balance ?? 0)}</span>
          </div>
          <div className="subsite-toggle-row">
            <span>{t('subsite.workspace.users.reclaimBonusClearAll')}</span>
            <UiSwitch
              label={t('subsite.workspace.users.reclaimBonusClearAll')}
              hideLabel
              checked={reclaimBonusForm.clear_all}
              onCheckedChange={(v) => setReclaimBonusForm((f) => ({ ...f, clear_all: v }))}
            />
          </div>
          {!reclaimBonusForm.clear_all ? (
            <label className="subsite-field">
              <span>{t('subsite.workspace.users.reclaimBonusAmountLabel')}</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={reclaimBonusTarget?.bonus_balance ?? undefined}
                className="input"
                value={reclaimBonusForm.amount}
                onChange={(e) =>
                  setReclaimBonusForm((f) => ({ ...f, amount: Number(e.target.value) }))
                }
              />
            </label>
          ) : null}
          <label className="subsite-field">
            <span>{t('subsite.workspace.users.reclaimReasonLabel')}</span>
            <input
              type="text"
              className="input"
              value={reclaimBonusForm.reason}
              onChange={(e) => setReclaimBonusForm((f) => ({ ...f, reason: e.target.value }))}
            />
          </label>
        </div>
        <div className="subsite-dialog-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setReclaimBonusTarget(null)}
          >
            {t('subsite.common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={saving || (!reclaimBonusForm.clear_all && reclaimBonusForm.amount <= 0)}
            onClick={() => void submitReclaimBonus()}
          >
            {t('subsite.common.confirm')}
          </button>
        </div>
      </UiDialog>
    </div>
  )
}

export function SubsiteUsersPage() {
  const { t } = useLocale()
  const refreshRef = useRef<(() => Promise<void>) | null>(null)
  const registerRefresh = useCallback((fn: () => Promise<void>) => {
    refreshRef.current = fn
  }, [])
  return (
    <SubsiteWorkspaceShell
      pageTitle={t('nav.subsiteUsers')}
      onRefresh={() => refreshRef.current?.()}
    >
      <SubsiteUsersContent registerRefresh={registerRefresh} />
    </SubsiteWorkspaceShell>
  )
}
