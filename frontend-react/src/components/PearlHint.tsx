/**
 * PearlHint — subtle help tooltip / click-pinned popover rendered via Portal
 * so parent overflow:hidden containers never clip it.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { HelpCircle } from 'lucide-react'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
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
  const [popStyle, setPopStyle] = useState<CSSProperties>({})
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popRef = useRef<HTMLSpanElement | null>(null)
  const timerRef = useRef<number | null>(null)
  const portalProps = useUiPortalThemeProps()

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const updatePos = useCallback(() => {
    if (typeof window === 'undefined' || !triggerRef.current) return
    const rect = triggerRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const margin = 12
    const popW = Math.min(296, vw - margin * 2)
    const spaceAbove = rect.top - margin
    const openDown = spaceAbove < 120

    let left =
      align === 'left'
        ? rect.left
        : align === 'right'
          ? rect.right - popW
          : rect.left + rect.width / 2 - popW / 2
    left = Math.max(margin, Math.min(vw - popW - margin, left))

    if (openDown) {
      setPopStyle({
        position: 'fixed',
        top: Math.round(Math.min(vh - 60, rect.bottom + 8)),
        left: Math.round(left),
        maxWidth: Math.round(popW),
      })
    } else {
      setPopStyle({
        position: 'fixed',
        bottom: Math.round(vh - rect.top + 8),
        left: Math.round(left),
        maxWidth: Math.round(popW),
      })
    }
  }, [align])

  useEffect(() => {
    if (!open) return
    updatePos()
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !rootRef.current?.contains(target) &&
        !popRef.current?.contains(target)
      ) {
        setPinned(false)
        setOpen(false)
      }
    }
    const onKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setPinned(false)
        setOpen(false)
      }
    }
    let raf = 0
    const onMove = () => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (!triggerRef.current) return
        const r = triggerRef.current.getBoundingClientRect()
        if (r.bottom < 48 || r.top > window.innerHeight) {
          setPinned(false)
          setOpen(false)
          return
        }
        updatePos()
      })
    }
    document.addEventListener('click', onDocClick)
    document.addEventListener('keydown', onKeydown, true)
    window.addEventListener('resize', onMove, { passive: true })
    window.addEventListener('scroll', onMove, { capture: true, passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      document.removeEventListener('click', onDocClick)
      document.removeEventListener('keydown', onKeydown, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, updatePos])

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
        ref={triggerRef}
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
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div {...portalProps}>
              <span
                ref={popRef}
                role={pinned ? 'dialog' : 'tooltip'}
                className="pearl-hint-pop"
                data-align={align}
                style={popStyle}
                onMouseEnter={showOnHover}
                onMouseLeave={scheduleHide}
              >
                {title ? <strong className="pearl-hint-title">{title}</strong> : null}
                <span className="pearl-hint-text">{text}</span>
              </span>
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
