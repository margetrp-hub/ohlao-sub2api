<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteUsers')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-4">
      <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
        <label for="subsite-user-search" class="sr-only">{{ t('subsite.workspace.users.searchPlaceholder') }}</label>
        <input
          id="subsite-user-search"
          v-model="userSearch"
          type="text"
          class="input w-64"
          :placeholder="t('subsite.workspace.users.searchPlaceholder')"
          @keyup.enter="loadOwnerUsers(1)"
        />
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
            <tr v-if="!ownerUsers.length">
              <td colspan="6" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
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
                <div class="flex justify-end gap-1.5">
                  <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" @click="openUserRatesDialog(u)">
                    {{ t('subsite.workspace.users.customRates') }}
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary px-2.5 py-1 text-xs"
                    :disabled="isReadOnly"
                    @click="openUserTransferDialog(u)"
                  >
                    {{ t('subsite.workspace.users.transferBtn') }}
                  </button>
                  <button
                    v-if="u.status === 'active'"
                    type="button"
                    class="btn btn-secondary px-2.5 py-1 text-xs"
                    style="color: var(--danger);"
                    :disabled="isReadOnly"
                    @click="toggleUserStatus(u, 'disabled')"
                  >
                    {{ t('subsite.workspace.users.disableUser') }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="btn btn-primary px-2.5 py-1 text-xs"
                    :disabled="isReadOnly"
                    @click="toggleUserStatus(u, 'active')"
                  >
                    {{ t('subsite.workspace.users.enableUser') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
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
        <div class="flex flex-wrap items-end gap-2">
          <div class="min-w-[180px] flex-1">
            <label for="user-rate-group" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.selectGroup') }}</label>
            <select id="user-rate-group" v-model.number="rateForm.group_id" class="input w-full">
              <option v-for="g in ownerGroups" :key="g.group_id" :value="g.group_id">
                {{ g.display_name || g.group_name }} ({{ g.platform_base_rate }}x - {{ g.max_allowed_rate }}x)
              </option>
            </select>
          </div>
          <div class="w-36">
            <label for="user-rate-val" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.rateInput') }}</label>
            <input id="user-rate-val" v-model.number="rateForm.rate_multiplier" type="number" min="0.001" step="0.001" class="input w-full" />
          </div>
          <button type="button" class="btn btn-primary" :disabled="saving || isReadOnly || !rateForm.group_id" @click="saveUserCustomRate">
            {{ t('subsite.workspace.users.setRate') }}
          </button>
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

    <!-- Sub-User Direct Commission Balance Transfer Dialog -->
    <BaseDialog
      :show="showUserTransferDialog"
      :title="`${t('subsite.workspace.users.transferTitle')} · ${transferTargetUser?.email || ''}`"
      @close="showUserTransferDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label for="sub-user-transfer-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferAmount') }}</label>
          <input id="sub-user-transfer-amount" v-model.number="subUserTransferForm.amount" type="number" min="0.01" step="1" class="input w-full" />
        </div>
        <div>
          <label for="sub-user-transfer-note" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferNote') }}</label>
          <input id="sub-user-transfer-note" v-model="subUserTransferForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showUserTransferDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="saving || subUserTransferForm.amount <= 0" @click="submitSubUserTransfer">
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI, {
  type SubsiteDownstreamUserItem,
  type SubsiteGroupConfigView,
  type SubsiteUserGroupRateItem,
} from '@/api/subsiteAdmin'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatCurrency } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const { overview, isReadOnly, loadOverview, userStatusLabel } = useSubsiteWorkspace()

const saving = ref(false)
const ownerUsers = ref<SubsiteDownstreamUserItem[]>([])
const ownerGroups = ref<SubsiteGroupConfigView[]>([])
const userSearch = ref('')

const showUserTransferDialog = ref(false)
const transferTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const subUserTransferForm = reactive({ amount: 10, note: '' })

const showUserRatesDialog = ref(false)
const activeTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const userRatesList = ref<SubsiteUserGroupRateItem[]>([])
const rateForm = reactive({ group_id: 0, rate_multiplier: 1.5 })

async function loadOwnerUsers(page = 1): Promise<void> {
  const res = await subsiteAdminAPI.listUsers({ page, page_size: 20, search: userSearch.value.trim() })
  ownerUsers.value = res.items || []
}

async function refreshAll(): Promise<void> {
  await loadOverview()
  if (overview.value) {
    await Promise.all([
      loadOwnerUsers(1),
      ownerGroups.value.length ? Promise.resolve() : subsiteAdminAPI.listGroups().then((g) => { ownerGroups.value = g }),
    ])
  }
}

async function toggleUserStatus(u: SubsiteDownstreamUserItem, status: 'active' | 'disabled'): Promise<void> {
  try {
    await subsiteAdminAPI.updateUserStatus(u.id, status)
    appStore.showSuccess(t('subsite.workspace.users.statusUpdated'))
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update user status'))
  }
}

async function openUserRatesDialog(u: SubsiteDownstreamUserItem): Promise<void> {
  activeTargetUser.value = u
  showUserRatesDialog.value = true
  if (!ownerGroups.value.length) {
    ownerGroups.value = await subsiteAdminAPI.listGroups()
  }
  if (ownerGroups.value.length && !rateForm.group_id) {
    rateForm.group_id = ownerGroups.value[0].group_id
    rateForm.rate_multiplier = ownerGroups.value[0].rate_multiplier
  }
  userRatesList.value = await subsiteAdminAPI.listUserGroupRates(u.id)
}

async function saveUserCustomRate(): Promise<void> {
  if (!activeTargetUser.value || !rateForm.group_id) return
  saving.value = true
  try {
    await subsiteAdminAPI.setUserGroupRate(activeTargetUser.value.id, rateForm.group_id, rateForm.rate_multiplier)
    appStore.showSuccess(t('subsite.workspace.users.rateUpdated'))
    userRatesList.value = await subsiteAdminAPI.listUserGroupRates(activeTargetUser.value.id)
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to set custom rate'))
  } finally {
    saving.value = false
  }
}

async function removeUserCustomRate(groupId: number): Promise<void> {
  if (!activeTargetUser.value) return
  try {
    await subsiteAdminAPI.deleteUserGroupRate(activeTargetUser.value.id, groupId)
    appStore.showSuccess(t('subsite.workspace.users.rateRemoved'))
    userRatesList.value = await subsiteAdminAPI.listUserGroupRates(activeTargetUser.value.id)
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete custom rate'))
  }
}

function openUserTransferDialog(u: SubsiteDownstreamUserItem): void {
  transferTargetUser.value = u
  subUserTransferForm.amount = 10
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
    )
    appStore.showSuccess(t('subsite.workspace.users.transferSuccess', { balance: formatCurrency(res.new_target_balance) }))
    showUserTransferDialog.value = false
    await Promise.all([loadOverview(), loadOwnerUsers(1)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to transfer balance'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void refreshAll()
})
</script>
