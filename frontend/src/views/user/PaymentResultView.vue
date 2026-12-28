<template>
  <PearlPaymentPage :title="t('payment.title')" standalone :busy="loading">
    <PearlPaymentState v-if="loading" state="loading" :title="t('common.loading')" />
    <template v-else>
      <PearlPaymentState :state="isSuccess ? 'success' : isPending || !isTerminal ? 'pending' : 'error'" :title="statusTitle"
        :description="statusDescription" />
      <p v-if="statusUnavailable && order" class="pearl-payment-document-error" role="status">{{ t('payment.result.statusUnavailable') }}</p>
      <div v-if="order" class="pearl-payment-document-details">
        <dl class="pearl-checkout-lines">
          <div v-if="hasOrderId(order)"><dt>{{ t('payment.orders.orderId') }}</dt><dd>#{{ order.id }}</dd></div>
          <div v-if="order.out_trade_no"><dt>{{ t('payment.orders.orderNo') }}</dt><dd>{{ order.out_trade_no }}</dd></div>
          <div v-if="hasAmountFields(order)"><dt>{{ t('payment.orders.baseAmount') }}</dt><dd>{{ formatGatewayAmount(baseAmount) }}</dd></div>
          <div v-if="hasAmountFields(order) && order.fee_rate > 0"><dt>{{ t('payment.orders.fee') }} ({{ order.fee_rate }}%)</dt><dd>{{ formatGatewayAmount(feeAmount) }}</dd></div>
          <div v-if="hasAmountFields(order)" class="pearl-checkout-credited"><dt>{{ t('payment.orders.payAmount') }}</dt><dd>{{ formatGatewayAmount(order.pay_amount) }}</dd></div>
          <div v-if="hasAmountFields(order) && orderBonusAmount(order) > 0"><dt>{{ t('payment.orders.bonusAmount') }}</dt><dd class="pearl-checkout-saving">+${{ orderBonusAmount(order).toFixed(2) }}</dd></div>
          <div v-if="hasAmountFields(order) && (order.amount !== order.pay_amount || orderBonusAmount(order) > 0)"><dt>{{ t('payment.orders.creditedAmount') }}</dt><dd>{{ order.order_type === 'balance' ? '$' + order.amount.toFixed(2) : formatGatewayAmount(order.amount) }}</dd></div>
          <div v-if="hasPaymentType(order)"><dt>{{ t('payment.orders.paymentMethod') }}</dt><dd>{{ t(paymentMethodI18nKey(order.payment_type), normalizedOrderPaymentType(order.payment_type)) }}</dd></div>
          <div><dt>{{ t('payment.orders.status') }}</dt><dd><OrderStatusBadge :status="displayOrderStatus(order.status)" /></dd></div>
        </dl>
      </div>
      <div v-else-if="returnInfo" class="pearl-payment-document-details">
        <dl class="pearl-checkout-lines">
          <div v-if="returnInfo.outTradeNo"><dt>{{ t('payment.orders.orderId') }}</dt><dd>{{ returnInfo.outTradeNo }}</dd></div>
          <div v-if="returnInfo.money"><dt>{{ t('payment.orders.payAmount') }}</dt><dd>{{ formatGatewayAmount(Number(returnInfo.money) || 0) }}</dd></div>
          <div v-if="returnInfo.type"><dt>{{ t('payment.orders.paymentMethod') }}</dt><dd>{{ t(paymentMethodI18nKey(returnInfo.type), normalizedOrderPaymentType(returnInfo.type)) }}</dd></div>
        </dl>
      </div>
    </template>
    <template v-if="!loading" #actions>
      <button v-if="lookupAvailable && !isTerminal" type="button" class="btn btn-primary" data-testid="result-refresh-status" :disabled="refreshing" @click="refreshStatus(true)"><RefreshCw :size="15" :class="{ 'pearl-payment-spinner': refreshing }" aria-hidden="true" />{{ t('common.refresh') }}</button>
      <button type="button" class="btn btn-secondary" @click="router.push('/purchase')"><ArrowLeft :size="15" aria-hidden="true" />{{ t('payment.result.backToRecharge') }}</button>
      <button type="button" :class="['btn', isSuccess ? 'btn-secondary' : 'btn-primary']" data-testid="result-view-orders" @click="router.push('/orders')">{{ t('payment.result.viewOrders') }}<ArrowUpRight :size="15" aria-hidden="true" /></button>
      <button v-if="isSuccess" type="button" class="btn btn-primary" data-testid="result-connect-now" @click="router.push(connectDestination)">{{ t('payment.result.connectNow') }}<ArrowUpRight :size="15" aria-hidden="true" /></button>
    </template>
  </PearlPaymentPage>
</template>

<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, RefreshCw } from '@lucide/vue'
import PearlPaymentPage from '@/ui/pearl/components/payment/PearlPaymentPage.vue'
import PearlPaymentState from '@/ui/pearl/components/payment/PearlPaymentState.vue'
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import OrderStatusBadge from '@/components/payment/OrderStatusBadge.vue'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  clearPaymentRecoverySnapshot,
  readPaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { usePaymentStore } from '@/stores/payment'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { paymentAPI } from '@/api/payment'
import type { PublicOrderVerifyResult } from '@/api/payment'
import type { OrderStatus, PaymentOrder } from '@/types/payment'
import { formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { normalizePaymentMethodForDisplay, paymentMethodI18nKey } from './paymentUx'
import { emitAITroupeTopUp } from '@/constants/aiTroupePersonas'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const paymentStore = usePaymentStore()
const authStore = useAuthStore()
const subscriptionStore = useSubscriptionStore()

type ResolvedOrder = PaymentOrder | PublicOrderVerifyResult

const order = ref<ResolvedOrder | null>(null)
const loading = ref(true)
const currency = ref('CNY')
const refreshing = ref(false)
const statusUnavailable = ref(false)
const lookupAvailable = ref(false)

interface ReturnInfo {
  outTradeNo: string
  money: string
  type: string
  tradeStatus: string
}
const returnInfo = ref<ReturnInfo | null>(null)

const SUCCESS_STATUSES = new Set(['COMPLETED'])
const PENDING_STATUSES = new Set(['PENDING', 'CREATED', 'WAITING', 'PROCESSING', 'PAID', 'RECHARGING'])
const TERMINAL_STATUSES = new Set(['COMPLETED', 'CANCELLED', 'EXPIRED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'])
const STATUS_REFRESH_INTERVAL_MS = 2000
const STATUS_REFRESH_MAX_ATTEMPTS = 15

let statusRefreshTimer: ReturnType<typeof setTimeout> | null = null
let fulfillmentRefreshStarted = false
let restoredOrderId: number | undefined
const refreshAttempts = ref(0)
let disposed = false
let refreshOrder: (() => Promise<ResolvedOrder | null>) | null = null

/** 充值金额 = pay_amount / (1 + fee_rate/100)，fee_rate=0 时等于 pay_amount */
const baseAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return order.value.pay_amount ?? 0
  return Math.round((order.value.pay_amount / (1 + feeRate / 100)) * 100) / 100
})

/** 手续费 = pay_amount - baseAmount */
const feeAmount = computed(() => {
  if (!hasAmountFields(order.value)) return 0
  const feeRate = Number(order.value.fee_rate) || 0
  if (feeRate <= 0) return 0
  return Math.round((order.value.pay_amount - baseAmount.value) * 100) / 100
})

const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

const isSuccess = computed(() => {
  return isSuccessStatus(order.value?.status)
})

const isSubscriptionOrder = computed(() => {
  return Boolean(order.value && 'order_type' in order.value && order.value.order_type === 'subscription')
})

const connectDestination = computed(() => {
  return isSubscriptionOrder.value ? '/keys?action=create' : '/keys/connect'
})

const isPending = computed(() => {
  return isPendingStatus(order.value?.status)
})
const isTerminal = computed(() => TERMINAL_STATUSES.has(normalizeOrderStatus(order.value?.status)))
const fulfillmentPending = computed(() => ['PAID', 'RECHARGING'].includes(normalizeOrderStatus(order.value?.status)))

const statusTitle = computed(() => {
  if (isSuccess.value) {
    return t('payment.result.success')
  }
  if (fulfillmentPending.value) return t('payment.result.fulfillmentPending')
  if (isPending.value) {
    return t('payment.result.processing')
  }
  if (!isTerminal.value) return t('payment.result.statusUnknown')
  return t(`payment.status.${normalizeOrderStatus(order.value?.status).toLowerCase()}`)
})
const statusDescription = computed(() => {
  if (isTerminal.value) return undefined
  if (statusUnavailable.value || !order.value) return t('payment.result.statusUnavailable')
  if (refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS) return t('payment.result.refreshPaused')
  return t(fulfillmentPending.value ? 'payment.result.doNotPayAgain' : 'payment.result.processingHint')
})

function normalizedOrderPaymentType(paymentType: string): string {
  return normalizePaymentMethodForDisplay(paymentType || '') || paymentType || ''
}

function formatGatewayAmount(value: number): string {
  return formatPaymentAmount(value, currency.value, localeCode.value)
}

function setResolvedOrder(nextOrder: ResolvedOrder | null): void {
  if (disposed) return
  order.value = nextOrder
  if (nextOrder && 'currency' in nextOrder && nextOrder.currency) {
    currency.value = normalizePaymentCurrency(nextOrder.currency)
  }
  refreshAfterFulfillment(nextOrder)
}

function refreshAfterFulfillment(nextOrder: ResolvedOrder | null): void {
  if (!nextOrder || fulfillmentRefreshStarted || normalizeOrderStatus(nextOrder.status) !== 'COMPLETED') {
    return
  }
  fulfillmentRefreshStarted = true
  if ('order_type' in nextOrder && nextOrder.order_type === 'subscription') {
    if (authStore.isAuthenticated) {
      void subscriptionStore.fetchActiveSubscriptions(true).catch(() => {
        // A refresh failure must not change the confirmed order status.
      })
    }
    return
  }
  if ('order_type' in nextOrder && nextOrder.order_type !== 'balance') {
    return
  }
  if (hasAmountFields(nextOrder) && nextOrder.amount > 0) {
    emitAITroupeTopUp({ amount: nextOrder.amount, source: 'payment' })
  }

  void authStore.refreshUser().catch(() => {
    // The order result remains authoritative even if refreshing profile data fails.
  })
}

function hasOrderId(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'id' in nextOrder && typeof nextOrder.id === 'number'
}

function hasAmountFields(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'pay_amount' in nextOrder && typeof nextOrder.pay_amount === 'number' && 'amount' in nextOrder && typeof nextOrder.amount === 'number'
}

/** 充值赠送额度（USD）；老接口/订阅订单没有该字段时视为 0 */
function orderBonusAmount(target: unknown): number {
  const value = (target as { bonus_amount?: unknown } | null | undefined)?.bonus_amount
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

function hasPaymentType(nextOrder: ResolvedOrder | null): nextOrder is PaymentOrder {
  return !!nextOrder && 'payment_type' in nextOrder && typeof nextOrder.payment_type === 'string' && nextOrder.payment_type.trim() !== ''
}

function normalizeOrderStatus(status: string | null | undefined): string {
  return String(status || '').trim().toUpperCase()
}

function displayOrderStatus(status: string): OrderStatus {
  return normalizeOrderStatus(status) as OrderStatus
}

function isSuccessStatus(status: string | null | undefined): boolean {
  return SUCCESS_STATUSES.has(normalizeOrderStatus(status))
}

function isPendingStatus(status: string | null | undefined): boolean {
  return PENDING_STATUSES.has(normalizeOrderStatus(status))
}

function readRouteQueryString(key: string): string {
  const value = route.query[key]
  if (Array.isArray(value)) {
    return typeof value[0] === 'string' ? value[0] : ''
  }
  return typeof value === 'string' ? value : ''
}

function restoreRecoverySnapshot(context: {
  resumeToken: string
  routeOrderId: number
  routeOutTradeNo: string
}) {
  if (typeof window === 'undefined') {
    return null
  }

  const rawSnapshot = window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY)
  if (!rawSnapshot) {
    return null
  }

  if (context.resumeToken) {
    return readPaymentRecoverySnapshot(rawSnapshot, {
      resumeToken: context.resumeToken,
      allowExpiredForStatusCheck: true,
    })
  }

  if (!context.routeOrderId && !context.routeOutTradeNo) {
    return null
  }

  const restored = readPaymentRecoverySnapshot(rawSnapshot, { allowExpiredForStatusCheck: true })
  if (!restored) {
    return null
  }

  if (context.routeOrderId > 0 && restored.orderId !== context.routeOrderId) {
    return null
  }

  if (context.routeOutTradeNo && restored.outTradeNo !== context.routeOutTradeNo) {
    return null
  }

  return restored
}

async function resolveOrderFromResumeToken(resumeToken: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.resolveOrderPublicByResumeToken(resumeToken)
    return result.data
  } catch (_err: unknown) {
    return null
  }
}

async function resolveOrderFromOutTradeNo(outTradeNo: string): Promise<ResolvedOrder | null> {
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data
  } catch (_err: unknown) {
    if (disposed) return null
    try {
      const result = await paymentAPI.verifyOrderPublic(outTradeNo)
      return result.data
    } catch (_innerErr: unknown) {
      return null
    }
  }
}

function clearStatusRefreshTimer(): void {
  if (statusRefreshTimer !== null) {
    clearTimeout(statusRefreshTimer)
    statusRefreshTimer = null
  }
}

function clearRecoverySnapshot(): void {
  if (disposed || typeof window === 'undefined') return
  const snapshot = readPaymentRecoverySnapshot(window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY), { allowExpiredForStatusCheck: true })
  if (!snapshot) return
  if (order.value) {
    const sameOrder = hasOrderId(order.value)
      ? snapshot.orderId === order.value.id
      : !!order.value.out_trade_no && snapshot.outTradeNo === order.value.out_trade_no
    if (!sameOrder) return
  } else if (!restoredOrderId || snapshot.orderId !== restoredOrderId) {
    return
  }
  clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY)
}

function clearRecoverySnapshotForTerminalStatus(status: string | null | undefined): void {
  if (!status) return
  if (TERMINAL_STATUSES.has(normalizeOrderStatus(status))) {
    clearRecoverySnapshot()
  }
}

function scheduleStatusRefresh(): void {
  clearStatusRefreshTimer()
  if (disposed || !lookupAvailable.value || !refreshOrder || isTerminal.value || refreshAttempts.value >= STATUS_REFRESH_MAX_ATTEMPTS) {
    return
  }

  statusRefreshTimer = setTimeout(async () => {
    refreshAttempts.value += 1
    await refreshStatus()
  }, STATUS_REFRESH_INTERVAL_MS)
}

async function refreshStatus(manual = false): Promise<void> {
  if (disposed || refreshing.value || !refreshOrder || isTerminal.value) return
  clearStatusRefreshTimer()
  if (manual) refreshAttempts.value = 0
  refreshing.value = true
  try {
    const refreshedOrder = await refreshOrder()
    if (disposed) return
    statusUnavailable.value = !refreshedOrder
    if (refreshedOrder) {
      setResolvedOrder(refreshedOrder)
      clearRecoverySnapshotForTerminalStatus(refreshedOrder.status)
    }
  } catch {
    if (!disposed) statusUnavailable.value = true
  } finally {
    if (!disposed) { refreshing.value = false; scheduleStatusRefresh() }
  }
}

onMounted(async () => {
  const resumeToken = readRouteQueryString('resume_token')
  const routeOrderId = Number(readRouteQueryString('order_id')) || 0
  let outTradeNo = readRouteQueryString('out_trade_no')
  let orderId = 0
  let resumeTokenLookupFailed = false

  const restored = restoreRecoverySnapshot({
    resumeToken,
    routeOrderId,
    routeOutTradeNo: outTradeNo,
  })
  if (restored?.orderId) {
    orderId = restored.orderId
    restoredOrderId = restored.orderId
  }
  if (restored?.currency) {
    currency.value = normalizePaymentCurrency(restored.currency)
  }
  if (!outTradeNo && restored?.outTradeNo) {
    outTradeNo = restored.outTradeNo
  }

  if (resumeToken) {
    const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
    if (disposed) return
    if (resolvedOrder) {
      setResolvedOrder(resolvedOrder)
      if (!orderId) {
        orderId = hasOrderId(resolvedOrder) ? resolvedOrder.id : 0
      }
    } else if (routeOrderId > 0) {
      resumeTokenLookupFailed = true
      orderId = routeOrderId
    } else {
      resumeTokenLookupFailed = true
    }
  } else if (routeOrderId > 0) {
    orderId = routeOrderId
  }

  const hasLegacyFallbackContext = readRouteQueryString('trade_status').trim() !== ''
  const shouldUsePublicOutTradeNo = outTradeNo !== '' && (hasLegacyFallbackContext || routeOrderId > 0 || orderId > 0)

  if (!order.value && orderId && (!resumeToken || routeOrderId > 0)) {
    try {
      const result = await paymentStore.pollOrderStatus(orderId)
      if (disposed) return
      setResolvedOrder(result)
    } catch (_err: unknown) {
      if (disposed) return
      // Order lookup failed, will try legacy fallback below when possible.
    }
  }

  if (!order.value && shouldUsePublicOutTradeNo && (!resumeToken || resumeTokenLookupFailed)) {
    const legacyOrder = await resolveOrderFromOutTradeNo(outTradeNo)
    if (disposed) return
    if (legacyOrder) {
      setResolvedOrder(legacyOrder)
      if (!orderId) {
        orderId = hasOrderId(legacyOrder) ? legacyOrder.id : 0
      }
    }
  }

  if (!order.value && !orderId && outTradeNo && hasLegacyFallbackContext) {
    returnInfo.value = {
      outTradeNo,
      money: String(route.query.money || ''),
      type: String(route.query.type || ''),
      tradeStatus: String(route.query.trade_status || ''),
    }
  }

  refreshOrder = async (): Promise<ResolvedOrder | null> => {
    if (resumeToken) {
      const resolvedOrder = await resolveOrderFromResumeToken(resumeToken)
      if (disposed) return null
      if (resolvedOrder) {
        return resolvedOrder
      }
    }

    if (orderId) {
      try {
        const polled = await paymentStore.pollOrderStatus(orderId)
        if (polled) return polled
      } catch (_err: unknown) {
        if (disposed) return null
        // Fall through to legacy public verification when order polling is unavailable.
      }
    }

    if (shouldUsePublicOutTradeNo) {
      return await resolveOrderFromOutTradeNo(outTradeNo)
    }

    return null
  }

  if (disposed) return
  lookupAvailable.value = !!resumeToken || orderId > 0 || shouldUsePublicOutTradeNo
  statusUnavailable.value = !order.value
  if (order.value) {
    clearRecoverySnapshotForTerminalStatus(order.value.status)
  } else if (returnInfo.value) {
    clearRecoverySnapshot()
  }
  scheduleStatusRefresh()
  loading.value = false
})

onBeforeUnmount(() => {
  disposed = true
  clearStatusRefreshTimer()
})
</script>
