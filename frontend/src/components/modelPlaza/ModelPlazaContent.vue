<template>
  <div class="plaza-content space-y-3.5" :class="{ 'plaza-external-comparison': externalComparison }" data-composition="pearl">
    <!-- 页头(独立形态下展示标题;后台形态 AppHeader 已有页面标题) -->
    <div v-if="!embedded">
      <h1 class="text-2xl font-bold tracking-tight text-gray-900 dark:text-white sm:text-3xl">{{ t('modelPlaza.title') }}</h1>
      <p v-if="!isBrandedJourney" class="mt-1.5 text-sm text-gray-500 dark:text-dark-400">{{ t('modelPlaza.description') }}</p>
    </div>

    <!-- 全局价格说明(管理员配置,Markdown) -->
    <div
      v-if="descriptionHtml && !hideDescription"
      class="plaza-description rounded-xl border border-gray-100 bg-white px-4 py-2.5 text-xs shadow-card dark:border-dark-700/50 dark:bg-dark-800/50"
      v-html="descriptionHtml"
    ></div>

    <!-- 未登录提示 -->
    <p
      v-if="!isAuthenticated && !hideAnonymousHint"
      class="flex items-center gap-1.5 text-xs text-gray-400 dark:text-dark-500"
    >
      <Icon name="infoCircle" size="xs" class="h-3.5 w-3.5" />
      {{ t('modelPlaza.anonymousHint') }}
    </p>

    <!-- 加载/错误/空 -->
    <div v-if="loading" role="status" class="flex min-h-[240px] items-center justify-center">
      <div aria-hidden="true" class="h-8 w-8 animate-spin rounded-full border-2 border-primary-600/25 border-t-primary-600 dark:border-primary-400/25 dark:border-t-primary-400"></div>
      <span class="sr-only">{{ t('common.loading') }}</span>
    </div>
    <div
      v-else-if="error"
      role="alert"
      class="rounded-2xl border border-red-200 bg-red-50 px-5 py-8 text-center text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
    >
      <p>{{ t('modelPlaza.loadFailed') }}</p>
      <component :is="journey ? OhlAction : 'button'" type="button" class="mt-4" :class="journey ? '' : 'btn btn-primary'" @click="$emit('retry')">
        {{ t('common.tryAgain') }}
      </component>
    </div>
    <template v-else>
      <!-- 筛选区:平台 → 分组 → 倍率 -->
      <PlazaFilterBar
        :platforms="platforms"
        :groups="groupOptions"
        :rates="rates"
        :platform="selectedPlatform"
        :group-id="selectedGroupId"
        :rate="selectedRate"
        :search="searchQuery"
        @update:platform="selectedPlatform = $event"
        @update:group-id="selectedGroupId = $event"
        @update:rate="selectedRate = $event"
        @update:search="searchQuery = $event"
      />

      <template v-if="modelCards.length > 0">
        <div class="plaza-results-heading">
          <p>{{ t('modelPlaza.cards.modelCount', { count: modelCards.length, groups: filteredGroups.length }) }}</p>
          <div class="plaza-results-controls">
            <button
              v-if="viewMode === 'list' && hasMultiGroupCards"
              type="button"
              class="plaza-view-toggle-btn"
              :aria-pressed="expandAllGroups"
              @click="expandAllGroups = !expandAllGroups"
            >
              {{ expandAllGroups ? '仅看最优档' : '展开全部分组' }}
            </button>
            <div v-if="journey" class="plaza-view-switch" role="group" aria-label="切换展示方式">
              <button
                type="button"
                class="plaza-view-switch-btn"
                :aria-pressed="viewMode === 'list'"
                @click="viewMode = 'list'"
              >
                <List :size="13" />
                <span>列表对比</span>
              </button>
              <button
                type="button"
                class="plaza-view-switch-btn"
                :aria-pressed="viewMode === 'card'"
                @click="viewMode = 'card'"
              >
                <LayoutGrid :size="13" />
                <span>卡片</span>
              </button>
            </div>
            <p v-if="!isBrandedJourney">{{ t('modelPlaza.cards.comparisonHint') }}</p>
          </div>
        </div>
        <div class="plaza-browse-layout" :class="{ 'plaza-has-selection': selectedCard }">
          <PlazaModelComparisonTable
            v-if="viewMode === 'list'"
            :cards="modelCards.slice(0, visibleCount)"
            :external-comparison="externalComparison"
            :comparison-keys="comparisonKeys"
            :selected-name="selectedName"
            :detail-id="externalComparison ? 'pearl-model-comparison' : detailId"
            :expand-all="expandAllGroups"
            @select="(card, event) => externalComparison ? $emit('compare', card) : openComparison(card.name, event)"
            @inspect="(card, event) => $emit('inspect', card, event)"
            @connect="connectOffer"
          />
          <div v-else class="plaza-model-grid">
            <PlazaModelCard v-for="(card, index) in modelCards.slice(0, visibleCount)" :key="card.name" :card="card" :compact="journey" :hide-rate-note="isBrandedJourney" :sequence="isBrandedJourney ? index + 1 : undefined" :selected="externalComparison ? card.offers.every(offer => comparisonKeys.includes(offer.key)) : selectedName === card.name" :detail-id="externalComparison ? 'pearl-model-comparison' : detailId" :add-to-comparison="externalComparison" @select="externalComparison ? $emit('compare', card) : openComparison(card.name, $event)" @inspect="$emit('inspect', card, $event)" />
          </div>
          <aside v-if="selectedCard" :id="detailId" ref="comparisonPanel" tabindex="-1" class="plaza-comparison-panel" :aria-label="t('modelJourney.comparisonFor', { model: selectedCard.name })" @keydown.esc.stop="closeComparison">
            <div class="plaza-comparison-toolbar"><span>{{ t('modelJourney.offerComparison') }}</span><component :is="journey ? OhlAction : 'button'" type="button" variant="secondary" class="plaza-close-comparison" @click="closeComparison">{{ t('modelJourney.close') }} <span aria-hidden="true">×</span></component></div>
            <p class="plaza-comparison-note">{{ t('modelJourney.availabilityNote') }}</p>
            <PlazaModelCard :key="selectedCard.name" :card="selectedCard" connectable @connect="connectOffer" />
          </aside>
        </div>
        <div v-if="visibleCount < modelCards.length" class="flex justify-center">
          <component :is="journey ? OhlAction : 'button'" type="button" variant="secondary" class="plaza-more-models-btn" :class="journey ? '' : 'btn btn-secondary'" @click="visibleCount += 24">{{ t('modelPlaza.cards.moreModels') }}</component>
        </div>
      </template>
      <div
        v-else
        class="rounded-2xl border border-dashed border-gray-300 px-5 py-12 text-center text-sm text-gray-500 dark:border-dark-600 dark:text-dark-400"
      >
        <p>{{ filtersActive ? t('modelPlaza.noSearchResult') : t('modelPlaza.empty') }}</p>
        <component v-if="filtersActive" :is="journey ? OhlAction : 'button'" type="button" variant="secondary" class="mt-4" :class="journey ? '' : 'btn btn-secondary'" @click="resetFilters">
          {{ t('common.reset') }}
        </component>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { LayoutGrid, List } from '@lucide/vue'
import Icon from '@/components/icons/Icon.vue'
import OhlAction from '@/components/theme/OhlAction.vue'
import PlazaFilterBar from './PlazaFilterBar.vue'
import PlazaModelCard from './PlazaModelCard.vue'
import PlazaModelComparisonTable from './PlazaModelComparisonTable.vue'
import { aggregateModelCards, modelRate, type ModelCard, type ModelOffer } from './modelCards'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'
import { useAuthStore } from '@/stores/auth'

const props = withDefaults(defineProps<{
  response: ModelPlazaResponse | null
  loading: boolean
  error?: boolean
  /** 后台内嵌形态(AppLayout 内):隐藏页头。 */
  embedded?: boolean
  journey?: boolean
  externalComparison?: boolean
  hideDescription?: boolean
  hideAnonymousHint?: boolean
  comparisonKeys?: string[]
}>(), { journey: true, externalComparison: false, hideDescription: false, hideAnonymousHint: false, comparisonKeys: () => [] })

defineEmits<{ retry: []; compare: [card: ModelCard]; inspect: [card: ModelCard, event: MouseEvent] }>()

const { t } = useI18n()
const router = useRouter()
const authStore = useAuthStore()
const isBrandedJourney = computed(() => props.journey)
const isAuthenticated = computed(() => authStore.isAuthenticated)

const selectedPlatform = ref<string>('all')
const selectedGroupId = ref<number | 'all'>('all')
const selectedRate = ref<number | 'all'>('all')
const searchQuery = ref('')
const visibleCount = ref(24)
const viewMode = ref<'list' | 'card'>(props.journey ? 'list' : 'card')
const expandAllGroups = ref(false)
const selectedName = ref<string | null>(null)
const comparisonPanel = ref<HTMLElement | null>(null)
const detailId = 'plaza-offer-comparison'
let selectionTrigger: HTMLElement | null = null
async function openComparison(name: string, event: MouseEvent) {
  selectionTrigger = event.currentTarget as HTMLElement
  selectedName.value = name
  await nextTick()
  comparisonPanel.value?.focus({ preventScroll: true })
  comparisonPanel.value?.scrollIntoView?.({ behavior: 'auto', block: 'nearest' })
}
function closeComparison() {
  selectedName.value = null
  selectionTrigger?.focus({ preventScroll: true })
}
function connectOffer(offer: ModelOffer) {
  const target = { path: '/keys/connect', query: { model: offer.model.name, group: String(offer.group.id) } }
  if (isAuthenticated.value) void router.push(target)
  else void router.push({ path: '/login', query: { redirect: router.resolve(target).fullPath } })
}

const filtersActive = computed(() =>
  selectedPlatform.value !== 'all' || selectedGroupId.value !== 'all' ||
  selectedRate.value !== 'all' || searchQuery.value.trim() !== ''
)

function resetFilters() {
  selectedPlatform.value = 'all'
  selectedGroupId.value = 'all'
  selectedRate.value = 'all'
  searchQuery.value = ''
}

const descriptionHtml = computed(() => {
  const md = props.response?.description?.trim()
  if (!md) return ''
  return DOMPurify.sanitize(marked.parse(md) as string)
})

/** 生效倍率 = 用户专属倍率 ?? 分组默认倍率。 */
function effectiveRate(g: ModelPlazaGroup): number {
  return g.user_rate_multiplier ?? g.rate_multiplier
}

const platforms = computed(() =>
  [...new Set((props.response?.groups ?? []).map((g) => g.platform).filter(Boolean))].sort()
)

const groupOptions = computed(() =>
  (props.response?.groups ?? []).map((g) => ({
    id: g.id,
    name: g.name,
    platform: g.platform,
    rate: effectiveRate(g),
    rates: [...new Set(g.models.map((model) => modelRate(g, model)))]
  }))
)

/** 全量生效倍率;当前组合下不可用的项由 FilterBar 置灰而非隐藏。 */
const rates = computed(() =>
  [...new Set((props.response?.groups ?? []).flatMap((group) => group.models.map((model) => modelRate(group, model))))].sort((a, b) => a - b)
)

/** 数据刷新后选中的倍率可能不复存在,重置为全部。 */
watch(rates, (list) => {
  if (selectedRate.value !== 'all' && !list.includes(selectedRate.value)) {
    selectedRate.value = 'all'
  }
})

const filteredGroups = computed(() => {
  let groups = props.response?.groups ?? []
  if (selectedPlatform.value !== 'all') {
    groups = groups.filter((g) => g.platform === selectedPlatform.value)
  }
  if (selectedGroupId.value !== 'all') {
    groups = groups.filter((g) => g.id === selectedGroupId.value)
  }
  // 倍率与搜索都按具体模型筛选；同组的图片模型可使用独立倍率。
  const q = searchQuery.value.trim().toLowerCase()
  groups = groups
    .map((group) => ({ ...group, models: group.models.filter((model) =>
      (selectedRate.value === 'all' || modelRate(group, model) === selectedRate.value) &&
      (!q || model.name.toLowerCase().includes(q))
    ) }))
    .filter((group) => group.models.length > 0)
  // 专属倍率会改变生效值,不能只依赖后端按默认倍率的排序。
  return [...groups].sort(
    (a, b) => effectiveRate(a) - effectiveRate(b) || a.name.localeCompare(b.name)
  )
})

const modelCards = computed(() => aggregateModelCards(filteredGroups.value))
const hasMultiGroupCards = computed(() => modelCards.value.some((card) => card.offers.length > 1))
const selectedCard = computed(() => props.journey ? modelCards.value.find((card) => card.name === selectedName.value) : undefined)
watch(modelCards, (cards) => { if (!cards.some((card) => card.name === selectedName.value)) selectedName.value = null })
watch([selectedPlatform, selectedGroupId, selectedRate, searchQuery], () => { visibleCount.value = 24; selectedName.value = null })
</script>

<style scoped>
.plaza-journey-intro { padding: 20px 0 8px; color: var(--theme-text, #111827); }
.plaza-journey-kicker { color: var(--theme-text-secondary, #64748b); font: 11px ui-monospace, monospace; letter-spacing: .14em; }
.plaza-journey-title { margin-top: 12px; font-size: clamp(24px, 3vw, 36px); font-weight: 750; line-height: 1.2; letter-spacing: -.04em; }
.plaza-journey-steps { display: flex; flex-wrap: wrap; gap: 12px 30px; margin-top: 20px; font-size: 13px; }
.plaza-journey-steps li { display: flex; gap: 9px; align-items: center; }
.plaza-journey-steps span { font: 11px ui-monospace, monospace; color: var(--theme-accent, #0f766e); }
.plaza-browse-layout { display: grid; gap: 20px; align-items: start; }
.plaza-browse-layout.plaza-has-selection { grid-template-columns: minmax(240px, 1fr) minmax(360px, 1.15fr); }
.plaza-comparison-panel { position: sticky; top: calc(var(--workspace-header, 0px) + 16px); min-width: 0; padding: 14px; border: 1px solid var(--theme-border, #cbd5e1); background: var(--theme-surface-soft, #f8fafc); border-radius: var(--theme-radius-panel, 18px); color: var(--theme-text, #111827); }
.plaza-comparison-panel:focus-visible { outline: 2px solid var(--theme-accent, #0f766e); outline-offset: 3px; }
.plaza-comparison-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 12px; font-weight: 650; }
.plaza-comparison-note { margin: 0 0 14px; color: var(--theme-text-secondary, #64748b); font-size: 12px; line-height: 1.6; }
@media (max-width: 760px) { .plaza-browse-layout.plaza-has-selection { grid-template-columns: minmax(0, 1fr); } .plaza-comparison-panel { position: static; grid-row: 1; } }

.plaza-model-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); gap: 18px; align-items: start; }
.plaza-results-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 18px; font-size: 12px; color: var(--theme-text-secondary, #64748b); }
.plaza-results-heading p:first-child { font-weight: 650; }
.plaza-results-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.plaza-view-toggle-btn { padding: 5px 10px; border: 1px solid var(--theme-border, #e2e8f0); border-radius: 8px; background: var(--theme-surface, #fff); color: var(--theme-text-secondary, #64748b); font-size: 11.5px; font-weight: 550; cursor: pointer; transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease; }
.plaza-view-toggle-btn:hover, .plaza-view-toggle-btn[aria-pressed='true'] { border-color: var(--theme-accent, #0b66e4); color: var(--theme-accent, #0b66e4); background: color-mix(in srgb, var(--theme-accent, #0b66e4) 8%, var(--theme-surface, #fff)); }
.plaza-view-switch { display: inline-flex; padding: 2px; border: 1px solid var(--theme-border, #e2e8f0); border-radius: 9px; background: var(--theme-surface-soft, #f8fafc); gap: 2px; }
.plaza-view-switch-btn { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--theme-text-secondary, #64748b); font-size: 11.5px; font-weight: 550; cursor: pointer; transition: background-color 140ms ease, color 140ms ease; }
.plaza-view-switch-btn[aria-pressed='true'] { background: var(--theme-surface, #fff); color: var(--theme-text, #111827); font-weight: 620; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08); }
.dark .plaza-results-heading { color: var(--theme-text-secondary, #b6c2d3); }
.plaza-description {
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.plaza-description :deep(h1),
.plaza-description :deep(h2),
.plaza-description :deep(h3) {
  @apply mb-2 mt-3 font-semibold text-gray-900 first:mt-0 dark:text-white;
}

.plaza-description :deep(p) {
  @apply mb-2 text-gray-700 last:mb-0 dark:text-dark-200;
}

.plaza-description :deep(a) {
  @apply text-primary-600 underline underline-offset-4 hover:text-primary-700 dark:text-primary-300;
}

.plaza-description :deep(ul) {
  @apply mb-2 list-disc pl-5;
}

.plaza-description :deep(ol) {
  @apply mb-2 list-decimal pl-5;
}

.plaza-description :deep(li) {
  @apply mb-0.5 text-gray-700 dark:text-dark-200;
}

.plaza-description :deep(code) {
  @apply rounded bg-gray-100 px-1.5 py-0.5 font-mono text-xs dark:bg-dark-800;
}

.plaza-description :deep(blockquote) {
  @apply my-2 border-l-4 border-gray-300 pl-3 text-gray-600 dark:border-dark-600 dark:text-dark-300;
}

/* The directory changes its composition, while offers keep the same data model. */
.plaza-content[data-composition] { --plaza-page-pad: 24px; --plaza-page-line: var(--theme-border, #d8e1e8); --plaza-page-soft: var(--theme-surface-soft, #f3f6f8); }
.plaza-content[data-composition] .plaza-journey-intro { padding: 24px; border: 1px solid var(--plaza-page-line); background: var(--theme-surface, #fff); }
.plaza-content[data-composition] .plaza-journey-title { max-width: 22em; overflow-wrap: anywhere; }
.plaza-content[data-composition] .plaza-browse-layout { gap: 24px; }
.plaza-content[data-composition] .plaza-comparison-panel { padding: var(--plaza-page-pad); }
.plaza-content[data-composition] .plaza-comparison-toolbar { align-items: start; flex-wrap: wrap; margin-bottom: 18px; }
.plaza-content[data-composition] .plaza-comparison-toolbar > span { padding-top: 10px; overflow-wrap: anywhere; }
.plaza-directory-guide { position: sticky; top: calc(var(--workspace-header, 100px) + 24px); min-width: 0; padding: var(--plaza-page-pad); border: 1px solid var(--plaza-page-line); background: var(--plaza-page-soft); color: var(--theme-text); }
.plaza-directory-instrument { height: 180px; margin-bottom: 24px; }
.plaza-directory-instrument > * { width: 100%; height: 100%; }
.plaza-directory-guide h2 { margin: 12px 0; font-size: 20px; font-weight: 700; }
.plaza-directory-guide > p:not(.plaza-journey-kicker) { font-size: 13px; line-height: 1.8; color: var(--theme-text-secondary); }
.plaza-directory-note { margin-top: 24px; padding-top: 24px; border-top: 1px solid var(--plaza-page-line); }
.plaza-content[data-composition] :deep(.plaza-model-header) { padding: var(--plaza-page-pad); }
.plaza-content[data-composition] :deep(.plaza-model-preview) { padding: var(--plaza-page-pad); }
.plaza-content[data-composition] :deep(.plaza-model-offer) { padding: var(--plaza-page-pad) var(--plaza-page-pad) 0; }
@media (min-width: 1100px) {
}
@media (max-width: 1099px) {
  .plaza-directory-guide { display: none; }
}
@media (max-width: 760px) {
  .plaza-content[data-composition] .plaza-browse-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 639px) {
  .plaza-content[data-composition] { --plaza-page-pad: 18px; }
  .plaza-content[data-composition] .plaza-journey-intro { padding: 18px; }
  .plaza-content[data-composition] .plaza-model-grid { grid-template-columns: minmax(0, 1fr); }
  .plaza-content[data-composition] .plaza-comparison-panel { padding: 18px; }
}
.plaza-content.plaza-external-comparison .plaza-browse-layout{grid-template-columns:minmax(0,1fr)}
</style>
