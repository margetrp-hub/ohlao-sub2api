import { apiBlobRequest, apiRequest } from '../transport'

export type TeamUsagePeriod = 'today' | 'month' | '30d'

export interface EnterpriseTeam {
  id: number
  name: string
  description: string
  owner_user_id: number
  owner_email?: string
  owner_balance: number
  status: string
  discount_rate: number
  max_members: number
  allowed_group_ids: number[]
  invite_code: string
  member_count?: number
  my_role?: string
  today_cost: number
  month_cost: number
  created_at: string
}

export interface EnterpriseTeamMember {
  id: number
  team_id: number
  user_id: number
  email: string
  username: string
  role: string
  status: string
  daily_quota: number
  monthly_quota: number
  note: string
  today_used: number
  month_used: number
  key_count: number
  joined_at: string
}

export interface EnterpriseTeamInvitation {
  team_id: number
  team_name: string
  owner_email?: string
  role: string
  daily_quota: number
  monthly_quota: number
  note?: string
  invited_at: string
}

export interface EnterpriseTeamKey {
  id: number
  team_id: number
  member_user_id: number
  member_email?: string
  member_username?: string
  api_key_id: number
  key_name: string
  masked_key?: string
  group_id?: number | null
  group_name?: string
  status: string
  quota: number
  quota_used: number
  rate_limit_1d: number
  usage_1d: number
  last_used_at?: string | null
  created_at: string
}

export interface TeamMemberUsageStat {
  user_id: number
  email: string
  username: string
  role: string
  requests: number
  total_tokens: number
  actual_cost: number
  daily_quota: number
  monthly_quota: number
}

export interface TeamApplication {
  id: number
  team_name: string
  apply_reason: string
  status: string
  review_note: string
  fee_refunded_at?: string | null
  created_at: string
}

export interface TeamQualificationStatus {
  self_apply_enabled: boolean
  auto_approve: boolean
  is_subsite_account: boolean
  already_team_owner: boolean
  total_recharged: number
  min_total_recharged: number
  meets_recharge: boolean
  current_balance: number
  required_fee: number
  meets_balance: boolean
  can_submit: boolean
  latest_application?: TeamApplication | null
}

export interface TeamWorkspaceView {
  team: EnterpriseTeam
  my_member: EnterpriseTeamMember
  members: EnterpriseTeamMember[]
  keys: EnterpriseTeamKey[]
  usage_stats: TeamMemberUsageStat[]
  usage_period: TeamUsagePeriod | string
}

export const teamsDomain = {
  getQualification(signal?: AbortSignal): Promise<TeamQualificationStatus> {
    return apiRequest<TeamQualificationStatus>('/teams/apply/qualification', { signal })
  },
  submitApplication(payload: { team_name: string; apply_reason?: string }): Promise<{ application: TeamApplication; team?: EnterpriseTeam | null }> {
    return apiRequest('/teams/apply', { method: 'POST', body: payload })
  },
  joinByInviteCode(invite_code: string): Promise<EnterpriseTeam> {
    return apiRequest<EnterpriseTeam>('/teams/join', { method: 'POST', body: { invite_code } })
  },
  async listMyTeams(signal?: AbortSignal): Promise<EnterpriseTeam[]> {
    const res = await apiRequest<{ items: EnterpriseTeam[] }>('/teams', { signal })
    return res?.items || []
  },
  async listMyInvitations(signal?: AbortSignal): Promise<EnterpriseTeamInvitation[]> {
    const res = await apiRequest<{ items: EnterpriseTeamInvitation[] }>('/teams/invitations', { signal })
    return res?.items || []
  },
  acceptInvitation(teamId: number): Promise<EnterpriseTeam> {
    return apiRequest<EnterpriseTeam>(`/teams/${teamId}/invitations/accept`, { method: 'POST' })
  },
  declineInvitation(teamId: number): Promise<void> {
    return apiRequest<void>(`/teams/${teamId}/invitations/decline`, { method: 'POST' })
  },
  getWorkspace(teamId: number, period: TeamUsagePeriod = 'month', signal?: AbortSignal): Promise<TeamWorkspaceView> {
    return apiRequest<TeamWorkspaceView>(`/teams/${teamId}`, { params: { period }, signal })
  },
  updateSettings(teamId: number, payload: { name?: string; description?: string; allowed_group_ids?: number[] }): Promise<EnterpriseTeam> {
    return apiRequest<EnterpriseTeam>(`/teams/${teamId}`, { method: 'PUT', body: payload })
  },
  async regenerateInviteCode(teamId: number): Promise<string> {
    const res = await apiRequest<{ invite_code: string }>(`/teams/${teamId}/invite-code`, { method: 'POST' })
    return res.invite_code
  },
  addMember(
    teamId: number,
    payload: { email: string; role?: string; daily_quota?: number; monthly_quota?: number; note?: string },
  ): Promise<EnterpriseTeamMember> {
    return apiRequest<EnterpriseTeamMember>(`/teams/${teamId}/members`, { method: 'POST', body: payload })
  },
  updateMember(
    teamId: number,
    userId: number,
    payload: { role?: string; status?: string; daily_quota?: number; monthly_quota?: number; note?: string },
  ): Promise<EnterpriseTeamMember> {
    return apiRequest<EnterpriseTeamMember>(`/teams/${teamId}/members/${userId}`, {
      method: 'PUT',
      body: payload,
    })
  },
  removeMember(teamId: number, userId: number): Promise<void> {
    return apiRequest<void>(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' })
  },
  createTeamKey(
    teamId: number,
    payload: { member_user_id?: number; name: string; group_id?: number | null },
  ): Promise<{ team_key: EnterpriseTeamKey; api_key: string }> {
    return apiRequest(`/teams/${teamId}/keys`, { method: 'POST', body: payload })
  },
  deleteTeamKey(teamId: number, keyId: number): Promise<void> {
    return apiRequest<void>(`/teams/${teamId}/keys/${keyId}`, { method: 'DELETE' })
  },
  exportUsageCSV(teamId: number, period: TeamUsagePeriod = 'month'): Promise<Blob> {
    return apiBlobRequest(`/teams/${teamId}/usage/export`, { params: { period } })
  },
}
