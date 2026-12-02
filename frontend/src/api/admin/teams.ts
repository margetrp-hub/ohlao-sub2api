import { apiClient } from '../client'
import type { PaginatedResponse } from '@/types'
import type { EnterpriseTeam, TeamApplication } from '../teams'

export interface TeamSelfApplyConfig {
  enabled: boolean
  auto_approve: boolean
  min_total_recharged: number
  balance_fee: number
}

export async function getConfig(): Promise<TeamSelfApplyConfig> {
  const { data } = await apiClient.get<TeamSelfApplyConfig>('/admin/teams/config')
  return data
}

export async function updateConfig(payload: TeamSelfApplyConfig): Promise<TeamSelfApplyConfig> {
  const { data } = await apiClient.put<TeamSelfApplyConfig>('/admin/teams/config', payload)
  return data
}

export async function listTeams(params?: {
  page?: number
  page_size?: number
  status?: string
  search?: string
}): Promise<PaginatedResponse<EnterpriseTeam>> {
  const { data } = await apiClient.get<PaginatedResponse<EnterpriseTeam>>('/admin/teams', { params })
  return data
}

export async function createTeam(payload: {
  owner_email: string
  name: string
  description?: string
  discount_rate?: number
  max_members?: number
  allowed_group_ids?: number[]
}): Promise<EnterpriseTeam> {
  const { data } = await apiClient.post<EnterpriseTeam>('/admin/teams', payload)
  return data
}

export async function updateTeam(
  id: number,
  payload: {
    status?: string
    discount_rate?: number
    max_members?: number
    allowed_group_ids?: number[]
  },
): Promise<EnterpriseTeam> {
  const { data } = await apiClient.put<EnterpriseTeam>(`/admin/teams/${id}`, payload)
  return data
}

export async function listApplications(params?: {
  page?: number
  page_size?: number
  status?: string
  search?: string
}): Promise<PaginatedResponse<TeamApplication>> {
  const { data } = await apiClient.get<PaginatedResponse<TeamApplication>>('/admin/teams/applications', {
    params,
  })
  return data
}

export async function approveApplication(
  id: number,
  payload?: {
    note?: string
    discount_rate?: number
    max_members?: number
    allowed_group_ids?: number[]
  },
): Promise<{ application: TeamApplication; team: EnterpriseTeam }> {
  const { data } = await apiClient.post<{ application: TeamApplication; team: EnterpriseTeam }>(
    `/admin/teams/applications/${id}/approve`,
    payload || {},
  )
  return data
}

export async function rejectApplication(id: number, note?: string): Promise<TeamApplication> {
  const { data } = await apiClient.post<TeamApplication>(`/admin/teams/applications/${id}/reject`, {
    note: note || '',
  })
  return data
}

export const adminTeamsAPI = {
  getConfig,
  updateConfig,
  listTeams,
  createTeam,
  updateTeam,
  listApplications,
  approveApplication,
  rejectApplication,
}

export default adminTeamsAPI
