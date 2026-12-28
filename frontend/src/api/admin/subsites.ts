import { apiClient } from '../client'
import type { PaginatedResponse } from '@/types'

export interface SubsiteWallet {
  subsite_id: number
  frozen_commission: number
  available_commission: number
  total_earned: number
  total_withdrawn: number
  total_service_fees?: number
  debt_balance: number
  updated_at: string
}

export interface SubsiteDomain {
  id: number
  subsite_id: number
  domain: string
  verify_token: string
  dns_verified_at?: string | null
  cert_status: string
  cert_last_error?: string
  cert_checked_at?: string | null
  is_primary: boolean
  status: string
  created_at: string
  updated_at: string
}

export interface SubsiteGroupAutoSyncRule {
  enabled: boolean
  pricing_mode: 'markup_percent' | 'markup_delta' | 'fixed'
  markup_value: number
}

export interface SubsiteItem {
  id: number
  owner_user_id: number
  owner_email?: string
  owner_username?: string
  status: 'pending' | 'active' | 'suspended' | 'closed' | string
  site_name: string
  site_subtitle: string
  logo_url: string
  contact_url: string
  footer_text: string
  home_theme?: 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom' | string
  home_custom_url?: string
  default_theme_palette?: string
  default_theme_mode?: 'dark' | 'light' | '' | string
  ticket_min_balance?: number
  model_plaza_description: string
  show_main_announcements: boolean
  auto_follow_main_price_increase?: boolean
  show_rate_change_hints?: boolean
  group_auto_sync_rule?: SubsiteGroupAutoSyncRule
  allow_studio?: boolean
  studio_enabled?: boolean
  allow_game?: boolean
  game_enabled?: boolean
  smtp_enabled?: boolean
  smtp_host?: string
  smtp_port?: number
  smtp_username?: string
  smtp_password_configured?: boolean
  smtp_from_email?: string
  smtp_from_name?: string
  smtp_use_tls?: boolean
  login_media_url?: string
  login_media_type?: 'image' | 'video' | '' | string
  payment_mode?: 'platform' | 'redeem_only' | string
  external_purchase_url?: string
  self_operated_enabled?: boolean
  self_operated_balance_fee_rate?: number | null
  self_operated_bonus_base_fee_rate?: number | null
  self_operated_max_accounts?: number
  self_operated_max_groups?: number
  auto_approve_domains: boolean
  rebate_mode: 'spread_only' | 'hybrid' | string
  invite_rebate_enabled?: boolean | null
  invite_rebate_rate_percent?: number | null
  max_markup_ratio: number
  commission_freeze_days: number
  daily_transfer_limit: number
  discount_rate?: number
  admin_note: string
  approved_at?: string | null
  suspended_at?: string | null
  closed_at?: string | null
  created_at: string
  updated_at: string
  user_count?: number
  domains?: SubsiteDomain[]
  wallet?: SubsiteWallet | null
}

export interface SubsiteSelfApplyConfig {
  enabled: boolean
  auto_approve: boolean
  min_total_recharged: number
  balance_fee: number
}

export interface SubsiteSelfOperatedGlobalConfig {
  balance_fee_rate: number
  bonus_base_fee_rate: number
  default_max_accounts: number
  default_max_groups: number
}

export interface SubsiteRefundGlobalConfig {
  refund_fee_rate: number
  refund_review_hours: number
}

export interface AdminSubsiteConfig {
  cname_target: string
  db_cname_target: string
  env_cname_target: string
  edge_secret_ready: boolean
  awaiting_domain_count: number
  self_apply: SubsiteSelfApplyConfig
  self_operated?: SubsiteSelfOperatedGlobalConfig
  refund?: SubsiteRefundGlobalConfig
}

export interface AdminSubsiteSelfOperatedOverviewItem {
  subsite_id: number
  site_name: string
  owner_user_id: number
  owner_email: string
  status: string
  self_operated_enabled: boolean
  self_operated_max_accounts: number
  self_operated_max_groups: number
  self_operated_balance_fee_rate?: number | null
  self_operated_bonus_base_fee_rate?: number | null
  account_count: number
  group_count: number
  balance_usage_volume_30d: number
  bonus_usage_volume_30d: number
  platform_service_fees_30d: number
}

export interface SubsiteApplicationItem {
  id: number
  user_id: number
  user_email?: string
  username?: string
  site_name: string
  apply_reason: string
  status: 'pending' | 'approved' | 'rejected' | 'closed' | string
  qualification_type: string
  threshold_snapshot: number
  total_recharged_snapshot: number
  fee_amount: number
  fee_paid_at?: string | null
  fee_refunded_at?: string | null
  subsite_id?: number | null
  review_note: string
  reviewed_at?: string | null
  created_at: string
  updated_at: string
}

export interface SubsiteAuditLogItem {
  id: number
  subsite_id: number
  subsite_name?: string
  actor_user_id: number
  actor_email?: string
  action: string
  target_type: string
  target_id: string
  detail_json: unknown
  ip: string
  created_at: string
}

export interface DistributableGroupItem {
  id: number
  name: string
  description: string
  platform: string
  status: string
  rate_multiplier: number
  subsite_distributable: boolean
  subsite_min_rate_multiplier?: number | null
  effective_base_rate: number
}

export interface SubsiteCommissionLedgerItem {
  id: number
  subsite_id: number
  source_type: string
  source_ref_id: string
  user_id?: number | null
  user_email?: string
  group_id?: number | null
  order_id?: number | null
  funding_scope: string
  billed_amount: number
  platform_cost: number
  spread_amount: number
  reversed_amount?: number
  absorbed_amount?: number
  status: string
  thaw_at?: string | null
  thawed_at?: string | null
  note: string
  created_at: string
}

export async function getConfig(): Promise<AdminSubsiteConfig> {
  const { data } = await apiClient.get<AdminSubsiteConfig>('/admin/subsites/config')
  return data
}

export async function updateConfig(payload: {
  cname_target?: string
  self_apply?: SubsiteSelfApplyConfig
  self_operated?: SubsiteSelfOperatedGlobalConfig
  refund?: SubsiteRefundGlobalConfig
}): Promise<AdminSubsiteConfig> {
  const { data } = await apiClient.put<AdminSubsiteConfig>('/admin/subsites/config', payload)
  return data
}

export async function list(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
  awaiting_domains?: boolean
} = {}): Promise<PaginatedResponse<SubsiteItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteItem>>('/admin/subsites', {
    params: {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
      ...(params.status ? { status: params.status } : {}),
      ...(params.search ? { search: params.search } : {}),
      ...(params.awaiting_domains ? { awaiting_domains: 'true' } : {}),
    },
  })
  return data
}

export async function create(payload: {
  owner_user_id?: number
  owner_email?: string
  site_name: string
  initial_domain?: string
  rebate_mode?: string
  max_markup_ratio?: number
  commission_freeze_days?: number
  daily_transfer_limit?: number
  discount_rate?: number
  allow_studio?: boolean
  studio_enabled?: boolean
  allow_game?: boolean
  game_enabled?: boolean
  self_operated_enabled?: boolean
  self_operated_balance_fee_rate?: number | null
  self_operated_bonus_base_fee_rate?: number | null
  self_operated_max_accounts?: number
  self_operated_max_groups?: number
  admin_note?: string
}): Promise<SubsiteItem> {
  const { data } = await apiClient.post<SubsiteItem>('/admin/subsites', payload)
  return data
}

export async function approve(id: number): Promise<SubsiteItem> {
  const { data } = await apiClient.post<SubsiteItem>(`/admin/subsites/${id}/approve`)
  return data
}

export async function suspend(id: number, reason: string): Promise<SubsiteItem> {
  const { data } = await apiClient.post<SubsiteItem>(`/admin/subsites/${id}/suspend`, { reason })
  return data
}

export async function resume(id: number, note?: string): Promise<SubsiteItem> {
  const { data } = await apiClient.post<SubsiteItem>(`/admin/subsites/${id}/resume`, { note: note ?? '' })
  return data
}

export async function close(id: number, reason: string): Promise<SubsiteItem> {
  const { data } = await apiClient.post<SubsiteItem>(`/admin/subsites/${id}/close`, { reason })
  return data
}

export async function updatePolicy(
  id: number,
  payload: {
    site_name?: string
    rebate_mode?: string
    max_markup_ratio?: number
    commission_freeze_days?: number
    daily_transfer_limit?: number
    discount_rate?: number
    allow_studio?: boolean
    allow_game?: boolean
    self_operated_enabled?: boolean
    self_operated_balance_fee_rate?: number | null
    clear_self_operated_balance_fee_rate?: boolean
    self_operated_bonus_base_fee_rate?: number | null
    clear_self_operated_bonus_base_fee_rate?: boolean
    self_operated_max_accounts?: number
    self_operated_max_groups?: number
    admin_note?: string
  },
): Promise<SubsiteItem> {
  const { data } = await apiClient.put<SubsiteItem>(`/admin/subsites/${id}/policy`, payload)
  return data
}

export async function listDomains(id: number): Promise<SubsiteDomain[]> {
  const { data } = await apiClient.get<SubsiteDomain[]>(`/admin/subsites/${id}/domains`)
  return data
}

export async function activateDomain(subsiteId: number, domainId: number): Promise<SubsiteDomain> {
  const { data } = await apiClient.post<SubsiteDomain>(
    `/admin/subsites/${subsiteId}/domains/${domainId}/activate`,
  )
  return data
}

export async function disableDomain(subsiteId: number, domainId: number): Promise<SubsiteDomain> {
  const { data } = await apiClient.post<SubsiteDomain>(
    `/admin/subsites/${subsiteId}/domains/${domainId}/disable`,
  )
  return data
}

export async function deleteDomain(subsiteId: number, domainId: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(
    `/admin/subsites/${subsiteId}/domains/${domainId}`,
  )
  return data
}

export async function listApplications(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
} = {}): Promise<PaginatedResponse<SubsiteApplicationItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteApplicationItem>>(
    '/admin/subsites/applications',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.status ? { status: params.status } : {}),
        ...(params.search ? { search: params.search } : {}),
      },
    },
  )
  return data
}

export async function approveApplication(
  appId: number,
  note?: string,
): Promise<{ application: SubsiteApplicationItem; subsite: SubsiteItem }> {
  const { data } = await apiClient.post<{ application: SubsiteApplicationItem; subsite: SubsiteItem }>(
    `/admin/subsites/applications/${appId}/approve`,
    { note: note ?? '' },
  )
  return data
}

export async function rejectApplication(appId: number, reason: string): Promise<SubsiteApplicationItem> {
  const { data } = await apiClient.post<SubsiteApplicationItem>(
    `/admin/subsites/applications/${appId}/reject`,
    { reason },
  )
  return data
}

export async function listAuditLogs(params: {
  page?: number
  page_size?: number
  subsite_id?: number
  action?: string
} = {}): Promise<PaginatedResponse<SubsiteAuditLogItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteAuditLogItem>>(
    '/admin/subsites/audit-logs',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.subsite_id ? { subsite_id: params.subsite_id } : {}),
        ...(params.action ? { action: params.action } : {}),
      },
    },
  )
  return data
}

export async function listDistributableGroups(): Promise<DistributableGroupItem[]> {
  const { data } = await apiClient.get<DistributableGroupItem[]>('/admin/subsites/distributable-groups')
  return data
}

export async function updateGroupDistribution(
  groupId: number,
  payload: { subsite_distributable: boolean; subsite_min_rate_multiplier?: number | null },
): Promise<DistributableGroupItem> {
  const { data } = await apiClient.put<DistributableGroupItem>(
    `/admin/subsites/distributable-groups/${groupId}`,
    payload,
  )
  return data
}

export interface BatchGroupDistributionItemPayload {
  group_id: number
  subsite_distributable: boolean
  subsite_min_rate_multiplier?: number | null
}

export async function batchUpdateGroupDistribution(
  items: BatchGroupDistributionItemPayload[],
): Promise<DistributableGroupItem[]> {
  const { data } = await apiClient.post<DistributableGroupItem[]>(
    '/admin/subsites/distributable-groups/batch',
    { items },
  )
  return data
}

export async function listCommissionLedger(
  subsiteId: number,
  params: { page?: number; page_size?: number; source_type?: string; status?: string; search?: string } = {},
): Promise<PaginatedResponse<SubsiteCommissionLedgerItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteCommissionLedgerItem>>(
    `/admin/subsites/${subsiteId}/commission-ledger`,
    { params: { page: params.page ?? 1, page_size: params.page_size ?? 20, ...params } },
  )
  return data
}

export async function thawCommissions(
  subsiteId: number,
  payload: { force?: boolean; note?: string } = {},
): Promise<{ thawed_count: number; thawed_amount: number; force?: boolean }> {
  const { data } = await apiClient.post<{ thawed_count: number; thawed_amount: number; force?: boolean }>(
    `/admin/subsites/${subsiteId}/thaw`,
    payload,
  )
  return data
}

export async function adjustSubsiteWallet(
  subsiteId: number,
  payload: {
    action: 'credit_available' | 'debit_available' | 'debit_frozen' | 'add_debt' | 'clear_debt'
    amount: number
    note: string
  },
): Promise<SubsiteWallet> {
  const { data } = await apiClient.post<SubsiteWallet>(`/admin/subsites/${subsiteId}/wallet-adjust`, payload)
  return data
}

export async function listSelfOperatedOverview(params: {
  page?: number
  page_size?: number
  search?: string
  status?: string
} = {}): Promise<PaginatedResponse<AdminSubsiteSelfOperatedOverviewItem>> {
  const { data } = await apiClient.get<PaginatedResponse<AdminSubsiteSelfOperatedOverviewItem>>(
    '/admin/subsites/self-operated/overview',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.search ? { search: params.search } : {}),
        ...(params.status ? { status: params.status } : {}),
      },
    },
  )
  return data
}

export async function toggleSelfOperated(
  subsiteId: number,
  enabled: boolean,
  reason = '',
): Promise<{ subsite_id: number; self_operated_enabled: boolean }> {
  const { data } = await apiClient.put<{ subsite_id: number; self_operated_enabled: boolean }>(
    `/admin/subsites/self-operated/${subsiteId}/toggle`,
    { enabled, reason },
  )
  return data
}

export const adminSubsitesAPI = {
  getConfig,
  updateConfig,
  list,
  create,
  approve,
  suspend,
  resume,
  close,
  updatePolicy,
  listDomains,
  activateDomain,
  disableDomain,
  deleteDomain,
  listApplications,
  approveApplication,
  rejectApplication,
  listAuditLogs,
  listDistributableGroups,
  updateGroupDistribution,
  batchUpdateGroupDistribution,
  listCommissionLedger,
  thawCommissions,
  adjustSubsiteWallet,
  listSelfOperatedOverview,
  toggleSelfOperated,
}

export default adminSubsitesAPI
