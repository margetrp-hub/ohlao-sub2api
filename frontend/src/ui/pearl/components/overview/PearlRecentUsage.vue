<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import type { UsageLog } from '@/types'
import { compactNumber, money } from '@/ui/pearl/components/usage/usageAnalytics'
defineProps<{ data: UsageLog[]; loading: boolean; loaded: boolean }>()
defineEmits<{ retry: [] }>()
const auth = useAuthStore()
const tokens = (row: UsageLog) => row.input_tokens + row.output_tokens + row.cache_creation_tokens + row.cache_read_tokens
</script>

<template>
  <section class="pearl-recent-usage" :aria-busy="loading"><header><h2>最近请求</h2><RouterLink to="/usage">查看全部<ArrowUpRight :size="13" /></RouterLink></header><div v-if="loading" class="recent-state" role="status">正在加载最近请求…</div><div v-else-if="!loaded" class="recent-state" role="alert"><span>最近请求加载失败</span><button type="button" @click="$emit('retry')">重新加载</button></div><div v-else-if="!data.length" class="recent-state">暂无请求记录</div><ol v-else><li v-for="row in data" :key="row.id"><span class="recent-mark" aria-hidden="true" /><div class="recent-model"><strong>{{ row.model }}</strong><small>{{ row.api_key?.name || '—' }} · <time :datetime="row.created_at">{{ formatDateTime(row.created_at) }}</time></small></div><span class="recent-group">{{ row.group?.name || '—' }}</span><span class="recent-volume">{{ compactNumber(tokens(row)) }} Token</span><div class="recent-amount"><strong v-if="!auth.isSimpleMode">{{ money(row.actual_cost) }}</strong><span>{{ compactNumber(tokens(row)) }} Token</span></div><span class="recent-duration">{{ row.duration_ms == null ? '—' : `${(row.duration_ms / 1000).toFixed(2)}s` }}</span></li></ol></section>
</template>

<style scoped>
.pearl-recent-usage{border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);min-width:0;overflow:hidden}.pearl-recent-usage>header{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:14px 18px;border-bottom:1px solid var(--pearl-divider,var(--border))}.pearl-recent-usage h2{font-size:13.5px;font-weight:600;line-height:1.35}.pearl-recent-usage header a{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--accent)}.pearl-recent-usage ol{list-style:none;margin:0;padding:0 18px}.pearl-recent-usage li{display:flex;align-items:center;gap:14px;padding:12px 0;min-width:0}.pearl-recent-usage li+li{border-top:1px solid var(--pearl-divider,var(--border))}.recent-mark{height:6px;width:6px;flex:none;border-radius:50%;background:var(--accent);opacity:.7}.recent-model{min-width:0;flex:1}.recent-model strong{font-size:13px;font-weight:550;overflow-wrap:anywhere}.recent-model small{display:block;font-size:11.5px;color:var(--muted);margin-top:3px;overflow-wrap:anywhere}.recent-amount{flex:none;display:grid;gap:4px;text-align:right;font-variant-numeric:tabular-nums}.recent-amount strong{font-weight:560;font-size:13px}.recent-amount>span{font-size:11.5px;color:var(--muted)}.recent-duration{font-size:12px;color:var(--muted);min-width:58px;text-align:right;font-variant-numeric:tabular-nums}.recent-state{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:12px;min-height:132px;color:var(--muted);font-size:12px}.recent-state button{padding:7px 12px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text)}@media(max-width:560px){.pearl-recent-usage ol{padding-inline:16px}.pearl-recent-usage li{gap:10px;flex-wrap:wrap}.recent-mark{display:none}.recent-model{flex-basis:calc(100% - 100px)}.recent-duration{margin-left:auto;font-size:12px}.recent-amount strong{font-size:12.5px}}
.recent-group,.recent-volume{display:none}
.pearl-recent-usage{container:recent-usage / inline-size}
@container recent-usage (min-width:680px){
  .pearl-recent-usage li{display:grid;grid-template-columns:8px minmax(0,1.7fr) minmax(0,1fr) minmax(90px,.65fr) minmax(80px,.6fr) 58px}
  .recent-group,.recent-volume{display:block;font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .recent-volume{text-align:right;font-variant-numeric:tabular-nums}
  .recent-amount>span{display:none}
}
</style>
