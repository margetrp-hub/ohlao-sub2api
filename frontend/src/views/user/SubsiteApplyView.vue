<template>
  <AppLayout>
    <PearlAccountPage :title="t('subsite.apply.title')">
      <template #actions>
        <button class="btn btn-secondary" :disabled="loading" @click="loadStatus">
          <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
          <span>{{ t('subsite.common.refresh') }}</span>
        </button>
      </template>

      <section v-if="appStore.isSubsite" class="pearl-account-surface mx-auto max-w-xl p-8 text-center">
        <h2 class="text-lg font-semibold text-[var(--text)]">{{ t('subsite.apply.mainSiteOnlyTitle') }}</h2>
        <p class="mt-2 text-sm text-[var(--muted)]">{{ t('subsite.apply.mainSiteOnlyDesc') }}</p>
      </section>

      <div v-else-if="loading && !statusView" class="flex justify-center py-14">
        <span class="h-7 w-7 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      </div>

      <template v-else-if="statusView">
        <section v-if="statusView.owned_subsite" class="pearl-account-surface mx-auto max-w-xl p-8 text-center">
          <h2 class="text-lg font-semibold text-[var(--text)]">{{ t('subsite.apply.alreadyOwnerTitle') }}</h2>
          <p class="mt-2 text-sm text-[var(--muted)]">{{ t('subsite.apply.alreadyOwnerDesc') }}</p>
          <div class="mt-6">
            <RouterLink to="/subsite-admin" class="btn btn-primary">{{ t('subsite.apply.goWorkspace') }}</RouterLink>
          </div>
        </section>

        <div v-else class="grid gap-5 lg:grid-cols-2">
          <!-- Policy & Qualification -->
          <div class="space-y-4">
            <section class="pearl-account-surface p-5">
              <h2 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.apply.policyCardTitle') }}</h2>
              <ul class="mt-3 space-y-2 text-sm text-[var(--muted)]">
                <li>• {{ t('subsite.apply.qualCumulative', { amount: formatCurrency(statusView.config.min_total_recharged) }) }}</li>
                <li>• {{ t('subsite.apply.qualBalanceFee', { fee: formatCurrency(statusView.config.balance_fee) }) }}</li>
                <li>
                  • {{ statusView.config.auto_approve ? t('subsite.apply.autoApproveHint') : t('subsite.apply.manualReviewHint') }}
                </li>
              </ul>
            </section>

            <section class="pearl-account-surface p-5">
              <h2 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.apply.myStatusTitle') }}</h2>
              <dl class="mt-3 grid grid-cols-2 gap-3 text-sm">
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-xs text-[var(--muted)]">{{ t('subsite.apply.totalRecharged') }}</dt>
                  <dd class="mt-1 font-mono font-semibold">{{ formatCurrency(statusView.user_total_recharged) }}</dd>
                </div>
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-xs text-[var(--muted)]">{{ t('subsite.apply.currentBalance') }}</dt>
                  <dd class="mt-1 font-mono font-semibold">{{ formatCurrency(statusView.user_balance) }}</dd>
                </div>
              </dl>
              <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p class="text-xs font-medium" :class="statusView.can_apply ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
                  <template v-if="statusView.ineligible_reason === 'subsite_user'">{{ t('subsite.apply.subsiteUserBlocked') }}</template>
                  <template v-else-if="statusView.ineligible_reason === 'team_conflict'">{{ t('subsite.apply.teamConflictBlocked') }}</template>
                  <template v-else-if="!statusView.config.enabled">{{ t('subsite.apply.disabledBanner') }}</template>
                  <template v-else-if="statusView.meets_cumulative_recharge">{{ t('subsite.apply.qualMet') }}</template>
                  <template v-else-if="statusView.user_balance >= statusView.required_balance_fee">
                    {{ t('subsite.apply.qualPayFee', { fee: formatCurrency(statusView.required_balance_fee) }) }}
                  </template>
                  <template v-else>{{ t('subsite.apply.qualInsufficient', { fee: formatCurrency(statusView.required_balance_fee) }) }}</template>
                </p>
                <RouterLink
                  v-if="!statusView.can_apply && statusView.config.enabled && !statusView.ineligible_reason && !statusView.meets_cumulative_recharge && statusView.user_balance < statusView.required_balance_fee"
                  to="/purchase"
                  class="btn btn-primary btn-xs"
                >
                  {{ isZh ? '前往充值' : 'Top Up Now' }}
                </RouterLink>
              </div>
            </section>

            <section class="pearl-account-surface p-5">
              <h2 class="text-sm font-semibold text-[var(--text)]">{{ isZh ? '分站站长核心权益' : 'Subsite Owner Benefits' }}</h2>
              <div class="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs text-[var(--muted)]">
                <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                  <strong class="block text-[var(--text)]">{{ isZh ? '独立品牌与自定义域名' : 'Custom Brand & Domain' }}</strong>
                  <span class="mt-1 block">{{ isZh ? '自有 Logo、站点名称、主题外观与独立访问域名' : 'Your own logo, title, theme and custom domain' }}</span>
                </div>
                <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                  <strong class="block text-[var(--text)]">{{ isZh ? '自主渠道定价与倍率' : 'Flexible Pricing & Rates' }}</strong>
                  <span class="mt-1 block">{{ isZh ? '独立管理上架分组、VIP 倍率与差价收益结算' : 'Control group catalogs, VIP rates and revenue' }}</span>
                </div>
                <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                  <strong class="block text-[var(--text)]">{{ isZh ? '完整用户与财务工作台' : 'Full User & Finance Suite' }}</strong>
                  <span class="mt-1 block">{{ isZh ? '专属用户管理、赠金划拨、订单审计与退款闭环' : 'Manage users, bonuses, orders and refunds' }}</span>
                </div>
                <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                  <strong class="block text-[var(--text)]">{{ isZh ? '白标隔离零主站露出' : 'Strict White-Label Isolation' }}</strong>
                  <span class="mt-1 block">{{ isZh ? '全链路与主站严格隔离，保护你的客户资产' : 'Clean isolation across branding, emails and logs' }}</span>
                </div>
              </div>
            </section>

            <section v-if="statusView.latest_application" class="pearl-account-surface p-5">
              <h2 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.apply.latestAppTitle') }}</h2>
              <div class="mt-2 space-y-1 text-sm">
                <div><strong>{{ statusView.latest_application.site_name }}</strong> · {{ t(`subsite.common.${statusView.latest_application.status}`) }}</div>
                <div v-if="statusView.latest_application.review_note" class="text-xs text-[var(--muted)]">
                  {{ statusView.latest_application.review_note }}
                </div>
                <div class="text-xs text-[var(--muted)]">{{ formatDateTime(statusView.latest_application.created_at) }}</div>
              </div>
            </section>
          </div>

          <!-- Submit Form -->
          <section class="pearl-account-surface p-6">
            <h2 class="text-base font-semibold text-[var(--text)]">{{ t('subsite.apply.formTitle') }}</h2>
            <div class="mt-4 space-y-4">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.apply.siteNameLabel') }}</label>
                <input
                  v-model="form.site_name"
                  type="text"
                  class="input w-full"
                  :placeholder="t('subsite.apply.siteNamePlaceholder')"
                  :disabled="!statusView.can_apply || submitting"
                />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.apply.reasonLabel') }}</label>
                <textarea
                  v-model="form.apply_reason"
                  rows="5"
                  class="input w-full"
                  :placeholder="t('subsite.apply.reasonPlaceholder')"
                  :disabled="!statusView.can_apply || submitting"
                />
              </div>
              <button
                class="btn btn-primary w-full justify-center"
                :disabled="!statusView.can_apply || submitting || !form.site_name.trim() || !form.apply_reason.trim()"
                @click="handleSubmit"
              >
                {{
                  !statusView.meets_cumulative_recharge && statusView.required_balance_fee > 0
                    ? t('subsite.apply.submitWithFee', { fee: formatCurrency(statusView.required_balance_fee) })
                    : t('subsite.apply.submitBtn')
                }}
              </button>
            </div>
          </section>
        </div>
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import subsiteApplicationAPI, { type SubsiteApplicationStatusView } from '@/api/subsiteApplication'
import { setOwnedSubsiteAccess } from '@/composables/useSubsiteWorkspaceAccess'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatCurrency, formatDateTime } from '@/utils/format'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()
const authStore = useAuthStore()

const loading = ref(true)
const submitting = ref(false)
const statusView = ref<SubsiteApplicationStatusView | null>(null)
const form = reactive({
  site_name: '',
  apply_reason: '',
})

async function loadStatus(): Promise<void> {
  if (appStore.isSubsite) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    statusView.value = await subsiteApplicationAPI.getApplicationStatus()
    setOwnedSubsiteAccess(Boolean(statusView.value?.owned_subsite && statusView.value.owned_subsite.status !== 'closed'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite application status'))
  } finally {
    loading.value = false
  }
}

async function handleSubmit(): Promise<void> {
  if (!statusView.value || submitting.value) return
  submitting.value = true
  try {
    statusView.value = await subsiteApplicationAPI.submitApplication({
      site_name: form.site_name.trim(),
      apply_reason: form.apply_reason.trim(),
      max_fee_amount: statusView.value.required_balance_fee,
    })
    setOwnedSubsiteAccess(Boolean(statusView.value?.owned_subsite && statusView.value.owned_subsite.status !== 'closed'))
    appStore.showSuccess(t('subsite.apply.submitSuccess'))
    await authStore.refreshUser().catch(() => undefined)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to submit application'))
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void loadStatus()
})
</script>
