<template>
  <div class="pearl-available" :aria-busy="loading">
    <div class="pearl-account-surface channel-view-toolbar">
      <slot name="search" />
      <div class="platform-tabs" role="group" :aria-label="t('availableChannels.columns.platform')"><button type="button" :aria-pressed="selected === ''" @click="selected = ''">{{ t('workspace.allChannels') }}</button><button v-for="platform in platforms" :key="platform" type="button" :aria-pressed="selected === platform" @click="selected = platform"><PlatformIcon :platform="platform as GroupPlatform" size="sm" />{{ platformMeta(platform).label }}</button></div>
      <div class="channel-toolbar-right">
        <slot name="count" />
        <button type="button" class="view-toggle" :aria-pressed="compare" @click="compare = !compare"><ListFilter v-if="compare" :size="14" /><LayoutGrid v-else :size="14" />{{ t(compare ? 'workspace.allChannels' : 'workspace.compare') }}</button>
      </div>
    </div>
    <div v-if="loading && !rows.length" class="channel-skeleton-grid" role="status" :aria-label="t('common.loading')">
      <div v-for="n in 4" :key="n" class="channel-skeleton-card" aria-hidden="true">
        <div class="channel-skeleton-head"><span class="channel-sk-icon" /><div class="channel-sk-lines"><span style="width:52%" /><span style="width:32%" /></div></div>
        <span class="channel-sk-bar" style="width:86%" />
        <div class="channel-sk-chips"><span /><span /><span /></div>
      </div>
    </div>
    <div v-else-if="error || !rows.length" class="channel-state"><p :role="error ? 'alert' : undefined">{{ t(error ? 'workspace.loadFailed' : filtered ? 'workspace.noResults' : 'availableChannels.empty') }}</p><button v-if="error || filtered" type="button" class="btn btn-secondary" :disabled="loading" @click="$emit('recover')">{{ t(error ? 'workspace.retry' : 'common.reset') }}</button></div>
    <Transition v-else name="pearl-view" mode="out-in">
      <div v-if="compare" key="compare" class="pearl-account-surface overflow-hidden">
        <AvailableChannelsTable :columns="columns" :rows="selectedRows" :loading="loading" :user-group-rates="rates" pricing-key-prefix="availableChannels.pricing" :no-pricing-label="t('availableChannels.noPricing')" :no-models-label="t('availableChannels.noModels')" :empty-label="t('availableChannels.empty')" />
      </div>
      <div v-else key="cards" class="channel-grid">
        <article v-for="(row,index) in sections" :key="cardKey(row, index)" class="pearl-account-surface channel-card">
          <header>
            <span class="channel-platform" :style="{ color: platformMeta(row.section.platform).color }"><PlatformIcon :platform="row.section.platform as GroupPlatform" size="lg" /></span>
            <div><h2>{{ row.name }}</h2><span>{{ platformMeta(row.section.platform).label }}</span></div>
            <small>{{ row.section.supported_models.length }} {{ t('dashboard.model') }}</small>
          </header>
          <p v-if="row.description" class="channel-description">{{ row.description }}</p>
          <ChannelGroupList :groups="row.section.groups" :rates="rates" />
          <div class="channel-models">
            <SupportedModelChip v-for="model in visibleModels(row, index)" :key="model.name" :model="model" :show-platform="false" :platform-hint="row.section.platform" :no-pricing-label="t('availableChannels.noPricing')" />
            <button
              v-if="row.section.supported_models.length > MODEL_COLLAPSE_LIMIT"
              type="button"
              class="channel-models-toggle"
              @click="toggleExpand(cardKey(row, index))"
            >
              {{ expandedCards.has(cardKey(row, index)) ? (isZh ? '收起' : 'Less') : `+${row.section.supported_models.length - MODEL_COLLAPSE_LIMIT} ${isZh ? '更多' : 'more'}` }}
            </button>
            <span v-if="!row.section.supported_models.length">{{ t('availableChannels.noModels') }}</span>
          </div>
        </article>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LayoutGrid, ListFilter } from '@lucide/vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import AvailableChannelsTable from '@/components/channels/AvailableChannelsTable.vue'
import ChannelGroupList from '@/components/channels/ChannelGroupList.vue'
import SupportedModelChip from '@/components/channels/SupportedModelChip.vue'
import { platformMeta } from '@/ui/pearl/lib/platforms'
import type { UserAvailableChannel } from '@/api/channels'
import type { GroupPlatform } from '@/types'

const props = defineProps<{ rows: UserAvailableChannel[]; rates: Record<number, number>; loading: boolean; error: boolean; filtered: boolean; columns: { name: string; description: string; platform: string; groups: string; supportedModels: string } }>()
defineEmits<{ recover: [] }>()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const MODEL_COLLAPSE_LIMIT = 6
const selected = ref('')
const compare = ref(false)
const expandedCards = reactive(new Set<string>())
const platforms = computed(() => [...new Set(props.rows.flatMap(row => row.platforms.map(section => section.platform)))])
watch(platforms, values => { if (selected.value && !values.includes(selected.value)) selected.value = '' })
const selectedRows = computed(() => props.rows.map(row => ({ ...row, platforms: row.platforms.filter(section => !selected.value || section.platform === selected.value) })).filter(row => row.platforms.length))
const sections = computed(() => selectedRows.value.flatMap(row => row.platforms.map(section => ({ name: row.name, description: row.description, section }))))
const cardKey = (row: { name: string; section: { platform: string } }, index: number) => `${row.name}-${row.section.platform}-${index}`
function visibleModels(row: { name: string; section: { platform: string; supported_models: UserAvailableChannel['platforms'][number]['supported_models'] } }, index: number) {
  const models = row.section.supported_models
  if (expandedCards.has(cardKey(row, index)) || models.length <= MODEL_COLLAPSE_LIMIT) return models
  return models.slice(0, MODEL_COLLAPSE_LIMIT)
}
function toggleExpand(key: string) {
  if (expandedCards.has(key)) expandedCards.delete(key)
  else expandedCards.add(key)
}
</script>

<style scoped>
.pearl-available{min-width:0;display:grid;gap:var(--section-gap,14px);padding:0}
.channel-view-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;padding:11px 16px}
.platform-tabs{display:flex;gap:5px;overflow-x:auto;min-width:0;flex:1 1 auto;padding:2px 0}
.channel-toolbar-right{display:flex;align-items:center;gap:10px;margin-left:auto;flex:none}
.platform-tabs button,.view-toggle{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;height:32px;padding:0 10px;border:1px solid var(--border);border-radius:999px;background:var(--surface);font-size:12px;color:var(--muted);transition:border-color 140ms ease,background-color 140ms ease,color 140ms ease}
.platform-tabs button[aria-pressed=true]{background:var(--accent-soft);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 32%,var(--border))}
.channel-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--section-gap,14px);align-items:stretch}
.channel-card{min-width:0;padding:18px 20px;border-radius:var(--radius-panel,14px);display:flex;flex-direction:column;gap:12px}
.channel-card header{display:flex;align-items:center;gap:11px}
.channel-platform{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;border:1px solid var(--ui-btn-border,var(--border));background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);flex:none}
.channel-card header>div{min-width:0;flex:1}
.channel-card h2{font-family:var(--font-display);font-size:15.5px;font-weight:600;overflow-wrap:anywhere}
.channel-card header>div>span,.channel-card header>small{font-size:12px;color:var(--muted)}
.channel-card header>small{white-space:nowrap;font-family:var(--font-mono,monospace)}
.channel-description{font-size:12px;color:var(--muted);line-height:1.6;overflow-wrap:anywhere}
.channel-models{display:flex;align-items:flex-start;flex-wrap:wrap;gap:7px;margin-top:auto;border-top:1px solid var(--pearl-divider,var(--border));padding-top:12px;font-size:12px;color:var(--muted)}
.channel-models-toggle{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;border:0;background:var(--accent-soft);color:var(--accent);font-size:11.5px;font-weight:550;cursor:pointer;transition:opacity 140ms ease}
.channel-models-toggle:hover{opacity:.85}
.channel-state{display:grid;gap:18px;justify-items:center;align-content:center;min-height:240px;border:1px dashed var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);font-size:12px;color:var(--muted)}
.pearl-available button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
@media(max-width:820px){.channel-grid{grid-template-columns:1fr}}
@media(max-width:560px){.channel-card{padding:16px}.channel-card header{flex-wrap:wrap}.channel-card header>small{margin-left:auto}}
.channel-skeleton-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.channel-skeleton-card{padding:20px;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);display:flex;flex-direction:column;gap:14px}
.channel-skeleton-head{display:flex;align-items:center;gap:11px}
.channel-sk-icon{width:38px;height:38px;border-radius:11px;background:color-mix(in srgb,var(--text) 7%,transparent);animation:channel-sk-pulse 1.5s ease-in-out infinite}
.channel-sk-lines{flex:1;display:grid;gap:6px}
.channel-sk-lines span,.channel-sk-bar,.channel-sk-chips span{display:block;height:12px;border-radius:6px;background:color-mix(in srgb,var(--text) 7%,transparent);animation:channel-sk-pulse 1.5s ease-in-out infinite}
.channel-sk-chips{display:flex;gap:8px;padding-top:12px;border-top:1px solid var(--border)}
.channel-sk-chips span{width:76px;height:22px;border-radius:999px}
@keyframes channel-sk-pulse{0%,100%{opacity:.55}50%{opacity:.95}}
@media(max-width:820px){.channel-skeleton-grid{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){.channel-sk-icon,.channel-sk-lines span,.channel-sk-bar,.channel-sk-chips span{animation:none}}
.channel-models :deep(.supported-model-chip),.channel-models :deep(.supported-model-chip-trigger){min-width:0;max-width:100%;overflow-wrap:anywhere;white-space:normal}
</style>
