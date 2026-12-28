<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteOverview')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-5">
      <!-- Self-Operated Channel Overview Card -->
      <section class="pearl-account-surface p-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div>
            <h2 class="text-base font-semibold text-[var(--text)]">
              {{ t('subsite.workspace.selfOperated.overviewTitle') }}
            </h2>
            <p class="mt-0.5 text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.selfOperated.overviewDesc') }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <span
              class="badge px-2.5 py-0.5 text-xs font-medium"
              :class="selfOperatedOverview?.self_operated_enabled ? 'badge-success' : 'badge-warning'"
            >
              {{
                selfOperatedOverview?.self_operated_enabled
                  ? t('subsite.workspace.selfOperated.enabledBadge')
                  : t('subsite.workspace.selfOperated.disabledBadge')
              }}
            </span>
            <RouterLink
              :to="selfOperatedOverview?.self_operated_enabled ? '/subsite-admin/channels?tab=selfGroups' : '/subsite-admin/channels'"
              class="btn btn-primary px-3 py-1.5 text-xs"
            >
              {{ t('subsite.workspace.selfOperated.manageChannelsBtn') }}
            </RouterLink>
          </div>
        </div>

        <div
          v-if="selfOperatedOverview && !selfOperatedOverview.self_operated_enabled"
          class="pearl-callout pearl-callout--warning mt-4 p-3 text-xs"
        >
          {{ t('subsite.workspace.selfOperated.disabledNotice') }}
        </div>

        <div
          v-if="selfOperatedOverview && selfOperatedOverview.total_available_for_fee <= 1"
          class="pearl-callout pearl-callout--danger mt-4 p-3 text-xs"
        >
          {{
            t('subsite.workspace.selfOperated.lowFeeReserveNotice', {
              total: formatCurrency(selfOperatedOverview.total_available_for_fee),
            })
          }}
        </div>

        <dl v-if="selfOperatedOverview" class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
            <dt class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.accountQuota') }}</dt>
            <dd class="mt-1 font-mono text-base font-semibold text-[var(--text)]">
              {{ selfOperatedOverview.used_accounts }} / {{ selfOperatedOverview.max_accounts }}
            </dd>
          </div>
          <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
            <dt class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.groupQuota') }}</dt>
            <dd class="mt-1 font-mono text-base font-semibold text-[var(--text)]">
              {{ selfOperatedOverview.used_groups }} / {{ selfOperatedOverview.max_groups }}
            </dd>
          </div>
          <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
            <dt class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.effectiveRates') }}</dt>
            <dd class="mt-1 font-mono text-sm font-semibold text-[var(--text)]">
              {{ formatPercent(selfOperatedOverview.effective_balance_fee_rate) }} /
              {{ formatPercent(selfOperatedOverview.effective_bonus_base_fee_rate) }}
            </dd>
            <p class="mt-0.5 text-[11px] text-[var(--muted)]">
              {{ t('subsite.workspace.selfOperated.effectiveRatesHint') }}
            </p>
          </div>
          <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
            <dt class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.feeReserveTotal') }}</dt>
            <dd class="mt-1 font-mono text-base font-semibold" style="color: var(--success);">
              {{ formatCurrency(selfOperatedOverview.total_available_for_fee) }}
            </dd>
            <p class="mt-0.5 font-mono text-[11px] text-[var(--muted)]">
              {{ formatCurrency(selfOperatedOverview.available_commission) }} +
              {{ formatCurrency(selfOperatedOverview.owner_balance) }}
            </p>
          </div>
        </dl>

        <!-- Cached Per-Upstream Balances -->
        <div
          v-if="selfOperatedOverview?.upstream_balance"
          class="mt-4 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs font-semibold text-[var(--text)]">
                {{ t('subsite.workspace.selfOperated.upstreamBalanceTitle') }}
              </span>
              <span
                v-for="item in selfOperatedOverview.upstream_balance.currencies"
                :key="item.currency"
                class="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--text)]"
              >
                {{ formatUpstreamAmount(item.currency, item.total) }}
              </span>
              <span
                v-if="selfOperatedOverview.upstream_balance.stale > 0"
                class="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                style="background: var(--warning-soft); color: var(--warning);"
              >
                {{ t('subsite.workspace.selfOperated.upstreamBalanceStale', { count: selfOperatedOverview.upstream_balance.stale }) }}
              </span>
              <span
                v-if="selfOperatedOverview.upstream_balance.probe_failed > 0"
                class="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                style="background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger);"
              >
                {{ t('subsite.workspace.selfOperated.upstreamBalanceFailed', { count: selfOperatedOverview.upstream_balance.probe_failed }) }}
              </span>
            </div>
            <RouterLink
              to="/subsite-admin/channels?tab=selfAccounts"
              class="text-xs font-medium"
              style="color: var(--accent);"
            >
              {{ t('subsite.workspace.selfOperated.upstreamBalanceManageLink') }}
            </RouterLink>
          </div>

          <div
            v-if="selfOperatedOverview.upstream_balance.upstreams?.length"
            class="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            <div
              v-for="u in selfOperatedOverview.upstream_balance.upstreams"
              :key="`${u.upstream_host}-${u.currency}`"
              class="flex items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs"
            >
              <div class="min-w-0">
                <div class="truncate font-mono text-[var(--text)]" :title="u.upstream_host || t('subsite.workspace.selfOperated.upstreamDefaultHost')">
                  {{ u.upstream_host || t('subsite.workspace.selfOperated.upstreamDefaultHost') }}
                </div>
                <div class="text-[11px] text-[var(--muted)]">
                  {{ t('subsite.workspace.selfOperated.upstreamBalanceAccounts', { count: u.accounts }) }}
                </div>
              </div>
              <div class="shrink-0 font-mono font-semibold tabular-nums text-[var(--text)]">
                {{ formatUpstreamAmount(u.currency, u.total) }}
              </div>
            </div>
          </div>
          <p v-else class="mt-2 text-xs text-[var(--muted)]">
            {{ t('subsite.workspace.selfOperated.upstreamBalanceEmpty') }}
          </p>
        </div>
      </section>

      <!-- Quick Access Grid -->
      <section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <RouterLink
          v-for="card in quickCards"
          :key="card.to"
          :to="card.to"
          class="pearl-account-surface block p-4 transition hover:border-[var(--accent)]"
        >
          <h3 class="text-sm font-semibold text-[var(--text)]">{{ card.title }}</h3>
          <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ card.desc }}</p>
        </RouterLink>
      </section>

      <!-- 14-Day Usage Summary -->
      <section class="pearl-account-surface p-5">
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.wallet.dailyTitle') }}</h2>
          <RouterLink to="/subsite-admin/finance" class="text-xs font-medium" style="color: var(--accent);">
            {{ t('nav.subsiteFinance') }} →
          </RouterLink>
        </div>
        <div tabindex="0" role="region" :aria-label="t('subsite.workspace.wallet.dailyTitle')" class="overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-xs">
            <thead class="text-[var(--muted)]">
              <tr>
                <th class="py-2 pr-3">{{ t('subsite.workspace.wallet.dateCol') }}</th>
                <th class="py-2 pr-3">{{ t('subsite.workspace.wallet.requestsCol') }}</th>
                <th class="py-2 pr-3">{{ t('subsite.workspace.wallet.billedCol') }}</th>
                <th class="py-2 pr-3">{{ t('subsite.workspace.wallet.spreadCol') }}</th>
                <th class="py-2">{{ t('subsite.workspace.wallet.newUsersCol') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <template v-if="usageLoading && !usageDaily.length">
                <tr v-for="n in 4" :key="n" class="animate-pulse">
                  <td class="py-2.5 pr-3"><div class="h-3.5 w-20 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                  <td class="py-2.5 pr-3"><div class="h-3.5 w-12 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                  <td class="py-2.5 pr-3"><div class="h-3.5 w-16 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                  <td class="py-2.5 pr-3"><div class="h-3.5 w-16 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                  <td class="py-2.5"><div class="h-3.5 w-10 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                </tr>
              </template>
              <tr v-else-if="!usageDaily.length">
                <td colspan="5" class="py-8 text-center">
                  <p class="text-xs text-[var(--muted)]">{{ t('subsite.common.empty') }}</p>
                  <RouterLink to="/subsite-admin/channels?tab=selfGroups" class="btn btn-secondary btn-xs mt-3">
                    {{ t('subsite.workspace.selfOperated.manageChannelsBtn') }}
                  </RouterLink>
                </td>
              </tr>
              <tr v-for="d in usageDaily" :key="d.bucket_date">
                <td class="py-2 pr-3 font-mono">{{ d.bucket_date }}</td>
                <td class="py-2 pr-3 font-mono">{{ d.requests }}</td>
                <td class="py-2 pr-3 font-mono">{{ formatCurrency(d.billed_amount) }}</td>
                <td class="py-2 pr-3 font-mono" style="color: var(--success);">{{ formatCurrency(d.spread_amount) }}</td>
                <td class="py-2 font-mono">{{ d.new_users }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI, { type SubsiteUsageDailyItem } from '@/api/subsiteAdmin'
import { formatCurrency } from '@/utils/format'

const { t } = useI18n()
const { overview, selfOperatedOverview, loadOverview } = useSubsiteWorkspace()
const usageDaily = ref<SubsiteUsageDailyItem[]>([])
const usageLoading = ref(false)

function formatPercent(rate: number): string {
  const pct = (Number(rate || 0) * 100).toFixed(2).replace(/\.?0+$/, '')
  return `${pct}%`
}

function formatUpstreamAmount(currency: string, total: number): string {
  const amount = Number(total || 0).toFixed(2)
  const code = (currency || 'USD').trim().toUpperCase()
  if (code === 'USD') return `$${amount}`
  if (code === 'CNY' || code === 'RMB') return `¥${amount}`
  return `${code} ${amount}`
}

const quickCards = computed(() => [
  {
    to: '/subsite-admin/site',
    title: t('nav.subsiteSite'),
    desc: t('subsite.workspace.overview.quickSiteDesc'),
  },
  {
    to: '/subsite-admin/channels',
    title: t('nav.subsiteChannels'),
    desc: t('subsite.workspace.overview.quickChannelsDesc'),
  },
  {
    to: '/subsite-admin/finance',
    title: t('nav.subsiteFinance'),
    desc: t('subsite.workspace.overview.quickFinanceDesc'),
  },
  {
    to: '/subsite-admin/users',
    title: t('nav.subsiteUsers'),
    desc: t('subsite.workspace.overview.quickUsersDesc'),
  },
  {
    to: '/subsite-admin/support',
    title: t('nav.subsiteSupport'),
    desc: t('subsite.workspace.overview.quickSupportDesc'),
  },
])

async function loadDailyUsage(): Promise<void> {
  if (typeof subsiteAdminAPI.getUsageSummary !== 'function') return
  usageLoading.value = true
  try {
    usageDaily.value = (await subsiteAdminAPI.getUsageSummary(14)) || []
  } catch {
    usageDaily.value = []
  } finally {
    usageLoading.value = false
  }
}

async function refreshAll(): Promise<void> {
  await loadOverview()
  if (overview.value) {
    await loadDailyUsage()
  }
}

onMounted(() => {
  void refreshAll()
})
</script>
