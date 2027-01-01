/**
 * UsageMetricPopover — 1:1 port of Vue UsageMetricPopover.vue.
 * Uses a themed React portal (useUiPortalThemeProps) so popovers never clip
 * inside horizontal-scroll tables and automatically inherit Paper / Liquid Glass / Dark Mode.
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Info, X } from 'lucide-react'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'

let closeActiveMetric: (() => void) | undefined

export interface UsageMetricPopoverProps {
  title: string
  label?: string
  description?: string
  trigger?: ReactNode
  children: ReactNode
}

function computePopoverStyle(anchor: HTMLElement | null): CSSProperties {
  if (!anchor || typeof window === 'undefined') {
    return { position: 'fixed', top: 0, left: 0, zIndex: 10070 }
  }
  const rect = anchor.getBoundingClientRect()
  const margin = 12
  const width = Math.min(340, window.innerWidth - margin * 2)
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < 340 && spaceAbove > spaceBelow

  const rawLeft = rect.right - width
  const left = Math.max(margin, Math.min(window.innerWidth - width - margin, rawLeft))

  if (openUp) {
    return {
      position: 'fixed',
      bottom: Math.round(window.innerHeight - rect.top + 8),
      left: Math.round(left),
      width: Math.round(width),
      maxHeight: Math.round(Math.min(540, Math.max(160, spaceAbove - 10))),
      zIndex: 10070,
    }
  }
  return {
    position: 'fixed',
    top: Math.round(rect.bottom + 8),
    left: Math.round(left),
    width: Math.round(width),
    maxHeight: Math.round(Math.min(540, Math.max(160, spaceBelow - 10))),
    zIndex: 10070,
  }
}

export function UsageMetricPopover({
  title,
  label,
  description,
  trigger,
  children,
}: UsageMetricPopoverProps) {
  const { t } = useLocale()
  const contentId = useId()
  const portalProps = useUiPortalThemeProps()

  const [open, setOpen] = useState(false)
  const [posStyle, setPosStyle] = useState<CSSProperties>(() => computePopoverStyle(null))

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const contentRef = useRef<HTMLDivElement | null>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pinnedRef = useRef(false)
  const hoveredTriggerRef = useRef(false)
  const hoveredContentRef = useRef(false)
  const openRef = useRef(false)

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current !== undefined) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = undefined
    }
  }, [])

  const ownsFocus = useCallback(() => {
    if (typeof document === 'undefined') return false
    return (
      document.activeElement === triggerRef.current ||
      Boolean(contentRef.current?.contains(document.activeElement))
    )
  }, [])

  const closeRef = useRef<(restore?: boolean) => void>(() => {})

  const close = useCallback(
    (restore = false) => {
      cancelClose()
      pinnedRef.current = false
      hoveredTriggerRef.current = false
      hoveredContentRef.current = false
      openRef.current = false
      setOpen(false)
      if (closeActiveMetric === closeRef.current) {
        closeActiveMetric = undefined
      }
      if (restore) {
        requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }))
      }
    },
    [cancelClose],
  )

  closeRef.current = () => close(false)

  const show = useCallback(
    (pin = false) => {
      cancelClose()
      if (closeActiveMetric && closeActiveMetric !== closeRef.current) {
        closeActiveMetric()
      }
      closeActiveMetric = closeRef.current
      pinnedRef.current = pinnedRef.current || pin
      openRef.current = true
      setPosStyle(computePopoverStyle(triggerRef.current))
      setOpen(true)
    },
    [cancelClose],
  )

  const scheduleClose = useCallback(() => {
    cancelClose()
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = undefined
      if (
        !pinnedRef.current &&
        !hoveredTriggerRef.current &&
        !hoveredContentRef.current &&
        !ownsFocus()
      ) {
        close(false)
      }
    }, 150)
  }, [cancelClose, close, ownsFocus])

  useEffect(() => {
    return () => {
      cancelClose()
      if (closeActiveMetric === closeRef.current) {
        closeActiveMetric = undefined
      }
    }
  }, [cancelClose])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const updatePos = () => setPosStyle(computePopoverStyle(triggerRef.current))
    updatePos()

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !contentRef.current?.contains(target)
      ) {
        close(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        close(ownsFocus())
      }
    }
    let raf = 0
    const onMove = () => {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          const anchor = triggerRef.current
          if (anchor) {
            const rect = anchor.getBoundingClientRect()
            if (rect.bottom < 56 || rect.top > window.innerHeight) {
              close(false)
              return
            }
          }
          updatePos()
        })
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onMove, { passive: true })
    window.addEventListener('scroll', onMove, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, { capture: true })
    }
  }, [open, close, ownsFocus])

  const handlePointerEnterTrigger = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return
    hoveredTriggerRef.current = true
    show(false)
  }

  const handlePointerLeaveTrigger = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return
    hoveredTriggerRef.current = false
    scheduleClose()
  }

  const handlePointerEnterContent = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    hoveredContentRef.current = true
    cancelClose()
  }

  const handlePointerLeaveContent = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    hoveredContentRef.current = false
    scheduleClose()
  }

  const handleClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    e.preventDefault()
    if (openRef.current && pinnedRef.current) {
      close(ownsFocus())
    } else {
      show(true)
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`pearl-usage-info${trigger ? ' pearl-usage-info--amount' : ''}`}
        aria-label={label || title}
        aria-expanded={open}
        aria-controls={open ? contentId : undefined}
        aria-haspopup="dialog"
        data-state={open ? 'open' : 'closed'}
        onPointerEnter={handlePointerEnterTrigger}
        onPointerLeave={handlePointerLeaveTrigger}
        onFocus={() => show(false)}
        onBlur={scheduleClose}
        onClick={handleClick}
      >
        {trigger}
        <Info size={14} strokeWidth={1.65} aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div {...portalProps}>
              <div
                ref={contentRef}
                id={contentId}
                role="dialog"
                aria-label={title}
                className="pearl-usage-popover"
                style={posStyle}
                onPointerEnter={handlePointerEnterContent}
                onPointerLeave={handlePointerLeaveContent}
                onFocus={cancelClose}
                onBlur={scheduleClose}
              >
                <div className="pearl-usage-popover-heading">
                  <strong>{title}</strong>
                  <button
                    type="button"
                    className="pearl-usage-popover-close"
                    aria-label={t('usage.closeDetails')}
                    onClick={() => close(ownsFocus())}
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
                {description ? (
                  <p className="pearl-usage-popover-description">{description}</p>
                ) : null}
                <div className="pearl-usage-popover-content">{children}</div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
