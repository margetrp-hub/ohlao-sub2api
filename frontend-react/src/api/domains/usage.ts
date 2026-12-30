import { apiRequest } from '../transport'
import type {
  ModelStat,
  UsageDashboardSnapshotV2,
  UsageLog,
  UsagePaginated,
  UsageQueryParams,
  UsageStatsResponse,
  UserApiKeySummary,
  UserErrorListParams,
  UserErrorRequest,
  UserErrorRequestDetail,
} from '../contracts/usage'

function cleanParams(obj: Record<string, unknown>): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v
    }
  }
  return out
}

export const usageDomain = {
  query(params: UsageQueryParams, signal?: AbortSignal): Promise<UsagePaginated<UsageLog>> {
    return apiRequest<UsagePaginated<UsageLog>>('/usage', {
      params: cleanParams(params as Record<string, unknown>),
      signal,
    })
  },
  getStats(params: UsageQueryParams, signal?: AbortSignal): Promise<UsageStatsResponse> {
    return apiRequest<UsageStatsResponse>('/usage/stats', {
      params: cleanParams(params as Record<string, unknown>),
      signal,
    })
  },
  getDashboardModels(
    params: UsageQueryParams,
    signal?: AbortSignal,
  ): Promise<{ models: ModelStat[]; start_date: string; end_date: string }> {
    return apiRequest('/usage/dashboard/models', {
      params: cleanParams(params as Record<string, unknown>),
      signal,
    })
  },
  getDashboardSnapshotV2(
    params: UsageQueryParams,
    signal?: AbortSignal,
  ): Promise<UsageDashboardSnapshotV2> {
    return apiRequest<UsageDashboardSnapshotV2>('/usage/dashboard/snapshot-v2', {
      params: cleanParams(params as Record<string, unknown>),
      signal,
    })
  },
  listMyErrorRequests(
    params: UserErrorListParams,
    signal?: AbortSignal,
  ): Promise<UsagePaginated<UserErrorRequest>> {
    return apiRequest<UsagePaginated<UserErrorRequest>>('/usage/errors', {
      params: cleanParams(params as Record<string, unknown>),
      signal,
    })
  },
  getMyErrorDetail(id: number, signal?: AbortSignal): Promise<UserErrorRequestDetail> {
    return apiRequest<UserErrorRequestDetail>(`/usage/errors/${id}`, { signal })
  },
  listUserApiKeys(signal?: AbortSignal): Promise<UsagePaginated<UserApiKeySummary>> {
    return apiRequest<UsagePaginated<UserApiKeySummary>>('/keys', {
      params: { page: 1, page_size: 100 },
      signal,
    })
  },
}
