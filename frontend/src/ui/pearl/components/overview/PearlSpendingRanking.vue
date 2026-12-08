<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Users } from '@lucide/vue'
import type { UserSpendingRankingItem } from '@/types'
import { compactNumber, money } from '@/ui/pearl/components/usage/usageAnalytics'
const props = defineProps<{ items: UserSpendingRankingItem[]; totalActualCost: number; totalRequests: number; totalTokens: number; loading: boolean; error: boolean }>()
defineEmits<{ retry: []; select: [item: UserSpendingRankingItem] }>()
const otherCost = computed(() => Math.max(0, props.totalActualCost - props.items.reduce((sum, item) => sum + item.actual_cost, 0)))
const share = (value: number) => props.totalActualCost > 0 ? Math.max(0, Math.min(100, value / props.totalActualCost * 100)) : 0
</script>

<template>
  <section class="pearl-spending-ranking" :aria-busy="loading">
    <header><h2><Users :size="15" />用户消费排行</h2><span>Top {{ items.length || 12 }}</span></header>
    <div v-if="loading" class="ranking-state" role="status">正在加载排行…</div>
    <div v-else-if="error" class="ranking-state" role="alert"><span>排行加载失败</span><button type="button" @click="$emit('retry')">重新加载</button></div>
    <div v-else-if="!items.length" class="ranking-state">当前时间范围暂无消费记录</div>
    <ol v-else class="ranking-list">
      <li v-for="(item, index) in items" :key="item.user_id"><button type="button" @click="$emit('select', item)"><span class="ranking-position">{{ String(index + 1).padStart(2, '0') }}</span><span class="ranking-person"><strong>{{ item.username?.trim() || item.email || `#${item.user_id}` }}</strong><small>{{ compactNumber(item.requests) }} 次 · {{ compactNumber(item.tokens) }} Token</small></span><span class="ranking-value"><strong>{{ money(item.actual_cost) }}</strong><small>{{ share(item.actual_cost).toFixed(1) }}%</small></span><ArrowUpRight :size="13" /></button><div class="ranking-track" aria-hidden="true"><span :style="{ width: `${share(item.actual_cost)}%` }" /></div></li>
      <li v-if="otherCost > 0.000001" class="ranking-other"><span>其他用户</span><strong>{{ money(otherCost) }}</strong></li>
    </ol>
    <footer v-if="!error && !loading"><span>{{ compactNumber(totalRequests) }} 次请求 · {{ compactNumber(totalTokens) }} Token</span><strong>{{ money(totalActualCost) }}</strong></footer>
  </section>
</template>

<style scoped>
.pearl-spending-ranking{min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,16px);background:var(--surface);overflow:hidden;display:flex;flex-direction:column}.pearl-spending-ranking>header{padding:19px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--border)}.pearl-spending-ranking h2{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:550}.pearl-spending-ranking h2>svg{color:var(--accent)}.pearl-spending-ranking header>span{font-size:12px;color:var(--muted)}.ranking-list{list-style:none;margin:0;padding:6px 20px;max-height:340px;overflow:auto;scrollbar-width:thin}.ranking-list>li{padding:13px 0;min-width:0}.ranking-list>li+li{border-top:1px solid var(--border)}.ranking-list button{display:flex;align-items:center;gap:10px;width:100%;padding:0;border:0;background:none;text-align:left;color:var(--text)}.ranking-position{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}.ranking-person{min-width:0;flex:1}.ranking-person strong{display:block;font-size:12px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ranking-list small{font-size:12px;color:var(--muted);display:block;margin-top:5px}.ranking-value{text-align:right;flex:none;font-variant-numeric:tabular-nums}.ranking-value>strong{font-size:12px;font-weight:500}.ranking-list button>svg{color:var(--muted);flex:none}.ranking-track{margin:8px 22px 0;height:4px;border-radius:999px;background:var(--surface-soft);overflow:hidden}.ranking-track span{display:block;height:100%;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 55%,var(--glow-secondary,var(--accent))));border-radius:inherit;opacity:.82}.ranking-other{display:flex;justify-content:space-between;gap:12px;font-size:12.5px;color:var(--muted)}.ranking-other strong{font-weight:450}.pearl-spending-ranking footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:9px;margin-top:auto;padding:14px 20px;border-top:1px solid var(--border);font-size:12px;color:var(--muted)}.pearl-spending-ranking footer strong{font-size:12px;font-weight:500;color:var(--text);font-variant-numeric:tabular-nums}.ranking-state{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;min-height:180px;font-size:12px;color:var(--muted)}.ranking-state button{padding:7px 12px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text)}@media(max-width:500px){.ranking-list{padding-inline:16px}.ranking-list button{gap:8px}.ranking-value>strong{font-size:12.5px}.ranking-list button>svg{display:none}}button:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:5px}
</style>
