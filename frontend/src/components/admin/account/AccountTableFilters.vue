<template>
  <div class="account-filters" @keydown.esc.stop="closeAdvancedFilters">
    <SearchInput
      :model-value="searchQuery"
      :placeholder="t('admin.accounts.searchAccounts')"
      class="account-filter-search"
      @update:model-value="$emit('update:searchQuery', $event)"
      @search="$emit('change')"
    />
    <Select :model-value="filters.platform" class="account-filter-platform" :options="pOpts" :aria-label="t('admin.accounts.allPlatforms')" @update:model-value="updatePlatform" @change="$emit('change')" />
    <Select :model-value="filters.status" class="account-filter-status" :options="sOpts" :aria-label="t('admin.accounts.allStatus')" @update:model-value="updateStatus" @change="$emit('change')" />

    <button
      ref="advancedTrigger"
      type="button"
      class="btn btn-secondary account-filter-more"
      data-testid="account-more-filters"
      :aria-expanded="showAdvancedFilters"
      :aria-controls="advancedFiltersId"
      @click="showAdvancedFilters = !showAdvancedFilters"
    >
      <SlidersHorizontal :size="14" aria-hidden="true" />
      <span>{{ t('common.more') }}{{ t('common.filter') }}</span>
      <span v-if="activeAdvancedFilterCount" class="account-filter-count">{{ activeAdvancedFilterCount }}</span>
      <ChevronDown :size="13" class="account-filter-chevron" aria-hidden="true" />
    </button>

    <div :id="advancedFiltersId" class="account-filter-secondary" :data-open="showAdvancedFilters" data-testid="account-advanced-filters">
      <div class="account-filter-field account-filter-type">
        <label>{{ t('admin.accounts.allTypes') }}</label>
        <Select :model-value="filters.type" :options="tOpts" :aria-label="t('admin.accounts.allTypes')" @update:model-value="updateType" @change="$emit('change')" />
      </div>
      <div class="account-filter-field account-filter-privacy">
        <label>{{ t('admin.accounts.allPrivacyModes') }}</label>
        <Select :model-value="filters.privacy_mode" :options="privacyOpts" :aria-label="t('admin.accounts.allPrivacyModes')" @update:model-value="updatePrivacyMode" @change="$emit('change')" />
      </div>
      <div class="account-filter-field account-filter-group">
        <label>{{ t('admin.accounts.allGroups') }}</label>
        <Select :model-value="filters.group" :options="gOpts" :aria-label="t('admin.accounts.allGroups')" @update:model-value="updateGroup" @change="$emit('change')" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, SlidersHorizontal } from '@lucide/vue'
import Select from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import type { AdminGroup } from '@/types'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'

const props = defineProps<{ searchQuery: string; filters: Record<string, any>; groups?: AdminGroup[] }>()
const emit = defineEmits(['update:searchQuery', 'update:filters', 'change'])
const { t } = useI18n()
const showAdvancedFilters = ref(false)
const advancedTrigger = ref<HTMLButtonElement | null>(null)
const advancedFiltersId = `account-filters-${useId()}`
const activeAdvancedFilterCount = computed(() => ['type', 'privacy_mode', 'group'].filter((key) => {
  const value = props.filters[key]
  return value !== '' && value !== null && value !== undefined
}).length)

async function closeAdvancedFilters() {
  if (!showAdvancedFilters.value) return
  showAdvancedFilters.value = false
  await nextTick()
  advancedTrigger.value?.focus()
}

const updatePlatform = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, platform: value }) }
const updateType = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, type: value }) }
const updateStatus = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, status: value }) }
const updatePrivacyMode = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, privacy_mode: value }) }
const updateGroup = (value: string | number | boolean | null) => { emit('update:filters', { ...props.filters, group: value }) }
const pOpts = computed(() => [{ value: '', label: t('admin.accounts.allPlatforms') }, ...CONCRETE_PLATFORM_OPTIONS])
const tOpts = computed(() => [{ value: '', label: t('admin.accounts.allTypes') }, { value: 'oauth', label: t('admin.accounts.oauthType') }, { value: 'setup-token', label: t('admin.accounts.setupToken') }, { value: 'apikey', label: t('admin.accounts.apiKey') }, { value: 'bedrock', label: 'AWS Bedrock' }])
const sOpts = computed(() => [{ value: '', label: t('admin.accounts.allStatus') }, { value: 'active', label: t('admin.accounts.status.active') }, { value: 'inactive', label: t('admin.accounts.status.inactive') }, { value: 'error', label: t('admin.accounts.status.error') }, { value: 'rate_limited', label: t('admin.accounts.status.rateLimited') }, { value: 'temp_unschedulable', label: t('admin.accounts.status.tempUnschedulable') }, { value: 'unschedulable', label: t('admin.accounts.status.unschedulable') }])
const privacyOpts = computed(() => [
  { value: '', label: t('admin.accounts.allPrivacyModes') },
  { value: '__unset__', label: t('admin.accounts.privacyUnset') },
  { value: 'training_off', label: 'Privacy' },
  { value: 'training_set_cf_blocked', label: 'CF' },
  { value: 'training_set_failed', label: 'Fail' }
])
const gOpts = computed(() => [
  { value: '', label: t('admin.accounts.allGroups') },
  { value: 'ungrouped', label: t('admin.accounts.ungroupedGroup') },
  ...(props.groups || []).map(g => ({ value: String(g.id), label: g.name }))
])
</script>

<style scoped>
.account-filters{display:grid;grid-template-columns:minmax(140px,1.35fr) repeat(5,minmax(88px,1fr));align-items:start;gap:8px;width:100%;min-width:0}
.account-filters>*{min-width:0}
.account-filter-search{order:0}
.account-filter-platform{order:1}
.account-filter-type{order:2}
.account-filter-status{order:3}
.account-filter-privacy{order:4}
.account-filter-group{order:5}
.account-filter-secondary{display:contents}
.account-filter-field{min-width:0}
.account-filter-field>label{display:none}
.account-filter-more{display:none;justify-content:center;gap:5px;max-width:100%;min-width:0;min-height:35px;padding-inline:8px}
.account-filter-count{display:grid;place-items:center;min-width:16px;height:16px;padding-inline:4px;border-radius:4px;background:var(--surface-soft);color:var(--accent);font-size:10px;font-variant-numeric:tabular-nums}
.account-filter-chevron{flex:none;transition:transform .16s ease}
.account-filter-more[aria-expanded=true] .account-filter-chevron{transform:rotate(180deg)}
@container resources (max-width:1280px){
  .account-filters{grid-template-columns:minmax(130px,1.25fr) repeat(2,minmax(90px,1fr)) auto}
  .account-filter-status{order:2}
  .account-filter-more{display:inline-flex;order:3}
  .account-filter-secondary{display:none;order:4;grid-column:1/-1;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding-top:12px;border-top:1px solid var(--border)}
  .account-filter-secondary[data-open=true]{display:grid}
  .account-filter-field{display:grid;gap:6px;order:0}
  .account-filter-field>label{display:block;color:var(--muted);font-size:10px;line-height:1.4;overflow-wrap:anywhere}
}
@container resources (max-width:540px){
  .account-filters{grid-template-columns:repeat(2,minmax(0,1fr)) auto}
  .account-filter-search{grid-column:1/-1}
  .account-filter-secondary{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .account-filter-group{grid-column:1/-1}
  .account-filter-more{padding-inline:7px}
  .account-filter-chevron{display:none}
}
@media (prefers-reduced-motion:reduce){.account-filter-chevron{transition:none}}
</style>
