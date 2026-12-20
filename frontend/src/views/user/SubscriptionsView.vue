<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.mySubscriptions')">
      <template #actions>
        <button type="button" class="btn btn-secondary" @click="router.push('/keys')">
          <Icon name="key" size="sm" />
          {{ isZh ? '去绑定 Key' : 'Manage Keys' }}
        </button>
        <button class="btn btn-secondary" :disabled="loading" @click="loadSubscriptions"><Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" />{{ t('common.refresh') }}</button>
      </template>
      <section v-if="passRedeemItems.length" ref="pointsPassSectionRef" class="pearl-account-surface mb-5 p-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-semibold text-gray-900 dark:text-white">{{ isZh ? '积分专属畅享通道（仅限积分兑换）' : 'Points-Only Exclusive Passes' }}</h2>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {{ isZh ? `当前可用积分：${redeemCatalog?.balance ?? 0} 分 · 今日剩余兑换 ${redeemCatalog?.redeemRemainingToday ?? 0}/${redeemCatalog?.redeemDailyLimit ?? 0} 次 · 兑换后可叠加续时并在创建 API Key 时选用` : `Available: ${redeemCatalog?.balance ?? 0} pts · ${redeemCatalog?.redeemRemainingToday ?? 0} left today` }}
            </p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" @click="router.push('/keys')">{{ isZh ? '去绑定 API Key' : 'Manage API Keys' }}</button>
        </div>
        <div class="grid gap-3 md:grid-cols-2">
          <div v-for="item in passRedeemItems" :key="item.id" class="flex items-center justify-between gap-3 rounded-xl border border-gray-200/80 bg-white/60 p-3.5 dark:border-dark-700 dark:bg-dark-800/50">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <strong class="text-sm text-gray-900 dark:text-white">{{ item.label }}</strong>
                <span class="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">+{{ item.duration_hours || 0 }}{{ isZh ? '小时' : 'h' }} · {{ item.group_name || `#${item.group_id}` }}</span>
              </div>
              <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">{{ item.detail || (isZh ? '有效期内免余额畅用' : 'Zero wallet charge while active') }}</p>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm shrink-0"
              :title="passRedeemButtonTitle(item)"
              :disabled="redeemBusyId !== '' || Boolean(passRedeemDisabledReason(item))"
              @click="handleRedeemPass(item.id)"
            >
              {{ redeemBusyId === item.id ? (isZh ? '兑换中…' : 'Redeeming…') : passRedeemDisabledReason(item) || `${item.cost_points} ${isZh ? '积分兑换' : 'pts'}` }}
            </button>
          </div>
        </div>
      </section>
      <div v-if="loadError" class="pearl-account-error-state" role="alert"><span>{{ t('userSubscriptions.failedToLoad') }}</span><button class="btn btn-secondary" :disabled="loading" @click="loadSubscriptions">{{ t('common.tryAgain') }}</button></div>
      <div v-if="loading && !subscriptions.length" class="flex justify-center py-12" role="status"><span class="h-7 w-7 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" /><span class="sr-only">{{ t('common.loading') }}</span></div>
      <div v-else-if="!subscriptions.length && !loadError" class="pearl-account-surface pearl-empty-cta">
        <Icon name="creditCard" size="xl" class="text-[var(--muted)] opacity-70" />
        <h2 class="text-base font-semibold text-[var(--text)]">{{ t('userSubscriptions.noActiveSubscriptions') }}</h2>
        <p class="max-w-md text-xs leading-relaxed text-[var(--muted)]">
          {{
            isZh
              ? '开通后，请将订阅分组绑定至 API 密钥。'
              : 'Link the subscription group to an API key after activation.'
          }}
        </p>
        <div class="pearl-empty-cta-actions">
          <button
            type="button"
            class="btn btn-primary btn-sm"
            @click="router.push({ path: '/purchase', query: { tab: 'subscription' } })"
          >
            {{ isZh ? '选购订阅套餐' : 'Browse Plans' }}
            <Icon name="arrowRight" size="sm" />
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="router.push('/redeem')"
          >
            {{ isZh ? '使用卡密兑换' : 'Redeem Code' }}
          </button>
        </div>
      </div>
      <template v-else>
        <section class="pearl-subscriptions-summary">
          <div class="pearl-subscriptions-summary-stats">
            <div class="pearl-subscriptions-stat">
              <span>{{ isZh ? '全部订阅' : 'Total plans' }}</span>
              <strong>{{ subscriptions.length }}</strong>
            </div>
            <div class="pearl-subscriptions-stat">
              <span>{{ t('userSubscriptions.status.active') }}</span>
              <strong class="is-active">{{ activeCount }}</strong>
            </div>
            <div class="pearl-subscriptions-stat">
              <span>{{ t('userSubscriptions.unlimited') }}</span>
              <strong>{{ unlimitedCount }}</strong>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            @click="router.push({ path: '/purchase', query: { tab: 'subscription' } })"
          >
            {{ isZh ? '选购更多订阅' : 'Browse Plans' }}
            <Icon name="arrowRight" size="sm" />
          </button>
        </section>

        <div class="pearl-subscriptions-list">
          <article v-for="subscription in subscriptions" :key="subscription.id" class="pearl-subscription-card">
            <header class="pearl-subscription-head">
              <div class="pearl-subscription-identity">
                <div class="pearl-subscription-title">
                  <i :class="platformAccentDotClass(subscription.group?.platform || '')" />
                  <h2>{{ subscription.group?.name || `Group #${subscription.group_id}` }}</h2>
                </div>
                <div class="pearl-subscription-meta">
                  <span :class="['rounded-md border px-2 py-0.5 text-[11px]', platformBadgeClass(subscription.group?.platform || '')]">{{ platformLabel(subscription.group?.platform || '') }}</span>
                  <span class="pearl-subscription-rate">{{ t('payment.planCard.rate') }} ×{{ subscription.group?.rate_multiplier ?? 1 }}</span>
                </div>
                <p v-if="subscription.group?.description" class="pearl-subscription-description">{{ subscription.group.description }}</p>
                <span v-if="subscriptionHasPeakRate(subscription)" class="text-xs text-amber-700 dark:text-amber-300">{{ t('payment.planCard.peakRate') }}: {{ subscriptionPeakRateLabel(subscription) }}</span>
              </div>
              <span :class="['badge shrink-0', subscription.status === 'active' ? 'badge-success' : subscription.status === 'expired' ? 'badge-gray' : 'badge-danger']">{{ t(`userSubscriptions.status.${subscription.status}`) }}</span>
            </header>

            <div class="pearl-subscription-main">
              <div class="pearl-subscription-quotas">
                <PearlSubscriptionQuota v-if="subscription.group?.daily_limit_usd" :label="t('userSubscriptions.daily')" :used="subscription.daily_usage_usd" :limit="subscription.group.daily_limit_usd" :reset="subscription.daily_window_start ? formatDailyUsageWindow(subscription) : undefined" />
                <PearlSubscriptionQuota v-if="subscription.group?.weekly_limit_usd" :label="t('userSubscriptions.weekly')" :used="subscription.weekly_usage_usd" :limit="subscription.group.weekly_limit_usd" :reset="subscription.weekly_window_start ? t('userSubscriptions.resetIn', { time: formatResetTime(subscription.weekly_window_start, 168) }) : undefined" />
                <PearlSubscriptionQuota v-if="subscription.group?.monthly_limit_usd" :label="t('userSubscriptions.monthly')" :used="subscription.monthly_usage_usd" :limit="subscription.group.monthly_limit_usd" :reset="subscription.monthly_window_start ? t('userSubscriptions.resetIn', { time: formatResetTime(subscription.monthly_window_start, 720) }) : undefined" />
                <div v-if="!subscription.group" class="pearl-subscription-unlimited"><span>{{ t('common.noData') }}</span></div>
                <div v-else-if="!subscription.group.daily_limit_usd && !subscription.group.weekly_limit_usd && !subscription.group.monthly_limit_usd" class="pearl-subscription-unlimited">
                  <strong>∞</strong>
                  <div>
                    <span>{{ t('userSubscriptions.unlimited') }}</span>
                    <p>{{ isZh ? '不限日 / 周 / 月额度，按套餐有效期畅用' : 'No daily, weekly, or monthly cap during active term' }}</p>
                  </div>
                </div>
              </div>
            </div>

            <footer class="pearl-subscription-footer">
              <div class="pearl-subscription-expiry">
                <span>{{ t('userSubscriptions.expires') }}</span>
                <strong v-if="subscription.expires_at" :class="getExpirationClass(subscription.expires_at)">{{ formatExpirationDate(subscription.expires_at) }}</strong>
                <strong v-else>{{ t('userSubscriptions.noExpiration') }}</strong>
              </div>
              <button v-if="subscription.status === 'active' && pointsPassGroupIds.has(subscription.group_id)" class="btn btn-secondary" @click="scrollToPointsPass">{{ isZh ? '积分续时' : 'Extend with Points' }}<Icon name="arrowRight" size="sm" /></button>
              <button v-else-if="subscription.status === 'active'" class="btn btn-secondary" @click="router.push({ path: '/purchase', query: { tab: 'subscription', group: String(subscription.group_id) } })">{{ t('payment.renewNow') }}<Icon name="arrowRight" size="sm" /></button>
            </footer>
          </article>
        </div>
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import subscriptionsAPI from '@/api/subscriptions'
import { getPointsRedeemCatalog, redeemPointsItem, type PointsRedeemCatalog, type PointsRedeemItem } from '@/api/points'
import type { UserSubscription } from '@/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import PearlSubscriptionQuota from '@/ui/pearl/components/account/PearlSubscriptionQuota.vue'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTimeToMinute } from '@/utils/format'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { platformBadgeClass, platformLabel } from '@/utils/platformColors'
import {
  getExpirationDateRelation,
  getRemainingDurationParts,
  isOneTimeDailyQuota,
  type RemainingDurationParts
} from '@/utils/subscriptionQuota'

function platformAccentDotClass(p: string): string {
  switch (p) {
    case 'anthropic': return 'bg-orange-500'
    case 'openai': return 'bg-emerald-500'
    case 'antigravity': return 'bg-purple-500'
    case 'gemini': return 'bg-blue-500'
    default: return 'bg-gray-400'
  }
}

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const subscriptionStore = useSubscriptionStore()

const subscriptions = ref<UserSubscription[]>([])
const loading = ref(true)
const loadError = ref(false)
const redeemCatalog = ref<PointsRedeemCatalog | null>(null)
const redeemBusyId = ref('')
const pointsPassSectionRef = ref<HTMLElement | null>(null)
const passRedeemItems = computed(() =>
  redeemCatalog.value?.redeemEnabled
    ? (redeemCatalog.value.items || []).filter((i) => i.kind === 'subscription_pass' && Number(i.group_id) > 0)
    : [],
)
const pointsPassGroupIds = computed(() => new Set(passRedeemItems.value.map((i) => Number(i.group_id))))
const activeCount = computed(() => subscriptions.value.filter(s => s.status === 'active').length)
const unlimitedCount = computed(() => subscriptions.value.filter(s => s.group && !s.group.daily_limit_usd && !s.group.weekly_limit_usd && !s.group.monthly_limit_usd).length)

function subscriptionHasPeakRate(subscription: UserSubscription): boolean {
  return hasPeakRate(subscription.group)
}

function subscriptionPeakRateLabel(subscription: UserSubscription): string {
  return formatPeakRateWindow(subscription.group, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
}

async function loadSubscriptions() {
  try {
    loading.value = true
    loadError.value = false
    const [subs, catalog] = await Promise.all([
      subscriptionsAPI.getMySubscriptions(),
      getPointsRedeemCatalog().catch(() => null),
    ])
    subscriptions.value = subs
    redeemCatalog.value = catalog
  } catch (error) {
    loadError.value = true
    console.error('Failed to load subscriptions:', error)
    appStore.showError(t('userSubscriptions.failedToLoad'))
  } finally {
    loading.value = false
  }
}

function passRedeemDisabledReason(item: PointsRedeemItem): string {
  if (!redeemCatalog.value?.redeemAvailable) return isZh.value ? '暂不可兑换' : 'Temporarily unavailable'
  if ((redeemCatalog.value.redeemRemainingToday ?? 0) <= 0) return isZh.value ? '今日次数已用完' : 'Daily limit reached'
  if ((redeemCatalog.value.balance ?? 0) < item.cost_points) return isZh.value ? '积分不足' : 'Insufficient points'
  return ''
}

function passRedeemButtonTitle(item: PointsRedeemItem): string | undefined {
  const reason = passRedeemDisabledReason(item)
  if (!reason) return undefined
  if ((redeemCatalog.value?.balance ?? 0) < item.cost_points) {
    return isZh.value
      ? `需要 ${item.cost_points} 积分，当前可用 ${redeemCatalog.value?.balance ?? 0} 积分`
      : `Requires ${item.cost_points} pts (available: ${redeemCatalog.value?.balance ?? 0})`
  }
  return reason
}

async function handleRedeemPass(itemId: string) {
  if (redeemBusyId.value) return
  redeemBusyId.value = itemId
  try {
    const res = await redeemPointsItem(itemId)
    appStore.showSuccess(
      isZh.value
        ? `兑换成功！已开通「${res.groupName || ''}」+${res.durationHours || 0} 小时`
        : `Redeemed ${res.groupName || ''} +${res.durationHours || 0}h`,
    )
    void authStore.refreshUser().catch(() => {})
    void subscriptionStore.fetchActiveSubscriptions(true).catch(() => {})
    await loadSubscriptions()
  } catch (err) {
    appStore.showError((err as { message?: string })?.message || t('common.error'))
  } finally {
    redeemBusyId.value = ''
  }
}

function scrollToPointsPass() {
  pointsPassSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function formatExpirationDate(expiresAt: string): string {
  const now = new Date()
  const expires = new Date(expiresAt)
  const diff = expires.getTime() - now.getTime()
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24))
  const relation = getExpirationDateRelation(expires, now)

  if (relation === null) return ''

  if (relation === 'expired') {
    return t('userSubscriptions.status.expired')
  }

  const dateStr = formatDateTimeToMinute(expires)

  if (relation === 'today') {
    return `${dateStr} (${t('common.today')})`
  }
  if (relation === 'tomorrow') {
    return `${dateStr} (${t('common.tomorrow')})`
  }

  return t('userSubscriptions.daysRemaining', { days }) + ` (${dateStr})`
}

function getExpirationClass(expiresAt: string): string {
  const now = new Date()
  const expires = new Date(expiresAt)
  const diff = expires.getTime() - now.getTime()
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24))

  if (diff <= 0) return 'text-red-600 dark:text-red-400 font-medium'
  if (days <= 3) return 'text-red-600 dark:text-red-400'
  if (days <= 7) return 'text-orange-600 dark:text-orange-400'
  return 'text-gray-700 dark:text-gray-300'
}

function formatDurationParts(parts: RemainingDurationParts): string {
  if (parts.days > 0) {
    return `${parts.days}d ${parts.hours}h`
  }

  if (parts.hours > 0) {
    return `${parts.hours}h ${parts.minutes}m`
  }

  return `${parts.minutes}m`
}

function formatDailyUsageWindow(subscription: UserSubscription): string {
  if (isOneTimeDailyQuota(subscription) && subscription.expires_at) {
    const parts = getRemainingDurationParts(subscription.expires_at)
    if (!parts) return t('userSubscriptions.windowNotActive')
    return t('userSubscriptions.quotaEndsIn', { time: formatDurationParts(parts) })
  }

  return t('userSubscriptions.resetIn', {
    time: formatResetTime(subscription.daily_window_start, 24)
  })
}

function formatResetTime(windowStart: string | null, windowHours: number): string {
  if (!windowStart) return t('userSubscriptions.windowNotActive')

  const start = new Date(windowStart)
  const end = new Date(start.getTime() + windowHours * 60 * 60 * 1000)
  const parts = getRemainingDurationParts(end)

  return parts ? formatDurationParts(parts) : t('userSubscriptions.windowNotActive')
}

onMounted(() => {
  loadSubscriptions()
})
</script>
