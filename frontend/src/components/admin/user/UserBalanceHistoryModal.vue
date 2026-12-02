<template>
  <BaseDialog :show="show" :title="t('admin.users.balanceHistoryTitle')" width="wide" :close-on-click-outside="true" @close="$emit('close')">
    <div v-if="user" class="pearl-balance-history">
      <header class="balance-history-summary">
        <div class="balance-history-person"><span class="balance-history-avatar">{{ user.email.charAt(0).toUpperCase() }}</span><div><strong>{{ user.username || user.email }}</strong><span v-if="user.username">{{ user.email }}</span><small>{{ t('admin.users.createdAt') }} · {{ formatDateTime(user.created_at) }}</small><span v-if="user.deleted_at" class="balance-history-deleted">{{ t('admin.usage.userDeletedBadge') }}</span></div></div>
        <dl><div><dt>{{ t('admin.users.currentBalance') }}</dt><dd>{{ user.balance == null ? '—' : '$' + user.balance.toFixed(2) }}</dd></div><div><dt>{{ t('admin.users.totalRecharged') }}</dt><dd>{{ totalRecharged == null ? '—' : '$' + totalRecharged.toFixed(2) }}</dd></div></dl>
        <p v-if="user.notes" class="balance-history-notes">{{ user.notes }}</p>
      </header>
      <div class="balance-history-toolbar">
        <Select v-model="typeFilter" :options="typeOptions" class="balance-history-filter" @change="loadHistory(1)" />
        <div v-if="!hideActions" class="balance-history-actions">
          <button type="button" class="btn btn-secondary" @click="emit('deposit')"><Icon name="plus" size="sm" /><span>{{ t('admin.users.deposit') }}</span></button>
          <button type="button" class="btn btn-secondary" @click="emit('withdraw')"><span aria-hidden="true">−</span><span>{{ t('admin.users.withdraw') }}</span></button>
        </div>
      </div>
      <div v-if="loading" class="balance-history-state" role="status"><svg class="h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2" opacity=".2" /><path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>{{ t('common.loading') }}</div>
      <div v-else-if="historyError" class="balance-history-state" role="alert"><span>{{ t('common.loadFailed') }}</span><button type="button" class="btn btn-secondary" @click="loadHistory(currentPage)">{{ t('common.retry') }}</button></div>
      <div v-else-if="!history.length" class="balance-history-state">{{ t('admin.users.noBalanceHistory') }}</div>
      <ol v-else class="balance-history-list">
        <li v-for="item in history" :key="item.id">
          <span class="balance-history-type" :class="getIconBg(item)"><Icon :name="getIconName(item)" size="sm" :class="getIconColor(item)" /></span>
          <div class="balance-history-description"><strong>{{ getItemTitle(item) }}</strong><p v-if="item.notes">{{ item.notes }}</p><time>{{ formatDateTime(item.used_at || item.created_at) }}</time></div>
          <div class="balance-history-value"><strong :class="getValueColor(item)">{{ formatValue(item) }}</strong><span v-if="isAdminType(item.type)">{{ t('redeem.adminAdjustment') }}</span><code v-else>{{ item.code?.slice(0, 8) || '—' }}{{ item.code ? '…' : '' }}</code></div>
        </li>
      </ol>
      <div v-if="totalPages > 1 && !historyError" class="balance-history-pagination"><button type="button" :disabled="loading || currentPage <= 1" class="btn btn-secondary" @click="loadHistory(currentPage - 1)">{{ t('pagination.previous') }}</button><span>{{ currentPage }} / {{ totalPages }}</span><button type="button" :disabled="loading || currentPage >= totalPages" class="btn btn-secondary" @click="loadHistory(currentPage + 1)">{{ t('pagination.next') }}</button></div>
    </div>
    <template v-if="returnToBalance" #footer><button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.back') }}</button></template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI, type BalanceHistoryItem } from '@/api/admin'
import { formatDateTime } from '@/utils/format'
import type { AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ show: boolean; user: AdminUser | null; hideActions?: boolean; returnToBalance?: boolean }>()
const emit = defineEmits(['close', 'deposit', 'withdraw'])
const { t } = useI18n()

const history = ref<BalanceHistoryItem[]>([])
const loading = ref(false)
const currentPage = ref(1)
const total = ref(0)
const totalRecharged = ref<number | null>(null)
const historyError = ref(false)
const pageSize = 15
const typeFilter = ref('')
let requestVersion = 0

onUnmounted(() => { requestVersion++ })

const totalPages = computed(() => Math.ceil(total.value / pageSize) || 1)

// Type filter options
const typeOptions = computed(() => [
  { value: '', label: t('admin.users.allTypes') },
  { value: 'balance', label: t('admin.users.typeBalance') },
  { value: 'affiliate_balance', label: t('admin.users.typeAffiliateBalance') },
  { value: 'admin_balance', label: t('admin.users.typeAdminBalance') },
  { value: 'concurrency', label: t('admin.users.typeConcurrency') },
  { value: 'admin_concurrency', label: t('admin.users.typeAdminConcurrency') },
  { value: 'subscription', label: t('admin.users.typeSubscription') }
])

// Keep filters while visiting a balance form; a different user starts a fresh history.
watch([() => props.show, () => props.user?.id], ([show, userId], previous) => {
  requestVersion++
  if (!show || !props.user) return
  if (userId !== previous?.[1]) {
    typeFilter.value = ''
    currentPage.value = 1
    history.value = []
    total.value = 0
    totalRecharged.value = null
  }
  loadHistory(currentPage.value)
}, { immediate: true })

async function loadHistory(page: number) {
  if (!props.user) return
  const version = ++requestVersion
  loading.value = true
  historyError.value = false
  currentPage.value = page
  try {
    const res = await adminAPI.users.getUserBalanceHistory(
      props.user.id,
      page,
      pageSize,
      typeFilter.value || undefined
    )
    if (version !== requestVersion) return
    history.value = res.items || []
    total.value = res.total || 0
    totalRecharged.value = res.total_recharged || 0
  } catch (error) {
    if (version !== requestVersion) return
    historyError.value = true
    console.error('Failed to load balance history:', error)
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

// Helper: check if admin type
const isAdminType = (type: string) => type === 'admin_balance' || type === 'admin_concurrency'

// Helper: check if balance type (includes admin_balance)
const isBalanceType = (type: string) => type === 'balance' || type === 'admin_balance' || type === 'affiliate_balance'

// Helper: check if subscription type
const isSubscriptionType = (type: string) => type === 'subscription'

// Icon name based on type
const getIconName = (item: BalanceHistoryItem) => {
  if (isBalanceType(item.type)) return 'dollar'
  if (isSubscriptionType(item.type)) return 'badge'
  return 'bolt' // concurrency
}

// Icon background color
const getIconBg = (item: BalanceHistoryItem) => {
  if (isBalanceType(item.type)) {
    return item.value >= 0
      ? 'bg-emerald-100 dark:bg-emerald-900/30'
      : 'bg-red-100 dark:bg-red-900/30'
  }
  if (isSubscriptionType(item.type)) return 'bg-purple-100 dark:bg-purple-900/30'
  return item.value >= 0
    ? 'bg-blue-100 dark:bg-blue-900/30'
    : 'bg-orange-100 dark:bg-orange-900/30'
}

// Icon text color
const getIconColor = (item: BalanceHistoryItem) => {
  if (isBalanceType(item.type)) {
    return item.value >= 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400'
  }
  if (isSubscriptionType(item.type)) return 'text-purple-600 dark:text-purple-400'
  return item.value >= 0
    ? 'text-blue-600 dark:text-blue-400'
    : 'text-orange-600 dark:text-orange-400'
}

// Value text color
const getValueColor = (item: BalanceHistoryItem) => {
  if (isBalanceType(item.type)) {
    return item.value >= 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-red-600 dark:text-red-400'
  }
  if (isSubscriptionType(item.type)) return 'text-purple-600 dark:text-purple-400'
  return item.value >= 0
    ? 'text-blue-600 dark:text-blue-400'
    : 'text-orange-600 dark:text-orange-400'
}

// Item title
const getItemTitle = (item: BalanceHistoryItem) => {
  switch (item.type) {
    case 'balance':
      return t('redeem.balanceAddedRedeem')
    case 'affiliate_balance':
      return t('redeem.balanceAddedAffiliate')
    case 'admin_balance':
      return item.value >= 0 ? t('redeem.balanceAddedAdmin') : t('redeem.balanceDeductedAdmin')
    case 'concurrency':
      return t('redeem.concurrencyAddedRedeem')
    case 'admin_concurrency':
      return item.value >= 0 ? t('redeem.concurrencyAddedAdmin') : t('redeem.concurrencyReducedAdmin')
    case 'subscription':
      return t('redeem.subscriptionAssigned')
    default:
      return t('common.unknown')
  }
}

// Format display value
const formatValue = (item: BalanceHistoryItem) => {
  if (isBalanceType(item.type)) {
    const sign = item.value >= 0 ? '+' : ''
    return `${sign}$${item.value.toFixed(2)}`
  }
  if (isSubscriptionType(item.type)) {
    const days = item.validity_days || Math.round(item.value)
    const groupName = item.group?.name || ''
    return groupName ? `${days}d - ${groupName}` : `${days}d`
  }
  // concurrency types
  const sign = item.value >= 0 ? '+' : ''
  return `${sign}${item.value}`
}
</script>

<style scoped>
.pearl-balance-history{display:grid;gap:20px;min-width:0;color:var(--text)}.balance-history-summary{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px 24px;padding-bottom:20px;border-bottom:1px solid var(--border)}.balance-history-person{display:flex;align-items:center;gap:12px;min-width:0}.balance-history-avatar{display:grid;place-items:center;flex:none;width:38px;height:38px;border:1px solid var(--border);border-radius:12px;background:var(--surface-soft);color:var(--accent);font-size:17px}.balance-history-person>div{display:grid;gap:5px;min-width:0}.balance-history-person strong{font-size:14px;font-weight:500;overflow-wrap:anywhere}.balance-history-person span:not(.balance-history-avatar),.balance-history-person small{font-size:11px;color:var(--muted);overflow-wrap:anywhere}.balance-history-person .balance-history-deleted{color:var(--danger)}.balance-history-summary dl{display:flex;align-items:center;gap:24px;margin:0}.balance-history-summary dt{font-size:10px;color:var(--muted);margin-bottom:7px}.balance-history-summary dd{font-size:22px;font-weight:450;letter-spacing:-.7px;font-variant-numeric:tabular-nums;white-space:nowrap}.balance-history-summary dl>div:last-child dd{font-size:16px;letter-spacing:-.25px;color:var(--accent)}.balance-history-notes{grid-column:1/-1;margin:0;font-size:11px;line-height:1.6;color:var(--muted);overflow-wrap:anywhere}.balance-history-toolbar{display:grid;grid-template-columns:minmax(0,220px) auto;gap:12px;align-items:center;justify-content:space-between}.balance-history-filter{min-width:0;width:100%}.balance-history-actions{display:flex;align-items:center;gap:8px;flex:none}.balance-history-actions .btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:none;white-space:nowrap;word-break:keep-all;min-height:38px;font-size:12px}.balance-history-actions svg{flex:none}.balance-history-state{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;min-height:180px;font-size:12px;color:var(--muted)}.balance-history-list{list-style:none;margin:0;padding:0;min-width:0}.balance-history-list>li{display:grid;grid-template-columns:32px minmax(0,1fr) minmax(90px,auto);gap:12px;align-items:start;padding:16px 0;border-bottom:1px solid var(--border)}.balance-history-list>li:last-child{border-bottom:0}.balance-history-type{display:grid;place-items:center;width:30px;height:30px;border-radius:9px}.balance-history-description{min-width:0;display:grid;gap:6px}.balance-history-description>strong{font-size:12px;font-weight:500;overflow-wrap:anywhere}.balance-history-description>p{margin:0;font-size:11px;color:var(--muted);line-height:1.6;overflow-wrap:anywhere}.balance-history-description>time{font-size:10px;color:var(--muted)}.balance-history-value{display:grid;justify-items:end;gap:7px;min-width:0;text-align:right}.balance-history-value>strong{font-size:13px;font-weight:500;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.balance-history-value>span,.balance-history-value>code{font-size:10px;color:var(--muted)}.balance-history-pagination{display:flex;align-items:center;justify-content:center;gap:12px;padding-top:8px;font-size:11px;color:var(--muted)}.balance-history-pagination button{white-space:nowrap}
@media(max-width:600px){.balance-history-summary{grid-template-columns:1fr;gap:18px}.balance-history-summary dl{justify-content:space-between;gap:16px}.balance-history-summary dd{font-size:21px}.balance-history-toolbar{grid-template-columns:minmax(0,1fr) auto;gap:8px}.balance-history-actions{gap:6px}.balance-history-actions .btn{padding-inline:9px;font-size:11px}.balance-history-list>li{grid-template-columns:26px minmax(0,1fr) minmax(70px,auto);gap:9px}.balance-history-type{width:26px;height:26px}.balance-history-value>strong{font-size:12px}}
@media(max-width:380px){.balance-history-toolbar{grid-template-columns:1fr}.balance-history-actions{justify-self:end}.balance-history-actions .btn{min-height:40px;padding-inline:13px}.balance-history-list>li{grid-template-columns:26px minmax(0,1fr)}.balance-history-value{grid-column:2;justify-items:start;text-align:left;display:flex;align-items:center;flex-wrap:wrap;gap:8px}}
@media(prefers-reduced-motion:reduce){.balance-history-state .animate-spin{animation:none}}
</style>
