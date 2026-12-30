/**
 * PublicCopy — editorial copy button with zero-width-jump label reserve,
 * 1:1 mirror of Vue frontend/src/ui/public/PublicCopy.vue.
 */
import { useEffect, useRef, useState } from 'react'
import { Check, CircleAlert, Copy } from 'lucide-react'
import { useLocale } from '@/app/useLocale'

export function PublicCopy({
  value,
  label,
  compact = false,
}: {
  value: string
  label: string
  compact?: boolean
}) {
  const { locale } = useLocale()
  const en = locale !== 'zh'
  const [state, setState] = useState<'idle' | 'pending' | 'done' | 'failed'>('idle')
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const copy = async () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setState('pending')
    try {
      await navigator.clipboard.writeText(value)
      setState('done')
      timerRef.current = window.setTimeout(() => setState('idle'), 1800)
    } catch {
      setState('failed')
      timerRef.current = window.setTimeout(() => setState('idle'), 2600)
    }
  }

  const action = en
    ? `Copy ${label === '本页' ? 'page' : label}`
    : `复制${label}`
  const idle = en ? 'Copy' : label === '本页' ? '复制本页' : '复制'
  const feedback =
    state === 'done'
      ? en
        ? 'Copied'
        : '已复制'
      : state === 'failed'
        ? en
          ? 'Copy manually'
          : '请手动复制'
        : ''

  return (
    <button
      className="public-copy"
      type="button"
      aria-label={action}
      title={feedback || action}
      data-state={state}
      aria-busy={state === 'pending'}
      onClick={() => void copy()}
    >
      {state === 'done' ? (
        <Check size={15} />
      ) : state === 'failed' ? (
        <CircleAlert size={15} />
      ) : (
        <Copy size={15} />
      )}
      {!compact ? (
        <span className="copy-label" data-reserve={en ? 'Copied' : idle} aria-hidden="true">
          {state === 'done' ? feedback : idle}
        </span>
      ) : null}
      <span aria-live="polite" className={state === 'failed' ? 'copy-help' : 'sr-only'}>
        {feedback}
      </span>
    </button>
  )
}
