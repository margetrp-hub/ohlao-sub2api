/**
 * Legal domain. Vue counterpart: views/public/LegalDocumentView.vue.
 * Documents come from public settings (login_agreement_documents); there is
 * no per-document endpoint. `admin-compliance` is special: Vue build-time
 * imports docs/legal/admin-compliance.{zh,en}.md?raw from the repo root.
 *
 * TODO(batch-1 follow-up, needs repo access): vendor those two Markdown
 * files the same way (build-time ?raw import from ../../../docs/legal/) once
 * frontend-react/ sits in the repo. Until then admin-compliance resolves to
 * an empty body and the page shows the legal.empty state — no fabricated text.
 */
import type { LegalDocument } from '../contracts/legal'
import { getPublicSettings } from './auth'

export async function getLegalDocument(
  documentId: string,
  titles: { adminCompliance: string },
): Promise<{ document: LegalDocument | null; loadFailed: boolean }> {
  if (documentId === 'admin-compliance') {
    return {
      loadFailed: false,
      document: {
        id: 'admin-compliance',
        title: titles.adminCompliance,
        contentMd: '', // TODO: docs/legal/admin-compliance.{zh,en}.md (see header)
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
