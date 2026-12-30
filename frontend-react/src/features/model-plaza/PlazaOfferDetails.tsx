/**
 * PlazaOfferDetails — tier / reasoning / time-pricing / official disclosure,
 * 1:1 mirror of Vue frontend/src/components/modelPlaza/PlazaOfferDetails.vue.
 */
import { useLocale } from '@/app/useLocale'
import { useAppStore } from '@/stores/app'
import {
  BILLING_MODE_IMAGE,
  BILLING_MODE_VIDEO,
  REASONING_EFFORT_LEVELS,
  formatScaled,
} from '@/lib/pricing'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel } from '@/lib/peakRate'
import {
  isTokenModel,
  officialTiers,
  paidTiers,
  priceFields,
  type ModelOffer,
  type PriceTier,
} from './modelCards'

function validReasoningMultipliers(
  multipliers?: Record<string, number> | null,
): Array<[string, number]> {
  return REASONING_EFFORT_LEVELS.flatMap((effort) => {
    const m = multipliers?.[effort]
    return typeof m === 'number' && Number.isFinite(m) && m > 0 ? [[effort, m] as [string, number]] : []
  })
}

export function PlazaOfferDetails({ offer }: { offer: ModelOffer }) {
  const { t } = useLocale()
  const serverUtcOffset = useAppStore((s) => s.serverUtcOffset)
  const token = isTokenModel(offer.model)
  const tierReasoning = offer.model.reasoning_effort_multipliers_by_tier
  const reasoningMultipliers = tierReasoning
    ? []
    : validReasoningMultipliers(offer.model.pricing?.reasoning_effort_multipliers)
  const peakWindow = hasPeakRate(offer.group)
    ? formatPeakRateWindow(offer.group, serverTimezoneLabel(serverUtcOffset))
    : ''
  const longContextDisabled =
    offer.group.long_context_pricing_enabled === false &&
    (offer.model.official_pricing?.intervals?.length ?? 0) > 1

  const tiers = paidTiers(offer.model)
  const unit = token
    ? t('modelPlaza.table.unitPerMillion')
    : t(
        offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE
          ? 'modelPlaza.table.perUnitImage'
          : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO
            ? 'modelPlaza.table.perUnitSecond'
            : 'modelPlaza.table.perUnitRequest',
      )

  const blocks: Array<{
    key: string
    title: string
    unit: string
    note?: string
    token: boolean
    rate: number
    tiers: PriceTier[]
  }> = tiers.length
    ? [{ key: 'standard', title: t('modelPlaza.cards.standardPrice'), unit, token, rate: offer.rate, tiers }]
    : []

  if (token) {
    for (const [index, period] of (offer.model.time_pricing?.periods ?? []).entries()) {
      let note = t(
        offer.model.time_pricing?.weekdays_only
          ? 'modelPlaza.table.timePricingRowHintWeekdays'
          : 'modelPlaza.table.timePricingRowHint',
        { timezone: offer.model.time_pricing?.timezone ?? '' },
      )
      if (peakWindow) {
        note += t('modelPlaza.table.timePricingRowHintPeak', {
          window: peakWindow,
          multiplier: offer.group.peak_rate_multiplier ?? 1,
        })
      }
      blocks.push({
        key: `period-${index}`,
        title: `${period.start_time}–${period.end_time} · ${Number((offer.rate * period.multiplier).toPrecision(10))}x`,
        unit,
        note,
        token: true,
        rate: offer.rate * period.multiplier,
        tiers,
      })
    }
  }

  const official = officialTiers(offer.model)
  if (official.length) {
    blocks.push({
      key: 'official',
      title: t('modelPlaza.table.officialPrice'),
      unit: t('modelPlaza.table.unitPerMillion'),
      token: true,
      rate: 1,
      tiers: official,
    })
  }

  return (
    <div className="plaza-offer-details">
      {offer.group.description ? <p className="plaza-detail-note">{offer.group.description}</p> : null}
      {offer.model.included_ultrafast_multiplier ? (
        <p className="plaza-detail-note" data-testid="quoted-tier">
          {t('modelPlaza.includedUltra', {
            tier: offer.model.included_ultrafast_multiplier,
            rate: offer.rate,
          })}
        </p>
      ) : null}
      {offer.model.long_context_basis === 'marginal' ? (
        <p className="plaza-detail-note">{t('modelPlaza.table.tierHintMarginal')}</p>
      ) : tiers.length > 1 && token ? (
        <p className="plaza-detail-note">{t('modelPlaza.table.tierHint')}</p>
      ) : null}
      {longContextDisabled ? (
        <p className="plaza-detail-note">{t('modelPlaza.detail.longContextDisabledNote')}</p>
      ) : null}
      {reasoningMultipliers.map(([effort, multiplier]) => (
        <p key={effort} className="plaza-detail-note">
          {t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier })}
        </p>
      ))}
      {peakWindow ? (
        <p className="plaza-detail-note">
          {t('modelPlaza.detail.peakNote', {
            window: peakWindow,
            multiplier: offer.group.peak_rate_multiplier,
          })}
        </p>
      ) : null}

      {blocks.map((block) => (
        <section key={block.key} className="plaza-price-block">
          <h4>
            {block.title} <span className="plaza-price-unit">{block.unit}</span>
          </h4>
          {block.note ? <p className="plaza-detail-note">{block.note}</p> : null}
          {block.tiers.map((tier, idx) => (
            <div key={idx} className="plaza-price-tier">
              {tier.label ? <p className="plaza-tier-label">{tier.label}</p> : null}
              {block.key === 'standard' && tierReasoning ? (
                validReasoningMultipliers(tierReasoning[tier.label]).length ? (
                  validReasoningMultipliers(tierReasoning[tier.label]).map(([effort, mult]) => (
                    <p key={effort} className="plaza-detail-note">
                      {t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier: mult })}
                    </p>
                  ))
                ) : (
                  <p className="plaza-detail-note">
                    {t('modelPlaza.table.reasoningMultiplierDefaultHint')}
                  </p>
                )
              ) : null}
              <dl className="plaza-price-values">
                {priceFields(tier, block.token).map((field) => (
                  <div key={field.key}>
                    <dt>{t(field.label)}</dt>
                    <dd>
                      {formatScaled(
                        field.value == null ? null : field.value * block.rate,
                        block.token ? 1_000_000 : 1,
                        2,
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
