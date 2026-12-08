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
          <section class="pearl-finance-pie-card">
            <header class="pearl-finance-pie-head">
              <h2>{{ t('payment.admin.paymentDistribution') }}</h2>
            </header>
            <div v-if="!paymentPieSlices.length" class="pearl-finance-empty" style="min-height: 92px; padding: 8px;">{{ t('payment.admin.noData') }}</div>
            <div v-else class="pearl-finance-pie-body">
              <div class="pearl-finance-donut" :aria-label="t('payment.admin.paymentDistribution')">
                <svg viewBox="0 0 100 100" aria-hidden="true">
                  <circle cx="50" cy="50" r="38" fill="none" stroke="var(--surface-soft)" stroke-width="14" />
                  <circle
                    v-for="slice in paymentPieSlices"
                    :key="slice.type"
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    :stroke="slice.hex"
                    stroke-width="14"
                    :stroke-dasharray="`${slice.dash} ${PIE_CIRCUMFERENCE}`"
                    :stroke-dashoffset="-slice.offset"
                  />
                </svg>
                <div class="pearl-finance-donut-center">
                  <strong>{{ totalMethodOrders }}</strong>
                  <span>{{ t('payment.admin.orders') }}</span>
                </div>
              </div>
              <div class="pearl-finance-pie-legend">
                <div v-for="slice in paymentPieSlices" :key="slice.type" class="pearl-finance-pie-item">
                  <div class="pearl-finance-pie-label">
                    <i :style="{ backgroundColor: slice.hex }" aria-hidden="true" />
                    <span>{{ t('payment.methods.' + slice.type, slice.type) }}</span>
                  </div>
                  <div class="pearl-finance-pie-val">
                    <strong>{{ slice.amountLabel }}</strong>
                    <small>{{ slice.pct }}% · {{ slice.count }}</small>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
        <DailyRevenueChart class="pearl-finance-chart" :data="stats.daily_series || []" />
        <div class="pearl-finance-details">
          <section class="pearl-account-surface">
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
        </div>
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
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

const PIE_CIRCUMFERENCE = 2 * Math.PI * 38

function methodHex(type: string, idx: number): string {
  const c: Record<string, string> = {
    alipay: '#2563eb',
    wxpay: '#16a34a',
    alipay_direct: '#3b82f6',
    wxpay_direct: '#22c55e',
    stripe: '#7c3aed',
    airwallex: '#0ea5e9',
    usdt: '#14b8a6',
  }
  const fallback = ['#2563eb', '#16a34a', '#7c3aed', '#f59e0b', '#ec4899', '#64748b']
  return c[type] || fallback[idx % fallback.length]
}

const totalMethodOrders = computed(() =>
  (stats.value?.payment_methods ?? []).reduce((sum, m) => sum + (m.count || 0), 0)
)

const paymentPieSlices = computed(() => {
  const list = stats.value?.payment_methods ?? []
  if (!list.length) return []
  const totals = list.map((m) => Object.values(m.amount || {}).reduce((s, v) => s + Number(v || 0), 0))
  const grandAmount = totals.reduce((s, v) => s + v, 0)
  const grandCount = list.reduce((s, m) => s + (m.count || 0), 0)
  let acc = 0
  return list.map((m, idx) => {
    const ratio = grandAmount > 0 ? totals[idx] / grandAmount : grandCount > 0 ? (m.count || 0) / grandCount : 0
    const dash = Math.max(0, ratio * PIE_CIRCUMFERENCE)
    const offset = acc
    acc += dash
    const pairs = sortedAmounts(m.amount || {})
    const amountLabel = pairs.length ? pairs.map(([cur, amt]) => formatMoney(cur, amt)).join(' / ') : '—'
    return {
      type: m.type,
      count: m.count || 0,
      pct: Math.round(ratio * 100),
      dash,
      offset,
      hex: methodHex(m.type, idx),
      amountLabel,
    }
  })
})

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
