/**
 * /team — 1:1 mirror of Vue TeamWorkspaceView.vue (invitations banner, join/apply onboarding, members/keys/usage/settings).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, KeyRound, Plus, RefreshCw, Trash2, Users } from 'lucide-react'
import { UiBadge, UiDialog, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlSelect } from '@/components/PearlSelect'
import { teamsDomain, type TeamUsagePeriod } from '@/api/domains/teams'
import { saveBlob } from '@/api/domains/batchImage'
import { formatDateTime } from '@/lib/format'

type TeamTab = 'members' | 'keys' | 'usage' | 'settings'

function TeamWorkspaceContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()

  const [selectedTeamId, setSelectedTeamId] = useState<number>(0)
  const [tab, setTab] = useState<TeamTab>('members')
  const [period, setPeriod] = useState<TeamUsagePeriod>('month')
  const [submitting, setSubmitting] = useState(false)

  // Onboarding
  const [inviteCodeInput, setInviteCodeInput] = useState('')
  const [applyTeamName, setApplyTeamName] = useState('')
  const [applyReason, setApplyReason] = useState('')

  // Modals
  const [addMemberOpen, setAddMemberOpen] = useState(false)
  const [memberEmail, setMemberEmail] = useState('')
  const [memberRole, setMemberRole] = useState('member')
  const [memberDaily, setMemberDaily] = useState('0')
  const [memberMonthly, setMemberMonthly] = useState('0')

  const [createKeyOpen, setCreateKeyOpen] = useState(false)
  const [teamKeyName, setTeamKeyName] = useState('')
  const [createdKeySecret, setCreatedKeySecret] = useState('')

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

  useEffect(() => {
    if (workspace?.team) {
      setEditTeamName(workspace.team.name)
      setEditTeamDesc(workspace.team.description || '')
    }
  }, [workspace?.team])

  async function reloadAll() {
    await Promise.all([
      teamsQuery.refetch(),
      invitationsQuery.refetch(),
      selectedTeamId > 0 ? workspaceQuery.refetch() : qualQuery.refetch(),
    ])
  }

  async function handleJoin() {
    if (!inviteCodeInput.trim() || submitting) return
    setSubmitting(true)
    try {
      const tm = await teamsDomain.joinByInviteCode(inviteCodeInput.trim())
      setInviteCodeInput('')
      await queryClient.invalidateQueries({ queryKey: ['my-teams'] })
      setSelectedTeamId(tm.id)
      toast.notify({ title: isZh ? '已加入企业团队' : 'Joined team', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Join failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleApply(e: FormEvent) {
    e.preventDefault()
    if (!applyTeamName.trim() || submitting) return
    setSubmitting(true)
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
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Apply failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAddMember(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || !memberEmail.trim() || submitting) return
    setSubmitting(true)
    try {
      await teamsDomain.addMember(selectedTeamId, {
        email: memberEmail.trim(),
        role: memberRole,
        daily_quota: Number(memberDaily) || 0,
        monthly_quota: Number(memberMonthly) || 0,
      })
      setAddMemberOpen(false)
      setMemberEmail('')
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '已邀请成员' : 'Member invited', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreateTeamKey(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || !teamKeyName.trim() || submitting) return
    setSubmitting(true)
    try {
      const res = await teamsDomain.createTeamKey(selectedTeamId, { name: teamKeyName.trim() })
      setCreatedKeySecret(res.api_key)
      setTeamKeyName('')
      setCreateKeyOpen(false)
      await workspaceQuery.refetch()
      toast.notify({ title: isZh ? '团队密钥已创建' : 'Team key created', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Failed',
        tone: 'danger',
      })
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault()
    if (!selectedTeamId || submitting) return
    setSubmitting(true)
    try {
      await teamsDomain.updateSettings(selectedTeamId, {
        name: editTeamName.trim(),
        description: editTeamDesc.trim(),
      })
      await reloadAll()
      toast.notify({ title: isZh ? '团队设置已保存' : 'Settings saved', tone: 'success' })
    } finally {
      setSubmitting(false)
    }
  }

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
        <button type="button" className="btn btn-secondary" onClick={() => void reloadAll()}>
          <RefreshCw size={15} />
          <span>{t('team.workspace.refresh')}</span>
        </button>
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myTeams, selectedTeamId, t],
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
                  <strong>{inv.team_name}</strong> · <span>{inv.role}</span>
                </div>
                <div className="b3-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() =>
                      void teamsDomain.acceptInvitation(inv.team_id).then(() => reloadAll())
                    }
                  >
                    {t('team.workspace.invitations.acceptBtn')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      void teamsDomain.declineInvitation(inv.team_id).then(() => reloadAll())
                    }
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
          <div className="b3-grid-2">
            <section className="pearl-account-surface b3-pad b3-stack">
              <h3 style={{ margin: 0, fontSize: 'var(--fs-title)' }}>{t('team.workspace.onboarding.joinTitle')}</h3>
              <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                {t('team.workspace.onboarding.joinDesc')}
              </p>
              <div className="b3-row">
                <input
                  type="text"
                  className="input font-mono"
                  style={{ flex: 1, textTransform: 'uppercase' }}
                  placeholder={t('team.workspace.onboarding.inviteCodePlaceholder')}
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={submitting || !inviteCodeInput.trim()}
                  onClick={() => void handleJoin()}
                >
                  {t('team.workspace.onboarding.joinBtn')}
                </button>
              </div>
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
                  <div className="b3-field">
                    <label>{t('team.workspace.onboarding.teamNameLabel')} *</label>
                    <input
                      type="text"
                      required
                      className="input"
                      value={applyTeamName}
                      onChange={(e) => setApplyTeamName(e.target.value)}
                    />
                  </div>
                  <div className="b3-field">
                    <label>{t('team.workspace.onboarding.reasonLabel')}</label>
                    <textarea
                      rows={2}
                      className="input"
                      value={applyReason}
                      onChange={(e) => setApplyReason(e.target.value)}
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting || !qualQuery.data?.can_submit || !applyTeamName.trim()}
                  >
                    {t('team.workspace.onboarding.submitApply')}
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
                <div>
                  <strong>{isZh ? '新建团队密钥（仅显示一次）：' : 'New team key (shown once):'}</strong>
                  <code className="font-mono" style={{ display: 'block', marginTop: 4 }}>
                    {createdKeySecret}
                  </code>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(createdKeySecret)
                    toast.notify({ title: t('common.copied'), tone: 'success' })
                  }}
                >
                  <Copy size={14} />
                </button>
              </div>
            )}

            <div className="b3-tabs" role="tablist">
              <button type="button" className={tab === 'members' ? 'is-active' : ''} onClick={() => setTab('members')}>
                <Users size={14} style={{ marginRight: 6 }} />
                {isZh ? '成员管理' : 'Members'} ({workspace.members.length})
              </button>
              <button type="button" className={tab === 'keys' ? 'is-active' : ''} onClick={() => setTab('keys')}>
                <KeyRound size={14} style={{ marginRight: 6 }} />
                {isZh ? '团队密钥' : 'Team Keys'} ({workspace.keys.length})
              </button>
              <button type="button" className={tab === 'usage' ? 'is-active' : ''} onClick={() => setTab('usage')}>
                {isZh ? '成员用量' : 'Usage'}
              </button>
              {canManage && (
                <button type="button" className={tab === 'settings' ? 'is-active' : ''} onClick={() => setTab('settings')}>
                  {isZh ? '团队设置' : 'Settings'}
                </button>
              )}
            </div>

            {tab === 'members' && (
              <section className="pearl-account-surface b3-pad b3-stack">
                <div className="b3-between">
                  <strong>{workspace.team.name}</strong>
                  {canManage && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddMemberOpen(true)}>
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
                      {workspace.members.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <div>{m.username || m.email}</div>
                            <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{m.email}</div>
                          </td>
                          <td>
                            <UiBadge tone="neutral">{m.role}</UiBadge>
                          </td>
                          <td>{m.status}</td>
                          <td className="font-mono">
                            ${m.today_used.toFixed(2)} / ${m.month_used.toFixed(2)}
                          </td>
                          {canManage && (
                            <td style={{ textAlign: 'right' }}>
                              {m.role !== 'owner' && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ color: 'var(--danger)' }}
                                  onClick={() =>
                                    void teamsDomain
                                      .removeMember(selectedTeamId, m.user_id)
                                      .then(() => workspaceQuery.refetch())
                                  }
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'keys' && (
              <section className="pearl-account-surface b3-pad b3-stack">
                <div className="b3-between">
                  <strong>{isZh ? '团队专属 API Keys' : 'Team API Keys'}</strong>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateKeyOpen(true)}>
                    <Plus size={14} />
                    {isZh ? '创建团队密钥' : 'Create Key'}
                  </button>
                </div>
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
                          <td>{k.key_name}</td>
                          <td className="font-mono">{k.masked_key || '—'}</td>
                          <td>{k.member_email || k.member_username || '—'}</td>
                          <td className="font-mono">${k.quota_used.toFixed(4)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ color: 'var(--danger)' }}
                              onClick={() =>
                                void teamsDomain
                                  .deleteTeamKey(selectedTeamId, k.api_key_id)
                                  .then(() => workspaceQuery.refetch())
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'usage' && (
              <section className="pearl-account-surface b3-pad b3-stack">
                <div className="b3-between">
                  <div className="b3-row">
                    {(['today', 'month', '30d'] as TeamUsagePeriod[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={`b3-pill${period === p ? ' is-active' : ''}`}
                        onClick={() => setPeriod(p)}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      void teamsDomain
                        .exportUsageCSV(selectedTeamId, period)
                        .then((blob) => saveBlob(blob, `team-${selectedTeamId}-${period}.csv`))
                    }
                  >
                    <Download size={14} />
                    CSV
                  </button>
                </div>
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
                          <td>{st.email || st.username}</td>
                          <td className="font-mono">{st.requests.toLocaleString()}</td>
                          <td className="font-mono">{st.total_tokens.toLocaleString()}</td>
                          <td className="font-mono">${st.actual_cost.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {tab === 'settings' && canManage && (
              <section className="pearl-account-surface b3-pad b3-stack">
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
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        void navigator.clipboard.writeText(workspace.team.invite_code)
                        toast.notify({ title: t('common.copied'), tone: 'success' })
                      }}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        void teamsDomain
                          .regenerateInviteCode(selectedTeamId)
                          .then(() => workspaceQuery.refetch())
                      }
                    >
                      {isZh ? '重置' : 'Reset'}
                    </button>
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
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {t('common.save')}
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

      <UiDialog open={addMemberOpen} onOpenChange={setAddMemberOpen} title={isZh ? '邀请成员' : 'Invite Member'}>
        <form onSubmit={(e) => void handleAddMember(e)} className="b3-stack">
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
                className="input"
                value={memberDaily}
                onChange={(e) => setMemberDaily(e.target.value)}
              />
            </div>
            <div className="b3-field">
              <label>{isZh ? '月限额 (USD)' : 'Monthly Quota'}</label>
              <input
                type="number"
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
                { value: 'member', label: 'member' },
                { value: 'admin', label: 'admin' },
              ]}
              onChange={(val) => setMemberRole(val)}
            />
          </div>
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setAddMemberOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {isZh ? '发送邀请' : 'Invite'}
            </button>
          </div>
        </form>
      </UiDialog>

      <UiDialog open={createKeyOpen} onOpenChange={setCreateKeyOpen} title={isZh ? '创建团队密钥' : 'Create Team Key'}>
        <form onSubmit={(e) => void handleCreateTeamKey(e)} className="b3-stack">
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
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateKeyOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {t('common.create')}
            </button>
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
