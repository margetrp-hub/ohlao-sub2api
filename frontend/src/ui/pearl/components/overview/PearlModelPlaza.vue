<template>
  <section ref="plazaRoot" class="pearl-model-plaza" :aria-busy="loading">
    <header class="plaza-heading">
      <div><p class="eyebrow">MODEL LIBRARY</p><h1 ref="pageTitle" tabindex="-1">{{ selected ? selected.label : t('modelPlaza.title') }}</h1></div>
      <div class="plaza-heading-actions">
      <button v-if="comparisonEntries.length" type="button" class="back-button comparison-jump" @click="focusComparison"><Layers3 :size="14" />比价 {{ comparisonEntries.length }}</button>
      <button v-if="selected" ref="backButton" type="button" class="back-button" @click="backToPlatforms"><ArrowLeft :size="15" />全部平台</button>
      <label v-else class="platform-search"><Search :size="15" /><input v-model="search" type="search" placeholder="搜索平台、模型或分组" aria-label="搜索平台、模型或分组" /></label>
      </div>
    </header>
    <div v-if="response && (loading || error)" class="plaza-update-state" :role="error ? 'alert' : 'status'">
      <span>{{ t(error ? 'modelPlaza.loadFailed' : 'common.refreshing') }}</span>
      <button v-if="error" type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('retry')">{{ t('common.tryAgain') }}</button>
    </div>
    <div class="plaza-workspace" :class="{ 'with-comparison': comparisonEntries.length }">
    <main class="plaza-library">
    <div v-if="loading && !response" class="platform-grid" role="status">
      <div v-for="item in 6" :key="item" class="platform-skeleton" aria-hidden="true" />
      <span class="sr-only">{{ t('common.loading') }}</span>
    </div>
    <div v-else-if="error && !response" class="plaza-state" role="alert"><p>{{ t('modelPlaza.loadFailed') }}</p><button type="button" class="btn btn-secondary" @click="$emit('retry')"><RotateCw :size="14" />{{ t('common.tryAgain') }}</button></div>
    <template v-else-if="selected">
      <div class="platform-pills" role="tablist" aria-label="快速切换平台">
        <button
          v-for="platform in allPlatforms"
          :key="platform.key"
          type="button"
          role="tab"
          class="platform-pill"
          :aria-selected="selectedKey === platform.key"
          :style="{ '--platform-color': platform.color }"
          @click="openPlatform(platform.key, false)"
        >
          <PlatformIcon :platform="platform.key as GroupPlatform" size="sm" />
          <span>{{ platform.label }}</span>
          <small>{{ platform.modelCount }}</small>
        </button>
      </div>
      <div class="platform-summary-row"><p class="platform-summary">{{ selected.modelCount }} 个模型 <span>·</span> {{ selected.groups.length }} 个分组</p><label class="browse-platform"><span>平台</span><select :value="selectedKey" aria-label="浏览平台" @change="openPlatform(($event.target as HTMLSelectElement).value, false)"><option v-for="platform in allPlatforms" :key="platform.key" :value="platform.key">{{ platform.label }}</option></select></label></div>
      <ModelPlazaContent :key="selected.key" :response="selectedResponse" :loading="false" embedded journey external-comparison :comparison-keys="comparisonSelections.map(entry => entry.key)" @retry="$emit('retry')" @compare="addComparison" @inspect="openDetails" />
    </template>
    <template v-else>
      <div v-if="descriptionHtml" class="platform-description" v-html="descriptionHtml" />
      <p v-if="!authStore.isAuthenticated" class="anonymous-hint">{{ t('modelPlaza.anonymousHint') }}</p>
      <section v-if="quickMatches.length" class="quick-match-section" aria-label="即时匹配模型">
        <div class="quick-match-heading">
          <span>跨平台直接命中 <b>{{ quickMatches.length }}</b> 个模型</span>
          <button type="button" class="quick-match-clear" @click="search = ''">清除搜索</button>
        </div>
        <div class="quick-match-grid pearl-stagger">
          <article v-for="card in quickMatches.slice(0, 12)" :key="card.name" class="quick-match-card" data-pearl-spotlight>
            <div class="quick-match-top">
              <strong>{{ card.name }}</strong>
              <span class="quick-match-offers">{{ card.offers.length }} 档分组</span>
            </div>
            <div class="quick-match-groups">
              <span v-for="offer in card.offers.slice(0, 3)" :key="offer.key" class="quick-match-tag">{{ offer.group.name }} · {{ offer.group.user_rate_multiplier ?? offer.group.rate_multiplier }}×</span>
            </div>
            <div class="quick-match-actions">
              <button type="button" class="quick-match-btn" @click="addComparison(card)">加入比价</button>
              <button type="button" class="quick-match-btn is-primary" @click="openDetails(card, $event)">查看详情</button>
            </div>
          </article>
        </div>
      </section>
      <div v-if="platforms.length" class="platform-grid pearl-stagger">
        <button v-for="platform in platforms" :key="platform.key" ref="platformButtons" :data-platform="platform.key" type="button" class="platform-card" data-pearl-action="card" :style="{ '--platform-color': platform.color }" @click="openPlatform(platform.key)">
          <span class="platform-card-top"><span class="platform-icon"><PlatformIcon :platform="platform.key as GroupPlatform" size="lg" /></span><ArrowUpRight class="platform-arrow" :size="17" /></span>
          <strong>{{ platform.label }}</strong>
          <span class="platform-models">{{ platform.groups.flatMap(group => group.models.map(model => model.name)).filter((model, index, all) => all.indexOf(model) === index).slice(0, 3).join(' / ') }}</span>
          <span class="platform-card-bottom"><span><b>{{ platform.modelCount }}</b> 个模型</span><span>{{ platform.groups.length }} 个分组 <ChevronRight :size="13" /></span></span>
        </button>
      </div>
      <div v-else class="plaza-state"><p>{{ search ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}</p><button v-if="search" type="button" class="btn btn-secondary" @click="search = ''">{{ t('common.reset') }}</button></div>
    </template>
    </main>
    <PearlModelComparison v-if="comparisonEntries.length" :entries="comparisonEntries" :refreshing="loading" :error="error" @remove="removeComparison" @clear="clearComparison" @connect="connectOffer" @retry="$emit('retry')" />
    </div>
    <DialogRoot v-model:open="detailsOpen"><DialogPortal><DialogOverlay class="pearl-model-dialog-overlay" /><DialogContent class="pearl-model-dialog" @close-auto-focus="restoreDetailFocus"><header><div><DialogTitle>{{ detailsName }}</DialogTitle><DialogDescription class="sr-only">模型价格与分组接入详情</DialogDescription></div><DialogClose class="pearl-icon-button" aria-label="关闭模型详情"><X :size="17" /></DialogClose></header><div class="pearl-model-dialog-body"><PlazaModelCard v-if="detailsCard" :card="detailsCard" :connectable="!loading && !error" @connect="connectOffer" /><div v-else class="plaza-state"><p>当前价卡已不包含此报价</p><button type="button" class="back-button" @click="$emit('retry')">刷新价格</button></div></div></DialogContent></DialogPortal></DialogRoot>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowLeft, ArrowUpRight, ChevronRight, Layers3, RotateCw, Search, X } from '@lucide/vue'
import { useRoute, useRouter } from 'vue-router'
import { DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import ModelPlazaContent from '@/components/modelPlaza/ModelPlazaContent.vue'
import PlazaModelCard from '@/components/modelPlaza/PlazaModelCard.vue'
import { aggregateModelCards, type ModelCard, type ModelOffer } from '@/components/modelPlaza/modelCards'
import PearlModelComparison, { type ModelComparisonEntry } from './PearlModelComparison.vue'
import { useAuthStore } from '@/stores/auth'
import type { ModelPlazaResponse } from '@/api/modelPlaza'
import type { GroupPlatform } from '@/types'
import { modelPlatformGroups } from './modelPlatforms'
import { platformMeta } from '@/ui/pearl/lib/platforms'

const props = defineProps<{ response: ModelPlazaResponse | null; loading: boolean; error?: boolean; embedded?: boolean; journey?: boolean }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
watch(() => route.query.q, value => {
  if (typeof value === 'string') search.value = value
})
const selectedKey = ref<string | null>(null)
const backButton = ref<HTMLButtonElement | null>(null)
const platformButtons = ref<HTMLButtonElement[]>([])
const plazaRoot = ref<HTMLElement | null>(null)
const pageTitle = ref<HTMLElement | null>(null)
const allPlatforms = computed(() => modelPlatformGroups(props.response))
const platforms = computed(() => modelPlatformGroups(props.response, search.value))
const selected = computed(() => allPlatforms.value.find(platform => platform.key === selectedKey.value))
const selectedResponse = computed(() => ({ description: props.response?.description ?? '', groups: selected.value?.groups ?? [] }))
const descriptionHtml = computed(() => props.response?.description?.trim() ? DOMPurify.sanitize(marked.parse(props.response.description) as string) : '')
watch(allPlatforms, list => { if (!list.some(platform => platform.key === selectedKey.value)) selectedKey.value = null })
async function openPlatform(key: string, focusBack = true) {
  selectedKey.value = key
  await nextTick()
  if (focusBack) backButton.value?.focus({ preventScroll: true })
}
async function backToPlatforms() {
  const previousKey = selectedKey.value
  selectedKey.value = null
  await nextTick()
  platformButtons.value.find(button => button.dataset.platform === previousKey)?.focus({ preventScroll: true })
}

// Selection is independent of platform/filter navigation. Prices always resolve from the current API response.
const comparisonSelections = ref<Omit<ModelComparisonEntry, 'offer'>[]>([])
const allModelCards = computed(() => aggregateModelCards(props.response?.groups ?? []))
const quickMatches = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return []
  return allModelCards.value.filter(card =>
    card.name.toLowerCase().includes(q) ||
    card.offers.some(offer => offer.group.name.toLowerCase().includes(q))
  )
})
const currentOffers = computed(() => new Map(allModelCards.value.flatMap(card => card.offers.map(offer => [offer.key, offer] as const))))
const comparisonEntries = computed(() => comparisonSelections.value.map(entry => {
  const offer = currentOffers.value.get(entry.key)
  return { ...entry, groupName: offer?.group.name ?? entry.groupName, offer }
}))
function addComparison(card: ModelCard) {
  const keys = new Set(comparisonSelections.value.map(entry => entry.key))
  for (const offer of card.offers) {
    if (keys.has(offer.key)) continue
    keys.add(offer.key)
    comparisonSelections.value.push({ key: offer.key, name: offer.model.name, groupName: offer.group.name, platform: platformMeta(offer.model.platform || offer.group.platform).key })
  }
}
function focusComparison() {
  const panel = plazaRoot.value?.querySelector<HTMLElement>('#pearl-model-comparison')
  panel?.focus({ preventScroll: true })
  panel?.scrollIntoView?.({ behavior: 'auto', block: 'nearest' })
}
async function removeComparison(key: string) {
  const buttons = [...(plazaRoot.value?.querySelectorAll<HTMLButtonElement>('.comparison-remove') ?? [])]
  const index = buttons.findIndex(button => button === document.activeElement)
  comparisonSelections.value = comparisonSelections.value.filter(entry => entry.key !== key)
  await nextTick()
  const remaining = plazaRoot.value?.querySelectorAll<HTMLButtonElement>('.comparison-remove')
  if (remaining?.length) remaining[Math.max(0, Math.min(index, remaining.length - 1))].focus({ preventScroll: true })
  else pageTitle.value?.focus({ preventScroll: true })
}
async function clearComparison() {
  comparisonSelections.value = []
  await nextTick()
  pageTitle.value?.focus({ preventScroll: true })
}
const detailsOpen = ref(false)
const detailsName = ref('')
const detailsKeys = ref<string[]>([])
let detailsTrigger: HTMLElement | null = null
const detailsCard = computed<ModelCard | undefined>(() => {
  const offers = detailsKeys.value.flatMap(key => currentOffers.value.has(key) ? [currentOffers.value.get(key)!] : [])
  return offers.length ? { name: detailsName.value, platforms: [...new Set(offers.map(offer => offer.model.platform || offer.group.platform))], offers } : undefined
})
function openDetails(card: ModelCard, event?: MouseEvent) {
  detailsTrigger = event?.currentTarget as HTMLElement | null || document.activeElement as HTMLElement | null
  detailsName.value = card.name
  detailsKeys.value = card.offers.map(offer => offer.key)
  detailsOpen.value = true
}
function restoreDetailFocus(event: Event) {
  event.preventDefault()
  if (detailsTrigger?.isConnected) detailsTrigger.focus({ preventScroll: true })
  else pageTitle.value?.focus({ preventScroll: true })
}
function connectOffer(offer: ModelOffer) {
  if (props.loading || props.error || !currentOffers.value.has(offer.key)) return
  const target = { path: '/keys/connect', query: { model: offer.model.name, group: String(offer.group.id) } }
  if (authStore.isAuthenticated) void router.push(target)
  else void router.push({ path: '/login', query: { redirect: router.resolve(target).fullPath } })
}
</script>

<style scoped>
.plaza-update-state{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface-soft);font-size:.875rem;color:var(--muted)}
.plaza-update-state .btn{flex:none;min-height:32px;padding:4px 10px}
.pearl-model-plaza{min-width:0;color:var(--text);display:grid;gap:22px}.plaza-heading{display:flex;align-items:center;justify-content:space-between;gap:20px}.eyebrow{font-size:11px;font-weight:550;letter-spacing:.16em;color:var(--muted);margin-bottom:7px}.plaza-heading h1{font-family:var(--font-display);font-size:27px;font-weight:610;letter-spacing:-.038em;line-height:1.24;overflow-wrap:anywhere}.platform-search{display:flex;align-items:center;gap:9px;width:min(280px,45%);padding:9px 12px;border:1px solid var(--border);border-radius:9px;background:var(--surface);color:var(--muted)}.platform-search input{min-width:0;width:100%;background:none;outline:none;color:var(--text);font-size:12.5px}.platform-search:focus-within{outline:2px solid var(--accent);outline-offset:2px}.back-button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;font-size:12px;border:1px solid var(--border);border-radius:8px;padding:9px 12px;background:var(--surface)}.platform-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.platform-card{display:flex;flex-direction:column;align-items:stretch;text-align:left;min-width:0;border:1px solid var(--border);border-radius:14px;padding:22px;background:radial-gradient(ellipse at 90% 0%,color-mix(in srgb,var(--platform-color) 9%,transparent),transparent 68%),radial-gradient(ellipse at 12% 100%,color-mix(in srgb,var(--platform-color) 5%,transparent),transparent 58%),var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight);transition:border-color 180ms,box-shadow 180ms,transform 180ms}.platform-card:hover{border-color:color-mix(in srgb,var(--platform-color) 45%,var(--border));box-shadow:0 8px 24px #00000006,inset 0 1px 0 var(--glass-highlight);transform:translateY(-2px)}.platform-card:focus-visible,.back-button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.platform-card-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:24px}.platform-icon{display:grid;place-items:center;width:46px;height:46px;color:var(--platform-color);background:linear-gradient(155deg,color-mix(in srgb,var(--platform-color) 16%,var(--surface)),color-mix(in srgb,var(--platform-color) 5%,var(--surface)));border:1px solid color-mix(in srgb,var(--platform-color) 24%,var(--border));border-radius:14px;box-shadow:inset 0 1px 0 var(--glass-highlight),0 4px 12px -6px color-mix(in srgb,var(--platform-color) 35%,transparent)}.platform-arrow{color:var(--muted);transition:transform 220ms cubic-bezier(.22,1,.36,1),color 220ms ease}.platform-card:hover .platform-arrow{transform:translate(2px,-2px);color:var(--platform-color)}.platform-card>strong{font-family:var(--font-display);font-size:20px;font-weight:600;letter-spacing:-.025em}.platform-models{font-size:11.5px;line-height:1.7;color:var(--muted);margin:10px 0 24px;overflow-wrap:anywhere;flex:1}.platform-card-bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--border);padding-top:16px;font-size:11.5px;color:var(--muted)}.platform-card-bottom b{font-family:var(--font-display);font-weight:600;font-size:17.5px;color:var(--text);font-variant-numeric:tabular-nums}.platform-card-bottom>span:last-child{display:flex;align-items:center;gap:5px}.platform-summary,.anonymous-hint{font-size:12px;color:var(--muted)}.platform-summary span{margin:0 8px}.platform-description{font-size:13px;line-height:1.8;padding:16px 20px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}.plaza-state{min-height:250px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;color:var(--muted);font-size:13px;border:1px dashed var(--border);border-radius:14px}.platform-skeleton{min-height:200px;border:1px solid color-mix(in srgb,var(--border) 48%,transparent);border-radius:14px;background:linear-gradient(110deg,color-mix(in srgb,var(--surface) 72%,transparent) 25%,color-mix(in srgb,var(--border) 28%,var(--surface)) 50%,color-mix(in srgb,var(--surface) 72%,transparent) 75%);background-size:240% 100%;animation:pearl-shimmer 2.4s ease-in-out infinite}@keyframes pearl-shimmer{0%{background-position:200% 0;opacity:.55}50%{opacity:.85}100%{background-position:-200% 0;opacity:.55}}@keyframes pearl-plaza-fade{from{opacity:0}to{opacity:1}}.plaza-library{animation:pearl-plaza-fade 420ms cubic-bezier(.22,1,.36,1) both}.platform-card{transition:border-color 320ms cubic-bezier(.22,1,.36,1),box-shadow 320ms cubic-bezier(.22,1,.36,1),transform 320ms cubic-bezier(.22,1,.36,1)}:deep(.plaza-content){--theme-surface:var(--surface);--theme-text:var(--text);--theme-text-secondary:var(--muted);--theme-border:var(--border);--theme-accent:var(--accent);--theme-accent-soft:var(--accent-soft)}:deep(.plaza-model-insignia),:deep(.plaza-model-sequence){display:none}:deep(.plaza-model-card){border:1px solid var(--border);border-radius:12px;background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight)}:deep(.plaza-comparison-panel){border-radius:14px;background:var(--surface);border-color:var(--border)}:deep(.plaza-model-grid){gap:14px}:deep(.plaza-results-heading){font-size:12px;color:var(--muted)}
@media(max-width:1050px){.platform-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){.plaza-heading{align-items:flex-start;flex-direction:column;gap:14px}.platform-search{width:100%}.platform-grid{grid-template-columns:1fr}.platform-card{padding:20px}.platform-card-top{margin-bottom:18px}.plaza-heading h1{font-size:23px}}@media(prefers-reduced-motion:reduce){.platform-card,.platform-pill,.platform-arrow{transition:none}.platform-card:hover,.platform-card:hover .platform-arrow{transform:none}.platform-skeleton,.plaza-library{animation:none}}
.platform-card>strong{overflow-wrap:anywhere}.platform-card-bottom>span{min-width:0}.platform-card-bottom>span:last-child{white-space:nowrap}
.pearl-model-plaza{container:pearl-model-plaza / inline-size}.plaza-heading-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0}.plaza-heading-actions .platform-search{width:280px;max-width:100%}.plaza-workspace{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:20px;min-width:0}.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr) 320px}.plaza-library{display:grid;gap:18px;min-width:0}.platform-summary-row{display:flex;align-items:center;justify-content:space-between;gap:14px;min-width:0}.browse-platform{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:11px;min-width:0}.browse-platform select{width:150px;max-width:100%;min-width:0;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text);font-size:12px}.with-comparison .platform-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
@container pearl-model-plaza (max-width:900px){.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr)}}
@media(max-width:1000px){.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){.plaza-heading-actions{width:100%}.plaza-heading-actions .platform-search{width:auto;flex:1}.plaza-heading-actions .comparison-jump{flex:none}.platform-summary-row{align-items:flex-start;flex-direction:column;gap:9px}.browse-platform{width:100%}.browse-platform select{flex:1;width:auto}}
.platform-pills{display:flex;gap:8px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.platform-pill{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--muted);font-size:12px;white-space:nowrap;cursor:pointer;transition:border-color 320ms cubic-bezier(.22,1,.36,1),background-color 320ms ease,color 320ms ease,transform 320ms cubic-bezier(.22,1,.36,1)}
.platform-pill:hover{border-color:color-mix(in srgb,var(--platform-color,var(--accent)) 50%,var(--border));color:var(--text);transform:translateY(-1px)}
.platform-pill[aria-selected='true']{background:color-mix(in srgb,var(--platform-color,var(--accent)) 14%,var(--surface));border-color:color-mix(in srgb,var(--platform-color,var(--accent)) 55%,var(--border));color:var(--text);font-weight:550;box-shadow:var(--pearl-edge)}
.platform-pill small{font-size:10px;opacity:.75;font-variant-numeric:tabular-nums}
.quick-match-section{display:grid;gap:12px;padding:16px;border:1px solid color-mix(in srgb,var(--accent) 28%,var(--border));border-radius:16px;background:color-mix(in srgb,var(--accent) 5%,var(--surface))}
.quick-match-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;color:var(--muted)}
.quick-match-heading b{color:var(--accent);font-variant-numeric:tabular-nums}
.quick-match-clear{border:0;background:none;color:var(--accent);font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.quick-match-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:12px}
.quick-match-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}
.quick-match-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.quick-match-top strong{font-size:13px;font-weight:600;overflow-wrap:anywhere}
.quick-match-offers{font-size:11px;color:var(--muted);white-space:nowrap}
.quick-match-groups{display:flex;flex-wrap:wrap;gap:6px}
.quick-match-tag{font-size:11px;padding:3px 7px;border-radius:6px;background:var(--surface-soft);color:var(--muted);border:1px solid var(--border)}
.quick-match-actions{display:flex;gap:8px;margin-top:auto;padding-top:4px}
.quick-match-btn{flex:1;padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-soft);color:var(--text);font-size:12px;cursor:pointer;transition:border-color 160ms,background-color 160ms}
.quick-match-btn:hover{border-color:var(--accent)}
.quick-match-btn.is-primary{background:var(--accent);border-color:var(--accent);color:var(--surface);font-weight:500}
</style>

<style>
.pearl-model-dialog-overlay{position:fixed;inset:0;z-index:180;background:#142b3a55;backdrop-filter:blur(3px)}.pearl-model-dialog{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:181;width:min(720px,calc(100vw - 24px));max-height:calc(100dvh - 32px);display:flex;flex-direction:column;border:1px solid var(--border);border-radius:15px;background:var(--surface);color:var(--text);box-shadow:0 24px 80px #142b3a30;--theme-surface:var(--surface);--theme-surface-soft:var(--surface-soft);--theme-text:var(--text);--theme-text-secondary:var(--muted);--theme-border:var(--border);--theme-accent:var(--accent)}.pearl-model-dialog>header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 18px;border-bottom:1px solid var(--border)}.pearl-model-dialog>header>div{min-width:0}.pearl-model-dialog h2{font-size:15px;font-weight:550;overflow-wrap:anywhere}.pearl-model-dialog-body{min-height:0;overflow:auto;padding:16px}.pearl-model-dialog-body .plaza-model-card{border:0}.pearl-model-dialog-body .plaza-model-header{display:none}
</style>
