<template>
  <AppLayout>
    <PearlAccountPage :title="t('ipWhitelist.title')">
      <template #actions>
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="loading"
          @click="loadOverview"
        >
          <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
          <span>{{ t('ipWhitelist.refresh') }}</span>
        </button>
      </template>

      <div class="space-y-4">
        <p class="text-sm text-[var(--muted)]">{{ t('ipWhitelist.subtitle') }}</p>

        <div
          v-if="!loading && !overview.enabled"
          class="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
        >
          {{ t('ipWhitelist.disabledBanner') }}
        </div>

        <!-- 配额概览 -->
        <div class="card p-5">
          <div class="mb-4 flex items-center gap-2">
            <ShieldCheck :size="18" class="text-primary-500" />
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">
              {{ t('ipWhitelist.quotaTitle') }}
            </h2>
          </div>

          <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-lg bg-gray-50 p-3 dark:bg-dark-900/50">
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ t('ipWhitelist.rechargedLabel') }}
              </div>
              <div class="mt-1 font-mono text-lg font-semibold text-gray-900 dark:text-white">
                {{ formatRecharged(overview.total_recharged) }}
              </div>
            </div>
            <div class="rounded-lg bg-gray-50 p-3 dark:bg-dark-900/50">
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ t('ipWhitelist.autoQuotaLabel') }}
              </div>
              <div class="mt-1 font-mono text-lg font-semibold text-gray-900 dark:text-white">
                {{ overview.auto_quota }} / {{ overview.max_slots_per_user }}
              </div>
            </div>
            <div class="rounded-lg bg-gray-50 p-3 dark:bg-dark-900/50">
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ t('ipWhitelist.approvedLabel') }}
              </div>
              <div class="mt-1 font-mono text-lg font-semibold text-emerald-600 dark:text-emerald-400">
                {{ overview.approved_count }}
              </div>
            </div>
            <div class="rounded-lg bg-gray-50 p-3 dark:bg-dark-900/50">
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ t('ipWhitelist.remainingLabel') }}
              </div>
              <div class="mt-1 font-mono text-lg font-semibold text-primary-600 dark:text-primary-400">
                {{ overview.remaining_auto_slots }}
              </div>
            </div>
          </div>

          <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
            <template v-if="overview.recharge_per_slot > 0">
              {{
                t('ipWhitelist.ruleHintAuto', {
                  perSlot: formatRecharged(overview.recharge_per_slot),
                  maxSlots: overview.max_slots_per_user,
                })
              }}
            </template>
            <template v-else>
              {{ t('ipWhitelist.ruleHintManualOnly') }}
            </template>
            {{
              overview.allow_manual_review
                ? t('ipWhitelist.manualReviewEnabled')
                : t('ipWhitelist.manualReviewDisabled')
            }}
          </p>
        </div>

        <!-- 提交表单 -->
        <div class="card p-5">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-base font-semibold text-gray-900 dark:text-white">
              {{ t('ipWhitelist.formTitle') }}
            </h2>
            <span
              v-if="overview.current_client_ip"
              class="rounded bg-gray-100 px-2.5 py-1 font-mono text-xs text-gray-600 dark:bg-dark-800 dark:text-gray-300"
            >
              {{ t('ipWhitelist.currentIpDetected', { ip: overview.current_client_ip }) }}
            </span>
          </div>

          <form class="grid grid-cols-1 gap-4 md:grid-cols-[1.2fr_1fr_auto]" @submit.prevent="handleSubmit">
            <div>
              <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                {{ t('ipWhitelist.ipLabel') }}
              </label>
              <div class="flex gap-2">
                <input
                  v-model.trim="form.ip"
                  data-testid="user-whitelist-ip-input"
                  type="text"
                  class="input flex-1 font-mono text-sm"
                  :placeholder="t('ipWhitelist.ipPlaceholder')"
                  :disabled="!overview.enabled || submitting"
                />
                <button
                  v-if="overview.current_client_ip"
                  type="button"
                  data-testid="user-whitelist-use-current"
                  class="btn btn-secondary btn-sm shrink-0"
                  :disabled="!overview.enabled || submitting"
                  @click="fillCurrentIp"
                >
                  {{ t('ipWhitelist.useCurrentIp') }}
                </button>
              </div>
            </div>

            <div>
              <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                {{ t('ipWhitelist.noteLabel') }}
              </label>
              <input
                v-model.trim="form.note"
                data-testid="user-whitelist-note-input"
                type="text"
                maxlength="80"
                class="input w-full text-sm"
                :placeholder="t('ipWhitelist.notePlaceholder')"
                :disabled="!overview.enabled || submitting"
              />
            </div>

            <div class="flex items-end">
              <button
                type="submit"
                data-testid="user-whitelist-submit"
                class="btn btn-primary w-full md:w-auto"
                :disabled="!overview.enabled || submitting || !form.ip"
              >
                <Plus :size="15" />
                <span>
                  {{
                    submitting
                      ? t('ipWhitelist.submitting')
                      : overview.remaining_auto_slots > 0
                        ? t('ipWhitelist.submitAuto')
                        : t('ipWhitelist.submitPending')
                  }}
                </span>
              </button>
            </div>
          </form>
        </div>

        <!-- 提交记录 -->
        <div class="card p-5">
          <h2 class="mb-4 text-base font-semibold text-gray-900 dark:text-white">
            {{ t('ipWhitelist.listTitle') }}
          </h2>

          <div v-if="overview.entries.length === 0" class="py-8 text-center text-sm text-gray-400">
            {{ t('ipWhitelist.empty') }}
          </div>

          <div v-else class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200 text-sm dark:divide-dark-700">
              <thead class="bg-gray-50 dark:bg-dark-900/50">
                <tr>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colIp') }}
                  </th>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colNote') }}
                  </th>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colStatus') }}
                  </th>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colApprovalMode') }}
                  </th>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colCloudflare') }}
                  </th>
                  <th class="px-3 py-2.5 text-left text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colTime') }}
                  </th>
                  <th class="px-3 py-2.5 text-right text-xs font-medium text-gray-500">
                    {{ t('ipWhitelist.colActions') }}
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-dark-700">
                <tr v-for="entry in overview.entries" :key="entry.id">
                  <td class="px-3 py-2.5 font-mono font-medium text-gray-900 dark:text-white">
                    {{ entry.ip }}
                  </td>
                  <td class="max-w-[200px] truncate px-3 py-2.5 text-gray-600 dark:text-gray-300">
                    {{ entry.note || '-' }}
                  </td>
                  <td class="px-3 py-2.5">
                    <span
                      class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium"
                      :class="statusClass(entry.status)"
                    >
                      {{ statusLabel(entry.status) }}
                    </span>
                  </td>
                  <td class="px-3 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                    {{ entry.auto_approved ? t('ipWhitelist.modeAuto') : t('ipWhitelist.modeManual') }}
                  </td>
                  <td class="px-3 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                    {{ entry.cf_rule_id ? t('ipWhitelist.cfSynced') : t('ipWhitelist.cfLocalOnly') }}
                  </td>
                  <td class="px-3 py-2.5 text-xs text-gray-500 dark:text-gray-400">
                    {{ formatDateTime(entry.created_at) }}
                  </td>
                  <td class="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      :disabled="deletingId === entry.id"
                      @click="handleDelete(entry.id)"
                    >
                      <Trash2 :size="13" />
                      <span>
                        {{
                          entry.status === 'pending'
                            ? t('ipWhitelist.withdrawBtn')
                            : t('ipWhitelist.deleteBtn')
                        }}
                      </span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, RefreshCw, ShieldCheck, Trash2 } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'
import {
  deleteMyIPWhitelist,
  getMyIPWhitelist,
  submitMyIPWhitelist,
  type UserIPWhitelistOverview,
} from '@/api/user/ipWhitelist'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const submitting = ref(false)
const deletingId = ref('')

const overview = reactive<UserIPWhitelistOverview>({
  enabled: true,
  recharge_per_slot: 100,
  max_slots_per_user: 5,
  allow_manual_review: true,
  total_recharged: 0,
  auto_quota: 0,
  approved_count: 0,
  pending_count: 0,
  remaining_auto_slots: 0,
  current_client_ip: '',
  entries: [],
})

const form = reactive({
  ip: '',
  note: '',
})

function applyOverview(next: UserIPWhitelistOverview) {
  Object.assign(overview, next)
  overview.entries = Array.isArray(next.entries) ? next.entries : []
}

async function loadOverview() {
  loading.value = true
  try {
    const res = await getMyIPWhitelist()
    if (res) applyOverview(res)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, '加载 IP 白名单状态失败'))
  } finally {
    loading.value = false
  }
}

function fillCurrentIp() {
  if (overview.current_client_ip) {
    form.ip = overview.current_client_ip
  }
}

async function handleSubmit() {
  if (!form.ip) return
  submitting.value = true
  try {
    const res = await submitMyIPWhitelist({
      ip: form.ip,
      note: form.note,
    })
    if (res?.overview) applyOverview(res.overview)
    form.ip = ''
    form.note = ''
    appStore.showSuccess(
      res?.entry?.status === 'approved'
        ? t('ipWhitelist.submitApprovedSuccess')
        : t('ipWhitelist.submitPendingSuccess'),
    )
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, '提交白名单申请失败'))
  } finally {
    submitting.value = false
  }
}

async function handleDelete(id: string) {
  deletingId.value = id
  try {
    const next = await deleteMyIPWhitelist(id)
    if (next) applyOverview(next)
    appStore.showSuccess(t('ipWhitelist.deleteSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, '删除白名单失败'))
  } finally {
    deletingId.value = ''
  }
}

function formatRecharged(val: number) {
  return Number(val || 0).toFixed(2)
}

function statusClass(status: string) {
  if (status === 'approved') {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
  }
  if (status === 'pending') {
    return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
  }
  return 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300'
}

function statusLabel(status: string) {
  if (status === 'approved') return t('ipWhitelist.statusApproved')
  if (status === 'pending') return t('ipWhitelist.statusPending')
  return t('ipWhitelist.statusRejected')
}

onMounted(() => {
  loadOverview()
})
</script>
