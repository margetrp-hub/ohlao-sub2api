<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, Users } from '@lucide/vue'
import { UiAlert, UiEmptyState } from '@ai-design-system/ui/primitives'
import { UiCraftCard, UiRollingNumber } from '@ai-design-system/ui/kinetic'
import type { UserSpendingRankingItem } from '@/types'
import { compactNumber, money } from '@/ui/pearl/components/usage/usageAnalytics'
const props = defineProps<{ items: UserSpendingRankingItem[]; totalActualCost: number; totalRequests: number; totalTokens: number; loading: boolean; error: boolean }>()
defineEmits<{ retry: []; select: [item: UserSpendingRankingItem] }>()
const otherCost = computed(() => Math.max(0, props.totalActualCost - props.items.reduce((sum, item) => sum + item.actual_cost, 0)))
const share = (value: number) => props.totalActualCost > 0 ? Math.max(0, Math.min(100, value / props.totalActualCost * 100)) : 0
</script>

<template>
  <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
    <section class="pearl-spending-ranking" :aria-busy="loading">
      <header><h2><Users :size="15" />用户消费排行</h2><span>Top {{ items.length || 12 }}</span></header>
      <div v-if="loading" class="ranking-state" role="status">正在加载排行…</div>
      <div v-else-if="error" class="ranking-state">
        <UiAlert tone="danger" variant="accent-bar" live compact title="排行加载失败">
          <template #action>
            <button type="button" @click="$emit('retry')">重新加载</button>
          </template>
        </UiAlert>
      </div>
      <div v-else-if="!items.length" class="ranking-state">
        <UiEmptyState variant="inline" size="sm" title="当前时间范围暂无消费记录" />
      </div>
      <ol v-else class="ranking-list">
        <li v-for="(item, index) in items" :key="item.user_id"><button type="button" @click="$emit('select', item)"><span class="ranking-position">{{ String(index + 1).padStart(2, '0') }}</span><span class="ranking-person"><strong>{{ item.username?.trim() || item.email || `#${item.user_id}` }}</strong><small>{{ compactNumber(item.requests) }} 次 · {{ compactNumber(item.tokens) }} Token</small></span><span class="ranking-value"><strong>{{ money(item.actual_cost) }}</strong><small>{{ share(item.actual_cost).toFixed(1) }}%</small></span><ArrowUpRight :size="13" /></button><div class="ranking-track" aria-hidden="true"><span :style="{ width: `${share(item.actual_cost)}%` }" /></div></li>
        <li v-if="otherCost > 0.000001" class="ranking-other"><span>其他用户</span><strong>{{ money(otherCost) }}</strong></li>
      </ol>
      <footer v-if="!error && !loading"><span>{{ compactNumber(totalRequests) }} 次请求 · {{ compactNumber(totalTokens) }} Token</span><strong><UiRollingNumber :value="money(totalActualCost)" /></strong></footer>
    </section>
  </UiCraftCard>
</template>

<style scoped>
.pearl-spending-ranking{height:100%;min-width:0;overflow:hidden;display:flex;flex-direction:column}.pearl-spending-ranking>header{padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid color-mix(in srgb,var(--border) 72%,transparent)}.pearl-spending-ranking h2{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:550;letter-spacing:-.01em;color:var(--text)}.pearl-spending-ranking h2>svg{color:var(--accent)}.pearl-spending-ranking header>span{font-size:11.5px;font-family:var(--font-mono);color:var(--muted)}.ranking-list{list-style:none;margin:0;padding:4px 14px;flex:1;min-height:0;max-height:360px;overflow:auto;scrollbar-width:thin}.ranking-list>li{padding:9px 6px;min-width:0;border-radius:8px;transition:background-color .16s ease}.ranking-list>li:hover{background:color-mix(in srgb,var(--text) 3%,transparent)}.ranking-list>li+li{border-top:1px solid color-mix(in srgb,var(--border) 58%,transparent)}.ranking-list button{display:flex;align-items:center;gap:10px;width:100%;padding:0;border:0;background:none;text-align:left;color:var(--text)}.ranking-position{font-family:var(--font-mono);font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}.ranking-person{min-width:0;flex:1}.ranking-person strong{display:block;font-size:12.5px;font-weight:520;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ranking-list small{font-size:11.5px;color:var(--muted);display:block;margin-top:3px}.ranking-value{text-align:right;flex:none;font-family:var(--font-mono);font-variant-numeric:tabular-nums}.ranking-value>strong{font-size:12.5px;font-weight:550}.ranking-list button>svg{color:var(--muted);flex:none}.ranking-track{margin:7px 22px 0;height:3px;border-radius:999px;background:color-mix(in srgb,var(--border) 72%,transparent);overflow:hidden}.ranking-track span{display:block;height:100%;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 62%,var(--text)));border-radius:inherit;opacity:.88;transition:width .32s cubic-bezier(.22,1,.36,1)}.ranking-other{display:flex;justify-content:space-between;gap:12px;font-size:12.5px;color:var(--muted)}.ranking-other strong{font-weight:500;font-family:var(--font-mono)}.pearl-spending-ranking footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:9px;margin-top:auto;padding:13px 20px;border-top:1px solid color-mix(in srgb,var(--border) 72%,transparent);font-size:12px;color:var(--muted)}.pearl-spending-ranking footer strong{font-family:var(--font-mono);font-size:13px;font-weight:560;color:var(--text);font-variant-numeric:tabular-nums}.ranking-state{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;min-height:180px;font-size:12px;color:var(--muted)}.ranking-state button{padding:7px 12px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text)}@media(max-width:500px){.ranking-list{padding-inline:12px}.ranking-list button{gap:8px}.ranking-value>strong{font-size:12.5px}.ranking-list button>svg{display:none}}button:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:5px}
</style>
