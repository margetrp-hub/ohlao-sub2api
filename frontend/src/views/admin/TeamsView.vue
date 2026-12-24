<template>
  <AppLayout>
    <TablePageLayout class="pearl-admin-page" surface-kind="teams">
      <template #actions>
        <div class="pearl-admin-command-group pearl-admin-command-grid flex flex-wrap gap-2">
          <button class="btn btn-secondary" :disabled="loading" @click="refreshCurrentTab">
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('team.admin.refresh') }}</span>
          </button>
          <button class="btn btn-primary" @click="openCreateModal">
            <Plus :size="15" />
            <span>{{ t('team.admin.createTeamBtn') }}</span>
          </button>
        </div>
      </template>

      <template #summary>
        <div class="pearl-kpi-strip">
          <button type="button" class="pearl-kpi-card text-left transition hover:border-[var(--accent)]" @click="switchTab('teams')">
            <span>{{ t('team.admin.tabs.teams') }}</span>
            <strong>{{ teams.length }}</strong>
            <small>{{ t('team.statuses.active') }} {{ teamSummary.activeCount }}</small>
          </button>
          <button type="button" class="pearl-kpi-card text-left transition hover:border-[var(--accent)]" :class="teamSummary.pendingApps > 0 ? 'is-warning' : ''" @click="switchTab('applications')">
            <span>{{ t('team.admin.tabs.applications') }}</span>
            <strong>{{ teamSummary.pendingApps }}</strong>
            <small>{{ t('team.statuses.pending') }}</small>
          </button>
          <div class="pearl-kpi-card">
            <span>{{ t('team.admin.cols.members') }}</span>
            <strong>{{ teamSummary.totalMembers }}</strong>
            <small>{{ t('team.admin.cols.team') }}</small>
          </div>
          <div class="pearl-kpi-card is-accent">
            <span>{{ t('team.admin.cols.cost') }}</span>
            <strong>${{ teamSummary.monthCost.toFixed(2) }}</strong>
            <small>${{ teamSummary.todayCost.toFixed(2) }} / 24h</small>
          </div>
        </div>
      </template>

      <template #filters>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="pearl-segment-switch" role="tablist">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              type="button"
              :aria-pressed="activeTab === tab.id"
              @click="switchTab(tab.id)"
            >
              {{ tab.label }}
              <span
                v-if="tab.badge && tab.badge > 0"
                class="badge badge-warning ml-1.5 px-1.5 py-0.5 text-[11px] font-semibold"
              >
                {{ tab.badge }}
              </span>
            </button>
          </div>
          <div v-if="activeTab !== 'config'" class="flex flex-wrap items-center gap-2">
            <input
              v-model="filters.search"
              type="text"
              class="input w-72 min-w-[270px]"
              :placeholder="t('team.admin.filters.searchPlaceholder')"
              @keyup.enter="refreshCurrentTab"
            />
            <select v-model="filters.status" class="input w-36" @change="refreshCurrentTab">
              <option value="">{{ t('team.admin.filters.allStatuses') }}</option>
              <template v-if="activeTab === 'teams'">
                <option value="active">{{ t('team.statuses.active') }}</option>
                <option value="suspended">{{ t('team.statuses.suspended') }}</option>
                <option value="closed">{{ t('team.statuses.closed') }}</option>
              </template>
              <template v-else>
                <option value="pending">{{ t('team.statuses.pending') }}</option>
                <option value="approved">{{ t('team.statuses.approved') }}</option>
                <option value="rejected">{{ t('team.statuses.rejected') }}</option>
              </template>
            </select>
          </div>
        </div>
      </template>

      <template #table>
        <!-- Tab 1: Teams Table -->
        <div v-if="activeTab === 'teams'" class="overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--pearl-divider,var(--border))] text-sm">
            <thead class="bg-[var(--surface-soft)] text-left text-xs text-[var(--muted)]">
              <tr>
                <th class="pl-5 pr-4 py-3 font-medium">{{ t('team.admin.cols.team') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.balance') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.discount') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.members') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.cost') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.status') }}</th>
                <th class="pl-4 pr-5 py-3 text-right font-medium">{{ t('team.admin.cols.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--pearl-divider,var(--border))]">
              <tr v-if="!teams.length">
                <td colspan="7" class="px-5 py-14 text-center">
                  <div class="mx-auto flex max-w-sm flex-col items-center gap-3">
                    <p class="text-sm font-medium text-[var(--text)]">{{ loading ? t('common.loading') : t('common.noData') }}</p>
                    <button v-if="!loading" type="button" class="btn btn-primary btn-sm" @click="openCreateModal">
                      <Plus :size="14" />
                      <span>{{ t('team.admin.createTeamBtn') }}</span>
                    </button>
                  </div>
                </td>
              </tr>
              <tr v-for="tm in teams" :key="tm.id" class="hover:bg-[var(--surface-soft)]/50">
                <td class="pl-5 pr-4 py-3">
                  <p class="font-medium text-[var(--text)]">{{ tm.name }}</p>
                  <p class="text-xs text-[var(--muted)]">{{ tm.owner_email || `#${tm.owner_user_id}` }}</p>
                </td>
                <td class="px-4 py-3 font-mono font-semibold" style="color: var(--accent);">
                  ${{ tm.owner_balance.toFixed(2) }}
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ tm.discount_rate.toFixed(2) }}</td>
                <td class="px-4 py-3 font-mono text-xs">{{ tm.member_count ?? 0 }} / {{ tm.max_members }}</td>
                <td class="px-4 py-3 font-mono text-xs">${{ tm.today_cost.toFixed(4) }} / ${{ tm.month_cost.toFixed(2) }}</td>
                <td class="px-4 py-3">
                  <span
                    class="badge rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="tm.status === 'active' ? 'badge-success' : 'badge-warning'"
                  >
                    {{ t(`team.statuses.${tm.status}`) }}
                  </span>
                </td>
                <td class="pl-4 pr-5 py-3 text-right">
                  <button class="btn btn-secondary btn-sm" @click="openEditTeam(tm)">
                    <Edit3 :size="13" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 2: Applications -->
        <div v-else-if="activeTab === 'applications'" class="overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--pearl-divider,var(--border))] text-sm">
            <thead class="bg-[var(--surface-soft)] text-left text-xs text-[var(--muted)]">
              <tr>
                <th class="pl-5 pr-4 py-3 font-medium">{{ t('team.admin.cols.applicant') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.qualification') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.reason') }}</th>
                <th class="px-4 py-3 font-medium">{{ t('team.admin.cols.appStatus') }}</th>
                <th class="pl-4 pr-5 py-3 text-right font-medium">{{ t('team.admin.cols.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--pearl-divider,var(--border))]">
              <tr v-if="!applications.length">
                <td colspan="5" class="px-5 py-14 text-center text-sm text-[var(--muted)]">
                  {{ loading ? t('common.loading') : t('common.noData') }}
                </td>
              </tr>
              <tr v-for="app in applications" :key="app.id" class="hover:bg-[var(--surface-soft)]/50">
                <td class="pl-5 pr-4 py-3">
                  <p class="font-medium text-[var(--text)]">{{ app.team_name }}</p>
                  <p class="text-xs text-[var(--muted)]">{{ app.user_email || `#${app.user_id}` }}</p>
                </td>
                <td class="px-4 py-3 text-xs">
                  <span>{{ qualificationTypeLabel(app.qualification_type) }}</span>
                  <span class="font-mono"> · ${{ app.fee_amount.toFixed(2) }}</span>
                </td>
                <td class="px-4 py-3 max-w-xs truncate text-xs text-[var(--muted)]">
                  {{ app.apply_reason || '-' }}
                </td>
                <td class="px-4 py-3">
                  <span
                    class="badge rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="
                      app.status === 'approved'
                        ? 'badge-success'
                        : app.status === 'rejected'
                          ? 'badge-danger'
                          : 'badge-warning'
                    "
                  >
                    {{ t(`team.statuses.${app.status}`) }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">
                  <div v-if="app.status === 'pending'" class="inline-flex items-center gap-1.5">
                    <button class="btn btn-primary btn-sm" @click="openApproveModal(app)">
                      <CheckCircle2 :size="13" />
                    </button>
                    <button
                      class="btn btn-secondary btn-sm"
                      style="color: var(--danger);"
                      @click="openRejectModal(app)"
                    >
                      <XCircle :size="13" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 3: Config -->
        <div v-else class="max-w-2xl space-y-5 p-5">
          <div class="flex items-center justify-between gap-4">
            <div>
              <p class="text-sm font-medium text-[var(--text)]">{{ t('team.admin.config.selfApplyEnabled') }}</p>
              <p class="text-xs text-[var(--muted)]">{{ t('team.admin.config.selfApplyEnabledHint') }}</p>
            </div>
            <Toggle v-model="configForm.enabled" />
          </div>
          <div class="flex items-center justify-between gap-4 border-t border-[var(--border)] pt-4">
            <div>
              <p class="text-sm font-medium text-[var(--text)]">{{ t('team.admin.config.autoApprove') }}</p>
              <p class="text-xs text-[var(--muted)]">{{ t('team.admin.config.autoApproveHint') }}</p>
            </div>
            <Toggle v-model="configForm.auto_approve" />
          </div>
          <div class="grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.config.minRechargeLabel') }}</label>
              <input v-model.number="configForm.min_total_recharged" type="number" min="0" step="10" class="input w-full" />
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.config.balanceFeeLabel') }}</label>
              <input v-model.number="configForm.balance_fee" type="number" min="0" step="1" class="input w-full" />
            </div>
          </div>
          <button class="btn btn-primary" :disabled="submitting" @click="saveConfig">
            {{ t('team.admin.config.saveBtn') }}
          </button>
        </div>
      </template>
    </TablePageLayout>

    <!-- Create Team Modal -->
    <BaseDialog :show="showCreateModal" :title="t('team.admin.createModal.title')" @close="showCreateModal = false">
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.createModal.ownerEmailLabel') }} *</label>
          <input v-model="createForm.owner_email" type="email" class="input w-full" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.createModal.nameLabel') }} *</label>
          <input v-model="createForm.name" type="text" class="input w-full" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.createModal.descLabel') }}</label>
          <textarea v-model="createForm.description" rows="2" class="input w-full" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.createModal.discountLabel') }}</label>
            <input v-model.number="createForm.discount_rate" type="number" min="0.5" max="1" step="0.01" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.createModal.maxMembersLabel') }}</label>
            <input v-model.number="createForm.max_members" type="number" min="1" max="500" class="input w-full" />
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showCreateModal = false">{{ t('common.cancel') }}</button>
        <button
          class="btn btn-primary"
          :disabled="submitting || !createForm.owner_email.trim() || !createForm.name.trim()"
          @click="handleCreateTeam"
        >
          {{ t('team.admin.createModal.submit') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Edit Team Modal -->
    <BaseDialog :show="Boolean(editingTeam)" :title="t('team.admin.editModal.title')" @close="editingTeam = null">
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.editModal.statusLabel') }}</label>
          <select v-model="editForm.status" class="input w-full">
            <option value="active">{{ t('team.statuses.active') }}</option>
            <option value="suspended">{{ t('team.statuses.suspended') }}</option>
            <option value="closed">{{ t('team.statuses.closed') }}</option>
          </select>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.editModal.discountLabel') }}</label>
            <input v-model.number="editForm.discount_rate" type="number" min="0.5" max="1" step="0.01" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.editModal.maxMembersLabel') }}</label>
            <input v-model.number="editForm.max_members" type="number" min="1" max="500" class="input w-full" />
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="editingTeam = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="submitting" @click="handleSaveTeam">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>

    <!-- Approve Application Modal -->
    <BaseDialog :show="Boolean(approvingApp)" :title="t('team.admin.approveModal.title')" @close="approvingApp = null">
      <div class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.approveModal.discountLabel') }}</label>
            <input v-model.number="approveForm.discount_rate" type="number" min="0.5" max="1" step="0.01" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.approveModal.maxMembersLabel') }}</label>
            <input v-model.number="approveForm.max_members" type="number" min="1" max="500" class="input w-full" />
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.approveModal.noteLabel') }}</label>
          <input v-model="approveForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="approvingApp = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="submitting" @click="handleApproveApp">{{ t('team.admin.approveModal.submit') }}</button>
      </template>
    </BaseDialog>

    <!-- Reject Application Modal -->
    <BaseDialog :show="Boolean(rejectingApp)" :title="t('team.admin.rejectModal.title')" @close="rejectingApp = null">
      <div>
        <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.admin.rejectModal.noteLabel') }}</label>
        <textarea v-model="rejectNote" rows="3" class="input w-full" />
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="rejectingApp = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-danger" :disabled="submitting" @click="handleRejectApp">
          {{ t('team.admin.rejectModal.submit') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckCircle2, Edit3, Plus, RefreshCw, XCircle } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import adminTeamsAPI from '@/api/admin/teams'
import type { EnterpriseTeam, TeamApplication } from '@/api/teams'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const appStore = useAppStore()

const activeTab = ref<'teams' | 'applications' | 'config'>('teams')
const loading = ref(false)
const submitting = ref(false)

const filters = reactive({ search: '', status: '' })
const teams = ref<EnterpriseTeam[]>([])
const applications = ref<TeamApplication[]>([])
const configForm = reactive({
  enabled: true,
  auto_approve: false,
  min_total_recharged: 500,
  balance_fee: 99,
})

const showCreateModal = ref(false)
const createForm = reactive({
  owner_email: '',
  name: '',
  description: '',
  discount_rate: 1.0,
  max_members: 20,
})

const editingTeam = ref<EnterpriseTeam | null>(null)
const editForm = reactive({ status: 'active', discount_rate: 1.0, max_members: 20 })

const approvingApp = ref<TeamApplication | null>(null)
const approveForm = reactive({ note: '', discount_rate: 1.0, max_members: 20 })

const rejectingApp = ref<TeamApplication | null>(null)
const rejectNote = ref('')

const teamSummary = computed(() => {
  let activeCount = 0
  let totalMembers = 0
  let todayCost = 0
  let monthCost = 0
  for (const tm of teams.value) {
    if (tm.status === 'active') activeCount += 1
    totalMembers += Number(tm.member_count ?? 0)
    todayCost += Number(tm.today_cost ?? 0)
    monthCost += Number(tm.month_cost ?? 0)
  }
  const pendingApps = applications.value.filter(a => a.status === 'pending').length
  return { activeCount, totalMembers, todayCost, monthCost, pendingApps }
})

const tabs = computed(() => [
  { id: 'teams' as const, label: t('team.admin.tabs.teams'), badge: 0 },
  { id: 'applications' as const, label: t('team.admin.tabs.applications'), badge: teamSummary.value.pendingApps },
  { id: 'config' as const, label: t('team.admin.tabs.config'), badge: 0 },
])

async function loadTeams(): Promise<void> {
  loading.value = true
  try {
    const res = await adminTeamsAPI.listTeams({
      page: 1,
      page_size: 50,
      status: filters.status || undefined,
      search: filters.search.trim() || undefined,
    })
    teams.value = res.items || []
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load teams'))
  } finally {
    loading.value = false
  }
}

async function loadApplications(): Promise<void> {
  loading.value = true
  try {
    const res = await adminTeamsAPI.listApplications({
      page: 1,
      page_size: 50,
      status: filters.status || undefined,
      search: filters.search.trim() || undefined,
    })
    applications.value = res.items || []
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load applications'))
  } finally {
    loading.value = false
  }
}

async function loadConfig(): Promise<void> {
  loading.value = true
  try {
    const cfg = await adminTeamsAPI.getConfig()
    configForm.enabled = cfg.enabled
    configForm.auto_approve = cfg.auto_approve
    configForm.min_total_recharged = cfg.min_total_recharged
    configForm.balance_fee = cfg.balance_fee
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load team config'))
  } finally {
    loading.value = false
  }
}

async function refreshCurrentTab(): Promise<void> {
  if (activeTab.value === 'teams') await loadTeams()
  else if (activeTab.value === 'applications') await loadApplications()
  else await loadConfig()
}

function switchTab(tab: 'teams' | 'applications' | 'config'): void {
  activeTab.value = tab
  filters.status = ''
  void refreshCurrentTab()
}

function openCreateModal(): void {
  createForm.owner_email = ''
  createForm.name = ''
  createForm.description = ''
  createForm.discount_rate = 1.0
  createForm.max_members = 20
  showCreateModal.value = true
}

async function handleCreateTeam(): Promise<void> {
  submitting.value = true
  try {
    await adminTeamsAPI.createTeam({
      owner_email: createForm.owner_email.trim(),
      name: createForm.name.trim(),
      description: createForm.description.trim(),
      discount_rate: Number(createForm.discount_rate) || 1.0,
      max_members: Number(createForm.max_members) || 20,
    })
    showCreateModal.value = false
    appStore.showSuccess(t('team.admin.createModal.createSuccess'))
    activeTab.value = 'teams'
    await loadTeams()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to create team'))
  } finally {
    submitting.value = false
  }
}

function openEditTeam(tm: EnterpriseTeam): void {
  editingTeam.value = tm
  editForm.status = tm.status
  editForm.discount_rate = tm.discount_rate
  editForm.max_members = tm.max_members
}

async function handleSaveTeam(): Promise<void> {
  if (!editingTeam.value) return
  submitting.value = true
  try {
    await adminTeamsAPI.updateTeam(editingTeam.value.id, {
      status: editForm.status,
      discount_rate: Number(editForm.discount_rate),
      max_members: Number(editForm.max_members),
    })
    editingTeam.value = null
    appStore.showSuccess(t('team.admin.editModal.saveSuccess'))
    await loadTeams()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update team'))
  } finally {
    submitting.value = false
  }
}

function openApproveModal(app: TeamApplication): void {
  approvingApp.value = app
  approveForm.note = ''
  approveForm.discount_rate = 1.0
  approveForm.max_members = 20
}

async function handleApproveApp(): Promise<void> {
  if (!approvingApp.value) return
  submitting.value = true
  try {
    await adminTeamsAPI.approveApplication(approvingApp.value.id, {
      note: approveForm.note.trim(),
      discount_rate: Number(approveForm.discount_rate) || 1.0,
      max_members: Number(approveForm.max_members) || 20,
    })
    approvingApp.value = null
    appStore.showSuccess(t('team.admin.approveModal.success'))
    await Promise.all([loadApplications(), loadTeams()])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to approve application'))
  } finally {
    submitting.value = false
  }
}

function openRejectModal(app: TeamApplication): void {
  rejectingApp.value = app
  rejectNote.value = ''
}

async function handleRejectApp(): Promise<void> {
  if (!rejectingApp.value) return
  submitting.value = true
  try {
    await adminTeamsAPI.rejectApplication(rejectingApp.value.id, rejectNote.value.trim())
    rejectingApp.value = null
    appStore.showSuccess(t('team.admin.rejectModal.success'))
    await loadApplications()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to reject application'))
  } finally {
    submitting.value = false
  }
}

async function saveConfig(): Promise<void> {
  submitting.value = true
  try {
    await adminTeamsAPI.updateConfig({ ...configForm })
    appStore.showSuccess(t('team.admin.config.saveSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save config'))
  } finally {
    submitting.value = false
  }
}

function qualificationTypeLabel(type: string): string {
  switch ((type || '').toLowerCase()) {
    case 'recharge':
    case 'cumulative_recharge':
      return t('admin.teams.qualificationTypes.cumulativeRecharge')
    case 'balance_fee':
    case 'fee':
      return t('admin.teams.qualificationTypes.balanceFee')
    case 'admin':
    case 'admin_direct':
      return t('admin.teams.qualificationTypes.adminDirect')
    default:
      return type || '—'
  }
}

onMounted(() => {
  void loadTeams()
})
</script>
