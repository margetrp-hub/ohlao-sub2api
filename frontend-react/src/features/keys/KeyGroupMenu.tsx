/**
 * KeyGroupMenu — 1:1 port of Vue frontend/src/ui/pearl/components/keys/KeyGroupMenu.vue
 * + groupOptions.ts.
 *
 * Features:
 * - Platform-grouped two-step picker (活动平台 / OpenAI / Anthropic / Gemini / Grok / 国产模型)
 * - Header "自动" button (group_fallback_enabled) opening Automatic Fallback configuration
 * - 48h rate-change badges (recent_rate_change ↓/↑) & New group badges (is_new)
 * - Description, peak-rate window, independent image/video rate info
 * - Full mouse-wheel scrolling (overscroll-behavior: contain; internal scroll never closes menu)
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  GitBranch,
  Layers,
  LoaderCircle,
  Search,
  Sparkles,
} from 'lucide-react'
import { useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import type { GroupRecentRateChange, UserGroupItem } from '@/api/contracts/channels'
import { PearlGroupBadge } from '@/components/PearlGroupBadge'
import { PlatformIcon } from '@/components/PlatformIcon'
import { platformMeta } from '@/lib/platforms'
import { useLocale } from '@/app/useLocale'

const ACTIVITY_PLATFORM_KEY = 'activity'
const DOMESTIC_PLATFORM_KEY = 'domestic'
const DOMESTIC_PLATFORMS = new Set(['deepseek', 'kimi', 'zhipu', 'minimax'])

export function isActivityGroup(
  group: Pick<UserGroupItem, 'is_activity_group' | 'is_activity'>,
): boolean {
  return Boolean(group.is_activity_group ?? group.is_activity)
}

export function isDomesticPlatform(platform?: string | null): boolean {
  return DOMESTIC_PLATFORMS.has(platformMeta(platform).key)
}

export function formatGroupRateValue(rate: number): string {
  if (!Number.isFinite(rate)) return '0'
  return Number(rate.toFixed(4)).toString()
}

export function formatGroupRateDelta(
  change: Pick<GroupRecentRateChange, 'direction' | 'delta'>,
): string {
  const arrow = change.direction === 'down' ? '↓' : '↑'
  return `${arrow} ${formatGroupRateValue(Math.abs(change.delta))}x`
}

export function canUseAsFallbackGroup(
  groups: readonly UserGroupItem[],
  primaryId: number | null | undefined,
  fallbackId: number,
): boolean {
  if (!primaryId || fallbackId === primaryId) return false
  const primary = groups.find((g) => g.id === primaryId)
  const fallback = groups.find((g) => g.id === fallbackId)
  if (!primary || !fallback) return false
  return platformMeta(primary.platform).key === platformMeta(fallback.platform).key
}

interface PlatformBucket {
  key: string
  label: string
  color: string
  iconPlatform: string
  count: number
}

function buildAvailablePlatforms(groups: readonly UserGroupItem[], isZh: boolean): PlatformBucket[] {
  const buckets = new Map<string, PlatformBucket>()
  let activityCount = 0
  let domesticCount = 0

  for (const g of groups) {
    if (isActivityGroup(g)) activityCount += 1
    const meta = platformMeta(g.platform)
    if (DOMESTIC_PLATFORMS.has(meta.key)) {
      domesticCount += 1
      continue
    }
    const existing = buckets.get(meta.key)
    if (existing) {
      existing.count += 1
    } else {
      buckets.set(meta.key, {
        key: meta.key,
        label: meta.label,
        color: meta.color,
        iconPlatform: meta.key,
        count: 1,
      })
    }
  }

  const order = ['openai', 'anthropic', 'gemini', 'grok', 'antigravity']
  const list = [...buckets.values()].sort((a, b) => {
    const ia = order.indexOf(a.key)
    const ib = order.indexOf(b.key)
    if (ia !== -1 && ib !== -1) return ia - ib
    if (ia !== -1) return -1
    if (ib !== -1) return 1
    return a.label.localeCompare(b.label)
  })

  if (activityCount > 0) {
    list.unshift({
      key: ACTIVITY_PLATFORM_KEY,
      label: isZh ? '活动分组' : 'Featured',
      color: 'var(--warning)',
      iconPlatform: 'openai',
      count: activityCount,
    })
  }
  if (domesticCount > 0) {
    list.push({
      key: DOMESTIC_PLATFORM_KEY,
      label: isZh ? '国产模型' : 'CN Models',
      color: 'var(--danger)',
      iconPlatform: 'deepseek',
      count: domesticCount,
    })
  }
  return list
}

function filterGroupsForPlatform(
  groups: readonly UserGroupItem[],
  platformKey: string | null,
): UserGroupItem[] {
  if (!platformKey) return []
  if (platformKey === ACTIVITY_PLATFORM_KEY) {
    return groups.filter((g) => isActivityGroup(g))
  }
  if (platformKey === DOMESTIC_PLATFORM_KEY) {
    return groups.filter((g) => isDomesticPlatform(g.platform))
  }
  return groups.filter((g) => platformMeta(g.platform).key === platformKey)
}

function computeMenuPosition(anchor: HTMLElement | null): CSSProperties {
  if (!anchor || typeof window === 'undefined') {
    return { position: 'fixed', top: 0, left: 0, zIndex: 10060 }
  }
  const rect = anchor.getBoundingClientRect()
  const margin = 12
  const width = Math.min(352, window.innerWidth - margin * 2)
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  const openUp = spaceBelow < 320 && spaceAbove > spaceBelow
  const left = Math.max(margin, Math.min(window.innerWidth - width - margin, rect.left))

  if (openUp) {
    return {
      position: 'fixed',
      bottom: Math.round(window.innerHeight - rect.top + 7),
      left: Math.round(left),
      width: Math.round(width),
      maxHeight: Math.round(Math.min(460, Math.max(220, spaceAbove - 8))),
      zIndex: 10060,
    }
  }
  return {
    position: 'fixed',
    top: Math.round(rect.bottom + 7),
    left: Math.round(left),
    width: Math.round(width),
    maxHeight: Math.round(Math.min(460, Math.max(220, spaceBelow - 8))),
    zIndex: 10060,
  }
}

export interface KeyGroupMenuProps {
  open: boolean
  anchorEl: HTMLElement | null
  groups: UserGroupItem[]
  currentId: number | null
  automatic?: boolean
  busy?: boolean
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  onClose: () => void
  onSelect: (groupId: number | null) => void
  onOpenAutomatic: () => void
}

export function KeyGroupMenu({
  open,
  anchorEl,
  groups,
  currentId,
  automatic = false,
  busy = false,
  loading = false,
  error = false,
  onRetry,
  onClose,
  onSelect,
  onOpenAutomatic,
}: KeyGroupMenuProps) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const portalProps = useUiPortalThemeProps()

  const menuRef = useRef<HTMLDivElement | null>(null)
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [posStyle, setPosStyle] = useState<CSSProperties>(() => computeMenuPosition(anchorEl))

  useEffect(() => {
    if (open) {
      setSelectedPlatform(null)
      setSearchQuery('')
      setPosStyle(computeMenuPosition(anchorEl))
    }
  }, [open, anchorEl])

  const updatePos = useCallback(() => {
    setPosStyle(computeMenuPosition(anchorEl))
  }, [anchorEl])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !anchorEl?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        onClose()
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        onClose()
      }
    }
    let raf = 0
    const onViewportMove = (e: Event) => {
      // Never close or reposition when scrolling inside the group menu itself!
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) {
        return
      }
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          updatePos()
        })
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onViewportMove, { passive: true })
    window.addEventListener('scroll', onViewportMove, { capture: true, passive: true })
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onViewportMove)
      window.removeEventListener('scroll', onViewportMove, { capture: true })
    }
  }, [open, anchorEl, onClose, updatePos])

  const platforms = useMemo(() => buildAvailablePlatforms(groups, isZh), [groups, isZh])
  const selectedMeta = useMemo(
    () => platforms.find((p) => p.key === selectedPlatform) ?? null,
    [platforms, selectedPlatform],
  )
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const showSearch = groups.length >= 8 && !loading && !error
  const visibleOptions = useMemo(() => {
    const base = selectedPlatform ? filterGroupsForPlatform(groups, selectedPlatform) : groups
    if (!normalizedQuery) return selectedPlatform ? base : []
    return base.filter((g) => {
      const name = String(g.name || '').toLowerCase()
      const platform = String(g.platform || '').toLowerCase()
      const desc = String(g.description || '').toLowerCase()
      return (
        name.includes(normalizedQuery) ||
        platform.includes(normalizedQuery) ||
        desc.includes(normalizedQuery)
      )
    })
  }, [groups, normalizedQuery, selectedPlatform])

  if (!open || typeof document === 'undefined') return null

  return createPortal(
    <div {...portalProps}>
      <div
        ref={menuRef}
        role="dialog"
        aria-label={isZh ? '切换密钥分组' : 'Switch key group'}
        className="pearl-group-menu"
        style={posStyle}
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <header className="pearl-group-menu-head">
          {selectedPlatform ? (
            <button
              type="button"
              className="pearl-group-menu-back"
              disabled={busy}
              aria-label={isZh ? '返回平台列表' : 'Back to platforms'}
              onClick={() => {
                setSelectedPlatform(null)
              }}
            >
              <ArrowLeft size={15} />
            </button>
          ) : null}
          <span className="pearl-group-menu-title">
            {selectedMeta?.label || (isZh ? '选择平台' : 'Choose platform')}
          </span>
          {selectedMeta ? (
            <small className="pearl-group-menu-count">
              {isZh ? `${selectedMeta.count} 个分组` : `${selectedMeta.count} groups`}
            </small>
          ) : null}
          <button
            type="button"
            className="pearl-group-auto-entry"
            data-active={automatic ? 'true' : undefined}
            disabled={busy}
            aria-label={isZh ? '配置自动分组' : 'Configure automatic fallback'}
            onClick={() => {
              onClose()
              onOpenAutomatic()
            }}
          >
            <GitBranch size={13} />
            <span>{isZh ? '自动' : 'Auto'}</span>
            {automatic ? <Check size={12} /> : null}
          </button>
        </header>

        {showSearch ? (
          <div className="pearl-group-menu-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              placeholder={isZh ? '搜索分组名称…' : 'Search groups…'}
              aria-label={isZh ? '搜索分组' : 'Search groups'}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        ) : null}

        {loading ? (
          <div className="pearl-group-menu-msg" role="status">
            <LoaderCircle size={15} className="pearl-payment-spinner" />
            <span>{isZh ? '正在加载分组…' : 'Loading groups…'}</span>
          </div>
        ) : error ? (
          <div className="pearl-group-menu-msg" role="alert" style={{ flexDirection: 'column', gap: 8 }}>
            <span>{isZh ? '加载分组失败' : 'Failed to load groups'}</span>
            {onRetry ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRetry()}
              >
                {t('common.retry')}
              </button>
            ) : null}
          </div>
        ) : !selectedPlatform && !normalizedQuery ? (
          <div className="pearl-group-menu-list pearl-group-platform-list">
            {platforms.map((p) => (
              <button
                key={p.key}
                type="button"
                className="pearl-group-platform-btn"
                disabled={busy}
                onClick={() => setSelectedPlatform(p.key)}
              >
                <span className="pearl-group-platform-mark" style={{ color: p.color }}>
                  {p.key === ACTIVITY_PLATFORM_KEY ? (
                    <Sparkles size={15} />
                  ) : p.key === DOMESTIC_PLATFORM_KEY ? (
                    <Layers size={15} />
                  ) : (
                    <PlatformIcon platform={p.iconPlatform} size="sm" />
                  )}
                </span>
                <span className="pearl-group-platform-name">{p.label}</span>
                <small className="pearl-group-platform-count">{p.count}</small>
                <ChevronRight size={14} className="pearl-group-platform-chevron" />
              </button>
            ))}
            {platforms.length === 0 ? (
              <p className="pearl-group-menu-msg">{isZh ? '暂无可用分组' : 'No groups available'}</p>
            ) : null}
          </div>
        ) : (
          <div className="pearl-group-menu-list pearl-group-option-list">
            {visibleOptions.map((opt) => {
              const isSelected = opt.id === currentId
              const rc = opt.recent_rate_change
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`pearl-group-option-btn${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  disabled={busy}
                  onClick={() => onSelect(opt.id)}
                >
                  <span className="pearl-group-option-head">
                    <PearlGroupBadge
                      name={opt.name}
                      platform={opt.platform}
                      rateMultiplier={opt.rate_multiplier}
                      userRateMultiplier={opt.user_rate_multiplier}
                      alwaysShowRate
                    />
                    {isSelected ? <Check size={14} className="pearl-group-check" /> : null}
                  </span>

                  {(opt.is_new || rc) ? (
                    <span className="pearl-group-option-signals">
                      {opt.is_new ? (
                        <span
                          className="pearl-group-signal is-new"
                          title={t('common.newGroupTooltip')}
                        >
                          {t('common.newGroupBadge')}
                        </span>
                      ) : null}
                      {rc ? (
                        <span
                          className={`pearl-group-signal ${rc.direction === 'down' ? 'is-down' : 'is-up'}`}
                          title={t('common.rateChangeTooltip', {
                            prev: formatGroupRateValue(rc.previous_rate),
                          })}
                        >
                          {formatGroupRateDelta(rc)}
                        </span>
                      ) : null}
                    </span>
                  ) : null}

                  {opt.description ? (
                    <span className="pearl-group-option-desc">{opt.description}</span>
                  ) : null}

                  {opt.peak_rate_enabled && opt.peak_start && opt.peak_end ? (
                    <span className="pearl-group-option-peak">
                      {isZh
                        ? `高峰 ${opt.peak_start}–${opt.peak_end} · ${opt.peak_rate_multiplier ?? ''}x`
                        : `Peak ${opt.peak_start}–${opt.peak_end} · ${opt.peak_rate_multiplier ?? ''}x`}
                    </span>
                  ) : null}

                  {((opt.image_rate_independent && (opt.image_rate_multiplier ?? 0) > 0) ||
                    (opt.video_rate_independent && (opt.video_rate_multiplier ?? 0) > 0)) ? (
                    <span className="pearl-group-option-media">
                      {opt.image_rate_independent && (opt.image_rate_multiplier ?? 0) > 0
                        ? `${isZh ? '生图' : 'Image'} ${opt.image_rate_multiplier}x`
                        : ''}
                      {opt.image_rate_independent &&
                      (opt.image_rate_multiplier ?? 0) > 0 &&
                      opt.video_rate_independent &&
                      (opt.video_rate_multiplier ?? 0) > 0
                        ? ' · '
                        : ''}
                      {opt.video_rate_independent && (opt.video_rate_multiplier ?? 0) > 0
                        ? `${isZh ? '视频' : 'Video'} ${opt.video_rate_multiplier}x`
                        : ''}
                    </span>
                  ) : null}
                </button>
              )
            })}
            {visibleOptions.length === 0 ? (
              <p className="pearl-group-menu-msg">{isZh ? '无匹配分组' : 'No matching groups'}</p>
            ) : null}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
