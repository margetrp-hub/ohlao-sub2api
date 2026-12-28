/**
 * Markdown rendering with the same stack as Vue LegalDocumentView:
 * marked (gfm + breaks) -> DOMPurify sanitize -> innerHTML.
 */
import { useMemo } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

marked.setOptions({ breaks: true, gfm: true })

export function Markdown({ source, className }: { source: string; className?: string }) {
  const html = useMemo(() => {
    if (!source.trim()) return ''
    return DOMPurify.sanitize(marked.parse(source) as string)
  }, [source])
  return <div className={`react-markdown ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />
}
