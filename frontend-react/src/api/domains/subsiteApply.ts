import { apiRequest } from '../transport'

export interface SubsiteSelfApplyConfig {
  enabled: boolean
  min_total_recharged: number
  balance_fee: number
  auto_approve: boolean
}

export interface SubsiteApplicationItem {
  id: number
  site_name: string
  apply_reason: string
  status: string
  review_note?: string
  created_at: string
}

export interface SubsiteApplicationStatusView {
  config: SubsiteSelfApplyConfig
  owned_subsite?: { id: number; site_name?: string; slug?: string; status?: string } | null
  latest_application?: SubsiteApplicationItem | null
  user_total_recharged: number
  user_balance: number
  can_apply: boolean
  qualification_method: string
  required_balance_fee: number
  meets_cumulative_recharge: boolean
  ineligible_reason?: string
}

export const subsiteApplyDomain = {
  getStatus(signal?: AbortSignal): Promise<SubsiteApplicationStatusView> {
    return apiRequest<SubsiteApplicationStatusView>('/user/subsite-application/status', { signal })
  },
  submit(payload: {
    site_name: string
    apply_reason: string
    max_fee_amount?: number
  }): Promise<SubsiteApplicationStatusView> {
    return apiRequest<SubsiteApplicationStatusView>('/user/subsite-application', {
      method: 'POST',
      body: payload,
    })
  },
}
