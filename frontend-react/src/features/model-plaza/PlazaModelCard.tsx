/**
 * PlazaModelCard — compact card view & full offer breakdown (used in Card view + Detail modal),
 * 1:1 mirror of Vue frontend/src/components/modelPlaza/PlazaModelCard.vue.
 */
import { useState } from 'react'
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PlatformIcon } from '@/components/PlatformIcon'
import { PlazaOfferDetails } from './PlazaOfferDetails'
import { useLocale } from '@/app/useLocale'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO, formatScaled } from '@/lib/pricing'
import { platformLabel } from '@/lib/platforms'
import {
  hasIndependentImageRate,
  hasIndependentVideoRate,
  isTokenModel,
  paidTiers,
  priceFields,
  type ModelCard,
  type ModelOffer,
} from './modelCards'

export function PlazaModelCard({
  card,
  compact = false,
  inDrawer = false,
  selected = false,
  connectable = false,
  addToComparison = false,
  onSelect,
  onInspect,
  onConnect,
}: {
  card: ModelCard
  compact?: boolean
  inDrawer?: boolean
  selected?: boolean
  connectable?: boolean
  addToComparison?: boolean
  onSelect?: () => void
  onInspect?: () => void
  onConnect?: (offer: ModelOffer) => void
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const [showAll, setShowAll] = useState(false)
  const [openedDetails, setOpenedDetails] = useState<Set<string>>(() => {
    if (!inDrawer) return new Set()
    if (card.offers.length <= 2) return new Set(card.offers.map((o) => o.key))
    return new Set(card.offers.slice(0, 1).map((o) => o.key))
  })

  const groupCount = new Set(card.offers.map((o) => o.group.id)).size
  const visibleOffers = showAll ? card.offers : card.offers.slice(0, 4)

  const billingLabel = (offer: ModelOffer) =>
    t(
      isTokenModel(offer.model)
        ? 'modelPlaza.cards.tokenBilling'
        : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE
          ? 'modelPlaza.table.perImage'
          : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO
            ? 'modelPlaza.table.perSecond'
            : 'modelPlaza.table.perRequest',
    )

  const priceUnit = (offer: ModelOffer) =>
    t(
      isTokenModel(offer.model)
        ? 'modelPlaza.table.unitPerMillion'
        : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE
          ? 'modelPlaza.table.perUnitImage'
          : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO
            ? 'modelPlaza.table.perUnitSecond'
            : 'modelPlaza.table.perUnitRequest',
    )

  const firstOffer = card.offers[0]
  const lastOffer = card.offers[card.offers.length - 1]
  const firstTiers = firstOffer ? paidTiers(firstOffer.model) : []

  return (
    <article
      className={`plaza-model-card${compact ? ' plaza-model-compact' : ''}${inDrawer ? ' plaza-model-card--drawer' : ''}${selected ? ' plaza-model-selected' : ''}`}
      data-model-name={card.name}
    >
      <header className="plaza-model-header">
        <div className="plaza-model-header-top">
          <div className="plaza-model-platforms">
            {card.platforms.map((platform) => (
              <span key={platform}>
                <PlatformIcon platform={platform} size="sm" />
                {platformLabel(platform)}
              </span>
            ))}
          </div>
          <CopyActionButton
            text={card.name}
            iconOnly
            iconSize={13}
            className="plaza-card-copy-btn"
            ariaLabel={t('modelPlaza.table.copyModelId', { model: card.name })}
            title={t('modelPlaza.table.copyModelId', { model: card.name })}
            toastMessage={isZh ? `已复制模型名：${card.name}` : `Copied ${card.name}`}
          />
        </div>
        {!inDrawer ? (
          <h2>
            {addToComparison && onInspect ? (
              <button
                type="button"
                className="plaza-model-detail-link"
                aria-label={`${card.name} · ${t('modelPlaza.cards.details')}`}
                onClick={onInspect}
              >
                {card.name}
              </button>
            ) : (
              card.name
            )}
          </h2>
        ) : null}
        <span className="plaza-model-count">
          {t('modelPlaza.cards.groupCount', { count: groupCount })}
        </span>
      </header>

      {compact ? (
        <div className="plaza-model-preview">
          <p className="plaza-preview-label">{t('modelPlaza.table.rate')}</p>
          <p className="plaza-preview-rate">
            {firstOffer?.rate}x
            {lastOffer && firstOffer && lastOffer.rate !== firstOffer.rate
              ? ` – ${lastOffer.rate}x`
              : ''}
          </p>
          {firstOffer && firstTiers.length > 0 ? (
            <div className="plaza-preview-pricing">
              <p>
                {firstOffer.group.name} · {billingLabel(firstOffer)}
              </p>
              <dl className="plaza-offer-prices">
                {priceFields(firstTiers[0], isTokenModel(firstOffer.model), true).map((field) => (
                  <div key={field.key}>
                    <dt>{t(field.label)}</dt>
                    <dd>
                      {formatScaled(
                        field.value == null ? null : field.value * firstOffer.rate,
                        isTokenModel(firstOffer.model) ? 1_000_000 : 1,
                        2,
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <p>
                {priceUnit(firstOffer)}
                {firstTiers[0].label
                  ? ` · ${t('modelPlaza.cards.baseTier')} ${firstTiers[0].label}`
                  : ''}
              </p>
            </div>
          ) : null}
          <div className="plaza-card-actions-row">
            {onSelect ? (
              <button
                type="button"
                className={`btn btn-secondary btn-sm plaza-compare-button${selected ? ' is-selected' : ''}`}
                aria-pressed={addToComparison ? selected : undefined}
                onClick={onSelect}
              >
                <span>
                  {addToComparison && selected
                    ? isZh
                      ? '已比价'
                      : 'Compared'
                    : isZh
                      ? '比价'
                      : t('modelJourney.compare')}
                </span>
                <span aria-hidden="true">{addToComparison ? (selected ? '✓' : '+') : '↗'}</span>
              </button>
            ) : null}
            {firstOffer && onConnect ? (
              <button
                type="button"
                className="btn btn-primary btn-sm plaza-card-connect-btn"
                disabled={!connectable}
                onClick={() => onConnect(firstOffer)}
              >
                <span>{isZh ? '接入' : 'Connect'}</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          {addToComparison && onInspect ? (
            <button type="button" className="plaza-preview-details" onClick={onInspect}>
              {t('modelPlaza.cards.details')}
            </button>
          ) : null}
        </div>
      ) : (
        <div className="plaza-model-offers">
          {visibleOffers.map((offer) => {
            const tiers = paidTiers(offer.model)
            return (
              <section key={offer.key} className="plaza-model-offer" data-group-id={offer.group.id}>
                <div className="plaza-offer-heading">
                  <h3>{offer.group.name}</h3>
                  <span className="plaza-offer-rate">{offer.rate}x</span>
                </div>
                <div className="plaza-offer-meta">
                  {card.platforms.length > 1 ? (
                    <span>{platformLabel(offer.model.platform || offer.group.platform)}</span>
                  ) : null}
                  <span>{billingLabel(offer)}</span>
                  {offer.group.subscription_type === 'subscription' ? (
                    <span>{t('modelPlaza.badges.subscription')}</span>
                  ) : null}
                  {offer.group.is_exclusive ? (
                    <span>{t('modelPlaza.badges.exclusive')}</span>
                  ) : null}
                  {hasIndependentImageRate(offer.group, offer.model) ? (
                    <span>{t('modelPlaza.cards.imageRate')}</span>
                  ) : hasIndependentVideoRate(offer.group, offer.model) ? (
                    <span>{t('modelPlaza.cards.videoRate')}</span>
                  ) : offer.group.user_rate_multiplier != null &&
                    offer.group.user_rate_multiplier !== offer.group.rate_multiplier ? (
                    <span>{t('modelPlaza.cards.customRate')}</span>
                  ) : null}
                </div>
                {tiers.length > 0 ? (
                  <>
                    <div className="plaza-offer-price-caption">
                      {t('modelPlaza.cards.standardPrice')}
                      {tiers[0].label ? ` · ${t('modelPlaza.cards.baseTier')} ${tiers[0].label}` : ''}
                    </div>
                    <dl className="plaza-offer-prices">
                      {priceFields(tiers[0], isTokenModel(offer.model), true).map((field) => (
                        <div key={field.key}>
                          <dt>{t(field.label)}</dt>
                          <dd>
                            {formatScaled(
                              field.value == null ? null : field.value * offer.rate,
                              isTokenModel(offer.model) ? 1_000_000 : 1,
                              2,
                            )}
                          </dd>
                        </div>
                      ))}
                      <span className="plaza-offer-unit">{priceUnit(offer)}</span>
                    </dl>
                  </>
                ) : (
                  <p className="plaza-no-pricing">{t('modelPlaza.detail.noPricing')}</p>
                )}

                {connectable && onConnect ? (
                  <button
                    type="button"
                    className="btn btn-primary plaza-connect-button"
                    onClick={() => onConnect(offer)}
                  >
                    <span>{t('modelJourney.connectOffer', { group: offer.group.name })}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                ) : null}

                <details
                  className="plaza-offer-disclosure"
                  open={openedDetails.has(offer.key)}
                  onToggle={(e) => {
                    const isOpen = (e.currentTarget as HTMLDetailsElement).open
                    setOpenedDetails((prev) => {
                      if (prev.has(offer.key) === isOpen) return prev
                      const next = new Set(prev)
                      if (isOpen) next.add(offer.key)
                      else next.delete(offer.key)
                      return next
                    })
                  }}
                >
                  <summary>
                    <span>{t('modelPlaza.cards.details')}</span>
                    <ChevronDown size={13} aria-hidden="true" />
                  </summary>
                  {openedDetails.has(offer.key) ? <PlazaOfferDetails offer={offer} /> : null}
                </details>
              </section>
            )
          })}
        </div>
      )}

      {!compact && card.offers.length > 4 ? (
        <button
          type="button"
          className="plaza-more-groups"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll
            ? t('modelPlaza.cards.fewerGroups')
            : t('modelPlaza.cards.moreGroups', { count: card.offers.length - 4 })}
          {showAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      ) : null}
    </article>
  )
}
