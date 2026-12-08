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
          <dl class="pearl-finance-support">
            <div><dt>{{ t('payment.admin.totalRevenue') }}</dt><dd><strong v-for="[currency, amount] in sortedAmounts(stats.total_amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><strong v-if="!Object.keys(stats.total_amount).length">—</strong><small>{{ stats.total_count }} {{ t('payment.admin.orders') }}</small></dd></div>
            <div><dt>{{ t('payment.admin.avgAmount') }}</dt><dd><strong v-for="[currency, amount] in sortedAmounts(stats.avg_amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><strong v-if="!Object.keys(stats.avg_amount).length">—</strong></dd></div>
          </dl>
        </div>
        <DailyRevenueChart class="pearl-finance-chart" :data="stats.daily_series || []" />
        <div class="pearl-finance-details">
          <section class="pearl-account-surface">
            <header class="pearl-account-section-heading"><h2>{{ t('payment.admin.paymentDistribution') }}</h2></header>
            <div v-if="!stats.payment_methods?.length" class="pearl-finance-empty">{{ t('payment.admin.noData') }}</div>
            <div v-else class="pearl-finance-method-list">
              <div v-for="method in stats.payment_methods" :key="method.type" class="pearl-finance-method">
                <div class="pearl-finance-method-name"><i :class="methodColor(method.type)" aria-hidden="true"></i><span>{{ t('payment.methods.' + method.type, method.type) }}</span></div>
                <div class="pearl-finance-method-value"><strong v-for="[currency, amount] in sortedAmounts(method.amount)" :key="currency">{{ formatMoney(currency, amount) }}</strong><small>{{ method.count }} {{ t('payment.admin.orders') }}</small></div>
              </div>
            </div>
          </section>
          <section class="pearl-account-surface">
            <header class="pearl-account-section-heading"><h2>{{ t('payment.admin.topUsers') }}</h2></header>
            <div v-if="!hasTopUsers(stats.top_users)" class="pearl-finance-empty">{{ t('payment.admin.noData') }}</div>
            <div v-else class="pearl-finance-leaderboard">
              <div v-for="[currency, users] in sortedTopUsers(stats.top_users)" :key="currency">
                <p class="pearl-finance-currency">{{ currency }}</p>
                <div v-for="(user, idx) in users" :key="user.user_id" class="pearl-finance-ranking-row">
                  <span>{{ String(idx + 1).padStart(2, '0') }}</span><p>{{ user.email }}</p><strong>{{ formatMoney(currency, user.amount) }}</strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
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

function methodColor(type: string): string {
  const c: Record<string, string> = {
    alipay: 'bg-blue-500', wxpay: 'bg-green-500',
    alipay_direct: 'bg-blue-400', wxpay_direct: 'bg-green-400',
    stripe: 'bg-purple-500',
  }
  return c[type] || 'bg-gray-400'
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
