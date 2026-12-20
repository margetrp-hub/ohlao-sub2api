import { apiClient } from './client'

export type TeamStatus = 'pending' | 'active' | 'suspended' | 'closed'
export type TeamRole = 'owner' | 'admin' | 'member'
export type TeamMemberStatus = 'active' | 'invited' | 'disabled'
export type TeamUsagePeriod = 'today' | 'month' | '30d'

export interface EnterpriseTeam {
  id: number
  name: string
  description: string
  owner_user_id: number
  owner_email?: string
  owner_username?: string
  owner_balance: number
  status: TeamStatus | string
  discount_rate: number
  max_members: number
  allowed_group_ids: number[]
  invite_code: string
  qualification_type: string
  fee_amount: number
  member_count?: number
  my_role?: TeamRole | string
  today_cost: number
  month_cost: number
  created_at: string
  updated_at: string
}

export interface EnterpriseTeamMember {
  id: number
  team_id: number
  user_id: number
  email: string
  username: string
  role: TeamRole | string
  status: TeamMemberStatus | string
  daily_quota: number
  monthly_quota: number
  note: string
  today_used: number
  month_used: number
  key_count: number
  joined_at: string
  updated_at: string
}

export interface EnterpriseTeamInvitation {
  team_id: number
  team_name: string
  owner_email?: string
  role: TeamRole | string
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
  role: TeamRole | string
  requests: number
  total_tokens: number
  actual_cost: number
  daily_quota: number
  monthly_quota: number
}

export interface TeamApplication {
  id: number
  user_id: number
  user_email?: string
  username?: string
  team_name: string
  apply_reason: string
  qualification_type: string
  fee_amount: number
  fee_refunded_at?: string | null
  status: 'pending' | 'approved' | 'rejected' | string
  review_note: string
  reviewed_by?: number | null
  reviewed_at?: string | null
  team_id?: number | null
  created_at: string
  updated_at: string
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

export async function getApplyQualification(): Promise<TeamQualificationStatus> {
  const { data } = await apiClient.get<TeamQualificationStatus>('/teams/apply/qualification')
  return data
}

export async function submitApplication(payload: {
  team_name: string
  apply_reason?: string
}): Promise<{ application: TeamApplication; team?: EnterpriseTeam | null }> {
  const { data } = await apiClient.post<{ application: TeamApplication; team?: EnterpriseTeam | null }>(
    '/teams/apply',
    payload,
  )
  return data
}

export async function joinByInviteCode(invite_code: string): Promise<EnterpriseTeam> {
  const { data } = await apiClient.post<EnterpriseTeam>('/teams/join', { invite_code })
  return data
}

export async function listMyTeams(): Promise<EnterpriseTeam[]> {
  const { data } = await apiClient.get<{ items: EnterpriseTeam[] }>('/teams')
  return data?.items || []
}

export async function listMyInvitations(): Promise<EnterpriseTeamInvitation[]> {
  const { data } = await apiClient.get<{ items: EnterpriseTeamInvitation[] }>('/teams/invitations')
  return data?.items || []
}

export async function acceptInvitation(teamId: number): Promise<EnterpriseTeam> {
  const { data } = await apiClient.post<EnterpriseTeam>(`/teams/${teamId}/invitations/accept`)
  return data
}

export async function declineInvitation(teamId: number): Promise<void> {
  await apiClient.post(`/teams/${teamId}/invitations/decline`)
}

export async function getTeamWorkspace(
  teamId: number,
  period: TeamUsagePeriod = 'month',
): Promise<TeamWorkspaceView> {
  const { data } = await apiClient.get<TeamWorkspaceView>(`/teams/${teamId}`, {
    params: { period },
  })
  return data
}

export async function updateTeamSettings(
  teamId: number,
  payload: { name?: string; description?: string; allowed_group_ids?: number[] },
): Promise<EnterpriseTeam> {
  const { data } = await apiClient.put<EnterpriseTeam>(`/teams/${teamId}`, payload)
  return data
}

export async function regenerateInviteCode(teamId: number): Promise<string> {
  const { data } = await apiClient.post<{ invite_code: string }>(`/teams/${teamId}/invite-code`)
  return data.invite_code
}

export async function addMember(
  teamId: number,
  payload: {
    email: string
    role?: string
    daily_quota?: number
    monthly_quota?: number
    note?: string
  },
): Promise<EnterpriseTeamMember> {
  const { data } = await apiClient.post<EnterpriseTeamMember>(`/teams/${teamId}/members`, payload)
  return data
}

export async function updateMember(
  teamId: number,
  userId: number,
  payload: {
    role?: string
    status?: string
    daily_quota?: number
    monthly_quota?: number
    note?: string
  },
): Promise<EnterpriseTeamMember> {
  const { data } = await apiClient.put<EnterpriseTeamMember>(`/teams/${teamId}/members/${userId}`, payload)
  return data
}

export async function removeMember(teamId: number, userId: number): Promise<void> {
  await apiClient.delete(`/teams/${teamId}/members/${userId}`)
}

export async function createTeamKey(
  teamId: number,
  payload: { member_user_id?: number; name: string; group_id?: number | null },
): Promise<{ team_key: EnterpriseTeamKey; api_key: string }> {
  const { data } = await apiClient.post<{ team_key: EnterpriseTeamKey; api_key: string }>(
    `/teams/${teamId}/keys`,
    payload,
  )
  return data
}

export async function deleteTeamKey(teamId: number, keyId: number): Promise<void> {
  await apiClient.delete(`/teams/${teamId}/keys/${keyId}`)
}

export async function exportUsageCSV(teamId: number, period: TeamUsagePeriod = 'month'): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`/teams/${teamId}/usage/export`, {
    params: { period },
    responseType: 'blob',
  })
  return data
}

export const teamsAPI = {
  getApplyQualification,
  submitApplication,
  joinByInviteCode,
  listMyTeams,
  listMyInvitations,
  acceptInvitation,
  declineInvitation,
  getTeamWorkspace,
  updateTeamSettings,
  regenerateInviteCode,
  addMember,
  updateMember,
  removeMember,
  createTeamKey,
  deleteTeamKey,
  exportUsageCSV,
}

export default teamsAPI
