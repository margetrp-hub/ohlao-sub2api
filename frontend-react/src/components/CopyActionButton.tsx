/**
 * CopyActionButton — unified tactile copy control with <Check> icon flip,
 * aria-live status, error handling, timer cleanup, and >= 32px touch ergonomics.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'

export interface CopyActionButtonProps {
  text: string
  label?: string
  copiedLabel?: string
  ariaLabel?: string
  title?: string
  className?: string
  iconSize?: number
  iconOnly?: boolean
  showToast?: boolean
  toastMessage?: string
  disabled?: boolean
  style?: CSSProperties
  children?: ReactNode
}

export function CopyActionButton({
  text,
  label,
  copiedLabel,
  ariaLabel,
  title,
  className = 'btn btn-secondary btn-sm',
  iconSize = 14,
  iconOnly = false,
  showToast = true,
  toastMessage,
  disabled = false,
  style,
  children,
}: CopyActionButtonProps) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const effectiveLabel = label ?? t('common.copy')
  const effectiveCopied = copiedLabel ?? t('common.copied')

  async function handleCopy() {
    if (disabled || !text) return
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        setCopied(false)
        timerRef.current = null
      }, 1600)
      if (showToast) {
        toast.notify({ title: toastMessage ?? effectiveCopied, tone: 'success' })
      }
    } catch {
      toast.notify({
        title: isZh ? '复制失败，请手动复制' : 'Copy failed — please copy manually',
        tone: 'danger',
      })
    }
  }

  return (
    <button
      type="button"
      className={`${className}${copied ? ' is-copied' : ''}`}
      data-copied={copied ? 'true' : undefined}
      aria-label={ariaLabel || title || effectiveLabel}
      title={title || ariaLabel || effectiveLabel}
      disabled={disabled || !text}
      style={style}
      onClick={(e) => {
        e.stopPropagation()
        void handleCopy()
      }}
    >
      {copied ? (
        <Check size={iconSize} className="pearl-pop-check" aria-hidden="true" />
      ) : (
        <Copy size={iconSize} aria-hidden="true" />
      )}
      {!iconOnly ? (
        <span>{copied ? effectiveCopied : children ?? effectiveLabel}</span>
      ) : null}
      <span className="sr-only" role="status" aria-live="polite">
        {copied ? effectiveCopied : ''}
      </span>
    </button>
  )
}
