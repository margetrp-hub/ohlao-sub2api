/**
 * DocCodeBlock — multi-language dark terminal code block with copy button,
 * 1:1 mirror of Vue frontend/src/ui/public/DocCodeBlock.vue.
 */
import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import type { DocCode } from '@/api/domains/docs'
import { useLocale } from '@/app/useLocale'

export function DocCodeBlock({ examples }: { examples: DocCode[] }) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const [selected, setSelected] = useState(0)
  const [state, setState] = useState<'idle' | 'pending' | 'done' | 'failed'>('idle')
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    setSelected(0)
  }, [examples])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const current = examples[selected] || examples[0]
  if (!current) return null

  const copy = async () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setState('pending')
    try {
      await navigator.clipboard.writeText(current.code)
      setState('done')
      timerRef.current = window.setTimeout(() => setState('idle'), 1800)
    } catch {
      setState('failed')
      timerRef.current = window.setTimeout(() => setState('idle'), 2600)
    }
  }

  return (
    <div className="oh-doc-code">
      <div className="oh-doc-code-toolbar">
        <div className="oh-doc-code-tabs" role="group" aria-label={isZh ? '代码语言' : 'Code language'}>
          {examples.map((example, i) => (
            <button
              key={example.label}
              type="button"
              aria-pressed={selected === i}
              onClick={() => setSelected(i)}
            >
              {example.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="oh-doc-copy"
          data-state={state}
          aria-busy={state === 'pending'}
          onClick={() => void copy()}
        >
          {state === 'done' ? <Check size={14} /> : <Copy size={14} />}
          <span aria-live="polite">
            {state === 'done' ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}
          </span>
        </button>
      </div>
      <pre key={current.label} tabIndex={0} aria-label={isZh ? `${current.label} 示例代码` : `${current.label} example code`}>
        <code>{current.code}</code>
      </pre>
      {state === 'failed' ? (
        <p role="status" className="oh-doc-copy-error">
          {isZh ? '无法访问剪贴板，请选中代码手动复制。' : 'Clipboard unavailable. Please select and copy manually.'}
        </p>
      ) : null}
    </div>
  )
}
