<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { GitBranch, X } from '@lucide/vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import { useAppStore } from '@/stores/app'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import PearlGroupBadge from './PearlGroupBadge.vue'
import type { KeyGroupOption } from './groupOptions'

const props = defineProps<{
  enabled: boolean
  selectedIds: number[]
  groups: KeyGroupOption[]
  primaryId: number | null
  higherRateConfirmed?: boolean
  disabled?: boolean
  loading?: boolean
  error?: string
  notice?: string
}>()
const emit = defineEmits<{
  'update:enabled': [value: boolean]
  'update:selectedIds': [ids: number[]]
  'update:higherRateConfirmed': [value: boolean]
}>()
const { t } = useI18n()
const appStore = useAppStore()
const primary = computed(() => props.groups.find(group => group.value === props.primaryId))
const effectiveRate = (group: KeyGroupOption | undefined) => (group ? (group.userRate ?? group.rate) : 0)
const candidates = computed(() => props.groups.filter(group => group.value !== props.primaryId && primary.value && group.platform === primary.value.platform)
  .sort((a, b) => effectiveRate(a) - effectiveRate(b) || a.value - b.value))
const higherRateSelected = computed(() => {
  if (!primary.value) return []
  const base = effectiveRate(primary.value)
  return candidates.value.filter(group => props.selectedIds.includes(group.value) && effectiveRate(group) > base + 1e-9)
})
const highestSelectedRate = computed(() => {
  if (!higherRateSelected.value.length) return 0
  return Math.max(...higherRateSelected.value.map(group => effectiveRate(group)))
})
const unavailableIds = computed(() => props.selectedIds.filter(id => !candidates.value.some(group => group.value === id)))
function isHigherRate(group: KeyGroupOption) {
  return !!primary.value && effectiveRate(group) > effectiveRate(primary.value) + 1e-9
}
function toggle(id: number) {
  if (props.disabled || props.loading || !props.enabled) return
  emit('update:selectedIds', props.selectedIds.includes(id) ? props.selectedIds.filter(value => value !== id) : [...props.selectedIds, id])
}
function remove(id: number) { emit('update:selectedIds', props.selectedIds.filter(value => value !== id)) }
function peakLabel(group: KeyGroupOption) {
  return formatPeakRateWindow({ peak_rate_enabled: group.peakRateEnabled, peak_start: group.peakStart, peak_end: group.peakEnd, peak_rate_multiplier: group.peakRateMultiplier }, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
}
</script>

<template>
  <section class="pearl-key-fallback" :aria-busy="loading">
    <header>
      <label for="key-group-fallback"><GitBranch :size="16" aria-hidden="true" />{{ t('keys.autoGroup.title') }}</label>
      <SwitchRoot id="key-group-fallback" :aria-label="t('keys.autoGroup.title')" data-testid="key-fallback-toggle" class="pearl-key-fallback-switch" :model-value="enabled" :disabled="disabled" @update:model-value="emit('update:enabled', $event)"><SwitchThumb class="pearl-key-fallback-thumb" /></SwitchRoot>
    </header>
    <p class="pearl-key-fallback-hint">{{ t('keys.autoGroup.hint') }}</p>
    <p v-if="notice" class="pearl-key-fallback-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="pearl-key-fallback-error" role="alert">{{ error }}</p>
    <template v-if="enabled">
      <div v-if="primary" class="pearl-key-fallback-primary"><span>{{ t('keys.autoGroup.primary') }}</span><PearlGroupBadge :group-id="primary.value" :name="primary.label" :platform="primary.platform" :rate="primary.rate" :user-rate="primary.userRate" /></div>
      <p v-if="!primaryId" class="pearl-key-fallback-empty">{{ t('keys.autoGroup.selectPrimary') }}</p>
      <p v-else-if="loading" class="pearl-key-fallback-empty" role="status">{{ t('common.loading') }}</p>
      <div v-else class="pearl-key-fallback-options">
        <label v-for="group in candidates" :key="group.value" class="pearl-key-fallback-option">
          <input type="checkbox" :value="group.value" :checked="selectedIds.includes(group.value)" :disabled="disabled" :data-testid="'key-fallback-candidate-' + group.value" @change="toggle(group.value)" />
          <span>
            <span class="pearl-key-fallback-badge-row">
              <PearlGroupBadge :group-id="group.value" :name="group.label" :platform="group.platform" :rate="group.rate" :user-rate="group.userRate" />
              <em v-if="isHigherRate(group)" class="pearl-key-fallback-upgrade">{{ t('keys.autoGroup.higherRateBadge') }}</em>
            </span>
            <small v-if="peakLabel(group)">{{ peakLabel(group) }}</small>
          </span>
        </label>
        <p v-if="!candidates.length" class="pearl-key-fallback-empty">{{ t('keys.autoGroup.noCandidates') }}</p>
      </div>
      <label v-if="higherRateSelected.length && primary" class="pearl-key-fallback-confirm">
        <input type="checkbox" :checked="!!higherRateConfirmed" :disabled="disabled" data-testid="key-fallback-higher-rate-confirm" @change="emit('update:higherRateConfirmed', ($event.target as HTMLInputElement).checked)" />
        <span>{{ t('keys.autoGroup.higherRateConfirm', { primaryRate: effectiveRate(primary), maxRate: highestSelectedRate }) }}</span>
      </label>
    </template>
    <p v-else-if="selectedIds.length" class="pearl-key-fallback-hint">{{ t('keys.autoGroup.retained', { count: selectedIds.length }) }}</p>
    <div v-if="unavailableIds.length && !loading" class="pearl-key-fallback-unavailable">
      <span>{{ t('keys.autoGroup.unavailable') }}</span>
      <button v-for="id in unavailableIds" :key="id" type="button" :disabled="disabled" :aria-label="t('keys.autoGroup.removeUnavailable', { id })" @click="remove(id)">#{{ id }}<X :size="12" aria-hidden="true" /></button>
    </div>
  </section>
</template>

<style scoped>
.pearl-key-fallback{border:1px solid var(--border);border-radius:11px;background:var(--surface-soft);padding:15px;min-width:0}.pearl-key-fallback header{display:flex;align-items:center;justify-content:space-between;gap:12px}.pearl-key-fallback header label{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:500;color:var(--text)}.pearl-key-fallback-switch{display:inline-flex;align-items:center;flex:none;width:32px;height:20px;padding:3px;border-radius:20px;background:var(--border)}.pearl-key-fallback-switch[data-state=checked]{background:var(--accent)}.pearl-key-fallback-thumb{width:14px;height:14px;border-radius:50%;background:#fff;transition:transform 140ms}.pearl-key-fallback-thumb[data-state=checked]{transform:translateX(12px)}.pearl-key-fallback-hint,.pearl-key-fallback-notice,.pearl-key-fallback-error,.pearl-key-fallback-empty{font-size:12.5px;line-height:1.7;margin:9px 0 0;overflow-wrap:anywhere;color:var(--muted)}.pearl-key-fallback-notice{color:var(--warning,#9a701c)}.pearl-key-fallback-error{color:var(--danger,#b14848)}.pearl-key-fallback-primary{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:12px 0;border-bottom:1px solid var(--border);font-size:12.5px;color:var(--muted)}.pearl-key-fallback-options{display:grid;gap:5px;max-height:240px;overflow-y:auto;padding:9px 0 0}.pearl-key-fallback-option{display:flex;align-items:flex-start;gap:9px;min-width:0;padding:8px;border:1px solid transparent;border-radius:8px;cursor:pointer}.pearl-key-fallback-option:has(input:checked){border-color:var(--border);background:var(--surface)}.pearl-key-fallback-option input{flex:none;margin-top:4px;width:15px;height:15px;accent-color:var(--accent)}.pearl-key-fallback-option>span{display:grid;gap:4px;min-width:0}.pearl-key-fallback-badge-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px}.pearl-key-fallback-upgrade{font-style:normal;font-size:11px;font-weight:600;padding:1px 6px;border-radius:999px;background:rgba(217,119,6,.14);color:var(--warning,#b45309)}.pearl-key-fallback-confirm{display:flex;align-items:flex-start;gap:8px;margin-top:10px;padding:9px 10px;border-radius:8px;border:1px solid rgba(217,119,6,.35);background:rgba(217,119,6,.08);font-size:12px;line-height:1.5;color:var(--warning,#9a5a0a);cursor:pointer}.pearl-key-fallback-confirm input{flex:none;margin-top:3px;width:15px;height:15px;accent-color:var(--accent)}.pearl-key-fallback-option small{font-size:12px;line-height:1.5;color:var(--warning,#9a701c);overflow-wrap:anywhere}.pearl-key-fallback-unavailable{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:10px;font-size:12.5px;color:var(--warning,#9a701c)}.pearl-key-fallback-unavailable button{display:inline-flex;align-items:center;gap:5px;padding:4px 6px;border:1px solid var(--border);border-radius:5px;background:var(--surface)}.pearl-key-fallback :disabled{opacity:.5;cursor:not-allowed}.pearl-key-fallback :is(input,button):focus-visible{outline:2px solid var(--accent);outline-offset:2px}
@media(prefers-reduced-motion:reduce){.pearl-key-fallback-thumb{transition:none}}
</style>
