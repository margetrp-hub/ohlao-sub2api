<template>
  <section class="pearl-payment-receipt" :aria-busy="checkingStatus">
    <header class="pearl-payment-receipt-heading">
      <span class="pearl-payment-receipt-icon" :data-outcome="outcome || 'pending'">
        <Check v-if="outcome === 'success'" :size="22" />
        <X v-else-if="outcome === 'cancelled' || outcome === 'failed'" :size="22" />
        <Clock3 v-else-if="outcome === 'expired'" :size="22" />
        <QrCode v-else :size="22" />
      </span>
      <div><p>{{ t('payment.orders.orderNo') }}</p><strong>{{ displayOrderNumber }}</strong></div>
      <RouterLink to="/orders" class="pearl-payment-history-link">{{ t('nav.myOrders') }}<ArrowUpRight :size="14" /></RouterLink>
    </header>
    <div class="pearl-payment-receipt-body">
      <template v-if="outcome">
        <div class="pearl-payment-outcome" :data-outcome="outcome" role="status">
          <h2 v-if="outcome === 'success'">{{ props.orderType === 'subscription' ? t('payment.result.subscriptionSuccess') : t('payment.result.success') }}</h2>
          <template v-else-if="outcome === 'cancelled'"><h2>{{ t('payment.qr.cancelled') }}</h2><p>{{ t('payment.qr.cancelledDesc') }}</p></template>
          <h2 v-else-if="outcome === 'failed'">{{ t('payment.result.failed') }}</h2>
          <template v-else><h2>{{ t('payment.qr.expired') }}</h2><p>{{ t('payment.qr.expiredDesc') }}</p></template>
        </div>
        <dl v-if="paidOrder" class="pearl-checkout-lines pearl-payment-paid-details">
          <div><dt>{{ t('payment.orders.orderId') }}</dt><dd>#{{ paidOrder.id }}</dd></div>
          <div v-if="paidOrder.out_trade_no"><dt>{{ t('payment.orders.orderNo') }}</dt><dd>{{ paidOrder.out_trade_no }}</dd></div>
          <div><dt>{{ t('payment.orders.amount') }}</dt><dd>{{ creditedAmountSymbol }}{{ paidOrder.amount.toFixed(2) }}<small v-if="(paidOrder.bonus_amount ?? 0) > 0"> ({{ t('payment.orders.bonusIncluded', { amount: creditedAmountSymbol + (paidOrder.bonus_amount ?? 0).toFixed(2) }) }})</small></dd></div>
          <div><dt>{{ t('payment.orders.payAmount') }}</dt><dd>{{ formatGatewayAmount(paidOrder.pay_amount, paidOrder.currency) }}</dd></div>
        </dl>
        <button type="button" class="btn btn-primary pearl-payment-receipt-confirm" @click="handleDone">{{ t('common.confirm') }}</button>
      </template>
      <template v-else>
        <div class="pearl-payment-receipt-total"><span>{{ t('payment.orders.payAmount') }}</span><strong>{{ displayPaymentAmount }}</strong></div>
        <div v-if="!fulfillmentPending && !localDeadlineReached" class="pearl-payment-countdown"><span>{{ t('payment.qr.expiresIn') }}</span><strong>{{ countdownDisplay }}</strong><small>{{ t('payment.qr.waitingPayment') }}</small></div>
        <div v-if="fulfillmentPending || localDeadlineReached" class="pearl-payment-handoff" role="status">
          <Clock3 :size="28" />
          <h2>{{ t(fulfillmentPending ? 'payment.result.fulfillmentPending' : 'payment.result.deadlineChecking') }}</h2>
          <p>{{ t('payment.result.doNotPayAgain') }}</p>
        </div>
        <div v-else-if="isMobileAlipayDeepLink && !deepLinkFallbackVisible" class="pearl-payment-handoff">
          <LoaderCircle v-if="deepLinkState === 'launching'" :size="28" class="pearl-payment-spinner" />
          <ExternalLink v-else :size="28" />
          <h2>{{ deepLinkState === 'backgrounded' ? t('payment.qr.alipayContinueInApp') : t('payment.qr.alipayOpening') }}</h2>
          <p>{{ t('payment.qr.alipayWaitingHint') }}</p>
          <button v-if="deepLinkState === 'backgrounded'" type="button" data-test="reopen-alipay" class="btn btn-secondary" @click="reopenAlipay">{{ t('payment.qr.reopenAlipay') }}</button>
        </div>
        <div v-else-if="showQRCode" class="pearl-payment-scan" :data-test="isMobileAlipayDeepLink ? 'alipay-qr-fallback' : undefined">
          <h2>{{ isMobileAlipayDeepLink ? t('payment.qr.alipayFallbackTitle') : scanTitle }}</h2>
          <p v-if="isMobileAlipayDeepLink">{{ t('payment.qr.alipayFallbackHint') }}</p>
          <div class="pearl-payment-qr"><canvas ref="qrCanvas" /><span class="pearl-payment-qr-mark"><img :src="qrLogoIcon" alt="" /></span></div>
          <p v-if="isMobileAlipayDeepLink">{{ t('payment.qr.alipaySaveAndScanHint') }}</p>
          <p v-else-if="scanHint">{{ scanHint }}</p>
          <div v-if="isMobileAlipayDeepLink" class="pearl-payment-receipt-actions">
            <button type="button" data-test="reopen-alipay" class="btn btn-primary" @click="reopenAlipay"><ExternalLink :size="14" />{{ t('payment.qr.reopenAlipay') }}</button>
            <button type="button" data-test="save-alipay-qr" class="btn btn-secondary" @click="saveQRCode"><Download :size="14" />{{ t('payment.qr.saveQRCode') }}</button>
          </div>
          <button v-else-if="payUrl" type="button" class="btn btn-secondary text-sm" @click="reopenPopup">{{ t('payment.qr.openPayWindow') }}</button>
        </div>
        <div v-else class="pearl-payment-handoff">
          <LoaderCircle :size="28" class="pearl-payment-spinner" />
          <p>{{ t('payment.qr.payInNewWindowHint') }}</p>
          <button v-if="payUrl" type="button" class="btn btn-secondary text-sm" @click="reopenPopup">{{ t('payment.qr.openPayWindow') }}</button>
        </div>
        <p v-if="statusUnavailable" class="pearl-checkout-inline-error" role="status">{{ t('common.loadFailed') }} · {{ t('common.tryAgain') }}</p>
        <footer class="pearl-payment-receipt-actions">
          <button type="button" class="btn btn-secondary" data-testid="payment-refresh-status" :disabled="checkingStatus || cancelling" @click="pollStatus(true)"><RefreshCw :size="14" :class="{ 'pearl-payment-spinner': checkingStatus }" />{{ t('common.refresh') }}</button>
          <button v-if="isMobileAlipayDeepLink" type="button" class="btn btn-secondary" @click="handleDone">{{ t('payment.result.backToRecharge') }}</button>
          <button v-else-if="!fulfillmentPending" type="button" class="btn btn-secondary" :disabled="cancelling || checkingStatus" @click="handleCancel">{{ cancelling ? t('common.processing') : t('payment.qr.cancelOrder') }}</button>
        </footer>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePaymentStore } from '@/stores/payment'
import { useAppStore } from '@/stores'
import { paymentAPI } from '@/api/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import { isBuiltInAlipayMethod, isBuiltInWxpayMethod, openSafePaymentPopup } from '@/components/payment/providerConfig'
import { currencySymbol, formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import type { PaymentOrder } from '@/types/payment'
import { ArrowUpRight, Check, Clock3, Download, ExternalLink, LoaderCircle, QrCode, RefreshCw, X } from '@lucide/vue'
import './payment.css'
import QRCode from 'qrcode'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import paymentIcon from '@/assets/icons/payment.svg'
import {
  createAlipayDeepLinkLauncher,
  type AlipayDeepLinkLauncher,
  type AlipayDeepLinkState,
} from '@/components/payment/alipayDeepLink'

const props = defineProps<{
  orderId: number
  amount?: number
  payAmount?: number
  qrCode: string
  expiresAt: string
  paymentType: string
  payUrl?: string
  orderType?: string
  currency?: string
  outTradeNo?: string
  mobileAlipayDeepLink?: boolean
}>()

type PaymentOutcome = 'success' | 'cancelled' | 'expired' | 'failed'

const emit = defineEmits<{ done: []; success: []; settled: [outcome: PaymentOutcome] }>()

const i18n = useI18n()
const { t } = i18n
const paymentStore = usePaymentStore()
const appStore = useAppStore()

const qrCanvas = ref<HTMLCanvasElement | null>(null)
const qrUrl = ref('')
const remainingSeconds = ref(0)
const cancelling = ref(false)
const checkingStatus = ref(false)
const statusUnavailable = ref(false)
const localDeadlineReached = ref(false)
const latestOrderStatus = ref('PENDING')
const paidOrder = ref<PaymentOrder | null>(null)
const deepLinkState = ref<AlipayDeepLinkState>('idle')
const deepLinkFallbackVisible = ref(false)
const paymentCurrency = computed(() => normalizePaymentCurrency(props.currency))
const creditedAmountSymbol = currencySymbol('USD')
const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

// Only a server-confirmed terminal fact settles the checkout.
const outcome = ref<PaymentOutcome | null>(null)

let pollTimer: ReturnType<typeof setInterval> | null = null
let countdownTimer: ReturnType<typeof setInterval> | null = null
let visibilityHandler: (() => void) | null = null
let verifyAttempts = 0
let lastVerifyAt = 0
let alipayLauncher: AlipayDeepLinkLauncher | null = null
let disposed = false
let deadlineVerificationRequested = false

const VERIFY_RETRY_INTERVAL_MS = 15000
const VERIFY_RETRY_MAX_ATTEMPTS = 6

const isAlipay = computed(() => isBuiltInAlipayMethod(props.paymentType))
const isWxpay = computed(() => isBuiltInWxpayMethod(props.paymentType))
const isMobileAlipayDeepLink = computed(() => props.mobileAlipayDeepLink === true && isAlipay.value && !!qrUrl.value)
const fulfillmentPending = computed(() => ['PAID', 'RECHARGING'].includes(latestOrderStatus.value))
const showQRCode = computed(() => !localDeadlineReached.value && !fulfillmentPending.value && !!qrUrl.value && (!isMobileAlipayDeepLink.value || deepLinkFallbackVisible.value))

const qrLogoIcon = computed(() => {
  if (isAlipay.value) return alipayIcon
  if (isWxpay.value) return wxpayIcon
  return paymentIcon
})

const scanTitle = computed(() => {
  if (isAlipay.value) return t('payment.qr.scanAlipay')
  if (isWxpay.value) return t('payment.qr.scanWxpay')
  return t('payment.qr.scanToPay')
})

const scanHint = computed(() => {
  if (isAlipay.value) return t('payment.qr.scanAlipayHint')
  if (isWxpay.value) return t('payment.qr.scanWxpayHint')
  return ''
})

const countdownDisplay = computed(() => {
  const m = Math.floor(remainingSeconds.value / 60)
  const s = remainingSeconds.value % 60
  return m.toString().padStart(2, '0') + ':' + s.toString().padStart(2, '0')
})

const displayPaymentAmount = computed(() => formatGatewayAmount(props.payAmount ?? props.amount ?? 0))
const displayOrderNumber = computed(() => props.outTradeNo || `#${props.orderId}`)

function formatGatewayAmount(value: number, currency?: string | null): string {
  return formatPaymentAmount(value, currency || paymentCurrency.value, localeCode.value)
}

function isSuccessStatus(status: string | null | undefined): boolean {
  return status === 'COMPLETED'
}

function reopenPopup() {
  if (props.payUrl) {
    openSafePaymentPopup(props.payUrl, false)
  }
}

function setOutcome(next: PaymentOutcome) {
  if (disposed || outcome.value) return
  outcome.value = next
  emit('settled', next)
}

async function renderQR() {
  await nextTick()
  if (!showQRCode.value || !qrCanvas.value || !qrUrl.value) return
  await QRCode.toCanvas(qrCanvas.value, qrUrl.value, {
    width: 220, margin: 2,
    errorCorrectionLevel: 'M',
  })
}

function updateDeepLinkState(state: AlipayDeepLinkState) {
  deepLinkState.value = state
  if (state === 'fallback') {
    deepLinkFallbackVisible.value = true
    renderQR()
  } else if (state === 'backgrounded') {
    deepLinkFallbackVisible.value = false
  }
}

function reopenAlipay() {
  alipayLauncher?.launch()
}

function saveQRCode() {
  const canvas = qrCanvas.value
  if (!canvas) return
  const link = document.createElement('a')
  link.href = canvas.toDataURL('image/png')
  link.download = `alipay-${props.outTradeNo || props.orderId}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
}

async function tryRecoverPendingOrder(order: PaymentOrder, forceVerify = false): Promise<PaymentOrder> {
  if (!isWxpay.value && !isAlipay.value) return order
  const outTradeNo = String(order.out_trade_no || '').trim()
  if (!outTradeNo) return order
  const normalizedStatus = String(order.status || '').trim().toUpperCase()
  if (normalizedStatus !== 'PENDING') return order
  const now = Date.now()
  if (!forceVerify && (verifyAttempts >= VERIFY_RETRY_MAX_ATTEMPTS || now - lastVerifyAt < VERIFY_RETRY_INTERVAL_MS)) {
    return order
  }

  lastVerifyAt = now
  verifyAttempts += 1
  try {
    const result = await paymentAPI.verifyOrder(outTradeNo)
    return result.data ?? order
  } catch {
    statusUnavailable.value = true
    return order
  }
}

let pollInFlight = false
async function pollStatus(forceVerify = false) {
  if (disposed || !props.orderId || outcome.value || cancelling.value) return
  // 防重入：接口（含 verifyOrder 二次确认）响应慢于 3 秒轮询间隔时避免并发重叠请求。
  if (pollInFlight) return
  pollInFlight = true
  checkingStatus.value = true
  try {
    let order = await paymentStore.pollOrderStatus(props.orderId)
    if (disposed || outcome.value) return
    if (!order) { statusUnavailable.value = true; return }
    statusUnavailable.value = false
    // 已进入终态则不再处理迟到的响应。
    if (outcome.value) return
    order = await tryRecoverPendingOrder(order, forceVerify || deadlineVerificationRequested)
    deadlineVerificationRequested = false
    if (disposed || outcome.value) return
    latestOrderStatus.value = String(order.status || '').trim().toUpperCase()
    if (fulfillmentPending.value) {
      alipayLauncher?.dispose()
      alipayLauncher = null
    }
    if (isSuccessStatus(order.status)) {
      cleanup()
      paidOrder.value = order
      setOutcome('success')
      emit('success')
    } else if (order.status === 'CANCELLED') {
      cleanup()
      setOutcome('cancelled')
    } else if (order.status === 'EXPIRED' || order.status === 'FAILED') {
      cleanup()
      setOutcome(order.status === 'FAILED' ? 'failed' : 'expired')
    }
  } catch {
    statusUnavailable.value = true
  } finally {
    checkingStatus.value = false
    pollInFlight = false
  }
}

function startCountdown(seconds: number) {
  remainingSeconds.value = Math.max(0, Number.isFinite(seconds) ? seconds : 30 * 60)
  const deadline = Date.now() + remainingSeconds.value * 1000
  if (remainingSeconds.value <= 0) { checkDeadline(); return }
  countdownTimer = setInterval(() => {
    remainingSeconds.value = Math.max(0, Math.floor((deadline - Date.now()) / 1000))
    if (remainingSeconds.value <= 0) checkDeadline()
  }, 1000)
}

function checkDeadline() {
  localDeadlineReached.value = true
  deadlineVerificationRequested = true
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  alipayLauncher?.dispose()
  alipayLauncher = null
  void pollStatus(true)
}

async function handleCancel() {
  if (disposed || !props.orderId || cancelling.value || checkingStatus.value || fulfillmentPending.value || outcome.value) return
  cancelling.value = true
  try {
    await paymentAPI.cancelOrder(props.orderId)
    if (disposed) return
    cleanup()
    setOutcome('cancelled')
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  } finally {
    cancelling.value = false
  }
}

function handleDone() { cleanup(); emit('done') }

function cleanup() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  if (visibilityHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityHandler)
    visibilityHandler = null
  }
  alipayLauncher?.dispose()
  alipayLauncher = null
}

// Initialize on mount
qrUrl.value = props.qrCode
verifyAttempts = 0
lastVerifyAt = 0
let seconds = 30 * 60
if (props.expiresAt) {
  seconds = Math.floor((new Date(props.expiresAt).getTime() - Date.now()) / 1000)
}
watch([() => qrUrl.value, showQRCode], () => renderQR())
onMounted(() => {
  startCountdown(seconds)
  pollTimer = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
    void pollStatus()
  }, 3000)
  if (typeof document !== 'undefined') {
    visibilityHandler = () => {
      if (document.visibilityState === 'visible' && !disposed && !outcome.value) {
        void pollStatus()
      }
    }
    document.addEventListener('visibilitychange', visibilityHandler)
  }
  void renderQR()
  if (localDeadlineReached.value) return
  if (!isMobileAlipayDeepLink.value) return
  alipayLauncher = createAlipayDeepLinkLauncher({
    qrCode: qrUrl.value,
    document,
    lifecycleTarget: window,
    userAgent: window.navigator.userAgent,
    assignLocation: (url) => window.location.assign(url),
    onStateChange: updateDeepLinkState,
  })
  alipayLauncher.launch()
})
onUnmounted(() => { disposed = true; cleanup() })
</script>
