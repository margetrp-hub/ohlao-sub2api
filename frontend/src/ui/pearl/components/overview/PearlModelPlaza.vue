<template>
  <section ref="plazaRoot" class="pearl-model-plaza" :aria-busy="loading">
    <header v-show="!isHeaderDocked" class="plaza-heading">
      <div v-if="!isHeaderDocked" class="plaza-heading-main">
        <p class="eyebrow">MODEL LIBRARY</p>
        <div class="plaza-title-row">
          <h1 ref="pageTitle" tabindex="-1" class="inline-flex items-center gap-1.5">{{ selected ? selected.label : t('modelPlaza.title') }}<PearlHint align="left" title="计费倍率" text="基准价 × 分组倍率 × 个人或会员折扣。缓存命中享折扣。" label="查看计费倍率公式" /></h1>
          <span v-if="selected" class="plaza-count-pill">{{ selected.modelCount }} 个模型 · {{ selected.groups.length }} 个分组</span>
        </div>
      </div>
      <div v-if="descriptionHtml && !isHeaderDocked" class="plaza-inline-notice" v-html="descriptionHtml" />
      <Teleport :to="headerActionsTarget || 'body'" :disabled="!isHeaderDocked">
        <div class="plaza-heading-actions">
        <button v-if="comparisonEntries.length" type="button" class="back-button comparison-jump" @click="focusComparison"><Layers3 :size="14" />比价 {{ comparisonEntries.length }}</button>
        <button v-if="selected" ref="backButton" type="button" class="back-button" @click="backToPlatforms"><ArrowLeft :size="15" />全部平台</button>
        <label v-else class="platform-search"><Search :size="15" /><input v-model="search" data-search-input type="search" placeholder="搜索平台、模型或分组 (/)" aria-label="搜索平台、模型或分组" /></label>
        </div>
      </Teleport>
    </header>
    <div v-if="response && (loading || error)" class="plaza-update-state" :role="error ? 'alert' : 'status'">
      <span>{{ t(error ? 'modelPlaza.loadFailed' : 'common.refreshing') }}</span>
      <button v-if="error" type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('retry')">{{ t('common.tryAgain') }}</button>
    </div>
    <div class="plaza-workspace" :class="{ 'with-comparison': comparisonEntries.length }">
    <div class="plaza-library">
    <div v-if="loading && !response" class="platform-grid" role="status">
      <div v-for="item in 6" :key="item" class="platform-skeleton" aria-hidden="true" />
      <span class="sr-only">{{ t('common.loading') }}</span>
    </div>
    <div v-else-if="error && !response" class="plaza-state" role="alert"><p>{{ t('modelPlaza.loadFailed') }}</p><button type="button" class="btn btn-secondary" @click="$emit('retry')"><RotateCw :size="14" />{{ t('common.tryAgain') }}</button></div>
    <template v-else-if="selected">
      <div class="plaza-platform-strip">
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
        <p v-if="!authStore.isAuthenticated" class="plaza-strip-hint">{{ t('modelPlaza.anonymousHint') }}</p>
        <label class="browse-platform"><span>平台</span><select :value="selectedKey" aria-label="浏览平台" @change="openPlatform(($event.target as HTMLSelectElement).value, false)"><option v-for="platform in allPlatforms" :key="platform.key" :value="platform.key">{{ platform.label }}</option></select></label>
      </div>
      <ModelPlazaContent :key="selected.key" :response="selectedResponse" :loading="false" embedded journey external-comparison :hide-description="Boolean(descriptionHtml && !isHeaderDocked)" hide-anonymous-hint :comparison-keys="comparisonSelections.map(entry => entry.key)" @retry="$emit('retry')" @compare="addComparison" @inspect="openDetails" />
    </template>
    <template v-else>
      <div v-if="descriptionHtml && isHeaderDocked" class="platform-description" v-html="descriptionHtml" />
      <p v-if="!authStore.isAuthenticated" class="anonymous-hint">{{ t('modelPlaza.anonymousHint') }}</p>
      <section v-if="quickMatches.length" class="quick-match-section" aria-label="即时匹配模型">
        <div class="quick-match-heading">
          <span>匹配 <b>{{ quickMatches.length }}</b> 个模型</span>
          <button type="button" class="quick-match-clear" @click="search = ''">清除搜索</button>
        </div>
        <div class="quick-match-grid pearl-stagger">
          <article v-for="card in quickMatches.slice(0, 12)" :key="card.name" class="quick-match-card" data-pearl-spotlight>
            <div class="quick-match-top">
              <strong>{{ card.name }}</strong>
              <span class="quick-match-offers">{{ card.offers.length }} 档分组</span>
            </div>
            <div class="quick-match-groups">
              <span v-for="offer in card.offers.slice(0, 3)" :key="offer.key" class="quick-match-tag">{{ offer.group.name }} · {{ offer.rate }}×</span>
            </div>
            <div class="quick-match-actions">
              <button
                v-if="card.offers.length"
                type="button"
                class="quick-match-btn is-primary"
                :disabled="loading || error"
                @click="connectOffer(card.offers[0])"
              >立即接入</button>
              <button type="button" class="quick-match-btn" @click="addComparison(card)">加入比价</button>
              <button type="button" class="quick-match-btn" @click="openDetails(card, $event)">查看详情</button>
            </div>
          </article>
        </div>
      </section>
      <div v-if="platforms.length" class="platform-grid pearl-stagger">
        <button v-for="platform in platforms" :key="platform.key" ref="platformButtons" :data-platform="platform.key" type="button" class="platform-card" data-pearl-action="card" :style="{ '--platform-color': platform.color }" @click="openPlatform(platform.key)">
          <span class="platform-card-top"><span class="platform-icon"><PlatformIcon :platform="platform.key as GroupPlatform" size="lg" /></span><ArrowUpRight class="platform-arrow" :size="17" /></span>
          <strong>{{ platform.label }}</strong>
          <span class="platform-models" :title="previewModels(platform).join(' / ')">
            <span v-for="modelName in previewModels(platform)" :key="modelName" class="platform-model-chip">{{ modelName }}</span>
          </span>
          <span class="platform-card-bottom"><span><b>{{ platform.modelCount }}</b> 个模型</span><span>{{ platform.groups.length }} 个分组 <ChevronRight :size="13" /></span></span>
        </button>
      </div>
      <div v-else class="plaza-state"><p>{{ search ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}</p><button v-if="search" type="button" class="btn btn-secondary" @click="search = ''">{{ t('common.reset') }}</button></div>
    </template>
    </div>
    <PearlModelComparison v-if="comparisonEntries.length" :entries="comparisonEntries" :refreshing="loading" :error="error" @remove="removeComparison" @clear="clearComparison" @connect="connectOffer" @retry="$emit('retry')" />
    </div>
    <DialogRoot v-model:open="detailsOpen"><DialogPortal><DialogOverlay class="pearl-model-dialog-overlay" /><DialogContent class="pearl-model-dialog" @close-auto-focus="restoreDetailFocus"><header><div><DialogTitle>{{ detailsName }}</DialogTitle><DialogDescription class="sr-only">模型价格与分组接入详情</DialogDescription></div><DialogClose class="pearl-icon-button" aria-label="关闭模型详情"><X :size="17" /></DialogClose></header><div class="pearl-model-dialog-body"><PlazaModelCard v-if="detailsCard" :card="detailsCard" :connectable="!loading && !error" @connect="connectOffer" /><div v-else class="plaza-state"><p>当前价卡已不包含此报价</p><button type="button" class="back-button" @click="$emit('retry')">刷新价格</button></div></div></DialogContent></DialogPortal></DialogRoot>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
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
import PearlHint from '@/ui/pearl/components/primitives/PearlHint.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { ModelPlazaResponse } from '@/api/modelPlaza'
import type { GroupPlatform } from '@/types'
import { modelPlatformGroups } from './modelPlatforms'
import { platformMeta } from '@/ui/pearl/lib/platforms'

const props = defineProps<{ response: ModelPlazaResponse | null; loading: boolean; error?: boolean; embedded?: boolean; journey?: boolean }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const search = ref(typeof route.query.q === 'string' ? route.query.q : '')
watch(() => route.query.q, value => {
  if (typeof value === 'string' && value !== search.value) search.value = value
  else if (value === undefined && search.value && route.query.platform === undefined) search.value = ''
})
const selectedKey = ref<string | null>(typeof route.query.platform === 'string' ? route.query.platform : null)
watch(() => route.query.platform, value => {
  const next = typeof value === 'string' && value.trim() ? value.trim() : null
  if (next !== selectedKey.value) selectedKey.value = next
})
function syncPlazaQuery(updates: Record<string, string | undefined>) {
  if (typeof router.replace !== 'function') return
  const nextQuery: Record<string, unknown> = { ...route.query }
  for (const [k, v] of Object.entries(updates)) {
    if (v) nextQuery[k] = v
    else delete nextQuery[k]
  }
  void router.replace({ query: nextQuery as Record<string, string> }).catch(() => undefined)
}
const backButton = ref<HTMLButtonElement | null>(null)
const platformButtons = ref<HTMLButtonElement[]>([])
const plazaRoot = ref<HTMLElement | null>(null)
const pageTitle = ref<HTMLElement | null>(null)
const allPlatforms = computed(() => modelPlatformGroups(props.response))
const platforms = computed(() => modelPlatformGroups(props.response, search.value))
const selected = computed(() => allPlatforms.value.find(platform => platform.key === selectedKey.value))
const { isDocked: isHeaderDocked, actionsTarget: headerActionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: selected.value ? selected.value.label : t('modelPlaza.title'),
  hasActions: true,
}))
const selectedResponse = computed(() => ({ description: props.response?.description ?? '', groups: selected.value?.groups ?? [] }))
const descriptionHtml = computed(() => props.response?.description?.trim() ? DOMPurify.sanitize(marked.parse(props.response.description) as string) : '')
function previewModelScore(name: string): number {
  const lower = name.toLowerCase()
  let score = 0
  if (/(opus|pro|max|codex|reasoning|r1|v4|k3|5\.4|5\.3|4\.6|4\.5|3\.5|2\.5)/.test(lower)) score += 30
  if (/(sonnet|flash|mini|v3|k2)/.test(lower)) score += 16
  if (/2024\d{4}|3-5-|3\.5-/.test(lower)) score -= 24
  if (/(preview|test|auto-review|thinking|embed)/.test(lower)) score -= 6
  const versionMatch = lower.match(/(\d+(?:\.\d+)?)/)
  if (versionMatch) score += Math.min(20, Number(versionMatch[1]) * 3)
  return score - lower.length * 0.15
}
function previewModels(platform: (typeof allPlatforms.value)[number]): string[] {
  const unique = [...new Set(platform.groups.flatMap(group => group.models.map(model => model.name)))]
  return unique
    .map((name, index) => ({ name, index, score: previewModelScore(name) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 3)
    .map(item => item.name)
}
watch(allPlatforms, list => {
  if (list.length > 0 && selectedKey.value && !list.some(platform => platform.key === selectedKey.value)) {
    selectedKey.value = null
  }
})
async function openPlatform(key: string, focusBack = true) {
  selectedKey.value = key
  syncPlazaQuery({ platform: key })
  await nextTick()
  if (focusBack) backButton.value?.focus({ preventScroll: true })
}
async function backToPlatforms() {
  const previousKey = selectedKey.value
  selectedKey.value = null
  syncPlazaQuery({ platform: undefined })
  await nextTick()
  platformButtons.value.find(button => button.dataset.platform === previousKey)?.focus({ preventScroll: true })
}
function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}
function onPlazaShortcut(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
  if (event.key !== '/' || isEditableElement(event.target)) return
  const input = (plazaRoot.value || document).querySelector<HTMLInputElement>('input[data-search-input], input[type="search"]')
  if (!input || input.disabled) return
  event.preventDefault()
  input.focus({ preventScroll: false })
  input.select()
}
onMounted(() => window.addEventListener('keydown', onPlazaShortcut))
onBeforeUnmount(() => window.removeEventListener('keydown', onPlazaShortcut))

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
  const previous = [...comparisonSelections.value]
  comparisonSelections.value = []
  if (previous.length > 0 && typeof appStore.showUndoToast === 'function') {
    appStore.showUndoToast({
      message: `已清空 ${previous.length} 项比价模型`,
      onUndo: () => {
        comparisonSelections.value = previous
      },
    })
  }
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
.plaza-update-state{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 12px;border:1px solid var(--ui-btn-border,var(--border));border-radius:var(--radius-control,8px);background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);font-size:.875rem;color:var(--muted)}
.plaza-update-state .btn{flex:none;min-height:32px;padding:4px 10px}
.pearl-model-plaza{min-width:0;color:var(--text);display:grid;gap:var(--section-gap,14px)}.plaza-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px 20px}.plaza-heading-main{flex:none;min-width:0}.plaza-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.plaza-count-pill{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;border:1px solid var(--ui-badge-quiet-border,color-mix(in srgb,var(--border) 80%,transparent));background:var(--ui-badge-quiet-bg,color-mix(in srgb,var(--text) 4%,transparent));font-size:11.5px;font-weight:500;color:var(--muted);white-space:nowrap}.plaza-inline-notice{flex:1 1 320px;min-width:0;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;padding:10px 14px;border:1px solid color-mix(in srgb,var(--accent) 30%,var(--border));border-radius:var(--radius-well,10px);background:color-mix(in srgb,var(--accent) 4%,var(--surface));font-size:12px;line-height:1.5;color:var(--muted)}.plaza-inline-notice :deep(h1),.plaza-inline-notice :deep(h2),.plaza-inline-notice :deep(h3),.plaza-inline-notice :deep(h4),.plaza-inline-notice :deep(strong){margin:0;font-size:12px;font-weight:600;color:var(--text)}.plaza-inline-notice :deep(p){margin:0}.eyebrow{font-size:11.5px;font-weight:550;letter-spacing:.15em;color:var(--muted);margin-bottom:2px}.plaza-heading h1{font-family:var(--font-display);font-size:21px;font-weight:600;letter-spacing:-.03em;line-height:1.25;overflow-wrap:anywhere}.platform-search{display:flex;align-items:center;gap:9px;width:min(280px,45%);padding:9px 12px;border:1px solid var(--border);border-radius:var(--radius-control,9px);background:var(--surface);color:var(--muted)}.platform-search input{min-width:0;width:100%;background:none;outline:none;color:var(--text);font-size:12.5px}.platform-search:focus-within{outline:2px solid var(--accent);outline-offset:2px}.back-button{display:inline-flex;align-items:center;gap:7px;white-space:nowrap;font-size:12px;border:1px solid var(--border);border-radius:var(--radius-control,8px);padding:8px 12px;background:var(--surface)}.platform-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--section-gap,14px)}.platform-card{display:flex;flex-direction:column;align-items:stretch;text-align:left;min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);padding:18px 20px;background:var(--surface);box-shadow:var(--panel-shadow);transition:border-color 180ms ease,box-shadow 220ms ease,transform 240ms var(--craft-spring-soft,cubic-bezier(.22,1.12,.36,1))}.platform-card:hover{border-color:color-mix(in srgb,var(--platform-color) 40%,var(--border))}.platform-card:focus-visible,.back-button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}.platform-card-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}.platform-icon{display:grid;place-items:center;width:42px;height:42px;color:var(--platform-color);background:color-mix(in srgb,var(--platform-color) 10%,var(--surface));border:1px solid color-mix(in srgb,var(--platform-color) 22%,var(--border));border-radius:10px}.platform-arrow{color:var(--muted);transition:transform 180ms ease,color 180ms ease}.platform-card:hover .platform-arrow{transform:translate(2px,-2px);color:var(--platform-color)}.platform-card>strong{font-family:var(--font-display);font-size:18px;font-weight:600;letter-spacing:-.025em}.platform-models{display:flex;flex-wrap:wrap;align-content:flex-start;gap:6px;margin:10px 0 16px;min-height:48px;min-width:0;flex:1}.platform-model-chip{display:inline-flex;align-items:center;max-width:100%;padding:2px 8px;border-radius:var(--ui-badge-radius,6px);border:1px solid var(--ui-badge-quiet-border,color-mix(in srgb,var(--border) 78%,transparent));background:var(--ui-badge-quiet-bg,color-mix(in srgb,var(--text) 4%,transparent));color:var(--muted);font-family:var(--font-mono);font-size:11.5px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.platform-card-bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--pearl-divider,var(--border));padding-top:12px;font-size:12px;color:var(--muted)}.platform-card-bottom b{font-family:var(--font-display);font-weight:600;font-size:16.5px;color:var(--text);font-variant-numeric:tabular-nums}.platform-card-bottom>span:last-child{display:flex;align-items:center;gap:5px}.platform-summary,.anonymous-hint{font-size:12px;color:var(--muted)}.platform-summary span{margin:0 8px}.platform-description{font-size:13px;line-height:1.7;padding:15px 18px;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);color:var(--muted)}.platform-description :deep(h1),.platform-description :deep(h2),.platform-description :deep(h3),.platform-description :deep(h4),.platform-description :deep(strong){color:var(--text);font-weight:600}.platform-description :deep(p){margin:0}.platform-description :deep(p+p){margin-top:6px}.platform-description :deep(:first-child){margin-top:0}.platform-description :deep(:last-child){margin-bottom:0}.plaza-state{min-height:220px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:var(--muted);font-size:13px;border:1px dashed var(--border);border-radius:var(--radius-panel,14px)}.platform-skeleton{min-height:200px;border:1px solid color-mix(in srgb,var(--border) 48%,transparent);border-radius:var(--radius-panel,14px);background:color-mix(in srgb,var(--surface) 82%,var(--surface-soft));animation:pearl-shimmer 2.4s ease-in-out infinite}@keyframes pearl-shimmer{0%,100%{opacity:.55}50%{opacity:.85}}@keyframes pearl-plaza-fade{from{opacity:0}to{opacity:1}}.plaza-library{animation:pearl-plaza-fade 320ms var(--craft-snap,cubic-bezier(.16,1,.3,1)) backwards}:deep(.plaza-content){--theme-surface:var(--surface);--theme-surface-soft:var(--surface-soft);--theme-text:var(--text);--theme-text-secondary:var(--muted);--theme-border:var(--border);--theme-accent:var(--accent);--theme-accent-soft:var(--accent-soft)}:deep(.plaza-model-insignia),:deep(.plaza-model-sequence){display:none}:deep(.plaza-model-card){border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow)}:deep(.plaza-comparison-panel){border-radius:var(--radius-panel,14px);background:var(--surface);border-color:var(--border)}:deep(.plaza-model-grid){gap:var(--section-gap,14px)}:deep(.plaza-results-heading){font-size:12px;color:var(--muted)}
@media(max-width:1280px){.platform-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:960px){.platform-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:640px){.plaza-heading{align-items:flex-start;flex-direction:column;gap:14px}.platform-search{width:100%}.platform-grid{grid-template-columns:1fr}.platform-card{padding:20px}.platform-card-top{margin-bottom:18px}.plaza-heading h1{font-size:23px}}@media(prefers-reduced-motion:reduce){.platform-card,.platform-pill,.platform-arrow{transition:none}.platform-card:hover,.platform-card:hover .platform-arrow{transform:none}.platform-skeleton,.plaza-library{animation:none}}
.platform-card>strong{overflow-wrap:anywhere}.platform-card-bottom>span{min-width:0}.platform-card-bottom>span:last-child{white-space:nowrap}
.pearl-model-plaza{container:pearl-model-plaza / inline-size}.plaza-heading-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0}.plaza-heading-actions .platform-search{width:280px;max-width:100%}.plaza-workspace{display:grid;grid-template-columns:minmax(0,1fr);align-items:start;gap:20px;min-width:0}.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr) 336px}.plaza-library{display:grid;gap:12px;min-width:0}.plaza-platform-strip{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;min-width:0;position:relative}.plaza-strip-hint{margin:0;font-size:11.5px;color:var(--muted);white-space:nowrap}.browse-platform{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12.5px;min-width:0}@media(min-width:641px){.browse-platform{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}}.browse-platform select{width:150px;max-width:100%;min-width:0;padding:7px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text);font-size:12px}.with-comparison .platform-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
@container pearl-model-plaza (max-width:900px){.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr)}}
@media(max-width:1000px){.plaza-workspace.with-comparison{grid-template-columns:minmax(0,1fr)}}
@media(max-width:640px){.plaza-heading-actions{width:100%}.plaza-heading-actions .platform-search{width:auto;flex:1}.plaza-heading-actions .comparison-jump{flex:none}.platform-summary-row{align-items:flex-start;flex-direction:column;gap:9px}.browse-platform{width:100%}.browse-platform select{flex:1;width:auto}}
.platform-pills{display:flex;gap:8px;overflow-x:auto;padding:2px 0 4px;scrollbar-width:thin}
.platform-pill{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--muted);font-size:12px;white-space:nowrap;cursor:pointer;transition:border-color 320ms cubic-bezier(.22,1,.36,1),background-color 320ms ease,color 320ms ease,transform 320ms cubic-bezier(.22,1,.36,1)}
.platform-pill:hover{border-color:color-mix(in srgb,var(--platform-color,var(--accent)) 50%,var(--border));color:var(--text);transform:translateY(-1px)}
.platform-pill[aria-selected='true']{background:color-mix(in srgb,var(--platform-color,var(--accent)) 14%,var(--surface));border-color:color-mix(in srgb,var(--platform-color,var(--accent)) 55%,var(--border));color:var(--text);font-weight:550;box-shadow:var(--pearl-edge)}
.platform-pill small{font-size:12px;opacity:.75;font-variant-numeric:tabular-nums}
.quick-match-section{display:grid;gap:12px;padding:16px;border:1px solid color-mix(in srgb,var(--accent) 28%,var(--border));border-radius:var(--radius-panel,16px);background:color-mix(in srgb,var(--accent) 5%,var(--surface))}
.quick-match-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;color:var(--muted)}
.quick-match-heading b{color:var(--accent);font-variant-numeric:tabular-nums}
.quick-match-clear{border:0;background:none;color:var(--accent);font-size:12px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.quick-match-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:12px}
.quick-match-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--border);border-radius:var(--radius-well,12px);background:var(--surface)}
.quick-match-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.quick-match-top strong{font-size:13px;font-weight:600;overflow-wrap:anywhere}
.quick-match-offers{font-size:12.5px;color:var(--muted);white-space:nowrap}
.quick-match-groups{display:flex;flex-wrap:wrap;gap:6px}
.quick-match-tag{font-size:12.5px;padding:3px 7px;border-radius:var(--ui-badge-radius,6px);background:var(--ui-badge-quiet-bg,color-mix(in srgb,var(--text) 4%,transparent));color:var(--muted);border:1px solid var(--ui-badge-quiet-border,color-mix(in srgb,var(--border) 78%,transparent))}
.quick-match-actions{display:flex;gap:8px;margin-top:auto;padding-top:4px}
.quick-match-btn{flex:1;padding:6px 10px;border:1px solid var(--ui-btn-border,var(--border));border-radius:var(--radius-control,8px);background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);color:var(--text);font-size:12px;font-weight:500;cursor:pointer;transition:border-color 160ms,background-color 160ms,box-shadow 160ms}
.quick-match-btn:hover{border-color:var(--accent);background:var(--ui-btn-bg-hover,var(--surface));box-shadow:var(--ui-btn-shadow-hover,none)}
.quick-match-btn.is-primary{background:var(--accent);border-color:var(--accent);color:var(--surface);font-weight:500}
</style>

<style>
.pearl-model-dialog-overlay{position:fixed;inset:0;z-index:180;background:#142b3a66}.pearl-model-dialog{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:181;width:min(720px,calc(100vw - 24px));max-height:calc(100dvh - 32px);display:flex;flex-direction:column;border:1px solid var(--border);border-radius:15px;background:var(--surface);color:var(--text);box-shadow:0 24px 80px #142b3a30;--theme-surface:var(--surface);--theme-surface-soft:var(--surface-soft);--theme-text:var(--text);--theme-text-secondary:var(--muted);--theme-border:var(--border);--theme-accent:var(--accent)}.pearl-model-dialog>header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 18px;border-bottom:1px solid var(--border)}.pearl-model-dialog>header>div{min-width:0}.pearl-model-dialog h2{font-size:15px;font-weight:550;overflow-wrap:anywhere}.pearl-model-dialog-body{min-height:0;overflow:auto;padding:16px}.pearl-model-dialog-body .plaza-model-card{border:0}.pearl-model-dialog-body .plaza-model-header{display:none}
</style>
