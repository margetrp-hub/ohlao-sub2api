/**
 * Legal DTOs. There is no dedicated legal API: documents ride on public
 * settings (login_agreement_documents), except `admin-compliance`, whose
 * Markdown is build-time imported from docs/legal/*.md in the Vue build
 * (views/public/LegalDocumentView.vue). See domains/legal.ts for the TODO.
 */
export type { LoginAgreementDocument } from './publicSettings'

export interface LegalDocument {
  id: string
  title: string
  contentMd: string
  updatedAt: string
  kind: 'loginAgreement' | 'adminCompliance'
}
