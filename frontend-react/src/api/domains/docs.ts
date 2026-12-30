/**
 * Docs domain. No backend API exists for /docs (Vue builds content in the
 * browser from ui/public/docs.ts + docGuides.ts, ported verbatim to
 * features/docs/content/). This domain is the single entry pages use, so a
 * future docs API would only change this file.
 */
import {
  buildDocs,
  docSearchText,
  type DocCode,
  type DocDownload,
  type DocPage,
  type DocSection,
} from '@/features/docs/content/docs'

export interface DocsCatalog {
  pages: DocPage[]
  byId: Map<string, DocPage>
}

export function getDocsCatalog(apiBase: string, isSubsite: boolean, brandName?: string): DocsCatalog {
  const pages = buildDocs(apiBase, { isSubsite, brandName })
  return { pages, byId: new Map(pages.map((p) => [p.id, p])) }
}

export { docSearchText }
export type { DocPage, DocSection, DocCode, DocDownload }
export const docsDomain = { getDocsCatalog, docSearchText }
