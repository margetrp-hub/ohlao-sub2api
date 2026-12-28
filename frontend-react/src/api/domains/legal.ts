/**
 * Legal domain (v0.2.33-OL.1.1). Vue counterpart: views/public/LegalDocumentView.vue.
 * Login agreement documents ride on public settings (login_agreement_documents);
 * `admin-compliance` build-time imports the shared repo Markdown source.
 */
import adminComplianceEnMd from '../../../../docs/legal/admin-compliance.en.md?raw'
import adminComplianceZhMd from '../../../../docs/legal/admin-compliance.zh.md?raw'
import type { LegalDocument } from '../contracts/legal'
import { getPublicSettings } from './auth'

export async function getLegalDocument(
  documentId: string,
  options: { adminComplianceTitle: string; locale: 'zh' | 'en' },
): Promise<{ document: LegalDocument | null; loadFailed: boolean }> {
  if (documentId === 'admin-compliance') {
    return {
      loadFailed: false,
      document: {
        id: 'admin-compliance',
        title: options.adminComplianceTitle,
        contentMd: options.locale === 'en' ? adminComplianceEnMd : adminComplianceZhMd,
        updatedAt: '',
        kind: 'adminCompliance',
      },
    }
  }
  const settings = await getPublicSettings(true)
  if (!settings) return { document: null, loadFailed: true }
  const doc = (settings.login_agreement_documents ?? []).find((d) => d.id === documentId)
  if (!doc) return { document: null, loadFailed: false }
  return {
    loadFailed: false,
    document: {
      id: doc.id,
      title: doc.title,
      contentMd: doc.content_md ?? '',
      updatedAt: settings.login_agreement_updated_at ?? '',
      kind: 'loginAgreement',
    },
  }
}

export const legalDomain = { getLegalDocument }
