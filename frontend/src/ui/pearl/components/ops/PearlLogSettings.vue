<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { SlidersHorizontal, Clock3, Save, RotateCcw, LoaderCircle, RefreshCw } from '@lucide/vue'
import { SwitchRoot, SwitchThumb } from 'reka-ui'
import type { OpsRuntimeLogConfig } from '@/api/admin/ops'
import PearlSelect from '../primitives/PearlSelect.vue'
const props = defineProps<{ config: OpsRuntimeLogConfig; loading: boolean; saving: boolean; loaded: boolean; lastError?: string }>()
const emit = defineEmits<{ 'update:config': [value: OpsRuntimeLogConfig]; save: []; reset: []; retry: [] }>()
const { t } = useI18n()
const levelOptions = ['debug','info','warn','error'].map(value => ({ value, label: value }))
const stackOptions = ['none','error','fatal'].map(value => ({ value, label: value }))
const disabled = computed(() => props.loading || props.saving || !props.loaded)
const switches = [
  { key: 'caller', label: 'admin.ops.systemLogs.caller' },
  { key: 'enable_sampling', label: 'admin.ops.systemLogs.sampling' },
  { key: 'persist_access_logs', label: 'admin.ops.systemLogs.persistAccessLogs' },
] as const
function update<K extends keyof OpsRuntimeLogConfig>(key: K, value: OpsRuntimeLogConfig[K]) { emit('update:config', { ...props.config, [key]: value }) }
function number(key: 'sampling_initial' | 'sampling_thereafter' | 'retention_days' | 'request_retention_days', event: Event) { update(key, (event.target as HTMLInputElement).valueAsNumber) }
</script>

<template>
  <section class="pearl-log-settings" :aria-busy="loading || saving">
    <header class="pearl-log-settings-heading"><span><SlidersHorizontal :size="17" />{{ t('admin.ops.systemLogs.runtimeConfig') }}</span><LoaderCircle v-if="loading" :size="16" class="pearl-log-spinner" :aria-label="t('common.loading')" /></header>
    <div v-if="!loaded && !loading" class="pearl-log-retry" role="alert"><span>{{ t('common.loadFailed') }}</span><button type="button" @click="emit('retry')"><RefreshCw :size="14" />{{ t('common.retry') }}</button></div>
    <div class="pearl-log-settings-grid">
      <div class="pearl-log-recording">
        <div class="pearl-log-fields">
          <label>{{ t('admin.ops.systemLogs.level') }}<PearlSelect :model-value="config.level" :options="levelOptions" :disabled="disabled" :aria-label="t('admin.ops.systemLogs.level')" @update:model-value="value => update('level', value as OpsRuntimeLogConfig['level'])" /></label>
          <label>{{ t('admin.ops.systemLogs.stacktraceThreshold') }}<PearlSelect :model-value="config.stacktrace_level" :options="stackOptions" :disabled="disabled" :aria-label="t('admin.ops.systemLogs.stacktraceThreshold')" @update:model-value="value => update('stacktrace_level', value as OpsRuntimeLogConfig['stacktrace_level'])" /></label>
          <label>{{ t('admin.ops.systemLogs.samplingInitial') }}<input type="number" min="1" :disabled="disabled" :value="config.sampling_initial" @input="number('sampling_initial', $event)" /></label>
          <label>{{ t('admin.ops.systemLogs.samplingThereafter') }}<input type="number" min="1" :disabled="disabled" :value="config.sampling_thereafter" @input="number('sampling_thereafter', $event)" /></label>
        </div>
        <div class="pearl-log-switches"><label v-for="item in switches" :key="item.key" :for="`pearl-log-${item.key}`"><span>{{ t(item.label) }}</span><SwitchRoot :id="`pearl-log-${item.key}`" :aria-label="t(item.label)" class="pearl-log-switch" :model-value="config[item.key]" :disabled="disabled" @update:model-value="value => update(item.key, value)"><SwitchThumb class="pearl-log-switch-thumb" /></SwitchRoot></label></div>
        <p class="pearl-log-hint">{{ t('admin.ops.systemLogs.persistAccessLogsHint') }}</p>
      </div>
      <div class="pearl-log-retention">
        <label><span><Clock3 :size="14" />{{ t('admin.ops.systemLogs.retentionDays') }}</span><input type="number" min="1" max="3650" step="1" :disabled="disabled" :value="config.retention_days" @input="number('retention_days', $event)" /></label>
        <p class="pearl-log-hint">{{ t('admin.ops.systemLogs.retentionDaysHint') }}</p>
        <label><span><Clock3 :size="14" />{{ t('admin.ops.systemLogs.requestRetentionDays') }}</span><input type="number" min="0" max="3650" step="1" :disabled="disabled" :value="config.request_retention_days" @input="number('request_retention_days', $event)" /></label>
        <div class="pearl-log-presets"><button v-for="days in [7,30,90]" :key="days" type="button" :disabled="disabled" :aria-pressed="config.request_retention_days === days" @click="update('request_retention_days', days)">{{ t('admin.ops.systemLogs.retentionDaysOption', { days }) }}</button><button type="button" :disabled="disabled" :aria-pressed="config.request_retention_days === 0" @click="update('request_retention_days', 0)">{{ t('admin.ops.systemLogs.retentionForever') }}</button></div>
        <p class="pearl-log-hint">{{ t('admin.ops.systemLogs.requestRetentionDaysHint') }}</p>
      </div>
    </div>
    <p v-if="lastError" class="pearl-log-error">{{ t('admin.ops.systemLogs.latestWriteError') }} {{ lastError }}</p>
    <footer class="pearl-log-actions"><button type="button" class="pearl-log-reset" :disabled="saving" @click="emit('reset')"><RotateCcw :size="14" />{{ t('admin.ops.systemLogs.resetDefaults') }}</button><button type="button" class="pearl-log-save" :disabled="disabled" @click="emit('save')"><LoaderCircle v-if="saving" :size="15" class="pearl-log-spinner" /><Save v-else :size="15" />{{ saving ? t('common.saving') : t('admin.ops.systemLogs.saveAndApply') }}</button></footer>
  </section>
</template>

<style>
.pearl-log-settings { container:pearl-log-settings/inline-size; margin-bottom:20px; border:1px solid var(--border); border-radius:14px; background:var(--surface); overflow:hidden; }.pearl-log-settings-heading { display:flex; align-items:center; justify-content:space-between; padding:16px 20px; border-bottom:1px solid var(--border); }.pearl-log-settings-heading>span { display:flex; align-items:center; gap:9px; font-size:13px; font-weight:500; color:var(--text); }
.pearl-log-settings-grid { display:grid; grid-template-columns:minmax(0,1.65fr) minmax(240px,1fr); }.pearl-log-recording { padding:20px; }.pearl-log-fields { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; }.pearl-log-fields label,.pearl-log-retention label { display:grid; gap:8px; min-width:0; font-size:12.5px; color:var(--muted); }.pearl-log-settings input { width:100%; min-width:0; min-height:38px; padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:var(--surface-soft); color:var(--text); font:inherit; font-size:13px; }
.pearl-log-switches { display:flex; flex-wrap:wrap; gap:10px 20px; margin-top:20px; }.pearl-log-switches>label { display:inline-flex; align-items:center; gap:12px; font-size:12.5px; color:var(--text); }.pearl-log-switch { display:inline-flex; align-items:center; width:32px; height:20px; padding:3px; border-radius:20px; background:var(--border); flex:none; }.pearl-log-switch[data-state='checked'] { background:var(--accent); }.pearl-log-switch-thumb { width:14px; height:14px; border-radius:50%; background:white; box-shadow:0 1px 3px #0002; transition:transform .16s; }.pearl-log-switch-thumb[data-state='checked'] { transform:translateX(12px); }
.pearl-log-retention { padding:20px; border-left:1px solid var(--border); background:color-mix(in srgb,var(--accent-soft) 25%,var(--surface)); }.pearl-log-retention label>span { display:flex; align-items:center; gap:7px; }.pearl-log-retention label:not(:first-child) { margin-top:16px; }.pearl-log-hint { margin-top:9px; color:var(--muted); font-size:12.5px; line-height:1.7; }.pearl-log-presets { display:flex; flex-wrap:wrap; gap:5px; margin-top:8px; }.pearl-log-presets>button { min-height:28px; border:1px solid var(--border); border-radius:6px; padding:4px 7px; color:var(--muted); font-size:12px; }.pearl-log-presets>button[aria-pressed='true'] { background:var(--accent-soft); color:var(--accent); border-color:var(--accent); }
.pearl-log-actions { display:flex; align-items:center; justify-content:flex-end; gap:10px; padding:12px 20px; border-top:1px solid var(--border); }.pearl-log-actions>button,.pearl-log-retry>button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:36px; padding:8px 12px; border-radius:8px; font-size:12px; }.pearl-log-reset { color:var(--muted); }.pearl-log-reset:hover { background:var(--surface-soft); }.pearl-log-save { color:white; background:var(--accent); }.pearl-log-settings :disabled { opacity:.5; cursor:not-allowed; }.pearl-log-spinner { animation:pearl-log-spin .8s linear infinite; }.pearl-log-error,.pearl-log-retry { padding:12px 20px; font-size:12px; color:var(--danger,#b34049); }.pearl-log-retry { display:flex; align-items:center; justify-content:space-between; gap:12px; }.pearl-log-settings :is(button,input):focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
@keyframes pearl-log-spin { to { transform:rotate(360deg); } }
@container pearl-log-settings (max-width:680px) { .pearl-log-settings-grid { grid-template-columns:minmax(0,1fr); }.pearl-log-retention { border-left:0; border-top:1px solid var(--border); }.pearl-log-recording,.pearl-log-retention { padding:16px; } }
@container pearl-log-settings (max-width:340px) { .pearl-log-fields { grid-template-columns:minmax(0,1fr); }.pearl-log-actions { flex-wrap:wrap; justify-content:flex-start; } }
@media(prefers-reduced-motion:reduce) { .pearl-log-spinner { animation:none; }.pearl-log-switch-thumb { transition:none; } }
</style>
