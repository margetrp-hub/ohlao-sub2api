/**
 * /team — 1:1 mirror of Vue TeamWorkspaceView.vue (invitations banner, join/apply onboarding, members/keys/usage/settings).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, KeyRound, Pencil, Plus, RefreshCw, Trash2, Users, X } from 'lucide-react'
import { UiBadge, UiDialog, UiDrawer, UiPopconfirm, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlSelect } from '@/components/PearlSelect'
import {
  teamsDomain,
  type EnterpriseTeamMember,
  type TeamUsagePeriod,
} from '@/api/domains/teams'
import { saveBlob } from '@/api/domains/batchImage'
import { formatDateTime } from '@/lib/format'

type TeamTab = 'members' | 'keys' | 'usage' | 'settings'

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && (err as { message: unknown }).message) {
    return String((err as { message: unknown }).message)
  }
  return fallback
}

function fmtRole(role: string, isZh: boolean): string {
  if (role === 'owner') return isZh ? '所有者' : 'Owner'
  if (role === 'admin') return isZh ? '管理员' : 'Admin'
  if (role === 'member') return isZh ? '成员' : 'Member'
  return role
}

function fmtPeriod(p: TeamUsagePeriod, isZh: boolean): string {
  if (p === 'today') return isZh ? '今日' : 'Today'
  if (p === 'month') return isZh ? '本月' : 'This Month'
  return isZh ? '近 30 天' : 'Last 30 Days'
}

function memberStatusMeta(
  status: string,
  isZh: boolean,
): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  const s = (status || '').toLowerCase()
  if (s === 'active') return { label: isZh ? '正常' : 'Active', tone: 'success' }
  if (s === 'invited' || s === 'pending') return { label: isZh ? '待接受' : 'Invited', tone: 'warning' }
  if (s === 'disabled' || s === 'suspended' || s === 'removed') {
    return { label: isZh ? '已停用' : 'Disabled', tone: 'danger' }
  }
  return { label: status || '—', tone: 'neutral' }
}

function TeamWorkspaceContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()

  const [selectedTeamId, setSelectedTeamId] = useState<number>(0)
  const [tab, setTab] = useState<TeamTab>('members')
  const [period, setPeriod] = useState<TeamUsagePeriod>('month')

  // Separate busy states
  const [joining, setJoining] = useState(false)
  const [applying, setApplying] = useState(false)
  const [addingMember, setAddingMember] = useState(false)
  const [creatingKey, setCreatingKey] = useState(false)
  const [savingSettings, setSavingSettings] = useState(false)
  const [savingMember, setSavingMember] = useState(false)
  const [removingMemberId, setRemovingMemberId] = useState<number | null>(null)
  const [deletingKeyId, setDeletingKeyId] = useState<number | null>(null)
  const [resettingInvite, setResettingInvite] = useState(false)
  const [invBusyId, setInvBusyId] = useState<number | null>(null)
  const [exportingCsv, setExportingCsv] = useState(false)

  // Onboarding
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [applyTeamName, setApplyTeamName] = useState('')
  const [applyReason, setApplyReason] = useState('')

  // Add Member modal
  const [addMemberOpen, setAddMemberOpen] = useState(false)
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState('member')
  const [memberDaily, setMemberDaily] = useState('0')
  const [memberMonthly, setMemberMonthly] = useState('0')

  // Edit Member drawer
  const [editingMember, setEditingMember] = useState<EnterpriseTeamMember | null>(null)
  const [editMemberRole, setEditMemberRole] = useState('member')
  const [editMemberStatus, setEditMemberStatus] = useState('active')
  const [editMemberDaily, setEditMemberDaily] = useState('0')
  const [editMemberMonthly, setEditMemberMonthly] = useState('0')
  const [editMemberNote, setEditMemberNote] = useState('')

  // Create Key modal
  const [createKeyOpen, setCreateKeyOpen] = useState(false)
  const [teamKeyName, setTeamKeyName] = useState('')
  const [createdKeySecret, setCreatedKeySecret] = useState('')

  // Settings
  const [editTeamName, setEditTeamName] = useState('')
  const [editTeamDesc, setEditTeamDesc] = useState('')

  const teamsQuery = useQuery({
    queryKey: ['my-teams'],
    queryFn: ({ signal }) => teamsDomain.listMyTeams(signal),
  })
  const invitationsQuery = useQuery({
    queryKey: ['my-team-invitations'],
    queryFn: ({ signal }) => teamsDomain.listMyInvitations(signal).catch(() => []),
  })

  const myTeams = teamsQuery.data ?? []
  const invitations = invitationsQuery.data ?? []

  useEffect(() => {
    if (myTeams.length > 0 && !myTeams.some((tm) => tm.id === selectedTeamId)) {
      setSelectedTeamId(myTeams[0].id)
    }
  }, [myTeams, selectedTeamId])

  const qualQuery = useQuery({
    queryKey: ['team-qualification'],
    enabled: !teamsQuery.isLoading && myTeams.length === 0,
    queryFn: ({ signal }) => teamsDomain.getQualification(signal),
  })

  const workspaceQuery = useQuery({
    queryKey: ['team-workspace', selectedTeamId, period],
    enabled: selectedTeamId > 0,
    queryFn: ({ signal }) => teamsDomain.getWorkspace(selectedTeamId, period, signal),
  })

  const workspace = workspaceQuery.data
  const canManage = workspace?.my_member.role === 'owner' || workspace?.my_member.role === 'admin'
  const isRefreshing =
    teamsQuery.isFetching || invitationsQuery.isFetching || workspaceQuery.isFetching || qualQuery.isFetching

  useEffect(() => {
    if (workspace?.team) {
      setEditTeamName(workspace.team.name)
      setEditTeamDesc(workspace.team.description || '')
    }
  }, [workspace?.team])

  function resetAddMemberForm() {
    setMemberEmail('')
    setMemberRole('member')
    setMemberDaily('0')
    setMemberMonthly('0')
  }

  function openEditMember(m: EnterpriseTeamMember) {
    setEditingMember(m)
    setEditMemberRole(m.role || 'member')
    setEditMemberStatus(m.status || 'active')
    setEditMemberDaily(String(m.daily_quota ?? 0))
    setEditMemberMonthly(String(m.monthly_quota ?? 0))
    setEditMemberNote(m.note || '')
  }

  async function reloadAll() {
    await Promise.all([
      teamsQuery.refetch(),
      invitationsQuery.refetch(),
      selectedTeamId > 0 ? workspaceQuery.refetch() : qualQuery.refetch(),
    ])
  }

  async function handleJoin(e: FormEvent) {
    e.preventDefault()
    if (!inviteCodeInput.trim() || joining) return
    setJoining(true)
    try {
      const tm = await teamsDomain.joinByInviteCode(inviteCodeInput.trim())
      setInviteCodeInput('')
      await queryClient.invalidateQueries({ queryKey: ['my-teams'] })
      setSelectedTeamId(tm.id)
      toast.notify({ title: isZh ? '已加入企业团队' : 'Joined team', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '加入团队失败' : 'Join failed'), tone: 'danger' })
    } finally {
      setJoining(false)
    }
  }

  async function handleApply(e: FormEvent) {
    e.preventDefault()
    if (!applyTeamName.trim() || applying) return
    setApplying(true)
    try {
      await teamsDomain.submitApplication({
        team_name: applyTeamName.trim(),
        apply_reason: applyReason.trim() || undefined,
      })
      setApplyTeamName('')
      setApplyReason('')
      await reloadAll()
      toast.notify({ title: isZh ? '企业团队申请已提交' : 'Application submitted', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '提交申请失败' : 'Apply failed'), tone: 'danger' })
    } finally {
      setApplying(false)
    }
  }

  async function handleAcceptInvitation(teamId: number) {
    if (invBusyId != null) return
    setInvBusyId(teamId)
    try {
      await teamsDomain.acceptInvitation(teamId)
      await reloadAll()
      toast.notify({ title: isZh ? '已接受团队邀请' : 'Invitation accepted', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '接受邀请失败' : 'Accept failed'), tone: 'danger' })
    } finally {
      setInvBusyId(null)
    }
  }

  async function handleDeclineInvitation(teamId: number) {
    if (invBusyId != null) return
    setInvBusyId(teamId)
    try {
      await teamsDomain.declineInvitation(teamId)
      await reloadAll()
      toast.notify({ title: isZh ? '已拒绝团队邀请' : 'Invitation declined', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '拒绝邀请失败' : 'Decline failed'), tone: 'danger' })
    } finally {
      setInvBusyId(null)
    }
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || !memberEmail.trim() || addingMember) return
    setAddingMember(true)
    try {
      await teamsDomain.addMember(selectedTeamId, {
        email: memberEmail.trim(),
        role: memberRole,
        daily_quota: Number(memberDaily) || 0,
        monthly_quota: Number(memberMonthly) || 0,
      })
      setAddMemberOpen(false)
      resetAddMemberForm()
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '已邀请成员' : 'Member invited', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '邀请失败' : 'Invite failed'), tone: 'danger' })
    } finally {
      setAddingMember(false)
    }
  }

  async function handleUpdateMember(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || !editingMember || savingMember) return
    setSavingMember(true)
    try {
      await teamsDomain.updateMember(selectedTeamId, editingMember.user_id, {
        role: editMemberRole,
        status: editMemberStatus,
        daily_quota: Number(editMemberDaily) || 0,
        monthly_quota: Number(editMemberMonthly) || 0,
        note: editMemberNote.trim(),
      })
      setEditingMember(null)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '成员配置已更新' : 'Member updated', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '更新成员失败' : 'Update failed'), tone: 'danger' })
    } finally {
      setSavingMember(false)
    }
  }

  async function handleRemoveMember(userId: number) {
    if (!selectedTeamId || removingMemberId != null) return
    setRemovingMemberId(userId)
    try {
      await teamsDomain.removeMember(selectedTeamId, userId)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '成员已移除' : 'Member removed', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '移除成员失败' : 'Remove failed'), tone: 'danger' })
    } finally {
      setRemovingMemberId(null)
    }
  }

  async function handleCreateTeamKey(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || !teamKeyName.trim() || creatingKey) return
    setCreatingKey(true)
    try {
      const res = await teamsDomain.createTeamKey(selectedTeamId, { name: teamKeyName.trim() })
      setCreatedKeySecret(res.api_key)
      setTeamKeyName('')
      setCreateKeyOpen(false)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '团队密钥已创建' : 'Team key created', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '创建密钥失败' : 'Create key failed'), tone: 'danger' })
    } finally {
      setCreatingKey(false)
    }
  }

  async function handleDeleteTeamKey(apiKeyId: number) {
    if (!selectedTeamId || deletingKeyId != null) return
    setDeletingKeyId(apiKeyId)
    try {
      await teamsDomain.deleteTeamKey(selectedTeamId, apiKeyId)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '团队密钥已删除' : 'Team key deleted', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '删除密钥失败' : 'Delete key failed'), tone: 'danger' })
    } finally {
      setDeletingKeyId(null)
    }
  }

  async function handleResetInviteCode() {
    if (!selectedTeamId || resettingInvite) return
    setResettingInvite(true)
    try {
      await teamsDomain.regenerateInviteCode(selectedTeamId)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '邀请码已重置' : 'Invite code regenerated', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '重置邀请码失败' : 'Reset failed'), tone: 'danger' })
    } finally {
      setResettingInvite(false)
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || savingSettings) return
    setSavingSettings(true)
    try {
      await teamsDomain.updateSettings(selectedTeamId, {
        name: editTeamName.trim(),
        description: editTeamDesc.trim(),
      })
      await reloadAll()
      toast.notify({ title: isZh ? '团队设置已保存' : 'Settings saved', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '保存设置失败' : 'Save failed'), tone: 'danger' })
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleExportUsageCSV() {
    if (!selectedTeamId || exportingCsv) return
    setExportingCsv(true)
    try {
      const blob = await teamsDomain.exportUsageCSV(selectedTeamId, period)
      saveBlob(blob, `team-${selectedTeamId}-${period}.csv`)
      toast.notify({ title: isZh ? '用量 CSV 已导出' : 'Usage CSV exported', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '导出失败' : 'Export failed'), tone: 'danger' })
    } finally {
      setExportingCsv(false)
    }
  }

  const qualGapMessage = useMemo(() => {
    const q = qualQuery.data
    if (!q || q.can_submit) return ''
    if (!q.self_apply_enabled) {
      return isZh ? '当前站点暂未开放自助创建企业团队申请。' : 'Self-service enterprise team applications are currently disabled.'
    }
    if (q.is_subsite_account) {
      return isZh ? '分站账号暂不支持自助申请创建企业团队。' : 'Subsite accounts cannot apply for an enterprise team.'
    }
    if (q.already_team_owner) {
      return isZh ? '您已拥有一个企业团队，暂不支持重复创建。' : 'You already own an enterprise team.'
    }
    const gaps: string[] = []
    if (!q.meets_recharge && q.min_total_recharged > 0) {
      gaps.push(
        isZh
          ? `累计充值需满 $${q.min_total_recharged.toFixed(2)}（当前 $${q.total_recharged.toFixed(2)}）`
          : `Cumulative recharge of $${q.min_total_recharged.toFixed(2)} required (current $${q.total_recharged.toFixed(2)})`,
      )
    }
    if (!q.meets_balance && q.required_fee > 0) {
      gaps.push(
        isZh
          ? `账户余额需满 $${q.required_fee.toFixed(2)} 开通费（当前 $${q.current_balance.toFixed(2)}）`
          : `Balance of $${q.required_fee.toFixed(2)} required (current $${q.current_balance.toFixed(2)})`,
      )
    }
    return gaps.join(isZh ? '；' : '; ') || (isZh ? '暂未满足企业团队申请条件。' : 'Team application requirements are not met yet.')
  }, [isZh, qualQuery.data])

  const headerActions = useMemo(
    () => (
      <div className="b3-row">
        {myTeams.length > 1 && (
          <PearlSelect
            size="sm"
            value={String(selectedTeamId)}
            ariaLabel={isZh ? '选择团队' : 'Select team'}
            options={myTeams.map((tm) => ({ value: String(tm.id), label: tm.name }))}
            onChange={(val) => setSelectedTeamId(Number(val))}
          />
        )}
        <button
          type="button"
          className="btn btn-secondary"
          disabled={isRefreshing}
          onClick={() => void reloadAll()}
        >
          <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : undefined} />
          <span>{t('team.workspace.refresh')}</span>
        </button>
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isRefreshing, isZh, myTeams, selectedTeamId, t],
  )

  return (
    <PearlAccountPage title={t('team.workspace.title')} actions={headerActions}>
      <div className="b3-stack">
        {/* Pending Invitations */}
        {invitations.length > 0 && (
          <section className="pearl-callout pearl-callout--accent b3-stack" data-testid="pending-invitations-banner">
            <strong>{t('team.workspace.invitations.title')}</strong>
            {invitations.map((inv) => (
              <div key={inv.team_id} className="b3-between b3-soft-box">
                <div>
                  <strong>{inv.team_name}</strong> · <span>{fmtRole(inv.role, isZh)}</span>
                </div>
                <div className="b3-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={invBusyId != null}
                    onClick={() => void handleAcceptInvitation(inv.team_id)}
                  >
                    {t('team.workspace.invitations.acceptBtn')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={invBusyId != null}
                    onClick={() => void handleDeclineInvitation(inv.team_id)}
                  >
                    {t('team.workspace.invitations.declineBtn')}
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}

        {teamsQuery.isLoading ? (
          <p style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{t('common.loading')}</p>
        ) : myTeams.length === 0 ? (
          /* Onboarding */
          <div className="b3-grid-2" style={{ alignItems: 'start' }}>
            <section className="pearl-account-surface b3-pad b3-stack">
              <h3 style={{ margin: 0, fontSize: 'var(--fs-title)' }}>{t('team.workspace.onboarding.joinTitle')}</h3>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {t('team.workspace.onboarding.joinDesc')}
              </p>
              <form onSubmit={(e) => void handleJoin(e)} className="b3-row">
                <input
                  type="text"
                  className="input font-mono"
                  style={{ flex: 1, textTransform: 'uppercase' }}
                  placeholder={t('team.workspace.onboarding.inviteCodePlaceholder')}
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={joining || !inviteCodeInput.trim()}
                >
                  {joining ? t('common.saving') : t('team.workspace.onboarding.joinBtn')}
                </button>
              </form>
            </section>

            <section className="pearl-account-surface b3-pad b3-stack">
              <h3 style={{ margin: 0, fontSize: 'var(--fs-title)' }}>{t('team.workspace.onboarding.applyTitle')}</h3>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {t('team.workspace.onboarding.applyDesc')}
              </p>
              {qualQuery.data?.latest_application?.status === 'pending' ? (
                <div className="pearl-callout pearl-callout--warning">
                  {t('team.workspace.onboarding.pendingBanner', {
                    name: qualQuery.data.latest_application.team_name,
                  })}
                </div>
              ) : (
                <form onSubmit={(e) => void handleApply(e)} className="b3-stack">
                  {qualGapMessage && (
                    <div className="pearl-callout pearl-callout--warning b3-between" role="status">
                      <span style={{ fontSize: 'var(--fs-sm)' }}>{qualGapMessage}</span>
                      {qualQuery.data && (!qualQuery.data.meets_recharge || !qualQuery.data.meets_balance) && (
                        <PlaneLink to="/purchase" className="btn btn-secondary btn-sm">
                          {isZh ? '前往充值' : 'Top Up'}
                        </PlaneLink>
                      )}
                    </div>
                  )}
                  <div className="b3-field">
                    <label>{t('team.workspace.onboarding.teamNameLabel')} *</label>
                    <input
                      type="text"
                      required
                      className="input"
                      disabled={applying || !qualQuery.data?.can_submit}
                      value={applyTeamName}
                      onChange={(e) => setApplyTeamName(e.target.value)}
                    />
                  </div>
                  <div className="b3-field">
                    <label>{t('team.workspace.onboarding.reasonLabel')}</label>
                    <textarea
                      rows={2}
                      className="input"
                      disabled={applying || !qualQuery.data?.can_submit}
                      value={applyReason}
                      onChange={(e) => setApplyReason(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={applying || !qualQuery.data?.can_submit || !applyTeamName.trim()}
                  >
                    {applying ? t('common.saving') : t('team.workspace.onboarding.submitApply')}
                  </button>
                </form>
              )}
            </section>
          </div>
        ) : workspace ? (
          /* Active Team Workspace */
          <div className="b3-stack">
            <div className="b3-grid-4">
              <div className="pearl-account-surface b3-pad">
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{isZh ? '团队主余额池' : 'Team Balance Pool'}</span>
                <div className="font-mono" style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }}>
                  ${workspace.team.owner_balance.toFixed(2)}
                </div>
              </div>
              <div className="pearl-account-surface b3-pad">
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{isZh ? '成员数' : 'Members'}</span>
                <div className="font-mono" style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }}>
                  {workspace.members.length} / {workspace.team.max_members}
                </div>
              </div>
              <div className="pearl-account-surface b3-pad">
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{isZh ? '今日消耗' : 'Today Cost'}</span>
                <div className="font-mono" style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }}>
                  ${workspace.team.today_cost.toFixed(4)}
                </div>
              </div>
              <div className="pearl-account-surface b3-pad">
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>{isZh ? '本月消耗' : 'Month Cost'}</span>
                <div className="font-mono" style={{ fontSize: 'var(--fs-kpi)', fontWeight: 600, marginTop: 4 }}>
                  ${workspace.team.month_cost.toFixed(4)}
                </div>
              </div>
            </div>

            {createdKeySecret && (
              <div className="pearl-account-surface b3-pad b3-between" role="status">
                <div style={{ minWidth: 0 }}>
                  <strong>{isZh ? '新建团队密钥（仅显示一次）：' : 'New team key (shown once):'}</strong>
                  <code className="font-mono" style={{ display: 'block', marginTop: 4, wordBreak: 'break-all' }}>
                    {createdKeySecret}
                  </code>
                </div>
                <div className="b3-row" style={{ gap: 6 }}>
                  <CopyActionButton
                    text={createdKeySecret}
                    label={t('common.copy')}
                    toastMessage={t('common.copied')}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={isZh ? '关闭提示' : 'Dismiss'}
                    title={isZh ? '关闭提示' : 'Dismiss'}
                    onClick={() => setCreatedKeySecret('')}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}

            <div className="b3-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'members'}
                className={tab === 'members' ? 'is-active' : ''}
                onClick={() => setTab('members')}
              >
                <Users size={14} style={{ marginRight: 6 }} />
                {isZh ? '成员管理' : 'Members'} ({workspace.members.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'keys'}
                className={tab === 'keys' ? 'is-active' : ''}
                onClick={() => setTab('keys')}
              >
                <KeyRound size={14} style={{ marginRight: 6 }} />
                {isZh ? '团队密钥' : 'Team Keys'} ({workspace.keys.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'usage'}
                className={tab === 'usage' ? 'is-active' : ''}
                onClick={() => setTab('usage')}
              >
                {isZh ? '成员用量' : 'Usage'}
              </button>
              {canManage && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'settings'}
                  className={tab === 'settings' ? 'is-active' : ''}
                  onClick={() => setTab('settings')}
                >
                  {isZh ? '团队设置' : 'Settings'}
                </button>
              )}
            </div>

            {tab === 'members' && (
              <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
                <div className="b3-between">
                  <strong>{workspace.team.name}</strong>
                  {canManage && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        resetAddMemberForm()
                        setAddMemberOpen(true)
                      }}
                    >
                      <Plus size={14} />
                      {isZh ? '邀请成员' : 'Add Member'}
                    </button>
                  )}
                </div>
                <div className="b3-table-wrap">
                  <table className="b3-table">
                    <thead>
                      <tr>
                        <th>{isZh ? '成员' : 'Member'}</th>
                        <th>{isZh ? '角色' : 'Role'}</th>
                        <th>{isZh ? '状态' : 'Status'}</th>
                        <th>{isZh ? '今日 / 本月' : 'Today / Month'}</th>
                        {canManage && <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.members.map((m) => {
                        const st = memberStatusMeta(m.status, isZh)
                        return (
                          <tr key={m.id}>
                            <td data-cell="primary" data-label={isZh ? '成员' : 'Member'}>
                              <div>{m.username || m.email}</div>
                              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{m.email}</div>
                            </td>
                            <td data-label={isZh ? '角色' : 'Role'}>
                              <UiBadge tone={m.role === 'owner' ? 'accent' : 'neutral'}>
                                {fmtRole(m.role, isZh)}
                              </UiBadge>
                            </td>
                            <td data-label={isZh ? '状态' : 'Status'}>
                              <UiBadge variant="dot" tone={st.tone}>
                                {st.label}
                              </UiBadge>
                            </td>
                            <td className="font-mono" data-label={isZh ? '今日 / 本月' : 'Today / Month'}>
                              ${m.today_used.toFixed(2)} / ${m.month_used.toFixed(2)}
                            </td>
                            {canManage && (
                              <td
                                style={{ textAlign: 'right' }}
                                data-cell="actions"
                                data-label={t('common.actions')}
                              >
                                {m.role !== 'owner' && (
                                  <div className="b3-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      aria-label={isZh ? `编辑成员 ${m.email}` : `Edit member ${m.email}`}
                                      title={isZh ? '编辑配额与角色' : 'Edit member'}
                                      onClick={() => openEditMember(m)}
                                    >
                                      <Pencil size={14} />
                                    </button>
                                    {removingMemberId === m.user_id ? (
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: 'var(--danger)' }}
                                        disabled
                                        aria-label={isZh ? '移除中' : 'Removing'}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    ) : (
                                      <UiPopconfirm
                                        tone="danger"
                                        title={isZh ? `移除成员 ${m.username || m.email}？` : `Remove ${m.username || m.email}?`}
                                        description={
                                          isZh
                                            ? '移除后该成员将失去团队共享额度和访问权限。'
                                            : 'This member will immediately lose team access and quota.'
                                        }
                                        confirmLabel={isZh ? '确认移除' : 'Remove'}
                                        cancelLabel={t('common.cancel')}
                                        loading={removingMemberId === m.user_id}
                                        disabled={removingMemberId != null}
                                        onConfirm={() => void handleRemoveMember(m.user_id)}
                                        trigger={
                                          <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            style={{ color: 'var(--danger)' }}
                                            aria-label={isZh ? `移除成员 ${m.email}` : `Remove member ${m.email}`}
                                            title={isZh ? '移除成员' : 'Remove member'}
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        }
                                      />
                                    )}
                                  </div>
                                )}
                              </td>
                            )}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'keys' && (
              <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
                <div className="b3-between">
                  <strong>{isZh ? '团队专属 API Keys' : 'Team API Keys'}</strong>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setTeamKeyName('')
                      setCreateKeyOpen(true)
                    }}
                  >
                    <Plus size={14} />
                    {isZh ? '创建团队密钥' : 'Create Key'}
                  </button>
                </div>
                {workspace.keys.length === 0 ? (
                  <div className="pearl-empty-cta" style={{ padding: '28px 16px' }}>
                    <KeyRound size={22} style={{ color: 'var(--muted)' }} />
                    <p style={{ margin: 0, fontSize: 'var(--fs-body)', fontWeight: 550 }}>
                      {isZh ? '暂无团队 API Key' : 'No team API keys yet'}
                    </p>
                    <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {isZh ? '创建团队专属密钥，统一使用团队余额池结算。' : 'Create a shared key billed against your team balance pool.'}
                    </p>
                  </div>
                ) : (
                  <div className="b3-table-wrap">
                    <table className="b3-table">
                      <thead>
                        <tr>
                          <th>{isZh ? '名称' : 'Name'}</th>
                          <th>{isZh ? '密钥' : 'Key'}</th>
                          <th>{isZh ? '成员' : 'Member'}</th>
                          <th>{isZh ? '已用' : 'Used'}</th>
                          <th style={{ textAlign: 'right' }}>{t('common.actions')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workspace.keys.map((k) => (
                          <tr key={k.id}>
                            <td data-cell="primary" data-label={isZh ? '名称' : 'Name'}>
                              {k.key_name}
                            </td>
                            <td className="font-mono" data-label={isZh ? '密钥' : 'Key'}>
                              {k.masked_key || '—'}
                            </td>
                            <td data-label={isZh ? '成员' : 'Member'}>
                              {k.member_email || k.member_username || '—'}
                            </td>
                            <td className="font-mono" data-label={isZh ? '已用' : 'Used'}>
                              ${k.quota_used.toFixed(4)}
                            </td>
                            <td
                              style={{ textAlign: 'right' }}
                              data-cell="actions"
                              data-label={t('common.actions')}
                            >
                              {deletingKeyId === k.api_key_id ? (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ color: 'var(--danger)' }}
                                  disabled
                                  aria-label={isZh ? '删除中' : 'Deleting'}
                                >
                                  <Trash2 size={14} />
                                </button>
                              ) : (
                                <UiPopconfirm
                                  tone="danger"
                                  title={isZh ? `删除团队密钥「${k.key_name}」？` : `Delete team key "${k.key_name}"?`}
                                  description={
                                    isZh
                                      ? '删除后使用该密钥的调用将立即失败且无法恢复。'
                                      : 'Requests using this key will fail immediately.'
                                  }
                                  confirmLabel={isZh ? '确认删除' : 'Delete'}
                                  cancelLabel={t('common.cancel')}
                                  loading={deletingKeyId === k.api_key_id}
                                  disabled={deletingKeyId != null}
                                  onConfirm={() => void handleDeleteTeamKey(k.api_key_id)}
                                  trigger={
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ color: 'var(--danger)' }}
                                      aria-label={isZh ? `删除密钥 ${k.key_name}` : `Delete key ${k.key_name}`}
                                      title={isZh ? '删除密钥' : 'Delete key'}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  }
                                />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {tab === 'usage' && (
              <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
                <div className="b3-between">
                  <div className="b3-row">
                    {(['today', 'month', '30d'] as TeamUsagePeriod[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`b3-pill${period === p ? ' is-active' : ''}`}
                        onClick={() => setPeriod(p)}
                      >
                        {fmtPeriod(p, isZh)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={exportingCsv}
                    onClick={() => void handleExportUsageCSV()}
                  >
                    <Download size={14} />
                    {exportingCsv ? (isZh ? '导出中…' : 'Exporting…') : 'CSV'}
                  </button>
                </div>
                {workspace.usage_stats.length === 0 ? (
                  <p style={{ textAlign: 'center', padding: '28px 12px', color: 'var(--muted)', fontSize: 'var(--fs-body)', margin: 0 }}>
                    {isZh ? '当前统计周期暂无成员用量记录' : 'No member usage records for this period'}
                  </p>
                ) : (
                  <div className="b3-table-wrap">
                    <table className="b3-table">
                      <thead>
                        <tr>
                          <th>{isZh ? '成员' : 'Member'}</th>
                          <th>{isZh ? '请求数' : 'Requests'}</th>
                          <th>Tokens</th>
                          <th>{isZh ? '消耗' : 'Cost'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workspace.usage_stats.map((st) => (
                          <tr key={st.user_id}>
                            <td data-cell="primary" data-label={isZh ? '成员' : 'Member'}>
                              {st.email || st.username}
                            </td>
                            <td className="font-mono" data-label={isZh ? '请求数' : 'Requests'}>
                              {st.requests.toLocaleString()}
                            </td>
                            <td className="font-mono" data-label="Tokens">
                              {st.total_tokens.toLocaleString()}
                            </td>
                            <td className="font-mono" data-label={isZh ? '消耗' : 'Cost'}>
                              ${st.actual_cost.toFixed(4)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {tab === 'settings' && canManage && (
              <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
                <div className="b3-soft-box b3-between">
                  <div>
                    <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {isZh ? '团队邀请码' : 'Invite Code'}
                    </span>
                    <div className="font-mono" style={{ fontSize: 'var(--fs-subtitle)', fontWeight: 600 }}>
                      {workspace.team.invite_code}
                    </div>
                  </div>
                  <div className="b3-row">
                    <CopyActionButton
                      text={workspace.team.invite_code}
                      iconOnly
                      ariaLabel={isZh ? '复制邀请码' : 'Copy invite code'}
                      toastMessage={t('common.copied')}
                    />
                    {resettingInvite ? (
                      <button type="button" className="btn btn-secondary btn-sm" disabled>
                        {isZh ? '重置中…' : 'Resetting…'}
                      </button>
                    ) : (
                      <UiPopconfirm
                        tone="danger"
                        title={isZh ? '重置团队邀请码？' : 'Reset team invite code?'}
                        description={
                          isZh
                            ? '旧邀请码将立即失效，需要使用新邀请码邀请成员加入。'
                            : 'The current invite code will stop working immediately.'
                        }
                        confirmLabel={isZh ? '确认重置' : 'Reset'}
                        cancelLabel={t('common.cancel')}
                        loading={resettingInvite}
                        disabled={resettingInvite}
                        onConfirm={() => void handleResetInviteCode()}
                        trigger={
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={isZh ? '重置团队邀请码' : 'Reset invite code'}
                          >
                            {isZh ? '重置' : 'Reset'}
                          </button>
                        }
                      />
                    )}
                  </div>
                </div>
                <form onSubmit={(e) => void handleSaveSettings(e)} className="b3-stack" style={{ maxWidth: 460 }}>
                  <div className="b3-field">
                    <label>{isZh ? '团队名称' : 'Team Name'}</label>
                    <input
                      type="text"
                      className="input"
                      required
                      value={editTeamName}
                      onChange={(e) => setEditTeamName(e.target.value)}
                    />
                  </div>
                  <div className="b3-field">
                    <label>{isZh ? '描述' : 'Description'}</label>
                    <textarea
                      rows={3}
                      className="input"
                      value={editTeamDesc}
                      onChange={(e) => setEditTeamDesc(e.target.value)}
                    />
                  </div>
                  <div>
                    <button type="submit" className="btn btn-primary" disabled={savingSettings}>
                      {savingSettings ? t('common.saving') : t('common.save')}
                    </button>
                  </div>
                </form>
                <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                  {isZh ? '创建时间：' : 'Created: '}
                  {formatDateTime(workspace.team.created_at)}
                </p>
              </section>
            )}
          </div>
        ) : null}
      </div>

      {/* Add Member Dialog */}
      <UiDialog
        open={addMemberOpen}
        onOpenChange={(next) => {
          if (!next && addingMember) return
          setAddMemberOpen(next)
          if (!next) resetAddMemberForm()
        }}
        title={isZh ? '邀请成员' : 'Invite Member'}
        className="pearl-dialog-top"
        preventClose={addingMember}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={addingMember}
              onClick={() => {
                setAddMemberOpen(false)
                resetAddMemberForm()
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="team-add-member-form"
              className="btn btn-primary"
              disabled={addingMember || !memberEmail.trim()}
            >
              {addingMember ? t('common.saving') : isZh ? '发送邀请' : 'Invite'}
            </button>
          </div>
        }
      >
        <form id="team-add-member-form" onSubmit={(e) => void handleAddMember(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '用户邮箱' : 'User Email'} *</label>
            <input
              type="email"
              required
              className="input"
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
            />
          </div>
          <div className="b3-grid-2">
            <div className="b3-field">
              <label>{isZh ? '日限额 (USD)' : 'Daily Quota'}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={memberDaily}
                onChange={(e) => setMemberDaily(e.target.value)}
              />
            </div>
            <div className="b3-field">
              <label>{isZh ? '月限额 (USD)' : 'Monthly Quota'}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={memberMonthly}
                onChange={(e) => setMemberMonthly(e.target.value)}
              />
            </div>
          </div>
          <div className="b3-field">
            <label>{isZh ? '角色' : 'Role'}</label>
            <PearlSelect
              value={memberRole}
              ariaLabel={isZh ? '角色' : 'Role'}
              style={{ width: '100%' }}
              options={[
                { value: 'member', label: fmtRole('member', isZh) },
                { value: 'admin', label: fmtRole('admin', isZh) },
              ]}
              onChange={(val) => setMemberRole(val)}
            />
          </div>
        </form>
      </UiDialog>

      {/* Edit Member Right Drawer */}
      <UiDrawer
        side="right"
        open={Boolean(editingMember)}
        onOpenChange={(next) => {
          if (!next && savingMember) return
          if (!next) setEditingMember(null)
        }}
        preventClose={savingMember}
        title={isZh ? '编辑团队成员' : 'Edit Team Member'}
        description={editingMember ? `${editingMember.username || editingMember.email} (${editingMember.email})` : undefined}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={savingMember}
              onClick={() => setEditingMember(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="team-edit-member-form"
              className="btn btn-primary"
              disabled={savingMember}
            >
              {savingMember ? t('common.saving') : t('common.save')}
            </button>
          </div>
        }
      >
        <form id="team-edit-member-form" onSubmit={(e) => void handleUpdateMember(e)} className="b3-stack">
          <div className="b3-grid-2">
            <div className="b3-field">
              <label>{isZh ? '角色' : 'Role'}</label>
              <PearlSelect
                value={editMemberRole}
                ariaLabel={isZh ? '角色' : 'Role'}
                style={{ width: '100%' }}
                options={[
                  { value: 'member', label: fmtRole('member', isZh) },
                  { value: 'admin', label: fmtRole('admin', isZh) },
                ]}
                onChange={setEditMemberRole}
              />
            </div>
            <div className="b3-field">
              <label>{isZh ? '状态' : 'Status'}</label>
              <PearlSelect
                value={editMemberStatus}
                ariaLabel={isZh ? '状态' : 'Status'}
                style={{ width: '100%' }}
                options={[
                  { value: 'active', label: isZh ? '正常' : 'Active' },
                  { value: 'disabled', label: isZh ? '已停用' : 'Disabled' },
                ]}
                onChange={setEditMemberStatus}
              />
            </div>
          </div>
          <div className="b3-grid-2">
            <div className="b3-field">
              <label>{isZh ? '日限额 (USD，0 为不限)' : 'Daily Quota (0 = unlimited)'}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={editMemberDaily}
                onChange={(e) => setEditMemberDaily(e.target.value)}
              />
            </div>
            <div className="b3-field">
              <label>{isZh ? '月限额 (USD，0 为不限)' : 'Monthly Quota (0 = unlimited)'}</label>
              <input
                type="number"
                min="0"
                step="0.01"
                className="input"
                value={editMemberMonthly}
                onChange={(e) => setEditMemberMonthly(e.target.value)}
              />
            </div>
          </div>
          <div className="b3-field">
            <label>{isZh ? '备注' : 'Note'}</label>
            <input
              type="text"
              className="input"
              value={editMemberNote}
              onChange={(e) => setEditMemberNote(e.target.value)}
            />
          </div>
        </form>
      </UiDrawer>

      {/* Create Team Key Dialog */}
      <UiDialog
        open={createKeyOpen}
        onOpenChange={(next) => {
          if (!next && creatingKey) return
          setCreateKeyOpen(next)
          if (!next) setTeamKeyName('')
        }}
        title={isZh ? '创建团队密钥' : 'Create Team Key'}
        className="pearl-dialog-top"
        preventClose={creatingKey}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creatingKey}
              onClick={() => {
                setCreateKeyOpen(false)
                setTeamKeyName('')
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="team-create-key-form"
              className="btn btn-primary"
              disabled={creatingKey || !teamKeyName.trim()}
            >
              {creatingKey ? t('common.saving') : t('common.create')}
            </button>
          </div>
        }
      >
        <form id="team-create-key-form" onSubmit={(e) => void handleCreateTeamKey(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '密钥名称' : 'Key Name'} *</label>
            <input
              type="text"
              required
              className="input"
              value={teamKeyName}
              onChange={(e) => setTeamKeyName(e.target.value)}
            />
          </div>
        </form>
      </UiDialog>
    </PearlAccountPage>
  )
}

export function TeamWorkspacePage() {
  return (
    <PearlWorkspaceShell>
      <TeamWorkspaceContent />
    </PearlWorkspaceShell>
  )
}
