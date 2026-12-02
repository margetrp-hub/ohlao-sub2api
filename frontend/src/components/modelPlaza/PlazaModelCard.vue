<template>
  <article class="plaza-model-card" :data-model-name="card.name" :class="{ 'plaza-model-compact': compact, 'plaza-model-selected': selected }">
    <header class="plaza-model-header">
      <PearlBrandMark v-if="compact" class="plaza-model-insignia" aria-hidden="true" />
      <span v-if="compact && sequence != null" class="plaza-model-sequence" aria-hidden="true">{{ String(sequence).padStart(2, '0') }}</span>
      <div class="plaza-model-platforms">
        <span v-for="platform in card.platforms" :key="platform"><PlatformIcon :platform="platform as GroupPlatform" size="sm" />{{ platformLabel(platform) }}</span>
      </div>
      <h2><button v-if="addToComparison" type="button" class="plaza-model-detail-link" :aria-label="`${card.name} · ${t('modelPlaza.cards.details')}`" @click="$emit('inspect', $event)">{{ card.name }}</button><template v-else>{{ card.name }}</template></h2>
      <span class="plaza-model-count">{{ t('modelPlaza.cards.groupCount', { count: groupCount }) }}</span>
    </header>

    <div v-if="compact" class="plaza-model-preview">
      <p class="plaza-preview-label">{{ t(hideRateNote ? 'modelPlaza.table.rate' : 'modelJourney.rateRange') }}</p>
      <p class="plaza-preview-rate">{{ card.offers[0]?.rate }}x<span v-if="card.offers[card.offers.length - 1]?.rate !== card.offers[0]?.rate"> – {{ card.offers[card.offers.length - 1]?.rate }}x</span></p>
      <div v-if="card.offers[0] && paidTiers(card.offers[0].model).length" class="plaza-preview-pricing">
        <p>{{ card.offers[0].group.name }} · {{ billingLabel(card.offers[0]) }}</p>
        <dl class="plaza-offer-prices">
          <div v-for="field in priceFields(paidTiers(card.offers[0].model)[0], isTokenModel(card.offers[0].model), true)" :key="field.key"><dt>{{ t(field.label) }}</dt><dd>{{ formatScaled(field.value == null ? null : field.value * card.offers[0].rate, isTokenModel(card.offers[0].model) ? 1_000_000 : 1, 2) }}</dd></div>
        </dl>
        <p>{{ priceUnit(card.offers[0]) }}<span v-if="paidTiers(card.offers[0].model)[0].label"> · {{ t('modelPlaza.cards.baseTier') }} {{ paidTiers(card.offers[0].model)[0].label }}</span></p>
      </div>
      <p v-if="!hideRateNote" class="plaza-preview-note">{{ t('modelJourney.rateNote') }}</p>
      <OhlAction type="button" variant="secondary" class="plaza-compare-button" :aria-expanded="addToComparison ? undefined : selected" :aria-pressed="addToComparison ? selected : undefined" :aria-controls="detailId" @click="$emit('select', $event)">{{ addToComparison && selected ? '已加入比价' : t('modelJourney.compare') }} <span aria-hidden="true">{{ addToComparison ? selected ? '✓' : '+' : '↗' }}</span></OhlAction>
      <button v-if="addToComparison" type="button" class="plaza-preview-details" @click="$emit('inspect', $event)">{{ t('modelPlaza.cards.details') }}</button>
    </div>
    <div v-else class="plaza-model-offers">
      <section v-for="offer in visibleOffers" :key="offer.key" class="plaza-model-offer" :data-group-id="offer.group.id">
        <div class="plaza-offer-heading">
          <h3>{{ offer.group.name }}</h3>
          <span class="plaza-offer-rate" :title="t(hasIndependentImageRate(offer.group, offer.model) ? 'modelPlaza.cards.imageRate' : hasIndependentVideoRate(offer.group, offer.model) ? 'modelPlaza.cards.videoRate' : 'modelPlaza.table.rate')">{{ offer.rate }}x</span>
        </div>
        <div class="plaza-offer-meta">
          <span v-if="card.platforms.length > 1">{{ platformLabel(offer.model.platform || offer.group.platform) }}</span>
          <span>{{ billingLabel(offer) }}</span>
          <span v-if="offer.group.subscription_type === 'subscription'">{{ t('modelPlaza.badges.subscription') }}</span>
          <span v-if="offer.group.is_exclusive">{{ t('modelPlaza.badges.exclusive') }}</span>
          <span v-if="hasIndependentImageRate(offer.group, offer.model)">{{ t('modelPlaza.cards.imageRate') }}</span>
          <span v-else-if="hasIndependentVideoRate(offer.group, offer.model)">{{ t('modelPlaza.cards.videoRate') }}</span>
          <span v-else-if="offer.group.user_rate_multiplier != null && offer.group.user_rate_multiplier !== offer.group.rate_multiplier">{{ t('modelPlaza.cards.customRate') }}</span>
          <span v-if="offer.group.platform !== offer.model.platform && offer.model.platform">{{ t('modelPlaza.cards.channelPlatform') }} · {{ platformLabel(offer.group.platform) }}</span>
        </div>
        <template v-if="paidTiers(offer.model).length">
          <div class="plaza-offer-price-caption">
            {{ t('modelPlaza.cards.standardPrice') }}<span v-if="paidTiers(offer.model)[0].label"> · {{ t('modelPlaza.cards.baseTier') }} {{ paidTiers(offer.model)[0].label }}</span>
          </div>
          <dl class="plaza-offer-prices">
            <div v-for="field in priceFields(paidTiers(offer.model)[0], isTokenModel(offer.model), true)" :key="field.key">
              <dt>{{ t(field.label) }}</dt>
              <dd>{{ formatScaled(field.value == null ? null : field.value * offer.rate, isTokenModel(offer.model) ? 1_000_000 : 1, 2) }}</dd>
            </div>
            <span class="plaza-offer-unit">{{ priceUnit(offer) }}</span>
          </dl>
        </template>
        <p v-else class="plaza-no-pricing">{{ t('modelPlaza.detail.noPricing') }}</p>
        <OhlAction v-if="connectable" type="button" class="plaza-connect-button" @click="$emit('connect', offer)">{{ t('modelJourney.connectOffer', { group: offer.group.name }) }} <span aria-hidden="true">→</span></OhlAction>
        <details class="plaza-offer-disclosure" @toggle="toggleDetails(offer.key, $event)">
          <summary :aria-label="`${offer.group.name} · ${t('modelPlaza.cards.details')}`">{{ t('modelPlaza.cards.details') }}<Icon name="chevronDown" size="xs" /></summary>
          <PlazaOfferDetails v-if="openedDetails.has(offer.key)" :offer="offer" />
        </details>
      </section>
    </div>
    <button v-if="!compact && card.offers.length > 4" type="button" class="plaza-more-groups" :aria-expanded="showAll" @click="showAll = !showAll">
      {{ showAll ? t('modelPlaza.cards.fewerGroups') : t('modelPlaza.cards.moreGroups', { count: card.offers.length - 4 }) }}
      <Icon :name="showAll ? 'chevronUp' : 'chevronDown'" size="sm" />
    </button>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import Icon from '@/components/icons/Icon.vue'
import OhlAction from '@/components/theme/OhlAction.vue'
import PearlBrandMark from '@/ui/pearl/components/brand/PearlBrandMark.vue'
import type { GroupPlatform } from '@/types'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO } from '@/constants/channel'
import { platformLabel } from '@/utils/platformColors'
import { formatScaled } from '@/utils/pricing'
import PlazaOfferDetails from './PlazaOfferDetails.vue'
import { isTokenModel, hasIndependentImageRate, hasIndependentVideoRate, paidTiers, priceFields, type ModelCard, type ModelOffer } from './modelCards'

const props = defineProps<{ card: ModelCard; compact?: boolean; hideRateNote?: boolean; sequence?: number; selected?: boolean; detailId?: string; connectable?: boolean; addToComparison?: boolean }>()
defineEmits<{ select: [event: MouseEvent]; connect: [offer: ModelOffer]; inspect: [event: MouseEvent] }>()
const { t } = useI18n()
const showAll = ref(false)
const groupCount = computed(() => new Set(props.card.offers.map((offer) => offer.group.id)).size)
const openedDetails = ref(new Set<string>())
const visibleOffers = computed(() => showAll.value ? props.card.offers : props.card.offers.slice(0, 4))
function toggleDetails(key: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) openedDetails.value.add(key)
  else openedDetails.value.delete(key)
}
function billingLabel(offer: ModelOffer) {
  return t(isTokenModel(offer.model) ? 'modelPlaza.cards.tokenBilling' : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE ? 'modelPlaza.table.perImage' : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO ? 'modelPlaza.table.perSecond' : 'modelPlaza.table.perRequest')
}
function priceUnit(offer: ModelOffer) {
  return t(isTokenModel(offer.model) ? 'modelPlaza.table.unitPerMillion' : offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE ? 'modelPlaza.table.perUnitImage' : offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO ? 'modelPlaza.table.perUnitSecond' : 'modelPlaza.table.perUnitRequest')
}
</script>

<style scoped>
.plaza-model-card {
  --plaza-surface: var(--theme-surface, #fff);
  --plaza-soft: var(--theme-surface-soft, #f8fafc);
  --plaza-text: var(--theme-text, #111827);
  --plaza-muted: var(--theme-text-secondary, #64748b);
  --plaza-line: var(--theme-border, #e2e8f0);
  --plaza-accent: var(--theme-accent, #0f766e);
  min-width: 0; align-self: start; overflow: hidden;
  border: 1px solid var(--plaza-line); border-radius: var(--theme-radius-panel, 18px);
  background: var(--plaza-surface); color: var(--plaza-text);
}
.dark .plaza-model-card {
  --plaza-surface: var(--theme-surface, #1e293b); --plaza-soft: var(--theme-surface-soft, #253347);
  --plaza-text: var(--theme-text, #f1f5f9); --plaza-muted: var(--theme-text-secondary, #b6c2d3);
  --plaza-line: var(--theme-border, #3b485b); --plaza-accent: var(--theme-accent, #5eead4);
}
.plaza-model-header { padding: 18px 18px 16px; border-bottom: 1px solid var(--plaza-line); background: var(--plaza-soft); }
.plaza-model-sequence { display: block; margin-bottom: 16px; color: var(--plaza-accent); font: 12px ui-monospace, monospace; letter-spacing: .12em; }
.plaza-model-platforms { display: flex; flex-wrap: wrap; gap: 8px; color: var(--plaza-muted); font-size: 12px; }
.plaza-model-platforms span { display: inline-flex; align-items: center; gap: 5px; }
.plaza-model-header h2 { margin: 10px 0 6px; font-size: 18px; line-height: 1.35; font-weight: 700; letter-spacing: -.02em; overflow-wrap: anywhere; }
.plaza-model-count { color: var(--plaza-muted); font-size: 12px; }
.plaza-model-offer { padding: 15px 18px 0; }
.plaza-model-offer + .plaza-model-offer { border-top: 1px solid var(--plaza-line); }
.plaza-offer-heading { display: flex; align-items: start; justify-content: space-between; gap: 12px; }
.plaza-offer-heading h3 { font-size: 14px; font-weight: 650; overflow-wrap: anywhere; }
.plaza-offer-rate { flex-shrink: 0; color: var(--plaza-accent); font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums; }
.plaza-offer-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; margin-top: 6px; color: var(--plaza-muted); font-size: 12px; }
.plaza-offer-price-caption { margin-top: 12px; font-size: 12px; color: var(--plaza-muted); }
.plaza-offer-prices { display: flex; flex-wrap: wrap; align-items: end; gap: 8px 22px; margin-top: 5px; }
.plaza-offer-prices dt { font-size: 12px; color: var(--plaza-muted); }
.plaza-offer-prices dd { font-size: 16px; line-height: 1.7; font-weight: 650; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.plaza-offer-unit { margin-bottom: 4px; color: var(--plaza-muted); font-size: 12px; }
.plaza-no-pricing { margin-top: 12px; color: var(--plaza-muted); font-size: 13px; }
.plaza-offer-disclosure { padding-bottom: 4px; }
.plaza-offer-disclosure summary { display: flex; align-items: center; justify-content: space-between; min-height: 42px; gap: 10px; cursor: pointer; font-size: 12px; color: var(--plaza-muted); list-style: none; }
.plaza-offer-disclosure summary::-webkit-details-marker { display: none; }
.plaza-offer-disclosure[open] summary { color: var(--plaza-accent); }
.plaza-offer-disclosure[open] summary :deep(svg) { transform: rotate(180deg); }
.plaza-offer-disclosure[open] { padding-bottom: 16px; }
.plaza-offer-disclosure summary:focus-visible, .plaza-more-groups:focus-visible { outline: 2px solid var(--plaza-accent); outline-offset: -2px; border-radius: 4px; }
.plaza-more-groups { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; width: 100%; padding: 10px 18px; border-top: 1px solid var(--plaza-line); color: var(--plaza-accent); background: var(--plaza-soft); font-size: 13px; }
@media (hover: hover) and (pointer: fine) { .plaza-offer-disclosure summary:hover, .plaza-more-groups:hover { color: var(--plaza-text); } }
@media (max-width: 380px) { .plaza-model-header { padding: 16px 14px; } .plaza-model-offer { padding: 14px 14px 0; } }
.plaza-model-preview { padding: 16px 18px 18px; }
.plaza-preview-label, .plaza-preview-note { color: var(--plaza-muted); font-size: 12px; }
.plaza-preview-rate { margin: 5px 0; font-family: ui-monospace, monospace; font-size: 25px; font-weight: 700; letter-spacing: -.05em; }
.plaza-preview-pricing { margin: 12px 0; font-size: 12px; color: var(--plaza-muted); }
.plaza-preview-pricing dd { color: var(--plaza-text); }
.plaza-preview-note { min-height: 36px; line-height: 1.5; }
.plaza-model-selected { border-color: var(--plaza-accent); box-shadow: inset 0 0 0 1px var(--plaza-accent); }
.plaza-compare-button, .plaza-connect-button { justify-content: space-between; width: 100%; margin-top: 12px; text-align: left; }
.plaza-model-detail-link{display:block;max-width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer}.plaza-preview-details{display:block;padding:9px 0 0;border:0;background:none;color:var(--plaza-muted);font-size:12px;cursor:pointer}.plaza-model-detail-link:hover,.plaza-preview-details:hover{color:var(--plaza-accent)}.plaza-model-detail-link:focus-visible,.plaza-preview-details:focus-visible{outline:2px solid var(--plaza-accent);outline-offset:3px;border-radius:3px}
</style>
