<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import type { AccountRequestSample } from '@/api/admin/accountRecentRequests'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{ items?: AccountRequestSample[]; loading?: boolean; error?: boolean }>()
const emit = defineEmits<{ retry: [] }>()
const { locale } = useI18n()
const zh = computed(() => locale.value.startsWith('zh'))
const samples = computed(() => props.items ?? [])
const stripBackground = computed(() => {
 const colors = { success: '#27aa80', error: '#dc6672', unknown: '#91a0b1' }
 const empty = 10 - samples.value.length
 const stops = Array.from({ length: 10 }, (_, index) => {
  const color = index < empty ? 'var(--request-empty)' : colors[samples.value[index - empty].outcome]
  return `transparent ${index * 10}%, ${color} ${index * 10 + 1}%, ${color} ${index * 10 + 9}%, transparent ${(index + 1) * 10}%`
 })
 return `linear-gradient(to right, ${stops.join(', ')})`
})
const success = computed(() => samples.value.filter(item => item.outcome === 'success').length)
const latest = computed(() => samples.value.at(-1))
const active = ref<AccountRequestSample>()
const open = ref(false)
let closeTimer: ReturnType<typeof setTimeout> | undefined
function show(item: AccountRequestSample) { clearTimeout(closeTimer); active.value = item; open.value = true }
function leave() { clearTimeout(closeTimer); closeTimer = setTimeout(() => { open.value = false },120) }
function stay() { clearTimeout(closeTimer) }
function outcome(item: AccountRequestSample) {
 return zh.value ? ({success:'成功',error:'失败',unknown:'结果不明'}[item.outcome]) : ({success:'Success',error:'Failed',unknown:'Unknown outcome'}[item.outcome])
}
function time(value: string) { return new Date(value).toLocaleTimeString(zh.value ? 'zh-CN' : 'en-US',{hour12:false}) }
function label(item: AccountRequestSample) { return outcome(item) + ' · ' + formatDateTime(item.created_at) + ' · ' + item.model }
const reason = computed(() => {
 if (!active.value) return ''
 if (active.value.reason === 'ws_outcome_unlinked') return zh.value ? 'WebSocket 结算与最终结果未关联' : 'WebSocket settlement has no linked final outcome'
 if (active.value.reason === 'telemetry_incomplete') return zh.value ? '监测记录不完整' : 'Monitoring coverage is incomplete'
 return active.value.reason
})
onBeforeUnmount(() => clearTimeout(closeTimer))
</script>

<template>
 <div class="account-request-history" :aria-busy="loading">
  <div v-if="error" class="history-error"><span>{{ zh ? '记录加载失败' : 'History unavailable' }}</span><button type="button" @click="emit('retry')">{{ zh ? '重试' : 'Retry' }}</button></div>
  <template v-else>
   <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
     <div class="request-strip" :class="{ 'is-loading': loading && !samples.length }" :style="{ backgroundImage: stripBackground }" :aria-label="zh ? '近24小时最近10次请求，左旧右新' : 'Last 10 requests in 24 hours, oldest first'" @mouseleave="leave">
      <button v-for="(item,index) in samples" :key="item.id" type="button" class="request-block" :class="'is-'+item.outcome" :style="{ gridColumn: 11 - samples.length + index }" :aria-label="label(item)" @mouseenter="show(item)" @focus="show(item)" @blur="leave" @click="show(item)" @keydown.esc="open = false" />
     </div>
    </PopoverAnchor>
    <PopoverPortal><PopoverContent v-if="active" class="pearl-ui request-sample-popover" side="top" align="start" :side-offset="7" :collision-padding="12" @open-auto-focus.prevent @close-auto-focus.prevent @mouseenter="stay" @mouseleave="leave"><strong :class="'sample-'+active.outcome">{{ outcome(active) }}</strong><time>{{ formatDateTime(active.created_at) }}</time><span>{{ active.model || '—' }}</span><div><span v-if="active.status_code">HTTP {{ active.status_code }}</span><span v-if="active.duration_ms != null">{{ (active.duration_ms/1000).toFixed(2) }}s</span></div><small v-if="reason">{{ reason }}</small><code v-if="active.request_id">{{ active.request_id }}</code></PopoverContent></PopoverPortal>
   </PopoverRoot>
   <div class="history-caption"><span v-if="samples.length">{{ zh ? '成功' : 'Success' }} <b>{{ success }}/{{ samples.length }}</b></span><span v-else>{{ loading ? (zh ? '加载中…' : 'Loading…') : (zh ? '近24小时暂无记录' : 'No records in 24h') }}</span><time v-if="latest" :datetime="latest.created_at" :title="`${zh ? '最后记录' : 'Latest'} · ${formatDateTime(latest.created_at)}`">{{ time(latest.created_at) }}</time></div>
  </template>
 </div>
</template>

<style scoped>
.account-request-history{width:160px;max-width:100%;min-width:0;min-height:40px;display:grid;align-content:center;gap:2px}
.history-caption{display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-size:12px;line-height:14px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.history-caption b{font-weight:550;color:var(--text)}
.request-strip{--request-empty:color-mix(in srgb,var(--muted) 18%,var(--surface));display:grid;grid-template-columns:repeat(10,minmax(0,1fr));align-items:center;width:100%;height:24px;background-size:100% 12px;background-position:center;background-repeat:no-repeat}
.request-block{min-width:0;width:100%;height:24px;padding:0;border:0;border-radius:3px;background:transparent}
button.request-block:hover,.request-block:focus-visible{background:color-mix(in srgb,var(--text) 10%,transparent)}
.request-block:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.request-strip.is-loading{animation:request-loading 1s ease-in-out infinite alternate}
.history-error{display:flex;align-items:center;justify-content:space-between;gap:6px;color:var(--muted);font-size:12.5px}
.history-error button{min-height:24px;text-decoration:underline;color:var(--accent)}
@keyframes request-loading{to{opacity:.4}}
@media(prefers-reduced-motion:reduce){.request-strip.is-loading{animation:none}}
</style>
<style>
.request-sample-popover{z-index:100000040;display:grid;gap:5px;width:245px;max-width:calc(100vw - 24px);padding:13px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--text);box-shadow:0 8px 28px #0002;font-size:12.5px;overflow-wrap:anywhere}.request-sample-popover time,.request-sample-popover small,.request-sample-popover code{color:var(--muted);font-size:12px}.request-sample-popover>div{display:flex;gap:12px}.request-sample-popover .sample-success{color:#27aa80}.request-sample-popover .sample-error{color:#dc6672}
</style>
