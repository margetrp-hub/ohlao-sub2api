<template>
  <AppLayout>
    <div class="health-workspace space-y-3.5">
      <StationmasterDoctorPanel collapsible />
      <ResourceWorkspace :title="t('admin.accountHealth.title')" :total="filteredItems.length" :page-count="pagedItems.length" :loading="loading" :metrics="resourceMetrics" kind="account-health">
        <template #actions>
          <button type="button" class="btn btn-secondary" :disabled="loading" :title="loading ? t('common.loading') : t('common.refresh')" @click="loadAll(true)"><Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" />{{ t('common.refresh') }}</button>
          <button type="button" class="btn btn-secondary" @click="showSettings = true"><Icon name="cog" size="sm" />{{ t('admin.accountHealth.settings') }}</button>
        </template>
        <template #filters>
          <div class="space-y-2.5">
            <div class="health-policy">
              <span class="health-policy-mode"><ShieldCheck :size="15" />{{ savedSettings.auto_isolate && savedSettings.enabled ? copy.automatic : copy.observe }}</span>
              <dl class="health-timing"><div><dt>{{ copy.window }}</dt><dd>{{ savedSettings.window_minutes }} {{ copy.minutes }}</dd></div><div><dt>{{ copy.lastUpdate }}</dt><dd><time v-if="report?.last_success_at" :datetime="report.last_success_at">{{ formatTime(report.last_success_at) }}</time><span v-else>—</span></dd></div></dl>
              <details class="health-explanation"><summary>隔离说明</summary><p>{{ copy.policyNote }}</p></details>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--pearl-divider,var(--border))] pt-2.5">
              <div class="flex flex-wrap items-center gap-2">
                <div class="relative w-60 max-w-full">
                  <Icon name="search" size="sm" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    v-model="searchQuery"
                    type="search"
                    class="input h-[34px] w-full pl-8 text-xs"
                    :placeholder="locale.startsWith('zh') ? '搜索账号名或 #ID…' : 'Search account or #ID…'"
                  />
                </div>
                <div class="w-36">
                  <Select v-model="stateFilter" :options="stateOptions" :placeholder="locale.startsWith('zh') ? '全部状态' : 'All states'" />
                </div>
                <div v-if="platformList.length > 1" class="w-36">
                  <Select v-model="platformFilter" :options="platformOptions" :placeholder="locale.startsWith('zh') ? '全部平台' : 'All platforms'" />
                </div>
              </div>
              <span class="text-xs text-[var(--muted)]">
                {{ locale.startsWith('zh') ? `匹配 ${filteredItems.length} / ${items.length} 个账号` : `${filteredItems.length} / ${items.length} accounts` }}
              </span>
            </div>
          </div>
        </template>
        <template #table>
          <p v-if="loadError" class="health-notice" role="alert">{{ loadError }}</p>
          <p v-if="isStale" class="health-notice" role="status">{{ copy.stale }}</p>
          <div v-if="loading && !report" class="health-empty" role="status">{{ t('common.loading') }}</div>
          <div v-else-if="!filteredItems.length" class="health-empty">{{ t('admin.accountHealth.noData') }}</div>
          <div v-else class="health-ledger">
            <article v-for="item in pagedItems" :key="item.account_id" class="health-account" :data-state="displayState(item)">
              <header class="health-account-heading">
                <ResourcePlatformBadge :platform="item.platform" />
                <div class="health-account-name">
                  <h3>{{ item.name || `#${item.account_id}` }}</h3>
                  <div class="health-account-sub">
                    <span>#{{ item.account_id }}</span>
                    <span
                      v-if="item.blocked_reasons.length"
                      class="health-inline-tag"
                      :title="item.blocked_reasons.map(reasonLabel).join(' · ') + (item.isolated_until ? ` · ${copy.until} ${formatTime(item.isolated_until)}` : '')"
                    >
                      {{ item.blocked_reasons.map(reasonLabel).join(' · ') }}<template v-if="item.isolated_until"> · {{ copy.until }} {{ formatTime(item.isolated_until) }}</template>
                    </span>
                    <span
                      v-else-if="item.observation_reason"
                      class="health-inline-tag is-muted"
                      :title="copy.observationReasons[item.observation_reason] || item.observation_reason"
                    >
                      {{ copy.observationReasons[item.observation_reason] || item.observation_reason }}
                    </span>
                  </div>
                </div>
                <span class="health-state" :data-state="displayState(item)">{{ stateLabel(displayState(item)) }}</span>
              </header>
              <div class="health-evidence">
                <div class="health-score"><strong>{{ item.score ?? '—' }}</strong><span>{{ item.score == null ? copy.insufficient : copy.observedScore }}</span></div>
                <dl><div><dt>{{ t('admin.accountHealth.errRate') }}</dt><dd>{{ pct(item.err_rate) }}</dd></div><div><dt>{{ copy.requests }}</dt><dd>{{ item.total }} <small>/ {{ item.errors }} {{ copy.failures }}</small></dd></div><div><dt>{{ copy.duration }}</dt><dd>{{ item.avg_latency_ms == null ? '—' : `${item.avg_latency_ms.toLocaleString()} ms` }}</dd></div></dl>
              </div>
              <footer class="health-account-footer"><span>{{ copy.observation }}: {{ stateLabel(item.observation_state) }}</span><button type="button" class="btn btn-sm btn-secondary" :disabled="busyID != null || isStale || item.stale || (!item.isolated && item.blocked_reasons.includes('cooldown'))" :title="mutateDisabledReason(item)" @click="mutate(item)">{{ busyID === item.account_id ? t('common.loading') : item.isolated ? copy.releaseOwn : t('admin.accountHealth.isolate') }}</button></footer>
            </article>
          </div>
        </template>
        <template #pagination>
          <Pagination
            v-if="filteredItems.length > 0"
            :page="currentPage"
            :total="filteredItems.length"
            :page-size="pageSize"
            @update:page="(p: number) => { currentPage = p }"
            @update:pageSize="(s: number) => { pageSize = s; currentPage = 1 }"
          />
        </template>
      </ResourceWorkspace>
      <BaseDialog :show="showSettings" :title="t('admin.accountHealth.settings')" width="normal" @close="showSettings = false">
        <div class="health-settings">
          <label class="health-setting-toggle"><Toggle v-model="form.enabled" /><span>{{ copy.observeEnabled }}</span></label>
          <label class="health-setting-toggle" :title="!form.enabled ? t('admin.accountHealth.disabledAutoRequiresObserve') : undefined"><Toggle v-model="form.auto_isolate" :disabled="!form.enabled" /><span>{{ t('admin.accountHealth.enableAuto') }}</span></label>
          <p class="health-caption">{{ copy.autoNote }}</p>
          <div class="health-setting-fields"><label v-for="field in fields" :key="field.key"><span class="input-label">{{ field.label }}</span><input v-model.number="form[field.key]" type="number" :min="field.min" :max="field.max" :step="field.step" class="input" /></label></div>
        </div>
        <template #footer><div class="health-actions"><button type="button" class="btn btn-secondary" @click="showSettings = false">{{ t('common.cancel') }}</button><button type="button" class="btn btn-primary" :disabled="saving" :title="saving ? t('common.saving') : undefined" @click="saveSettings">{{ t(saving ? 'common.saving' : 'common.save') }}</button></div></template>
      </BaseDialog>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import Select from '@/components/common/Select.vue'
import Pagination from '@/components/common/Pagination.vue'
import ResourceWorkspace, { type ResourceMetric } from '@/ui/pearl/components/resources/ResourceWorkspace.vue'
import ResourcePlatformBadge from '@/ui/pearl/components/resources/ResourcePlatformBadge.vue'
import StationmasterDoctorPanel from '@/components/admin/StationmasterDoctorPanel.vue'
import { ShieldCheck } from '@lucide/vue'
import { adminAPI } from '@/api/admin'
import type { AccountHealthReport } from '@/api/admin/accountHealth'
import type { AccountHealthSettings, AccountHealthSnapshot } from '@/types'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t, locale } = useI18n()
const appStore = useAppStore()
const copy = computed(() => locale.value.startsWith('zh') ? {
  observatory: '账号观测室', description: '把实际调度限制与请求表现分开看，让每一个状态都有依据。', summary: '观测摘要',
  observe: '只读观察', automatic: '自动隔离已启用', policyTitle: '先观察，再判断', policyNote: '默认只统计，不改变账号调度。健康隔离只管理自己的冷却，不解除其他限制。',
  lastUpdate: '最近成功更新', window: '统计窗口', minutes: '分钟', accounts: '账号观测',
  stale: '观测数据不完整或已过期，当前不提供可用性判断。请查看采集状态后刷新。', total: '纳入观测', totalNote: '包含暂无请求的账号', limited: '当前受限', limitedNote: '来自账号真实持久化状态', unknown: '样本不足', unknownNote: '不以绿色代替未知',
  insufficient: '样本不足', observedScore: '窗口观测分', requests: '请求样本', failures: '失败', duration: '平均请求耗时', until: '至', notGuarantee: '无账号级限制；模型权限与当前路由仍需分别确认。', observation: '请求表现', releaseOwn: '解除健康隔离',
  observeEnabled: '启用持续观察', autoNote: '自动隔离默认关闭。开启后仅处理达到最小样本数的账号，并保留其他调度限制。手动隔离 24 小时。',
  telemetry: '采集状态', observationReasons: { telemetry_disabled: '错误日志采集未启用', telemetry_warming: '正在积累完整观测窗口', ws_outcome_unlinked: 'WebSocket 请求终态关联不足' } as Record<string, string>,
  states: { healthy: '观测正常', degraded: '错误偏高', unhealthy: '错误率高', unknown: '等待样本', isolated: '健康隔离', restricted: '调度受限', stale: '观测未就绪' } as Record<string, string>,
  reasons: { account_status: '账号非活跃', scheduling_disabled: '已暂停调度', expired: '账号已过期', rate_limit: '限流冷却', overload: '过载冷却', quota: '配额已达上限', cooldown: '临时冷却' } as Record<string, string>
} : {
  observatory: 'ACCOUNT OBSERVATORY', description: 'See scheduling restrictions and request performance separately, with evidence for each state.', summary: 'Observation summary',
  observe: 'OBSERVE ONLY', automatic: 'AUTO ISOLATION ENABLED', policyTitle: 'Observe before acting', policyNote: 'Observation does not change scheduling. Health isolation only manages its own cooldown and never clears another restriction.',
  lastUpdate: 'Last successful update', window: 'Window', minutes: 'min', accounts: 'Account observations',
  stale: 'Observations are incomplete or stale. Check telemetry coverage before assessing availability.', total: 'Observed accounts', totalNote: 'Includes accounts without traffic', limited: 'Currently restricted', limitedNote: 'From persisted account state', unknown: 'Awaiting samples', unknownNote: 'Unknown is not healthy',
  insufficient: 'Insufficient samples', observedScore: 'Observed score', requests: 'Requests', failures: 'failed', duration: 'Mean request duration', until: 'until', notGuarantee: 'No account-wide restriction; model access and route availability still need verification.', observation: 'Requests', releaseOwn: 'Release health isolation',
  observeEnabled: 'Enable observation', autoNote: 'Automatic isolation is off by default. It requires enough samples and preserves other scheduling restrictions. Manual isolation lasts 24 hours.',
  telemetry: 'Telemetry', observationReasons: { telemetry_disabled: 'Error logging is disabled', telemetry_warming: 'Accumulating a complete observation window', ws_outcome_unlinked: 'WebSocket request outcomes cannot be fully linked' } as Record<string, string>,
  states: { healthy: 'Observed healthy', degraded: 'Elevated errors', unhealthy: 'High error rate', unknown: 'Awaiting samples', isolated: 'Health isolation', restricted: 'Restricted', stale: 'Observation unavailable' } as Record<string, string>,
  reasons: { account_status: 'Inactive account', scheduling_disabled: 'Scheduling paused', expired: 'Expired', rate_limit: 'Rate limited', overload: 'Overload cooldown', quota: 'Quota reached', cooldown: 'Temporary cooldown' } as Record<string, string>
})
const report = ref<AccountHealthReport | null>(null)
const items = computed(() => report.value?.items ?? [])
const searchQuery = ref('')
const stateFilter = ref('')
const platformFilter = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const platformList = computed(() => [...new Set(items.value.map(i => i.platform).filter(Boolean))])
const stateOptions = computed(() => [
  { value: '', label: locale.value.startsWith('zh') ? '全部状态' : 'All states' },
  { value: 'isolated', label: copy.value.states.isolated },
  { value: 'restricted', label: copy.value.states.restricted },
  { value: 'unhealthy', label: copy.value.states.unhealthy },
  { value: 'degraded', label: copy.value.states.degraded },
  { value: 'healthy', label: copy.value.states.healthy },
  { value: 'unknown', label: copy.value.states.unknown },
])
const platformOptions = computed(() => [
  { value: '', label: locale.value.startsWith('zh') ? '全部平台' : 'All platforms' },
  ...platformList.value.map((pf) => ({ value: pf, label: pf })),
])
const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return items.value.filter((item) => {
    if (platformFilter.value && item.platform !== platformFilter.value) return false
    if (stateFilter.value && displayState(item) !== stateFilter.value) return false
    if (!q) return true
    return String(item.account_id).includes(q) || String(item.name || '').toLowerCase().includes(q) || String(item.platform || '').toLowerCase().includes(q)
  })
})
const pagedItems = computed(() => {
  const totalPages = Math.max(1, Math.ceil(filteredItems.value.length / pageSize.value))
  const safePage = Math.min(currentPage.value, totalPages)
  const start = (safePage - 1) * pageSize.value
  return filteredItems.value.slice(start, start + pageSize.value)
})
watch([searchQuery, stateFilter, platformFilter], () => { currentPage.value = 1 })
const loading = ref(false), saving = ref(false), showSettings = ref(false), busyID = ref<number | null>(null)
const loadError = ref(''), now = ref(Date.now())
const form = reactive<AccountHealthSettings>({ enabled: true, auto_isolate: false, window_minutes: 10, min_samples: 10, isolate_err_rate: .5, recover_err_rate: .2, cooldown_minutes: 30, interval_seconds: 60 })
const savedSettings = ref<AccountHealthSettings>({ ...form })
const isStale = computed(() => !report.value || report.value.stale || !report.value.last_success_at || now.value - Date.parse(report.value.last_success_at) > Math.max(savedSettings.value.interval_seconds * 3, 90) * 1000)
const resourceMetrics = computed<ResourceMetric[]>(() => [
  { label: copy.value.limited, value: isStale.value ? '—' : items.value.filter(i => i.blocked_reasons.length).length, icon: 'error', tone: 'warning' },
  { label: copy.value.unknown, value: isStale.value ? '—' : items.value.filter(i => i.observation_state === 'unknown').length, icon: 'paused' },
  { label: copy.value.states.isolated, value: isStale.value ? '—' : items.value.filter(i => i.isolated).length, icon: 'shield' }
])
type NumberField = Exclude<keyof AccountHealthSettings, 'enabled' | 'auto_isolate'>
const fields = computed(() => [
  { key: 'window_minutes' as NumberField, label: t('admin.accountHealth.windowMinutes'), min: 1, max: 1440, step: 1 },
  { key: 'min_samples' as NumberField, label: t('admin.accountHealth.minSamples'), min: 1, max: 100000, step: 1 },
  { key: 'isolate_err_rate' as NumberField, label: t('admin.accountHealth.isolateErrRate'), min: .01, max: 1, step: .01 },
  { key: 'recover_err_rate' as NumberField, label: t('admin.accountHealth.recoverErrRate'), min: 0, max: 1, step: .01 },
  { key: 'cooldown_minutes' as NumberField, label: t('admin.accountHealth.cooldownMinutes'), min: 1, max: 1440, step: 1 },
  { key: 'interval_seconds' as NumberField, label: t('admin.accountHealth.intervalSeconds'), min: 10, max: 3600, step: 10 }
])
const pct = (v: number | null) => v == null ? '—' : `${(v * 100).toFixed(1)}%`
const formatTime = (value: string) => new Date(value).toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const stateLabel = (state: string) => copy.value.states[state] ?? state
const reasonLabel = (reason: string) => copy.value.reasons[reason] ?? reason
const displayState = (item: AccountHealthSnapshot) => isStale.value || item.stale ? 'stale' : item.state
const mutateDisabledReason = (item: AccountHealthSnapshot): string | undefined => {
  if (busyID.value != null) return t('admin.accountHealth.disabledBusy')
  if (isStale.value || item.stale) return t('admin.accountHealth.disabledStale')
  if (!item.isolated && item.blocked_reasons.includes('cooldown')) return t('admin.accountHealth.disabledCooldown')
  return undefined
}

let poll: ReturnType<typeof setTimeout> | undefined
let clock: ReturnType<typeof setInterval> | undefined
let disposed = false
const schedule = () => {
  clearTimeout(poll)
  if (!disposed && !document.hidden) poll = setTimeout(() => { void loadAll(false) }, Math.min(60, Math.max(10, savedSettings.value.interval_seconds)) * 1000)
}
const loadAll = async (withSettings = false) => {
  if (loading.value || disposed) return
  loading.value = true
  try {
    const [snapshot, settings] = await Promise.all([adminAPI.accountHealth.snapshot(), withSettings ? adminAPI.accountHealth.getSettings() : Promise.resolve(null)])
    if (disposed) return
    report.value = snapshot
    now.value = Date.now()
    if (settings) { savedSettings.value = settings; if (!showSettings.value) Object.assign(form, settings) }
    loadError.value = ''
  } catch (error) {
    if (!disposed) { loadError.value = extractApiErrorMessage(error, t('admin.accountHealth.loadFailed')); if (report.value) report.value.stale = true }
  } finally { loading.value = false; schedule() }
}
const saveSettings = async () => {
  saving.value = true
  try {
    savedSettings.value = await adminAPI.accountHealth.updateSettings({ ...form })
    Object.assign(form, savedSettings.value)
    showSettings.value = false
    appStore.showSuccess(t('admin.accountHealth.saveSuccess'))
    await loadAll(false)
  } catch (error) { appStore.showError(extractApiErrorMessage(error, t('admin.accountHealth.saveFailed'))) }
  finally { saving.value = false }
}
const mutate = async (item: AccountHealthSnapshot) => {
  if (busyID.value != null) return
  busyID.value = item.account_id
  try {
    if (item.isolated) await adminAPI.accountHealth.resume(item.account_id)
    else await adminAPI.accountHealth.isolate(item.account_id)
    appStore.showSuccess(t(item.isolated ? 'admin.accountHealth.resumeSuccess' : 'admin.accountHealth.isolateSuccess'))
  } catch (error) { appStore.showError(extractApiErrorMessage(error, t('admin.accountHealth.saveFailed'))) }
  finally { busyID.value = null; await loadAll(false) }
}
const startHealthClock = () => {
  if (!clock && !document.hidden) {
    clock = setInterval(() => { now.value = Date.now() }, 10000)
  }
}
const visibilityChanged = () => {
  if (document.hidden) {
    clearTimeout(poll)
    if (clock) { clearInterval(clock); clock = undefined }
  } else {
    now.value = Date.now()
    startHealthClock()
    void loadAll(false)
  }
}
onMounted(() => { void loadAll(true); document.addEventListener('visibilitychange', visibilityChanged); startHealthClock() })
onBeforeUnmount(() => { disposed = true; clearTimeout(poll); if (clock) clearInterval(clock); document.removeEventListener('visibilitychange', visibilityChanged) })
</script>

<style scoped>
.health-workspace{min-width:0;color:var(--text)}.health-policy{display:flex;align-items:center;gap:20px;font-size:12px}.health-policy-mode{display:inline-flex;align-items:center;gap:7px;color:var(--accent);font-weight:520;white-space:nowrap}.health-timing{display:flex;gap:20px;min-width:0}.health-timing>div{display:flex;gap:7px}.health-timing dt{color:var(--muted)}.health-timing dd{font-variant-numeric:tabular-nums}.health-explanation{position:relative;margin-left:auto;flex:none;font-size:12px;color:var(--muted)}.health-explanation summary{cursor:pointer;white-space:nowrap}.health-explanation[open]{flex:1}.health-explanation p{margin-top:7px;line-height:1.6}.health-notice{padding:12px 20px;border-bottom:1px solid var(--pearl-divider,var(--border));background:color-mix(in srgb,#b88843 7%,var(--surface));color:var(--text);font-size:12px;line-height:1.7}.health-account{display:grid;grid-template-columns:minmax(240px,1.05fr) minmax(300px,1.15fr) minmax(150px,.5fr);align-items:center;column-gap:20px;padding:13px 20px;border-bottom:1px solid var(--pearl-divider,var(--border));min-width:0}.health-account:last-child{border-bottom:0}.health-account-heading{display:flex;flex-wrap:wrap;align-items:center;gap:9px;min-width:0}.health-account-heading>.resource-platform{font-size:11.5px}.health-account-name{min-width:0;flex:1}.health-account-name h3{font-size:13px;font-weight:560;overflow-wrap:anywhere}.health-account-sub{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:3px;font-size:11.5px;color:var(--muted)}.health-inline-tag{display:inline-flex;align-items:center;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1.5px 6px;border-radius:5px;background:color-mix(in srgb,#ad803f 11%,var(--surface-soft));color:#9a6e2d;font-size:11.5px;line-height:1.45}.health-inline-tag.is-muted{background:var(--surface-soft);color:var(--muted)}.health-state{display:inline-flex;align-items:center;gap:5px;border-radius:6px;padding:4px 8px;font-size:11.5px;font-weight:500;color:var(--muted);background:var(--surface-soft);white-space:nowrap}.health-state::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}.health-state[data-state=healthy]{color:#4c9279}.health-state[data-state=degraded],.health-state[data-state=restricted]{color:#ad803f}.health-state[data-state=unhealthy],.health-state[data-state=isolated]{color:#b85d65}.health-evidence{display:flex;align-items:center;gap:22px;min-width:0}.health-score{display:grid;gap:4px;padding-right:20px;border-right:1px solid var(--pearl-divider,var(--border));flex:none}.health-score strong{font-size:22px;line-height:1;font-weight:560;font-variant-numeric:tabular-nums}.health-score span{font-size:11.5px;color:var(--muted)}.health-evidence dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;flex:1;min-width:0}.health-evidence dt{font-size:11.5px;color:var(--muted);margin-bottom:4px}.health-evidence dd{font-size:13px;font-weight:520;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.health-evidence small{display:block;margin-top:2px;font-size:11.5px;font-weight:400;color:var(--muted)}.health-account-footer{display:grid;gap:7px;justify-items:end}.health-account-footer>span{font-size:11.5px;color:var(--muted);white-space:nowrap}.health-account-footer .btn{min-width:105px;justify-content:center}.health-restrictions{grid-column:1/-1;margin-top:12px;padding:9px 11px;border-radius:6px;background:var(--surface-soft);font-size:10px;line-height:1.7;color:var(--muted);overflow-wrap:anywhere}.health-empty{padding:55px 20px;text-align:center;font-size:12px;color:var(--muted)}.health-settings{display:grid;gap:18px}.health-setting-toggle{display:flex;align-items:center;gap:12px;font-size:12px}.health-setting-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.health-caption{font-size:11px;line-height:1.7;color:var(--muted)}.health-actions{display:flex;gap:8px;justify-content:flex-end}
@container resources (max-width:1200px){.health-account{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)}.health-account-footer{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}.health-policy{flex-wrap:wrap;gap:12px}.health-explanation{margin-left:0}}
@container resources (max-width:640px){.health-account{grid-template-columns:minmax(0,1fr);gap:17px;padding:16px}.health-account-footer{margin-top:0}.health-evidence{gap:16px}.health-evidence dl{gap:12px}.health-score{padding-right:15px}.health-timing{width:100%;justify-content:space-between;gap:10px}.health-timing>div{flex-direction:column;gap:3px}.health-setting-fields{grid-template-columns:1fr}.health-restrictions{margin-top:0}}
@media(max-width:640px){.health-setting-fields{grid-template-columns:1fr}}
</style>
