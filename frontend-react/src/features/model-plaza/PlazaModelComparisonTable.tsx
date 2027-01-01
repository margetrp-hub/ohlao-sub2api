/**
 * PlazaModelComparisonTable — official benchmark vs discounted paid price comparison table,
 * 1:1 mirror of Vue frontend/src/components/modelPlaza/PlazaModelComparisonTable.vue.
 */
import { Fragment, useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, ChevronDown } from 'lucide-react'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PlatformIcon } from '@/components/PlatformIcon'
import { useLocale } from '@/app/useLocale'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO, formatScaled } from '@/lib/pricing'
import { platformLabel } from '@/lib/platforms'
import { isTokenModel, officialTiers, paidTiers, type ModelCard, type ModelOffer } from './modelCards'

function formatPerMillion(value: number | null): string {
  return value == null ? '-' : formatScaled(value, 1_000_000, 2)
}

function formatUnit(value: number | null): string {
  return value == null ? '-' : formatScaled(value, 1, 2)
}

function hasCustomUserRate(offer: ModelOffer): boolean {
  return (
    offer.group.user_rate_multiplier != null &&
    Math.abs(offer.group.user_rate_multiplier - offer.group.rate_multiplier) > 1e-9
  )
}

function referencePrices(offer: ModelOffer) {
  const official = officialTiers(offer.model)[0]?.prices
  if (official && (official.input_price != null || official.output_price != null)) {
    return {
      input: official.input_price ?? null,
      output: official.output_price ?? null,
      cacheRead: official.cache_read_price ?? null,
      hasAny: true,
      isFallbackBase: false,
    }
  }
  const base = paidTiers(offer.model)[0]?.prices
  if (base && (base.input_price != null || base.output_price != null)) {
    return {
      input: base.input_price ?? null,
      output: base.output_price ?? null,
      cacheRead: base.cache_read_price ?? null,
      hasAny: true,
      isFallbackBase: true,
    }
  }
  return { input: null, output: null, cacheRead: null, hasAny: false, isFallbackBase: false }
}

function paidPrices(offer: ModelOffer) {
  const base = paidTiers(offer.model)[0]?.prices
  if (!base || (base.input_price == null && base.output_price == null)) {
    return { input: null, output: null, cacheRead: null, hasAny: false }
  }
  return {
    input: base.input_price == null ? null : base.input_price * offer.rate,
    output: base.output_price == null ? null : base.output_price * offer.rate,
    cacheRead: base.cache_read_price == null ? null : base.cache_read_price * offer.rate,
    hasAny: true,
  }
}

function primaryRequestPrice(offer: ModelOffer): number | null {
  return paidTiers(offer.model)[0]?.prices.per_request_price ?? null
}

function effectiveRatio(offer: ModelOffer): number | null {
  if (isTokenModel(offer.model)) {
    const ref = referencePrices(offer)
    const paid = paidPrices(offer)
    if (ref.input != null && ref.input > 0 && paid.input != null) return paid.input / ref.input
    if (ref.output != null && ref.output > 0 && paid.output != null) return paid.output / ref.output
  }
  return offer.rate > 0 ? offer.rate : null
}

function isDiscounted(offer: ModelOffer): boolean {
  const r = effectiveRatio(offer)
  return r != null && r < 0.995
}

function savingsBadge(
  offer: ModelOffer,
  isZh: boolean,
): { text: string; tone: 'is-save' | 'is-even' | 'is-premium' } | null {
  const r = effectiveRatio(offer)
  if (r == null) return null
  if (r < 0.995) {
    const pct = Math.max(1, Math.round((1 - r) * 100))
    return { text: isZh ? `省 ${pct}%` : `Save ${pct}%`, tone: 'is-save' }
  }
  if (r <= 1.005) return { text: isZh ? '官方同价' : 'Official par', tone: 'is-even' }
  return { text: `${offer.rate}x`, tone: 'is-premium' }
}

function rateToneClass(rate: number): string {
  if (rate < 0.995) return 'is-discount'
  if (rate > 1.005) return 'is-premium'
  return 'is-par'
}

export function PlazaModelComparisonTable({
  cards,
  comparisonKeys,
  expandAll,
  onCompare,
  onInspect,
  onConnect,
}: {
  cards: ModelCard[]
  comparisonKeys: string[]
  expandAll: boolean
  onCompare: (card: ModelCard) => void
  onInspect: (card: ModelCard) => void
  onConnect: (offer: ModelOffer) => void
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const [expandedModels, setExpandedModels] = useState<Set<string>>(() => new Set())
  const [sortBy, setSortBy] = useState<'name' | 'rate'>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const toggleSort = (col: 'name' | 'rate') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(col)
      setSortDir('asc')
    }
  }

  const sortedCards = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1
    return [...cards].sort((a, b) => {
      if (sortBy === 'rate') {
        const ra = a.offers[0]?.rate ?? Number.POSITIVE_INFINITY
        const rb = b.offers[0]?.rate ?? Number.POSITIVE_INFINITY
        if (ra !== rb) return (ra - rb) * dir
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true }) * dir
    })
  }, [cards, sortBy, sortDir])

  const isExpanded = (name: string) => expandAll || expandedModels.has(name)
  const toggleExpand = (name: string) => {
    setExpandedModels((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const isCardSelected = (card: ModelCard) =>
    card.offers.length > 0 && card.offers.every((offer) => comparisonKeys.includes(offer.key))

  const billingLabel = (offer: ModelOffer) =>
    isTokenModel(offer.model)
      ? t('modelPlaza.cards.tokenBilling')
      : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE
        ? t('modelPlaza.table.perImage')
        : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO
          ? t('modelPlaza.table.perSecond')
          : t('modelPlaza.table.perRequest')

  const priceUnit = (offer: ModelOffer) =>
    isTokenModel(offer.model)
      ? t('modelPlaza.table.unitPerMillion')
      : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE
        ? t('modelPlaza.table.perUnitImage')
        : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO
          ? t('modelPlaza.table.perUnitSecond')
          : t('modelPlaza.table.perUnitRequest')

  const renderOfficialCell = (offer: ModelOffer, showSubline: boolean) => {
    if (isTokenModel(offer.model)) {
      const ref = referencePrices(offer)
      const disc = isDiscounted(offer)
      if (!ref.hasAny) return <span className="price-empty">-</span>
      return (
        <div className="price-stack is-official">
          <div className="price-pair">
            <span className="price-kv">
              <small>{isZh ? '入' : 'In'}</small>
              {disc ? <s>{formatPerMillion(ref.input)}</s> : <span>{formatPerMillion(ref.input)}</span>}
            </span>
            <span className="price-sep">/</span>
            <span className="price-kv">
              <small>{isZh ? '出' : 'Out'}</small>
              {disc ? <s>{formatPerMillion(ref.output)}</s> : <span>{formatPerMillion(ref.output)}</span>}
            </span>
          </div>
          {showSubline ? (
            <div className="price-subline">
              {ref.cacheRead != null
                ? isZh
                  ? `缓存读 ${formatPerMillion(ref.cacheRead)}`
                  : `Cache read ${formatPerMillion(ref.cacheRead)}`
                : ref.isFallbackBase
                  ? isZh
                    ? '渠道 1x 基准'
                    : '1x channel base'
                  : t('modelPlaza.table.unitPerMillion')}
            </div>
          ) : null}
        </div>
      )
    }
    const reqPrice = primaryRequestPrice(offer)
    if (reqPrice == null) return <span className="price-empty">-</span>
    const disc = isDiscounted(offer)
    return (
      <div className="price-stack is-official">
        <div className="price-pair">
          {disc ? <s>{formatUnit(reqPrice)}</s> : <span>{formatUnit(reqPrice)}</span>}
          <span className="price-unit-inline">{priceUnit(offer)}</span>
        </div>
        {showSubline ? <div className="price-subline">{isZh ? '基准 1x' : '1x base'}</div> : null}
      </div>
    )
  }

  const renderPaidCell = (offer: ModelOffer) => {
    const badge = savingsBadge(offer, isZh)
    if (isTokenModel(offer.model)) {
      const paid = paidPrices(offer)
      if (!paid.hasAny) return <span className="price-empty">{t('modelPlaza.detail.noPricing')}</span>
      return (
        <div className="price-stack is-paid">
          <div className="price-pair">
            <span className="price-kv">
              <small>{isZh ? '入' : 'In'}</small>
              <strong>{formatPerMillion(paid.input)}</strong>
            </span>
            <span className="price-sep">/</span>
            <span className="price-kv">
              <small>{isZh ? '出' : 'Out'}</small>
              <strong>{formatPerMillion(paid.output)}</strong>
            </span>
            {badge ? <span className={`savings-pill ${badge.tone}`}>{badge.text}</span> : null}
          </div>
          <div className="price-subline">
            {paid.cacheRead != null ? (
              <>
                {isZh ? '缓存读' : 'Cache read'} <b>{formatPerMillion(paid.cacheRead)}</b>
              </>
            ) : (
              t('modelPlaza.table.unitPerMillion')
            )}
          </div>
        </div>
      )
    }
    const reqPrice = primaryRequestPrice(offer)
    if (reqPrice == null) return <span className="price-empty">{t('modelPlaza.detail.noPricing')}</span>
    return (
      <div className="price-stack is-paid">
        <div className="price-pair">
          <strong>{formatUnit(reqPrice * offer.rate)}</strong>
          <span className="price-unit-inline">{priceUnit(offer)}</span>
          {badge ? <span className={`savings-pill ${badge.tone}`}>{badge.text}</span> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="plaza-compare-table-wrap" role="region" tabIndex={0} aria-label={t('modelPlaza.title')}>
      <table className="plaza-compare-table">
        <caption className="sr-only">
          {t('modelPlaza.title')} — {isZh ? '官方价对比折后实付价' : 'Official vs. discounted pricing'}
        </caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="col-model"
              aria-sort={sortBy === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
            >
              <button
                type="button"
                className={`plaza-th-sort-btn${sortBy === 'name' ? ' is-active' : ''}`}
                onClick={() => toggleSort('name')}
              >
                <span>{t('modelPlaza.table.model')}</span>
                {sortBy === 'name' ? (
                  sortDir === 'asc' ? (
                    <ArrowUp size={12} aria-hidden="true" />
                  ) : (
                    <ArrowDown size={12} aria-hidden="true" />
                  )
                ) : (
                  <ArrowUpDown size={12} aria-hidden="true" />
                )}
              </button>
            </th>
            <th
              scope="col"
              className="col-group"
              aria-sort={sortBy === 'rate' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
            >
              <button
                type="button"
                className={`plaza-th-sort-btn${sortBy === 'rate' ? ' is-active' : ''}`}
                onClick={() => toggleSort('rate')}
              >
                <span>{isZh ? '分组 · 最低倍率' : 'Group · Lowest Rate'}</span>
                {sortBy === 'rate' ? (
                  sortDir === 'asc' ? (
                    <ArrowUp size={12} aria-hidden="true" />
                  ) : (
                    <ArrowDown size={12} aria-hidden="true" />
                  )
                ) : (
                  <ArrowUpDown size={12} aria-hidden="true" />
                )}
              </button>
            </th>
            <th scope="col" className="col-official">
              <span className="th-main">{t('modelPlaza.table.officialPrice')}</span>
              <span className="th-sub">{isZh ? '官方基准 · 输入 / 输出' : 'Official · Input / Output'}</span>
            </th>
            <th scope="col" className="col-paid">
              <span className="th-main">{t('modelPlaza.table.paidPrice')}</span>
              <span className="th-sub">{isZh ? '折后实付 · 输入 / 输出' : 'Your price · Input / Output'}</span>
            </th>
            <th scope="col" className="col-actions">{isZh ? '操作' : 'Actions'}</th>
          </tr>
        </thead>
        <tbody>
          {sortedCards.map((card) => {
            const offer = card.offers[0]
            if (!offer) return null
            const selected = isCardSelected(card)
            const expanded = isExpanded(card.name)
            const tiers = paidTiers(offer.model)
            const baseTier = tiers[0]?.label || ''
            const firstRate = card.offers[0]?.rate
            const lastRate = card.offers[card.offers.length - 1]?.rate
            const rateSpan =
              lastRate != null && firstRate != null && lastRate !== firstRate
                ? `${firstRate}x – ${lastRate}x`
                : `${firstRate}x`

            return (
              <Fragment key={card.name}>
                <tr
                  className={`plaza-compare-row${selected ? ' is-selected' : ''}${expanded ? ' is-expanded' : ''}`}
                  data-model-name={card.name}
                >
                  <th scope="row" className="cell-model">
                    <div className="model-name-row">
                      <button
                        type="button"
                        className="model-name-btn"
                        aria-label={`${card.name} · ${t('modelPlaza.cards.details')}`}
                        onClick={() => onInspect(card)}
                      >
                        {card.name}
                      </button>
                      <CopyActionButton
                        text={card.name}
                        iconOnly
                        iconSize={13}
                        className="copy-id-btn"
                        title={t('modelPlaza.table.copyModelId', { model: card.name })}
                        ariaLabel={t('modelPlaza.table.copyModelId', { model: card.name })}
                        toastMessage={isZh ? `已复制模型名：${card.name}` : `Copied ${card.name}`}
                      />
                    </div>
                    <div className="model-meta-row">
                      {card.platforms.map((platform) => (
                        <span key={platform} className="model-platform-chip">
                          <PlatformIcon platform={platform} size="xs" />
                          {platformLabel(platform)}
                        </span>
                      ))}
                      {!isTokenModel(offer.model) ? (
                        <span className="model-meta-pill">{billingLabel(offer)}</span>
                      ) : null}
                      {baseTier ? <span className="model-meta-pill">{baseTier}</span> : null}
                      {tiers.length > 1 ? (
                        <span className="model-meta-pill">
                          {isZh ? `${tiers.length} 档阶梯` : `${tiers.length} tiers`}
                        </span>
                      ) : null}
                    </div>
                  </th>

                  <td className="cell-group" data-label={isZh ? '分组 · 倍率' : 'Group · Rate'}>
                    <div className="group-cell-stack">
                      <div className="group-line">
                        <span className="group-name">{offer.group.name}</span>
                        <span className={`rate-badge ${rateToneClass(offer.rate)}`}>
                          {hasCustomUserRate(offer) ? (
                            <s className="rate-orig">{offer.group.rate_multiplier}x</s>
                          ) : null}
                          {offer.rate}x
                        </span>
                      </div>
                      {card.offers.length > 1 ? (
                        <button
                          type="button"
                          className="expand-groups-btn"
                          aria-expanded={expanded}
                          onClick={() => toggleExpand(card.name)}
                        >
                          <span>
                            {expanded
                              ? isZh
                                ? `收起其余 ${card.offers.length - 1} 档分组`
                                : `Hide ${card.offers.length - 1} more groups`
                              : isZh
                                ? `共 ${card.offers.length} 档 (${rateSpan})`
                                : `${card.offers.length} tiers (${rateSpan})`}
                          </span>
                          <ChevronDown size={13} className={expanded ? 'is-rotated' : undefined} />
                        </button>
                      ) : null}
                    </div>
                  </td>

                  <td className="cell-official" data-label={isZh ? '官方基准价' : 'Official price'}>
                    {renderOfficialCell(offer, true)}
                  </td>

                  <td className="cell-paid" data-label={isZh ? '折后实付价' : 'Your price'}>
                    {renderPaidCell(offer)}
                  </td>

                  <td className="cell-actions" data-label={isZh ? '操作' : 'Actions'}>
                    <div className="row-actions">
                      <button
                        type="button"
                        className={`row-action-btn${selected ? ' is-active' : ''}`}
                        aria-pressed={selected}
                        onClick={() => onCompare(card)}
                      >
                        <span>
                          {selected ? (isZh ? '已比价' : 'Added') : isZh ? '比价' : 'Compare'}
                        </span>
                        <span aria-hidden="true">{selected ? '✓' : '+'}</span>
                      </button>
                      <button
                        type="button"
                        className="row-action-btn is-subtle"
                        onClick={() => onInspect(card)}
                      >
                        {t('modelPlaza.cards.details')}
                      </button>
                      <button
                        type="button"
                        className="row-action-btn is-connect"
                        onClick={() => onConnect(offer)}
                      >
                        {isZh ? '接入' : 'Connect'} <ArrowRight size={12} />
                      </button>
                    </div>
                  </td>
                </tr>

                {card.offers.length > 1 && expanded
                  ? card.offers.slice(1).map((subOffer) => (
                      <tr key={subOffer.key} className="plaza-compare-subrow">
                        <th scope="row" className="cell-model is-sub">
                          <span className="subrow-branch" aria-hidden="true">└</span>
                          <span className="subrow-caption">
                            {isZh ? '可选分组档位' : 'Alternative group tier'}
                          </span>
                          {subOffer.group.subscription_type === 'subscription' ? (
                            <span className="model-meta-pill">{t('modelPlaza.badges.subscription')}</span>
                          ) : null}
                          {subOffer.group.is_exclusive ? (
                            <span className="model-meta-pill">{t('modelPlaza.badges.exclusive')}</span>
                          ) : null}
                        </th>
                        <td className="cell-group" data-label={isZh ? '分组 · 倍率' : 'Group · Rate'}>
                          <div className="group-line">
                            <span className="group-name">{subOffer.group.name}</span>
                            <span className={`rate-badge ${rateToneClass(subOffer.rate)}`}>
                              {hasCustomUserRate(subOffer) ? (
                                <s className="rate-orig">{subOffer.group.rate_multiplier}x</s>
                              ) : null}
                              {subOffer.rate}x
                            </span>
                          </div>
                        </td>
                        <td className="cell-official" data-label={isZh ? '官方基准价' : 'Official price'}>
                          {renderOfficialCell(subOffer, false)}
                        </td>
                        <td className="cell-paid" data-label={isZh ? '折后实付价' : 'Your price'}>
                          {renderPaidCell(subOffer)}
                        </td>
                        <td className="cell-actions" data-label={isZh ? '操作' : 'Actions'}>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="row-action-btn is-connect"
                              onClick={() => onConnect(subOffer)}
                            >
                              {isZh ? '接入此分组' : 'Use group'} <ArrowRight size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  : null}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
