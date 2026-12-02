<template>
  <div class="plaza-offer-details">
    <p v-if="offer.group.description" class="plaza-detail-note">{{ offer.group.description }}</p>
    <p v-if="offer.model.included_ultrafast_multiplier" class="plaza-detail-note" data-testid="quoted-tier">
      {{ t('modelPlaza.includedUltra', { tier: offer.model.included_ultrafast_multiplier, rate: offer.rate }) }}
    </p>
    <p v-if="offer.model.long_context_basis === 'marginal'" class="plaza-detail-note">
      {{ t('modelPlaza.table.tierHintMarginal') }}
    </p>
    <p v-else-if="paidTiers(offer.model).length > 1 && token" class="plaza-detail-note">{{ t('modelPlaza.table.tierHint') }}</p>
    <p v-if="longContextDisabled" class="plaza-detail-note">{{ t('modelPlaza.detail.longContextDisabledNote') }}</p>
    <p v-for="([effort, multiplier]) in reasoningMultipliers" :key="effort" class="plaza-detail-note" :data-reasoning-effort="effort">
      {{ t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier }) }}
    </p>
    <p v-if="peakWindow" class="plaza-detail-note">
      {{ t('modelPlaza.detail.peakNote', { window: peakWindow, multiplier: offer.group.peak_rate_multiplier }) }}
    </p>
    <section v-for="block in blocks" :key="block.key" class="plaza-price-block">
      <h4>{{ block.title }} <span class="plaza-price-unit">{{ block.unit }}</span></h4>
      <p v-if="block.note" class="plaza-detail-note">{{ block.note }}</p>
      <div v-for="(tier, index) in block.tiers" :key="index" class="plaza-price-tier">
        <p v-if="tier.label" class="plaza-tier-label">{{ tier.label }}</p>
        <template v-if="block.key === 'standard' && tierReasoningMultipliers">
          <p v-for="([effort, multiplier]) in validReasoningMultipliers(tierReasoningMultipliers[tier.label])" :key="effort" class="plaza-detail-note" :data-reasoning-effort="effort">
            {{ t('modelPlaza.table.reasoningMultiplierHint', { effort, multiplier }) }}
          </p>
          <p v-if="!validReasoningMultipliers(tierReasoningMultipliers[tier.label]).length" class="plaza-detail-note" data-reasoning-default>
            {{ t('modelPlaza.table.reasoningMultiplierDefaultHint') }}
          </p>
        </template>
        <dl class="plaza-price-values">
          <div v-for="field in priceFields(tier, block.token)" :key="field.key">
            <dt>{{ t(field.label) }}</dt>
            <dd>{{ formatScaled(field.value == null ? null : field.value * block.rate, block.token ? 1_000_000 : 1, 2) }}</dd>
          </div>
        </dl>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO, REASONING_EFFORT_LEVELS } from '@/constants/channel'
import { formatScaled } from '@/utils/pricing'
import { formatPeakRateWindow, hasPeakRate, serverTimezoneLabel } from '@/utils/peak-rate'
import { isTokenModel, paidTiers, officialTiers, priceFields, type ModelOffer, type PriceTier } from './modelCards'

const props = defineProps<{ offer: ModelOffer }>()
const { t } = useI18n()
const appStore = useAppStore()
const token = computed(() => isTokenModel(props.offer.model))
const tierReasoningMultipliers = computed(() => props.offer.model.reasoning_effort_multipliers_by_tier)
const reasoningMultipliers = computed(() => tierReasoningMultipliers.value ? [] : validReasoningMultipliers(props.offer.model.pricing?.reasoning_effort_multipliers))
function validReasoningMultipliers(multipliers?: Record<string, number> | null): [string, number][] {
  return REASONING_EFFORT_LEVELS.flatMap(effort => {
    const multiplier = multipliers?.[effort]
    return typeof multiplier === 'number' && Number.isFinite(multiplier) && multiplier > 0
      ? [[effort, multiplier] as [string, number]] : []
  })
}
const peakWindow = computed(() => hasPeakRate(props.offer.group)
  ? formatPeakRateWindow(props.offer.group, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)) : '')
const longContextDisabled = computed(() => props.offer.group.long_context_pricing_enabled === false &&
  (props.offer.model.official_pricing?.intervals?.length ?? 0) > 1)

interface PriceBlock {
  key: string
  title: string
  unit: string
  note?: string
  token: boolean
  rate: number
  tiers: PriceTier[]
}

const blocks = computed<PriceBlock[]>(() => {
  const { model, rate } = props.offer
  const tiers = paidTiers(model)
  const unit = token.value ? t('modelPlaza.table.unitPerMillion') : t(model.pricing?.billing_mode === BILLING_MODE_IMAGE
    ? 'modelPlaza.table.perUnitImage' : model.pricing?.billing_mode === BILLING_MODE_VIDEO ? 'modelPlaza.table.perUnitSecond' : 'modelPlaza.table.perUnitRequest')
  const result: PriceBlock[] = tiers.length ? [{ key: 'standard', title: t('modelPlaza.cards.standardPrice'), unit, token: token.value, rate, tiers }] : []
  // Model time pricing applies to token billing; keep group peak pricing separately disclosed.
  if (token.value) for (const [index, period] of (model.time_pricing?.periods ?? []).entries()) {
    let note = t(model.time_pricing?.weekdays_only ? 'modelPlaza.table.timePricingRowHintWeekdays' : 'modelPlaza.table.timePricingRowHint', {
      timezone: model.time_pricing?.timezone
    })
    if (peakWindow.value) note += t('modelPlaza.table.timePricingRowHintPeak', { window: peakWindow.value, multiplier: props.offer.group.peak_rate_multiplier })
    result.push({
      key: `period-${index}`, title: `${period.start_time}–${period.end_time} · ${Number((rate * period.multiplier).toPrecision(10))}x`,
      unit, note, token: true, rate: rate * period.multiplier, tiers
    })
  }
  const official = officialTiers(model)
  if (official.length) result.push({ key: 'official', title: t('modelPlaza.table.officialPrice'), unit: t('modelPlaza.table.unitPerMillion'), token: true, rate: 1, tiers: official })
  return result
})
</script>

<style scoped>
.plaza-offer-details { padding-top: 12px; }
.plaza-detail-note { margin: 0 0 10px; font-size: 12px; line-height: 1.6; color: var(--plaza-muted); overflow-wrap: anywhere; }
.plaza-price-block + .plaza-price-block { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--plaza-line); }
.plaza-price-block h4 { display: flex; flex-wrap: wrap; gap: 5px 10px; font-size: 13px; font-weight: 650; }
.plaza-price-unit { color: var(--plaza-muted); font-size: 12px; font-weight: 400; }
.plaza-price-tier { margin-top: 10px; }
.plaza-tier-label { margin-bottom: 6px; font-size: 12px; font-weight: 600; }
.plaza-price-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; }
.plaza-price-values dt { font-size: 12px; color: var(--plaza-muted); }
.plaza-price-values dd { margin-top: 2px; font-size: 13px; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
</style>
