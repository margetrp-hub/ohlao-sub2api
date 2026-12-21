<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteUsers')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-4">
      <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
        <label for="subsite-user-search" class="sr-only">{{ t('subsite.workspace.users.searchPlaceholder') }}</label>
        <div class="w-64">
          <UserEmailAutocomplete
            v-model="userSearch"
            input-id="subsite-user-search"
            :fetch-options="fetchSubsiteUserOptions"
            :placeholder="t('subsite.workspace.users.searchPlaceholder')"
            :empty-text="t('subsite.common.noMatchingUsers')"
            :loading-text="t('subsite.common.loading')"
            @submit="loadOwnerUsers(1)"
          />
        </div>
        <button type="button" class="btn btn-secondary" @click="loadOwnerUsers(1)">{{ t('subsite.common.refresh') }}</button>
      </div>

      <div
        tabindex="0"
        role="region"
        :aria-label="t('nav.subsiteUsers')"
        class="pearl-account-surface overflow-x-auto"
      >
        <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
          <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th class="px-4 py-3">{{ t('subsite.workspace.users.userCol') }}</th>
              <th class="px-4 py-3">{{ t('subsite.workspace.users.statusCol') }}</th>
              <th class="px-4 py-3">{{ t('subsite.workspace.users.balanceCol') }}</th>
              <th class="px-4 py-3">{{ t('subsite.workspace.users.bonusBalanceCol') }}</th>
              <th class="px-4 py-3">{{ t('subsite.workspace.users.overridesCol') }}</th>
              <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            <template v-if="usersLoading && !ownerUsers.length">
              <tr v-for="n in 5" :key="n" class="animate-pulse">
                <td class="px-4 py-3.5"><div class="h-4 w-44 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                <td class="px-4 py-3.5"><div class="h-3.5 w-14 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                <td class="px-4 py-3.5"><div class="h-3.5 w-24 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                <td class="px-4 py-3.5"><div class="h-3.5 w-16 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                <td class="px-4 py-3.5"><div class="h-3.5 w-8 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
                <td class="px-4 py-3.5 text-right"><div class="ml-auto h-7 w-28 rounded bg-gray-200/80 dark:bg-dark-700" /></td>
              </tr>
            </template>
            <tr v-else-if="!ownerUsers.length">
              <td colspan="6" class="px-4 py-10 text-center">
                <p class="text-sm text-[var(--muted)]">{{ t('subsite.common.empty') }}</p>
                <div class="mt-3 flex justify-center gap-2">
                  <button
                    v-if="userSearch.trim()"
                    type="button"
                    class="btn btn-secondary btn-sm"
                    @click="userSearch = ''; loadOwnerUsers(1)"
                  >
                    {{ t('common.reset') }}
                  </button>
                  <RouterLink v-else to="/subsite-admin/site?tab=domains" class="btn btn-secondary btn-sm">
                    {{ t('nav.subsiteSite') }}
                  </RouterLink>
                </div>
              </td>
            </tr>
            <tr v-for="u in ownerUsers" :key="u.id">
              <td class="px-4 py-3">
                <div class="font-medium">#{{ u.id }} · {{ u.email }}</div>
                <div v-if="u.username" class="text-xs text-[var(--muted)]">@{{ u.username }}</div>
              </td>
              <td class="px-4 py-3 text-xs">{{ userStatusLabel(u.status) }}</td>
              <td class="px-4 py-3 font-mono text-xs">
                {{ formatCurrency(u.balance) }} / {{ formatCurrency(u.total_recharged) }}
              </td>
              <td class="px-4 py-3 font-mono text-xs" style="color: var(--accent);">
                {{ formatCurrency(u.bonus_balance ?? 0) }}
              </td>
              <td class="px-4 py-3 font-mono text-xs">{{ u.custom_rate_count }}</td>
              <td class="px-4 py-3 text-right">
                <div class="flex items-center justify-end gap-1.5">
                  <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" @click="openUserRatesDialog(u)">
                    {{ t('subsite.workspace.users.customRates') }}
                  </button>
                  <div class="relative subsite-user-menu-root">
                    <button
                      type="button"
                      class="btn btn-secondary px-2 py-1 text-xs"
                      :aria-expanded="openUserMenuId === u.id"
                      :aria-label="t('subsite.common.actions')"
                      @click.stop="toggleUserMenu(u.id, $event)"
                    >
                      <MoreHorizontal :size="14" />
                    </button>
                    <FloatingMenu
                      :open="openUserMenuId === u.id"
                      :anchor="openUserMenuAnchor"
                      align="right"
                      menu-class="w-40 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-left shadow-lg overflow-y-auto"
                      @close="closeUserMenu"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        class="flex w-full items-center rounded-lg px-2.5 py-1.5 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-soft)] disabled:opacity-50"
                        :disabled="isReadOnly"
                        @click="closeUserMenu(); openUserTransferDialog(u)"
                      >
                        {{ t('subsite.workspace.users.transferBtn') }}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        class="flex w-full items-center rounded-lg px-2.5 py-1.5 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-soft)] disabled:opacity-50"
                        :disabled="isReadOnly"
                        @click="closeUserMenu(); openReclaimBalanceDialog(u)"
                      >
                        {{ t('subsite.workspace.users.reclaimBalanceBtn') }}
                      </button>
                      <button
                        v-if="(u.bonus_balance ?? 0) > 0"
                        type="button"
                        role="menuitem"
                        class="flex w-full items-center rounded-lg px-2.5 py-1.5 text-xs text-[var(--text)] transition-colors hover:bg-[var(--surface-soft)] disabled:opacity-50"
                        :disabled="isReadOnly"
                        @click="closeUserMenu(); openReclaimBonusDialog(u)"
                      >
                        {{ t('subsite.workspace.users.reclaimBonusBtn') }}
                      </button>
                      <div class="my-1 border-t border-[var(--border)]" />
                      <button
                        v-if="u.status === 'active'"
                        type="button"
                        role="menuitem"
                        class="flex w-full items-center rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-[var(--surface-soft)] disabled:opacity-50"
                        style="color: var(--danger);"
                        :disabled="isReadOnly"
                        @click="closeUserMenu(); toggleUserStatus(u, 'disabled')"
                      >
                        {{ t('subsite.workspace.users.disableUser') }}
                      </button>
                      <button
                        v-else
                        type="button"
                        role="menuitem"
                        class="flex w-full items-center rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--surface-soft)] disabled:opacity-50"
                        style="color: var(--accent);"
                        :disabled="isReadOnly"
                        @click="closeUserMenu(); toggleUserStatus(u, 'active')"
                      >
                        {{ t('subsite.workspace.users.enableUser') }}
                      </button>
                    </FloatingMenu>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <div
          v-if="usersTotal > 0"
          class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)]"
        >
          <span>{{ t('subsite.common.pageInfo', { page: usersPage, pages: usersPages, total: usersTotal }) }}</span>
          <div class="flex items-center gap-1.5">
            <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="usersPage <= 1" @click="loadOwnerUsers(usersPage - 1)">
              {{ t('subsite.common.prevPage') }}
            </button>
            <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="usersPage >= usersPages" @click="loadOwnerUsers(usersPage + 1)">
              {{ t('subsite.common.nextPage') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- User Custom Group Rates (L2) Dialog -->
    <BaseDialog
      :show="showUserRatesDialog"
      :title="`${t('subsite.workspace.users.customRatesTitle')} · ${activeTargetUser?.email || ''}`"
      width="wide"
      @close="showUserRatesDialog = false"
    >
      <div class="space-y-4">
        <div class="space-y-2">
          <div class="flex flex-wrap items-end gap-2">
            <div class="min-w-[180px] flex-1">
              <label for="user-rate-group" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.selectGroup') }}</label>
              <select
                id="user-rate-group"
                v-model.number="rateForm.group_id"
                class="input w-full"
                @change="onRateGroupChange"
              >
                <option v-for="g in ownerGroups" :key="g.group_id" :value="g.group_id">
                  {{ g.display_name || g.group_name }} ({{ g.platform_base_rate }}x - {{ g.max_allowed_rate }}x)
                </option>
              </select>
            </div>
            <div class="w-36">
              <label for="user-rate-val" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.rateInput') }}</label>
              <input
                id="user-rate-val"
                v-model.number="rateForm.rate_multiplier"
                type="number"
                :min="selectedRateGroup?.platform_base_rate ?? 0.001"
                :max="selectedRateGroup?.max_allowed_rate || undefined"
                step="0.001"
                class="input w-full"
                :class="{ 'border-red-500 focus:border-red-500': isCustomRateInvalid }"
              />
            </div>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving || isReadOnly || !rateForm.group_id || isCustomRateInvalid"
              @click="saveUserCustomRate"
            >
              {{ t('subsite.workspace.users.setRate') }}
            </button>
          </div>
          <p v-if="selectedRateGroup" class="text-xs text-[var(--muted)]" data-testid="user-rate-l1-hint">
            {{
              t('subsite.workspace.users.currentL1RateHint', {
                subsite: selectedRateGroup.rate_multiplier,
                min: selectedRateGroup.platform_base_rate,
                max: selectedRateGroup.max_allowed_rate,
              })
            }}
          </p>
          <p
            v-if="selectedRateGroup && isCustomRateInvalid"
            class="text-xs text-red-600 dark:text-red-400"
            data-testid="user-rate-validation-error"
          >
            {{
              t('subsite.workspace.users.customRateOutOfRange', {
                min: selectedRateGroup.platform_base_rate,
                max: selectedRateGroup.max_allowed_rate,
              })
            }}
          </p>
        </div>

        <div v-if="!userRatesList.length" class="py-6 text-center text-sm text-[var(--muted)]">
          {{ t('subsite.common.empty') }}
        </div>
        <div v-else class="space-y-2">
          <div v-for="r in userRatesList" :key="r.group_id" class="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 text-sm">
            <div>
              <div class="font-medium">{{ r.group_name }} ({{ r.platform }})</div>
              <div class="text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.users.baseRateShort') }}: {{ r.platform_base_rate }}x · {{ t('subsite.workspace.users.subsiteRateShort') }}: {{ r.subsite_rate }}x · {{ t('subsite.workspace.users.customRateShort') }}: <strong>{{ r.rate_multiplier }}x</strong>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-secondary px-2.5 py-1 text-xs"
              style="color: var(--danger);"
              :disabled="isReadOnly"
              @click="removeUserCustomRate(r.group_id)"
            >
              {{ t('subsite.workspace.users.removeRate') }}
            </button>
          </div>
        </div>
      </div>
    </BaseDialog>

    <!-- Sub-User Direct Balance Transfer Dialog -->
    <BaseDialog
      :show="showUserTransferDialog"
      :title="`${t('subsite.workspace.users.transferTitle')} · ${transferTargetUser?.email || ''}`"
      @close="showUserTransferDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label for="sub-user-transfer-source" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferFundingSource') }}</label>
          <select id="sub-user-transfer-source" v-model="subUserTransferForm.funding_source" class="input w-full">
            <option value="wallet">
              {{ t('subsite.workspace.users.transferFundingWallet', { balance: formatCurrency(availableCommissionBalance) }) }}
            </option>
            <option value="balance">
              {{ t('subsite.workspace.users.transferFundingBalance', { balance: formatCurrency(ownerMainBalance) }) }}
            </option>
          </select>
          <p class="mt-1 text-xs text-[var(--muted)]">
            {{ t('subsite.workspace.users.transferSourceBalanceHint', { balance: formatCurrency(selectedTransferSourceBalance) }) }}
          </p>
          <p v-if="isTransferSourceInsufficient" class="mt-1 text-xs" style="color: var(--danger);">
            {{ t('subsite.workspace.users.transferInsufficientBalance') }}
          </p>
        </div>
        <div>
          <label for="sub-user-transfer-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferAmount') }}</label>
          <input id="sub-user-transfer-amount" v-model.number="subUserTransferForm.amount" type="number" min="0.01" step="0.01" class="input w-full" />
        </div>
        <div>
          <label for="sub-user-transfer-note" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferNote') }}</label>
          <input id="sub-user-transfer-note" v-model="subUserTransferForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showUserTransferDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || subUserTransferForm.amount <= 0 || isTransferSourceInsufficient"
          @click="submitSubUserTransfer"
        >
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Reclaim Owner-Issued Balance Dialog -->
    <BaseDialog
      :show="showReclaimBalanceDialog"
      :title="`${t('subsite.workspace.users.reclaimBalanceTitle')} · ${reclaimTargetUser?.email || ''}`"
      @close="showReclaimBalanceDialog = false"
    >
      <div class="space-y-3 text-sm">
        <p class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3 text-xs text-[var(--muted)]">
          {{ t('subsite.workspace.users.reclaimBalanceHint') }}
        </p>
        <div v-if="reclaimableInfo" class="rounded-lg border border-[var(--border)] p-3 text-xs space-y-1">
          <div class="flex justify-between">
            <span class="text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimMaxCap') }}</span>
            <strong class="font-mono">{{ formatCurrency(reclaimableInfo.max_reclaimable_balance) }}</strong>
          </div>
          <div class="text-[var(--muted)]">
            {{ t('subsite.workspace.users.reclaimIssuedDetail', {
              net: formatCurrency(reclaimableInfo.reclaimable_net),
              balance: formatCurrency(reclaimableInfo.user_balance),
            }) }}
          </div>
        </div>
        <div>
          <label for="reclaim-bal-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimAmountLabel') }}</label>
          <input
            id="reclaim-bal-amount"
            v-model.number="reclaimBalanceForm.amount"
            type="number"
            min="0.01"
            :max="reclaimableInfo?.max_reclaimable_balance ?? 0"
            step="0.01"
            class="input w-full"
          />
        </div>
        <div>
          <label for="reclaim-bal-reason" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimReasonLabel') }}</label>
          <input id="reclaim-bal-reason" v-model="reclaimBalanceForm.reason" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showReclaimBalanceDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || reclaimBalanceForm.amount <= 0 || !reclaimableInfo || reclaimBalanceForm.amount > reclaimableInfo.max_reclaimable_balance + 0.005"
          @click="submitReclaimBalance"
        >
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Reclaim Zero-Cost Bonus Dialog -->
    <BaseDialog
      :show="showReclaimBonusDialog"
      :title="`${t('subsite.workspace.users.reclaimBonusTitle')} · ${reclaimTargetUser?.email || ''}`"
      @close="showReclaimBonusDialog = false"
    >
      <div class="space-y-3 text-sm">
        <p class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3 text-xs text-[var(--muted)]">
          {{ t('subsite.workspace.users.reclaimBonusHint') }}
        </p>
        <div class="flex justify-between rounded-lg border border-[var(--border)] p-3 text-xs">
          <span class="text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimBonusCurrent') }}</span>
          <strong class="font-mono" style="color: var(--accent);">{{ formatCurrency(reclaimTargetUser?.bonus_balance ?? 0) }}</strong>
        </div>
        <label class="flex items-center gap-2 text-xs">
          <input v-model="reclaimBonusForm.clear_all" type="checkbox" class="h-4 w-4" />
          <span>{{ t('subsite.workspace.users.reclaimBonusClearAll') }}</span>
        </label>
        <div v-if="!reclaimBonusForm.clear_all">
          <label for="reclaim-bonus-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimBonusAmountLabel') }}</label>
          <input
            id="reclaim-bonus-amount"
            v-model.number="reclaimBonusForm.amount"
            type="number"
            min="0.01"
            :max="reclaimTargetUser?.bonus_balance ?? 0"
            step="0.01"
            class="input w-full"
          />
        </div>
        <div>
          <label for="reclaim-bonus-reason" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.reclaimReasonLabel') }}</label>
          <input id="reclaim-bonus-reason" v-model="reclaimBonusForm.reason" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showReclaimBonusDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || (!reclaimBonusForm.clear_all && reclaimBonusForm.amount <= 0)"
          @click="submitReclaimBonus"
        >
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { MoreHorizontal } from '@lucide/vue'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import UserEmailAutocomplete, { type UserEmailOption } from '@/components/common/UserEmailAutocomplete.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI, {
  type SubsiteDownstreamUserItem,
  type SubsiteGroupConfigView,
  type SubsiteUserGroupRateItem,
  type SubsiteUserReclaimableView,
} from '@/api/subsiteAdmin'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'
import { formatCurrency } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const appInstance = getCurrentInstance()
const { overview, isReadOnly, loadOverview, userStatusLabel } = useSubsiteWorkspace()

const saving = ref(false)
const usersLoading = ref(false)
const openUserMenuId = ref<number | null>(null)
const openUserMenuAnchor = ref<HTMLElement | null>(null)
const ownerUsers = ref<SubsiteDownstreamUserItem[]>([])
const ownerGroups = ref<SubsiteGroupConfigView[]>([])
const initialQuery = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '')
const userSearch = ref(initialQuery.get('q') || initialQuery.get('search') || '')
const usersPage = ref(Math.max(1, Number(initialQuery.get('page')) || 1))
const usersPages = ref(1)
const usersTotal = ref(0)

function toggleUserMenu(id: number, event?: MouseEvent): void {
  if (openUserMenuId.value === id) {
    closeUserMenu()
    return
  }
  openUserMenuId.value = id
  openUserMenuAnchor.value = (event?.currentTarget as HTMLElement | null) ?? null
}

function closeUserMenu(): void {
  openUserMenuId.value = null
  openUserMenuAnchor.value = null
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (!target?.closest('.subsite-user-menu-root') && !target?.closest('[data-floating-menu-panel]')) {
    closeUserMenu()
  }
}

function syncUsersQuery(page: number, q: string): void {
  const globalRouter = appInstance?.appContext.config.globalProperties.$router as
    | { replace?: (loc: { query: Record<string, string | undefined> }) => Promise<unknown> }
    | undefined
  const globalRoute = appInstance?.appContext.config.globalProperties.$route as
    | { query?: Record<string, unknown> }
    | undefined
  const nextQuery: Record<string, string | undefined> = {
    ...((globalRoute?.query as Record<string, string | undefined>) || {}),
    page: page > 1 ? String(page) : undefined,
    q: q.trim() || undefined,
  }
  if (typeof globalRouter?.replace === 'function') {
    void globalRouter.replace({ query: nextQuery }).catch(() => undefined)
  }
}

const showUserTransferDialog = ref(false)
const transferTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const subUserTransferForm = reactive({
  amount: 10,
  note: '',
  funding_source: 'wallet' as 'wallet' | 'balance',
})
const availableCommissionBalance = computed(() => Number(overview.value?.wallet?.available_commission ?? 0))
const ownerMainBalance = computed(() => Number(authStore.user?.balance ?? 0))
const selectedTransferSourceBalance = computed(() =>
  subUserTransferForm.funding_source === 'balance'
    ? ownerMainBalance.value
    : availableCommissionBalance.value,
)
const isTransferSourceInsufficient = computed(
  () => subUserTransferForm.amount > 0 && subUserTransferForm.amount > selectedTransferSourceBalance.value + 0.0001,
)

const showReclaimBalanceDialog = ref(false)
const showReclaimBonusDialog = ref(false)
const reclaimTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const reclaimableInfo = ref<SubsiteUserReclaimableView | null>(null)
const reclaimBalanceForm = reactive({ amount: 0, reason: '' })
const reclaimBonusForm = reactive({ amount: 0, clear_all: true, reason: '' })

const showUserRatesDialog = ref(false)
const activeTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const userRatesList = ref<SubsiteUserGroupRateItem[]>([])
const rateForm = reactive({ group_id: 0, rate_multiplier: 1.5 })
const selectedRateGroup = computed(() => ownerGroups.value.find((g) => g.group_id === rateForm.group_id) ?? null)
const isCustomRateInvalid = computed(() => {
  const grp = selectedRateGroup.value
  if (!grp) return false
  const val = Number(rateForm.rate_multiplier)
  if (!Number.isFinite(val) || val <= 0) return true
  if (val + 1e-9 < Number(grp.platform_base_rate)) return true
  if (Number(grp.max_allowed_rate) > 0 && val - 1e-9 > Number(grp.max_allowed_rate)) return true
  return false
})

function onRateGroupChange(): void {
  const existing = userRatesList.value.find((r) => r.group_id === rateForm.group_id)
  if (existing) {
    rateForm.rate_multiplier = existing.rate_multiplier
    return
  }
  const grp = selectedRateGroup.value
  if (grp) {
    rateForm.rate_multiplier = grp.rate_multiplier
  }
}

async function fetchSubsiteUserOptions(query: string): Promise<UserEmailOption[]> {
  const res = await subsiteAdminAPI.listUsers({ page: 1, page_size: 8, search: query })
  return (res.items || []).map((u) => ({
    id: u.id,
    email: u.email,
    username: u.username || undefined,
    meta: formatCurrency(u.balance),
  }))
}

async function loadOwnerUsers(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  usersLoading.value = true
  try {
    const res = await subsiteAdminAPI.listUsers({ page: targetPage, page_size: 20, search: userSearch.value.trim() })
    ownerUsers.value = res.items || []
    usersTotal.value = res.total || 0
    usersPage.value = res.page || targetPage
    usersPages.value = Math.max(1, res.pages || Math.ceil((res.total || 0) / 20))
    syncUsersQuery(usersPage.value, userSearch.value)
  } finally {
    usersLoading.value = false
  }
}

async function refreshAll(): Promise<void> {
  await loadOverview()
  if (overview.value) {
    await Promise.all([
      loadOwnerUsers(usersPage.value),
      ownerGroups.value.length ? Promise.resolve() : subsiteAdminAPI.listGroups().then((g) => { ownerGroups.value = g }),
    ])
  }
}

async function toggleUserStatus(u: SubsiteDownstreamUserItem, status: 'active' | 'disabled'): Promise<void> {
  const prevStatus = u.status
  // 0ms 乐观更新：保留当前分页，支持 ⌘Z 撤销与失败回滚
  u.status = status
  try {
    await subsiteAdminAPI.updateUserStatus(u.id, status)
    if (typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: t('subsite.workspace.users.statusUpdated'),
        duration: 5000,
        onUndo: async () => {
          const revertTo = prevStatus === 'active' ? 'active' : 'disabled'
          u.status = revertTo
          try {
            await subsiteAdminAPI.updateUserStatus(u.id, revertTo)
          } catch (err) {
            u.status = status
            appStore.showError(extractApiErrorMessage(err, 'Failed to revert user status'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('subsite.workspace.users.statusUpdated'))
    }
  } catch (err) {
    u.status = prevStatus
    appStore.showError(extractApiErrorMessage(err, 'Failed to update user status'))
  }
}

async function openUserRatesDialog(u: SubsiteDownstreamUserItem): Promise<void> {
  activeTargetUser.value = u
  showUserRatesDialog.value = true
  if (!ownerGroups.value.length) {
    ownerGroups.value = await subsiteAdminAPI.listGroups()
  }
  userRatesList.value = await subsiteAdminAPI.listUserGroupRates(u.id)
  if (ownerGroups.value.length) {
    if (!rateForm.group_id || !ownerGroups.value.some((g) => g.group_id === rateForm.group_id)) {
      rateForm.group_id = ownerGroups.value[0].group_id
    }
    onRateGroupChange()
  }
}

async function saveUserCustomRate(): Promise<void> {
  if (!activeTargetUser.value || !rateForm.group_id || isCustomRateInvalid.value) return
  saving.value = true
  try {
    await subsiteAdminAPI.setUserGroupRate(activeTargetUser.value.id, rateForm.group_id, rateForm.rate_multiplier)
    appStore.showSuccess(t('subsite.workspace.users.rateUpdated'))
    userRatesList.value = await subsiteAdminAPI.listUserGroupRates(activeTargetUser.value.id)
    activeTargetUser.value.custom_rate_count = userRatesList.value.length
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to set custom rate'))
  } finally {
    saving.value = false
  }
}

async function removeUserCustomRate(groupId: number): Promise<void> {
  const targetUser = activeTargetUser.value
  if (!targetUser) return
  const prevList = [...userRatesList.value]
  const removed = prevList.find((item) => item.group_id === groupId)
  const prevCount = targetUser.custom_rate_count
  // 0ms 乐观删除：不重跳第 1 页，支持一键撤销与失败回滚
  userRatesList.value = prevList.filter((item) => item.group_id !== groupId)
  targetUser.custom_rate_count = Math.max(0, userRatesList.value.length)
  try {
    await subsiteAdminAPI.deleteUserGroupRate(targetUser.id, groupId)
    if (removed && typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: t('subsite.workspace.users.rateRemoved'),
        duration: 5000,
        onUndo: async () => {
          userRatesList.value = prevList
          targetUser.custom_rate_count = prevCount
          try {
            await subsiteAdminAPI.setUserGroupRate(targetUser.id, removed.group_id, removed.rate_multiplier)
          } catch (err) {
            userRatesList.value = prevList.filter((item) => item.group_id !== groupId)
            targetUser.custom_rate_count = Math.max(0, userRatesList.value.length)
            appStore.showError(extractApiErrorMessage(err, 'Failed to restore custom rate'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('subsite.workspace.users.rateRemoved'))
    }
  } catch (err) {
    userRatesList.value = prevList
    targetUser.custom_rate_count = prevCount
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete custom rate'))
  }
}

function openUserTransferDialog(u: SubsiteDownstreamUserItem): void {
  transferTargetUser.value = u
  const useMainBalance = availableCommissionBalance.value < 0.01 && ownerMainBalance.value > 0
  subUserTransferForm.funding_source = useMainBalance ? 'balance' : 'wallet'
  const sourceBal = useMainBalance ? ownerMainBalance.value : availableCommissionBalance.value
  subUserTransferForm.amount = sourceBal > 0 && sourceBal < 10 ? Math.floor(sourceBal * 100) / 100 : 10
  subUserTransferForm.note = ''
  showUserTransferDialog.value = true
}

async function submitSubUserTransfer(): Promise<void> {
  if (!transferTargetUser.value || subUserTransferForm.amount <= 0) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.transferBalanceToUser(
      transferTargetUser.value.id,
      subUserTransferForm.amount,
      subUserTransferForm.note,
      subUserTransferForm.funding_source,
    )
    appStore.showSuccess(t('subsite.workspace.users.transferSuccess', { balance: formatCurrency(res.new_target_balance) }))
    showUserTransferDialog.value = false
    await Promise.all([
      loadOverview(),
      loadOwnerUsers(1),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (err) {
    const code = extractApiErrorCode(err)
    const rawMsg = extractApiErrorMessage(err, 'Failed to transfer balance')
    if (code === 'INSUFFICIENT_BALANCE' || /insufficient.*balance/i.test(rawMsg)) {
      appStore.showError(t('subsite.workspace.users.transferInsufficientBalance'))
    } else {
      appStore.showError(rawMsg)
    }
  } finally {
    saving.value = false
  }
}

async function openReclaimBalanceDialog(u: SubsiteDownstreamUserItem): Promise<void> {
  reclaimTargetUser.value = u
  reclaimableInfo.value = null
  reclaimBalanceForm.amount = 0
  reclaimBalanceForm.reason = ''
  showReclaimBalanceDialog.value = true
  try {
    const info = await subsiteAdminAPI.getUserReclaimable(u.id)
    reclaimableInfo.value = info
    reclaimBalanceForm.amount = info.max_reclaimable_balance
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load reclaimable balance'))
  }
}

async function submitReclaimBalance(): Promise<void> {
  if (!reclaimTargetUser.value || reclaimBalanceForm.amount <= 0) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.reclaimUserBalance(reclaimTargetUser.value.id, {
      amount: reclaimBalanceForm.amount,
      reason: reclaimBalanceForm.reason.trim(),
    })
    if ((res.debt_repaid ?? 0) > 0) {
      appStore.showSuccess(
        t('subsite.workspace.users.reclaimBalanceSuccessWithDebt', {
          amount: formatCurrency(res.reclaimed_amount),
          debt: formatCurrency(res.debt_repaid),
          wallet: formatCurrency(res.returned_to_wallet),
          balance: formatCurrency(res.returned_to_balance),
        }),
      )
    } else {
      appStore.showSuccess(
        t('subsite.workspace.users.reclaimBalanceSuccess', {
          amount: formatCurrency(res.reclaimed_amount),
          wallet: formatCurrency(res.returned_to_wallet),
          balance: formatCurrency(res.returned_to_balance),
        }),
      )
    }
    showReclaimBalanceDialog.value = false
    await Promise.all([
      loadOverview(),
      loadOwnerUsers(1),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to reclaim balance'))
  } finally {
    saving.value = false
  }
}

function openReclaimBonusDialog(u: SubsiteDownstreamUserItem): void {
  reclaimTargetUser.value = u
  reclaimBonusForm.clear_all = true
  reclaimBonusForm.amount = u.bonus_balance ?? 0
  reclaimBonusForm.reason = ''
  showReclaimBonusDialog.value = true
}

async function submitReclaimBonus(): Promise<void> {
  if (!reclaimTargetUser.value) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.reclaimUserBonus(reclaimTargetUser.value.id, {
      amount: reclaimBonusForm.clear_all ? 0 : reclaimBonusForm.amount,
      clear_all: reclaimBonusForm.clear_all,
      reason: reclaimBonusForm.reason.trim(),
    })
    appStore.showSuccess(
      t('subsite.workspace.users.reclaimBonusSuccess', {
        amount: formatCurrency(res.reclaimed_bonus),
        remain: formatCurrency(res.new_bonus_balance),
      }),
    )
    showReclaimBonusDialog.value = false
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to reclaim bonus'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  void refreshAll()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
})
</script>
