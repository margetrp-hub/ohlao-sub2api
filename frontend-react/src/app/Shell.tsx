/**
 * Shell — thin compatibility wrapper around ThemeRoot.
 * Individual pages choose their exact 1:1 Vue counterpart shell:
 * - PublicSiteLayout (/docs, /catalog, guest /model-plaza)
 * - PearlWorkspaceShell (authenticated /model-plaza, Batch 2-5 user workspace)
 * - Standalone public headers (/key-usage, /legal/:documentId)
 */
import type { ReactNode } from 'react'
import { ThemeRoot } from './ThemeRoot'

export function Shell({ children }: { children: ReactNode }) {
  return <ThemeRoot>{children}</ThemeRoot>
}
