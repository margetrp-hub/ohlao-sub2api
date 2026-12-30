/**
 * Public settings DTO — GET /api/v1/settings/public (Vue api/auth.ts
 * getPublicSettings) and the backend-injected window.__APP_CONFIG__ twin.
 * Only the fields batch-1 pages consume are typed; the rest pass through.
 * Last verified against Vue source (stores/app.ts, views/public/
 * LegalDocumentView.vue): 2026-12-28.
 */
export interface LoginAgreementDocument {
  id: string
  title: string
  content_md: string
}

export interface CustomMenuItem {
  id: string
  label: string
  url: string
  icon_svg?: string
  visibility?: 'user' | 'admin'
  sort_order?: number
  page_slug?: string
  hide_open_button?: boolean
  workspace?: string
}

export interface PublicSettings {
  site_name?: string
  site_logo?: string
  site_subtitle?: string
  api_base_url?: string
  doc_url?: string
  version?: string
  contact_info?: string
  backend_mode_enabled?: boolean
  model_plaza_enabled?: boolean
  model_plaza_require_auth?: boolean
  available_channels_enabled?: boolean
  channel_monitor_enabled?: boolean
  subscription_enabled?: boolean
  payment_enabled?: boolean
  payment_balance_disabled?: boolean
  purchase_subscription_enabled?: boolean
  purchase_subscription_url?: string
  studio_enabled?: boolean
  game_enabled?: boolean
  affiliate_enabled?: boolean
  mcp_enabled?: boolean
  ticket_enabled?: boolean
  ticket_min_balance?: number
  subsite_enabled?: boolean
  subsite_self_apply_enabled?: boolean
  team_enabled?: boolean
  team_self_apply_enabled?: boolean
  is_subsite?: boolean
  subsite_home_theme?: string
  subsite_footer_text?: string
  subsite_default_theme_mode?: string
  subsite_default_theme_palette?: string
  balance_low_notify_enabled?: boolean
  balance_low_notify_threshold?: number
  linuxdo_oauth_enabled?: boolean
  dingtalk_oauth_enabled?: boolean
  wechat_oauth_enabled?: boolean
  wechat_oauth_open_enabled?: boolean
  wechat_oauth_mp_enabled?: boolean
  oidc_oauth_enabled?: boolean
  oidc_oauth_provider_name?: string
  passkey_enabled?: boolean
  custom_menu_items?: CustomMenuItem[]
  feature_flags?: Record<string, boolean>
  login_agreement_documents?: LoginAgreementDocument[]
  login_agreement_updated_at?: string
  login_agreement_content_deferred?: boolean
  frontend_react_routes?: string[]
  [key: string]: unknown
}

declare global {
  interface Window {
    __APP_CONFIG__?: PublicSettings
  }
}
