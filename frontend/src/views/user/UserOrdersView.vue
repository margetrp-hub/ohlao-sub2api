<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.myOrders')">
      <template #actions><button type="button" class="btn btn-secondary" @click="router.push('/purchase')"><ArrowLeft :size="15" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button></template>
      <div class="pearl-account-surface pearl-order-workspace">
        <div class="pearl-order-toolbar">
          <Select v-model="currentFilter" :options="statusFilters" class="pearl-order-filter" @change="handlePageChange(1)" />
          <div>
            <span class="pearl-order-count">{{ t('common.total') }} {{ pagination.total }}</span>
            <button type="button" @click="fetchOrders" :disabled="loading" class="btn btn-secondary" :title="t('common.refresh')" :aria-label="t('common.refresh')">
              <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
            </button>
          </div>
        </div>

      <p v-if="loadError" class="order-load-error" role="alert">{{ loadError }}</p>
      <PearlOrderHistoryTable :orders="orders" :loading="loading">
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
        </div>
        <div>
          <label class="input-label">{{ t('payment.refundReason') }}</label>
          <textarea v-model="refundReason" :disabled="actionLoading" rows="3" class="input mt-1 w-full" :placeholder="t('payment.refundReasonPlaceholder')" />
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button class="btn btn-secondary" :disabled="actionLoading" @click="closeRefund">{{ t('common.cancel') }}</button>
          <button class="btn btn-primary" :disabled="actionLoading || !refundReason.trim()" @click="confirmRefund">{{ actionLoading ? t('common.processing') : t('payment.orders.requestRefund') }}</button>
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
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { PaymentOrder } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import Pagination from '@/components/common/Pagination.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import PearlOrderHistoryTable from '@/ui/pearl/components/account/PearlOrderHistoryTable.vue'

const { t } = useI18n()
const router = useRouter()
const appStore = useAppStore()

const loading = ref(false)
const loadError = ref('')
let latestRequest = 0
const actionLoading = ref(false)
const orders = ref<PaymentOrder[]>([])
const refundEligibleProviders = ref<Set<string>>(new Set())
const currentFilter = ref('')
const cancelTargetId = ref<number | null>(null)
const refundTarget = ref<PaymentOrder | null>(null)
const refundReason = ref('')
const pagination = reactive({ page: 1, page_size: 20, total: 0 })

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

function handleCancel(orderId: number) { if (!actionLoading.value) cancelTargetId.value = orderId }
function closeCancel() { if (!actionLoading.value) cancelTargetId.value = null }
function closeRefund() { if (!actionLoading.value) refundTarget.value = null }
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

function openRefundDialog(order: PaymentOrder) { if (!actionLoading.value) { refundTarget.value = order; refundReason.value = '' } }

async function confirmRefund() {
  if (!refundTarget.value || !refundReason.value.trim() || actionLoading.value) return
  actionLoading.value = true
  try {
    await paymentAPI.requestRefund(refundTarget.value.id, { reason: refundReason.value.trim() })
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

function canRequestRefund(order: PaymentOrder): boolean {
  if (order.status !== 'COMPLETED') return false
  if (!order.provider_instance_id) return false
  return refundEligibleProviders.value.has(order.provider_instance_id)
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
