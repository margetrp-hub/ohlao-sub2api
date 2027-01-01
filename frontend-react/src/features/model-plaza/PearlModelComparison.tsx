/**
 * PearlModelComparison — sticky right-hand side-by-side price comparison drawer,
 * 1:1 mirror of Vue frontend/src/ui/pearl/components/overview/PearlModelComparison.vue.
 */
import { useMemo, useState } from 'react'
import { ArrowUpRight, ChevronDown, Layers3, Trash2, X } from 'lucide-react'
import { PlatformIcon } from '@/components/PlatformIcon'
import { PearlSelect } from '@/components/PearlSelect'
import { PlazaOfferDetails } from './PlazaOfferDetails'
import { useLocale } from '@/app/useLocale'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO, formatScaled } from '@/lib/pricing'
import { hasPeakRate } from '@/lib/peakRate'
import { platformMeta } from '@/lib/platforms'
import {
  hasIndependentImageRate,
  hasIndependentVideoRate,
  isTokenModel,
  paidTiers,
  priceFields,
  type ModelOffer,
} from './modelCards'

export interface ModelComparisonEntry {
  key: string
  name: string
  groupName: string
  platform: string
  offer?: ModelOffer
}

export function PearlModelComparison({
  entries,
  inDrawer = false,
  refreshing,
  error,
  onRemove,
  onClear,
  onConnect,
  onRetry,
}: {
  entries: ModelComparisonEntry[]
  inDrawer?: boolean
  refreshing?: boolean
  error?: boolean
  onRemove: (key: string) => void
  onClear: () => void
  onConnect: (offer: ModelOffer) => void
  onRetry: () => void
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const [selectedPlatform, setSelectedPlatform] = useState('all')
  const [opened, setOpened] = useState<Set<string>>(() => new Set())

  const platforms = useMemo(
    () => [...new Set(entries.map((e) => e.platform))].map(platformMeta),
    [entries],
  )

  const activePlatform =
    selectedPlatform !== 'all' && platforms.some((p) => p.key === selectedPlatform)
      ? selectedPlatform
      : 'all'

  const visibleEntries = entries.filter(
    (entry) => activePlatform === 'all' || entry.platform === activePlatform,
  )

  const priceGroups = useMemo(() => {
    const groups = new Map<string, { key: string; unit: string; entries: ModelComparisonEntry[] }>()
    for (const entry of visibleEntries) {
      const mode = !entry.offer
        ? 'unavailable'
        : !entry.offer.model.pricing
          ? 'unpriced'
          : isTokenModel(entry.offer.model)
            ? 'token'
            : entry.offer.model.pricing.billing_mode
      const unit =
        mode === 'token'
          ? t('modelPlaza.table.unitPerMillion')
          : mode === BILLING_MODE_IMAGE
            ? t('modelPlaza.table.perUnitImage')
            : mode === BILLING_MODE_VIDEO
              ? t('modelPlaza.table.perUnitSecond')
              : mode === 'unavailable'
                ? isZh
                  ? '报价暂不可用'
                  : 'Offer unavailable'
                : mode === 'unpriced'
                  ? isZh
                    ? '暂无实收价卡'
                    : 'No pricing available'
                  : t('modelPlaza.table.perUnitRequest')
      const key = mode || 'request'
      if (!groups.has(key)) groups.set(key, { key, unit, entries: [] })
      groups.get(key)!.entries.push(entry)
    }
    return [...groups.values()]
  }, [isZh, t, visibleEntries])

  return (
    <aside
      id={inDrawer ? 'pearl-model-comparison-drawer' : 'pearl-model-comparison'}
      className={`pearl-model-comparison${inDrawer ? ' pearl-model-comparison--drawer' : ''}`}
      tabIndex={-1}
      aria-label={isZh ? '模型分组比价' : 'Model group comparison'}
    >
      <header className="comparison-heading">
        <div>
          {!inDrawer ? (
            <>
              <Layers3 size={15} aria-hidden="true" />
              <h2>{isZh ? '比价列表' : 'Comparison'}</h2>
            </>
          ) : (
            <span className="comparison-drawer-summary">
              {isZh ? `共 ${entries.length} 项报价` : `${entries.length} offers`}
            </span>
          )}
          {!inDrawer ? (
            <span
              className="comparison-count"
              role="status"
              aria-label={isZh ? '已加入比价数量' : 'Compared items count'}
            >
              {entries.length}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          className="comparison-clear"
          aria-label={isZh ? '清空比价列表' : 'Clear comparison'}
          onClick={onClear}
        >
          <Trash2 size={13} aria-hidden="true" />
          {isZh ? '清空' : 'Clear'}
        </button>
      </header>

      <label className="comparison-platform">
        <span>{isZh ? '平台' : 'Platform'}</span>
        <PearlSelect
          size="sm"
          value={activePlatform}
          ariaLabel={isZh ? '比价平台' : 'Filter platform'}
          options={[
            { value: 'all', label: isZh ? '全部平台' : 'All platforms' },
            ...platforms.map((p) => ({ value: p.key, label: p.label })),
          ]}
          onChange={(val) => setSelectedPlatform(val)}
        />
      </label>

      {refreshing ? (
        <p className="comparison-feedback" role="status">
          {isZh ? '正在更新价格…' : 'Refreshing prices…'}
        </p>
      ) : error ? (
        <p className="comparison-feedback" role="alert">
          {isZh ? '价格更新失败' : 'Failed to update prices'}{' '}
          <button type="button" onClick={onRetry}>
            {isZh ? '重试' : 'Retry'}
          </button>
        </p>
      ) : null}

      <div className="comparison-scroll">
        {priceGroups.map((group) => (
          <section key={group.key} className="comparison-unit-group">
            <h3>{group.unit}</h3>
            {group.entries.map((entry) => {
              const meta = platformMeta(entry.platform)
              const tiers = entry.offer ? paidTiers(entry.offer.model) : []
              return (
                <article
                  key={entry.key}
                  className="comparison-item"
                  style={{ '--item-platform': meta.color } as React.CSSProperties}
                >
                  <div className="comparison-item-heading">
                    <div>
                      <span className="comparison-platform-label">
                        <PlatformIcon platform={entry.platform} size="xs" />
                        {meta.label}
                      </span>
                      <h4>{entry.name}</h4>
                    </div>
                    <button
                      type="button"
                      className="comparison-remove"
                      aria-label={
                        isZh
                          ? `移除 ${entry.name} · ${entry.groupName}`
                          : `Remove ${entry.name} · ${entry.groupName}`
                      }
                      onClick={() => onRemove(entry.key)}
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="comparison-group">
                    <span>{entry.groupName}</span>
                    {entry.offer ? <b>{entry.offer.rate}×</b> : null}
                  </div>

                  {entry.offer ? (
                    <>
                      <div className="comparison-rate-notes">
                        {hasIndependentImageRate(entry.offer.group, entry.offer.model) ? (
                          <span>{t('modelPlaza.cards.imageRate')}</span>
                        ) : hasIndependentVideoRate(entry.offer.group, entry.offer.model) ? (
                          <span>{t('modelPlaza.cards.videoRate')}</span>
                        ) : entry.offer.group.user_rate_multiplier != null &&
                          entry.offer.group.user_rate_multiplier !== entry.offer.group.rate_multiplier ? (
                          <span>{t('modelPlaza.cards.customRate')}</span>
                        ) : null}
                        {entry.offer.model.time_pricing?.periods.length ? (
                          <span>{isZh ? '分时价' : 'Time-of-day'}</span>
                        ) : null}
                        {hasPeakRate(entry.offer.group) ? (
                          <span>
                            {isZh ? '高峰' : 'Peak'} {entry.offer.group.peak_rate_multiplier}×
                          </span>
                        ) : null}
                      </div>

                      {tiers.length > 0 ? (
                        <>
                          <p className="comparison-price-caption">
                            {t('modelPlaza.cards.standardPrice')}
                            {tiers[0].label
                              ? ` · ${t('modelPlaza.cards.baseTier')} ${tiers[0].label}`
                              : ''}
                          </p>
                          <dl className="comparison-prices">
                            {priceFields(tiers[0], isTokenModel(entry.offer.model), true).map((field) => (
                              <div key={field.key}>
                                <dt>{t(field.label)}</dt>
                                <dd>
                                  {formatScaled(
                                    field.value == null ? null : field.value * entry.offer!.rate,
                                    isTokenModel(entry.offer!.model) ? 1_000_000 : 1,
                                    2,
                                  )}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </>
                      ) : (
                        <p className="comparison-feedback">{t('modelPlaza.detail.noPricing')}</p>
                      )}

                      <details
                        className="comparison-details"
                        onToggle={(e) => {
                          const isOpen = (e.currentTarget as HTMLDetailsElement).open
                          setOpened((prev) => {
                            const next = new Set(prev)
                            if (isOpen) next.add(entry.key)
                            else next.delete(entry.key)
                            return next
                          })
                        }}
                      >
                        <summary>
                          <span>{t('modelPlaza.cards.details')}</span>
                          <ChevronDown size={13} />
                        </summary>
                        {opened.has(entry.key) ? <PlazaOfferDetails offer={entry.offer} /> : null}
                      </details>

                      <button
                        type="button"
                        className="comparison-connect"
                        disabled={refreshing || error}
                        onClick={() => onConnect(entry.offer!)}
                      >
                        <span>{isZh ? '接入此分组' : 'Connect this group'}</span>
                        <ArrowUpRight size={13} />
                      </button>
                    </>
                  ) : (
                    <p className="comparison-feedback">
                      {isZh
                        ? '当前价卡已不包含此报价。可移除，或刷新后重试。'
                        : 'This offer is no longer in the current price card. Remove it or refresh.'}
                    </p>
                  )}
                </article>
              )
            })}
          </section>
        ))}
      </div>
    </aside>
  )
}
