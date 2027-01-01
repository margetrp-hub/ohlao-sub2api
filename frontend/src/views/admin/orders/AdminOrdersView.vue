<template>
  <AppLayout>
    <TablePageLayout class="pearl-admin-page" surface-kind="orders">
      <template #actions>
        <button @click="loadOrders" :disabled="ordersLoading" class="btn btn-secondary" :title="t('common.refresh')">
          <Icon name="refresh" size="md" :class="ordersLoading ? 'animate-spin' : ''" />
        </button>
      </template>
      <template #filters>
        <div class="pearl-admin-filters pearl-admin-filters-five">
          <div class="pearl-admin-search"><input v-model="orderSearch" type="text" :placeholder="t('payment.admin.searchOrders')" class="input" @input="debounceLoadOrders" /></div>
          <Select v-model="orderFilters.status" :options="statusFilterOptions" class="pearl-admin-select" @change="onFilterChange" />
          <Select v-model="orderFilters.payment_type" :options="paymentTypeFilterOptions" class="pearl-admin-select" @change="onFilterChange" />
          <Select v-model="orderFilters.order_type" :options="orderTypeFilterOptions" class="pearl-admin-select" @change="onFilterChange" />
          <Select v-model="orderFilters.subsite_review_status" :options="reviewStatusFilterOptions" class="pearl-admin-select" @change="onFilterChange" />
        </div>
        <div v-if="userIdFilter" class="mt-3 flex flex-wrap items-center gap-2 text-xs" role="status">
          <span class="rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2.5 py-1 text-[var(--muted)]">
            {{ t('payment.admin.filteringByUser', { id: userIdFilter }) }}
          </span>
          <button type="button" class="btn btn-secondary btn-sm" @click="clearUserFilter">{{ t('common.clear') }}</button>
        </div>
      </template>
      <template #table>
        <OrderTable class="pearl-admin-orders-table" :orders="orders" :loading="ordersLoading" show-user>
        <template #actions="{ row }">
          <div class="flex items-center gap-1">
            <button @click="showOrderDetail(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-ui-muted hover:bg-ui-soft hover:text-ui-text">
              <Icon name="eye" size="sm" />
              {{ t('common.view') }}
            </button>
            <button v-if="row.status === 'PENDING'" @click="handleCancelOrder(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-900/20">
              <Icon name="x" size="sm" />
              {{ t('payment.orders.cancel') }}
            </button>
            <button v-if="row.status === 'FAILED'" @click="handleRetryOrder(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/20">
              <Icon name="refresh" size="sm" />
              {{ t('payment.admin.retry') }}
            </button>
            <template v-if="row.status === 'REFUND_REQUESTED'">
              <span v-if="row.refund_requested_amount || row.refund_amount" class="rounded-full border border-ui-border bg-ui-soft px-1.5 py-0.5 text-xs font-medium text-ui-text">{{ creditedAmountSymbol }}{{ (row.refund_requested_amount || row.refund_amount).toFixed(2) }}</span>
              <button @click="openRefundDialog(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/20">
                <Icon name="check" size="sm" />
                {{ t('payment.admin.approveRefund') }}
              </button>
              <button @click="openRejectRefundDialog(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-900/20">
                <Icon name="x" size="sm" />
                {{ t('payment.admin.rejectRefund') }}
              </button>
            </template>
            <button v-else-if="row.status === 'REFUND_FAILED'" @click="openRefundDialog(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/20">
              <Icon name="refresh" size="sm" />
              {{ t('payment.admin.retryRefund') }}
            </button>
            <button v-else-if="row.status === 'REFUND_PENDING'" :disabled="refundQueryingIds.has(row.id)" @click="handleQueryRefund(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 disabled:cursor-not-allowed disabled:text-ui-muted dark:text-primary-400 dark:hover:bg-primary-900/20">
              <Icon name="refresh" size="sm" :class="refundQueryingIds.has(row.id) ? 'animate-spin' : ''" />
              {{ t('payment.admin.queryRefundStatus') }}
            </button>
            <button v-else-if="row.status === 'COMPLETED' || row.status === 'PARTIALLY_REFUNDED'" @click="openRefundDialog(row)" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20">
              <Icon name="dollar" size="sm" />
              {{ t('payment.admin.refund') }}
            </button>
          </div>
        </template>
      </OrderTable>
      </template>
      <template #pagination>
      <Pagination v-if="orderPagination.total > 0" :page="orderPagination.page" :total="orderPagination.total" :page-size="orderPagination.page_size" @update:page="handleOrderPageChange" @update:pageSize="handleOrderPageSizeChange" />
      </template>
    </TablePageLayout>

    <!-- Order Detail Drawer with [ / ] stepping -->
    <UiDrawer
      v-model:open="showDetailDialog"
      side="right"
      :title="selectedOrder ? `${t('payment.admin.orderDetail')} · #${selectedOrder.id}` : t('payment.admin.orderDetail')"
      :pager="detailDrawerPager"
      @prev="openPrevOrder"
      @next="openNextOrder"
    >
      <div v-if="selectedOrder" class="pearl-admin-order-detail space-y-4">
        <div class="grid grid-cols-2 gap-4">
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.orderId') }}</p><p class="font-mono text-sm font-medium text-ui-text">#{{ selectedOrder.id }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.userId') }}</p><p class="font-mono text-sm font-medium text-ui-text">#{{ selectedOrder.user_id }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.orderNo') }}</p><p class="text-sm font-medium text-ui-text">{{ selectedOrder.out_trade_no }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.admin.orderType') }}</p><p class="text-sm text-ui-text-default">{{ selectedOrder.order_type === 'subscription' ? t('payment.admin.subscriptionOrder') : t('payment.admin.balanceOrder') }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.status') }}</p><OrderStatusBadge :status="selectedOrder.status" /></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.amount') }}</p><p class="text-sm font-medium text-ui-text">{{ creditedAmountSymbol }}{{ selectedOrder.amount.toFixed(2) }}</p></div>
          <div v-if="(selectedOrder.bonus_amount ?? 0) > 0"><p class="text-xs text-ui-muted">{{ t('payment.orders.baseAmount') }}</p><p class="text-sm font-medium text-ui-text">{{ creditedAmountSymbol }}{{ Math.max(0, selectedOrder.amount - (selectedOrder.bonus_amount ?? 0)).toFixed(2) }}</p></div>
          <div v-if="(selectedOrder.bonus_amount ?? 0) > 0"><p class="text-xs text-ui-muted">{{ t('payment.orders.bonusAmount') }}</p><p class="text-sm font-medium text-amber-600 dark:text-amber-400">+{{ creditedAmountSymbol }}{{ (selectedOrder.bonus_amount ?? 0).toFixed(2) }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.payAmount') }}</p><p class="text-sm font-medium text-ui-text">{{ paymentAmountSymbol(selectedOrder) }}{{ selectedOrder.pay_amount.toFixed(2) }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.paymentMethod') }}</p><p class="text-sm text-ui-text-default">{{ t('payment.methods.' + selectedOrder.payment_type, selectedOrder.payment_type) }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.admin.feeRate') }}</p><p class="text-sm text-ui-text-default">{{ selectedOrder.fee_rate }}%</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.orders.createdAt') }}</p><p class="text-sm text-ui-text-default">{{ formatDateTime(selectedOrder.created_at) }}</p></div>
          <div><p class="text-xs text-ui-muted">{{ t('payment.admin.expiresAt') }}</p><p class="text-sm text-ui-text-default">{{ formatDateTime(selectedOrder.expires_at) }}</p></div>
          <div v-if="selectedOrder.paid_at"><p class="text-xs text-ui-muted">{{ t('payment.admin.paidAt') }}</p><p class="text-sm text-ui-text-default">{{ formatDateTime(selectedOrder.paid_at) }}</p></div>
          <div v-if="selectedOrder.completed_at"><p class="text-xs text-ui-muted">{{ t('payment.admin.completedAt') }}</p><p class="text-sm text-ui-text-default">{{ formatDateTime(selectedOrder.completed_at) }}</p></div>
          <div v-if="selectedOrder.refund_amount"><p class="text-xs text-ui-muted">{{ t('payment.admin.refundAmount') }}</p><p class="text-sm font-medium text-red-600 dark:text-red-400">{{ creditedAmountSymbol }}{{ selectedOrder.refund_amount.toFixed(2) }}</p></div>
          <div v-if="selectedOrder.subsite_id"><p class="text-xs text-ui-muted">{{ t('payment.admin.subsiteSource') }}</p><p class="text-sm font-medium text-indigo-600 dark:text-indigo-400">{{ selectedOrder.subsite_name || `#${selectedOrder.subsite_id}` }}</p></div>
          <div v-if="(selectedOrder.refund_requested_amount ?? 0) > 0"><p class="text-xs text-ui-muted">{{ t('payment.admin.refundRequestedAmount') }}</p><p class="text-sm font-medium text-purple-600 dark:text-purple-400">{{ creditedAmountSymbol }}{{ (selectedOrder.refund_requested_amount ?? 0).toFixed(2) }}</p></div>
          <div v-if="(selectedOrder.refund_hold_amount ?? 0) > 0"><p class="text-xs text-ui-muted">{{ t('payment.admin.refundHoldAmount') }}</p><p class="text-sm font-medium text-amber-600 dark:text-amber-400">{{ creditedAmountSymbol }}{{ (selectedOrder.refund_hold_amount ?? 0).toFixed(2) }}</p></div>
          <div v-if="(selectedOrder.refund_fee_amount ?? 0) > 0"><p class="text-xs text-ui-muted">{{ t('payment.admin.refundFeeAmount') }}</p><p class="text-sm text-ui-text-default">{{ creditedAmountSymbol }}{{ (selectedOrder.refund_fee_amount ?? 0).toFixed(2) }}</p></div>
          <div v-if="selectedOrder.subsite_review_status && selectedOrder.subsite_review_status !== 'none'"><p class="text-xs text-ui-muted">{{ t('payment.admin.subsiteReviewStatus') }}</p><p class="text-sm text-ui-text-default">{{ subsiteReviewLabel(selectedOrder.subsite_review_status) }}</p></div>
          <div v-if="selectedOrder.subsite_review_note" class="col-span-2"><p class="text-xs text-ui-muted">{{ t('payment.admin.subsiteReviewNote') }}</p><p class="text-sm text-ui-text-default">{{ selectedOrder.subsite_review_note }}</p></div>
          <div v-if="selectedOrder.user_appeal_reason" class="col-span-2"><p class="text-xs text-ui-muted">{{ t('payment.admin.userAppealReason') }}</p><p class="text-sm text-amber-700 dark:text-amber-300">{{ selectedOrder.user_appeal_reason }}</p></div>
          <div v-if="selectedOrder.refund_reason" class="col-span-2"><p class="text-xs text-ui-muted">{{ t('payment.admin.refundReason') }}</p><p class="text-sm text-ui-text-default">{{ selectedOrder.refund_reason }}</p></div>
          <!-- Refund request info -->
          <div v-if="selectedOrder.refund_requested_at" class="col-span-2 border-t border-ui-border pt-3">
            <p class="mb-2 text-xs font-medium text-purple-600 dark:text-purple-400">{{ t('payment.admin.refundRequestInfo') }}</p>
            <div class="grid grid-cols-2 gap-4">
              <div>
                <p class="text-xs text-ui-muted">{{ t('payment.admin.refundRequestedAt') }}</p>
                <p class="text-sm text-ui-text-default">{{ formatDateTime(selectedOrder.refund_requested_at) }}</p>
              </div>
              <div>
                <p class="text-xs text-ui-muted">{{ t('payment.admin.refundRequestedBy') }}</p>
                <p class="text-sm text-ui-text-default">#{{ selectedOrder.refund_requested_by }}</p>
              </div>
              <div class="col-span-2">
                <p class="text-xs text-ui-muted">{{ t('payment.admin.refundRequestReason') }}</p>
                <p class="text-sm text-ui-text-default">{{ selectedOrder.refund_request_reason }}</p>
              </div>
            </div>
          </div>
        </div>
        <!-- Audit Logs -->
        <div v-if="orderAuditLogs.length > 0" class="border-t border-ui-border pt-4">
          <p class="mb-2 text-xs font-medium text-ui-muted">{{ t('payment.admin.auditLogs') }}</p>
          <div class="max-h-48 space-y-2 overflow-y-auto">
            <div v-for="log in orderAuditLogs" :key="log.id" class="rounded-lg border border-gray-100 bg-ui-soft p-2.5 dark:border-dark-600">
              <div class="flex items-center justify-between">
                <span class="text-xs font-medium text-ui-text-default">{{ log.action }}</span>
                <span class="text-xs text-gray-400">{{ formatDateTime(log.created_at) }}</span>
              </div>
              <div v-if="log.detail" class="mt-1 break-all text-xs text-ui-muted">{{ log.detail }}</div>
              <div v-if="log.operator" class="mt-1 text-xs text-gray-400">{{ t('payment.admin.operator') }}: {{ log.operator }}</div>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <div v-if="selectedOrder" class="flex w-full flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="selectedOrder.status === 'PENDING'"
              type="button"
              class="btn btn-danger"
              @click="showDetailDialog = false; handleCancelOrder(selectedOrder)"
            >{{ t('payment.orders.cancel') }}</button>
            <button
              v-else-if="selectedOrder.status === 'REFUND_REQUESTED'"
              type="button"
              class="btn btn-secondary"
              @click="showDetailDialog = false; openRejectRefundDialog(selectedOrder)"
            >{{ t('payment.admin.rejectRefund') }}</button>
            <button
              v-else-if="selectedOrder.status === 'COMPLETED' || selectedOrder.status === 'PARTIALLY_REFUNDED'"
              type="button"
              class="btn btn-danger"
              @click="showDetailDialog = false; openRefundDialog(selectedOrder)"
            >{{ t('payment.admin.refund') }}</button>
          </div>
          <div class="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" class="btn btn-secondary" @click="showDetailDialog = false">{{ t('common.close') }}</button>
            <button
              v-if="selectedOrder.status === 'FAILED'"
              type="button"
              class="btn btn-primary"
              @click="showDetailDialog = false; handleRetryOrder(selectedOrder)"
            >{{ t('payment.admin.retry') }}</button>
            <button
              v-else-if="selectedOrder.status === 'REFUND_REQUESTED'"
              type="button"
              class="btn btn-primary"
              @click="showDetailDialog = false; openRefundDialog(selectedOrder)"
            >{{ t('payment.admin.approveRefund') }}</button>
            <button
              v-else-if="selectedOrder.status === 'REFUND_FAILED'"
              type="button"
              class="btn btn-primary"
              @click="showDetailDialog = false; openRefundDialog(selectedOrder)"
            >{{ t('payment.admin.retryRefund') }}</button>
            <button
              v-else-if="selectedOrder.status === 'REFUND_PENDING'"
              type="button"
              class="btn btn-primary"
              :disabled="refundQueryingIds.has(selectedOrder.id)"
              @click="handleQueryRefund(selectedOrder)"
            >{{ t('payment.admin.queryRefundStatus') }}</button>
          </div>
        </div>
      </template>
    </UiDrawer>

    <AdminRefundDialog :show="showRefundDialog" :order="selectedOrder" :user-balance="refundUserBalance" :submitting="refundSubmitting" :require-force="refundRequireForce" :warning="refundWarning" @confirm="handleRefund" @cancel="closeRefundDialog" />

    <ConfirmDialog
      data-testid="cancel-order-confirm"
      :show="Boolean(pendingCancelOrder)"
      :title="t('admin.orders.cancelConfirmTitle')"
      :message="pendingCancelOrder ? t('admin.orders.cancelConfirmMessage', { id: pendingCancelOrder.id, orderNo: pendingCancelOrder.out_trade_no }) : ''"
      :confirm-text="t('payment.orders.cancel')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="confirmCancelOrder"
      @cancel="pendingCancelOrder = null"
    />

    <ConfirmDialog
      data-testid="retry-order-confirm"
      :show="Boolean(pendingRetryOrder)"
      :title="t('admin.orders.retryConfirmTitle')"
      :message="pendingRetryOrder ? t('admin.orders.retryConfirmMessage', { id: pendingRetryOrder.id, orderNo: pendingRetryOrder.out_trade_no, amount: `${creditedAmountSymbol}${pendingRetryOrder.amount.toFixed(2)}` }) : ''"
      :confirm-text="t('payment.admin.retry')"
      :cancel-text="t('common.cancel')"
      @confirm="confirmRetryOrder"
      @cancel="pendingRetryOrder = null"
    />

    <!-- Reject Refund Request Dialog -->
    <BaseDialog :show="showRejectRefundDialog" :title="t('payment.admin.rejectRefundTitle')" @close="showRejectRefundDialog = false">
      <div v-if="selectedOrder" class="space-y-3">
        <div class="text-sm text-ui-text-default">
          #{{ selectedOrder.id }} · {{ selectedOrder.out_trade_no }}
          <span v-if="(selectedOrder.refund_hold_amount ?? 0) > 0" class="ml-2 text-xs text-amber-600 dark:text-amber-400">
            ({{ t('payment.admin.refundHoldAmount') }}: {{ creditedAmountSymbol }}{{ (selectedOrder.refund_hold_amount ?? 0).toFixed(2) }})
          </span>
        </div>
        <textarea
          v-model="rejectRefundReason"
          rows="3"
          class="input w-full"
          :placeholder="t('payment.admin.rejectRefundReasonPlaceholder')"
        />
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="refundSubmitting" @click="showRejectRefundDialog = false">{{ t('common.cancel') }}</button>
          <button type="button" class="btn btn-primary" :disabled="refundSubmitting || !rejectRefundReason.trim()" @click="confirmRejectRefund">
            {{ refundSubmitting ? t('common.processing') : t('payment.admin.rejectRefund') }}
          </button>
        </div>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { adminPaymentAPI } from '@/api/admin/payment'
import { adminAPI } from '@/api/admin'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { formatOrderDateTime } from '@/components/payment/orderUtils'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import '@/ui/pearl/components/account/admin-pages.css'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { UiDrawer, type DrawerPager } from '@ai-design-system/ui/primitives'
import AdminRefundDialog from '@/components/admin/payment/AdminRefundDialog.vue'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import OrderTable from '@/components/payment/OrderTable.vue'
import { currencySymbol } from '@/components/payment/currency'

interface AuditLog {
  id: number
  action: string
  detail: string | null
  operator: string | null
  created_at: string
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()

const ordersLoading = ref(false)
const orders = ref<PaymentOrder[]>([])
const orderSearch = ref('')
const userIdFilter = ref<number | null>(null)
const orderFilters = reactive({ status: '', payment_type: '', order_type: '', subsite_review_status: '' })
const orderPagination = reactive({ page: 1, page_size: 20, total: 0 })
const selectedOrder = ref<PaymentOrder | null>(null)
const showDetailDialog = ref(false)
const showRefundDialog = ref(false)
const showRejectRefundDialog = ref(false)
const rejectRefundReason = ref('')
const refundSubmitting = ref(false)
const refundUserBalance = ref<number | null>(null)
let refundBalanceReqSeq = 0
const pendingCancelOrder = ref<PaymentOrder | null>(null)
const pendingRetryOrder = ref<PaymentOrder | null>(null)
const refundRequireForce = ref(false)
const refundWarning = ref('')
const refundQueryingIds = ref(new Set<number>())
const orderAuditLogs = ref<AuditLog[]>([])
const creditedAmountSymbol = currencySymbol('USD')

function paymentAmountSymbol(order: PaymentOrder | null | undefined): string {
  return currencySymbol(order?.currency)
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let ordersAbortController: AbortController | null = null
function debounceLoadOrders() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    orderPagination.page = 1
    void loadOrders()
  }, 300)
}

function onFilterChange() {
  orderPagination.page = 1
  void loadOrders()
}

async function loadOrders() {
  ordersAbortController?.abort()
  const controller = new AbortController()
  ordersAbortController = controller
  ordersLoading.value = true
  try {
    const res = await adminPaymentAPI.getOrders({
      page: orderPagination.page, page_size: orderPagination.page_size,
      keyword: orderSearch.value || undefined, status: orderFilters.status || undefined,
      payment_type: orderFilters.payment_type || undefined, order_type: orderFilters.order_type || undefined,
      subsite_review_status: orderFilters.subsite_review_status || undefined,
      user_id: userIdFilter.value || undefined,
    }, { signal: controller.signal })
    if (controller.signal.aborted) return
    orders.value = res.data.items || []
    orderPagination.total = res.data.total || 0
  } catch (err: any) {
    if (controller.signal.aborted || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') return
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    if (ordersAbortController === controller) ordersLoading.value = false
  }
}

onUnmounted(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  ordersAbortController?.abort()
})

function handleOrderPageChange(page: number) { orderPagination.page = page; loadOrders() }
function handleOrderPageSizeChange(size: number) { orderPagination.page_size = size; orderPagination.page = 1; loadOrders() }

function clearUserFilter() {
  userIdFilter.value = null
  const query = { ...route.query }
  delete query.user_id
  void router.replace({ path: route.path, query })
  orderPagination.page = 1
  void loadOrders()
}

const statusFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allStatuses') },
  { value: 'PENDING', label: t('payment.status.pending') },
  { value: 'PAID', label: t('payment.status.paid') },
  { value: 'COMPLETED', label: t('payment.status.completed') },
  { value: 'EXPIRED', label: t('payment.status.expired') },
  { value: 'CANCELLED', label: t('payment.status.cancelled') },
  { value: 'FAILED', label: t('payment.status.failed') },
  { value: 'PARTIALLY_REFUNDED', label: t('payment.status.partially_refunded') },
  { value: 'REFUNDED', label: t('payment.status.refunded') },
  { value: 'REFUND_REQUESTED', label: t('payment.status.refund_requested') },
  { value: 'REFUND_PENDING', label: t('payment.status.refund_pending') },
  { value: 'REFUND_FAILED', label: t('payment.status.refund_failed') },
])

const reviewStatusFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allReviewStatuses') },
  { value: 'pending_subsite', label: t('payment.orders.reviewPendingSubsite') },
  { value: 'subsite_approved', label: t('payment.orders.reviewSubsiteApproved') },
  { value: 'subsite_rejected', label: t('payment.orders.reviewSubsiteRejected') },
  { value: 'escalated_to_admin', label: t('payment.orders.reviewEscalatedToAdmin') },
])

function subsiteReviewLabel(status?: string): string {
  switch (status) {
    case 'pending_subsite': return t('payment.orders.reviewPendingSubsite')
    case 'subsite_approved': return t('payment.orders.reviewSubsiteApproved')
    case 'subsite_rejected': return t('payment.orders.reviewSubsiteRejected')
    case 'escalated_to_admin': return t('payment.orders.reviewEscalatedToAdmin')
    default: return ''
  }
}

const paymentTypeFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allPaymentTypes') },
  { value: 'alipay', label: t('payment.methods.alipay') },
  { value: 'wxpay', label: t('payment.methods.wxpay') },
  { value: 'stripe', label: t('payment.methods.stripe') },
  { value: 'airwallex', label: t('payment.methods.airwallex') },
])

const orderTypeFilterOptions = computed(() => [
  { value: '', label: t('payment.admin.allOrderTypes') },
  { value: 'balance', label: t('payment.admin.balanceOrder') },
  { value: 'subscription', label: t('payment.admin.subscriptionOrder') },
])

let detailReqSeq = 0

const selectedOrderIndex = computed(() =>
  selectedOrder.value ? orders.value.findIndex((o) => o.id === selectedOrder.value!.id) : -1,
)

const detailDrawerPager = computed<DrawerPager | undefined>(() =>
  selectedOrderIndex.value >= 0
    ? {
        current: selectedOrderIndex.value + 1,
        total: orders.value.length,
      }
    : undefined,
)

function openPrevOrder() {
  if (selectedOrderIndex.value > 0) {
    void showOrderDetail(orders.value[selectedOrderIndex.value - 1])
  }
}

function openNextOrder() {
  if (selectedOrderIndex.value >= 0 && selectedOrderIndex.value < orders.value.length - 1) {
    void showOrderDetail(orders.value[selectedOrderIndex.value + 1])
  }
}

async function showOrderDetail(order: PaymentOrder) {
  const seq = ++detailReqSeq
  selectedOrder.value = order
  orderAuditLogs.value = []
  showDetailDialog.value = true
  try {
    const res = await adminPaymentAPI.getOrder(order.id)
    if (seq !== detailReqSeq) return
    const data = res.data as unknown as Record<string, unknown>
    if (data.order) selectedOrder.value = data.order as PaymentOrder
    orderAuditLogs.value = ((data.auditLogs || data.audit_logs || []) as unknown) as AuditLog[]
  } catch (_err: unknown) { /* keep cached order data */ }
}

function handleCancelOrder(order: PaymentOrder) {
  pendingCancelOrder.value = order
}

async function confirmCancelOrder() {
  const order = pendingCancelOrder.value
  if (!order) return
  pendingCancelOrder.value = null
  try { await adminPaymentAPI.cancelOrder(order.id); appStore.showSuccess(t('payment.admin.orderCancelled')); loadOrders() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

function handleRetryOrder(order: PaymentOrder) {
  pendingRetryOrder.value = order
}

async function confirmRetryOrder() {
  const order = pendingRetryOrder.value
  if (!order) return
  pendingRetryOrder.value = null
  try { await adminPaymentAPI.retryRecharge(order.id); appStore.showSuccess(t('payment.admin.retrySuccess')); loadOrders() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

async function openRefundDialog(order: PaymentOrder) {
  selectedOrder.value = order
  refundUserBalance.value = null
  refundRequireForce.value = false
  refundWarning.value = ''
  showRefundDialog.value = true
  const seq = ++refundBalanceReqSeq
  if (!order.user_id) return
  try {
    const user = await adminAPI.users.getById(order.user_id)
    if (seq !== refundBalanceReqSeq || !showRefundDialog.value || selectedOrder.value?.id !== order.id) return
    const bal = Number(user?.balance)
    refundUserBalance.value = Number.isFinite(bal) ? bal : null
  } catch {
    // Graceful fallback: keep userBalance null if user lookup fails
  }
}

function closeRefundDialog() {
  refundBalanceReqSeq += 1
  showRefundDialog.value = false
  refundUserBalance.value = null
  refundRequireForce.value = false
  refundWarning.value = ''
}

function openRejectRefundDialog(order: PaymentOrder) {
  selectedOrder.value = order
  rejectRefundReason.value = ''
  showRejectRefundDialog.value = true
}

async function confirmRejectRefund() {
  if (!selectedOrder.value || !rejectRefundReason.value.trim()) return
  refundSubmitting.value = true
  try {
    await adminPaymentAPI.rejectRefundRequest(selectedOrder.value.id, { reason: rejectRefundReason.value.trim() })
    appStore.showSuccess(t('payment.admin.rejectRefundSuccess'))
    showRejectRefundDialog.value = false
    await loadOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    refundSubmitting.value = false
  }
}

function isRefundPendingWarning(warning: string | undefined): boolean {
  return /pending|处理中|待/.test(String(warning || '').toLowerCase())
}

async function handleRefund(data: { amount: number; reason: string; deduct_balance: boolean; force: boolean }) {
  if (!selectedOrder.value) return
  refundSubmitting.value = true
  try {
    const res = await adminPaymentAPI.refundOrder(selectedOrder.value.id, { amount: data.amount, reason: data.reason, deduct_balance: data.deduct_balance, force: data.force })
    if (res.data.success) {
      appStore.showSuccess(t('payment.admin.refundSuccess'))
      closeRefundDialog()
      loadOrders()
      return
    }
    if (isRefundPendingWarning(res.data.warning)) {
      appStore.showSuccess(t('payment.admin.refundPending'))
      closeRefundDialog()
      loadOrders()
      return
    }
    if (res.data.require_force) {
      // Backend needs an explicit force confirmation (e.g. the user spent their
      // balance after requesting the refund). Keep the dialog open and surface
      // the force checkbox instead of dropping the admin back to the list.
      refundRequireForce.value = true
      refundWarning.value = res.data.warning || ''
      return
    }
    appStore.showError(res.data.warning || t('common.error'))
  } catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  finally { refundSubmitting.value = false }
}

async function handleQueryRefund(order: PaymentOrder) {
  refundQueryingIds.value = new Set(refundQueryingIds.value).add(order.id)
  try {
    const res = await adminPaymentAPI.queryRefund(order.id)
    if (res.data.success) {
      appStore.showSuccess(t('payment.admin.refundSuccess'))
    } else if (isRefundPendingWarning(res.data.warning)) {
      appStore.showSuccess(t('payment.admin.refundPending'))
    } else {
      appStore.showError(res.data.warning || t('common.error'))
    }
    loadOrders()
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    const next = new Set(refundQueryingIds.value)
    next.delete(order.id)
    refundQueryingIds.value = next
  }
}

function formatDateTime(dateStr: string): string { return formatOrderDateTime(dateStr) }

onMounted(() => {
  const rawUserId = Array.isArray(route.query.user_id) ? route.query.user_id[0] : route.query.user_id
  const parsedUserId = Number(rawUserId)
  userIdFilter.value = Number.isSafeInteger(parsedUserId) && parsedUserId > 0 ? parsedUserId : null
  const rawSearch = Array.isArray(route.query.search) ? route.query.search[0] : route.query.search
  if (typeof rawSearch === 'string' && rawSearch.trim()) {
    orderSearch.value = rawSearch.trim()
  }
  void loadOrders()
})
</script>
