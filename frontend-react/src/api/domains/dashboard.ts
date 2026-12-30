import { apiRequest, extractList } from '../transport'
import type {
  PlatformQuotasResponse,
  SubsiteBonusLedgerPage,
  SubsiteBonusWalletView,
  UserDashboardStats,
} from '../contracts/dashboard'

export const dashboardDomain = {
  getStats(signal?: AbortSignal): Promise<UserDashboardStats> {
    return apiRequest<UserDashboardStats>('/usage/dashboard/stats', { signal })
  },
  getPlatformQuotas(signal?: AbortSignal): Promise<PlatformQuotasResponse> {
    return apiRequest<PlatformQuotasResponse>('/user/platform-quotas', { signal })
  },
  async listMyBonusWallets(signal?: AbortSignal): Promise<SubsiteBonusWalletView[]> {
    return extractList<SubsiteBonusWalletView>(await apiRequest<unknown>('/user/subsite-bonus/wallets', { signal }))
  },
  listMyBonusLedger(
    params?: { page?: number; page_size?: number; subsite_id?: number },
    signal?: AbortSignal,
  ): Promise<SubsiteBonusLedgerPage> {
    return apiRequest<SubsiteBonusLedgerPage>('/user/subsite-bonus/ledger', { params, signal })
  },
}
