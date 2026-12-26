<template>
  <AppLayout>
    <PearlAccountPage class="pearl-checkout-page" :title="tabs.length === 1 && !backupRechargeLinks.length ? tabs[0].label : t('payment.title')">
      <template #actions><a href="/orders" class="btn btn-secondary" @click.prevent="router.push('/orders')"><ReceiptText :size="15" />{{ t('nav.myOrders') }}</a></template>
      <div
        v-if="(tabs.length > 1 || backupRechargeLinks.length > 0) && paymentPhase === 'select' && !selectedPlan"
        ref="checkoutTabsEl"
        class="pearl-checkout-tabs ui-segmented-ctrl"
        :data-thumb-ready="tabThumbReady || undefined"
      >
        <span
          class="ui-seg-thumb"
          aria-hidden="true"
          :data-ready="tabThumbReady || undefined"
          :data-animated="tabThumbAnimated || undefined"
          :style="{ width: `${tabThumbW}px`, transform: `translate3d(${tabThumbX}px, 0, 0)` }"
        />
        <button v-for="tab in tabs" :key="tab.key" type="button" class="ui-seg-btn" :data-active="activeTab === tab.key || undefined" :aria-pressed="activeTab === tab.key" @click="selectTab(tab.key)">
          <UiIcon v-if="tab.key === 'recharge'" name="wallet" :size="16" />
          <UiIcon v-else-if="tab.key === 'subscription'" name="layers" :size="16" />
          <Gift v-else :size="16" />
          {{ tab.label }}
        </button>
        <a
          v-for="link in backupRechargeLinks"
          :key="link.id"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          class="pearl-checkout-tab-external"
        >
          <ShoppingBag :size="15" />
          <span>{{ link.label }}</span>
          <ArrowUpRight :size="13" class="pearl-checkout-tab-external-arrow" />
        </a>
      </div>
      <RedeemPanel
        v-if="activeTab === 'redeem' && paymentPhase === 'select' && !selectedPlan"
        ref="redeemPanelRef"
        :auto-focus="redeemAutoFocus"
      />
      <div v-else-if="loading" class="pearl-checkout-loading pearl-breath-loader" :class="{ 'is-visible': showBreathLoader }" role="status" :aria-label="t('common.loading')">
        <div class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></div>
        <span>{{ t('common.loading') }}</span>
      </div>
      <div v-else-if="checkoutLoadError" class="pearl-checkout-error" role="alert">
        <CircleAlert :size="20" /><div><strong>{{ t('common.loadFailed') }}</strong><p>{{ checkoutLoadError }}</p></div><button type="button" class="btn btn-secondary" @click="loadCheckout">{{ t('common.retry') }}</button>
      </div>
      <template v-else>
        <PaymentStatusPanel v-if="paymentPhase === 'paying'"
          :order-id="paymentState.orderId" :amount="paymentState.amount" :pay-amount="paymentState.payAmount"
          :qr-code="paymentState.qrCode" :expires-at="paymentState.expiresAt" :payment-type="paymentState.paymentType"
          :pay-url="paymentState.payUrl" :order-type="paymentState.orderType" :currency="paymentState.currency || selectedCurrency"
          :out-trade-no="paymentState.outTradeNo" :mobile-alipay-deep-link="paymentState.alipayMobilePrecreateDeepLink"
          @done="onPaymentDone" @success="onPaymentSuccess" @settled="onPaymentSettled" />
        <template v-else>
          <div v-if="errorMessage" class="pearl-checkout-error" role="alert" data-testid="checkout-order-error">
            <CircleAlert :size="20" /><div><strong>{{ errorMessage }}</strong><p v-if="errorHintMessage">{{ errorHintMessage }}</p></div>
            <a href="/orders" class="btn btn-secondary" @click.prevent="router.push('/orders')">{{ t('nav.myOrders') }}</a>
          </div>
          <div v-if="billingTabs.length === 0" class="pearl-checkout-empty"><Wallet :size="26" /><p>{{ t('payment.billingUnavailable') }}</p></div>
          <template v-else-if="activeTab === 'recharge'">
            <section class="pearl-checkout-account" data-pearl-spotlight>
              <div class="pearl-checkout-account-label"><span class="pearl-checkout-account-icon"><Wallet :size="22" /></span><div><p>{{ t('payment.rechargeAccount') }}</p><strong>{{ user?.username || user?.email || '—' }}</strong></div></div>
              <div class="pearl-checkout-balance"><span>{{ t('payment.currentBalance') }}</span><strong>{{ typeof user?.balance === 'number' ? '$' + user.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—' }}</strong></div>
            </section>
            <div v-if="!enabledMethods.length" class="pearl-checkout-empty"><CreditCard :size="26" /><p>{{ t('payment.notAvailable') }}</p></div>
            <div v-else class="pearl-checkout-grid">
              <section class="pearl-checkout-entry">
                <header class="pearl-checkout-section-heading"><Wallet :size="17" /><h2>{{ t('payment.tabTopUp') }}</h2></header>
                <div v-if="checkout.recharge_bonus_ineligible_b2b" class="pearl-checkout-promotion" data-testid="recharge-bonus-b2b-hint">
                  <p class="text-xs text-[var(--muted)]">{{ t('payment.rechargeBonus.ineligibleB2bHint') }}</p>
                </div>
                <div v-else-if="renderedBonusNotice" class="pearl-checkout-promotion markdown-body" data-testid="recharge-bonus-notice" v-html="renderedBonusNotice" />
                <AmountInput v-model="amount" :amounts="[10, 20, 50, 100, 200, 500, 1000, 2000, 5000]"
                  :min="globalMinAmount" :max="globalMaxAmount" :bonus-tiers="rechargeBonusTiers" :bonus-mode="rechargeBonusMode"
                  :multiplier="balanceRechargeMultiplier" :currency="selectedCurrency" />
                <p v-if="amountError" class="pearl-checkout-inline-error" role="status">{{ amountError }}</p>
              </section>
              <aside class="pearl-checkout-cashier">
                <PaymentMethodSelector :methods="methodOptions" :selected="selectedMethod" @select="selectedMethod = $event" />
                <div class="pearl-checkout-recap">
                  <div class="pearl-checkout-total"><span>{{ t('payment.actualPay') }}</span><strong>{{ formatSelectedPaymentAmount(totalAmount) }}</strong></div>
                  <dl class="pearl-checkout-lines">
                    <div><dt>{{ t('payment.paymentAmount') }}</dt><dd :class="{ 'pearl-checkout-strike': discountAmount > 0 }">{{ formatSelectedPaymentAmount(validAmount) }}</dd></div>
                    <div v-if="discountAmount > 0" data-testid="recharge-discount-row"><dt>{{ t('payment.rechargeBonus.discountLabelWithPercent', { percent: formatRechargeBonusNumber(bonusQuote.percent) }) }}</dt><dd class="pearl-checkout-saving">-{{ formatSelectedPaymentAmount(discountAmount) }}</dd></div>
                    <div v-if="feeRate > 0"><dt>{{ t('payment.fee') }} ({{ feeRate }}%)</dt><dd>{{ formatSelectedPaymentAmount(feeAmount) }}</dd></div>
                    <div v-if="showBonusRow" data-testid="recharge-bonus-row"><dt>{{ t('payment.rechargeBonus.amountLabelWithPercent', { percent: formatRechargeBonusNumber(bonusQuote.percent) }) }}</dt><dd class="pearl-checkout-saving">+${{ bonusQuote.bonus.toFixed(2) }}</dd></div>
                    <div data-testid="recharge-credited-row" class="pearl-checkout-credited"><dt>{{ t('payment.creditedBalance') }}</dt><dd>${{ creditedAmount.toFixed(2) }}</dd></div>
                  </dl>
                  <p v-if="balanceRechargeMultiplier !== 1" class="pearl-checkout-rate">{{ t('payment.rechargeRatePreview', { currency: selectedCurrency, usd: formatBalanceRechargeMultiplier(balanceRechargeMultiplier) }) }}</p>
                </div>
                <button type="button" class="btn btn-primary pearl-checkout-submit" :disabled="!canSubmit || submitting" @click="handleSubmitRecharge">
                  <LoaderCircle v-if="submitting" :size="16" class="pearl-payment-spinner" /><span>{{ submitting ? t('common.processing') : t('payment.createOrder') }}</span><span v-if="!submitting">{{ formatSelectedPaymentAmount(totalAmount) }}</span><ArrowUpRight v-if="!submitting" :size="16" />
                </button>
                <details v-if="checkout.help_text || safeHelpImageUrl" open class="pearl-checkout-help pearl-checkout-help-inline">
                  <summary>{{ t('common.info') }}<ChevronDown :size="14" /></summary>
                  <div class="pearl-checkout-help-body">
                    <button v-if="safeHelpImageUrl" type="button" class="pearl-checkout-help-image" :aria-label="t('common.expand')" @click="previewImage = safeHelpImageUrl"><img :src="safeHelpImageUrl" alt="" /></button>
                    <div v-if="checkout.help_text" class="markdown-body" v-html="renderedHelpText" />
                  </div>
                </details>
              </aside>
            </div>
          </template>
          <template v-else-if="activeTab === 'subscription'">
            <div v-if="selectedPlan" class="pearl-checkout-grid">
              <section class="pearl-checkout-entry pearl-checkout-plan-confirm">
                <header class="pearl-checkout-section-heading"><Layers3 :size="17" /><h2 ref="confirmationHeading" tabindex="-1">{{ t('payment.confirmSubscription') }}</h2></header>
                <span class="pearl-purchase-platform">{{ platformLabel(selectedPlan.group_platform || '') }}</span>
                <h3>{{ selectedPlan.name }}</h3>
                <p v-if="selectedPlan.description" class="pearl-purchase-description">{{ selectedPlan.description }}</p>
                <div class="pearl-purchase-price"><strong>{{ formatSelectedSubscriptionPaymentAmount(selectedPlan.price) }}</strong><span>/ {{ planValiditySuffix }}</span></div>
                <s v-if="selectedPlan.original_price" class="pearl-checkout-original">{{ formatSelectedSubscriptionPaymentAmount(selectedPlan.original_price) }}</s>
                <dl class="pearl-purchase-limits">
                  <div><dt>{{ t('payment.planCard.rate') }}</dt><dd>×{{ selectedPlan.rate_multiplier ?? 1 }}</dd></div>
                  <div v-if="planHasPeakRate(selectedPlan)" class="pearl-purchase-limit-wide"><dt>{{ t('payment.planCard.peakRate') }}</dt><dd>{{ planPeakRateLabel(selectedPlan) }}</dd></div>
                  <div v-if="selectedPlan.daily_limit_usd != null"><dt>{{ t('payment.planCard.dailyLimit') }}</dt><dd>${{ selectedPlan.daily_limit_usd }}</dd></div>
                  <div v-if="selectedPlan.weekly_limit_usd != null"><dt>{{ t('payment.planCard.weeklyLimit') }}</dt><dd>${{ selectedPlan.weekly_limit_usd }}</dd></div>
                  <div v-if="selectedPlan.monthly_limit_usd != null"><dt>{{ t('payment.planCard.monthlyLimit') }}</dt><dd>${{ selectedPlan.monthly_limit_usd }}</dd></div>
                  <div v-if="selectedPlan.daily_limit_usd == null && selectedPlan.weekly_limit_usd == null && selectedPlan.monthly_limit_usd == null"><dt>{{ t('payment.planCard.quota') }}</dt><dd>{{ t('payment.planCard.unlimited') }}</dd></div>
                </dl>
              </section>
              <aside class="pearl-checkout-cashier">
                <PaymentMethodSelector :methods="subMethodOptions" :selected="selectedMethod" @select="selectedMethod = $event" />
                <div class="pearl-checkout-recap">
                  <div class="pearl-checkout-total"><span>{{ t('payment.actualPay') }}</span><strong>{{ formatSelectedPaymentAmount(subTotalAmount) }}</strong></div>
                  <dl class="pearl-checkout-lines">
                    <div><dt>{{ t('payment.paymentAmount') }}</dt><dd>{{ formatSelectedPaymentAmount(subPaymentAmount) }}</dd></div>
                    <div v-if="feeRate > 0 && selectedPlan.price > 0"><dt>{{ t('payment.fee') }} ({{ feeRate }}%)</dt><dd>{{ formatSelectedPaymentAmount(subFeeAmount) }}</dd></div>
                  </dl>
                </div>
                <button type="button" class="btn btn-primary pearl-checkout-submit" :disabled="!canSubmitSubscription || submitting" @click="confirmSubscribe">
                  <LoaderCircle v-if="submitting" :size="16" class="pearl-payment-spinner" /><span>{{ submitting ? t('common.processing') : t('payment.createOrder') }}</span><span v-if="!submitting">{{ formatSelectedPaymentAmount(subTotalAmount) }}</span><ArrowUpRight v-if="!submitting" :size="16" />
                </button>
                <button type="button" class="btn btn-secondary" :disabled="submitting" @click="backToPlans">{{ t('common.back') }}</button>
              </aside>
            </div>
            <template v-else>
              <div v-if="checkout.plans.length === 0" class="pearl-checkout-empty"><Layers3 :size="26" /><p>{{ t('payment.noPlans') }}</p></div>
              <div v-else ref="planList" class="pearl-purchase-plans" tabindex="-1"><SubscriptionPlanCard v-for="plan in checkout.plans" :key="plan.id" :plan="plan" :active-subscriptions="activeSubscriptions" @select="selectPlan" /></div>
              <section v-if="activeSubscriptions.length" class="pearl-purchase-active">
                <header class="pearl-checkout-section-heading"><h2>{{ t('payment.activeSubscription') }}</h2><RouterLink to="/subscriptions">{{ t('userSubscriptions.title') }}<ArrowUpRight :size="14" /></RouterLink></header>
                <div v-for="sub in activeSubscriptions" :key="sub.id" class="pearl-purchase-active-row">
                  <div><strong>{{ sub.group?.name || t('payment.groupFallback', { id: sub.group_id }) }}</strong><span class="pearl-purchase-platform">{{ platformLabel(sub.group?.platform || '') }}</span>
                    <p>{{ t('payment.planCard.rate') }}: ×{{ sub.group?.rate_multiplier ?? 1 }}<span v-if="subscriptionHasPeakRate(sub)"> · {{ t('payment.planCard.peakRate') }}: {{ subscriptionPeakRateLabel(sub) }}</span><span v-if="sub.group?.daily_limit_usd == null && sub.group?.weekly_limit_usd == null && sub.group?.monthly_limit_usd == null"> · {{ t('payment.planCard.quota') }}: {{ t('payment.planCard.unlimited') }}</span></p>
                  </div>
                  <div><span class="pearl-purchase-current">{{ t('userSubscriptions.status.active') }}</span><p>{{ sub.expires_at ? t('userSubscriptions.daysRemaining', { days: getDaysRemaining(sub.expires_at) }) : t('userSubscriptions.noExpiration') }}</p></div>
                </div>
              </section>
            </template>
          </template>
        </template>
        <details v-if="(checkout.help_text || safeHelpImageUrl) && paymentPhase === 'select' && !selectedPlan && activeTab !== 'recharge'" class="pearl-checkout-help">
          <summary>{{ t('common.info') }}<ChevronDown :size="14" /></summary>
          <div class="pearl-checkout-help-body">
            <button v-if="safeHelpImageUrl" type="button" class="pearl-checkout-help-image" :aria-label="t('common.expand')" @click="previewImage = safeHelpImageUrl"><img :src="safeHelpImageUrl" alt="" /></button>
            <div v-if="checkout.help_text" class="markdown-body" v-html="renderedHelpText" />
          </div>
        </details>
      </template>
    </PearlAccountPage>
    <BaseDialog :show="showRenewalModal" :title="t('payment.selectPlan')" width="wide" @close="closeRenewalModal">
      <div class="pearl-purchase-plans"><SubscriptionPlanCard v-for="plan in renewalPlans" :key="plan.id" :plan="plan" :active-subscriptions="activeSubscriptions" @select="selectPlanFromModal" /></div>
    </BaseDialog>
    <BaseDialog :show="!!safePreviewImage" :title="t('common.info')" width="wide" :close-on-click-outside="true" @close="previewImage = ''">
      <img v-if="safePreviewImage" :src="safePreviewImage" alt="" class="pearl-checkout-preview-image" />
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, computed, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import '@/styles/announcement-markdown.css'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { usePaymentStore } from '@/stores/payment'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { useAppStore } from '@/stores'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'
import { paymentAPI } from '@/api/payment'
import { extractApiErrorMessage, extractI18nErrorMessage } from '@/utils/apiError'
import { isMobileDevice } from '@/utils/device'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel, type PeakRateFields } from '@/utils/peak-rate'
import type { SubscriptionPlan, CheckoutInfoResponse, CreateOrderResult, OrderType } from '@/types/payment'
import { formatBalanceRechargeMultiplier, formatRechargeBonusNumber, normalizeRechargeBonusMode, normalizeRechargeBonusTiers, quoteRechargeBonus } from '@/utils/rechargeBonus'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import AmountInput from '@/components/payment/AmountInput.vue'
import PaymentMethodSelector from '@/components/payment/PaymentMethodSelector.vue'
import { METHOD_ORDER, isSafePaymentUrl, openSafePaymentPopup } from '@/components/payment/providerConfig'
import {
  PAYMENT_RECOVERY_STORAGE_KEY,
  buildCreateOrderPayload,
  clearPaymentRecoverySnapshot,
  decidePaymentLaunch,
  getVisibleMethods,
  normalizeVisibleMethod,
  readPaymentRecoverySnapshot,
  type PaymentRecoverySnapshot,
  writePaymentRecoverySnapshot,
} from '@/components/payment/paymentFlow'
import { platformLabel } from '@/utils/platformColors'
import SubscriptionPlanCard from '@/components/payment/SubscriptionPlanCard.vue'
import PaymentStatusPanel from '@/components/payment/PaymentStatusPanel.vue'
import RedeemPanel from '@/components/user/RedeemPanel.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { ArrowUpRight, ChevronDown, CircleAlert, CreditCard, Gift, Layers3, LoaderCircle, ReceiptText, ShoppingBag, Wallet } from '@lucide/vue'
import { UiIcon } from '@ai-design-system/ui/kinetic'
import { resolveBackupRechargeLinks } from '@/theme/workspace-navigation'
import '@/ui/pearl/components/payment/payment.css'
import { DEFAULT_PAYMENT_CURRENCY, formatPaymentAmount, normalizePaymentCurrency } from '@/components/payment/currency'
import { planValiditySuffix as validitySuffixOf } from '@/components/payment/validity'
import type { PaymentMethodOption } from '@/components/payment/PaymentMethodSelector.vue'
import { buildPaymentErrorToastMessage, describePaymentScenarioError } from './paymentUx'
import { hasWechatResumeQuery, parseWechatResumeRoute, stripWechatResumeQuery } from './paymentWechatResume'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import { sanitizeUrl } from '@/utils/url'
import { emitAITroupeTopUp } from '@/constants/aiTroupePersonas'

const i18n = useI18n()
const { t } = i18n
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const paymentStore = usePaymentStore()
const subscriptionStore = useSubscriptionStore()
const appStore = useAppStore()

const user = computed(() => authStore.user)
const activeSubscriptions = computed(() => subscriptionStore.activeSubscriptions)

function getDaysRemaining(expiresAt: string): number {
  const diff = new Date(expiresAt).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)))
}

function subscriptionHasPeakRate(sub: { group?: PeakRateFields | null }): boolean {
  return hasPeakRate(sub.group)
}

function subscriptionPeakRateLabel(sub: { group?: PeakRateFields | null }): string {
  return formatPeakRateWindow(sub.group, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
}

const loading = ref(true)
const showBreathLoader = useDelayedLoading(loading, 220)
const checkoutLoadError = ref('')
const submitting = ref(false)
const errorMessage = ref('')
const errorHintMessage = ref('')
const activeTab = ref<'recharge' | 'subscription' | 'redeem'>('recharge')
const checkoutTabsEl = ref<HTMLElement | null>(null)
const tabThumbX = ref(0)
const tabThumbW = ref(0)
const tabThumbReady = ref(false)
const tabThumbAnimated = ref(false)
let checkoutTabsObserver: ResizeObserver | null = null

function measureCheckoutTabThumb(animate: boolean) {
  const root = checkoutTabsEl.value
  if (!root) {
    tabThumbReady.value = false
    return
  }
  const active = root.querySelector<HTMLElement>('button[aria-pressed="true"]')
  if (!active || active.offsetWidth <= 0) {
    tabThumbReady.value = false
    return
  }
  tabThumbX.value = active.offsetLeft
  tabThumbW.value = active.offsetWidth
  if (!tabThumbReady.value) {
    tabThumbAnimated.value = false
    tabThumbReady.value = true
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        tabThumbAnimated.value = true
      })
    }
  } else {
    tabThumbAnimated.value = animate
  }
}
const redeemPanelRef = ref<{ focusCodeInput?: () => void } | null>(null)
const redeemAutoFocus = ref(false)
const amount = ref<number | null>(null)
const selectedMethod = ref('')
const selectedPlan = ref<SubscriptionPlan | null>(null)
const previewImage = ref('')
const safeHelpImageUrl = computed(() =>
  sanitizeUrl(checkout.value.help_image_url || '', { allowRelative: true, allowDataUrl: true }),
)
const safePreviewImage = computed(() =>
  sanitizeUrl(previewImage.value, { allowRelative: true, allowDataUrl: true }),
)

const paymentPhase = ref<'select' | 'paying'>('select')

interface CreateOrderOptions {
  openid?: string
  wechatResumeToken?: string
  paymentType?: string
  isResume?: boolean
  mobileQrFallbackAttempted?: boolean
}

interface WeixinJSBridgeLike {
  invoke(
    action: string,
    payload: Record<string, unknown>,
    callback: (result: Record<string, unknown>) => void,
  ): void
}

function emptyPaymentState(): PaymentRecoverySnapshot {
  return {
    orderId: 0,
    amount: 0,
    qrCode: '',
    expiresAt: '',
    paymentType: '',
    payUrl: '',
    outTradeNo: '',
    clientSecret: '',
    intentId: '',
    currency: '',
    countryCode: '',
    paymentEnv: '',
    payAmount: 0,
    orderType: '',
    paymentMode: '',
    resumeToken: '',
    alipayMobilePrecreateDeepLink: false,
    createdAt: 0,
  }
}

function getWeixinJSBridge(): WeixinJSBridgeLike | undefined {
  return (window as Window & { WeixinJSBridge?: WeixinJSBridgeLike }).WeixinJSBridge
}

function waitForWeixinJSBridge(timeoutMs = 4000): Promise<WeixinJSBridgeLike | null> {
  const existing = getWeixinJSBridge()
  if (existing) return Promise.resolve(existing)

  return new Promise((resolve) => {
    let settled = false
    const finish = (bridge: WeixinJSBridgeLike | null) => {
      if (settled) return
      settled = true
      document.removeEventListener('WeixinJSBridgeReady', handleReady)
      document.removeEventListener('onWeixinJSBridgeReady', handleReady)
      window.clearTimeout(timer)
      resolve(bridge)
    }
    const handleReady = () => finish(getWeixinJSBridge() ?? null)
    const timer = window.setTimeout(() => finish(getWeixinJSBridge() ?? null), timeoutMs)
    document.addEventListener('WeixinJSBridgeReady', handleReady, false)
    document.addEventListener('onWeixinJSBridgeReady', handleReady, false)
  })
}

async function invokeWechatJsapiPayment(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const bridge = await waitForWeixinJSBridge()
  if (!bridge) {
    throw new Error('WECHAT_JSAPI_UNAVAILABLE')
  }
  return new Promise((resolve) => {
    bridge.invoke('getBrandWCPayRequest', payload, (result) => resolve(result || {}))
  })
}

const paymentState = ref<PaymentRecoverySnapshot>(emptyPaymentState())

function persistRecoverySnapshot(snapshot: PaymentRecoverySnapshot) {
  if (typeof window === 'undefined' || !snapshot.orderId) return
  const userId = authStore.user?.id
  if (typeof userId !== 'number' || userId <= 0) return
  writePaymentRecoverySnapshot(
    window.localStorage,
    { ...snapshot, userId },
    PAYMENT_RECOVERY_STORAGE_KEY,
  )
}

function removeRecoverySnapshot() {
  if (typeof window === 'undefined') return
  clearPaymentRecoverySnapshot(window.localStorage, PAYMENT_RECOVERY_STORAGE_KEY)
}

function resetPayment() {
  paymentPhase.value = 'select'
  paymentState.value = emptyPaymentState()
  removeRecoverySnapshot()
}

async function redirectToPaymentResult(state: PaymentRecoverySnapshot): Promise<void> {
  const query: Record<string, string | undefined> = {}
  if (state.orderId > 0) {
    query.order_id = String(state.orderId)
  }
  if (state.outTradeNo) {
    query.out_trade_no = state.outTradeNo
  }
  if (state.resumeToken) {
    query.resume_token = state.resumeToken
  }
  await router.push({
    path: '/payment/result',
    query,
  })
}

function buildWechatOAuthAuthorizeUrl(
  authorizeUrl: string,
  context: { paymentType: string; orderType: OrderType; planId?: number; orderAmount: number },
): string {
  const normalizedUrl = authorizeUrl.trim()
  if (!normalizedUrl || typeof window === 'undefined') {
    return normalizedUrl
  }

  try {
    const targetUrl = new URL(normalizedUrl, window.location.origin)
    const redirectPath = targetUrl.searchParams.get('redirect') || '/purchase'
    const redirectUrl = new URL(redirectPath, window.location.origin)
    const paymentType = normalizeVisibleMethod(context.paymentType) || context.paymentType.trim() || 'wxpay'

    redirectUrl.searchParams.set('payment_type', paymentType)
    redirectUrl.searchParams.set('order_type', context.orderType)

    if (context.planId) {
      redirectUrl.searchParams.set('plan_id', String(context.planId))
    } else {
      redirectUrl.searchParams.delete('plan_id')
    }

    if (context.orderAmount > 0) {
      redirectUrl.searchParams.set('amount', String(context.orderAmount))
    } else {
      redirectUrl.searchParams.delete('amount')
    }

    targetUrl.searchParams.set('redirect', `${redirectUrl.pathname}${redirectUrl.search}`)
    return targetUrl.toString()
  } catch {
    return normalizedUrl
  }
}

function onPaymentDone() {
  const wasSubscription = paymentState.value.orderType === 'subscription'
  resetPayment()
  selectedPlan.value = null
  if (wasSubscription) {
    subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
  }
}

async function onPaymentSuccess() {
  const completedPayment = { ...paymentState.value }
  removeRecoverySnapshot()
  if (completedPayment.orderType === 'balance' && completedPayment.amount > 0) {
    emitAITroupeTopUp({ amount: completedPayment.amount, source: 'payment' })
  }
  authStore.refreshUser()
  if (paymentState.value.orderType === 'subscription') {
    subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
  }
  await redirectToPaymentResult(completedPayment)
}

function onPaymentSettled() {
  removeRecoverySnapshot()
}

// All checkout data from single API call
const checkout = ref<CheckoutInfoResponse>({
  methods: {}, global_min: 0, global_max: 0,
  plans: [], balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 0, help_text: '', help_image_url: '', stripe_publishable_key: '',
  recharge_bonus_tiers: [], recharge_bonus_mode: 'bonus', recharge_bonus_notice: '', recharge_bonus_ineligible_b2b: false,
})

const renderedHelpText = computed(() => DOMPurify.sanitize(
  marked.parse(checkout.value.help_text || '', { async: false, gfm: true, breaks: false }),
))

// 充值赠送活动文案：后台 Markdown 配置，空字符串时金额卡顶部不渲染
const renderedBonusNotice = computed(() => {
  const raw = (checkout.value.recharge_bonus_notice || '').trim()
  if (!raw) return ''
  return DOMPurify.sanitize(marked.parse(raw, { async: false, gfm: true, breaks: true }))
})

// 订阅功能开关（public settings 的 subscription_enabled，opt-out）。
const subscriptionEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.subscription))
const redeemEnabled = computed(() => !authStore.isSimpleMode)

const billingTabs = computed(() => {
  const result: { key: 'recharge' | 'subscription'; label: string }[] = []
  if (!checkout.value.balance_disabled) result.push({ key: 'recharge', label: t('payment.tabTopUp') })
  if (subscriptionEnabled.value) result.push({ key: 'subscription', label: t('payment.tabSubscribe') })
  return result
})

const tabs = computed(() => {
  const result: { key: 'recharge' | 'subscription' | 'redeem'; label: string }[] = [...billingTabs.value]
  if (redeemEnabled.value) result.push({ key: 'redeem', label: t('payment.tabRedeem') })
  return result
})

const backupRechargeLinks = computed(() =>
  resolveBackupRechargeLinks(
    appStore.cachedPublicSettings,
    Boolean(appStore.isSubsite),
    t('payment.tabBackupRecharge'),
  ),
)

watch(
  [activeTab, checkoutTabsEl, () => tabs.value.length, () => backupRechargeLinks.value.length],
  () => {
    void nextTick(() => measureCheckoutTabThumb(true))
  },
  { flush: 'post' },
)

watch(checkoutTabsEl, (el, prev) => {
  if (prev) checkoutTabsObserver?.disconnect()
  if (el && typeof ResizeObserver !== 'undefined') {
    checkoutTabsObserver = new ResizeObserver(() => measureCheckoutTabThumb(false))
    checkoutTabsObserver.observe(el)
    void nextTick(() => measureCheckoutTabThumb(false))
  }
})

onBeforeUnmount(() => {
  checkoutTabsObserver?.disconnect()
  checkoutTabsObserver = null
})

function selectTab(key: 'recharge' | 'subscription' | 'redeem') {
  activeTab.value = key
  if (key !== 'subscription') selectedPlan.value = null
  if (key !== 'redeem') redeemAutoFocus.value = false
}

function focusRedeemCodeInput() {
  redeemAutoFocus.value = true
  void nextTick(() => {
    if (activeTab.value === 'redeem' && paymentPhase.value === 'select' && !selectedPlan.value) {
      redeemPanelRef.value?.focusCodeInput?.()
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => {
          if (activeTab.value === 'redeem' && paymentPhase.value === 'select' && !selectedPlan.value) {
            redeemPanelRef.value?.focusCodeInput?.()
          }
        })
      }
    }
  })
}

// tab 列表随 checkout（balance_disabled）与订阅开关变化。当前 tab 不在列表里时收敛到第一个可用 billing tab，
// 两个方向都覆盖：关闭订阅 → 回到充值；仅订阅站点重新打开订阅 → 进入订阅。保留用户主动切入的「兑换」tab。
watch(billingTabs, (available) => {
  if (activeTab.value === 'redeem' && redeemEnabled.value) return
  if (available.some((tab) => tab.key === activeTab.value)) return
  const leavingSubscription = activeTab.value === 'subscription'
  activeTab.value = available[0]?.key ?? 'recharge'
  if (leavingSubscription) selectedPlan.value = null
})

watch(
  () => [route.query.tab, route.query.focus] as const,
  ([tabQuery, focusQuery]) => {
    if (tabQuery === 'redeem' && redeemEnabled.value) {
      selectTab('redeem')
      if (focusQuery === 'code') {
        focusRedeemCodeInput()
      }
    } else if (tabQuery === 'subscription' && subscriptionEnabled.value) {
      selectTab('subscription')
    } else if (tabQuery === 'recharge' && !checkout.value.balance_disabled) {
      selectTab('recharge')
    }
  },
)

const visibleMethods = computed(() => getVisibleMethods(checkout.value.methods))
const enabledMethods = computed(() => Object.keys(visibleMethods.value))
const validAmount = computed(() => amount.value ?? 0)
const balanceRechargeMultiplier = computed(() => {
  const multiplier = checkout.value.balance_recharge_multiplier
  return Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1
})
// 订阅 CNY 换算汇率（1 USD = X CNY）。0 = 未配置，订阅保持 price 直付（与后端 opt-in 条件严格镜像）。
const subscriptionUsdToCnyRate = computed(() => {
  const rate = checkout.value.subscription_usd_to_cny_rate
  return Number.isFinite(rate) && rate > 0 ? rate : 0
})
const rechargeBonusTiers = computed(() => normalizeRechargeBonusTiers(checkout.value.recharge_bonus_tiers))
const rechargeBonusMode = computed(() => normalizeRechargeBonusMode(checkout.value.recharge_bonus_mode))

// Check if an amount fits a method's [min, max]. 0 = no limit.
function amountFitsMethod(amt: number, methodType: string): boolean {
  if (amt <= 0) return true
  const ml = visibleMethods.value[methodType]
  if (!ml) return false
  if (ml.single_min > 0 && amt < ml.single_min) return false
  if (ml.single_max > 0 && amt > ml.single_max) return false
  return true
}

// Visible methods decide the amount range shown to users.
const globalMinAmount = computed(() => {
  const limits = Object.values(visibleMethods.value)
  if (limits.length === 0) return 0
  if (limits.some(limit => limit.single_min <= 0)) return 0
  return Math.min(...limits.map(limit => limit.single_min))
})
const globalMaxAmount = computed(() => {
  const limits = Object.values(visibleMethods.value)
  if (limits.length === 0) return 0
  if (limits.some(limit => limit.single_max <= 0)) return 0
  return Math.max(...limits.map(limit => limit.single_max))
})

// Selected method's limits (for validation and error messages)
const selectedLimit = computed(() => visibleMethods.value[selectedMethod.value])
const selectedCurrency = computed(() => normalizePaymentCurrency(selectedLimit.value?.currency))
const localeCode = computed(() => {
  const raw = i18n.locale as unknown
  if (typeof raw === 'string') return raw
  if (raw && typeof raw === 'object' && 'value' in raw) {
    return String((raw as { value?: string }).value || '')
  }
  return undefined
})

function currencyFractionDigits(currency: string): number {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

function roundPaymentAmount(value: number, currency: string): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** currencyFractionDigits(currency)
  return Math.round(value * factor) / factor
}

function ceilPaymentAmount(value: number, currency: string): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** currencyFractionDigits(currency)
  return Math.ceil(value * factor) / factor
}

function subscriptionPaymentAmountForCurrency(value: number, currency: string): number {
  const rate = subscriptionUsdToCnyRate.value
  if (rate <= 0 || currency !== DEFAULT_PAYMENT_CURRENCY) return roundPaymentAmount(value, currency)
  return roundPaymentAmount(value * rate, currency)
}

function formatSelectedPaymentAmount(value: number): string {
  return formatPaymentAmount(value, selectedCurrency.value, localeCode.value)
}

function formatSelectedSubscriptionPaymentAmount(value: number): string {
  return formatSelectedPaymentAmount(subscriptionPaymentAmountForCurrency(value, selectedCurrency.value))
}

// 充值优惠：阈值按输入金额命中；赠金模式按到账基数（输入 × 倍率）加赠送，折扣模式按百分比减实付。
// 与后端 quoteRechargeBonus 一致；渠道限额、手续费、实付都按折后基数（payBaseAmount）计算，提交仍发送输入金额。
const bonusQuote = computed(() => quoteRechargeBonus(rechargeBonusTiers.value, validAmount.value, {
  multiplier: balanceRechargeMultiplier.value,
  mode: rechargeBonusMode.value,
  currencyDigits: currencyFractionDigits(selectedCurrency.value),
}))
const payBaseAmount = computed(() => bonusQuote.value.payBase)
const discountAmount = computed(() => roundPaymentAmount(validAmount.value - payBaseAmount.value, selectedCurrency.value))
const creditedAmount = computed(() => bonusQuote.value.credited)
const showBonusRow = computed(() => bonusQuote.value.mode !== 'discount' && bonusQuote.value.bonus > 0)

function resolveChannelFeeRate(limit?: { fee_rate?: number }): number {
  const channelFeeRate = Number(limit?.fee_rate)
  if (Number.isFinite(channelFeeRate) && channelFeeRate > 0) {
    return channelFeeRate
  }
  const globalFeeRate = Number(checkout.value?.recharge_fee_rate)
  return Number.isFinite(globalFeeRate) && globalFeeRate > 0 ? globalFeeRate : 0
}

function calculateFeeAndTotal(baseAmount: number, rate: number, currency: string): { fee: number; total: number } {
  if (rate <= 0 || baseAmount <= 0) {
    return { fee: 0, total: roundPaymentAmount(baseAmount, currency) }
  }
  const fee = ceilPaymentAmount((baseAmount * rate) / 100, currency)
  const total = roundPaymentAmount(baseAmount + fee, currency)
  return { fee, total }
}

const feeRate = computed(() => resolveChannelFeeRate(selectedLimit.value))
const rechargeTotals = computed(() =>
  calculateFeeAndTotal(payBaseAmount.value, feeRate.value, selectedCurrency.value),
)
const feeAmount = computed(() => rechargeTotals.value.fee)
const totalAmount = computed(() => rechargeTotals.value.total)

function rechargeTotalForMethod(type: string): number {
  const ml = visibleMethods.value[type]
  const currency = normalizePaymentCurrency(ml?.currency)
  const quote = quoteRechargeBonus(rechargeBonusTiers.value, validAmount.value, {
    multiplier: balanceRechargeMultiplier.value,
    mode: rechargeBonusMode.value,
    currencyDigits: currencyFractionDigits(currency),
  })
  return calculateFeeAndTotal(quote.payBase, resolveChannelFeeRate(ml), currency).total
}

const methodOptions = computed<PaymentMethodOption[]>(() =>
  enabledMethods.value.map((type) => {
    const ml = visibleMethods.value[type]
    return {
      type,
      display_name: ml?.display_name,
      fee_rate: resolveChannelFeeRate(ml),
      available: ml?.available !== false && amountFitsMethod(rechargeTotalForMethod(type), type),
    }
  })
)

const amountError = computed(() => {
  if (validAmount.value <= 0) return ''
  // No method can handle this amount
  if (!enabledMethods.value.some((m) => amountFitsMethod(rechargeTotalForMethod(m), m))) {
    return t('payment.amountNoMethod')
  }
  // Selected method can't handle this amount (but others can)
  const ml = selectedLimit.value
  if (ml) {
    if (ml.single_min > 0 && totalAmount.value < ml.single_min) return t('payment.amountTooLow', { min: formatSelectedPaymentAmount(ml.single_min) })
    if (ml.single_max > 0 && totalAmount.value > ml.single_max) return t('payment.amountTooHigh', { max: formatSelectedPaymentAmount(ml.single_max) })
  }
  return ''
})

const canSubmit = computed(() =>
  validAmount.value > 0
    && amountFitsMethod(totalAmount.value, selectedMethod.value)
    && selectedLimit.value?.available !== false
)

const subPaymentAmount = computed(() => {
  const price = selectedPlan.value?.price ?? 0
  return subscriptionPaymentAmountForCurrency(price, selectedCurrency.value)
})

const subscriptionTotals = computed(() =>
  calculateFeeAndTotal(subPaymentAmount.value, feeRate.value, selectedCurrency.value),
)
const subFeeAmount = computed(() => subscriptionTotals.value.fee)
const subTotalAmount = computed(() => subscriptionTotals.value.total)

function subscriptionTotalAmountForCurrency(value: number, currency: string, rate = feeRate.value): number {
  const paymentAmount = subscriptionPaymentAmountForCurrency(value, currency)
  return calculateFeeAndTotal(paymentAmount, rate, currency).total
}

// Subscription-specific: method options based on gateway pay amount
const subMethodOptions = computed<PaymentMethodOption[]>(() => {
  const price = selectedPlan.value?.price ?? 0
  return enabledMethods.value.map((type) => {
    const ml = visibleMethods.value[type]
    const currency = normalizePaymentCurrency(ml?.currency)
    const rate = resolveChannelFeeRate(ml)
    return {
      type,
      display_name: ml?.display_name,
      fee_rate: rate,
      available: ml?.available !== false && amountFitsMethod(subscriptionTotalAmountForCurrency(price, currency, rate), type),
    }
  })
})

const canSubmitSubscription = computed(() =>
  selectedPlan.value !== null
    && amountFitsMethod(subTotalAmount.value, selectedMethod.value)
    && selectedLimit.value?.available !== false
)

// Auto-switch to first available method when current selection can't handle the amount
watch(() => [payBaseAmount.value, selectedMethod.value] as const, ([amt, method]) => {
  if (amt <= 0 || amountFitsMethod(rechargeTotalForMethod(method), method)) return
  const available = enabledMethods.value.find((m) => amountFitsMethod(rechargeTotalForMethod(m), m))
  if (available) selectedMethod.value = available
})

// Renewal modal state
const showRenewalModal = ref(false)
const renewGroupId = ref<number | null>(null)
const renewalPlans = computed(() => {
  if (renewGroupId.value == null) return []
  return checkout.value.plans.filter(p => p.group_id === renewGroupId.value)
})

const planValiditySuffix = computed(() => {
  if (!selectedPlan.value) return ''
  return validitySuffixOf(selectedPlan.value, t)
})

function planHasPeakRate(plan: SubscriptionPlan): boolean {
  return hasPeakRate(plan)
}

function planPeakRateLabel(plan: SubscriptionPlan): string {
  return formatPeakRateWindow(plan, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
}

const confirmationHeading = ref<HTMLElement>()
const planList = ref<HTMLElement>()
async function selectPlan(plan: SubscriptionPlan) {
  selectedPlan.value = plan
  errorMessage.value = ''
  await nextTick()
  confirmationHeading.value?.focus()
}

async function selectPlanFromModal(plan: SubscriptionPlan) {
  showRenewalModal.value = false
  renewGroupId.value = null
  await selectPlan(plan)
}

async function backToPlans() {
  selectedPlan.value = null
  await nextTick()
  planList.value?.focus()
}

function closeRenewalModal() {
  showRenewalModal.value = false
  renewGroupId.value = null
}

async function handleSubmitRecharge() {
  if (!canSubmit.value || submitting.value) return
  await createOrder(validAmount.value, 'balance')
}

async function confirmSubscribe() {
  if (!selectedPlan.value || submitting.value) return
  await createOrder(selectedPlan.value.price, 'subscription', selectedPlan.value.id)
}

async function createOrder(orderAmount: number, orderType: OrderType, planId?: number, options: CreateOrderOptions = {}) {
  submitting.value = true
  errorMessage.value = ''
  errorHintMessage.value = ''
  const requestType = normalizeVisibleMethod(options.paymentType || selectedMethod.value) || options.paymentType || selectedMethod.value
  try {
    const payload = buildCreateOrderPayload({
      amount: orderAmount,
      paymentType: requestType,
      orderType,
      planId,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      isMobile: isMobileDevice(),
      isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
      forceQRCode: !!(checkout.value.alipay_force_qrcode && normalizeVisibleMethod(requestType) === 'alipay'),
      mobilePrecreateDeepLink: checkout.value.alipay_mobile_precreate_deep_link === true,
    })
    if (options.openid) {
      payload.openid = options.openid
    }
    if (options.wechatResumeToken) {
      payload.wechat_resume_token = options.wechatResumeToken
    }

    const result = await paymentStore.createOrder(payload) as CreateOrderResult & { resume_token?: string }
    const openWindow = (url: string) => {
      openSafePaymentPopup(url, false)
    }
    const visibleMethod = normalizeVisibleMethod(requestType) || requestType
    // When user clicks the dedicated Stripe button, leave method blank so the
    // landing page renders Stripe's full Payment Element (card/link/alipay/wxpay).
    const stripeMethod = visibleMethod === 'stripe'
      ? ''
      : visibleMethod === 'wxpay' ? 'wechat_pay' : 'alipay'
    const stripeRouteUrl = result.client_secret && visibleMethod !== 'airwallex'
      ? router.resolve({
        path: '/payment/stripe',
        query: {
          order_id: String(result.order_id),
          method: stripeMethod || undefined,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const airwallexRouteUrl = result.client_secret && result.intent_id
      ? router.resolve({
        path: '/payment/airwallex',
        query: {
          order_id: String(result.order_id),
          out_trade_no: result.out_trade_no || undefined,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const decision = decidePaymentLaunch(result, {
      visibleMethod,
      orderType,
      isMobile: isMobileDevice(),
      isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
      forceQRCode: !!(checkout.value.alipay_force_qrcode && visibleMethod === 'alipay'),
      mobilePrecreateDeepLink: checkout.value.alipay_mobile_precreate_deep_link === true,
      stripePopupUrl: stripeRouteUrl,
      stripeRouteUrl,
      airwallexRouteUrl,
    })

    if (decision.kind === 'wechat_oauth' && decision.oauth?.authorize_url) {
      window.location.href = buildWechatOAuthAuthorizeUrl(decision.oauth.authorize_url, {
        paymentType: visibleMethod,
        orderType,
        planId,
        orderAmount,
      })
      return
    }

    if (decision.kind === 'unhandled') {
      applyScenarioError({ reason: 'UNHANDLED_PAYMENT_SCENARIO' }, visibleMethod)
      return
    }

    paymentState.value = decision.paymentState
    paymentPhase.value = 'paying'
    persistRecoverySnapshot(decision.recovery)

    if (decision.kind === 'stripe_popup') {
      openWindow(decision.paymentState.payUrl)
      return
    }
    if (decision.kind === 'stripe_route') {
      window.location.href = decision.paymentState.payUrl
      return
    }
    if (decision.kind === 'airwallex_route') {
      window.location.href = decision.paymentState.payUrl
      return
    }
    if (decision.kind === 'wechat_jsapi' && decision.jsapi) {
      try {
        const jsapiResult = await invokeWechatJsapiPayment(decision.jsapi as Record<string, unknown>)
        const errMsg = String(jsapiResult.err_msg || '').toLowerCase()
        if (errMsg.includes('cancel')) {
          appStore.showInfo(t('payment.qr.cancelled'))
          resetPayment()
        } else if (errMsg && !errMsg.includes('ok')) {
          resetPayment()
          const fallbackApplied = await attemptMobileQrFallback(
            { reason: 'WECHAT_JSAPI_FAILED', message: errMsg },
            {
              orderAmount,
              orderType,
              planId,
              paymentType: visibleMethod,
              attempted: options.mobileQrFallbackAttempted === true,
            },
          )
          if (!fallbackApplied) {
            applyScenarioError({ reason: 'WECHAT_JSAPI_FAILED', message: errMsg }, visibleMethod)
          }
        } else {
          const resultState = { ...decision.paymentState }
          resetPayment()
          await redirectToPaymentResult(resultState)
        }
      } catch (err: unknown) {
        resetPayment()
        const fallbackApplied = await attemptMobileQrFallback(err, {
          orderAmount,
          orderType,
          planId,
          paymentType: visibleMethod,
          attempted: options.mobileQrFallbackAttempted === true,
        })
        if (!fallbackApplied) {
          throw err
        }
      }
      return
    }
    if (decision.kind === 'redirect_waiting' && decision.paymentState.payUrl) {
      if (!isSafePaymentUrl(decision.paymentState.payUrl)) {
        throw new Error(t('payment.errors.createFailed'))
      }
      if (isMobileDevice()) {
        window.location.href = decision.paymentState.payUrl
        return
      }
      openWindow(decision.paymentState.payUrl)
    }
  } catch (err: unknown) {
    const apiErr = err as Record<string, unknown>
    if (apiErr.reason === 'TOO_MANY_PENDING') {
      const metadata = apiErr.metadata as Record<string, unknown> | undefined
      errorMessage.value = t('payment.errors.tooManyPending', { max: metadata?.max || '' })
      errorHintMessage.value = ''
    } else if (apiErr.reason === 'CANCEL_RATE_LIMITED') {
      errorMessage.value = t('payment.errors.cancelRateLimited')
      errorHintMessage.value = ''
    } else if (await attemptMobileQrFallback(err, {
      orderAmount,
      orderType,
      planId,
      paymentType: requestType,
      attempted: options.mobileQrFallbackAttempted === true,
    })) {
      return
    } else {
      const handled = applyScenarioError(
        err,
        normalizeVisibleMethod(options.paymentType || selectedMethod.value) || selectedMethod.value,
      )
      if (!handled) {
        errorMessage.value = extractI18nErrorMessage(err, t, 'payment.errors', extractApiErrorMessage(err, t('payment.result.failed')))
        errorHintMessage.value = ''
      }
      if (handled) {
        return
      }
    }
    appStore.showError(buildPaymentErrorToastMessage(errorMessage.value, errorHintMessage.value))
  } finally {
    submitting.value = false
  }
}

interface MobileQrFallbackContext {
  orderAmount: number
  orderType: OrderType
  planId?: number
  paymentType: string
  attempted: boolean
}

function shouldFallbackToDesktopQr(err: unknown, paymentMethod: string, attempted: boolean): boolean {
  if (attempted || !isMobileDevice()) {
    return false
  }

  const normalizedMethod = normalizeVisibleMethod(paymentMethod) || paymentMethod
  const reason = typeof err === 'object' && err && 'reason' in err && typeof err.reason === 'string'
    ? err.reason
    : ''
  const message = err instanceof Error
    ? err.message
    : (typeof err === 'object' && err && 'message' in err && typeof err.message === 'string'
      ? err.message
      : '')
  const normalizedMessage = message.toLowerCase()

  if (normalizedMethod === 'wxpay') {
    return reason === 'WECHAT_H5_NOT_AUTHORIZED'
      || reason === 'WECHAT_PAYMENT_MP_NOT_CONFIGURED'
      || reason === 'WECHAT_JSAPI_FAILED'
      || reason === 'PAYMENT_GATEWAY_ERROR'
      || reason === 'UNHANDLED_PAYMENT_SCENARIO'
      || normalizedMessage.includes('weixinjsbridge is unavailable')
      || normalizedMessage.includes('wechat_jsapi_unavailable')
  }

  if (normalizedMethod === 'alipay') {
    return reason === 'PAYMENT_GATEWAY_ERROR' || reason === 'UNHANDLED_PAYMENT_SCENARIO'
  }

  return false
}

async function attemptMobileQrFallback(err: unknown, context: MobileQrFallbackContext): Promise<boolean> {
  if (!shouldFallbackToDesktopQr(err, context.paymentType, context.attempted)) {
    return false
  }

  try {
    const visibleMethod = normalizeVisibleMethod(context.paymentType) || context.paymentType
    const payload = buildCreateOrderPayload({
      amount: context.orderAmount,
      paymentType: visibleMethod,
      orderType: context.orderType,
      planId: context.planId,
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      isMobile: false,
      isWechatBrowser: false,
    })
    const result = await paymentStore.createOrder(payload) as CreateOrderResult & { resume_token?: string }
    const stripeMethod = visibleMethod === 'wxpay' ? 'wechat_pay' : 'alipay'
    const stripeRouteUrl = result.client_secret
      ? router.resolve({
        path: '/payment/stripe',
        query: {
          order_id: String(result.order_id),
          method: stripeMethod,
          resume_token: result.resume_token || undefined,
        },
      }).href
      : ''
    const decision = decidePaymentLaunch(result, {
      visibleMethod,
      orderType: context.orderType,
      isMobile: false,
      isWechatBrowser: false,
      stripePopupUrl: stripeRouteUrl,
      stripeRouteUrl,
    })

    if (decision.kind !== 'qr_waiting' || !decision.paymentState.qrCode) {
      return false
    }

    errorMessage.value = ''
    errorHintMessage.value = ''
    paymentState.value = decision.paymentState
    paymentPhase.value = 'paying'
    persistRecoverySnapshot(decision.recovery)
    appStore.showWarning(t('payment.errors.mobilePaymentFallbackToQr'))
    return true
  } catch {
    return false
  }
}

function applyScenarioError(err: unknown, paymentMethod: string): boolean {
  const descriptor = describePaymentScenarioError(err, {
    paymentMethod,
    isMobile: isMobileDevice(),
    isWechatBrowser: typeof window !== 'undefined' && /MicroMessenger/i.test(window.navigator.userAgent),
  })
  if (!descriptor) {
    errorMessage.value = ''
    errorHintMessage.value = ''
    return false
  }
  errorMessage.value = t(descriptor.messageKey)
  errorHintMessage.value = descriptor.hintKey ? t(descriptor.hintKey) : ''
  appStore.showError(buildPaymentErrorToastMessage(errorMessage.value, errorHintMessage.value))
  return true
}

async function resumeWechatPaymentFromQuery() {
  const resume = parseWechatResumeRoute(route.query, checkout.value.plans, validAmount.value)
  if (!resume) {
    return
  }

  selectedMethod.value = resume.paymentType
  if (resume.orderType === 'balance' && resume.orderAmount > 0) {
    amount.value = resume.orderAmount
  }
  if (resume.orderType === 'subscription' && resume.planId) {
    selectedPlan.value = checkout.value.plans.find(plan => plan.id === resume.planId) ?? null
  }

  await router.replace({ path: route.path, query: stripWechatResumeQuery(route.query) })

  if (resume.wechatResumeToken) {
    await createOrder(0, resume.orderType, resume.planId, {
      wechatResumeToken: resume.wechatResumeToken,
      paymentType: resume.paymentType,
      isResume: true,
    })
    return
  }

  if (resume.orderAmount > 0 && resume.openid) {
    await createOrder(resume.orderAmount, resume.orderType, resume.planId, {
      openid: resume.openid,
      paymentType: resume.paymentType,
      isResume: true,
    })
  }
}

async function loadCheckout() {
  loading.value = true
  checkoutLoadError.value = ''
  try {
    const res = await paymentAPI.getCheckoutInfo()
    checkout.value = res.data
    if (enabledMethods.value.length) {
      const order: readonly string[] = METHOD_ORDER
      const sorted = [...enabledMethods.value].sort((a, b) => {
        const ai = order.indexOf(a)
        const bi = order.indexOf(b)
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
      })
      selectedMethod.value = sorted[0]
    }
    if (typeof window !== 'undefined') {
      if (hasWechatResumeQuery(route.query)) {
        removeRecoverySnapshot()
      }
      const routeResumeToken = typeof route.query.resume_token === 'string'
        ? route.query.resume_token
        : typeof route.query.wechat_resume_token === 'string'
          ? route.query.wechat_resume_token
          : undefined
      const restored = readPaymentRecoverySnapshot(
        window.localStorage.getItem(PAYMENT_RECOVERY_STORAGE_KEY),
        {
          resumeToken: routeResumeToken,
          allowExpiredForStatusCheck: true,
          expectedUserId: authStore.user?.id ?? null,
        },
      )
      if (restored) {
        paymentState.value = restored
        paymentPhase.value = 'paying'
        const restoredMethod = normalizeVisibleMethod(restored.paymentType)
          || (visibleMethods.value[restored.paymentType] ? restored.paymentType : '')
        if (restoredMethod) {
          selectedMethod.value = restoredMethod
        }
      } else {
        removeRecoverySnapshot()
      }
    }
    await resumeWechatPaymentFromQuery()
    // balance_disabled → the tabs watcher above moves activeTab to the subscription tab (when enabled).
    // Handle renewal navigation: ?tab=subscription&group=123 (ignored when subscriptions are disabled)
    if (route.query.tab === 'redeem' && redeemEnabled.value) {
      selectTab('redeem')
      if (route.query.focus === 'code') {
        focusRedeemCodeInput()
      }
    } else if (route.query.tab === 'subscription' && subscriptionEnabled.value) {
      activeTab.value = 'subscription'
      if (route.query.group) {
        const groupId = Number(route.query.group)
        const groupPlans = checkout.value.plans.filter(p => p.group_id === groupId)
        if (groupPlans.length === 1) {
          selectedPlan.value = groupPlans[0]
        } else if (groupPlans.length > 1) {
          renewGroupId.value = groupId
          showRenewalModal.value = true
        }
      }
    } else if (route.query.amount) {
      // 意图驱动参数：/purchase?amount=100 自动预选对应金额
      const preset = Number(route.query.amount)
      if (Number.isFinite(preset) && preset > 0) {
        activeTab.value = 'recharge'
        amount.value = preset
      }
    }
  } catch (err: unknown) {
    checkoutLoadError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
    appStore.showError(checkoutLoadError.value)
  }
  finally { loading.value = false }
  // Fetch active subscriptions (uses cache, non-blocking); skipped when the subscription feature is off
  if (subscriptionEnabled.value) {
    subscriptionStore.fetchActiveSubscriptions().catch(() => {})
  }
}
function onPaymentIntent(event: Event) {
  const detail = (event as CustomEvent<{ action?: string; amount?: number }>).detail
  if (detail?.action === 'select-amount' && typeof detail.amount === 'number' && detail.amount > 0) {
    selectTab('recharge')
    amount.value = detail.amount
  } else if (detail?.action === 'focus-redeem' && redeemEnabled.value) {
    selectTab('redeem')
    focusRedeemCodeInput()
  }
}
onMounted(() => {
  if (route.query.tab === 'redeem' && redeemEnabled.value) {
    selectTab('redeem')
    if (route.query.focus === 'code') {
      focusRedeemCodeInput()
    }
  }
  void loadCheckout()
  window.addEventListener('pearl:intent', onPaymentIntent)
})
onBeforeUnmount(() => {
  window.removeEventListener('pearl:intent', onPaymentIntent)
})
</script>
