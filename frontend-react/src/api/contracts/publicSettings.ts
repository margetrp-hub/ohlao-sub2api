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
  subscription_enabled?: boolean
  is_subsite?: boolean
  subsite_default_theme_mode?: string
  subsite_default_theme_palette?: string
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
