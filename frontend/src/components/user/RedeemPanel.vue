<template>
  <div class="pearl-redeem-layout">
    <div class="pearl-redeem-entry">
      <section class="pearl-redeem-balance">
        <span>{{ t('redeem.currentBalance') }}</span>
        <strong>{{ typeof user?.balance === 'number' ? '$' + user.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—' }}</strong>
        <div class="pearl-redeem-balance-footer"><span>{{ t('redeem.concurrency') }}</span><span>{{ user?.concurrency ?? '—' }} {{ t('redeem.requests') }}</span></div>
      </section>
      <section v-if="bonusWallets.length" class="pearl-account-surface p-4 space-y-2">
        <div class="flex items-center justify-between text-xs font-semibold text-[var(--text)]">
          <span>{{ t('redeem.subsiteBonusWalletTitle') }}</span>
        </div>
        <div v-for="bw in bonusWallets" :key="bw.subsite_id" class="flex items-center justify-between rounded-lg bg-[var(--surface-soft)] px-3 py-2 text-xs">
          <span class="truncate text-[var(--muted)]">{{ bw.site_name || `#${bw.subsite_id}` }}</span>
          <strong class="font-mono text-sm" style="color: var(--accent);">${{ bw.balance.toFixed(2) }}</strong>
        </div>
      </section>
      <!-- Redeem Form -->
      <div class="pearl-account-surface">
        <div class="pearl-redeem-form">
          <form @submit.prevent="handleRedeem" class="space-y-5">
            <div>
              <label for="code" class="input-label">
                {{ t('redeem.redeemCodeLabel') }}
              </label>
              <div class="relative mt-1" :class="{ 'ui-shake': inputShaking }">
                <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4">
                  <Icon name="gift" size="md" class="text-ui-faint" />
                </div>
                <input
                  id="code"
                  ref="codeInputRef"
                  v-model="redeemCode"
                  type="text"
                  required
                  :placeholder="t('redeem.redeemCodePlaceholder')"
                  :disabled="submitting"
                  :aria-invalid="Boolean(errorMessage) || undefined"
                  class="input py-2.5 pl-11 text-sm"
                />
              </div>
              <p class="input-hint">
                {{ t('redeem.redeemCodeHint') }}
              </p>
            </div>

            <button
              type="submit"
              :disabled="!redeemCode || submitting"
              class="btn btn-primary w-full py-3"
            >
              <svg
                v-if="submitting"
                class="-ml-1 mr-2 h-5 w-5 animate-spin"
                fill="none"
                viewBox="0 0 24 24"
              >
                <circle
                  class="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  stroke-width="4"
                ></circle>
                <path
                  class="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                ></path>
              </svg>
              <Icon v-else name="checkCircle" size="md" class="mr-2" />
              {{ submitting ? t('redeem.redeeming') : t('redeem.redeemButton') }}
            </button>
          </form>
        </div>
      </div>

      <!-- 默认展开兑换规则，保持左侧视觉平衡且清晰易读 -->
      <details open class="pearl-redeem-rules" :aria-label="t('redeem.aboutCodes')">
        <summary>{{ t('redeem.aboutCodes') }}</summary>
        <div>
          <ul class="list-disc space-y-1 pl-4">
            <li>{{ t('redeem.codeRule1') }}</li>
            <li>{{ t('redeem.codeRule2') }}</li>
            <li>{{ t('redeem.codeRule3') }} <span v-if="contactInfo">{{ contactInfo }}</span></li>
            <li>{{ t('redeem.codeRule4') }}</li>
          </ul>
        </div>
      </details>

      <!-- Success Message -->
      <transition name="fade">
        <div
          v-if="redeemResult"
          class="pearl-account-surface border-emerald-200 bg-emerald-50/90 dark:border-emerald-800/50 dark:bg-emerald-900/20"
        >
          <div class="p-6">
            <div class="flex items-start gap-4">
              <div
                class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-emerald-100/70 dark:bg-emerald-900/25"
              >
                <UiSuccessCheck :size="30" tone="success" :label="t('redeem.redeemSuccess')" />
              </div>
              <div class="flex-1">
                <h3 class="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                  {{ t('redeem.redeemSuccess') }}
                </h3>
                <div class="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
                  <p>{{ redeemResult.message }}</p>
                  <div class="mt-3 space-y-1">
                    <p v-if="redeemResult.type === 'balance'" class="font-medium">
                      {{ t('redeem.added') }}: ${{ redeemResult.value.toFixed(2) }}
                    </p>
                    <p v-else-if="redeemResult.type === 'subsite_bonus'" class="font-medium">
                      {{ t('redeem.subsiteBonusAdded', { amount: redeemResult.value.toFixed(2) }) }}
                      <span class="block text-xs opacity-90">{{ t('redeem.subsiteBonusScopeHint') }}</span>
                    </p>
                    <p v-else-if="redeemResult.type === 'concurrency'" class="font-medium">
                      {{ t('redeem.added') }}: {{ redeemResult.value }}
                      {{ t('redeem.concurrentRequests') }}
                    </p>
                    <p v-else-if="redeemResult.type === 'subscription'" class="font-medium">
                      {{ t('redeem.subscriptionAssigned') }}
                      <span v-if="redeemResult.group_name"> - {{ redeemResult.group_name }}</span>
                      <span v-if="redeemResult.validity_days">
                        ({{
                          t('redeem.subscriptionDays', { days: redeemResult.validity_days })
                        }})</span
                      >
                    </p>
                    <p v-if="redeemResult.new_balance !== undefined">
                      {{ t('redeem.newBalance') }}:
                      <span class="font-semibold">${{ redeemResult.new_balance.toFixed(2) }}</span>
                    </p>
                    <p v-if="redeemResult.new_concurrency !== undefined">
                      {{ t('redeem.newConcurrency') }}:
                      <span class="font-semibold"
                        >{{ redeemResult.new_concurrency }} {{ t('redeem.requests') }}</span
                      >
                    </p>
                  </div>
                  <div class="mt-4 flex flex-wrap items-center gap-2">
                    <button type="button" class="btn btn-primary btn-sm" @click="navigateTo('/keys/connect')">
                      {{ isZh ? '立即接入' : 'Start Connecting' }}
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm" @click="navigateTo('/keys')">
                      {{ isZh ? '管理 API 密钥' : 'Manage API Keys' }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </transition>

      <!-- Error Message -->
      <transition name="fade">
        <div
          v-if="errorMessage"
          class="pearl-account-surface ui-error-enter border-red-200 bg-red-50/90 dark:border-red-800/50 dark:bg-red-900/20"
        >
          <div class="p-6">
            <div class="flex items-start gap-4">
              <div
                class="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-red-100 dark:bg-red-900/30"
              >
                <Icon
                  name="exclamationCircle"
                  size="md"
                  class="text-red-600 dark:text-red-400"
                />
              </div>
              <div class="flex-1">
                <h3 class="text-sm font-semibold text-red-800 dark:text-red-300">
                  {{ t('redeem.redeemFailed') }}
                </h3>
                <p class="mt-2 text-sm text-red-700 dark:text-red-400">
                  {{ errorMessage }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </transition>
    </div>

    <!-- Recent Activity -->
    <section class="pearl-account-surface pearl-redeem-history">
      <div class="pearl-account-section-heading">
        <h2 class="text-lg font-semibold text-ui-text">
          {{ t('redeem.recentActivity') }}
        </h2>
      </div>
      <div class="pearl-redeem-history-body">
        <!-- Loading State (geometry-matched skeleton) -->
        <div v-if="loadingHistory && history.length === 0" class="space-y-3 py-2" role="status" :aria-label="t('common.loading')">
          <div
            v-for="n in 4"
            :key="n"
            class="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 animate-pulse"
          >
            <div class="flex items-center gap-3">
              <div class="h-8 w-8 rounded-lg bg-gray-200/80 dark:bg-dark-700" />
              <div class="space-y-1.5">
                <div class="h-3.5 w-32 rounded bg-gray-200/80 dark:bg-dark-700" />
                <div class="h-3 w-24 rounded bg-gray-200/60 dark:bg-dark-700/70" />
              </div>
            </div>
            <div class="space-y-1.5 text-right">
              <div class="ml-auto h-3.5 w-16 rounded bg-gray-200/80 dark:bg-dark-700" />
              <div class="ml-auto h-3 w-20 rounded bg-gray-200/60 dark:bg-dark-700/70" />
            </div>
          </div>
        </div>

        <!-- Error State with inline retry -->
        <div v-else-if="historyError && history.length === 0" class="empty-state py-8" role="alert">
          <div class="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500 dark:bg-red-900/20 dark:text-red-400">
            <Icon name="exclamationCircle" size="lg" />
          </div>
          <p class="text-sm text-ui-text-default">
            {{ t('redeem.historyLoadFailed') }}
          </p>
          <button
            type="button"
            class="btn btn-secondary btn-sm mt-3"
            :disabled="loadingHistory"
            @click="fetchHistory(historyPage)"
          >
            {{ isZh ? '重试' : 'Retry' }}
          </button>
        </div>

        <!-- History List -->
        <div v-else-if="history.length > 0" class="pearl-redeem-history-list">
          <div
            v-for="item in history"
            :key="item.id"
            class="pearl-redeem-history-row"
          >
            <div class="flex items-center gap-3">
              <div
                :class="[
                  'flex h-8 w-8 items-center justify-center rounded-lg',
                  isBalanceType(item.type)
                    ? item.value >= 0
                      ? 'bg-emerald-100 dark:bg-emerald-900/30'
                      : 'bg-red-100 dark:bg-red-900/30'
                    : isSubscriptionType(item.type)
                      ? 'bg-purple-100 dark:bg-purple-900/30'
                      : item.value >= 0
                        ? 'bg-blue-100 dark:bg-blue-900/30'
                        : 'bg-orange-100 dark:bg-orange-900/30'
                ]"
              >
                <Icon
                  v-if="isBalanceType(item.type)"
                  name="dollar"
                  size="md"
                  :class="
                    item.value >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  "
                />
                <Icon
                  v-else-if="isSubscriptionType(item.type)"
                  name="badge"
                  size="md"
                  class="text-purple-600 dark:text-purple-400"
                />
                <Icon
                  v-else
                  name="bolt"
                  size="md"
                  :class="
                    item.value >= 0
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-orange-600 dark:text-orange-400'
                  "
                />
              </div>
              <div>
                <p class="text-sm font-medium text-ui-text">
                  {{ getHistoryItemTitle(item) }}
                </p>
                <p class="text-xs text-ui-muted">
                  {{ formatDateTime(item.used_at) }}
                </p>
              </div>
            </div>
            <div class="text-right">
              <p
                :class="[
                  'text-sm font-semibold',
                  isBalanceType(item.type)
                    ? item.value >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                    : isSubscriptionType(item.type)
                      ? 'text-purple-600 dark:text-purple-400'
                      : item.value >= 0
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-orange-600 dark:text-orange-400'
                ]"
              >
                {{ formatHistoryValue(item) }}
              </p>
              <p
                v-if="!isAdminAdjustment(item.type)"
                class="font-mono text-xs text-ui-faint"
              >
                {{ item.code.slice(0, 8) }}...
              </p>
              <p v-else class="text-xs text-ui-faint">
                {{ t('redeem.adminAdjustment') }}
              </p>
              <p
                v-if="item.notes"
                class="mt-1 text-xs text-ui-muted italic max-w-[200px] truncate"
                :title="item.notes"
              >
                {{ item.notes }}
              </p>
            </div>
          </div>
        </div>

        <!-- Empty State -->
        <div v-else class="empty-state py-8">
          <div
            class="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-ui-soft"
          >
            <Icon name="clock" size="xl" class="text-ui-faint" />
          </div>
          <p class="text-sm text-ui-muted">
            {{ t('redeem.historyWillAppear') }}
          </p>
        </div>
        <div v-if="historyTotal > 0 || !historyLoaded" class="pearl-redeem-pagination">
          <span>{{ t('common.total') }}: {{ historyTotal }} {{ t('pagination.results') }}</span>
          <div class="pearl-redeem-pagination-right">
            <label>
              {{ t('pagination.perPage') }}
              <select
                v-model="historyPageSize"
                class="input h-8 w-16 py-0 text-xs"
                :disabled="loadingHistory || submitting"
                @change="fetchHistory(1)"
              >
                <option v-for="size in [5, 7, 10, 20, 50]" :key="size" :value="size">{{ size }}</option>
              </select>
            </label>
            <div class="pearl-redeem-pagination-actions">
              <button
                type="button"
                class="btn btn-secondary"
                :disabled="loadingHistory || submitting || historyPage <= 1"
                @click="fetchHistory(historyPage - 1)"
              >{{ t('pagination.previous') }}</button>
              <button
                type="button"
                class="btn btn-secondary"
                :disabled="loadingHistory || submitting || historyPage * historyPageSize >= historyTotal"
                @click="fetchHistory(historyPage + 1)"
              >{{ t('pagination.next') }}</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { redeemAPI, authAPI, type RedeemHistoryItem } from '@/api'
import { listMyBonusWallets, type SubsiteBonusWalletView } from '@/api/subsiteAdmin'
import { UiSuccessCheck } from '@ai-design-system/ui/kinetic'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime } from '@/utils/format'
import { emitAITroupeTopUp } from '@/constants/aiTroupePersonas'

const props = defineProps<{
  autoFocus?: boolean
}>()

const { t, locale } = useI18n()
const currentInstance = getCurrentInstance()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

function navigateTo(path: string): void {
  const router = currentInstance?.appContext.config.globalProperties.$router
  if (router && typeof router.push === 'function') {
    void router.push(path)
  } else if (typeof window !== 'undefined') {
    window.location.assign(path)
  }
}
const authStore = useAuthStore()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()

const user = computed(() => authStore.user)

const codeInputRef = ref<HTMLInputElement | null>(null)
const redeemCode = ref('')
const submitting = ref(false)
const redeemResult = ref<{
  message: string
  type: string
  value: number
  new_balance?: number
  new_concurrency?: number
  group_name?: string
  validity_days?: number
} | null>(null)
const errorMessage = ref('')
const bonusWallets = ref<SubsiteBonusWalletView[]>([])

async function loadBonusWallets(): Promise<void> {
  if (typeof listMyBonusWallets !== 'function') return
  try {
    bonusWallets.value = (await listMyBonusWallets()) || []
  } catch {
    // Non-fatal fallback for non-subsite users
  }
}

const history = ref<RedeemHistoryItem[]>([])
const loadingHistory = ref(false)
const historyLoaded = ref(false)
const historyError = ref(false)
const historyPage = ref(1)
const historyPageSize = ref(7)
const historyTotal = ref(0)
let historyRequest = 0
let loadedHistoryPageSize = 7
const contactInfo = ref('')

const isBalanceType = (type: string) => {
  return type === 'balance' || type === 'admin_balance' || type === 'subsite_bonus'
}

const isSubscriptionType = (type: string) => {
  return type === 'subscription'
}

const isAdminAdjustment = (type: string) => {
  return type === 'admin_balance' || type === 'admin_concurrency'
}

const getHistoryItemTitle = (item: RedeemHistoryItem) => {
  if (item.type === 'balance') {
    return t('redeem.balanceAddedRedeem')
  } else if (item.type === 'subsite_bonus') {
    return t('redeem.subsiteBonusRedeem')
  } else if (item.type === 'admin_balance') {
    return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
  } else if (item.type === 'concurrency') {
    return t('redeem.concurrencyAddedRedeem')
  } else if (item.type === 'admin_concurrency') {
    return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
  } else if (item.type === 'subscription') {
    return t('redeem.subscriptionAssigned')
  }
  return t('common.unknown')
}

const formatHistoryValue = (item: RedeemHistoryItem) => {
  if (isBalanceType(item.type)) {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}$${item.value.toFixed(2)}`
  } else if (isSubscriptionType(item.type)) {
    const days = item.validity_days || Math.round(item.value)
    const groupName = item.group?.name || ''
    return groupName ? `${days}${t('redeem.days')} - ${groupName}` : `${days}${t('redeem.days')}`
  } else {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}${item.value} ${t('redeem.requests')}`
  }
}

const fetchHistory = async (page = 1) => {
  const request = ++historyRequest
  const pageSize = historyPageSize.value
  loadingHistory.value = true
  historyError.value = false
  try {
    const result = await redeemAPI.getHistory(page, pageSize)
    if (request !== historyRequest) return
    history.value = result.items
    historyTotal.value = result.total
    historyPage.value = page
    historyPageSize.value = pageSize
    loadedHistoryPageSize = pageSize
  } catch (error) {
    if (request !== historyRequest) return
    historyPageSize.value = loadedHistoryPageSize
    historyError.value = true
    appStore.showError(t('redeem.historyLoadFailed'))
    console.error('Failed to fetch history:', error)
  } finally {
    if (request === historyRequest) {
      loadingHistory.value = false
      historyLoaded.value = true
    }
  }
}

const normalizeRedeemCode = (raw: string) =>
  raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .trim()

const inputShaking = ref(false)
let shakeTimer: ReturnType<typeof setTimeout> | undefined
function triggerInputShake() {
  inputShaking.value = false
  if (shakeTimer) clearTimeout(shakeTimer)
  const start = () => {
    inputShaking.value = true
    shakeTimer = setTimeout(() => {
      inputShaking.value = false
    }, 450)
  }
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(start)
  } else {
    start()
  }
}

const handleRedeem = async () => {
  const cleanedCode = normalizeRedeemCode(redeemCode.value)
  if (!cleanedCode) {
    triggerInputShake()
    appStore.showError(t('redeem.pleaseEnterCode'))
    return
  }

  submitting.value = true
  errorMessage.value = ''
  redeemResult.value = null

  try {
    const result = await redeemAPI.redeem(cleanedCode)

    redeemResult.value = result
    if (
      (result.type === 'balance' || result.type === 'admin_balance') &&
      typeof result.value === 'number' &&
      result.value > 0
    ) {
      emitAITroupeTopUp({
        amount: result.value,
        newBalance: typeof result.new_balance === 'number' ? result.new_balance : undefined,
        source: 'redeem',
      })
    }

    try {
      await authStore.refreshUser()
    } catch (error) {
      console.error('Failed to refresh user after redeem:', error)
      appStore.showWarning(t('redeem.userRefreshFailed'))
    }

    if (result.type === 'subscription') {
      try {
        await subscriptionStore.fetchActiveSubscriptions(true)
      } catch (error) {
        console.error('Failed to refresh subscriptions after redeem:', error)
        appStore.showWarning(t('redeem.subscriptionRefreshFailed'))
      }
    }

    redeemCode.value = ''
    await fetchHistory()
    void loadBonusWallets()
    appStore.showSuccess(t('redeem.codeRedeemSuccess'))
  } catch (error: any) {
    errorMessage.value = error.response?.data?.detail || t('redeem.failedToRedeem')
    triggerInputShake()
    appStore.showError(t('redeem.redeemFailed'))
  } finally {
    submitting.value = false
  }
}

function focusCodeInput() {
  void nextTick(() => {
    const input = codeInputRef.value ?? (document.getElementById('code') as HTMLInputElement | null)
    input?.focus()
    input?.select()
  })
}

defineExpose({
  focusCodeInput,
})

watch(
  () => props.autoFocus,
  (shouldFocus) => {
    if (shouldFocus) {
      focusCodeInput()
    }
  },
)

function onRedeemIntent(event: Event) {
  const detail = (event as CustomEvent<{ action?: string }>).detail
  if (detail?.action === 'focus-redeem') {
    focusCodeInput()
  }
}

onMounted(async () => {
  fetchHistory()
  void loadBonusWallets()
  window.addEventListener('pearl:intent', onRedeemIntent)
  if (props.autoFocus) {
    focusCodeInput()
  } else if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    if (params.get('focus') === 'code') {
      focusCodeInput()
    }
  }
  try {
    const settings = await authAPI.getPublicSettings()
    contactInfo.value = settings.contact_info || ''
  } catch (error) {
    console.error('Failed to load contact info:', error)
  }
})

onBeforeUnmount(() => {
  if (shakeTimer) clearTimeout(shakeTimer)
  window.removeEventListener('pearl:intent', onRedeemIntent)
})
</script>

<style scoped>
.pearl-redeem-guide{display:flex;align-items:flex-start;gap:14px 22px;padding:14px 17px;min-width:0;border:1px solid var(--border);border-radius:12px;background:var(--surface-soft);color:var(--muted);font-size:12px;line-height:1.7}
.pearl-redeem-guide-heading{display:flex;align-items:center;gap:7px;flex:none;color:var(--text)}
.pearl-redeem-guide-heading h2{margin:0;font-size:12px;font-weight:500}
.pearl-redeem-guide-heading svg{flex:none;color:var(--accent)}
.pearl-redeem-guide ul{display:flex;flex:1;flex-wrap:wrap;gap:4px 22px;min-width:0;margin:0;padding:0;list-style:none}
.pearl-redeem-guide li{position:relative;min-width:0;padding-left:11px;overflow-wrap:anywhere}
.pearl-redeem-guide li:before{content:'';position:absolute;left:0;top:.7em;width:3px;height:3px;border-radius:50%;background:var(--muted)}
@container pearl-account-page (max-width:660px){.pearl-redeem-guide{flex-direction:column;gap:7px;padding:13px 15px}.pearl-redeem-guide ul{display:grid;gap:3px}}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
