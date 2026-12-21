<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.myOrders')">
      <template #actions><button type="button" class="btn btn-primary" @click="router.push('/purchase')"><ArrowLeft :size="15" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button></template>

      <!-- 订单状态摘要 KPI 丝带 -->
      <section class="pearl-kpi-strip" :aria-label="isZh ? '订单概览' : 'Order summary'">
        <div class="pearl-kpi-card">
          <span>{{ isZh ? '历史订单总数' : 'Total Orders' }}</span>
          <strong>{{ orderSummary.totalCount }}</strong>
          <small>{{ isZh ? `本页展示 ${filteredOrders.length} 笔` : `Showing ${filteredOrders.length} on page` }}</small>
        </div>
        <div class="pearl-kpi-card is-success" data-testid="orders-kpi-completed">
          <span>{{ isZh ? '累计已完成金额' : 'Total Completed' }}</span>
          <strong>${{ orderSummary.completedAmount.toFixed(2) }}</strong>
          <small>{{ isZh ? `共 ${orderSummary.completedCount} 笔已完成` : `${orderSummary.completedCount} completed total` }}</small>
        </div>
        <div class="pearl-kpi-card" :class="orderSummary.pendingCount > 0 ? 'is-warning' : ''">
          <span>{{ isZh ? '待支付 / 处理中' : 'Pending / Active' }}</span>
          <strong>{{ orderSummary.pendingCount }}</strong>
        </div>
        <div class="pearl-kpi-card" :class="orderSummary.refundCount > 0 ? 'is-accent' : ''">
          <span>{{ isZh ? '退款相关订单' : 'Refund Activity' }}</span>
          <strong>{{ orderSummary.refundCount }}</strong>
          <small>{{ isZh ? '含退款中、部分与已退款' : 'Requested or refunded' }}</small>
        </div>
      </section>

      <div class="pearl-account-surface pearl-order-workspace">
        <div class="pearl-order-toolbar">
          <div class="pearl-order-toolbar-filters">
            <Select v-model="currentFilter" :options="statusFilters" class="pearl-order-filter" @change="handlePageChange(1)" />
            <div class="relative w-[220px] max-w-full shrink-0">
              <Icon name="search" size="sm" class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                v-model="orderSearchQuery"
                type="search"
                class="input h-[34px] w-full pl-8 text-xs"
                :placeholder="isZh ? '搜订单号 / 支付方式…' : 'Search order # / method…'"
                :aria-label="isZh ? '搜索订单' : 'Search orders'"
              />
            </div>
          </div>
          <div class="pearl-order-toolbar-actions">
            <span class="pearl-order-count">{{ t('common.total') }} {{ pagination.total }}</span>
            <button type="button" @click="fetchOrders" :disabled="loading" class="btn btn-secondary" :title="t('common.refresh')" :aria-label="t('common.refresh')">
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </div>
        </div>

      <div v-if="loadError" class="order-load-error flex items-center justify-between gap-3" role="alert">
        <span>{{ loadError }}</span>
        <button type="button" class="btn btn-secondary btn-xs shrink-0" :disabled="loading" @click="fetchOrders">{{ isZh ? '重新加载' : 'Retry' }}</button>
      </div>
      <PearlOrderHistoryTable
        :orders="filteredOrders"
        :loading="loading"
        :filtered="Boolean(currentFilter || orderSearchQuery.trim())"
        @reset-filter="resetOrderFilters"
      >
        <template #actions="{ row }">
          <div class="pearl-order-row-actions">
            <button v-if="['PENDING', 'PAID', 'RECHARGING'].includes(row.status)" type="button" class="order-action" @click="openOrderProgress(row)">{{ t('payment.orders.viewProgress', '查看进度') }}</button>
            <button v-if="row.status === 'PENDING'" :disabled="actionLoading" @click="handleCancel(row.id)" class="order-action order-action-cancel">
              <Icon name="x" size="sm" />
              <span>{{ t('payment.orders.cancel') }}</span>
            </button>
            <button v-if="canRequestRefund(row)" :disabled="actionLoading" @click="openRefundDialog(row)" class="order-action">
              <Icon name="dollar" size="sm" />
              <span>{{ t('payment.orders.requestRefund') }}</span>
            </button>
            <button v-if="canAppealRefund(row)" :disabled="actionLoading" @click="openAppealDialog(row)" class="order-action order-action-cancel">
              <span>{{ t('payment.orders.appealRefund') }}</span>
            </button>
          </div>
        </template>
      </PearlOrderHistoryTable>

      <!-- Pagination -->
      <Pagination class="pearl-order-pagination"
        v-if="pagination.total > 0"
        :page="pagination.page"
        :total="pagination.total"
        :page-size="pagination.page_size"
        @update:page="handlePageChange"
        @update:pageSize="handlePageSizeChange"
      />
      </div>
    </PearlAccountPage>

    <!-- Cancel Confirm Dialog -->
    <BaseDialog :show="!!cancelTargetId" :title="t('payment.orders.cancel')" width="narrow" @close="closeCancel">
      <p class="text-sm text-gray-600 dark:text-gray-300">{{ t('payment.confirmCancel') }}</p>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button class="btn btn-secondary" :disabled="actionLoading" @click="closeCancel">{{ t('common.cancel') }}</button>
          <button class="btn btn-danger" :disabled="actionLoading" @click="confirmCancel">{{ actionLoading ? t('common.processing') : t('payment.orders.cancel') }}</button>
        </div>
      </template>
    </BaseDialog>

    <!-- Refund Dialog -->
    <BaseDialog :show="!!refundTarget" :title="t('payment.orders.requestRefund')" @close="closeRefund">
      <div v-if="refundTarget" class="space-y-4">
        <div class="order-refund-summary">
          <div>
            <span>{{ t('payment.orders.orderId') }}</span>
            <strong>#{{ refundTarget.id }}</strong>
          </div>
          <div>
            <span>{{ t('payment.orders.amount') }}</span>
            <strong>${{ refundTarget.amount.toFixed(2) }} USD</strong>
          </div>
          <div>
            <span>{{ t('payment.orders.remainingRefundable') }}</span>
            <strong>${{ refundOrderRemaining.toFixed(2) }} USD</strong>
          </div>
          <div v-if="refundableSummary">
            <span>{{ t('payment.orders.onlineRefundableBalance') }}</span>
            <strong>${{ refundableSummary.online_refundable_balance.toFixed(2) }} USD</strong>
          </div>
        </div>
        <p v-if="refundableSummary && refundableSummary.subsite_issued_net > 0" class="text-xs text-[var(--muted)]">
          {{ t('payment.orders.subsiteIssuedExcluded', { amount: `$${refundableSummary.subsite_issued_net.toFixed(2)}` }) }}
        </p>
        <div>
          <label class="input-label">{{ t('payment.orders.refundAmountLabel') }}</label>
          <input
            v-model.number="refundAmount"
            type="number"
            min="0.01"
            :max="refundMaxAllowed"
            step="0.01"
            :disabled="actionLoading"
            class="input mt-1 w-full"
          />
          <p v-if="refundableSummary && refundableSummary.refund_fee_rate > 0 && refundAmount > 0" class="mt-1 text-xs text-amber-600 dark:text-amber-400">
            {{ t('payment.orders.refundFeeEstimate', {
              rate: Number((refundableSummary.refund_fee_rate * 100).toFixed(2)),
              fee: estimatedRefundFee.toFixed(2),
              net: Math.max(0, refundAmount - estimatedRefundFee).toFixed(2),
            }) }}
          </p>
        </div>
        <p class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2 text-xs text-[var(--muted)]">
          {{ t('payment.orders.refundHoldHint') }}
        </p>
        <div>
          <label class="input-label">{{ t('payment.refundReason') }}</label>
          <textarea v-model="refundReason" :disabled="actionLoading" rows="3" class="input mt-1 w-full" :placeholder="t('payment.refundReasonPlaceholder')" />
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button class="btn btn-secondary" :disabled="actionLoading" @click="closeRefund">{{ t('common.cancel') }}</button>
          <button
            class="btn btn-primary"
            :disabled="actionLoading || !refundReason.trim() || refundAmount <= 0 || refundAmount > refundMaxAllowed + 0.005"
            @click="confirmRefund"
          >
            {{ actionLoading ? t('common.processing') : t('payment.orders.requestRefund') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Appeal Dialog (when subsite owner rejected) -->
    <BaseDialog :show="!!appealTarget" :title="t('payment.orders.appealDialogTitle')" @close="closeAppeal">
      <div v-if="appealTarget" class="space-y-4">
        <div class="order-refund-summary">
          <div>
            <span>{{ t('payment.orders.orderId') }}</span>
            <strong>#{{ appealTarget.id }}</strong>
          </div>
          <div v-if="appealTarget.subsite_review_note">
            <span>{{ t('payment.orders.reviewNoteLabel') }}</span>
            <strong>{{ appealTarget.subsite_review_note }}</strong>
          </div>
        </div>
        <p class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2 text-xs text-[var(--muted)]">
          {{ t('payment.orders.refundHoldHint') }}
        </p>
        <div>
          <label class="input-label">{{ t('payment.orders.appealReasonLabel') }}</label>
          <textarea v-model="appealReason" :disabled="actionLoading" rows="3" class="input mt-1 w-full" :placeholder="t('payment.orders.appealReasonPlaceholder')" />
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button class="btn btn-secondary" :disabled="actionLoading" @click="closeAppeal">{{ t('common.cancel') }}</button>
          <button class="btn btn-primary" :disabled="actionLoading || !appealReason.trim()" @click="confirmAppeal">
            {{ actionLoading ? t('common.processing') : t('payment.orders.appealRefund') }}
          </button>
        </div>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ArrowLeft } from '@lucide/vue'
import { useAppStore } from '@/stores'
import { paymentAPI, type UserOrderSummary, type UserRefundableSummary } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import PearlOrderHistoryTable from '@/ui/pearl/components/account/PearlOrderHistoryTable.vue'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const router = useRouter()
const appStore = useAppStore()

const loading = ref(false)
const loadError = ref('')
let latestRequest = 0
const actionLoading = ref(false)
const orders = ref<PaymentOrder[]>([])
const orderSearchQuery = ref('')
const filteredOrders = computed(() => {
  const q = orderSearchQuery.value.trim().toLowerCase()
  if (!q) return orders.value
  return orders.value.filter((o) =>
    String(o.id).includes(q)
    || String(o.out_trade_no || '').toLowerCase().includes(q)
    || String(o.payment_type || '').toLowerCase().includes(q)
    || String(o.status || '').toLowerCase().includes(q),
  )
})
const serverOrderSummary = ref<UserOrderSummary | null>(null)
const orderSummary = computed(() => {
  if (serverOrderSummary.value) {
    return {
      totalCount: serverOrderSummary.value.total_count ?? pagination.total,
      completedCount: serverOrderSummary.value.completed_count ?? 0,
      completedAmount: Number(serverOrderSummary.value.completed_amount) || 0,
      pendingCount: serverOrderSummary.value.pending_count ?? 0,
      refundCount: serverOrderSummary.value.refund_count ?? 0,
    }
  }
  let completedCount = 0
  let completedAmount = 0
  let pendingCount = 0
  let refundCount = 0
  for (const o of orders.value) {
    if (o.status === 'COMPLETED') {
      completedCount += 1
      completedAmount += Number(o.amount) || 0
    } else if (o.status === 'PARTIALLY_REFUNDED') {
      completedCount += 1
      completedAmount += Math.max(0, (Number(o.amount) || 0) - (Number(o.refund_amount) || 0))
    } else if (['PENDING', 'PAID', 'RECHARGING'].includes(o.status)) {
      pendingCount += 1
    } else if (o.status.includes('REFUND')) {
      refundCount += 1
    }
  }
  return { totalCount: pagination.total, completedCount, completedAmount, pendingCount, refundCount }
})
const refundEligibleProviders = ref<Set<string>>(new Set())
const currentFilter = ref('')
const cancelTargetId = ref<number | null>(null)
const refundTarget = ref<PaymentOrder | null>(null)
const refundReason = ref('')
const refundAmount = ref(0)
const refundableSummary = ref<UserRefundableSummary | null>(null)
const appealTarget = ref<PaymentOrder | null>(null)
const appealReason = ref('')
const pagination = reactive({ page: 1, page_size: 20, total: 0 })

const refundOrderRemaining = computed(() => {
  if (!refundTarget.value) return 0
  const refunded = refundTarget.value.status === 'PARTIALLY_REFUNDED' ? (refundTarget.value.refund_amount || 0) : 0
  return Math.max(0, Number((refundTarget.value.amount - refunded).toFixed(2)))
})
const refundMaxAllowed = computed(() => {
  if (!refundTarget.value) return 0
  if (!refundableSummary.value) return refundOrderRemaining.value
  return Math.max(0, Number(Math.min(refundOrderRemaining.value, refundableSummary.value.online_refundable_balance).toFixed(2)))
})
const estimatedRefundFee = computed(() => {
  const rate = refundableSummary.value?.refund_fee_rate || 0
  if (rate <= 0 || refundAmount.value <= 0) return 0
  return Number((refundAmount.value * rate).toFixed(2))
})

const statusFilters = computed(() => [
  { value: '', label: t('common.all') },
  ...['PENDING', 'PAID', 'RECHARGING', 'COMPLETED', 'EXPIRED', 'CANCELLED', 'FAILED', 'REFUND_REQUESTED', 'REFUNDING', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'REFUND_FAILED'].map(value => ({ value, label: t(`payment.status.${value.toLowerCase()}`) })),
])

async function fetchOrders() {
  const request = ++latestRequest
  loading.value = true
  loadError.value = ''
  try {
    const res = await paymentAPI.getMyOrders({
      page: pagination.page,
      page_size: pagination.page_size,
      status: currentFilter.value || undefined,
    })
    if (request !== latestRequest) return
    orders.value = res.data.items || []
    pagination.total = res.data.total || 0
    if (res.data.summary) {
      serverOrderSummary.value = res.data.summary
    }
  } catch (err: unknown) {
    if (request !== latestRequest) return
    loadError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
    appStore.showError(loadError.value)
  } finally {
    if (request === latestRequest) loading.value = false
  }
}

function handlePageChange(page: number) { pagination.page = page; fetchOrders() }
function handlePageSizeChange(size: number) { pagination.page_size = size; pagination.page = 1; fetchOrders() }
function resetOrderFilters() {
  orderSearchQuery.value = ''
  if (currentFilter.value) {
    currentFilter.value = ''
    handlePageChange(1)
  }
}

function handleCancel(orderId: number) { if (!actionLoading.value) cancelTargetId.value = orderId }
function closeCancel() { if (!actionLoading.value) cancelTargetId.value = null }
function closeRefund() { if (!actionLoading.value) refundTarget.value = null }
function closeAppeal() { if (!actionLoading.value) appealTarget.value = null }
function openOrderProgress(order: PaymentOrder) {
  router.push({ path: '/payment/result', query: { order_id: String(order.id), out_trade_no: order.out_trade_no } })
}

async function confirmCancel() {
  if (!cancelTargetId.value || actionLoading.value) return
  actionLoading.value = true
  try {
    await paymentAPI.cancelOrder(cancelTargetId.value)
    appStore.showSuccess(t('common.success'))
    cancelTargetId.value = null
    await fetchOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    actionLoading.value = false
  }
}

async function openRefundDialog(order: PaymentOrder) {
  if (actionLoading.value) return
  refundTarget.value = order
  refundReason.value = ''
  const refunded = order.status === 'PARTIALLY_REFUNDED' ? (order.refund_amount || 0) : 0
  const remaining = Math.max(0, Number((order.amount - refunded).toFixed(2)))
  refundAmount.value = remaining
  try {
    const res = await paymentAPI.getRefundableSummary()
    refundableSummary.value = res.data
    refundAmount.value = Math.max(0, Number(Math.min(remaining, res.data.online_refundable_balance).toFixed(2)))
  } catch {
    refundableSummary.value = null
  }
}

async function confirmRefund() {
  if (!refundTarget.value || !refundReason.value.trim() || refundAmount.value <= 0 || actionLoading.value) return
  actionLoading.value = true
  try {
    await paymentAPI.requestRefund(refundTarget.value.id, {
      amount: Number(refundAmount.value.toFixed(2)),
      reason: refundReason.value.trim(),
    })
    appStore.showSuccess(t('common.success'))
    refundTarget.value = null
    refundReason.value = ''
    await fetchOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    actionLoading.value = false
  }
}

function openAppealDialog(order: PaymentOrder) {
  if (actionLoading.value) return
  appealTarget.value = order
  appealReason.value = ''
}

async function confirmAppeal() {
  if (!appealTarget.value || !appealReason.value.trim() || actionLoading.value) return
  actionLoading.value = true
  try {
    await paymentAPI.appealRefund(appealTarget.value.id, { reason: appealReason.value.trim() })
    appStore.showSuccess(t('payment.orders.appealSubmitted'))
    appealTarget.value = null
    appealReason.value = ''
    await fetchOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    actionLoading.value = false
  }
}

function canRequestRefund(order: PaymentOrder): boolean {
  if (order.status !== 'COMPLETED' && order.status !== 'PARTIALLY_REFUNDED') return false
  if (order.order_type !== 'balance') return false
  if (order.subsite_review_status === 'subsite_rejected') return false
  const refunded = order.status === 'PARTIALLY_REFUNDED' ? (order.refund_amount || 0) : 0
  if (order.amount - refunded <= 0.005) return false
  if (!order.provider_instance_id) return false
  return refundEligibleProviders.value.has(order.provider_instance_id)
}

function canAppealRefund(order: PaymentOrder): boolean {
  return (order.status === 'COMPLETED' || order.status === 'PARTIALLY_REFUNDED') &&
    order.subsite_review_status === 'subsite_rejected'
}

async function loadRefundEligibility() {
  try {
    const res = await paymentAPI.getRefundEligibleProviders()
    refundEligibleProviders.value = new Set(res.data.provider_instance_ids || [])
  } catch { /* ignore — default to hiding refund button */ }
}

onMounted(() => { fetchOrders(); loadRefundEligibility() })
</script>

<style scoped>
.order-load-error{padding:13px 20px;border-bottom:1px solid var(--border);font-size:12px;color:var(--danger,#b42318);background:var(--surface-soft);overflow-wrap:anywhere}.order-action{display:inline-flex;align-items:center;gap:5px;padding:7px 8px;border-radius:6px;color:var(--accent);font-size:10px;white-space:nowrap}.order-action:hover{background:var(--surface-soft)}.order-action-cancel{color:var(--warning,#a77018)}.order-action:disabled{opacity:.5;cursor:not-allowed}.order-action:focus-visible{outline:2px solid var(--focus-ring,var(--accent));outline-offset:2px}.order-refund-summary{display:grid;gap:12px;padding:17px;border:1px solid var(--border);border-radius:10px;background:var(--surface-soft)}.order-refund-summary>div{display:flex;justify-content:space-between;gap:16px;font-size:12px}.order-refund-summary span{color:var(--muted)}.order-refund-summary strong{font-weight:500;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.pearl-order-row-actions{flex-wrap:wrap}@media(max-width:767px){.order-action{min-height:36px}}
</style>
