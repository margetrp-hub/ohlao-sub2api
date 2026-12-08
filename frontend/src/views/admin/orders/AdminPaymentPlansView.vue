<template>
  <AppLayout>
    <TablePageLayout class="pearl-admin-page" surface-kind="payment-plans">
      <template #actions><div class="pearl-admin-command-group">
        <button @click="loadPlans" :disabled="plansLoading" class="btn btn-secondary" :title="t('common.refresh')">
          <Icon name="refresh" size="md" :class="plansLoading ? 'animate-spin' : ''" />
        </button>
        <button @click="openPlanEdit(null)" class="btn btn-primary">{{ t('payment.admin.createPlan') }}</button>
      </div></template>
      <template #summary>
        <div class="pearl-kpi-strip">
          <button type="button" class="pearl-kpi-card text-left transition hover:border-[var(--accent)]" :class="saleFilter === '' ? 'is-accent' : ''" @click="saleFilter = ''">
            <span>{{ isZh ? '全部套餐' : 'Total Plans' }}</span>
            <strong>{{ plans.length }}</strong>
            <small>{{ isZh ? '点击查看全部套餐' : 'Show all plans' }}</small>
          </button>
          <button type="button" class="pearl-kpi-card is-success text-left transition hover:border-[var(--accent)]" @click="saleFilter = saleFilter === 'for_sale' ? '' : 'for_sale'">
            <span>{{ t('payment.admin.forSale') }}</span>
            <strong>{{ planSummary.forSale }}</strong>
            <small>{{ isZh ? '前台用户可直接购买' : 'Visible in checkout' }}</small>
          </button>
          <button type="button" class="pearl-kpi-card text-left transition hover:border-[var(--accent)]" @click="saleFilter = saleFilter === 'off_sale' ? '' : 'off_sale'">
            <span>{{ isZh ? '已下架' : 'Off Sale' }}</span>
            <strong>{{ planSummary.offSale }}</strong>
            <small>{{ isZh ? '暂停新购，不影响老订阅' : 'Hidden from storefront' }}</small>
          </button>
          <div class="pearl-kpi-card" :class="planSummary.missingGroup > 0 ? 'is-danger' : ''">
            <span>{{ t('payment.admin.groupMissing') }}</span>
            <strong>{{ planSummary.missingGroup }}</strong>
            <small>{{ planSummary.missingGroup > 0 ? (isZh ? '请尽快重新绑定有效分组' : 'Rebind missing group') : (isZh ? '全部分组绑定正常' : 'All groups valid') }}</small>
          </div>
        </div>
      </template>
      <template #filters>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative w-64 max-w-full">
              <Icon name="search" size="sm" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input
                v-model="planSearch"
                type="search"
                class="input w-full pl-9 text-xs"
                :placeholder="isZh ? '搜索套餐名称 / 关联分组…' : 'Search plan or group…'"
              />
            </div>
            <select v-model="saleFilter" class="input w-36 text-xs">
              <option value="">{{ t('common.all') }}</option>
              <option value="for_sale">{{ t('payment.admin.forSale') }}</option>
              <option value="off_sale">{{ isZh ? '已下架' : 'Off Sale' }}</option>
            </select>
          </div>
          <span class="text-xs text-[var(--muted)]">
            {{ isZh ? `显示 ${filteredPlans.length} / ${plans.length} 项` : `${filteredPlans.length} / ${plans.length} plans` }}
          </span>
        </div>
      </template>
      <template #table>
      <DataTable :columns="planColumns" :data="filteredPlans" :loading="plansLoading">
        <template #cell-name="{ value, row }">
          <div class="pearl-admin-plan-identity"><strong :class="getPlanNameClass(row.group_id)">{{ value }}</strong><small v-if="row.description">{{ row.description }}</small><small v-else-if="row.features?.length">{{ row.features.slice(0, 2).join(' · ') }}</small></div>
        </template>
        <template #cell-group_id="{ value }">
          <span v-if="isGroupMissing(value)" class="text-sm">
            <span class="text-gray-400">#{{ value }}</span>
            <span class="ml-1 badge badge-danger">{{ t('payment.admin.groupMissing') }}</span>
          </span>
          <GroupBadge
            v-else-if="getGroup(value)"
            :name="getGroup(value)!.name"
            :platform="getGroup(value)!.platform"
            :rate-multiplier="getGroup(value)!.rate_multiplier"
          />
          <span v-else class="text-sm text-gray-400">-</span>
        </template>
        <template #cell-price="{ value, row }">
          <div class="text-sm">
            <span class="pearl-admin-plan-price">{{ planCurrencySymbol(row.currency) }}{{ (value ?? 0).toFixed(2) }}</span>
            <span v-if="row.currency" class="ml-1 text-xs text-gray-400">{{ row.currency }}</span>
            <span v-if="row.original_price" class="ml-1 text-xs text-gray-400 line-through">{{ planCurrencySymbol(row.currency) }}{{ row.original_price.toFixed(2) }}</span>
          </div>
        </template>
        <template #cell-validity_days="{ value, row }">
          <span class="text-sm">{{ value }} {{ t('payment.admin.' + (row.validity_unit || 'days')) }}</span>
        </template>
        <template #cell-for_sale="{ value, row }">
          <button
            type="button"
            :class="[
              'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2',
              value ? 'bg-primary-500' : 'bg-gray-300 dark:bg-dark-600'
            ]"
            role="switch"
            :aria-checked="Boolean(value)"
            :aria-label="`${t('payment.admin.forSale')} · ${row.name}`"
            @click="toggleForSale(row)"
          >
            <span :class="[
              'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
              value ? 'translate-x-4' : 'translate-x-0'
            ]" />
          </button>
        </template>
        <template #cell-actions="{ row }">
          <div class="pearl-admin-plan-actions">
            <button @click="openPlanEdit(row)">
              <Icon name="edit" size="sm" />
              <span class="text-xs">{{ t('common.edit') }}</span>
            </button>
            <button @click="confirmDeletePlan(row)">
              <Icon name="trash" size="sm" />
              <span class="text-xs">{{ t('common.delete') }}</span>
            </button>
          </div>
        </template>
      </DataTable>
      </template>
    </TablePageLayout>

    <!-- Plan Edit Dialog -->
    <PlanEditDialog :show="showPlanDialog" :plan="editingPlan" :groups="groups" :payment-config="paymentConfig" @close="showPlanDialog = false" @saved="loadPlans" />

    <ConfirmDialog :show="showDeletePlanDialog" :title="t('payment.admin.deletePlan')" :message="t('payment.admin.deletePlanConfirm')" :confirm-text="t('common.delete')" danger @confirm="handleDeletePlan" @cancel="showDeletePlanDialog = false" />
  </AppLayout>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminPaymentAPI } from '@/api/admin/payment'
import type { AdminPaymentConfig } from '@/api/admin/payment'
import { extractI18nErrorMessage } from '@/utils/apiError'
import adminAPI from '@/api/admin'
import type { SubscriptionPlan } from '@/types/payment'
import type { AdminGroup } from '@/types'
import type { Column } from '@/components/common/types'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import '@/ui/pearl/components/account/admin-pages.css'
import DataTable from '@/components/common/DataTable.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import PlanEditDialog from './PlanEditDialog.vue'
import { currencySymbol } from '@/components/payment/currency'
import { platformTextClass } from '@/utils/platformColors'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()

function planCurrencySymbol(currency?: string): string {
  return currencySymbol(currency || 'USD')
}

// ==================== Groups ====================

const groups = ref<AdminGroup[]>([])
const paymentConfig = ref<AdminPaymentConfig | null>(null)

async function loadGroups() {
  try {
    groups.value = await adminAPI.groups.getAll()
  } catch { /* ignore */ }
}

async function loadPaymentConfig() {
  try {
    const res = await adminPaymentAPI.getConfig()
    paymentConfig.value = res.data
  } catch { /* preview only */ }
}

function getGroup(id: number): AdminGroup | undefined {
  return groups.value.find(g => g.id === id)
}

function isGroupMissing(id: number): boolean {
  return id > 0 && !groups.value.find(g => g.id === id)
}

function getPlanNameClass(groupId: number): string {
  const group = getGroup(groupId)
  return group ? platformTextClass(group.platform) : 'text-gray-900 dark:text-white'
}


// ==================== Plans ====================

const plansLoading = ref(false)
const plans = ref<SubscriptionPlan[]>([])
const planSearch = ref('')
const saleFilter = ref<'' | 'for_sale' | 'off_sale'>('')
const filteredPlans = computed(() => {
  const q = planSearch.value.trim().toLowerCase()
  return plans.value.filter((p) => {
    if (saleFilter.value === 'for_sale' && !p.for_sale) return false
    if (saleFilter.value === 'off_sale' && p.for_sale) return false
    if (!q) return true
    const g = getGroup(p.group_id)
    return p.name.toLowerCase().includes(q)
      || String(p.description || '').toLowerCase().includes(q)
      || String(g?.name || '').toLowerCase().includes(q)
  })
})
const planSummary = computed(() => {
  let forSale = 0
  let missingGroup = 0
  for (const p of plans.value) {
    if (p.for_sale) forSale += 1
    if (isGroupMissing(p.group_id)) missingGroup += 1
  }
  return { forSale, offSale: plans.value.length - forSale, missingGroup }
})
const showPlanDialog = ref(false)
const showDeletePlanDialog = ref(false)
const editingPlan = ref<SubscriptionPlan | null>(null)
const deletingPlanId = ref<number | null>(null)

const planColumns = computed((): Column[] => [
  { key: 'id', label: 'ID' },
  { key: 'name', label: t('payment.admin.planName') },
  { key: 'group_id', label: t('payment.admin.group') },
  { key: 'price', label: t('payment.admin.price') },
  { key: 'validity_days', label: t('payment.admin.validity') },
  { key: 'for_sale', label: t('payment.admin.forSale') },
  { key: 'sort_order', label: t('payment.admin.sortOrder') },
  { key: 'actions', label: t('common.actions') },
])

async function loadPlans() {
  plansLoading.value = true
  try {
    const res = await adminPaymentAPI.getPlans()
    // Backend returns features as newline-separated string; parse to array
    plans.value = (res.data || []).map((p: Omit<SubscriptionPlan, 'features'> & { features: string | string[] }) => ({
      ...p,
      features: typeof p.features === 'string'
        ? p.features.split('\n').map((f: string) => f.trim()).filter(Boolean)
        : (p.features || []),
    }))
  }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
  finally { plansLoading.value = false }
}

function openPlanEdit(plan: SubscriptionPlan | null) {
  editingPlan.value = plan
  showPlanDialog.value = true
}


/** Quick toggle for_sale from the list */
async function toggleForSale(plan: SubscriptionPlan) {
  try {
    await adminPaymentAPI.updatePlan(plan.id, { for_sale: !plan.for_sale })
    plan.for_sale = !plan.for_sale
  } catch (err: unknown) {
    appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error')))
  }
}

function confirmDeletePlan(plan: SubscriptionPlan) { deletingPlanId.value = plan.id; showDeletePlanDialog.value = true }
async function handleDeletePlan() {
  if (!deletingPlanId.value) return
  try { await adminPaymentAPI.deletePlan(deletingPlanId.value); appStore.showSuccess(t('common.deleted')); showDeletePlanDialog.value = false; loadPlans() }
  catch (err: unknown) { appStore.showError(extractI18nErrorMessage(err, t, 'payment.errors', t('common.error'))) }
}

// ==================== Lifecycle ====================

onMounted(() => {
  loadGroups()
  loadPaymentConfig()
  loadPlans()
})
</script>
