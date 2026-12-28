/**
 * Docs DTOs. /docs has no backend API in the Vue app either: content is a
 * pure-TS builder (ui/public/docs.ts + docGuides.ts), ported verbatim into
 * features/docs/content/. These types mirror that builder's output.
 */
export type { DocCode, DocDownload, DocPage, DocSection } from '@/features/docs/content/docs'
