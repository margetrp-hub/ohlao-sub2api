<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowUpRight, BadgeCheck, LoaderCircle, RefreshCw, Wallet, X } from '@lucide/vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { UiSlotCounter, UiSpotlight } from '@ai-design-system/ui/effects'
import PearlHint from '@/ui/pearl/components/primitives/PearlHint.vue'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'

const { locale } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const subscriptionStore = useSubscriptionStore()
const open = ref(false)
const route = useRoute()
watch(() => route.fullPath, () => { open.value = false })
const balanceLoading = ref(false)
const balanceError = ref(false)
const subscriptionError = ref(false)
const navigating = ref(false)
let viewGeneration = 0
const copy = computed(() => locale.value.startsWith('zh') ? {
  title: '账户概览', available: '可用余额', frozen: '冻结金额', total: '总余额',
  frozenHintTitle: '冻结金额说明',
  frozenHintText: '包含正在进行的 API 请求预占额度，以及退款审核期间暂锁的余额；请求结算或审核结束后自动处理。',
  frozenHintLabel: '查看冻结金额说明',
  subscriptions: '有效订阅', empty: '暂无有效订阅', unknown: '暂未获取', loading: '加载中…',
  balanceError: '余额更新失败，保留上次数据', subscriptionError: '订阅更新失败', retry: '重试',
  usage: '消耗明细', recharge: '充值', redemption: '兑换记录', all: '查看全部订阅',
  expires: '到期日', noExpiry: '未设置到期日', refresh: '刷新账户概览', close: '关闭账户概览',
} : {
  title: 'Account overview', available: 'Available balance', frozen: 'Frozen amount', total: 'Total balance',
  frozenHintTitle: 'Frozen balance',
  frozenHintText: 'Includes temporary holds for in-flight API requests and funds locked during pending refund reviews; settled automatically once complete.',
  frozenHintLabel: 'Explain frozen balance',
  subscriptions: 'Active subscriptions', empty: 'No active subscriptions', unknown: 'Not available', loading: 'Loading…',
  balanceError: 'Balance refresh failed; showing previous data', subscriptionError: 'Could not refresh subscriptions', retry: 'Retry',
  usage: 'Usage details', recharge: 'Top up', redemption: 'Redemption history', all: 'All subscriptions',
  expires: 'Expires', noExpiry: 'No expiry date set', refresh: 'Refresh account overview', close: 'Close account overview',
})
const subscriptionEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription) && !authStore.isSimpleMode)
const rechargeEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.payment) && appStore.cachedPublicSettings?.payment_balance_disabled !== true && !authStore.isSimpleMode)
const subscriptions = computed(() => Array.isArray(subscriptionStore.activeSubscriptions) ? subscriptionStore.activeSubscriptions : [])
const balance = computed(() => finiteAmount(authStore.user?.balance))
const frozen = computed(() => finiteAmount(authStore.user?.frozen_balance))
const total = computed(() => balance.value !== null && frozen.value !== null ? balance.value + frozen.value : null)
const subscriptionCount = computed(() => subscriptionStore.loaded ? String(subscriptions.value.length) : '—')
const triggerLabel = computed(() => `${copy.value.title}：${copy.value.available} ${money(balance.value)}${subscriptionEnabled.value ? `，${copy.value.subscriptions} ${subscriptionCount.value}` : ''}`)

function finiteAmount(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !value.trim()) return null
  const amount = Number(value)
  return Number.isFinite(amount) ? amount : null
}

function money(value: number | null): string {
  if (value === null) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
}

function expiryDate(value: string | null): string {
  if (!value) return copy.value.noExpiry
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return copy.value.unknown
  return `${copy.value.expires} ${new Intl.DateTimeFormat(locale.value.startsWith('zh') ? 'zh-CN' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)}`
}

async function refreshBalance() {
  if (balanceLoading.value || !authStore.user) return
  const userId = authStore.user.id
  const generation = viewGeneration
  balanceLoading.value = true
  balanceError.value = false
  try {
    await authStore.refreshUser()
  } catch {
    if (generation === viewGeneration && authStore.user?.id === userId) balanceError.value = true
  } finally {
    if (generation === viewGeneration) balanceLoading.value = false
  }
}

async function refreshSubscriptions(force = false) {
  if (!subscriptionEnabled.value || !authStore.user) return
  const userId = authStore.user.id
  const generation = viewGeneration
  subscriptionError.value = false
  try {
    await subscriptionStore.fetchActiveSubscriptions(force)
  } catch {
    if (generation === viewGeneration && authStore.user?.id === userId) subscriptionError.value = true
  }
}

function refresh() {
  void refreshBalance()
  if (!subscriptionStore.loading) void refreshSubscriptions(true)
}
function navigate() { navigating.value = true; open.value = false }
function closeFocus(event: Event) {
  if (navigating.value) event.preventDefault()
  navigating.value = false
}
watch(open, value => {
  if (!value) return
  void refreshBalance()
  void refreshSubscriptions()
})
watch([() => authStore.user?.id, subscriptionEnabled], ([userId, enabled]) => {
  viewGeneration++
  open.value = false
  balanceLoading.value = false
  balanceError.value = false
  subscriptionError.value = false
  if (userId && enabled) void refreshSubscriptions()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { viewGeneration++ })
</script>

<template>
  <PopoverRoot v-if="authStore.user" v-model:open="open">
    <PearlTooltip :text="triggerLabel" side="bottom" :disabled="open">
      <PopoverTrigger class="pearl-account-trigger" :aria-label="triggerLabel"><span class="pearl-account-wallet"><Wallet :size="13" aria-hidden="true" /><span>{{ money(balance) }}</span></span><span v-if="subscriptionEnabled" class="pearl-account-subscription-count"><BadgeCheck :size="13" aria-hidden="true" /><span>{{ subscriptionCount }}</span></span></PopoverTrigger>
    </PearlTooltip>
    <PopoverPortal>
      <PopoverContent class="pearl-ui pearl-account-popover" align="end" :side-offset="10" :collision-padding="12" :aria-label="copy.title" @close-auto-focus="closeFocus">
        <div class="pearl-account-heading"><strong>{{ copy.title }}</strong><div><button type="button" class="pearl-account-icon-button" :disabled="balanceLoading || subscriptionStore.loading" :aria-label="copy.refresh" @click="refresh"><RefreshCw :size="14" :class="{ 'pearl-account-spin': balanceLoading || subscriptionStore.loading }" /></button><button type="button" class="pearl-account-icon-button" :aria-label="copy.close" @click="open = false"><X :size="16" /></button></div></div>
        <UiSpotlight class="pearl-account-spotlight" :label="copy.title">
          <div class="pearl-account-wallet-detail"><span>{{ copy.available }}</span><strong :title="money(balance)"><UiSlotCounter v-if="balance !== null" :value="balance" :decimals="2" prefix="$" /><template v-else>{{ money(balance) }}</template></strong><dl><div><dt class="pearl-account-frozen-dt"><span>{{ copy.frozen }}</span><PearlHint align="right" :title="copy.frozenHintTitle" :text="copy.frozenHintText" :label="copy.frozenHintLabel" /></dt><dd>{{ money(frozen) }}</dd></div><div><dt>{{ copy.total }}</dt><dd>{{ money(total) }}</dd></div></dl></div>
        </UiSpotlight>
        <div v-if="balanceError" class="pearl-account-error" role="alert"><span>{{ copy.balanceError }}</span><button type="button" :disabled="balanceLoading" @click="refreshBalance">{{ copy.retry }}</button></div>
        <div v-if="subscriptionEnabled" class="pearl-account-subscriptions">
          <div class="pearl-account-subscriptions-label"><span>{{ copy.subscriptions }}</span><span>{{ subscriptionCount }}</span></div>
          <div v-if="subscriptionStore.loading && !subscriptionStore.loaded" class="pearl-account-empty" role="status"><LoaderCircle :size="14" class="pearl-account-spin" />{{ copy.loading }}</div>
          <div v-if="subscriptionError" class="pearl-account-error" role="alert"><span>{{ copy.subscriptionError }}</span><button type="button" :disabled="subscriptionStore.loading" @click="refreshSubscriptions(true)">{{ copy.retry }}</button></div>
          <div v-for="item in subscriptions" :key="item.id" class="pearl-account-subscription-row"><BadgeCheck :size="17" /><div><strong>{{ item.group?.name || `#${item.group_id}` }}</strong><span>{{ expiryDate(item.expires_at) }}</span></div></div>
          <p v-if="subscriptionStore.loaded && !subscriptions.length" class="pearl-account-empty">{{ copy.empty }}</p>
          <p v-else-if="!subscriptionStore.loaded && !subscriptionStore.loading && !subscriptionError" class="pearl-account-empty">{{ copy.unknown }}</p>
          <RouterLink class="pearl-account-subscription-link" to="/subscriptions" @click="navigate">{{ copy.all }}<ArrowUpRight :size="12" /></RouterLink>
        </div>
        <div class="pearl-account-actions"><RouterLink class="pearl-account-action" to="/usage" @click="navigate">{{ copy.usage }}<ArrowUpRight :size="14" /></RouterLink><RouterLink v-if="rechargeEnabled" class="pearl-account-action pearl-account-action-primary" to="/purchase" @click="navigate">{{ copy.recharge }}<ArrowUpRight :size="14" /></RouterLink><RouterLink v-if="!authStore.isSimpleMode" class="pearl-account-redemption" :to="rechargeEnabled ? '/purchase?tab=redeem' : '/redeem'" @click="navigate">{{ copy.redemption }}<ArrowUpRight :size="12" /></RouterLink></div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style>
.pearl-account-trigger{display:flex;align-items:center;gap:0;height:2rem;padding:0;border:1px solid var(--border,#dfe3e7);border-radius:var(--radius-control,8px);background:var(--surface,#fff);color:var(--text,#25292b);font-size:.6875rem;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;flex:none;max-width:100%;box-shadow:inset 0 1px 0 var(--glass-highlight,#ffffff80)}
.pearl-account-wallet,.pearl-account-subscription-count{display:flex;align-items:center;gap:5px;padding:0 8px;height:17px;min-width:0}.pearl-account-wallet>svg{color:var(--muted,#667085);flex:none}.pearl-account-wallet>span{font-weight:500}.pearl-account-subscription-count{border-left:1px solid var(--border,#dfe3e7);color:var(--accent,#527f71);flex:none}.pearl-account-subscription-count>svg{flex:none}.pearl-account-trigger:hover{border-color:color-mix(in srgb,var(--accent,#527f71) 25%,var(--border,#dfe3e7))}
.pearl-account-popover{box-sizing:border-box;width:min(304px,calc(100vw - 24px));max-height:var(--reka-popover-content-available-height,calc(100dvh - 32px));overflow-y:auto;overscroll-behavior:contain;padding:18px;background:var(--surface,#fff);color:var(--text,#25292b);border:1px solid var(--border,#dfe3e7);border-radius:min(var(--radius-overlay,16px),20px);box-shadow:0 14px 40px #0000001c;z-index:110;animation:pearl-account-in 140ms ease-out}
.pearl-account-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.pearl-account-spotlight{border:0;padding:0;background:transparent;box-shadow:none}.pearl-account-heading>strong{font-size:.8125rem;font-weight:550}.pearl-account-heading>div{display:flex;align-items:center;gap:4px}.pearl-account-icon-button{display:grid;place-items:center;width:28px;height:28px;border:0;border-radius:5px;background:none;padding:0;color:var(--muted,#667085)}.pearl-account-icon-button:hover{background:var(--surface-soft,#f4f6f5)}
.pearl-account-wallet-detail{padding:20px 0 19px}.pearl-account-wallet-detail>span{font-size:.6875rem;color:var(--muted,#667085)}.pearl-account-wallet-detail>strong{display:block;font-size:2.125rem;font-weight:450;letter-spacing:-1.1px;font-variant-numeric:tabular-nums;line-height:1.3;margin-top:6px;overflow-wrap:anywhere}.pearl-account-wallet-detail dl{display:grid;gap:7px;font-size:.6875rem;color:var(--muted,#667085);margin:11px 0 0}.pearl-account-wallet-detail dl>div{display:flex;align-items:center;justify-content:space-between;gap:12px}.pearl-account-wallet-detail dt{flex:none}.pearl-account-frozen-dt{display:inline-flex;align-items:center;gap:4px}.pearl-account-wallet-detail dd{margin:0;color:var(--text,#25292b);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:right}
.pearl-account-subscriptions{border-top:1px solid var(--border,#dfe3e7);padding-top:16px}.pearl-account-subscriptions-label{display:flex;justify-content:space-between;gap:8px;font-size:.6875rem;color:var(--muted,#667085)}.pearl-account-subscription-row{display:flex;align-items:flex-start;gap:10px;margin-top:14px}.pearl-account-subscription-row>svg{color:var(--accent,#527f71);flex:none;margin-top:2px}.pearl-account-subscription-row>div{min-width:0}.pearl-account-subscription-row strong{display:block;font-size:.75rem;font-weight:500;line-height:1.5;overflow-wrap:anywhere}.pearl-account-subscription-row span{display:block;font-size:.625rem;line-height:1.6;color:var(--muted,#667085);margin-top:4px;overflow-wrap:anywhere}
.pearl-account-empty{display:flex;align-items:center;gap:7px;font-size:.6875rem;color:var(--muted,#667085);margin:14px 0}.pearl-account-subscription-link{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:.625rem;color:var(--muted,#667085);margin-top:16px;text-decoration:none}.pearl-account-subscription-link:hover{color:var(--accent,#527f71)}
.pearl-account-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:20px}.pearl-account-action{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;min-height:34px;padding:7px 10px;border:1px solid var(--border,#dfe3e7);border-radius:7px;color:var(--text,#25292b);background:var(--surface,#fff);font-size:.6875rem;line-height:1.5;text-decoration:none}.pearl-account-action:only-child{grid-column:1/-1}.pearl-account-action:hover{background:var(--surface-soft,#f4f6f5)}.pearl-account-action>svg{flex:none}.pearl-account-action-primary{color:var(--accent,#527f71);background:var(--accent-soft,#e5f0eb);border-color:transparent}.pearl-account-redemption{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:4px;font-size:.625rem;color:var(--muted,#667085);text-decoration:none}.pearl-account-redemption:hover{color:var(--accent,#527f71)}
.pearl-account-error{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:.6875rem;line-height:1.6;color:var(--danger,#b42318);background:color-mix(in srgb,#dc4444 9%,var(--surface,#fff));padding:8px 9px;border-radius:7px;margin:8px 0 12px}.pearl-account-error>span{min-width:0;overflow-wrap:anywhere}.pearl-account-error button{flex:none;border:0;background:none;color:inherit;font-size:inherit;padding:3px;text-decoration:underline}
.pearl-account-trigger:focus-visible,.pearl-account-popover button:focus-visible,.pearl-account-popover a:focus-visible{outline:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--accent,#527f71) 34%,transparent)}.pearl-account-popover button:disabled{opacity:.5;cursor:default}.pearl-account-spin{animation:pearl-account-spin 1s linear infinite}
@keyframes pearl-account-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:translateY(0)}}@keyframes pearl-account-spin{to{transform:rotate(360deg)}}
.pearl-account-wallet>span{min-width:0;overflow:hidden;text-overflow:ellipsis}.pearl-account-trigger{max-width:min(230px,62vw)}
@media(max-width:370px){.pearl-account-wallet,.pearl-account-subscription-count{padding-inline:6px;gap:4px}.pearl-account-trigger{font-size:.625rem}}
@media(prefers-reduced-motion:reduce){.pearl-account-popover,.pearl-account-spin{animation:none}}
</style>
