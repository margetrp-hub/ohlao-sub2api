import { apiClient } from './client'
import type {
  SubsiteApplicationItem,
  SubsiteItem,
  SubsiteSelfApplyConfig,
} from './admin/subsites'

export interface SubsiteApplicationStatusView {
  config: SubsiteSelfApplyConfig
  owned_subsite?: SubsiteItem | null
  latest_application?: SubsiteApplicationItem | null
  user_total_recharged: number
  user_balance: number
  can_apply: boolean
  qualification_method: 'cumulative_recharge' | 'balance_fee' | string
  required_balance_fee: number
  meets_cumulative_recharge: boolean
  ineligible_reason?: string
}

export async function getApplicationStatus(): Promise<SubsiteApplicationStatusView> {
  const { data } = await apiClient.get<SubsiteApplicationStatusView>('/user/subsite-application/status')
  return data
}

export async function submitApplication(payload: {
  site_name: string
  apply_reason: string
  max_fee_amount?: number
}): Promise<SubsiteApplicationStatusView> {
  const { data } = await apiClient.post<SubsiteApplicationStatusView>('/user/subsite-application', payload)
  return data
}

export const subsiteApplicationAPI = {
  getApplicationStatus,
  submitApplication,
}

export default subsiteApplicationAPI
