<template>
  <div v-if="loading" class="flex justify-center py-12" role="status">
    <span class="h-7 w-7 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />
    <span class="sr-only">{{ t('common.loading') }}</span>
  </div>
  <template v-else-if="detail">
    <div class="pearl-affiliate-layout">
      <section class="pearl-account-surface pearl-affiliate-invite">
        <div class="pearl-affiliate-head">
          <h2>{{ t('affiliate.inviteLink') }}</h2>
          <div class="pearl-affiliate-inline-actions">
            <button
              v-if="showRebatesAction"
              type="button"
              class="btn btn-secondary btn-sm"
              @click="emit('open-rebates')"
            >
              <ReceiptText :size="14" />
              {{ t('nav.cashbackHistory') }}
            </button>
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              :disabled="loading || transferring"
              @click="loadAffiliateDetail()"
            >
              <Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" />
              {{ t('common.refresh') }}
            </button>
          </div>
        </div>
        <div class="pearl-affiliate-code-fields">
          <div>
            <p class="pearl-account-kicker mb-2">{{ t('affiliate.yourCode') }}</p>
            <div class="pearl-affiliate-code-field">
              <code :title="detail.aff_code">{{ detail.aff_code }}</code>
              <span class="ui-copy" :data-state="copiedField === 'code' ? 'copied' : 'idle'">
                <button type="button" class="btn btn-secondary ui-button" @click="copyCode">
                  <svg class="ui-copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline v-if="copiedField === 'code'" points="20 6 9 17 4 12" />
                    <template v-else>
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </template>
                  </svg>
                  {{ copiedField === 'code' ? t('common.copied') : t('affiliate.copyCode') }}
                </button>
              </span>
            </div>
          </div>
          <div>
            <p class="pearl-account-kicker mb-2">{{ t('affiliate.inviteLink') }}</p>
            <div class="pearl-affiliate-code-field">
              <code :title="inviteLink">{{ inviteLink }}</code>
              <span class="ui-copy" :data-state="copiedField === 'link' ? 'copied' : 'idle'">
                <button type="button" class="btn btn-secondary ui-button" @click="copyInviteLink">
                  <svg class="ui-copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline v-if="copiedField === 'link'" points="20 6 9 17 4 12" />
                    <template v-else>
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </template>
                  </svg>
                  {{ copiedField === 'link' ? t('common.copied') : t('affiliate.copyLink') }}
                </button>
              </span>
            </div>
          </div>
        </div>
        <details class="pearl-affiliate-rules">
          <summary>{{ t('affiliate.tips.title') }}</summary>
          <ul>
            <li>{{ t('affiliate.tips.line1') }}</li>
            <li>{{ t('affiliate.tips.line2', { rate: `${formattedRebateRate}%` }) }}</li>
            <li>{{ t('affiliate.tips.line3') }}</li>
            <li v-if="detail.aff_frozen_quota > 0">{{ t('affiliate.tips.line4') }}</li>
          </ul>
        </details>
      </section>
      <section class="pearl-affiliate-summary">
        <p>{{ t('affiliate.stats.availableQuota') }}</p>
        <strong>{{ formatCurrency(detail.aff_quota) }}</strong>
        <dl>
          <div><dt>{{ t('affiliate.stats.rebateRate') }}</dt><dd>{{ formattedRebateRate }}%</dd></div>
          <div><dt>{{ t('affiliate.stats.invitedUsers') }}</dt><dd>{{ formatCount(detail.aff_count) }}</dd></div>
          <div><dt>{{ t('affiliate.stats.totalQuota') }}</dt><dd>{{ formatCurrency(detail.aff_history_quota) }}</dd></div>
          <div v-if="detail.aff_frozen_quota > 0"><dt>{{ t('affiliate.stats.frozenQuota') }}</dt><dd>{{ formatCurrency(detail.aff_frozen_quota) }}</dd></div>
        </dl>
        <button type="button" class="btn btn-primary" :disabled="transferring || detail.aff_quota <= 0" @click="transferQuota">
          <Icon v-if="transferring" name="refresh" size="sm" class="animate-spin" />
          <Icon v-else name="dollar" size="sm" />
          <span>{{ transferring ? t('affiliate.transfer.transferring') : t('affiliate.transfer.button') }}</span>
        </button>
        <small v-if="detail.aff_quota <= 0">{{ t('affiliate.transfer.empty') }}</small>
      </section>
    </div>
    <section class="pearl-account-surface">
      <header class="pearl-account-section-heading">
        <h2>{{ t('affiliate.invitees.title') }}</h2>
        <span>{{ detail.invitees.length }}</span>
      </header>
      <div v-if="!detail.invitees.length" class="pearl-empty-cta">
        <p class="text-sm font-medium text-[var(--text)]">{{ t('affiliate.invitees.empty') }}</p>
        <div class="pearl-empty-cta-actions">
          <button type="button" class="btn btn-primary btn-sm" @click="copyInviteLink">
            <Icon name="copy" size="sm" />
            {{ t('affiliate.copyLink') }}
          </button>
        </div>
      </div>
      <div v-else class="pearl-affiliate-table">
        <table class="text-left">
          <thead>
            <tr>
              <th>{{ t('affiliate.invitees.columns.email') }}</th>
              <th>{{ t('affiliate.invitees.columns.username') }}</th>
              <th class="text-right">{{ t('affiliate.invitees.columns.rebate') }}</th>
              <th>{{ t('affiliate.invitees.columns.joinedAt') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in detail.invitees" :key="item.user_id">
              <td>{{ item.email || '—' }}</td>
              <td>{{ item.username || '—' }}</td>
              <td class="text-right font-medium text-emerald-600 dark:text-emerald-400">{{ formatCurrency(item.total_rebate) }}</td>
              <td>{{ formatDateTime(item.created_at) || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>
  <div v-else class="pearl-account-error-state" role="alert">
    <span>{{ t('affiliate.loadFailed') }}</span>
    <button type="button" class="btn btn-secondary" @click="loadAffiliateDetail()">{{ t('common.tryAgain') }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ReceiptText } from '@lucide/vue'
import Icon from '@/components/icons/Icon.vue'
import userAPI from '@/api/user'
import type { UserAffiliateDetail } from '@/types'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useClipboard } from '@/composables/useClipboard'
import { formatCurrency, formatDateTime } from '@/utils/format'
import { extractApiErrorMessage } from '@/utils/apiError'

withDefaults(defineProps<{ showRebatesAction?: boolean }>(), { showRebatesAction: false })
const emit = defineEmits<{ 'open-rebates': [] }>()

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()

const loading = ref(true)
const transferring = ref(false)
const detail = ref<UserAffiliateDetail | null>(null)
const copiedField = ref<'' | 'code' | 'link'>('')
let copiedFieldTimer: ReturnType<typeof setTimeout> | undefined

function markCopied(field: 'code' | 'link') {
  copiedField.value = field
  if (copiedFieldTimer) clearTimeout(copiedFieldTimer)
  copiedFieldTimer = setTimeout(() => {
    if (copiedField.value === field) copiedField.value = ''
  }, 2000)
}

const inviteLink = computed(() => {
  if (!detail.value) return ''
  if (typeof window === 'undefined') return `/register?aff=${encodeURIComponent(detail.value.aff_code)}`
  return `${window.location.origin}/register?aff=${encodeURIComponent(detail.value.aff_code)}`
})

const formattedRebateRate = computed(() => {
  const v = detail.value?.effective_rebate_rate_percent ?? 0
  const rounded = Math.round(v * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString()
})

function formatCount(value: number): string {
  return value.toLocaleString()
}

async function loadAffiliateDetail(silent = false): Promise<void> {
  if (!silent) loading.value = true
  try {
    detail.value = await userAPI.getAffiliateDetail()
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.loadFailed')))
  } finally {
    if (!silent) loading.value = false
  }
}

async function copyCode(): Promise<void> {
  if (!detail.value?.aff_code) return
  const ok = await copyToClipboard(detail.value.aff_code, t('affiliate.codeCopied'))
  if (ok) markCopied('code')
}

async function copyInviteLink(): Promise<void> {
  if (!inviteLink.value) return
  const ok = await copyToClipboard(inviteLink.value, t('affiliate.linkCopied'))
  if (ok) markCopied('link')
}

async function transferQuota(): Promise<void> {
  if (!detail.value || detail.value.aff_quota <= 0 || transferring.value) return
  transferring.value = true
  try {
    const resp = await userAPI.transferAffiliateQuota()
    appStore.showSuccess(t('affiliate.transfer.success', { amount: formatCurrency(resp.transferred_quota) }))
    await Promise.all([
      loadAffiliateDetail(true),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('affiliate.transferFailed')))
  } finally {
    transferring.value = false
  }
}

defineExpose({ refresh: () => loadAffiliateDetail(), loading, transferring })

onMounted(() => {
  void loadAffiliateDetail()
})
onBeforeUnmount(() => {
  if (copiedFieldTimer) clearTimeout(copiedFieldTimer)
})
</script>

<style scoped>
.pearl-affiliate-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.pearl-affiliate-head h2 {
  margin: 0;
}
.pearl-affiliate-inline-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
</style>
