<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ReceiptText, RotateCw } from '@lucide/vue'
import Pagination from '@/components/common/Pagination.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { getMyRebates, formatRebateUSD, type UserRebatePage } from '@/api/affiliateRecords'
import { formatDateTime } from '@/utils/format'

const { locale } = useI18n()
const copy = computed(() => locale.value.startsWith('zh') ? {
 title:'返现记录', start:'开始日期', end:'结束日期', reset:'清除日期', refresh:'刷新返现记录',
 range:'筛选范围', count:'笔', total:'返现合计', user:'被邀请人', amount:'返现金额', source:'来源',
 date:'返现时间', frozen:'冻结至', order:'订单充值', other:'兑换码 / 赠款返利', deleted:'已删除用户',
 empty:'暂无返现记录', failed:'返现记录加载失败', retry:'重试', loading:'正在加载返现记录…',
} : {
 title:'Cashback history', start:'Start date', end:'End date', reset:'Clear dates', refresh:'Refresh cashback history',
 range:'Filtered results', count:'records', total:'Total cashback', user:'Invitee', amount:'Cashback', source:'Source',
 date:'Accrued at', frozen:'Frozen until', order:'Order recharge', other:'Non-order accrual', deleted:'Deleted user',
 empty:'No cashback records', failed:'Could not load cashback history', retry:'Retry', loading:'Loading cashback history…',
})
const start = ref(''), end = ref(''), page = ref(1), pageSize = ref(20)
const data = ref<UserRebatePage | null>(null), loading = ref(false), failed = ref(false)
let generation = 0
async function load() {
 const current = ++generation
 loading.value = true
 failed.value = false
 data.value = null
 try {
  const result = await getMyRebates({page:page.value,page_size:pageSize.value,start_at:start.value || undefined,end_at:end.value || undefined,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})
  if (current !== generation) return
  data.value = result
 } catch {
  if (current === generation) failed.value = true
 } finally {
  if (current === generation) loading.value = false
 }
}
function changeRange() { page.value = 1; void load() }
function resetRange() { start.value = ''; end.value = ''; changeRange() }
function changePage(value: number) { page.value = value; void load() }
function changeSize(value: number) { pageSize.value = value; changeRange() }
onMounted(load)
onBeforeUnmount(() => { generation++ })
defineExpose({ refresh: load })
</script>

<template>
 <section class="pearl-account-surface rebate-history" :aria-label="copy.title">
  <header class="rebate-heading"><h2><ReceiptText :size="16" />{{ copy.title }}</h2><div class="rebate-summary" :aria-busy="loading"><span>{{ copy.range }} <b>{{ data ? data.total.toLocaleString() : '—' }}</b> {{ copy.count }}</span><span>{{ copy.total }} <strong>{{ data ? formatRebateUSD(data.total_rebate) : '—' }}</strong></span></div></header>
  <div class="rebate-filters">
   <label><span>{{ copy.start }}</span><input v-model="start" type="date" :max="end || undefined" @change="changeRange" /></label>
   <label><span>{{ copy.end }}</span><input v-model="end" type="date" :min="start || undefined" @change="changeRange" /></label>
   <button v-if="start || end" type="button" class="btn btn-secondary" @click="resetRange">{{ copy.reset }}</button>
   <button type="button" class="btn btn-secondary rebate-refresh" :aria-label="copy.refresh" :disabled="loading" @click="load"><RotateCw :size="15" :class="{ 'animate-spin':loading }" /></button>
  </div>
  <div v-if="loading" class="rebate-state" role="status">{{ copy.loading }}</div>
  <div v-else-if="failed" class="rebate-state" role="alert"><span>{{ copy.failed }}</span><button type="button" class="btn btn-secondary" @click="load">{{ copy.retry }}</button></div>
  <EmptyState v-else-if="!data?.items.length" :icon="ReceiptText" :title="copy.empty" />
  <div v-else class="pearl-affiliate-table"><table class="text-left"><thead><tr><th>{{ copy.user }}</th><th>{{ copy.source }}</th><th class="text-right">{{ copy.amount }}</th><th>{{ copy.date }}</th><th>{{ copy.frozen }}</th></tr></thead><tbody><tr v-for="item in data.items" :key="item.ledger_id"><td><span>{{ item.invitee_email || item.invitee_username || copy.deleted }}</span></td><td>{{ item.source === 'order' ? copy.order : copy.other }}</td><td class="text-right rebate-amount">{{ formatRebateUSD(item.rebate_amount) }}</td><td>{{ formatDateTime(item.created_at) }}</td><td>{{ item.frozen_until ? formatDateTime(item.frozen_until) : '—' }}</td></tr></tbody></table></div>
  <Pagination v-if="data && data.total > 0" :page="data.page" :total="data.total" :page-size="data.page_size" @update:page="changePage" @update:page-size="changeSize" />
 </section>
</template>

<style scoped>
.rebate-history{padding:0!important;min-width:0;overflow:hidden}.rebate-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:14px 18px;border-bottom:1px solid var(--pearl-divider,var(--border))}.rebate-heading h2{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;margin:0}.rebate-heading h2 svg{color:var(--muted)}.rebate-summary{display:flex;align-items:baseline;flex-wrap:wrap;gap:8px 18px;font-size:12px;color:var(--muted)}.rebate-summary b,.rebate-summary strong{margin-left:5px;color:var(--text);font-variant-numeric:tabular-nums;font-weight:550}.rebate-summary strong{font-size:17px;color:var(--accent)}.rebate-filters{display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px;padding:12px 18px}.rebate-filters label{display:grid;gap:5px;min-width:0;flex:0 1 165px;font-size:12px;color:var(--muted)}.rebate-filters input{width:100%;min-width:0;height:34px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text);padding:0 9px;font-size:12px;color-scheme:inherit}.rebate-filters .btn{min-height:34px;height:34px}.rebate-state{display:flex;align-items:center;justify-content:center;gap:12px;padding:35px 18px;font-size:12px;color:var(--muted)}.rebate-amount{font-weight:600;color:var(--accent);font-variant-numeric:tabular-nums}.rebate-history td{white-space:nowrap}.rebate-history td:first-child span{display:block;max-width:260px;overflow:hidden;text-overflow:ellipsis}.rebate-filters input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}@media(max-width:560px){.rebate-heading,.rebate-filters{padding:13px}.rebate-filters label{flex:1 1 120px}.rebate-summary{width:100%;justify-content:space-between}}
</style>
