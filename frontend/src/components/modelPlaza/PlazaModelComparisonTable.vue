<template>
  <div
    class="plaza-compare-table-wrap"
    role="region"
    tabindex="0"
    :aria-label="t('modelPlaza.title')"
  >
    <table class="plaza-compare-table">
      <caption class="sr-only">{{ t('modelPlaza.title') }} — 官方价对比折后实付价</caption>
      <thead>
        <tr>
          <th scope="col" class="col-model">{{ t('modelPlaza.table.model') }}</th>
          <th scope="col" class="col-group">分组 · 折扣倍率</th>
          <th scope="col" class="col-official">
            <span class="th-main">{{ t('modelPlaza.table.officialPrice') }}</span>
            <span class="th-sub">官方基准 · 输入 / 输出</span>
          </th>
          <th scope="col" class="col-paid">
            <span class="th-main">{{ t('modelPlaza.table.paidPrice') }}</span>
            <span class="th-sub">折后实付 · 输入 / 输出</span>
          </th>
          <th scope="col" class="col-actions">操作</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="card in cards" :key="card.name">
          <!-- Primary row (best/lowest-rate offer for this model) -->
          <tr
            class="plaza-model-card plaza-compare-row"
            :class="{
              'is-selected': isCardSelected(card),
              'is-expanded': isExpanded(card.name),
            }"
            :data-model-name="card.name"
          >
            <th scope="row" class="cell-model">
              <div class="model-name-row">
                <button
                  type="button"
                  class="plaza-model-detail-link model-name-btn"
                  :aria-label="`${card.name} · ${t('modelPlaza.cards.details')}`"
                  @click="$emit('inspect', card, $event)"
                >
                  {{ card.name }}
                </button>
                <button
                  type="button"
                  class="copy-id-btn"
                  :title="t('modelPlaza.table.copyModelId', { model: card.name })"
                  :aria-label="t('modelPlaza.table.copyModelId', { model: card.name })"
                  @click.stop="copyModelName(card.name)"
                >
                  <Check v-if="copiedName === card.name" :size="13" />
                  <Copy v-else :size="13" />
                </button>
              </div>
              <div class="model-meta-row">
                <span
                  v-for="platform in card.platforms"
                  :key="platform"
                  class="model-platform-chip"
                >
                  <PlatformIcon :platform="platform as GroupPlatform" size="xs" />
                  {{ platformLabel(platform) }}
                </span>
                <span v-if="primaryOffer(card) && !isTokenModel(primaryOffer(card)! .model)" class="model-meta-pill">
                  {{ billingLabel(primaryOffer(card)!) }}
                </span>
                <span v-if="primaryOffer(card) && baseTierLabel(primaryOffer(card)!)" class="model-meta-pill">
                  {{ baseTierLabel(primaryOffer(card)!) }}
                </span>
                <span v-if="primaryOffer(card) && paidTiers(primaryOffer(card)!.model).length > 1" class="model-meta-pill">
                  {{ paidTiers(primaryOffer(card)!.model).length }} 档阶梯
                </span>
              </div>
            </th>

            <td class="cell-group" data-label="分组 · 倍率">
              <div v-if="primaryOffer(card)" class="group-cell-stack">
                <div class="group-line">
                  <span class="group-name">{{ primaryOffer(card)!.group.name }}</span>
                  <span class="rate-badge" :class="rateToneClass(primaryOffer(card)!.rate)">
                    <template v-if="hasCustomUserRate(primaryOffer(card)!)">
                      <s class="rate-orig">{{ primaryOffer(card)!.group.rate_multiplier }}x</s>
                    </template>
                    {{ primaryOffer(card)!.rate }}x
                  </span>
                </div>
                <button
                  v-if="card.offers.length > 1"
                  type="button"
                  class="expand-groups-btn"
                  :aria-expanded="isExpanded(card.name)"
                  @click="toggleExpand(card.name)"
                >
                  <span>
                    {{
                      isExpanded(card.name)
                        ? `收起其余 ${card.offers.length - 1} 档分组`
                        : `共 ${card.offers.length} 档 (${rateSpan(card)})`
                    }}
                  </span>
                  <ChevronDown :size="13" :class="{ 'is-rotated': isExpanded(card.name) }" />
                </button>
              </div>
            </td>

            <td class="cell-official" data-label="官方基准价">
              <template v-if="primaryOffer(card)">
                <div v-if="isTokenModel(primaryOffer(card)!.model)" class="price-stack is-official">
                  <template v-if="referencePrices(primaryOffer(card)!).hasAny">
                    <div class="price-pair">
                      <span class="price-kv">
                        <small>入</small>
                        <component :is="isDiscounted(primaryOffer(card)!) ? 's' : 'span'">
                          {{ formatPerMillion(referencePrices(primaryOffer(card)!).input) }}
                        </component>
                      </span>
                      <span class="price-sep">/</span>
                      <span class="price-kv">
                        <small>出</small>
                        <component :is="isDiscounted(primaryOffer(card)!) ? 's' : 'span'">
                          {{ formatPerMillion(referencePrices(primaryOffer(card)!).output) }}
                        </component>
                      </span>
                    </div>
                    <div class="price-subline">
                      <span v-if="referencePrices(primaryOffer(card)!).cacheRead != null">
                        缓存读 {{ formatPerMillion(referencePrices(primaryOffer(card)!).cacheRead) }}
                      </span>
                      <span v-else-if="referencePrices(primaryOffer(card)!).isFallbackBase">渠道 1x 基准</span>
                      <span v-else>{{ t('modelPlaza.table.unitPerMillion') }}</span>
                    </div>
                  </template>
                  <span v-else class="price-empty">-</span>
                </div>
                <div v-else class="price-stack is-official">
                  <template v-if="primaryRequestPrice(primaryOffer(card)!) != null">
                    <div class="price-pair">
                      <component :is="isDiscounted(primaryOffer(card)!) ? 's' : 'span'">
                        {{ formatUnit(primaryRequestPrice(primaryOffer(card)!)) }}
                      </component>
                      <span class="price-unit-inline">{{ priceUnit(primaryOffer(card)!) }}</span>
                    </div>
                    <div class="price-subline">基准 1x</div>
                  </template>
                  <span v-else class="price-empty">-</span>
                </div>
              </template>
            </td>

            <td class="cell-paid" data-label="折后实付价">
              <template v-if="primaryOffer(card)">
                <div v-if="isTokenModel(primaryOffer(card)!.model)" class="price-stack is-paid">
                  <template v-if="paidPrices(primaryOffer(card)!).hasAny">
                    <div class="price-pair">
                      <span class="price-kv">
                        <small>入</small>
                        <strong>{{ formatPerMillion(paidPrices(primaryOffer(card)!).input) }}</strong>
                      </span>
                      <span class="price-sep">/</span>
                      <span class="price-kv">
                        <small>出</small>
                        <strong>{{ formatPerMillion(paidPrices(primaryOffer(card)!).output) }}</strong>
                      </span>
                      <span v-if="savingsBadge(primaryOffer(card)!)" class="savings-pill" :class="savingsBadge(primaryOffer(card)!)!.tone">
                        {{ savingsBadge(primaryOffer(card)!)!.text }}
                      </span>
                    </div>
                    <div class="price-subline">
                      <span v-if="paidPrices(primaryOffer(card)!).cacheRead != null">
                        缓存读 <b>{{ formatPerMillion(paidPrices(primaryOffer(card)!).cacheRead) }}</b>
                      </span>
                      <span v-else>{{ t('modelPlaza.table.unitPerMillion') }}</span>
                    </div>
                  </template>
                  <span v-else class="price-empty">{{ t('modelPlaza.detail.noPricing') }}</span>
                </div>
                <div v-else class="price-stack is-paid">
                  <template v-if="primaryRequestPrice(primaryOffer(card)!) != null">
                    <div class="price-pair">
                      <strong>{{ formatUnit(primaryRequestPrice(primaryOffer(card)!)! * primaryOffer(card)!.rate) }}</strong>
                      <span class="price-unit-inline">{{ priceUnit(primaryOffer(card)!) }}</span>
                      <span v-if="savingsBadge(primaryOffer(card)!)" class="savings-pill" :class="savingsBadge(primaryOffer(card)!)!.tone">
                        {{ savingsBadge(primaryOffer(card)!)!.text }}
                      </span>
                    </div>
                  </template>
                  <span v-else class="price-empty">{{ t('modelPlaza.detail.noPricing') }}</span>
                </div>
              </template>
            </td>

            <td class="cell-actions" data-label="操作">
              <div class="row-actions">
                <button
                  type="button"
                  class="plaza-compare-button row-action-btn"
                  :class="{ 'is-active': isCardSelected(card) }"
                  :aria-expanded="externalComparison ? undefined : isCardSelected(card)"
                  :aria-pressed="externalComparison ? isCardSelected(card) : undefined"
                  :aria-controls="detailId"
                  @click="$emit('select', card, $event)"
                >
                  <span>{{ externalComparison && isCardSelected(card) ? '已比价' : '比价' }}</span>
                  <span aria-hidden="true">{{ externalComparison ? (isCardSelected(card) ? '✓' : '+') : '↗' }}</span>
                </button>
                <button
                  type="button"
                  class="row-action-btn is-subtle"
                  @click="$emit('inspect', card, $event)"
                >
                  {{ t('modelPlaza.cards.details') }}
                </button>
                <button
                  v-if="primaryOffer(card)"
                  type="button"
                  class="row-action-btn is-connect"
                  @click="$emit('connect', primaryOffer(card)!)"
                >
                  接入 <ArrowRight :size="12" />
                </button>
              </div>
            </td>
          </tr>

          <!-- Expanded additional group offers for multi-group models -->
          <template v-if="card.offers.length > 1 && isExpanded(card.name)">
            <tr
              v-for="offer in card.offers.slice(1)"
              :key="offer.key"
              class="plaza-compare-subrow"
              :data-group-id="offer.group.id"
            >
              <th scope="row" class="cell-model is-sub">
                <span class="subrow-branch" aria-hidden="true">└</span>
                <span class="subrow-caption">可选分组档位</span>
                <span v-if="offer.group.subscription_type === 'subscription'" class="model-meta-pill">
                  {{ t('modelPlaza.badges.subscription') }}
                </span>
                <span v-if="offer.group.is_exclusive" class="model-meta-pill">
                  {{ t('modelPlaza.badges.exclusive') }}
                </span>
              </th>

              <td class="cell-group" data-label="分组 · 倍率">
                <div class="group-line">
                  <span class="group-name">{{ offer.group.name }}</span>
                  <span class="rate-badge" :class="rateToneClass(offer.rate)">
                    <template v-if="hasCustomUserRate(offer)">
                      <s class="rate-orig">{{ offer.group.rate_multiplier }}x</s>
                    </template>
                    {{ offer.rate }}x
                  </span>
                </div>
              </td>

              <td class="cell-official" data-label="官方基准价">
                <div v-if="isTokenModel(offer.model)" class="price-stack is-official">
                  <template v-if="referencePrices(offer).hasAny">
                    <div class="price-pair">
                      <span class="price-kv">
                        <small>入</small>
                        <component :is="isDiscounted(offer) ? 's' : 'span'">
                          {{ formatPerMillion(referencePrices(offer).input) }}
                        </component>
                      </span>
                      <span class="price-sep">/</span>
                      <span class="price-kv">
                        <small>出</small>
                        <component :is="isDiscounted(offer) ? 's' : 'span'">
                          {{ formatPerMillion(referencePrices(offer).output) }}
                        </component>
                      </span>
                    </div>
                  </template>
                  <span v-else class="price-empty">-</span>
                </div>
                <div v-else class="price-stack is-official">
                  <template v-if="primaryRequestPrice(offer) != null">
                    <component :is="isDiscounted(offer) ? 's' : 'span'">
                      {{ formatUnit(primaryRequestPrice(offer)) }}
                    </component>
                    <span class="price-unit-inline">{{ priceUnit(offer) }}</span>
                  </template>
                  <span v-else class="price-empty">-</span>
                </div>
              </td>

              <td class="cell-paid" data-label="折后实付价">
                <div v-if="isTokenModel(offer.model)" class="price-stack is-paid">
                  <template v-if="paidPrices(offer).hasAny">
                    <div class="price-pair">
                      <span class="price-kv">
                        <small>入</small>
                        <strong>{{ formatPerMillion(paidPrices(offer).input) }}</strong>
                      </span>
                      <span class="price-sep">/</span>
                      <span class="price-kv">
                        <small>出</small>
                        <strong>{{ formatPerMillion(paidPrices(offer).output) }}</strong>
                      </span>
                      <span v-if="savingsBadge(offer)" class="savings-pill" :class="savingsBadge(offer)!.tone">
                        {{ savingsBadge(offer)!.text }}
                      </span>
                    </div>
                    <div v-if="paidPrices(offer).cacheRead != null" class="price-subline">
                      缓存读 <b>{{ formatPerMillion(paidPrices(offer).cacheRead) }}</b>
                    </div>
                  </template>
                  <span v-else class="price-empty">{{ t('modelPlaza.detail.noPricing') }}</span>
                </div>
                <div v-else class="price-stack is-paid">
                  <template v-if="primaryRequestPrice(offer) != null">
                    <div class="price-pair">
                      <strong>{{ formatUnit(primaryRequestPrice(offer)! * offer.rate) }}</strong>
                      <span class="price-unit-inline">{{ priceUnit(offer) }}</span>
                      <span v-if="savingsBadge(offer)" class="savings-pill" :class="savingsBadge(offer)!.tone">
                        {{ savingsBadge(offer)!.text }}
                      </span>
                    </div>
                  </template>
                  <span v-else class="price-empty">{{ t('modelPlaza.detail.noPricing') }}</span>
                </div>
              </td>

              <td class="cell-actions" data-label="操作">
                <div class="row-actions">
                  <button
                    type="button"
                    class="row-action-btn is-connect"
                    @click="$emit('connect', offer)"
                  >
                    接入此分组 <ArrowRight :size="12" />
                  </button>
                </div>
              </td>
            </tr>
          </template>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, Check, ChevronDown, Copy } from '@lucide/vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import type { GroupPlatform } from '@/types'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO } from '@/constants/channel'
import { platformLabel } from '@/utils/platformColors'
import { formatScaled } from '@/utils/pricing'
import { useClipboard } from '@/composables/useClipboard'
import {
  isTokenModel,
  officialTiers,
  paidTiers,
  type ModelCard,
  type ModelOffer,
} from './modelCards'

const props = defineProps<{
  cards: ModelCard[]
  externalComparison?: boolean
  comparisonKeys?: string[]
  selectedName?: string | null
  detailId?: string
  expandAll?: boolean
}>()

defineEmits<{
  select: [card: ModelCard, event: MouseEvent]
  inspect: [card: ModelCard, event: MouseEvent]
  connect: [offer: ModelOffer]
}>()

const { t } = useI18n()
const { copyToClipboard } = useClipboard()
const copiedName = ref('')
const expandedModels = ref(new Set<string>())

function primaryOffer(card: ModelCard): ModelOffer | undefined {
  return card.offers[0]
}

function isExpanded(name: string): boolean {
  return Boolean(props.expandAll) || expandedModels.value.has(name)
}

function toggleExpand(name: string) {
  const next = new Set(expandedModels.value)
  if (next.has(name)) next.delete(name)
  else next.add(name)
  expandedModels.value = next
}

function isCardSelected(card: ModelCard): boolean {
  if (props.externalComparison) {
    const keys = props.comparisonKeys ?? []
    return card.offers.length > 0 && card.offers.every((offer) => keys.includes(offer.key))
  }
  return props.selectedName === card.name
}

async function copyModelName(name: string) {
  await copyToClipboard(name)
  copiedName.value = name
  window.setTimeout(() => {
    if (copiedName.value === name) copiedName.value = ''
  }, 1600)
}

function billingLabel(offer: ModelOffer): string {
  if (isTokenModel(offer.model)) return t('modelPlaza.cards.tokenBilling')
  if (offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE) return t('modelPlaza.table.perImage')
  if (offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perSecond')
  return t('modelPlaza.table.perRequest')
}

function priceUnit(offer: ModelOffer): string {
  if (isTokenModel(offer.model)) return t('modelPlaza.table.unitPerMillion')
  if (offer.model.pricing?.billing_mode === BILLING_MODE_IMAGE) return t('modelPlaza.table.perUnitImage')
  if (offer.model.pricing?.billing_mode === BILLING_MODE_VIDEO) return t('modelPlaza.table.perUnitSecond')
  return t('modelPlaza.table.perUnitRequest')
}

function baseTierLabel(offer: ModelOffer): string {
  return paidTiers(offer.model)[0]?.label || ''
}

function rateSpan(card: ModelCard): string {
  const first = card.offers[0]?.rate
  const last = card.offers[card.offers.length - 1]?.rate
  if (first == null) return ''
  return last != null && last !== first ? `${first}x – ${last}x` : `${first}x`
}

function hasCustomUserRate(offer: ModelOffer): boolean {
  return (
    offer.group.user_rate_multiplier != null &&
    Math.abs(offer.group.user_rate_multiplier - offer.group.rate_multiplier) > 1e-9
  )
}

function referencePrices(offer: ModelOffer): {
  input: number | null
  output: number | null
  cacheRead: number | null
  hasAny: boolean
  isFallbackBase: boolean
} {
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

function paidPrices(offer: ModelOffer): {
  input: number | null
  output: number | null
  cacheRead: number | null
  hasAny: boolean
} {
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
  const p = paidTiers(offer.model)[0]?.prices.per_request_price
  return p == null ? null : p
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
  const ratio = effectiveRatio(offer)
  return ratio != null && ratio < 0.995
}

function savingsBadge(offer: ModelOffer): { text: string; tone: 'is-save' | 'is-even' | 'is-premium' } | null {
  const ratio = effectiveRatio(offer)
  if (ratio == null) return null
  if (ratio < 0.995) {
    const pct = Math.max(1, Math.round((1 - ratio) * 100))
    return { text: `省 ${pct}%`, tone: 'is-save' }
  }
  if (ratio <= 1.005) {
    return { text: '官方同价', tone: 'is-even' }
  }
  return { text: `${offer.rate}x`, tone: 'is-premium' }
}

function rateToneClass(rate: number): string {
  if (rate < 0.995) return 'is-discount'
  if (rate > 1.005) return 'is-premium'
  return 'is-par'
}

function formatPerMillion(value: number | null): string {
  if (value == null) return '-'
  return formatScaled(value, 1_000_000, 2)
}

function formatUnit(value: number | null): string {
  if (value == null) return '-'
  return formatScaled(value, 1, 2)
}
</script>

<style scoped>
.plaza-compare-table-wrap {
  --pt-surface: var(--theme-surface, #ffffff);
  --pt-soft: var(--theme-surface-soft, #f8fafc);
  --pt-text: var(--theme-text, #111827);
  --pt-muted: var(--theme-text-secondary, #64748b);
  --pt-line: var(--theme-border, #e2e8f0);
  --pt-accent: var(--theme-accent, #0b66e4);

  container-type: inline-size;
  overflow-x: auto;
  max-inline-size: 100%;
  border: 1px solid var(--pt-line);
  border-radius: var(--theme-radius-panel, 14px);
  background: var(--pt-surface);
  color: var(--pt-text);
}

.plaza-compare-table-wrap:focus-visible {
  outline: 2px solid var(--pt-accent);
  outline-offset: 2px;
}

.plaza-compare-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.plaza-compare-table thead th {
  position: sticky;
  inset-block-start: 0;
  z-index: 2;
  padding: 12px 14px;
  text-align: left;
  font-size: 11.5px;
  font-weight: 620;
  color: var(--pt-muted);
  background: var(--pt-soft);
  border-bottom: 1px solid var(--pt-line);
  white-space: nowrap;
}

.plaza-compare-table thead th.col-paid {
  background: color-mix(in srgb, var(--pt-accent) 8%, var(--pt-soft));
  color: var(--pt-accent);
}

.plaza-compare-table thead th.col-actions {
  text-align: right;
}

.th-main {
  display: block;
  font-weight: 650;
}

.th-sub {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  font-weight: 450;
  opacity: 0.78;
}

.plaza-compare-row > th,
.plaza-compare-row > td {
  padding: 13px 14px;
  text-align: left;
  vertical-align: middle;
  border-bottom: 1px solid var(--pt-line);
  background: var(--pt-surface);
  transition: background-color 140ms ease;
}

.plaza-compare-row > td.cell-paid {
  background: color-mix(in srgb, var(--pt-accent) 4%, var(--pt-surface));
}

.plaza-compare-row:hover > th,
.plaza-compare-row:hover > td {
  background: color-mix(in srgb, var(--pt-soft) 72%, var(--pt-surface));
}

.plaza-compare-row:hover > td.cell-paid {
  background: color-mix(in srgb, var(--pt-accent) 7%, var(--pt-surface));
}

.plaza-compare-row.is-selected > th {
  background: color-mix(in srgb, var(--pt-accent) 10%, var(--pt-surface));
}

.plaza-compare-subrow > th,
.plaza-compare-subrow > td {
  padding: 10px 14px;
  text-align: left;
  vertical-align: middle;
  border-bottom: 1px solid color-mix(in srgb, var(--pt-line) 75%, transparent);
  background: color-mix(in srgb, var(--pt-soft) 55%, var(--pt-surface));
}

.plaza-compare-subrow > td.cell-paid {
  background: color-mix(in srgb, var(--pt-accent) 5%, var(--pt-soft));
}

.plaza-compare-table tbody tr:last-child > th,
.plaza-compare-table tbody tr:last-child > td {
  border-bottom: 0;
}

/* Model column */
.cell-model {
  text-align: left;
  font-weight: 500;
  min-width: 210px;
}

.cell-model.is-sub {
  padding-left: 22px;
  font-size: 12px;
  color: var(--pt-muted);
}

.subrow-branch {
  margin-right: 6px;
  font-family: ui-monospace, monospace;
  opacity: 0.6;
}

.subrow-caption {
  margin-right: 6px;
}

.model-name-row {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  max-width: 100%;
}

.model-name-btn {
  padding: 0;
  border: 0;
  background: none;
  color: var(--pt-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13.5px;
  font-weight: 650;
  text-align: left;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
  cursor: pointer;
}

.model-name-btn:hover {
  color: var(--pt-accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.copy-id-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--pt-muted);
  cursor: pointer;
  flex: none;
  transition: color 140ms ease, background-color 140ms ease;
}

.copy-id-btn:hover {
  background: var(--pt-soft);
  color: var(--pt-accent);
}

.model-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-top: 5px;
}

.model-platform-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--pt-muted);
}

.model-meta-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid var(--pt-line);
  background: var(--pt-soft);
  color: var(--pt-muted);
  font-size: 10.5px;
  line-height: 1.45;
  white-space: nowrap;
}

/* Group & multiplier column */
.cell-group {
  min-width: 170px;
}

.group-cell-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
}

.group-line {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.group-name {
  font-size: 12.5px;
  font-weight: 560;
  color: var(--pt-text);
  overflow-wrap: anywhere;
}

.rate-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}

.rate-badge.is-discount {
  background: color-mix(in srgb, #10b981 14%, transparent);
  color: #059669;
}

.dark .rate-badge.is-discount {
  color: #34d399;
}

.rate-badge.is-par {
  background: var(--pt-soft);
  color: var(--pt-text);
  border: 1px solid var(--pt-line);
}

.rate-badge.is-premium {
  background: color-mix(in srgb, #f59e0b 14%, transparent);
  color: #b45309;
}

.dark .rate-badge.is-premium {
  color: #fbbf24;
}

.rate-orig {
  font-weight: 450;
  opacity: 0.6;
}

.expand-groups-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  padding: 2px 7px;
  border: 1px solid var(--pt-line);
  border-radius: 6px;
  background: var(--pt-soft);
  color: var(--pt-muted);
  font-size: 11px;
  cursor: pointer;
  transition: color 140ms ease, border-color 140ms ease;
}

.expand-groups-btn:hover {
  color: var(--pt-accent);
  border-color: color-mix(in srgb, var(--pt-accent) 45%, var(--pt-line));
}

.expand-groups-btn svg {
  transition: transform 160ms ease;
}

.expand-groups-btn svg.is-rotated {
  transform: rotate(180deg);
}

/* Official & Paid pricing cells */
.cell-official,
.cell-paid {
  min-width: 195px;
  white-space: nowrap;
}

.price-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
}

.price-pair {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.price-kv {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
}

.price-kv small {
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: 10.5px;
  color: var(--pt-muted);
  font-weight: 500;
}

.price-sep {
  color: var(--pt-muted);
  opacity: 0.45;
  font-size: 11px;
}

.price-stack.is-official .price-pair {
  font-size: 12.5px;
  color: var(--pt-muted);
}

.price-stack.is-official s {
  text-decoration-color: color-mix(in srgb, var(--pt-muted) 65%, transparent);
}

.price-stack.is-paid .price-pair {
  font-size: 14px;
  color: var(--pt-text);
}

.price-stack.is-paid strong {
  font-weight: 720;
  color: var(--pt-text);
}

.price-unit-inline {
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: 11px;
  color: var(--pt-muted);
}

.price-subline {
  font-size: 11px;
  color: var(--pt-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.price-subline b {
  color: var(--pt-text);
  font-weight: 600;
}

.price-empty {
  color: var(--pt-muted);
  font-size: 12px;
}

.savings-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 999px;
  font-family: var(--font-sans, system-ui, sans-serif);
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.5;
}

.savings-pill.is-save {
  background: color-mix(in srgb, #10b981 16%, transparent);
  color: #047857;
}

.dark .savings-pill.is-save {
  color: #34d399;
}

.savings-pill.is-even {
  background: var(--pt-soft);
  color: var(--pt-muted);
}

.savings-pill.is-premium {
  background: color-mix(in srgb, #f59e0b 14%, transparent);
  color: #b45309;
}

.dark .savings-pill.is-premium {
  color: #fbbf24;
}

/* Action buttons */
.cell-actions {
  text-align: right;
  white-space: nowrap;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.row-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border: 1px solid var(--pt-line);
  border-radius: 7px;
  background: var(--pt-surface);
  color: var(--pt-text);
  font-size: 11.5px;
  font-weight: 550;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}

.row-action-btn:hover {
  border-color: color-mix(in srgb, var(--pt-accent) 55%, var(--pt-line));
  color: var(--pt-accent);
}

.row-action-btn.is-active {
  background: var(--pt-accent);
  border-color: var(--pt-accent);
  color: #ffffff;
}

.row-action-btn.is-subtle {
  background: transparent;
  color: var(--pt-muted);
}

.row-action-btn.is-connect {
  background: color-mix(in srgb, var(--pt-accent) 10%, var(--pt-surface));
  border-color: color-mix(in srgb, var(--pt-accent) 30%, var(--pt-line));
  color: var(--pt-accent);
}

.row-action-btn.is-connect:hover {
  background: var(--pt-accent);
  border-color: var(--pt-accent);
  color: #ffffff;
}

/* Responsive stacked layout for narrow containers / mobile (Modern Web Guidance responsive-table) */
@container (max-width: 780px) {
  .plaza-compare-table,
  .plaza-compare-table thead,
  .plaza-compare-table tbody,
  .plaza-compare-table tr,
  .plaza-compare-table th,
  .plaza-compare-table td {
    display: block;
    width: 100%;
    min-width: 0;
  }

  .plaza-compare-table thead {
    display: none;
  }

  .plaza-compare-row,
  .plaza-compare-subrow {
    padding: 12px 14px;
    border-bottom: 1px solid var(--pt-line);
  }

  .plaza-compare-row > th,
  .plaza-compare-row > td,
  .plaza-compare-subrow > th,
  .plaza-compare-subrow > td {
    padding: 5px 0;
    border: 0;
    background: transparent !important;
    white-space: normal;
  }

  .plaza-compare-row > td[data-label],
  .plaza-compare-subrow > td[data-label] {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
  }

  .plaza-compare-row > td[data-label]::before,
  .plaza-compare-subrow > td[data-label]::before {
    content: attr(data-label);
    font-size: 11px;
    font-weight: 550;
    color: var(--pt-muted);
    flex: none;
  }

  .cell-actions {
    text-align: left;
    padding-top: 8px !important;
  }

  .row-actions {
    justify-content: flex-end;
    flex-wrap: wrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .plaza-compare-row > th,
  .plaza-compare-row > td,
  .expand-groups-btn svg,
  .row-action-btn {
    transition: none;
  }
}
</style>
