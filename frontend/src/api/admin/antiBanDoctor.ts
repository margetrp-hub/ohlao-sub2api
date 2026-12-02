import { apiClient } from '../client'

export interface AntiBanDoctorSummary {
  total_active_accounts: number
  oauth_without_proxy_count: number
  high_density_proxy_count: number
  oauth_without_tls_count: number
  isolated_or_cooldown_count: number
  error_accounts_count: number
  active_groups_count: number
}

export interface AntiBanDoctorCheck {
  id: string
  severity: 'critical' | 'warning' | 'pass'
  category: string
  title_zh: string
  title_en: string
  detail_zh: string
  detail_en: string
  action_label_zh: string
  action_label_en: string
  action_route: string
  affected_items: string[]
}

export interface AntiBanDoctorReport {
  score: number
  grade: 'excellent' | 'good' | 'warning' | 'critical'
  checked_at: string
  summary: AntiBanDoctorSummary
  checks: AntiBanDoctorCheck[]
}

export async function getAntiBanDoctor(): Promise<AntiBanDoctorReport> {
  const { data } = await apiClient.get<AntiBanDoctorReport>('/admin/account-health/anti-ban-doctor')
  return data
}
