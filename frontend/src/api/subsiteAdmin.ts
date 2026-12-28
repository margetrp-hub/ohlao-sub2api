import { apiClient } from './client'
import type { PaginatedResponse } from '@/types'
import type {
  SupportTicket,
  TicketListResult,
  TicketMessage,
  TicketStatus,
} from './tickets'
import type {
  SubsiteAuditLogItem,
  SubsiteCommissionLedgerItem,
  SubsiteDomain,
  SubsiteGroupAutoSyncRule,
  SubsiteItem,
  SubsiteWallet,
} from './admin/subsites'

export type { SubsiteGroupAutoSyncRule }

export interface SubsiteOwnerOverview {
  subsite: SubsiteItem
  wallet: SubsiteWallet
  domains: SubsiteDomain[]
  cname_target: string
  user_count: number
  active_domains: number
}

export interface SubsiteBrandUpdatePayload {
  site_name?: string
  site_subtitle?: string
  logo_url?: string
  contact_url?: string
  footer_text?: string
  home_theme?: 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom'
  home_custom_url?: string
  default_theme_palette?: string
  default_theme_mode?: 'dark' | 'light' | ''
  ticket_min_balance?: number
  model_plaza_description?: string
  show_main_announcements?: boolean
  auto_follow_main_price_increase?: boolean
  show_rate_change_hints?: boolean
  studio_enabled?: boolean
  game_enabled?: boolean
  login_media_url?: string
  login_media_type?: 'image' | 'video' | ''
  payment_mode?: 'platform' | 'redeem_only'
  external_purchase_url?: string
}

export interface SubsiteSMTPUpdatePayload {
  enabled: boolean
  host: string
  port: number
  username: string
  password?: string
  clear_password?: boolean
  from_email: string
  from_name: string
  use_tls: boolean
}

export interface SubsiteSMTPTestPayload {
  host: string
  port: number
  username: string
  password?: string
  from_email?: string
  from_name?: string
  use_tls?: boolean
}

export interface SubsiteSMTPSendTestPayload extends SubsiteSMTPTestPayload {
  email: string
}

export interface SubsiteVerifyDNSResult {
  domain: SubsiteDomain
  verified: boolean
  method: string
  txt_verified?: boolean
  txt_host?: string
  txt_value?: string
  routing_matched?: boolean
  routing_method?: string
  resolved_target?: string
  cname_target?: string
}

export interface SubsiteDomainCNAMECheckResult {
  domain: string
  cname_target: string
  matched: boolean
  match_method?: string
  resolved_target?: string
  detail?: string
}

export interface SubsiteDomainHTTPSCheckResult {
  domain: string
  reachable: boolean
  status_code?: number
  error_code?: string
  detail?: string
}

export type SubsitePricingMode = 'fixed' | 'markup_percent' | 'markup_delta'

export interface SubsiteGroupConfigView {
  group_id: number
  group_name: string
  platform: string
  platform_base_rate: number
  max_allowed_rate: number
  enabled: boolean
  display_name: string
  description: string
  pricing_mode?: SubsitePricingMode
  markup_value?: number
  configured_rate?: number
  rate_multiplier: number
  floor_breached?: boolean
  sort_order: number
  image_rate_independent?: boolean
  image_rate_multiplier?: number
  video_rate_independent?: boolean
  video_rate_multiplier?: number
  peak_rate_enabled?: boolean
  peak_start?: string
  peak_end?: string
  peak_rate_multiplier?: number
}

export interface SubsiteDownstreamUserItem {
  id: number
  email: string
  username: string
  status: string
  balance: number
  bonus_balance?: number
  total_recharged: number
  custom_rate_count: number
  created_at: string
}

export interface SubsiteUserGroupRateItem {
  user_id: number
  group_id: number
  group_name: string
  platform: string
  platform_base_rate: number
  subsite_rate: number
  rate_multiplier: number
  max_allowed_rate: number
  updated_at: string
}

export interface SubsiteUsageDailyItem {
  bucket_date: string
  requests: number
  tokens: number
  billed_amount: number
  platform_cost: number
  spread_amount: number
  recharge_amount: number
  new_users: number
}

export interface SubsiteAnnouncementItem {
  id: number
  title: string
  content: string
  status: 'draft' | 'active' | 'archived' | string
  notify_mode: 'silent' | 'popup' | string
  starts_at?: string | null
  ends_at?: string | null
  created_at: string
  updated_at: string
}

export interface SubsiteAnnouncementPayload {
  title: string
  content: string
  status?: string
  notify_mode?: string
  starts_at?: string | null
  ends_at?: string | null
}

export interface SubsiteRedeemCodeItem {
  id: number
  code: string
  type: string
  value: number
  status: 'unused' | 'used' | 'disabled' | 'expired' | string
  used_by?: number | null
  used_email?: string
  used_at?: string | null
  expires_at?: string | null
  notes: string
  funding: 'wallet' | 'balance' | string
  created_at: string
}

export interface SubsiteRedeemCodeSummary {
  total_count: number
  unused_count: number
  used_count: number
  unused_face_amount: number
}

export interface SubsiteRedeemListResponse {
  items: SubsiteRedeemCodeItem[]
  summary: SubsiteRedeemCodeSummary
  total: number
  page: number
  page_size: number
  pages: number
}

export interface SubsiteOrderItem {
  id: number
  out_trade_no: string
  user_id: number
  user_email: string
  username: string
  order_type: string
  amount: number
  pay_amount: number
  payment_type: string
  status: string
  refund_amount?: number
  refund_requested_amount?: number
  refund_hold_amount?: number
  refund_fee_rate?: number
  refund_fee_amount?: number
  refund_seq?: number
  refund_request_reason?: string
  subsite_review_status?: string
  subsite_reviewed_at?: string | null
  subsite_review_note?: string
  subsite_review_deadline_at?: string | null
  user_appeal_reason?: string
  rebate_amount: number
  rebate_status?: string
  created_at: string
  paid_at?: string | null
  completed_at?: string | null
}

export interface SubsiteUserReclaimableView {
  user_id: number
  user_balance: number
  issued_codes_wallet: number
  issued_codes_balance: number
  issued_transfers: number
  already_reclaimed: number
  reclaimable_net: number
  max_reclaimable_balance: number
  wallet_funded_remaining: number
  balance_funded_remaining: number
  bonus_balance: number
}

export interface SubsiteBalanceReclaimResult {
  target_user_id: number
  reclaimed_amount: number
  returned_to_wallet: number
  returned_to_balance: number
  debt_repaid: number
  new_target_balance: number
  new_owner_balance: number
  wallet?: SubsiteWallet
}

export interface SubsiteBonusReclaimResult {
  target_user_id: number
  reclaimed_bonus: number
  new_bonus_balance: number
}

export async function getOverview(): Promise<SubsiteOwnerOverview> {
  const { data } = await apiClient.get<SubsiteOwnerOverview>('/subsite-admin/overview')
  return data
}

export async function updateBrand(payload: SubsiteBrandUpdatePayload): Promise<SubsiteItem> {
  const { data } = await apiClient.put<SubsiteItem>('/subsite-admin/brand', payload)
  return data
}

export async function uploadLoginMedia(file: File): Promise<SubsiteItem> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await apiClient.post<SubsiteItem>('/subsite-admin/brand/login-media', form)
  return data
}

export async function deleteLoginMedia(): Promise<SubsiteItem> {
  const { data } = await apiClient.delete<SubsiteItem>('/subsite-admin/brand/login-media')
  return data
}

export async function updateSMTP(payload: SubsiteSMTPUpdatePayload): Promise<SubsiteItem> {
  const { data } = await apiClient.put<SubsiteItem>('/subsite-admin/smtp', payload)
  return data
}

export async function testSMTPConnection(payload: SubsiteSMTPTestPayload): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>('/subsite-admin/smtp/test-connection', payload)
  return data
}

export async function sendTestEmail(payload: SubsiteSMTPSendTestPayload): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>('/subsite-admin/smtp/send-test-email', payload)
  return data
}

export async function addDomain(domain: string): Promise<SubsiteDomain> {
  const { data } = await apiClient.post<SubsiteDomain>('/subsite-admin/domains', { domain })
  return data
}

export async function verifyDomainDNS(id: number): Promise<SubsiteVerifyDNSResult> {
  const { data } = await apiClient.post<SubsiteVerifyDNSResult>(`/subsite-admin/domains/${id}/verify-dns`)
  return data
}

export async function checkDomainCNAME(id: number): Promise<SubsiteDomainCNAMECheckResult> {
  const { data } = await apiClient.post<SubsiteDomainCNAMECheckResult>(
    `/subsite-admin/domains/${id}/check-cname`,
  )
  return data
}

export async function checkDomainHTTPS(id: number): Promise<SubsiteDomainHTTPSCheckResult> {
  const { data } = await apiClient.post<SubsiteDomainHTTPSCheckResult>(
    `/subsite-admin/domains/${id}/check-https`,
  )
  return data
}

export async function setPrimaryDomain(id: number): Promise<SubsiteDomain> {
  const { data } = await apiClient.post<SubsiteDomain>(`/subsite-admin/domains/${id}/primary`)
  return data
}

export async function deleteDomain(id: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(`/subsite-admin/domains/${id}`)
  return data
}

export async function listAuditLogs(params: {
  page?: number
  page_size?: number
  action?: string
} = {}): Promise<PaginatedResponse<SubsiteAuditLogItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteAuditLogItem>>(
    '/subsite-admin/audit-logs',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.action ? { action: params.action } : {}),
      },
    },
  )
  return data
}

export async function listGroups(): Promise<SubsiteGroupConfigView[]> {
  const { data } = await apiClient.get<SubsiteGroupConfigView[]>('/subsite-admin/groups')
  return data
}

export async function upsertGroup(
  groupId: number,
  payload: {
    enabled: boolean
    display_name: string
    description: string
    pricing_mode?: SubsitePricingMode
    markup_value?: number
    rate_multiplier: number
    sort_order: number
  },
): Promise<SubsiteGroupConfigView> {
  const { data } = await apiClient.put<SubsiteGroupConfigView>(`/subsite-admin/groups/${groupId}`, payload)
  return data
}

export interface BatchSubsiteGroupUpsertItemPayload {
  group_id: number
  enabled: boolean
  display_name: string
  description: string
  pricing_mode?: SubsitePricingMode
  markup_value?: number
  rate_multiplier: number
  sort_order: number
}

export async function batchUpsertGroups(
  items: BatchSubsiteGroupUpsertItemPayload[],
): Promise<SubsiteGroupConfigView[]> {
  const { data } = await apiClient.post<SubsiteGroupConfigView[]>(
    '/subsite-admin/groups/batch',
    { items },
  )
  return data
}

export interface SubsiteGroupAutoSyncUpdatePayload {
  enabled: boolean
  pricing_mode: SubsitePricingMode
  markup_value: number
  apply_existing?: boolean
}

export interface SubsiteGroupAutoSyncResult {
  rule: SubsiteGroupAutoSyncRule
  added_count: number
  skipped_count: number
}

export async function updateGroupAutoSyncRule(
  payload: SubsiteGroupAutoSyncUpdatePayload,
): Promise<SubsiteGroupAutoSyncResult> {
  const { data } = await apiClient.put<SubsiteGroupAutoSyncResult>(
    '/subsite-admin/groups/auto-sync-rule',
    payload,
  )
  return data
}

export async function listUsers(params: {
  page?: number
  page_size?: number
  search?: string
  status?: string
} = {}): Promise<PaginatedResponse<SubsiteDownstreamUserItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteDownstreamUserItem>>(
    '/subsite-admin/users',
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

export async function updateUserStatus(userId: number, status: 'active' | 'disabled'): Promise<{ updated: boolean }> {
  const { data } = await apiClient.put<{ updated: boolean }>(`/subsite-admin/users/${userId}/status`, { status })
  return data
}

export async function listUserGroupRates(userId: number): Promise<SubsiteUserGroupRateItem[]> {
  const { data } = await apiClient.get<SubsiteUserGroupRateItem[]>(`/subsite-admin/users/${userId}/group-rates`)
  return data
}

export async function setUserGroupRate(
  userId: number,
  groupId: number,
  rateMultiplier: number,
): Promise<{ updated: boolean }> {
  const { data } = await apiClient.put<{ updated: boolean }>(
    `/subsite-admin/users/${userId}/group-rates/${groupId}`,
    { rate_multiplier: rateMultiplier },
  )
  return data
}

export async function deleteUserGroupRate(userId: number, groupId: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(
    `/subsite-admin/users/${userId}/group-rates/${groupId}`,
  )
  return data
}

export async function listCommissionLedger(params: {
  page?: number
  page_size?: number
  source_type?: string
  status?: string
  search?: string
} = {}): Promise<PaginatedResponse<SubsiteCommissionLedgerItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteCommissionLedgerItem>>(
    '/subsite-admin/commission-ledger',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.source_type ? { source_type: params.source_type } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.search ? { search: params.search } : {}),
      },
    },
  )
  return data
}

export async function thawDueCommissions(): Promise<{ thawed_count: number; thawed_amount: number }> {
  const { data } = await apiClient.post<{ thawed_count: number; thawed_amount: number }>(
    '/subsite-admin/commission/thaw',
  )
  return data
}

export async function transferCommissionToBalance(
  amount: number,
  note = '',
): Promise<{ wallet: SubsiteWallet; new_user_balance: number }> {
  const { data } = await apiClient.post<{ wallet: SubsiteWallet; new_user_balance: number }>(
    '/subsite-admin/commission/transfer-to-balance',
    { amount, note },
  )
  return data
}

export async function getUsageSummary(days = 14): Promise<SubsiteUsageDailyItem[]> {
  const { data } = await apiClient.get<SubsiteUsageDailyItem[]>('/subsite-admin/usage-summary', {
    params: { days },
  })
  return data
}

export async function listAnnouncements(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
} = {}): Promise<PaginatedResponse<SubsiteAnnouncementItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteAnnouncementItem>>(
    '/subsite-admin/announcements',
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

export async function createAnnouncement(payload: SubsiteAnnouncementPayload): Promise<SubsiteAnnouncementItem> {
  const { data } = await apiClient.post<SubsiteAnnouncementItem>('/subsite-admin/announcements', payload)
  return data
}

export async function updateAnnouncement(
  id: number,
  payload: SubsiteAnnouncementPayload,
): Promise<SubsiteAnnouncementItem> {
  const { data } = await apiClient.put<SubsiteAnnouncementItem>(`/subsite-admin/announcements/${id}`, payload)
  return data
}

export async function deleteAnnouncement(id: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(`/subsite-admin/announcements/${id}`)
  return data
}

export async function listRedeemCodes(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
} = {}): Promise<SubsiteRedeemListResponse> {
  const { data } = await apiClient.get<SubsiteRedeemListResponse>('/subsite-admin/redeem-codes', {
    params: {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
      ...(params.status ? { status: params.status } : {}),
      ...(params.search ? { search: params.search } : {}),
    },
  })
  return data
}

export async function issueRedeemCodes(payload: {
  count: number
  value: number
  funding_source: 'wallet' | 'balance'
  expires_in_days?: number
  notes?: string
}): Promise<{ codes: SubsiteRedeemCodeItem[]; wallet?: SubsiteWallet }> {
  const { data } = await apiClient.post<{ codes: SubsiteRedeemCodeItem[]; wallet?: SubsiteWallet }>(
    '/subsite-admin/redeem-codes',
    payload,
  )
  return data
}

export async function revokeRedeemCode(id: number): Promise<{
  code: SubsiteRedeemCodeItem
  wallet?: SubsiteWallet
  funding_source: string
}> {
  const { data } = await apiClient.post<{
    code: SubsiteRedeemCodeItem
    wallet?: SubsiteWallet
    funding_source: string
  }>(`/subsite-admin/redeem-codes/${id}/revoke`)
  return data
}

export async function listOrders(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
} = {}): Promise<PaginatedResponse<SubsiteOrderItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteOrderItem>>('/subsite-admin/orders', {
    params: {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
      ...(params.status ? { status: params.status } : {}),
      ...(params.search ? { search: params.search } : {}),
    },
  })
  return data
}

export async function transferBalanceToUser(
  userId: number,
  amount: number,
  note = '',
  fundingSource: 'wallet' | 'balance' = 'wallet',
): Promise<{ wallet: SubsiteWallet; new_target_balance: number; new_owner_balance?: number }> {
  const { data } = await apiClient.post<{ wallet: SubsiteWallet; new_target_balance: number; new_owner_balance?: number }>(
    `/subsite-admin/users/${userId}/transfer-balance`,
    { amount, note, funding_source: fundingSource },
  )
  return data
}

export async function reviewOrderRefund(
  orderId: number,
  payload: { action: 'approve' | 'reject'; note?: string },
): Promise<{ message: string }> {
  const { data } = await apiClient.post<{ message: string }>(
    `/subsite-admin/orders/${orderId}/refund-review`,
    payload,
  )
  return data
}

export async function getUserReclaimable(userId: number): Promise<SubsiteUserReclaimableView> {
  const { data } = await apiClient.get<SubsiteUserReclaimableView>(`/subsite-admin/users/${userId}/reclaimable`)
  return data
}

export async function reclaimUserBalance(
  userId: number,
  payload: { amount: number; reason?: string },
): Promise<SubsiteBalanceReclaimResult> {
  const { data } = await apiClient.post<SubsiteBalanceReclaimResult>(
    `/subsite-admin/users/${userId}/reclaim-balance`,
    payload,
  )
  return data
}

export async function reclaimUserBonus(
  userId: number,
  payload: { amount?: number; clear_all?: boolean; reason?: string },
): Promise<SubsiteBonusReclaimResult> {
  const { data } = await apiClient.post<SubsiteBonusReclaimResult>(
    `/subsite-admin/users/${userId}/reclaim-bonus`,
    payload,
  )
  return data
}

export async function listTickets(params?: {
  page?: number
  page_size?: number
  scope?: string
  status?: string
  category?: string
  priority?: string
  search?: string
  unread?: boolean
}): Promise<TicketListResult> {
  const { data } = await apiClient.get<TicketListResult>('/subsite-admin/tickets', { params })
  return data
}

export async function getTicket(id: number): Promise<SupportTicket> {
  const { data } = await apiClient.get<SupportTicket>(`/subsite-admin/tickets/${id}`)
  return data
}

export async function replyTicket(
  id: number,
  payload: {
    body: string
    is_internal_note?: boolean
    attachment_ids?: number[]
    next_status?: TicketStatus
  },
): Promise<TicketMessage> {
  const { data } = await apiClient.post<TicketMessage>(`/subsite-admin/tickets/${id}/replies`, payload)
  return data
}

export async function updateTicketStatus(id: number, status: TicketStatus): Promise<SupportTicket> {
  const { data } = await apiClient.put<SupportTicket>(`/subsite-admin/tickets/${id}/status`, { status })
  return data
}

export type SelfOperatedFundingMode = 'balance_only' | 'bonus_only'
export type SelfOperatedPlatform = 'anthropic' | 'openai' | 'gemini' | 'antigravity' | 'grok'
export type SelfOperatedAccountType = 'apikey' | 'upstream' | 'oauth' | 'setup-token' | 'bedrock'

export interface SubsiteSelfOperatedOwnerOverview {
  subsite_id: number
  self_operated_enabled: boolean
  max_accounts: number
  used_accounts: number
  max_groups: number
  used_groups: number
  effective_balance_fee_rate: number
  effective_bonus_base_fee_rate: number
  available_commission: number
  owner_balance: number
  total_available_for_fee: number
  upstream_balance?: SubsiteUpstreamBalanceOverview | null
}

export interface SubsiteUpstreamCurrencyBalance {
  currency: string
  total: number
  accounts: number
}

export interface SubsiteUpstreamHostBalance {
  upstream_host: string
  currency: string
  total: number
  accounts: number
}

export interface SubsiteUpstreamBalanceOverview {
  probed_accounts: number
  probe_failed: number
  stale: number
  currencies: SubsiteUpstreamCurrencyBalance[]
  upstreams?: SubsiteUpstreamHostBalance[]
}

export interface SubsiteSelfOperatedAccountItem {
  id: number
  subsite_id: number
  name: string
  platform: SelfOperatedPlatform | string
  type: SelfOperatedAccountType | string
  status: string
  schedulable: boolean
  priority: number
  concurrency: number
  rate_multiplier: number
  base_url?: string
  region?: string
  auth_mode?: string
  masked_credential: string
  has_credential: boolean
  notes?: string
  extra?: Record<string, unknown>
  group_ids: number[]
  last_used_at?: string | null
  created_at: string
  updated_at: string
}

export interface SubsiteSelfOperatedAccountCreatePayload {
  name: string
  platform: string
  type: string
  priority?: number
  concurrency?: number
  rate_multiplier?: number
  notes?: string
  credentials: Record<string, unknown>
  extra?: Record<string, unknown>
  group_ids?: number[]
}

export interface SubsiteSelfOperatedAccountUpdatePayload {
  name?: string
  status?: string
  schedulable?: boolean
  priority?: number
  concurrency?: number
  rate_multiplier?: number
  notes?: string
  credentials?: Record<string, unknown>
  extra?: Record<string, unknown>
  group_ids?: number[]
}

export interface SubsiteSelfOperatedGroupItem {
  id: number
  subsite_id: number
  name: string
  description: string
  platform: string
  status: string
  rate_multiplier: number
  search_price_per_1k?: number | null
  self_operated_funding_mode: SelfOperatedFundingMode | string
  sort_order: number
  account_count: number
  active_account_count: number
  account_ids: number[]
  created_at: string
  updated_at: string
}

export interface SubsiteSelfOperatedGroupCreatePayload {
  name: string
  description?: string
  platform: string
  rate_multiplier: number
  search_price_per_1k?: number | null
  self_operated_funding_mode: SelfOperatedFundingMode | string
  sort_order?: number
  account_ids?: number[]
}

export interface SubsiteSelfOperatedGroupUpdatePayload {
  name?: string
  description?: string
  status?: string
  rate_multiplier?: number
  search_price_per_1k?: number | null
  self_operated_funding_mode?: SelfOperatedFundingMode | string
  sort_order?: number
  account_ids?: number[]
}

export interface SubsiteBonusCodeListResponse {
  items: SubsiteRedeemCodeItem[]
  summary: SubsiteRedeemCodeSummary
  total: number
  page: number
  pages: number
}

export interface SubsiteBonusWalletView {
  subsite_id: number
  site_name?: string
  user_id: number
  balance: number
  total_redeemed: number
  total_consumed: number
  updated_at: string
}

export interface SubsiteBonusLedgerItem {
  id: number
  subsite_id: number
  user_id: number
  action: string
  amount: number
  balance_before: number
  balance_after: number
  redeem_code_id?: number | null
  request_id?: string
  usage_log_id?: number | null
  group_id?: number | null
  remark: string
  created_at: string
}

export async function escalateTicket(id: number, note?: string): Promise<SupportTicket> {
  const { data } = await apiClient.post<SupportTicket>(`/subsite-admin/tickets/${id}/escalate`, {
    note: note || '',
  })
  return data
}

export async function getSelfOperatedOverview(): Promise<SubsiteSelfOperatedOwnerOverview> {
  const { data } = await apiClient.get<SubsiteSelfOperatedOwnerOverview>('/subsite-admin/self-operated/overview')
  return data
}

export async function listSelfOperatedAccounts(params: {
  page?: number
  page_size?: number
  platform?: string
  status?: string
  search?: string
} = {}): Promise<PaginatedResponse<SubsiteSelfOperatedAccountItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteSelfOperatedAccountItem>>(
    '/subsite-admin/self-operated/accounts',
    {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        ...(params.platform ? { platform: params.platform } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.search ? { search: params.search } : {}),
      },
    },
  )
  return data
}

export async function createSelfOperatedAccount(
  payload: SubsiteSelfOperatedAccountCreatePayload,
): Promise<SubsiteSelfOperatedAccountItem> {
  const { data } = await apiClient.post<SubsiteSelfOperatedAccountItem>(
    '/subsite-admin/self-operated/accounts',
    payload,
  )
  return data
}

export async function updateSelfOperatedAccount(
  id: number,
  payload: SubsiteSelfOperatedAccountUpdatePayload,
): Promise<SubsiteSelfOperatedAccountItem> {
  const { data } = await apiClient.put<SubsiteSelfOperatedAccountItem>(
    `/subsite-admin/self-operated/accounts/${id}`,
    payload,
  )
  return data
}

export async function deleteSelfOperatedAccount(id: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(
    `/subsite-admin/self-operated/accounts/${id}`,
  )
  return data
}

export async function listSelfOperatedGroups(): Promise<SubsiteSelfOperatedGroupItem[]> {
  const { data } = await apiClient.get<SubsiteSelfOperatedGroupItem[]>('/subsite-admin/self-operated/groups')
  return data
}

export async function createSelfOperatedGroup(
  payload: SubsiteSelfOperatedGroupCreatePayload,
): Promise<SubsiteSelfOperatedGroupItem> {
  const { data } = await apiClient.post<SubsiteSelfOperatedGroupItem>(
    '/subsite-admin/self-operated/groups',
    payload,
  )
  return data
}

export async function updateSelfOperatedGroup(
  id: number,
  payload: SubsiteSelfOperatedGroupUpdatePayload,
): Promise<SubsiteSelfOperatedGroupItem> {
  const { data } = await apiClient.put<SubsiteSelfOperatedGroupItem>(
    `/subsite-admin/self-operated/groups/${id}`,
    payload,
  )
  return data
}

export async function deleteSelfOperatedGroup(id: number): Promise<{ deleted: boolean }> {
  const { data } = await apiClient.delete<{ deleted: boolean }>(
    `/subsite-admin/self-operated/groups/${id}`,
  )
  return data
}

export async function bindSelfOperatedGroupAccounts(
  id: number,
  accountIds: number[],
): Promise<SubsiteSelfOperatedGroupItem> {
  const { data } = await apiClient.put<SubsiteSelfOperatedGroupItem>(
    `/subsite-admin/self-operated/groups/${id}/accounts`,
    { account_ids: accountIds },
  )
  return data
}

export async function listBonusCodes(params: {
  page?: number
  page_size?: number
  status?: string
  search?: string
} = {}): Promise<SubsiteBonusCodeListResponse> {
  const { data } = await apiClient.get<SubsiteBonusCodeListResponse>('/subsite-admin/self-operated/bonus-codes', {
    params: {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
      ...(params.status ? { status: params.status } : {}),
      ...(params.search ? { search: params.search } : {}),
    },
  })
  return data
}

export async function issueBonusCodes(payload: {
  count: number
  amount_per_code: number
  expires_at?: string | null
  notes?: string
}): Promise<SubsiteRedeemCodeItem[]> {
  const { data } = await apiClient.post<SubsiteRedeemCodeItem[]>(
    '/subsite-admin/self-operated/bonus-codes',
    payload,
  )
  return data
}

export async function revokeBonusCode(id: number): Promise<SubsiteRedeemCodeItem> {
  const { data } = await apiClient.post<SubsiteRedeemCodeItem>(
    `/subsite-admin/self-operated/bonus-codes/${id}/revoke`,
  )
  return data
}

export async function listMyBonusWallets(): Promise<SubsiteBonusWalletView[]> {
  const { data } = await apiClient.get<SubsiteBonusWalletView[]>('/user/subsite-bonus/wallets')
  return data
}

export async function listMyBonusLedger(params: {
  subsite_id?: number
  page?: number
  page_size?: number
} = {}): Promise<PaginatedResponse<SubsiteBonusLedgerItem>> {
  const { data } = await apiClient.get<PaginatedResponse<SubsiteBonusLedgerItem>>('/user/subsite-bonus/ledger', {
    params: {
      page: params.page ?? 1,
      page_size: params.page_size ?? 20,
      ...(params.subsite_id ? { subsite_id: params.subsite_id } : {}),
    },
  })
  return data
}

export const subsiteAdminAPI = {
  getOverview,
  updateBrand,
  uploadLoginMedia,
  deleteLoginMedia,
  updateSMTP,
  testSMTPConnection,
  sendTestEmail,
  addDomain,
  verifyDomainDNS,
  checkDomainCNAME,
  checkDomainHTTPS,
  setPrimaryDomain,
  deleteDomain,
  listAuditLogs,
  listGroups,
  upsertGroup,
  batchUpsertGroups,
  updateGroupAutoSyncRule,
  listUsers,
  updateUserStatus,
  listUserGroupRates,
  setUserGroupRate,
  deleteUserGroupRate,
  listCommissionLedger,
  thawDueCommissions,
  transferCommissionToBalance,
  getUsageSummary,
  listAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  listRedeemCodes,
  issueRedeemCodes,
  revokeRedeemCode,
  listOrders,
  reviewOrderRefund,
  transferBalanceToUser,
  getUserReclaimable,
  reclaimUserBalance,
  reclaimUserBonus,
  listTickets,
  getTicket,
  replyTicket,
  updateTicketStatus,
  escalateTicket,
  getSelfOperatedOverview,
  listSelfOperatedAccounts,
  createSelfOperatedAccount,
  updateSelfOperatedAccount,
  deleteSelfOperatedAccount,
  listSelfOperatedGroups,
  createSelfOperatedGroup,
  updateSelfOperatedGroup,
  deleteSelfOperatedGroup,
  bindSelfOperatedGroupAccounts,
  listBonusCodes,
  issueBonusCodes,
  revokeBonusCode,
  listMyBonusWallets,
  listMyBonusLedger,
}

export default subsiteAdminAPI
