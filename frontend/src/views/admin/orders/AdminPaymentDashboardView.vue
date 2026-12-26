<template>
  <AppLayout>
    <PearlAccountPage class="pearl-finance-page" :title="t('nav.paymentDashboard')">
      <template #actions>
        <div class="pearl-finance-range">
          <RouterLink to="/admin/orders" class="btn btn-secondary btn-sm">{{ t('nav.orderManagement') }}</RouterLink>
          <RouterLink to="/admin/orders/plans" class="btn btn-secondary btn-sm">{{ t('nav.paymentPlans') }}</RouterLink>
          <div class="pearl-finance-periods">
            <button v-for="d in DAYS_OPTIONS" :key="d" type="button" :aria-pressed="days === d" :disabled="loading" @click="days = d">{{ d }}{{ t('payment.admin.daySuffix') }}</button>
          </div>
          <button @click="loadDashboard" :disabled="loading" class="btn btn-secondary" :title="t('common.refresh')"><Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" /></button>
        </div>
      </template>

      <div v-if="loadError" role="alert" class="pearl-account-error-state"><span>{{ loadError }}</span><button class="btn btn-secondary" :disabled="loading" @click="loadDashboard">{{ t('common.tryAgain') }}</button></div>
      <div v-if="loading && !stats" class="pearl-finance-skeleton" :aria-label="t('common.loading')" aria-busy="true"><LoadingSpinner /></div>
      <template v-if="stats">
        <div class="pearl-finance-summary" :aria-busy="loading">
          <section class="pearl-finance-today">
            <span>{{ t('payment.admin.todayRevenue') }}</span>
            <div><strong v-for="[currency, amount] in sortedAmounts(stats.today_amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><strong v-if="!Object.keys(stats.today_amount).length">—</strong></div>
            <p>{{ stats.today_count }} {{ t('payment.admin.orders') }}</p>
          </section>
          <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
            <dl class="pearl-finance-support pearl-finance-card-inner">
              <div><dt>{{ t('payment.admin.totalRevenue') }}</dt><dd><strong v-for="[currency, amount] in sortedAmounts(stats.total_amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><strong v-if="!Object.keys(stats.total_amount).length">—</strong><small>{{ stats.total_count }} {{ t('payment.admin.orders') }}</small></dd></div>
              <div><dt>{{ t('payment.admin.avgAmount') }}</dt><dd><strong v-for="[currency, amount] in sortedAmounts(stats.avg_amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><strong v-if="!Object.keys(stats.avg_amount).length">—</strong></dd></div>
            </dl>
          </UiCraftCard>
          <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
            <section class="pearl-finance-pie-card pearl-finance-card-inner">
              <header class="pearl-finance-pie-head">
                <h2>{{ t('payment.admin.paymentDistribution') }}</h2>
              </header>
              <div v-if="!paymentRingSlices.length" class="pearl-finance-empty" style="min-height: 92px; padding: 8px;">{{ t('payment.admin.noData') }}</div>
              <div v-else class="pearl-finance-ring-stage" :aria-label="t('payment.admin.paymentDistribution')">
                <UiKineticRing
                  :slices="paymentRingSlices"
                  :center-label="t('payment.admin.orders')"
                  :center-value="String(totalMethodOrders)"
                  :center-sub="topMethodShareLabel"
                  :format-value="formatRingSliceValue"
                  feel="fluid"
                />
              </div>
            </section>
          </UiCraftCard>
        </div>
        <DailyRevenueChart class="pearl-finance-chart" :data="stats.daily_series || []" />
        <div class="pearl-finance-details">
          <UiCraftCard surface="porcelain" feel="fluid">
            <section class="pearl-finance-leaderboard-card">
              <header class="pearl-account-section-heading">
                <h2>{{ t('payment.admin.topUsers') }}</h2>
                <span v-if="stats.total_count">{{ stats.total_count }} {{ t('payment.admin.orders') }}</span>
              </header>
              <div v-if="!hasTopUsers(stats.top_users)" class="pearl-finance-empty">{{ t('payment.admin.noData') }}</div>
              <div v-else class="pearl-finance-leaderboard">
                <div v-for="[currency, users] in sortedTopUsers(stats.top_users)" :key="currency">
                  <p class="pearl-finance-currency">{{ currency }}</p>
                  <div v-for="(user, idx) in users" :key="user.user_id" class="pearl-finance-ranking-row">
                    <span>{{ String(idx + 1).padStart(2, '0') }}</span>
                    <p>{{ user.email }}</p>
                    <div class="pearl-finance-ranking-bar" aria-hidden="true">
                      <i :style="{ width: `${topUserBarWidth(users, user.amount)}%` }" />
                    </div>
                    <strong>{{ formatMoney(currency, user.amount) }}</strong>
                  </div>
                </div>
              </div>
            </section>
          </UiCraftCard>
        </div>
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiKineticRing } from '@ai-design-system/ui/charts'
import { UiCraftCard } from '@ai-design-system/ui/kinetic'
import { useAppStore } from '@/stores/app'
import { adminPaymentAPI } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import type { CurrencyAmounts, DashboardStats, TopUserPaymentStats } from '@/types/payment'
import AppLayout from '@/components/layout/AppLayout.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Icon from '@/components/icons/Icon.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import '@/ui/pearl/components/account/admin-pages.css'
import DailyRevenueChart from '@/components/admin/payment/DailyRevenueChart.vue'

const { t } = useI18n()
const appStore = useAppStore()

const DAYS_OPTIONS = [7, 30, 90] as const
const days = ref<number>(30)
const loading = ref(false)
const loadError = ref('')
const stats = ref<DashboardStats | null>(null)

type PaymentTone = 'accent' | 'success' | 'blue' | 'teal' | 'amber' | 'rose'

function methodTone(type: string, idx: number): PaymentTone {
  const map: Record<string, PaymentTone> = {
    alipay: 'accent',
    wxpay: 'success',
    alipay_direct: 'blue',
    wxpay_direct: 'teal',
    stripe: 'rose',
    airwallex: 'amber',
    usdt: 'teal',
  }
  const fallback: PaymentTone[] = ['accent', 'success', 'blue', 'amber', 'rose', 'teal']
  return map[type] || fallback[idx % fallback.length]
}

const totalMethodOrders = computed(() =>
  (stats.value?.payment_methods ?? []).reduce((sum, m) => sum + (m.count || 0), 0)
)

const paymentRingMeta = computed(() => {
  const list = stats.value?.payment_methods ?? []
  if (!list.length) return { slices: [], topShare: '', hasAmount: false }
  const totals = list.map((m) => Object.values(m.amount || {}).reduce((s, v) => s + Number(v || 0), 0))
  const grandAmount = totals.reduce((s, v) => s + v, 0)
  const grandCount = list.reduce((s, m) => s + (m.count || 0), 0)
  const hasAmount = grandAmount > 0
  const slices = list
    .map((m, idx) => {
      const value = hasAmount ? totals[idx] : (m.count || 0)
      const pairs = sortedAmounts(m.amount || {})
      const formattedValue = pairs.length ? pairs.map(([cur, amt]) => formatMoney(cur, amt)).join(' / ') : String(m.count || 0)
      return {
        id: m.type,
        label: t('payment.methods.' + m.type, m.type),
        value,
        formattedValue,
        tone: methodTone(m.type, idx),
      }
    })
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
  const denom = hasAmount ? grandAmount : grandCount
  const topShare = slices.length && denom > 0 ? `${((slices[0].value / denom) * 100).toFixed(1)}%` : ''
  return { slices, topShare, hasAmount }
})

const paymentRingSlices = computed(() => paymentRingMeta.value.slices)
const topMethodShareLabel = computed(() => paymentRingMeta.value.topShare)

function formatRingSliceValue(val: number): string {
  if (!paymentRingMeta.value.hasAmount) return String(Math.round(val))
  const firstCur = sortedAmounts(stats.value?.total_amount || {})[0]?.[0] || 'CNY'
  const sym = firstCur === 'CNY' ? '¥' : firstCur === 'USD' ? '$' : `${firstCur} `
  return val >= 1000 ? `${sym}${(val / 1000).toFixed(1)}K` : `${sym}${val.toFixed(2)}`
}

function topUserBarWidth(users: TopUserPaymentStats[], amount: number): number {
  const max = users.reduce((m, u) => Math.max(m, u.amount || 0), 0)
  if (max <= 0) return 0
  return Math.max(6, Math.round(((amount || 0) / max) * 100))
}

function sortedAmounts(amounts: CurrencyAmounts): [string, number][] {
  return Object.entries(amounts).sort(([left], [right]) => left.localeCompare(right))
}

function sortedTopUsers(usersByCurrency: Record<string, TopUserPaymentStats[]>): [string, TopUserPaymentStats[]][] {
  return Object.entries(usersByCurrency).sort(([left], [right]) => left.localeCompare(right))
}

function hasTopUsers(usersByCurrency: Record<string, TopUserPaymentStats[]>): boolean {
  return Object.values(usersByCurrency).some(users => users.length > 0)
}

function formatMoney(currency: string, amount: number): string {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount)
}

async function loadDashboard() {
  loading.value = true
  loadError.value = ''
  try {
    const res = await adminPaymentAPI.getDashboard(days.value)
    stats.value = res.data
  } catch (err: unknown) {
    loadError.value = extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))
    appStore.showError(loadError.value)
  } finally {
    loading.value = false
  }
}

watch(days, () => loadDashboard())
onMounted(() => loadDashboard())
</script>

<style scoped>
.pearl-finance-card-inner {
  height: 100%;
  border: 0;
  background: transparent;
  box-shadow: none;
}
.pearl-finance-leaderboard-card {
  min-width: 0;
}
.pearl-finance-ring-stage {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}
.pearl-finance-ring-stage :deep(.ui-kring) {
  width: 100%;
  flex-wrap: nowrap;
  gap: 12px;
  align-items: center;
}
.pearl-finance-ring-stage :deep(.ui-kring-visual) {
  width: 124px;
  height: 124px;
  flex: none;
}
.pearl-finance-ring-stage :deep(.ui-kring-center) {
  padding: 20px;
}
.pearl-finance-ring-stage :deep(.ui-kring-center-val) {
  font-size: 0.95rem;
}
.pearl-finance-ring-stage :deep(.ui-kring-legend) {
  flex: 1;
  min-width: 0;
  max-width: 240px;
}
.pearl-finance-ring-stage :deep(.ui-kring-row) {
  padding: 4px 6px;
  font-size: 11.5px;
}
@media (max-width: 560px) {
  .pearl-finance-ring-stage :deep(.ui-kring) {
    flex-wrap: wrap;
    justify-content: center;
  }
}
</style>
