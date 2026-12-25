<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ReceiptText } from '@lucide/vue'
import type { PaymentOrder } from '@/types/payment'
import type { Column } from '@/components/common/types'
import DataTable from '@/components/common/DataTable.vue'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'

defineProps<{ orders: PaymentOrder[]; loading: boolean; filtered?: boolean }>()
const emit = defineEmits<{ 'reset-filter': [] }>()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const expandedOrder = ref<number | null>(null)
const columns = computed<Column[]>(() => [
  { key: 'id', label: t('payment.orders.orderNo'), class: 'order-col-id' },
  { key: 'pay_amount', label: t('payment.orders.payAmount'), class: 'order-col-amount' },
  { key: 'payment_type', label: t('payment.orders.paymentMethod'), class: 'order-col-method' },
  { key: 'status', label: t('payment.orders.status'), class: 'order-col-status' },
  { key: 'created_at', label: t('payment.orders.createdAt'), class: 'order-col-created' },
  { key: 'actions', label: t('common.actions'), class: 'order-col-actions' },
])
function date(value?: string) {
  if (!value) return '—'
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleString()
}
function money(value: number | undefined, currency = 'USD') {
  return typeof value === 'number' && Number.isFinite(value) ? formatPaymentAmount(value, currency) : '—'
}
function reviewStatusText(status?: string) {
  switch (status) {
    case 'pending_subsite': return t('payment.orders.reviewPendingSubsite')
    case 'subsite_approved': return t('payment.orders.reviewSubsiteApproved')
    case 'subsite_rejected': return t('payment.orders.reviewSubsiteRejected')
    case 'escalated_to_admin': return t('payment.orders.reviewEscalatedToAdmin')
    default: return ''
  }
}
function toggleDetails(id: number) { expandedOrder.value = expandedOrder.value === id ? null : id }
</script>

<template>
  <div class="order-history">
    <DataTable :columns="columns" :data="orders" :loading="loading && orders.length === 0" :refreshing="loading && orders.length > 0" :expanded-row-key="expandedOrder">
      <template #empty>
        <div class="order-empty-state">
          <p>{{ filtered ? (isZh ? '当前筛选条件下没有匹配的订单' : 'No orders match your current filters') : (isZh ? '暂无订单记录' : 'No orders yet') }}</p>
          <button v-if="filtered" type="button" class="btn btn-secondary btn-xs" @click="emit('reset-filter')">
            {{ isZh ? '清空筛选条件' : 'Clear filters' }}
          </button>
        </div>
      </template>
      <template #cell-id="{ row }"><div class="order-identity"><ReceiptText :size="17" /><div><strong>#{{ row.id }}</strong><span>{{ row.out_trade_no || '—' }}</span></div></div></template>
      <template #cell-pay_amount="{ row }"><div class="order-amount"><strong>{{ money(row.pay_amount, normalizePaymentCurrency(row.currency)) }} <small>{{ normalizePaymentCurrency(row.currency) }}</small></strong><span>{{ t(row.order_type === 'balance' ? 'payment.orders.creditedAmount' : 'payment.orders.amount') }} {{ money(row.amount) }} USD</span><span v-if="(row.bonus_amount ?? 0) > 0" class="order-bonus">{{ t('payment.orders.bonusIncluded', { amount: `${money(row.bonus_amount)} USD` }) }}</span></div></template>
      <template #cell-payment_type="{ value }"><span class="order-method">{{ t(`payment.methods.${value}`, value) }}</span></template>
      <template #cell-status="{ value, row }">
        <div class="order-status-cell">
          <span class="order-state" :data-status="value">{{ t(`payment.status.${value.toLowerCase()}`, value) }}</span>
          <span v-if="reviewStatusText(row.subsite_review_status)" class="order-review-pill" :data-review="row.subsite_review_status">
            {{ reviewStatusText(row.subsite_review_status) }}
          </span>
        </div>
      </template>
      <template #cell-created_at="{ value }"><time class="order-created" :datetime="value">{{ date(value) }}</time></template>
      <template #cell-actions="{ row }"><div class="order-actions"><button type="button" class="order-details-trigger" :aria-expanded="expandedOrder === row.id" @click="toggleDetails(row.id)">{{ t('common.details', '详情') }}<ChevronDown :size="13" /></button><slot name="actions" :row="row" /></div></template>
      <template #expanded-row="{ row }">
        <div class="order-detail">
          <dl>
            <div><dt>{{ t('payment.orders.orderNo') }}</dt><dd class="order-trade-number">{{ row.out_trade_no || '—' }}</dd></div>
            <div><dt>{{ t('payment.admin.feeRate') }}</dt><dd>{{ row.fee_rate }}%</dd></div>
            <div><dt>{{ t('payment.admin.expiresAt') }}</dt><dd>{{ date(row.expires_at) }}</dd></div>
            <div v-if="row.paid_at"><dt>{{ t('payment.admin.paidAt') }}</dt><dd>{{ date(row.paid_at) }}</dd></div>
            <div v-if="row.completed_at"><dt>{{ t('payment.admin.completedAt', '完成时间') }}</dt><dd>{{ date(row.completed_at) }}</dd></div>
            <div v-if="row.refund_amount > 0"><dt>{{ t('payment.admin.refundAmount') }}</dt><dd>{{ money(row.refund_amount) }} USD</dd></div>
            <div v-if="(row.refund_requested_amount ?? 0) > 0"><dt>{{ t('payment.admin.refundRequestedAmount') }}</dt><dd>{{ money(row.refund_requested_amount) }} USD</dd></div>
            <div v-if="(row.refund_hold_amount ?? 0) > 0"><dt>{{ t('payment.admin.refundHoldAmount') }}</dt><dd>{{ money(row.refund_hold_amount) }} USD</dd></div>
            <div v-if="(row.refund_fee_amount ?? 0) > 0"><dt>{{ t('payment.admin.refundFeeAmount') }}</dt><dd>{{ money(row.refund_fee_amount) }} USD</dd></div>
            <div v-if="reviewStatusText(row.subsite_review_status)"><dt>{{ t('payment.orders.reviewStatusLabel') }}</dt><dd>{{ reviewStatusText(row.subsite_review_status) }}</dd></div>
            <div v-if="row.subsite_review_note" class="order-detail-reason"><dt>{{ t('payment.orders.reviewNoteLabel') }}</dt><dd>{{ row.subsite_review_note }}</dd></div>
            <div v-if="row.user_appeal_reason" class="order-detail-reason"><dt>{{ t('payment.admin.userAppealReason') }}</dt><dd>{{ row.user_appeal_reason }}</dd></div>
            <div v-if="row.refund_requested_at"><dt>{{ t('payment.admin.refundRequestInfo') }}</dt><dd>{{ date(row.refund_requested_at) }}</dd></div>
            <div v-if="row.refund_request_reason || row.refund_reason" class="order-detail-reason"><dt>{{ t('payment.admin.refundReason') }}</dt><dd>{{ row.refund_request_reason || row.refund_reason }}</dd></div>
          </dl>
        </div>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.order-identity span,.order-amount>span{white-space:normal}
.order-history{min-width:0;color:var(--text)}.order-history :deep(.pearl-table-heading){font-size:12px}.order-history :deep(.pearl-table-body td){padding-block:11px}.order-identity{display:flex;align-items:center;gap:11px;min-width:0}.order-identity>svg{flex:none;color:var(--muted)}.order-identity>div{display:grid;gap:3px;min-width:0}.order-identity strong{font-size:13.5px;font-weight:560;font-variant-numeric:tabular-nums}.order-identity span{max-width:230px;font-size:11.5px;color:var(--muted);overflow-wrap:anywhere}.order-amount{display:grid;gap:3px;min-width:0;font-variant-numeric:tabular-nums}.order-amount>strong{font-size:14px;font-weight:560;overflow-wrap:anywhere}.order-amount small{font-size:11.5px;font-weight:450;color:var(--muted)}.order-amount>span{font-size:12px;color:var(--muted)}.order-amount>.order-bonus{color:var(--accent)}.order-method{font-size:13px}.order-state{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--border);border-radius:6px;font-size:12px;line-height:1.4;color:var(--muted);background:var(--surface-soft);white-space:nowrap}.order-state:before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}.order-state[data-status=COMPLETED]{color:#438371}.order-state[data-status=PENDING],.order-state[data-status^=REFUND_],.order-state[data-status=REFUNDING]{color:var(--warning,#a77018)}.order-state[data-status=PAID],.order-state[data-status=RECHARGING],.order-state[data-status=REFUNDED],.order-state[data-status=PARTIALLY_REFUNDED]{color:var(--accent)}.order-state[data-status=FAILED],.order-state[data-status=REFUND_FAILED]{color:var(--danger,#b42318)}.order-status-cell{display:flex;flex-direction:column;align-items:flex-start;gap:4px}.order-review-pill{display:inline-block;padding:2px 7px;border-radius:5px;font-size:12px;line-height:1.35;background:var(--surface-soft);color:var(--muted);border:1px solid var(--border);white-space:nowrap}.order-review-pill[data-review=subsite_rejected]{color:var(--danger,#b42318);border-color:rgba(180,35,24,.35)}.order-review-pill[data-review=escalated_to_admin],.order-review-pill[data-review=pending_subsite]{color:var(--warning,#a77018)}.order-review-pill[data-review=subsite_approved]{color:#438371}.order-created{font-size:13px;color:var(--muted);white-space:nowrap;font-variant-numeric:tabular-nums}.order-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0}.order-details-trigger{display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border:1px solid var(--border);border-radius:6px;background:var(--surface);font-size:12px;white-space:nowrap}.order-details-trigger:hover{background:var(--surface-soft)}.order-details-trigger:focus-visible{outline:2px solid var(--focus-ring,var(--accent));outline-offset:2px}.order-details-trigger>svg{transition:transform 160ms ease}.order-details-trigger[aria-expanded=true]>svg{transform:rotate(180deg)}.order-history :deep(.order-col-id){min-width:230px}.order-history :deep(.order-col-amount){min-width:165px}.order-history :deep(.order-col-method){min-width:110px}.order-history :deep(.order-col-status){min-width:115px}.order-history :deep(.order-col-created){min-width:176px}.order-history :deep(.order-col-actions){min-width:110px;width:130px;text-align:right}
.order-empty-state{display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px 0;color:var(--muted);font-size:13px}.order-empty-state p{margin:0}
.order-detail{padding:16px 20px;background:var(--surface-soft);border-block:1px solid var(--pearl-divider,var(--border))}.order-detail dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px 24px}.order-detail dl>div{min-width:0}.order-detail dt{font-size:12px;color:var(--muted);margin-bottom:5px}.order-detail dd{font-size:13px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.order-detail-reason{grid-column:1/-1}.order-trade-number{font-family:var(--font-mono,monospace)}@media(max-width:767px){.order-identity span{max-width:none}.order-actions{flex-wrap:wrap}.order-detail{padding:16px}.order-detail dl{grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}.order-detail dl>div:first-child{grid-column:1/-1}.order-details-trigger{min-height:36px}}@media(prefers-reduced-motion:reduce){.order-details-trigger>svg{transition:none}}
</style>
