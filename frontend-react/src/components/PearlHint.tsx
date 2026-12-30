/**
 * PearlHint — subtle help tooltip / click-pinned popover,
 * 1:1 mirror of Vue frontend/src/ui/pearl/components/primitives/PearlHint.vue.
 */
import { useEffect, useRef, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import { useLocale } from '@/app/useLocale'

export function PearlHint({
  text,
  title = '',
  label = '',
  align = 'center',
}: {
  text: string
  title?: string
  label?: string
  align?: 'left' | 'center' | 'right'
}) {
  const { t } = useLocale()
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const timerRef = useRef<number | null>(null)

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPinned(false)
        setOpen(false)
      }
    }
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false)
        setOpen(false)
      }
    }
    document.addEventListener('click', onDocClick)
    document.addEventListener('keydown', onKeydown)
    return () => {
      document.removeEventListener('click', onDocClick)
      document.removeEventListener('keydown', onKeydown)
    }
  }, [open])

  useEffect(() => () => clearTimer(), [])

  const showOnHover = () => {
    clearTimer()
    setOpen(true)
  }

  const scheduleHide = () => {
    if (pinned) return
    clearTimer()
    timerRef.current = window.setTimeout(() => setOpen(false), 140)
  }

  const togglePin = (e: React.MouseEvent) => {
    e.stopPropagation()
    clearTimer()
    if (pinned) {
      setPinned(false)
      setOpen(false)
    } else {
      setPinned(true)
      setOpen(true)
    }
  }

  return (
    <span
      ref={rootRef}
      className="pearl-hint"
      onMouseEnter={showOnHover}
      onMouseLeave={scheduleHide}
    >
      <button
        type="button"
        className="pearl-hint-trigger"
        aria-label={label || t('common.details')}
        aria-expanded={open}
        onFocus={showOnHover}
        onBlur={scheduleHide}
        onClick={togglePin}
      >
        <HelpCircle size={13} aria-hidden="true" />
      </button>
      {open ? (
        <span
          role="tooltip"
          className="pearl-hint-pop"
          data-align={align}
          onMouseEnter={showOnHover}
          onMouseLeave={scheduleHide}
        >
          {title ? <strong className="pearl-hint-title">{title}</strong> : null}
          <span className="pearl-hint-text">{text}</span>
        </span>
      ) : null}
    </span>
  )
}
