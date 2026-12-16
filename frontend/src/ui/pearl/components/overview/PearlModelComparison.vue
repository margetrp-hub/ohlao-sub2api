<script lang="ts">
import type { ModelOffer } from '@/components/modelPlaza/modelCards'

export interface ModelComparisonEntry {
  key: string
  name: string
  groupName: string
  platform: string
  offer?: ModelOffer
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowUpRight, ChevronDown, Layers3, Trash2, X } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import PlazaOfferDetails from '@/components/modelPlaza/PlazaOfferDetails.vue'
import { hasIndependentImageRate, hasIndependentVideoRate, isTokenModel, paidTiers, priceFields } from '@/components/modelPlaza/modelCards'
import { BILLING_MODE_IMAGE, BILLING_MODE_VIDEO } from '@/constants/channel'
import { formatScaled } from '@/utils/pricing'
import { hasPeakRate } from '@/utils/peak-rate'
import { platformMeta } from '@/ui/pearl/lib/platforms'
import type { GroupPlatform } from '@/types'

const props = defineProps<{ entries: ModelComparisonEntry[]; refreshing?: boolean; error?: boolean }>()
defineEmits<{ remove: [key: string]; clear: []; connect: [offer: ModelOffer]; retry: [] }>()
const { t } = useI18n()
const selectedPlatform = ref('all')
const opened = ref(new Set<string>())
const platforms = computed(() => [...new Set(props.entries.map(entry => entry.platform))].map(platformMeta))
watch(platforms, values => {
  if (selectedPlatform.value !== 'all' && !values.some(value => value.key === selectedPlatform.value)) selectedPlatform.value = 'all'
})
watch(() => props.entries.map(entry => entry.key), keys => {
  opened.value = new Set([...opened.value].filter(key => keys.includes(key)))
})
const visibleEntries = computed(() => props.entries.filter(entry => selectedPlatform.value === 'all' || entry.platform === selectedPlatform.value))
const priceGroups = computed(() => {
  const groups = new Map<string, { key: string; unit: string; entries: ModelComparisonEntry[] }>()
  for (const entry of visibleEntries.value) {
    const mode = !entry.offer ? 'unavailable' : !entry.offer.model.pricing ? 'unpriced'
      : isTokenModel(entry.offer.model) ? 'token' : entry.offer.model.pricing.billing_mode
    const unit = mode === 'token' ? t('modelPlaza.table.unitPerMillion')
      : mode === BILLING_MODE_IMAGE ? t('modelPlaza.table.perUnitImage')
        : mode === BILLING_MODE_VIDEO ? t('modelPlaza.table.perUnitSecond')
          : mode === 'unavailable' ? '报价暂不可用' : mode === 'unpriced' ? '暂无实收价卡' : t('modelPlaza.table.perUnitRequest')
    const key = mode || 'request'
    if (!groups.has(key)) groups.set(key, { key, unit, entries: [] })
    groups.get(key)!.entries.push(entry)
  }
  return [...groups.values()]
})
function toggleDetails(key: string, event: Event) {
  if ((event.target as HTMLDetailsElement).open) opened.value.add(key)
  else opened.value.delete(key)
}
</script>

<template>
  <aside id="pearl-model-comparison" class="pearl-model-comparison" tabindex="-1" aria-label="模型分组比价">
    <header class="comparison-heading">
      <div><Layers3 :size="15" /><h2>比价列表</h2><span class="comparison-count" role="status" aria-label="已加入比价数量">{{ entries.length }}</span></div>
      <button type="button" class="comparison-clear" aria-label="清空比价列表" @click="$emit('clear')"><Trash2 :size="13" />清空</button>
    </header>
    <label class="comparison-platform"><span>平台</span><select v-model="selectedPlatform" aria-label="比价平台"><option value="all">全部平台</option><option v-for="platform in platforms" :key="platform.key" :value="platform.key">{{ platform.label }}</option></select></label>
    <p v-if="refreshing" class="comparison-feedback" role="status">正在更新价格…</p>
    <p v-else-if="error" class="comparison-feedback" role="alert">价格更新失败 <button type="button" @click="$emit('retry')">重试</button></p>
    <div class="comparison-scroll">
      <section v-for="group in priceGroups" :key="group.key" class="comparison-unit-group" :data-billing-mode="group.key">
        <h3>{{ group.unit }}</h3>
        <article v-for="entry in group.entries" :key="entry.key" class="comparison-item" :data-comparison-key="entry.key" :style="{ '--item-platform': platformMeta(entry.platform).color }">
          <div class="comparison-item-heading">
            <div><span class="comparison-platform-label"><PlatformIcon :platform="entry.platform as GroupPlatform" size="xs" />{{ platformMeta(entry.platform).label }}</span><h4>{{ entry.name }}</h4></div>
            <button type="button" class="comparison-remove" :aria-label="`移除 ${entry.name} · ${entry.groupName}`" @click="$emit('remove', entry.key)"><X :size="14" /></button>
          </div>
          <div class="comparison-group"><span>{{ entry.groupName }}</span><b v-if="entry.offer">{{ entry.offer.rate }}×</b></div>
          <template v-if="entry.offer">
            <div class="comparison-rate-notes">
              <span v-if="hasIndependentImageRate(entry.offer.group, entry.offer.model)">{{ t('modelPlaza.cards.imageRate') }}</span>
              <span v-else-if="hasIndependentVideoRate(entry.offer.group, entry.offer.model)">{{ t('modelPlaza.cards.videoRate') }}</span>
              <span v-else-if="entry.offer.group.user_rate_multiplier != null && entry.offer.group.user_rate_multiplier !== entry.offer.group.rate_multiplier">{{ t('modelPlaza.cards.customRate') }}</span>
              <span v-if="entry.offer.model.time_pricing?.periods.length">分时价</span>
              <span v-if="hasPeakRate(entry.offer.group)">高峰 {{ entry.offer.group.peak_rate_multiplier }}×</span>
            </div>
            <template v-if="paidTiers(entry.offer.model).length">
              <p class="comparison-price-caption">{{ t('modelPlaza.cards.standardPrice') }}<span v-if="paidTiers(entry.offer.model)[0].label"> · {{ t('modelPlaza.cards.baseTier') }} {{ paidTiers(entry.offer.model)[0].label }}</span></p>
              <dl class="comparison-prices"><div v-for="field in priceFields(paidTiers(entry.offer.model)[0], isTokenModel(entry.offer.model), true)" :key="field.key"><dt>{{ t(field.label) }}</dt><dd>{{ formatScaled(field.value == null ? null : field.value * entry.offer.rate, isTokenModel(entry.offer.model) ? 1_000_000 : 1, 2) }}</dd></div></dl>
            </template>
            <p v-else class="comparison-feedback">{{ t('modelPlaza.detail.noPricing') }}</p>
            <details class="comparison-details" @toggle="toggleDetails(entry.key, $event)"><summary>{{ t('modelPlaza.cards.details') }}<ChevronDown :size="13" /></summary><PlazaOfferDetails v-if="opened.has(entry.key)" :offer="entry.offer" /></details>
            <button type="button" class="comparison-connect" data-pearl-action="primary" :disabled="refreshing || error" :aria-label="`接入 ${entry.name} · ${entry.groupName}`" @click="$emit('connect', entry.offer)">接入此分组<ArrowUpRight :size="13" /></button>
          </template>
          <p v-else class="comparison-feedback">当前价卡已不包含此报价。可移除，或刷新后重试。</p>
        </article>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.pearl-model-comparison{--plaza-muted:var(--muted);--plaza-line:var(--border);--plaza-text:var(--text);--plaza-accent:var(--accent);display:flex;flex-direction:column;min-width:0;max-width:100%;align-self:start;position:sticky;top:16px;max-height:calc(100dvh - 32px);overflow:hidden;padding:16px;border:1px solid var(--border);border-radius:14px;background:var(--surface);color:var(--text);box-shadow:inset 0 1px 0 var(--glass-highlight)}
.comparison-heading,.comparison-heading>div{display:flex;align-items:center;gap:8px;min-width:0}.comparison-heading{justify-content:space-between;flex:none}.comparison-heading svg{flex:none;color:var(--accent)}.comparison-heading h2{font-size:13px;font-weight:550}.comparison-count{min-width:19px;padding:1px 5px;border-radius:5px;color:var(--accent);background:var(--accent-soft);font-size:12px;text-align:center;font-variant-numeric:tabular-nums}.comparison-clear{display:inline-flex;align-items:center;gap:4px;padding:5px 0 5px 5px;border:0;background:none;color:var(--muted);font-size:12.5px;white-space:nowrap}
.comparison-platform{display:flex;align-items:center;gap:12px;flex:none;margin:14px 0 8px;font-size:12.5px;color:var(--muted)}.comparison-platform select{flex:1;min-width:0;max-width:100%;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface-soft);color:var(--text);font-size:12px}.comparison-scroll{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:color-mix(in srgb,var(--muted) 30%,transparent) transparent;padding-right:4px;padding-bottom:60px;margin-right:-4px}.comparison-scroll::-webkit-scrollbar{width:5px;height:0}.comparison-scroll::-webkit-scrollbar-track{background:transparent}.comparison-scroll::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--muted) 28%,transparent);border-radius:999px}.comparison-unit-group{min-width:0}.comparison-unit-group>h3{padding:10px 0 7px;font-size:12px;font-weight:450;color:var(--muted)}.comparison-unit-group+.comparison-unit-group{margin-top:12px;border-top:1px solid var(--border)}
.comparison-item{min-width:0;padding:12px 0;border-top:1px solid var(--border);animation:comparison-enter 160ms ease-out}.comparison-item-heading{display:flex;align-items:flex-start;gap:8px;justify-content:space-between;min-width:0}.comparison-item-heading>div{min-width:0;flex:1}.comparison-platform-label{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--muted)}.comparison-item h4{margin-top:4px;font-size:13px;line-height:1.5;font-weight:550;overflow-wrap:anywhere}.comparison-remove{display:grid;place-items:center;flex:none;width:27px;height:27px;padding:0;border:0;border-radius:6px;background:var(--surface-soft);color:var(--muted)}.comparison-group{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0;margin-top:8px;font-size:12.5px}.comparison-group>span{min-width:0;flex:1;overflow-wrap:anywhere;color:color-mix(in srgb,var(--item-platform) 70%,var(--text))}.comparison-group>b{flex:none;padding-right:2px;font-weight:550;color:var(--accent);font-variant-numeric:tabular-nums}.comparison-rate-notes{display:flex;flex-wrap:wrap;gap:4px 7px;margin-top:3px;color:var(--muted);font-size:12px}.comparison-price-caption{font-size:12px;color:var(--muted);margin-top:10px;line-height:1.6}.comparison-prices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 10px;min-width:0;margin-top:4px}.comparison-prices>div{min-width:0}.comparison-prices dt{font-size:12px;color:var(--muted)}.comparison-prices dd{margin-top:2px;font-size:16.5px;font-weight:500;line-height:1.45;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.comparison-details{margin-top:5px}.comparison-details summary{display:flex;align-items:center;justify-content:space-between;min-height:34px;gap:10px;color:var(--muted);font-size:12.5px;cursor:pointer;list-style:none}.comparison-details summary::-webkit-details-marker{display:none}.comparison-details[open] summary{color:var(--accent)}.comparison-details[open] summary svg{transform:rotate(180deg)}.comparison-connect{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface-soft);color:var(--text);font-size:12.5px}.comparison-connect:disabled{opacity:.5;cursor:not-allowed}.comparison-feedback{margin:9px 0;font-size:12.5px;line-height:1.7;color:var(--muted);overflow-wrap:anywhere}.comparison-feedback button{margin-left:5px;color:var(--accent);text-decoration:underline}
.pearl-model-comparison:focus-visible,.pearl-model-comparison button:focus-visible,.comparison-platform select:focus-visible,.comparison-details summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.comparison-clear:hover,.comparison-remove:hover{color:var(--text)}.comparison-connect:not(:disabled):hover{border-color:var(--accent);color:var(--accent)}
@keyframes comparison-enter{from{opacity:.5;transform:translateY(3px)}to{opacity:1;transform:translateY(0)}}
@container pearl-model-plaza (max-width:900px){.pearl-model-comparison{position:static;max-height:none;overflow:visible}.comparison-scroll{max-height:none;overflow:visible;padding-right:0;padding-bottom:0;margin-right:0}}
@media(max-width:1000px){.pearl-model-comparison{position:static;max-height:none;overflow:visible}.comparison-scroll{max-height:none;overflow:visible;padding-right:0;padding-bottom:0;margin-right:0}}
@media(prefers-reduced-motion:reduce){.comparison-item{animation:none}}
</style>
