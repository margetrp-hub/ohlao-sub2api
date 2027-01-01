/**
 * PearlSelect — CraftUI-themed portal select replacing ugly native OS <select> popups.
 * Automatically inherits Paper / Liquid Glass / Frost-Gold / Ink / Dark Mode via useUiPortalThemeProps.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'

export interface PearlSelectOption {
  value: string
  label: string
  description?: string
  badge?: string
  disabled?: boolean
}

export interface PearlSelectProps {
  value: string
  onChange: (value: string) => void
  options: ReadonlyArray<PearlSelectOption>
  placeholder?: string
  ariaLabel?: string
  id?: string
  disabled?: boolean
  className?: string
  size?: 'sm' | 'md'
  align?: 'start' | 'end'
  searchable?: boolean
  searchPlaceholder?: string
  emptyText?: string
  style?: CSSProperties
}

function computeMenuStyle(
  anchor: HTMLElement | null,
  align: 'start' | 'end',
  optionCount: number,
  showSearch: boolean,
): CSSProperties {
  if (!anchor || typeof window === 'undefined') {
    return { position: 'fixed', top: 0, left: 0, minWidth: 160, zIndex: 10060 }
  }
  const rect = anchor.getBoundingClientRect()
  const margin = 10
  const maxMenuH = 300
  const estMenuH = Math.min(maxMenuH, (showSearch ? 46 : 12) + Math.max(1, optionCount) * 36 + 12)
  const minW = Math.max(rect.width, 152)
  const maxW = Math.min(340, window.innerWidth - margin * 2)
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < estMenuH && spaceAbove > spaceBelow

  const rawLeft = align === 'end' ? rect.right - minW : rect.left
  const left = Math.max(margin, Math.min(window.innerWidth - minW - margin, rawLeft))

  return openUp
    ? {
        position: 'fixed',
        bottom: Math.round(window.innerHeight - rect.top + 6),
        left: Math.round(left),
        minWidth: Math.round(minW),
        maxWidth: Math.round(maxW),
        maxHeight: Math.round(Math.min(maxMenuH, spaceAbove - 8)),
        zIndex: 10060,
      }
    : {
        position: 'fixed',
        top: Math.round(rect.bottom + 6),
        left: Math.round(left),
        minWidth: Math.round(minW),
        maxWidth: Math.round(maxW),
        maxHeight: Math.round(Math.min(maxMenuH, spaceBelow - 8)),
        zIndex: 10060,
      }
}

export function PearlSelect({
  value,
  onChange,
  options,
  placeholder = '',
  ariaLabel,
  id,
  disabled = false,
  className = '',
  size = 'md',
  align = 'start',
  searchable,
  searchPlaceholder,
  emptyText,
  style,
}: PearlSelectProps) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const effectiveSearchPlaceholder = searchPlaceholder ?? (isZh ? '搜索…' : 'Search…')
  const effectiveEmptyText = emptyText ?? (isZh ? '无匹配项' : 'No matches')
  const autoId = useId()
  const triggerId = id ?? autoId
  const listId = `${triggerId}-listbox`

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(-1)
  const showSearch = searchable ?? options.length >= 10
  const [menuStyle, setMenuStyle] = useState<CSSProperties>(() =>
    computeMenuStyle(null, align, options.length, showSearch),
  )

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const searchRef = useRef<HTMLInputElement | null>(null)
  const portalProps = useUiPortalThemeProps()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return options
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)),
    )
  }, [options, query])

  const selected = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  )

  const updatePos = useCallback(() => {
    setMenuStyle(computeMenuStyle(triggerRef.current, align, options.length, showSearch))
  }, [align, options.length, showSearch])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    updatePos()
    if (showSearch) {
      requestAnimationFrame(() => searchRef.current?.focus())
    }
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !triggerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
        setQuery('')
      }
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        setOpen(false)
        setQuery('')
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
  }, [open, showSearch, updatePos])

  const commit = useCallback(
    (nextVal: string) => {
      onChange(nextVal)
      setOpen(false)
      setQuery('')
      triggerRef.current?.focus()
    },
    [onChange],
  )

  const step = useCallback(
    (delta: number | 'home' | 'end') => {
      const enabled: number[] = []
      filtered.forEach((opt, i) => {
        if (!opt.disabled) enabled.push(i)
      })
      if (!enabled.length) return
      if (delta === 'home') {
        setHighlighted(enabled[0])
        return
      }
      if (delta === 'end') {
        setHighlighted(enabled[enabled.length - 1])
        return
      }
      const cur = enabled.indexOf(highlighted)
      const next =
        cur < 0
          ? delta > 0
            ? 0
            : enabled.length - 1
          : (cur + delta + enabled.length) % enabled.length
      setHighlighted(enabled[next])
    },
    [filtered, highlighted],
  )

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (disabled) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) {
        updatePos()
        setOpen(true)
      }
      step(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) {
        updatePos()
        setOpen(true)
      }
      step(-1)
    } else if (e.key === 'Home' && open) {
      e.preventDefault()
      step('home')
    } else if (e.key === 'End' && open) {
      e.preventDefault()
      step('end')
    } else if (e.key === 'Enter' || (e.key === ' ' && e.currentTarget === triggerRef.current)) {
      e.preventDefault()
      if (!open) {
        updatePos()
        const selIdx = filtered.findIndex((o) => o.value === value && !o.disabled)
        setHighlighted(selIdx >= 0 ? selIdx : filtered.findIndex((o) => !o.disabled))
        setOpen(true)
      } else if (highlighted >= 0 && filtered[highlighted] && !filtered[highlighted].disabled) {
        commit(filtered[highlighted].value)
      }
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        data-size={size}
        data-open={open ? 'true' : undefined}
        className={`pearl-select-trigger${className ? ` ${className}` : ''}`}
        style={style}
        onClick={() => {
          if (disabled) return
          if (open) {
            setOpen(false)
            setQuery('')
          } else {
            updatePos()
            const selIdx = options.findIndex((o) => o.value === value && !o.disabled)
            setHighlighted(selIdx >= 0 ? selIdx : options.findIndex((o) => !o.disabled))
            setOpen(true)
          }
        }}
        onKeyDown={handleKeyDown}
      >
        <span className={`pearl-select-value${!selected ? ' is-placeholder' : ''}`}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown size={14} className="pearl-select-chevron" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div {...portalProps}>
            <div
              ref={menuRef}
              id={listId}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              className="pearl-select-popover ui-menu"
              style={menuStyle}
            >
              {showSearch ? (
                <div className="pearl-select-search">
                  <Search size={13} aria-hidden="true" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    placeholder={effectiveSearchPlaceholder}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setHighlighted(0)
                    }}
                    onKeyDown={handleKeyDown}
                  />
                </div>
              ) : null}
              <div className="pearl-select-options">
                {filtered.length === 0 ? (
                  <div className="pearl-select-empty">{effectiveEmptyText}</div>
                ) : (
                  filtered.map((opt, idx) => {
                    const isSelected = opt.value === value
                    const isHighlighted = idx === highlighted
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        data-selected={isSelected ? 'true' : undefined}
                        data-highlighted={isHighlighted ? 'true' : undefined}
                        className="pearl-select-option"
                        onMouseEnter={() => setHighlighted(idx)}
                        onClick={() => {
                          if (!opt.disabled) commit(opt.value)
                        }}
                      >
                        <span className="pearl-select-option-main">
                          <span className="pearl-select-option-label">{opt.label}</span>
                          {opt.description ? (
                            <small className="pearl-select-option-desc">{opt.description}</small>
                          ) : null}
                        </span>
                        {opt.badge ? (
                          <span className="pearl-select-option-badge">{opt.badge}</span>
                        ) : null}
                        {isSelected ? (
                          <Check size={14} className="pearl-select-check" aria-hidden="true" />
                        ) : null}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
