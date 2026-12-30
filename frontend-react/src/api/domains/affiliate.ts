import { apiRequest } from '../transport'

export interface AffiliateInvitee {
  user_id: number
  email?: string
  username?: string
  total_rebate: number
  created_at: string
}

export interface UserAffiliateDetail {
  aff_code: string
  aff_count: number
  aff_quota: number
  aff_history_quota: number
  aff_frozen_quota: number
  effective_rebate_rate_percent: number
  invitees: AffiliateInvitee[]
}

export interface AffiliateTransferResponse {
  transferred_quota: number
  new_balance: number
}

export interface UserRebateRecord {
  ledger_id: number
  invitee_email: string
  invitee_username: string
  rebate_amount: number
  source: 'order' | 'other'
  frozen_until: string | null
  created_at: string
}

export interface UserRebatePage {
  items: UserRebateRecord[]
  total: number
  page: number
  page_size: number
  pages?: number
  total_rebate: number
  currency: 'USD'
}

export function formatRebateUSD(value: number | null | undefined): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
}

export const affiliateDomain = {
  async getDetail(signal?: AbortSignal): Promise<UserAffiliateDetail> {
    const raw = await apiRequest<Partial<UserAffiliateDetail> & { code?: string }>('/user/aff', {
      signal,
    })
    const code = String(raw?.aff_code || raw?.code || '').trim()
    return {
      aff_code: code,
      aff_count: typeof raw?.aff_count === 'number' && Number.isFinite(raw.aff_count) ? raw.aff_count : 0,
      aff_quota: typeof raw?.aff_quota === 'number' && Number.isFinite(raw.aff_quota) ? raw.aff_quota : 0,
      aff_history_quota:
        typeof raw?.aff_history_quota === 'number' && Number.isFinite(raw.aff_history_quota)
          ? raw.aff_history_quota
          : 0,
      aff_frozen_quota:
        typeof raw?.aff_frozen_quota === 'number' && Number.isFinite(raw.aff_frozen_quota)
          ? raw.aff_frozen_quota
          : 0,
      effective_rebate_rate_percent:
        typeof raw?.effective_rebate_rate_percent === 'number' &&
        Number.isFinite(raw.effective_rebate_rate_percent)
          ? raw.effective_rebate_rate_percent
          : 0,
      invitees: Array.isArray(raw?.invitees) ? raw.invitees : [],
    }
  },
  transferQuota(): Promise<AffiliateTransferResponse> {
    return apiRequest<AffiliateTransferResponse>('/user/aff/transfer', { method: 'POST' })
  },
  getMyRebates(
    params?: { page?: number; page_size?: number; start_at?: string; end_at?: string },
    signal?: AbortSignal,
  ): Promise<UserRebatePage> {
    return apiRequest<UserRebatePage>('/user/aff/rebates', { params, signal })
  },
}
