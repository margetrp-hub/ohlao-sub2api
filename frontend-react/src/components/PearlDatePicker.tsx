/**
 * PearlDateRangePicker — CraftUI luxury floating calendar popover replacing ugly OS <input type="date">.
 * Features quick presets, year/month fast switcher, hover range preview, today ring, and full
 * Paper / Liquid Glass / Frost-Gold / Ink / Dark Mode inheritance.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { formatDateLocalInput } from '@/lib/format'

export interface PearlDateRangePickerProps {
  startDate: string
  endDate: string
  onChange: (nextStart: string, nextEnd: string) => void
  placeholder?: string
  ariaLabel?: string
  align?: 'start' | 'end'
  allowClear?: boolean
  disabled?: boolean
  className?: string
  size?: 'sm' | 'md'
}

function parseIso(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (Number.isNaN(dt.getTime())) return null
  return dt
}

function offsetDate(base: Date, deltaDays: number): string {
  const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays)
  return formatDateLocalInput(dt)
}

function buildCalendarCells(year: number, monthIndex: number) {
  const first = new Date(year, monthIndex, 1)
  const startOffset = (first.getDay() + 6) % 7 // Monday = 0
  const gridStart = new Date(year, monthIndex, 1 - startOffset)
  const cells: Array<{ iso: string; day: number; outside: boolean }> = []
  for (let i = 0; i < 42; i++) {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)
    cells.push({
      iso: formatDateLocalInput(dt),
      day: dt.getDate(),
      outside: dt.getMonth() !== monthIndex,
    })
  }
  return cells
}

function computePopoverStyle(anchor: HTMLElement | null, align: 'start' | 'end'): CSSProperties {
  if (!anchor || typeof window === 'undefined') {
    return { position: 'fixed', top: 0, left: 0, width: 320, zIndex: 10060 }
  }
  const rect = anchor.getBoundingClientRect()
  const popW = Math.min(344, Math.max(292, window.innerWidth - 20))
  const margin = 10
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < 365 && spaceAbove > spaceBelow
  const rawLeft = align === 'end' ? rect.right - popW : rect.left
  const left = Math.max(margin, Math.min(window.innerWidth - popW - margin, rawLeft))

  return openUp
    ? {
        position: 'fixed',
        bottom: Math.round(window.innerHeight - rect.top + 8),
        left: Math.round(left),
        width: Math.round(popW),
        zIndex: 10060,
      }
    : {
        position: 'fixed',
        top: Math.round(rect.bottom + 8),
        left: Math.round(left),
        width: Math.round(popW),
        zIndex: 10060,
      }
}

const WEEKDAYS_ZH = ['一', '二', '三', '四', '五', '六', '日']
const WEEKDAYS_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function PearlDateRangePicker({
  startDate,
  endDate,
  onChange,
  placeholder,
  ariaLabel,
  align = 'start',
  allowClear = false,
  disabled = false,
  className = '',
  size = 'md',
}: PearlDateRangePickerProps) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const id = useId()
  const dialogId = `${id}-calendar`

  const [open, setOpen] = useState(false)
  const [monthPicker, setMonthPicker] = useState(false)
  const [draftStart, setDraftStart] = useState<string | null>(null)
  const [hoverIso, setHoverIso] = useState<string | null>(null)
  const [view, setView] = useState(() => {
    const dt = parseIso(startDate) ?? parseIso(endDate) ?? new Date()
    return { year: dt.getFullYear(), month: dt.getMonth() }
  })
  const [popStyle, setPopStyle] = useState<CSSProperties>(() => computePopoverStyle(null, align))

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popRef = useRef<HTMLDivElement | null>(null)
  const portalProps = useUiPortalThemeProps()

  const todayDate = useMemo(() => new Date(), [])
  const todayIso = useMemo(() => formatDateLocalInput(todayDate), [todayDate])
  const cells = useMemo(() => buildCalendarCells(view.year, view.month), [view.year, view.month])

  const presets = useMemo(() => {
    const monthStart = formatDateLocalInput(new Date(todayDate.getFullYear(), todayDate.getMonth(), 1))
    return [
      { id: 'today', label: isZh ? '今天' : 'Today', start: todayIso, end: todayIso },
      { id: 'yesterday', label: isZh ? '昨天' : 'Yesterday', start: offsetDate(todayDate, -1), end: offsetDate(todayDate, -1) },
      { id: '7d', label: isZh ? '近 7 天' : 'Last 7d', start: offsetDate(todayDate, -6), end: todayIso },
      { id: '30d', label: isZh ? '近 30 天' : 'Last 30d', start: offsetDate(todayDate, -29), end: todayIso },
      { id: 'month', label: isZh ? '本月' : 'This month', start: monthStart, end: todayIso },
    ]
  }, [isZh, todayDate, todayIso])

  const updatePos = useCallback(() => {
    setPopStyle(computePopoverStyle(triggerRef.current, align))
  }, [align])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    updatePos()
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (target && !triggerRef.current?.contains(target) && !popRef.current?.contains(target)) {
        setOpen(false)
        setMonthPicker(false)
        setDraftStart(null)
        setHoverIso(null)
      }
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setOpen(false)
        setMonthPicker(false)
        setDraftStart(null)
        setHoverIso(null)
        triggerRef.current?.focus()
      }
    }
    let raf = 0
    const onMove = () => {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          updatePos()
        })
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', onMove, { passive: true })
    window.addEventListener('scroll', onMove, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, updatePos])

  const previewStart =
    draftStart && hoverIso
      ? hoverIso < draftStart
        ? hoverIso
        : draftStart
      : draftStart ?? startDate
  const previewEnd =
    draftStart && hoverIso
      ? hoverIso < draftStart
        ? draftStart
        : hoverIso
      : draftStart ?? endDate

  function stepMonth(delta: number) {
    setView((prev) => {
      const dt = new Date(prev.year, prev.month + delta, 1)
      return { year: dt.getFullYear(), month: dt.getMonth() }
    })
  }

  function stepYear(delta: number) {
    setView((prev) => ({ year: prev.year + delta, month: prev.month }))
  }

  function handleDayClick(iso: string) {
    if (draftStart === null) {
      setDraftStart(iso)
    } else {
      const [s, e] = iso < draftStart ? [iso, draftStart] : [draftStart, iso]
      setDraftStart(null)
      setHoverIso(null)
      onChange(s, e)
      setOpen(false)
      triggerRef.current?.focus()
    }
  }

  function applyPreset(start: string, end: string) {
    setDraftStart(null)
    setHoverIso(null)
    setMonthPicker(false)
    onChange(start, end)
    const dt = parseIso(start)
    if (dt) setView({ year: dt.getFullYear(), month: dt.getMonth() })
    setOpen(false)
    triggerRef.current?.focus()
  }

  const hasValue = Boolean(startDate || endDate)
  const summaryLabel = hasValue
    ? startDate && endDate
      ? startDate === endDate
        ? startDate
        : `${startDate}  →  ${endDate}`
      : `${startDate || '…'}  →  ${endDate || '…'}`
    : placeholder || (isZh ? '选择日期范围' : 'Select date range')

  const weekdays = isZh ? WEEKDAYS_ZH : WEEKDAYS_EN

  return (
    <>
      <div className="pearl-date-trigger-wrap">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel || (isZh ? '选择日期范围' : 'Select date range')}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? dialogId : undefined}
          data-size={size}
          data-open={open ? 'true' : undefined}
          className={`pearl-date-trigger${allowClear && hasValue ? ' has-clear' : ''}${className ? ` ${className}` : ''}`}
          onClick={() => {
            if (disabled) return
            if (open) {
              setOpen(false)
              setMonthPicker(false)
              setDraftStart(null)
              setHoverIso(null)
            } else {
              const base = parseIso(startDate) ?? parseIso(endDate) ?? new Date()
              setView({ year: base.getFullYear(), month: base.getMonth() })
              setMonthPicker(false)
              updatePos()
              setOpen(true)
            }
          }}
        >
          <Calendar size={14} className="pearl-date-icon" aria-hidden="true" />
          <span className={`pearl-date-summary${!hasValue ? ' is-placeholder' : ''}`}>
            {summaryLabel}
          </span>
        </button>
        {allowClear && hasValue ? (
          <button
            type="button"
            className="pearl-date-clear-btn"
            aria-label={isZh ? '清除日期' : 'Clear dates'}
            onClick={(e) => {
              e.stopPropagation()
              onChange('', '')
            }}
          >
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div {...portalProps}>
            <div
              ref={popRef}
              id={dialogId}
              role="dialog"
              aria-label={isZh ? '日历日期选择' : 'Date range calendar'}
              className="pearl-calendar-popover ui-popover"
              style={popStyle}
            >
              <div className="pearl-cal-presets" role="group" aria-label={isZh ? '快捷时间范围' : 'Quick ranges'}>
                {presets.map((p) => {
                  const active = startDate === p.start && endDate === p.end && !draftStart
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`pearl-cal-preset${active ? ' is-active' : ''}`}
                      onClick={() => applyPreset(p.start, p.end)}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>

              <div className="pearl-cal-header">
                <div className="pearl-cal-nav-group">
                  <button
                    type="button"
                    className="pearl-cal-nav-btn"
                    aria-label={isZh ? '上一年' : 'Previous year'}
                    onClick={() => stepYear(-1)}
                  >
                    <ChevronsLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="pearl-cal-nav-btn"
                    aria-label={isZh ? '上个月' : 'Previous month'}
                    onClick={() => stepMonth(-1)}
                  >
                    <ChevronLeft size={14} />
                  </button>
                </div>

                <button
                  type="button"
                  className="pearl-cal-title-btn"
                  aria-expanded={monthPicker}
                  onClick={() => setMonthPicker((v) => !v)}
                >
                  {isZh
                    ? `${view.year} 年 ${view.month + 1} 月`
                    : `${MONTHS_EN[view.month]} ${view.year}`}
                </button>

                <div className="pearl-cal-nav-group">
                  <button
                    type="button"
                    className="pearl-cal-nav-btn"
                    aria-label={isZh ? '下个月' : 'Next month'}
                    onClick={() => stepMonth(1)}
                  >
                    <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="pearl-cal-nav-btn"
                    aria-label={isZh ? '下一年' : 'Next year'}
                    onClick={() => stepYear(1)}
                  >
                    <ChevronsRight size={14} />
                  </button>
                </div>
              </div>

              {monthPicker ? (
                <div className="pearl-cal-months">
                  {Array.from({ length: 12 }, (_, mIdx) => {
                    const isCur = mIdx === view.month
                    return (
                      <button
                        key={mIdx}
                        type="button"
                        className={`pearl-cal-month-btn${isCur ? ' is-active' : ''}`}
                        onClick={() => {
                          setView((prev) => ({ year: prev.year, month: mIdx }))
                          setMonthPicker(false)
                        }}
                      >
                        {isZh ? `${mIdx + 1} 月` : MONTHS_EN[mIdx]}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <>
                  <div className="pearl-cal-weekdays" aria-hidden="true">
                    {weekdays.map((wd) => (
                      <span key={wd}>{wd}</span>
                    ))}
                  </div>
                  <div
                    className="pearl-cal-grid"
                    role="grid"
                    onMouseLeave={() => setHoverIso(null)}
                  >
                    {cells.map((cell) => {
                      const isStart = Boolean(previewStart && cell.iso === previewStart)
                      const isEnd = Boolean(previewEnd && cell.iso === previewEnd)
                      const inRange = Boolean(
                        previewStart &&
                          previewEnd &&
                          cell.iso > previewStart &&
                          cell.iso < previewEnd,
                      )
                      const isToday = cell.iso === todayIso
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          className="pearl-cal-day"
                          aria-label={cell.iso}
                          aria-pressed={isStart || isEnd}
                          data-outside={cell.outside ? 'true' : undefined}
                          data-today={isToday ? 'true' : undefined}
                          data-range-start={isStart ? 'true' : undefined}
                          data-range-end={isEnd ? 'true' : undefined}
                          data-in-range={inRange ? 'true' : undefined}
                          onMouseEnter={() => {
                            if (draftStart !== null) setHoverIso(cell.iso)
                          }}
                          onClick={() => handleDayClick(cell.iso)}
                        >
                          <span>{cell.day}</span>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}

              <div className="pearl-cal-footer">
                <span className="pearl-cal-hint">
                  {draftStart
                    ? isZh
                      ? `已选开始：${draftStart}，请选结束日期`
                      : `Start: ${draftStart} — pick end date`
                    : previewStart && previewEnd
                      ? `${previewStart} ~ ${previewEnd}`
                      : isZh
                        ? '点击日期选择起止范围'
                        : 'Click dates to select range'}
                </span>
                <div className="pearl-cal-actions">
                  {allowClear ? (
                    <button
                      type="button"
                      className="pearl-cal-foot-btn"
                      onClick={() => {
                        setDraftStart(null)
                        setHoverIso(null)
                        onChange('', '')
                        setOpen(false)
                      }}
                    >
                      {isZh ? '清空' : 'Clear'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="pearl-cal-foot-btn is-primary"
                    onClick={() => applyPreset(todayIso, todayIso)}
                  >
                    {isZh ? '今天' : 'Today'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
