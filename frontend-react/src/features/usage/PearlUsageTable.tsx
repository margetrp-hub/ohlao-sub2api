/**
 * PearlUsageTable — 1:1 port of Vue PearlUsageTable.vue + UsageCostCell.vue +
 * UsageView.vue column settings & IP geo batch toolbar.
 */
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Copy,
  Image as ImageIcon,
  LayoutGrid,
  PenLine,
  RotateCcw,
} from 'lucide-react'
import { UiSkeleton, useUiPortalThemeProps } from '@ai-design-system/react/primitives'
import type { UsageLog } from '@/api/contracts/usage'
import { PearlGroupBadge } from '@/components/PearlGroupBadge'
import { PearlSelect } from '@/components/PearlSelect'
import { useLocale } from '@/app/useLocale'
import {
  fetchIpGeoBatch,
  getIpGeoEntry,
  useIpGeoVersion,
} from '@/lib/ipGeoLookup'
import { IpGeoCell } from './IpGeoCell'
import { UsageMetricPopover } from './UsageMetricPopover'
import {
  BILLING_MODE_TOKEN,
  cacheHitRateCalculation,
  durationSeverity,
  exactDuration,
  firstTokenSeverity,
  formatCacheHitRate,
  formatCacheTokens,
  formatDurationShort,
  formatImageBillingSize,
  formatImageInputSize,
  formatImageOutputSize,
  formatImageSizeBreakdown,
  formatImageSizeSource,
  formatMoneyFixed,
  formatMultiplier,
  formatReasoningEffort,
  formatTokenPricePerMillion,
  formatUsageDateTime,
  formatUsageOutputRate,
  getBillingModeLabel,
  getDisplayBillingMode,
  getRequestTypeLabel,
  getUsageServiceTierLabel,
  hasImageInputCost,
  hasImageInputTokens,
  hasImageOutputCost,
  hasImageOutputTokens,
  imageUnitPrice,
  isImageUsage,
  resolveUsageRequestType,
  textInputTokens,
  textOutputTokens,
  type TranslateFn,
} from './usageHelpers'

export type UsageColumnKey =
  | 'api_key'
  | 'model'
  | 'reasoning_effort'
  | 'endpoint'
  | 'ip_address'
  | 'group'
  | 'stream'
  | 'billing_mode'
  | 'tokens'
  | 'cost'
  | 'latency'
  | 'created_at'
  | 'request_id'
  | 'message_id'
  | 'user_agent'

export interface UsageColumnDef {
  key: UsageColumnKey
  label: string
  sortable?: boolean
}

export const USAGE_ALWAYS_VISIBLE_COLUMNS: ReadonlySet<UsageColumnKey> = new Set(['created_at'])
export const USAGE_DEFAULT_HIDDEN_COLUMNS: readonly UsageColumnKey[] = ['message_id', 'user_agent']
const HIDDEN_COLUMNS_STORAGE_KEY = 'user-usage-hidden-columns-v2'
const LEGACY_HIDDEN_COLUMNS_STORAGE_KEY = 'user-usage-hidden-columns'

export function loadSavedHiddenUsageColumns(): Set<UsageColumnKey> {
  if (typeof localStorage === 'undefined') return new Set(USAGE_DEFAULT_HIDDEN_COLUMNS)
  try {
    const raw = localStorage.getItem(HIDDEN_COLUMNS_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as UsageColumnKey[]
      return new Set(Array.isArray(parsed) ? parsed : USAGE_DEFAULT_HIDDEN_COLUMNS)
    }
    const legacyRaw = localStorage.getItem(LEGACY_HIDDEN_COLUMNS_STORAGE_KEY)
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as UsageColumnKey[]
      if (Array.isArray(parsed)) return new Set<UsageColumnKey>([...parsed, 'message_id'])
    }
    return new Set(USAGE_DEFAULT_HIDDEN_COLUMNS)
  } catch {
    return new Set(USAGE_DEFAULT_HIDDEN_COLUMNS)
  }
}

export function saveHiddenUsageColumns(hidden: Set<UsageColumnKey>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify([...hidden]))
  } catch {
    // Ignore storage write restrictions
  }
}

export function getAllUsageColumns(t: TranslateFn, locale: 'zh' | 'en' = 'zh'): UsageColumnDef[] {
  const isZh = locale === 'zh'
  return [
    { key: 'api_key', label: t('usage.apiKeyFilter') },
    { key: 'model', label: t('usage.model'), sortable: true },
    { key: 'reasoning_effort', label: t('usage.reasoningEffort') },
    { key: 'endpoint', label: t('usage.endpoint') },
    { key: 'ip_address', label: 'IP' },
    { key: 'group', label: t('admin.usage.group') },
    { key: 'stream', label: t('usage.type') },
    { key: 'billing_mode', label: t('admin.usage.billingMode') },
    { key: 'tokens', label: t('usage.tokens') },
    { key: 'cost', label: t('usage.cost') },
    { key: 'latency', label: t('usage.latency') },
    { key: 'created_at', label: t('usage.time'), sortable: true },
    { key: 'request_id', label: isZh ? '请求ID' : 'Request ID' },
    { key: 'message_id', label: isZh ? '消息ID' : 'Message ID' },
    { key: 'user_agent', label: t('usage.userAgent') },
  ]
}

/** Docked IP Geo batch toolbar matching Vue's usageIpGeoTargetRef pill. */
export function UsageIpGeoToolbar({
  logs,
  visible,
  onBatchFailed,
}: {
  logs: UsageLog[]
  visible: boolean
  onBatchFailed?: () => void
}) {
  const { t } = useLocale()
  const geoVersion = useIpGeoVersion()
  const [batchLoading, setBatchLoading] = useState(false)

  const currentPageIps = useMemo(
    () =>
      Array.from(
        new Set(logs.map((row) => row.ip_address).filter((ip): ip is string => Boolean(ip))),
      ),
    [logs],
  )

  const pendingCount = useMemo(() => {
    void geoVersion
    if (!visible) return 0
    return currentPageIps.filter((ip) => {
      const status = getIpGeoEntry(ip).status
      return status === 'idle' || status === 'error'
    }).length
  }, [currentPageIps, geoVersion, visible])

  if (!visible || (pendingCount === 0 && !batchLoading)) return null

  const handleBatch = async () => {
    setBatchLoading(true)
    try {
      const ok = await fetchIpGeoBatch(currentPageIps)
      if (!ok) onBatchFailed?.()
    } finally {
      setBatchLoading(false)
    }
  }

  return (
    <div className="usage-ip-geo-toolbar">
      {pendingCount > 0 ? (
        <span className="usage-ip-geo-pending">
          {t('usage.ipGeo.pending', { count: pendingCount })}
        </span>
      ) : null}
      <button
        type="button"
        className="usage-ip-geo-batch-btn"
        disabled={batchLoading || pendingCount === 0}
        onClick={() => void handleBatch()}
      >
        {batchLoading ? t('usage.ipGeo.batchFetching') : t('usage.ipGeo.batchFetch')}
      </button>
    </div>
  )
}

/** Portal column settings dropdown matching Vue UsageView.vue's 列设置 button. */
export function UsageColumnSettingsMenu({
  columns,
  hiddenColumns,
  onToggleColumn,
  onResetColumns,
}: {
  columns: UsageColumnDef[]
  hiddenColumns: Set<UsageColumnKey>
  onToggleColumn: (key: UsageColumnKey) => void
  onResetColumns?: () => void
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const portalProps = useUiPortalThemeProps()
  const [open, setOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({
    position: 'fixed',
    top: 0,
    left: 0,
    zIndex: 10060,
  })
  const btnRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const toggleable = useMemo(
    () => columns.filter((col) => !USAGE_ALWAYS_VISIBLE_COLUMNS.has(col.key)),
    [columns],
  )

  const isDefaultHidden = useMemo(() => {
    if (hiddenColumns.size !== USAGE_DEFAULT_HIDDEN_COLUMNS.length) return false
    return USAGE_DEFAULT_HIDDEN_COLUMNS.every((k) => hiddenColumns.has(k))
  }, [hiddenColumns])

  const updatePos = useCallback(() => {
    const anchor = btnRef.current
    if (!anchor || typeof window === 'undefined') return
    const rect = anchor.getBoundingClientRect()
    const width = 204
    const margin = 10
    const spaceBelow = window.innerHeight - rect.bottom - margin
    const spaceAbove = rect.top - margin
    const openUp = spaceBelow < 260 && spaceAbove > spaceBelow
    const left = Math.max(margin, Math.min(window.innerWidth - width - margin, rect.right - width))
    setMenuStyle(
      openUp
        ? {
            position: 'fixed',
            bottom: Math.round(window.innerHeight - rect.top + 6),
            left: Math.round(left),
            width,
            maxHeight: Math.round(Math.min(460, Math.max(240, spaceAbove - 8))),
            zIndex: 10060,
          }
        : {
            position: 'fixed',
            top: Math.round(rect.bottom + 6),
            left: Math.round(left),
            width,
            maxHeight: Math.round(Math.min(460, Math.max(240, spaceBelow - 8))),
            zIndex: 10060,
          },
    )
  }, [])

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    updatePos()
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (
        target &&
        !btnRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        btnRef.current?.focus()
      }
    }
    let raf = 0
    const onMove = () => {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          const anchor = btnRef.current
          if (anchor) {
            const rect = anchor.getBoundingClientRect()
            if (rect.bottom < 56 || rect.top > window.innerHeight) {
              setOpen(false)
              return
            }
          }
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
      window.removeEventListener('scroll', onMove, { capture: true })
    }
  }, [open, updatePos])

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="btn btn-secondary btn-sm"
        data-testid="usage-column-settings"
        aria-expanded={open}
        aria-haspopup="menu"
        title={t('admin.users.columnSettings')}
        onClick={() => setOpen((v) => !v)}
      >
        <LayoutGrid size={13} aria-hidden="true" />
        <span>{t('admin.users.columnSettings')}</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div {...portalProps}>
              <div
                ref={menuRef}
                role="menu"
                className="pearl-select-popover ui-menu usage-col-settings-menu"
                style={menuStyle}
              >
                <div className="pearl-select-options">
                  {toggleable.map((col) => {
                    const isVisible = !hiddenColumns.has(col.key)
                    return (
                      <button
                        key={col.key}
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={isVisible}
                        data-selected={isVisible ? 'true' : undefined}
                        data-testid={`usage-column-toggle-${col.key}`}
                        className="pearl-select-option"
                        onClick={() => onToggleColumn(col.key)}
                      >
                        <span className="pearl-select-option-main">
                          <span className="pearl-select-option-label">{col.label}</span>
                        </span>
                        {isVisible ? (
                          <Check size={14} className="pearl-select-check" aria-hidden="true" />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
                {onResetColumns ? (
                  <div className="usage-col-settings-footer">
                    <button
                      type="button"
                      className="usage-col-reset-btn"
                      disabled={isDefaultHidden}
                      onClick={onResetColumns}
                    >
                      <RotateCcw size={12} aria-hidden="true" />
                      <span>{isZh ? '恢复默认列' : 'Reset defaults'}</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

function UsageCostCell({ row }: { row: UsageLog }) {
  const { t, locale } = useLocale()
  const isZh = locale === 'zh'
  const inputCost = row.input_cost ?? 0
  const outputCost = row.output_cost ?? 0
  const cacheCreateCost = row.cache_creation_cost ?? 0
  const cacheReadCost = row.cache_read_cost ?? 0
  const isImg = isImageUsage(row)
  const isTokenBilling = !isImg && (!row.billing_mode || row.billing_mode === BILLING_MODE_TOKEN)

  return (
    <div className="usage-cost-cell">
      <UsageMetricPopover
        title={t('usage.costDetails')}
        label={`${t('usage.costDetails')} · ${row.model} · ${formatMoneyFixed(row.actual_cost, 6)}`}
        trigger={
          <>
            <span className="usage-charge-amount">{formatMoneyFixed(row.actual_cost, 6)}</span>
            {row.long_context_billing_applied ? (
              <span
                className="usage-mini-pill is-amber"
                title={t('admin.usage.longContextPricingTooltip')}
              >
                {t('admin.usage.longContext')}
              </span>
            ) : null}
          </>
        }
      >
        <div className="usage-pop-stack">
          <div className="usage-pop-section">
            {inputCost > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.inputCost')}</span>
                <strong>${inputCost.toFixed(8)}</strong>
              </div>
            ) : null}
            {hasImageInputCost(row) ? (
              <div className="usage-pop-row">
                <span>{t('usage.imageInputCost')}</span>
                <strong className="is-violet">${(row.image_input_cost ?? 0).toFixed(8)}</strong>
              </div>
            ) : null}
            {outputCost > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.outputCost')}</span>
                <strong>${outputCost.toFixed(8)}</strong>
              </div>
            ) : null}
            {hasImageOutputCost(row) ? (
              <div className="usage-pop-row">
                <span>{t('usage.imageOutputCost')}</span>
                <strong className="is-violet">${(row.image_output_cost ?? 0).toFixed(8)}</strong>
              </div>
            ) : null}

            {isTokenBilling ? (
              <>
                {textInputTokens(row) > 0 && inputCost > 0 ? (
                  <div className="usage-pop-row">
                    <span>{t('usage.inputTokenPrice')}</span>
                    <strong className="is-accent">
                      {formatTokenPricePerMillion(inputCost, textInputTokens(row))}{' '}
                      {t('usage.perMillionTokens')}
                    </strong>
                  </div>
                ) : null}
                {hasImageInputTokens(row) ? (
                  <div className="usage-pop-row">
                    <span>{t('usage.imageInputTokenPrice')}</span>
                    <strong className="is-violet">
                      {formatTokenPricePerMillion(row.image_input_cost ?? 0, row.image_input_tokens)}{' '}
                      {t('usage.perMillionTokens')}
                    </strong>
                  </div>
                ) : null}
                {outputCost > 0 && textOutputTokens(row) > 0 ? (
                  <div className="usage-pop-row">
                    <span>{t('usage.outputTokenPrice')}</span>
                    <strong className="is-violet">
                      {formatTokenPricePerMillion(outputCost, textOutputTokens(row))}{' '}
                      {t('usage.perMillionTokens')}
                    </strong>
                  </div>
                ) : null}
                {hasImageOutputTokens(row) ? (
                  <div className="usage-pop-row">
                    <span>{t('usage.imageOutputTokenPrice')}</span>
                    <strong className="is-violet">
                      {formatTokenPricePerMillion(row.image_output_cost ?? 0, row.image_output_tokens)}{' '}
                      {t('usage.perMillionTokens')}
                    </strong>
                  </div>
                ) : null}
              </>
            ) : isImg ? (
              <>
                <div className="usage-pop-row">
                  <span>{t('usage.imageCount')}</span>
                  <strong>
                    {row.image_count}
                    {t('usage.imageUnit')}
                  </strong>
                </div>
                <div className="usage-pop-row">
                  <span>{t('usage.imageBillingSize')}</span>
                  <strong>{formatImageBillingSize(row, t)}</strong>
                </div>
                <div className="usage-pop-row">
                  <span>{t('usage.imageSizeSource')}</span>
                  <strong>{formatImageSizeSource(row, t)}</strong>
                </div>
                <div className="usage-pop-row">
                  <span>{t('usage.imageInputSize')}</span>
                  <strong>{formatImageInputSize(row, t)}</strong>
                </div>
                <div className="usage-pop-row">
                  <span>{t('usage.imageOutputSize')}</span>
                  <strong>{formatImageOutputSize(row, t)}</strong>
                </div>
                {formatImageSizeBreakdown(row) ? (
                  <div className="usage-pop-row">
                    <span>{t('usage.imageSizeBreakdown')}</span>
                    <strong>{formatImageSizeBreakdown(row)}</strong>
                  </div>
                ) : null}
                <div className="usage-pop-row">
                  <span>{t('usage.imageUnitPrice')}</span>
                  <strong className="is-accent">${imageUnitPrice(row).toFixed(8)}</strong>
                </div>
                <div className="usage-pop-row">
                  <span>{t('usage.imageTotalPrice')}</span>
                  <strong>{formatMoneyFixed(row.total_cost, 8)}</strong>
                </div>
              </>
            ) : (
              <div className="usage-pop-row">
                <span>{t('usage.unitPrice')}</span>
                <strong className="is-accent">{formatMoneyFixed(row.total_cost, 8)}</strong>
              </div>
            )}

            {cacheCreateCost > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.cacheCreationCost')}</span>
                <strong>${cacheCreateCost.toFixed(8)}</strong>
              </div>
            ) : null}
            {cacheReadCost > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.cacheReadCost')}</span>
                <strong>${cacheReadCost.toFixed(8)}</strong>
              </div>
            ) : null}
          </div>

          <div className="usage-pop-row">
            <span>{t('usage.settledTier')}</span>
            <strong className="is-accent">{getUsageServiceTierLabel(row.service_tier, t)}</strong>
          </div>
          <div className="usage-pop-row">
            <span>{t('usage.rate')}</span>
            <strong className="is-accent">{formatMultiplier(row.rate_multiplier ?? 1)}x</strong>
          </div>
          {row.membership_discount != null ? (
            <div className="usage-pop-row">
              <span>
                {isZh ? '会员折扣（已含在倍率内）' : 'Membership discount (included)'}
              </span>
              <strong className="is-accent">×{row.membership_discount.toFixed(2)}</strong>
            </div>
          ) : null}
          <div className="usage-pop-row">
            <span>{t('usage.tierSubtotal')}</span>
            <strong>{formatMoneyFixed(row.total_cost, 8)}</strong>
          </div>
          <div className="usage-pop-row">
            <span>{t('usage.userBilled')}</span>
            <strong className="usage-charge-amount">{formatMoneyFixed(row.actual_cost, 8)}</strong>
          </div>
        </div>
      </UsageMetricPopover>
    </div>
  )
}

function UsageTokensCell({ row }: { row: UsageLog }) {
  const { t } = useLocale()

  if (isImageUsage(row)) {
    return (
      <div className="usage-img-cell">
        <ImageIcon size={15} className="usage-img-icon" aria-hidden="true" />
        <strong>
          {row.image_count}
          {t('usage.imageUnit')}
        </strong>
        <span className="usage-img-size">({formatImageBillingSize(row, t)})</span>
      </div>
    )
  }

  const c5m = row.cache_creation_5m_tokens ?? 0
  const c1h = row.cache_creation_1h_tokens ?? 0
  const c30m = row.cache_creation_30m_tokens ?? 0
  const c12h = row.cache_creation_12h_tokens ?? 0
  const hasCacheBuckets = c5m > 0 || c1h > 0 || c30m > 0 || c12h > 0
  const totalTok =
    (row.input_tokens || 0) +
    (row.output_tokens || 0) +
    (row.cache_creation_tokens || 0) +
    (row.cache_read_tokens || 0)

  return (
    <div className="usage-token-wrap">
      <div className="usage-token-stack">
        <div className="usage-token-io-row">
          <span className="usage-token-pair">
            <ArrowDown size={13} className="usage-tok-in-icon" aria-hidden="true" />
            <strong>{(row.input_tokens || 0).toLocaleString()}</strong>
          </span>
          <span className="usage-token-pair">
            <ArrowUp size={13} className="usage-tok-out-icon" aria-hidden="true" />
            <strong>{(row.output_tokens || 0).toLocaleString()}</strong>
          </span>
        </div>

        <div className="usage-token-cache-line">
          {row.cache_read_tokens > 0 ? (
            <span className="usage-token-pair is-cache-read">
              <Archive size={13} aria-hidden="true" />
              <strong>{formatCacheTokens(row.cache_read_tokens)}</strong>
            </span>
          ) : null}
          {row.cache_creation_tokens > 0 ? (
            <span className="usage-token-pair is-cache-write">
              <PenLine size={12} aria-hidden="true" />
              <strong>{formatCacheTokens(row.cache_creation_tokens)}</strong>
              {c1h > 0 ? <span className="usage-mini-pill is-amber">1h</span> : null}
              {c12h > 0 ? <span className="usage-mini-pill is-amber">12h</span> : null}
              {row.cache_ttl_overridden ? (
                <span
                  className="usage-mini-pill is-rose"
                  title={t('usage.cacheTtlOverriddenHint')}
                >
                  R
                </span>
              ) : null}
            </span>
          ) : null}
          <span className="usage-token-cache-rate">
            {t('usage.cacheRate')}{' '}
            <b>
              {formatCacheHitRate(
                row.input_tokens,
                row.cache_creation_tokens,
                row.cache_read_tokens,
              )}
            </b>
          </span>
        </div>

        {hasImageInputTokens(row) ? (
          <div className="usage-token-pair is-img-in">
            <ImageIcon size={12} aria-hidden="true" />
            <strong>{(row.image_input_tokens ?? 0).toLocaleString()}</strong>
          </div>
        ) : null}
        {hasImageOutputTokens(row) ? (
          <div className="usage-token-pair is-img-out">
            <ImageIcon size={12} aria-hidden="true" />
            <strong>{(row.image_output_tokens ?? 0).toLocaleString()}</strong>
          </div>
        ) : null}
      </div>

      <UsageMetricPopover
        title={t('usage.tokenDetails')}
        label={`${t('usage.tokenDetails')} · ${row.model}`}
      >
        <div className="usage-pop-stack">
          <div className="usage-pop-section">
            {row.input_tokens > 0 && !hasImageInputTokens(row) ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.inputTokens')}</span>
                <strong>{row.input_tokens.toLocaleString()}</strong>
              </div>
            ) : null}
            {hasImageInputTokens(row) && textInputTokens(row) > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.inputTokens')}</span>
                <strong>{textInputTokens(row).toLocaleString()}</strong>
              </div>
            ) : null}
            {hasImageInputTokens(row) ? (
              <div className="usage-pop-row">
                <span>{t('usage.imageInputTokens')}</span>
                <strong className="is-violet">{(row.image_input_tokens ?? 0).toLocaleString()}</strong>
              </div>
            ) : null}
            {row.output_tokens > 0 && !hasImageOutputTokens(row) ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.outputTokens')}</span>
                <strong>{row.output_tokens.toLocaleString()}</strong>
              </div>
            ) : null}
            {hasImageOutputTokens(row) && textOutputTokens(row) > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.outputTokens')}</span>
                <strong>{textOutputTokens(row).toLocaleString()}</strong>
              </div>
            ) : null}
            {hasImageOutputTokens(row) ? (
              <div className="usage-pop-row">
                <span>{t('usage.imageOutputTokens')}</span>
                <strong className="is-violet">{(row.image_output_tokens ?? 0).toLocaleString()}</strong>
              </div>
            ) : null}

            {row.cache_creation_tokens > 0 ? (
              hasCacheBuckets ? (
                <>
                  {c5m > 0 ? (
                    <div className="usage-pop-row">
                      <span className="usage-pop-label-badge">
                        {t('admin.usage.cacheCreation5mTokens')}
                        <span className="usage-mini-pill is-amber">5m</span>
                      </span>
                      <strong>{c5m.toLocaleString()}</strong>
                    </div>
                  ) : null}
                  {c1h > 0 ? (
                    <div className="usage-pop-row">
                      <span className="usage-pop-label-badge">
                        {t('admin.usage.cacheCreation1hTokens')}
                        <span className="usage-mini-pill is-amber">1h</span>
                      </span>
                      <strong>{c1h.toLocaleString()}</strong>
                    </div>
                  ) : null}
                  {c30m > 0 ? (
                    <div className="usage-pop-row">
                      <span className="usage-pop-label-badge">
                        {t('admin.usage.cacheCreationTokens')}
                        <span className="usage-mini-pill is-amber">30m</span>
                      </span>
                      <strong>{c30m.toLocaleString()}</strong>
                    </div>
                  ) : null}
                  {c12h > 0 ? (
                    <div className="usage-pop-row">
                      <span className="usage-pop-label-badge">
                        {t('admin.usage.cacheCreationTokens')}
                        <span className="usage-mini-pill is-amber">12h</span>
                      </span>
                      <strong>{c12h.toLocaleString()}</strong>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="usage-pop-row">
                  <span>{t('admin.usage.cacheCreationTokens')}</span>
                  <strong>{row.cache_creation_tokens.toLocaleString()}</strong>
                </div>
              )
            ) : null}

            {row.cache_ttl_overridden ? (
              <div className="usage-pop-row">
                <span className="usage-pop-label-badge">
                  {t('usage.cacheTtlOverriddenLabel')}
                  <span className="usage-mini-pill is-rose">R-{c1h > 0 ? '1H' : '5m'}</span>
                </span>
                <strong className="is-rose">
                  {c1h > 0 ? t('usage.cacheTtlOverridden1h') : t('usage.cacheTtlOverridden5m')}
                </strong>
              </div>
            ) : null}

            {row.cache_read_tokens > 0 ? (
              <div className="usage-pop-row">
                <span>{t('admin.usage.cacheReadTokens')}</span>
                <strong>{row.cache_read_tokens.toLocaleString()}</strong>
              </div>
            ) : null}
          </div>

          <div className="usage-pop-section usage-pop-cache-detail">
            <div className="usage-pop-row">
              <span>{t('usage.cacheRate')}</span>
              <strong className="is-accent">
                {formatCacheHitRate(
                  row.input_tokens,
                  row.cache_creation_tokens,
                  row.cache_read_tokens,
                )}
              </strong>
            </div>
            <p>{t('usage.cacheHitRateFormula')}</p>
            <p>
              {cacheHitRateCalculation(
                row.input_tokens,
                row.cache_creation_tokens,
                row.cache_read_tokens,
              )}
            </p>
          </div>

          <div className="usage-pop-row">
            <span>{t('usage.totalTokens')}</span>
            <strong className="is-accent">{totalTok.toLocaleString()}</strong>
          </div>
        </div>
      </UsageMetricPopover>
    </div>
  )
}

function UsageLatencyCell({ row }: { row: UsageLog }) {
  const { t, locale } = useLocale()
  const isSync = resolveUsageRequestType(row) === 'sync'
  const durSev = durationSeverity(row.duration_ms ?? 0)
  const ftSev = row.first_token_ms != null ? firstTokenSeverity(row.first_token_ms) : null
  const barClass =
    ftSev != null
      ? `usage-latency-bar is-from-${ftSev} is-to-${durSev}`
      : `usage-latency-bar is-${durSev}`
  const tpsText = formatUsageOutputRate(row)
  const firstTokenEmptyTitle = isSync
    ? locale === 'en'
      ? 'Sync request returns full response at once (no separate TTFT)'
      : '同步请求一次性返回，无独立首字耗时'
    : undefined

  return (
    <div className="usage-latency-wrap">
      <span className={barClass} aria-hidden="true" />
      <div className="usage-latency-grid">
        <span className="usage-latency-label">{t('usage.latencyFirstToken')}</span>
        {row.first_token_ms != null ? (
          <span className={`usage-latency-val is-${ftSev}`}>
            {formatDurationShort(row.first_token_ms)}
          </span>
        ) : (
          <span className="usage-latency-faint" title={firstTokenEmptyTitle}>
            —
          </span>
        )}
        <span className="usage-latency-label">{t('usage.latencyDuration')}</span>
        <span className={`usage-latency-val is-${durSev}`}>
          {formatDurationShort(row.duration_ms)}
        </span>
        <span className="usage-latency-label">{t('usage.outputTps')}</span>
        <span data-testid="output-tps" className="usage-latency-tps">
          {tpsText}
        </span>
      </div>
      <UsageMetricPopover
        title={`${t('usage.latencyDuration')} / ${t('usage.outputTps')}`}
        label={`${t('usage.latencyDetails')} · ${row.model}`}
      >
        <dl className="usage-pop-dl">
          <div>
            <dt>{t('usage.latencyFirstToken')}</dt>
            <dd>{row.first_token_ms != null ? exactDuration(row.first_token_ms) : (firstTokenEmptyTitle ?? '—')}</dd>
          </div>
          <div>
            <dt>{t('usage.latencyDuration')}</dt>
            <dd>{exactDuration(row.duration_ms)}</dd>
          </div>
          <div>
            <dt>{t('admin.usage.outputTokens')}</dt>
            <dd>{row.output_tokens != null ? `${row.output_tokens.toLocaleString()} Token` : '—'}</dd>
          </div>
          <div>
            <dt>{t('usage.outputTps')}</dt>
            <dd>{tpsText}</dd>
          </div>
        </dl>
      </UsageMetricPopover>
    </div>
  )
}

function UsageModelCell({ row }: { row: UsageLog }) {
  const { t } = useLocale()
  if (row.model_mapping_chain && row.model_mapping_chain.includes('→')) {
    const steps = row.model_mapping_chain.split('→')
    return (
      <div className="usage-model-cell">
        {steps.map((step, i) => (
          <div
            key={`${step}-${i}`}
            className={i === 0 ? 'usage-model-primary' : 'usage-model-sub'}
            style={i > 0 ? { paddingLeft: `${i * 10}px` } : undefined}
          >
            {i > 0 ? <span className="usage-model-arrow">↳</span> : null}
            {step}
          </div>
        ))}
      </div>
    )
  }
  if (row.upstream_model && row.upstream_model !== row.model) {
    return (
      <div className="usage-model-cell">
        <div className="usage-model-primary">{row.model}</div>
        <div className="usage-model-sub">
          <span className="usage-model-arrow">↳</span>
          {row.upstream_model}
        </div>
      </div>
    )
  }
  if (row.response_model && row.response_model !== row.model) {
    return (
      <div className="usage-model-cell">
        <div className="usage-model-primary">{row.model}</div>
        <div className="usage-model-sub" title={t('usage.responseModel')}>
          <span className="usage-model-arrow">↳</span>
          {row.response_model}
        </div>
      </div>
    )
  }
  return (
    <span className="usage-model-primary usage-model-single" title={row.model}>
      {row.model}
    </span>
  )
}

export interface PearlUsageTableProps {
  logs: UsageLog[]
  loading: boolean
  error: boolean
  columns: UsageColumnDef[]
  sortBy: string
  sortOrder: 'asc' | 'desc'
  onToggleSort: (key: string) => void
  onRetry?: () => void
}

export function PearlUsageTable({
  logs,
  loading,
  error,
  columns,
  sortBy,
  sortOrder,
  onToggleSort,
  onRetry,
}: PearlUsageTableProps) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const colSpan = Math.max(1, columns.length)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  const copyIdValue = useCallback((key: string, val: string) => {
    if (!val) return
    void navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedKey(key)
    if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current)
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev))
    }, 1600)
  }, [])

  const renderCell = (col: UsageColumnDef, row: UsageLog) => {
    switch (col.key) {
      case 'api_key': {
        const name = row.api_key?.name || '-'
        return (
          <span className="usage-apikey-cell" title={name}>
            {name}
          </span>
        )
      }
      case 'model':
        return <UsageModelCell row={row} />
      case 'reasoning_effort':
        return (
          <span data-testid="reasoning-effort-cell" className="usage-effort-cell">
            {formatReasoningEffort(row.reasoning_effort)}
          </span>
        )
      case 'endpoint': {
        const ep = row.inbound_endpoint?.trim() || '-'
        const parts = ep.split('/')
        return (
          <div
            className="usage-endpoint-cell"
            title={`${t('usage.inbound')}: ${ep}`}
          >
            <span className="usage-endpoint-prefix">{t('usage.inbound')}:</span>
            <span className="usage-endpoint-path">
              {parts.map((part, idx) => (
                <Fragment key={`${part}-${idx}`}>
                  {idx > 0 ? (
                    <>
                      /<wbr />
                    </>
                  ) : null}
                  {part}
                </Fragment>
              ))}
            </span>
          </div>
        )
      }
      case 'ip_address':
        return row.ip_address ? (
          <div className="usage-ip-cell">
            <span className="usage-ip-addr">{row.ip_address}</span>
            <IpGeoCell ip={row.ip_address} />
          </div>
        ) : (
          <span className="usage-faint-dash">-</span>
        )
      case 'group':
        return row.group ? (
          <PearlGroupBadge name={row.group.name} platform={row.group.platform} />
        ) : (
          <span className="usage-faint-dash">-</span>
        )
      case 'stream': {
        const reqType = resolveUsageRequestType(row)
        return (
          <div className="usage-type-cell">
            <span
              data-testid="request-type-badge"
              className={`usage-data-tag usage-data-tag--type is-${reqType}`}
            >
              {getRequestTypeLabel(row, t)}
            </span>
            {row.native_compaction_v2 ? (
              <span
                data-testid="native-compaction-badge"
                className="usage-data-tag usage-data-tag--compaction"
              >
                {t('usage.nativeCompactionV2')}
              </span>
            ) : null}
          </div>
        )
      }
      case 'billing_mode': {
        const mode = getDisplayBillingMode(row)
        return (
          <span className={`usage-data-tag usage-data-tag--billing is-${mode}`}>
            {getBillingModeLabel(mode, t)}
          </span>
        )
      }
      case 'tokens':
        return <UsageTokensCell row={row} />
      case 'cost':
        return <UsageCostCell row={row} />
      case 'latency':
        return <UsageLatencyCell row={row} />
      case 'created_at':
        return (
          <span className="usage-time-cell">{formatUsageDateTime(row.created_at)}</span>
        )
      case 'request_id': {
        const reqId = row.request_id?.trim() || ''
        const cliId = (row.client_request_id || row.session_id)?.trim() || ''
        if (!reqId && !cliId) {
          return <span className="usage-faint-dash">-</span>
        }
        return (
          <div className="usage-id-stack">
            {reqId ? (
              <div className="usage-id-row">
                <span className="usage-id-tag">REQ</span>
                <code className="usage-id-code" title={reqId}>
                  {reqId}
                </code>
                <button
                  type="button"
                  className={`usage-id-copy${copiedKey === `req:${row.id}` ? ' is-copied' : ''}`}
                  aria-label={isZh ? '复制请求ID' : 'Copy Request ID'}
                  title={copiedKey === `req:${row.id}` ? t('keys.copied') : t('keys.copyToClipboard')}
                  onClick={() => copyIdValue(`req:${row.id}`, reqId)}
                >
                  {copiedKey === `req:${row.id}` ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                </button>
              </div>
            ) : null}
            {cliId ? (
              <div className="usage-id-row">
                <span className="usage-id-tag">CLI</span>
                <code className="usage-id-code" title={cliId}>
                  {cliId}
                </code>
                <button
                  type="button"
                  className={`usage-id-copy${copiedKey === `cli:${row.id}` ? ' is-copied' : ''}`}
                  aria-label={isZh ? '复制客户端请求ID' : 'Copy Client ID'}
                  title={copiedKey === `cli:${row.id}` ? t('keys.copied') : t('keys.copyToClipboard')}
                  onClick={() => copyIdValue(`cli:${row.id}`, cliId)}
                >
                  {copiedKey === `cli:${row.id}` ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                </button>
              </div>
            ) : null}
          </div>
        )
      }
      case 'message_id': {
        const msgId = row.message_id?.trim() || ''
        if (!msgId) {
          return <span className="usage-faint-dash">-</span>
        }
        return (
          <div className="usage-id-row">
            <code className="usage-id-code" title={msgId}>
              {msgId}
            </code>
            <button
              type="button"
              className={`usage-id-copy${copiedKey === `msg:${row.id}` ? ' is-copied' : ''}`}
              aria-label={isZh ? '复制消息ID' : 'Copy Message ID'}
              title={copiedKey === `msg:${row.id}` ? t('keys.copied') : t('keys.copyToClipboard')}
              onClick={() => copyIdValue(`msg:${row.id}`, msgId)}
            >
              {copiedKey === `msg:${row.id}` ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            </button>
          </div>
        )
      }
      case 'user_agent':
        return row.user_agent ? (
          <span className="usage-ua-cell" title={row.user_agent}>
            {row.user_agent}
          </span>
        ) : (
          <span className="usage-faint-dash">-</span>
        )
    }
  }

  return (
    <>
      <div className="usage-mobile-sort-bar" aria-label={isZh ? '排序方式' : 'Sort records'}>
        <span className="usage-mobile-sort-label">{isZh ? '排序' : 'Sort'}</span>
        <PearlSelect
          size="sm"
          value={sortBy === 'model' ? 'model' : 'created_at'}
          ariaLabel={isZh ? '排序字段' : 'Sort field'}
          options={[
            { value: 'created_at', label: t('usage.time') },
            { value: 'model', label: t('usage.model') },
          ]}
          onChange={(val) => {
            if (val !== sortBy) onToggleSort(val)
          }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm usage-mobile-sort-dir"
          aria-label={
            sortOrder === 'desc'
              ? isZh
                ? '当前降序，点击切换升序'
                : 'Descending — switch to ascending'
              : isZh
                ? '当前升序，点击切换降序'
                : 'Ascending — switch to descending'
          }
          onClick={() => onToggleSort(sortBy === 'model' ? 'model' : 'created_at')}
        >
          {sortOrder === 'desc' ? (
            <ArrowDown size={13} aria-hidden="true" />
          ) : (
            <ArrowUp size={13} aria-hidden="true" />
          )}
          <span>{sortOrder === 'desc' ? (isZh ? '降序' : 'Desc') : isZh ? '升序' : 'Asc'}</span>
        </button>
      </div>
      <div className="usage-table-scroll pearl-usage-table">
      <table className="usage-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key}>
                {col.sortable ? (
                  <button
                    type="button"
                    className={`usage-sort-btn${sortBy === col.key ? ' is-active' : ''}`}
                    onClick={() => onToggleSort(col.key)}
                  >
                    <span>{col.label}</span>
                    {sortBy === col.key ? (
                      sortOrder === 'desc' ? (
                        <ArrowDown size={12} className="usage-sort-icon is-active" aria-hidden="true" />
                      ) : (
                        <ArrowUp size={12} className="usage-sort-icon is-active" aria-hidden="true" />
                      )
                    ) : (
                      <ArrowUpDown size={12} className="usage-sort-icon" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && logs.length === 0 ? (
            <tr>
              <td colSpan={colSpan} style={{ padding: '14px 16px' }}>
                <UiSkeleton
                  variant="table"
                  rows={6}
                  columns={Math.min(colSpan, 6)}
                  label={t('common.loading')}
                />
              </td>
            </tr>
          ) : error ? (
            <tr>
              <td colSpan={colSpan} className="usage-table-state is-error">
                <span>{t('workspace.loadFailed')}</span>
                {onRetry ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 10 }}
                    onClick={onRetry}
                  >
                    {t('common.retry')}
                  </button>
                ) : null}
              </td>
            </tr>
          ) : logs.length === 0 ? (
            <tr>
              <td colSpan={colSpan} className="usage-table-state">
                {t('usage.noRecords')}
              </td>
            </tr>
          ) : (
            logs.map((row) => (
              <tr key={row.id}>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    data-label={col.label}
                    data-col={col.key}
                    data-cell={col.key === 'model' ? 'primary' : undefined}
                  >
                    {renderCell(col, row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
    </>
  )
}
