import { apiRequest, isApiError } from '../transport'
export { isApiError }
import type { SupportTicket, TicketMessage, TicketStatus } from './tickets'

export interface PaginatedResult<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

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

export interface SubsiteTicketListResult {
  items: SupportTicket[]
  total: number
  page: number
  page_size: number
  pages: number
  summary?: {
    total: number
    open: number
    in_progress: number
    waiting_user: number
    resolved: number
    closed: number
    unread: number
  }
}

export type SelfOperatedFundingMode = 'balance_only' | 'bonus_only'
export type SelfOperatedPlatform = 'anthropic' | 'openai' | 'gemini' | 'antigravity' | 'grok'
export type SelfOperatedAccountType = 'apikey' | 'upstream' | 'oauth' | 'setup-token' | 'bedrock'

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
  self_operated_funding_mode: SelfOperatedFundingMode | string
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

export const subsiteAdminDomain = {
  getOverview(signal?: AbortSignal) {
    return apiRequest<SubsiteOwnerOverview>('/subsite-admin/overview', { signal })
  },
  updateBrand(payload: SubsiteBrandUpdatePayload) {
    return apiRequest<SubsiteItem>('/subsite-admin/brand', { method: 'PUT', body: payload })
  },
  uploadLoginMedia(file: File) {
    const form = new FormData()
    form.append('file', file)
    return apiRequest<SubsiteItem>('/subsite-admin/brand/login-media', { method: 'POST', rawBody: form })
  },
  deleteLoginMedia() {
    return apiRequest<SubsiteItem>('/subsite-admin/brand/login-media', { method: 'DELETE' })
  },
  updateSMTP(payload: SubsiteSMTPUpdatePayload) {
    return apiRequest<SubsiteItem>('/subsite-admin/smtp', { method: 'PUT', body: payload })
  },
  testSMTPConnection(payload: SubsiteSMTPTestPayload) {
    return apiRequest<{ message: string }>('/subsite-admin/smtp/test-connection', { method: 'POST', body: payload })
  },
  sendTestEmail(payload: SubsiteSMTPSendTestPayload) {
    return apiRequest<{ message: string }>('/subsite-admin/smtp/send-test-email', { method: 'POST', body: payload })
  },
  addDomain(domain: string) {
    return apiRequest<SubsiteDomain>('/subsite-admin/domains', { method: 'POST', body: { domain } })
  },
  verifyDomainDNS(id: number) {
    return apiRequest<SubsiteVerifyDNSResult>(`/subsite-admin/domains/${id}/verify-dns`, { method: 'POST' })
  },
  checkDomainCNAME(id: number) {
    return apiRequest<SubsiteDomainCNAMECheckResult>(`/subsite-admin/domains/${id}/check-cname`, { method: 'POST' })
  },
  checkDomainHTTPS(id: number) {
    return apiRequest<SubsiteDomainHTTPSCheckResult>(`/subsite-admin/domains/${id}/check-https`, { method: 'POST' })
  },
  setPrimaryDomain(id: number) {
    return apiRequest<SubsiteDomain>(`/subsite-admin/domains/${id}/primary`, { method: 'POST' })
  },
  deleteDomain(id: number) {
    return apiRequest<{ deleted: boolean }>(`/subsite-admin/domains/${id}`, { method: 'DELETE' })
  },
  listAuditLogs(params: { page?: number; page_size?: number; action?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteAuditLogItem>>('/subsite-admin/audit-logs', {
      params: { page: params.page ?? 1, page_size: params.page_size ?? 20, action: params.action || undefined },
    })
  },
  listGroups() {
    return apiRequest<SubsiteGroupConfigView[]>('/subsite-admin/groups')
  },
  upsertGroup(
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
  ) {
    return apiRequest<SubsiteGroupConfigView>(`/subsite-admin/groups/${groupId}`, { method: 'PUT', body: payload })
  },
  batchUpsertGroups(items: BatchSubsiteGroupUpsertItemPayload[]) {
    return apiRequest<SubsiteGroupConfigView[]>('/subsite-admin/groups/batch', { method: 'POST', body: { items } })
  },
  updateGroupAutoSyncRule(payload: SubsiteGroupAutoSyncUpdatePayload) {
    return apiRequest<SubsiteGroupAutoSyncResult>('/subsite-admin/groups/auto-sync-rule', { method: 'PUT', body: payload })
  },
  listUsers(params: { page?: number; page_size?: number; search?: string; status?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteDownstreamUserItem>>('/subsite-admin/users', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        search: params.search || undefined,
        status: params.status || undefined,
      },
    })
  },
  updateUserStatus(userId: number, status: 'active' | 'disabled') {
    return apiRequest<{ updated: boolean }>(`/subsite-admin/users/${userId}/status`, { method: 'PUT', body: { status } })
  },
  listUserGroupRates(userId: number) {
    return apiRequest<SubsiteUserGroupRateItem[]>(`/subsite-admin/users/${userId}/group-rates`)
  },
  setUserGroupRate(userId: number, groupId: number, rateMultiplier: number) {
    return apiRequest<{ updated: boolean }>(`/subsite-admin/users/${userId}/group-rates/${groupId}`, {
      method: 'PUT',
      body: { rate_multiplier: rateMultiplier },
    })
  },
  deleteUserGroupRate(userId: number, groupId: number) {
    return apiRequest<{ deleted: boolean }>(`/subsite-admin/users/${userId}/group-rates/${groupId}`, { method: 'DELETE' })
  },
  listCommissionLedger(params: { page?: number; page_size?: number; source_type?: string; status?: string; search?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteCommissionLedgerItem>>('/subsite-admin/commission-ledger', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        source_type: params.source_type || undefined,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  thawDueCommissions() {
    return apiRequest<{ thawed_count: number; thawed_amount: number }>('/subsite-admin/commission/thaw', { method: 'POST' })
  },
  transferCommissionToBalance(amount: number, note = '') {
    return apiRequest<{ wallet: SubsiteWallet; new_user_balance: number }>('/subsite-admin/commission/transfer-to-balance', {
      method: 'POST',
      body: { amount, note },
    })
  },
  getUsageSummary(days = 14) {
    return apiRequest<SubsiteUsageDailyItem[]>('/subsite-admin/usage-summary', { params: { days } })
  },
  listAnnouncements(params: { page?: number; page_size?: number; status?: string; search?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteAnnouncementItem>>('/subsite-admin/announcements', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  createAnnouncement(payload: SubsiteAnnouncementPayload) {
    return apiRequest<SubsiteAnnouncementItem>('/subsite-admin/announcements', { method: 'POST', body: payload })
  },
  updateAnnouncement(id: number, payload: SubsiteAnnouncementPayload) {
    return apiRequest<SubsiteAnnouncementItem>(`/subsite-admin/announcements/${id}`, { method: 'PUT', body: payload })
  },
  deleteAnnouncement(id: number) {
    return apiRequest<{ deleted: boolean }>(`/subsite-admin/announcements/${id}`, { method: 'DELETE' })
  },
  listRedeemCodes(params: { page?: number; page_size?: number; status?: string; search?: string } = {}) {
    return apiRequest<SubsiteRedeemListResponse>('/subsite-admin/redeem-codes', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  issueRedeemCodes(payload: {
    count: number
    value: number
    funding_source: 'wallet' | 'balance'
    expires_in_days?: number
    notes?: string
  }) {
    return apiRequest<{ codes: SubsiteRedeemCodeItem[]; wallet?: SubsiteWallet }>('/subsite-admin/redeem-codes', {
      method: 'POST',
      body: payload,
    })
  },
  revokeRedeemCode(id: number) {
    return apiRequest<{ code: SubsiteRedeemCodeItem; wallet?: SubsiteWallet; funding_source: string }>(
      `/subsite-admin/redeem-codes/${id}/revoke`,
      { method: 'POST' },
    )
  },
  listOrders(params: { page?: number; page_size?: number; status?: string; search?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteOrderItem>>('/subsite-admin/orders', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  reviewOrderRefund(orderId: number, payload: { action: 'approve' | 'reject'; note?: string }) {
    return apiRequest<{ message: string }>(`/subsite-admin/orders/${orderId}/refund-review`, {
      method: 'POST',
      body: payload,
    })
  },
  transferBalanceToUser(userId: number, amount: number, note = '', fundingSource: 'wallet' | 'balance' = 'wallet') {
    return apiRequest<{ wallet: SubsiteWallet; new_target_balance: number; new_owner_balance?: number }>(
      `/subsite-admin/users/${userId}/transfer-balance`,
      { method: 'POST', body: { amount, note, funding_source: fundingSource } },
    )
  },
  getUserReclaimable(userId: number) {
    return apiRequest<SubsiteUserReclaimableView>(`/subsite-admin/users/${userId}/reclaimable`)
  },
  reclaimUserBalance(userId: number, payload: { amount: number; reason?: string }) {
    return apiRequest<SubsiteBalanceReclaimResult>(`/subsite-admin/users/${userId}/reclaim-balance`, {
      method: 'POST',
      body: payload,
    })
  },
  reclaimUserBonus(userId: number, payload: { amount?: number; clear_all?: boolean; reason?: string }) {
    return apiRequest<SubsiteBonusReclaimResult>(`/subsite-admin/users/${userId}/reclaim-bonus`, {
      method: 'POST',
      body: payload,
    })
  },
  listTickets(params?: {
    page?: number
    page_size?: number
    scope?: string
    status?: string
    category?: string
    priority?: string
    search?: string
    unread?: boolean
  }) {
    return apiRequest<SubsiteTicketListResult>('/subsite-admin/tickets', { params })
  },
  getTicket(id: number) {
    return apiRequest<SupportTicket>(`/subsite-admin/tickets/${id}`)
  },
  replyTicket(
    id: number,
    payload: { body: string; is_internal_note?: boolean; attachment_ids?: number[]; next_status?: TicketStatus },
  ) {
    return apiRequest<TicketMessage>(`/subsite-admin/tickets/${id}/replies`, { method: 'POST', body: payload })
  },
  updateTicketStatus(id: number, status: TicketStatus) {
    return apiRequest<SupportTicket>(`/subsite-admin/tickets/${id}/status`, { method: 'PUT', body: { status } })
  },
  escalateTicket(id: number, note?: string) {
    return apiRequest<SupportTicket>(`/subsite-admin/tickets/${id}/escalate`, { method: 'POST', body: { note: note || '' } })
  },
  getSelfOperatedOverview(signal?: AbortSignal) {
    return apiRequest<SubsiteSelfOperatedOwnerOverview>('/subsite-admin/self-operated/overview', { signal })
  },
  listSelfOperatedAccounts(params: { page?: number; page_size?: number; platform?: string; status?: string; search?: string } = {}) {
    return apiRequest<PaginatedResult<SubsiteSelfOperatedAccountItem>>('/subsite-admin/self-operated/accounts', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        platform: params.platform || undefined,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  createSelfOperatedAccount(payload: SubsiteSelfOperatedAccountCreatePayload) {
    return apiRequest<SubsiteSelfOperatedAccountItem>('/subsite-admin/self-operated/accounts', { method: 'POST', body: payload })
  },
  updateSelfOperatedAccount(id: number, payload: SubsiteSelfOperatedAccountUpdatePayload) {
    return apiRequest<SubsiteSelfOperatedAccountItem>(`/subsite-admin/self-operated/accounts/${id}`, {
      method: 'PUT',
      body: payload,
    })
  },
  deleteSelfOperatedAccount(id: number) {
    return apiRequest<{ deleted: boolean }>(`/subsite-admin/self-operated/accounts/${id}`, { method: 'DELETE' })
  },
  listSelfOperatedGroups() {
    return apiRequest<SubsiteSelfOperatedGroupItem[]>('/subsite-admin/self-operated/groups')
  },
  createSelfOperatedGroup(payload: SubsiteSelfOperatedGroupCreatePayload) {
    return apiRequest<SubsiteSelfOperatedGroupItem>('/subsite-admin/self-operated/groups', { method: 'POST', body: payload })
  },
  updateSelfOperatedGroup(id: number, payload: SubsiteSelfOperatedGroupUpdatePayload) {
    return apiRequest<SubsiteSelfOperatedGroupItem>(`/subsite-admin/self-operated/groups/${id}`, {
      method: 'PUT',
      body: payload,
    })
  },
  deleteSelfOperatedGroup(id: number) {
    return apiRequest<{ deleted: boolean }>(`/subsite-admin/self-operated/groups/${id}`, { method: 'DELETE' })
  },
  bindSelfOperatedGroupAccounts(id: number, accountIds: number[]) {
    return apiRequest<SubsiteSelfOperatedGroupItem>(`/subsite-admin/self-operated/groups/${id}/accounts`, {
      method: 'PUT',
      body: { account_ids: accountIds },
    })
  },
  listBonusCodes(params: { page?: number; page_size?: number; status?: string; search?: string } = {}) {
    return apiRequest<SubsiteBonusCodeListResponse>('/subsite-admin/self-operated/bonus-codes', {
      params: {
        page: params.page ?? 1,
        page_size: params.page_size ?? 20,
        status: params.status || undefined,
        search: params.search || undefined,
      },
    })
  },
  issueBonusCodes(payload: { count: number; amount_per_code: number; expires_at?: string | null; notes?: string }) {
    return apiRequest<SubsiteRedeemCodeItem[]>('/subsite-admin/self-operated/bonus-codes', { method: 'POST', body: payload })
  },
  revokeBonusCode(id: number) {
    return apiRequest<SubsiteRedeemCodeItem>(`/subsite-admin/self-operated/bonus-codes/${id}/revoke`, { method: 'POST' })
  },
}
