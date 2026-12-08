<template>
  <AppLayout>
    <TablePageLayout class="pearl-admin-page" surface-kind="tickets">
      <template #actions>
        <div class="pearl-admin-command-group pearl-admin-command-grid">
          <button class="btn btn-secondary" :disabled="loading" @click="loadTickets(currentPage)">
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('tickets.common.refresh') }}</span>
          </button>
        </div>
      </template>

      <template #summary>
        <!-- Summary Strip（置于筛选栏上方，支持点击快速切换状态） -->
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            class="pearl-account-surface p-4 text-left transition hover:border-[var(--accent)]"
            @click="filters.status = ''; loadTickets(1)"
          >
            <p class="text-xs text-[var(--muted)]">{{ t('tickets.admin.statsTotal') }}</p>
            <p class="mt-1 text-xl font-semibold text-[var(--text)]">{{ summary.total }}</p>
          </button>
          <button
            type="button"
            class="pearl-account-surface p-4 text-left transition hover:border-[var(--accent)]"
            @click="filters.status = filters.status === 'open' ? '' : 'open'; loadTickets(1)"
          >
            <p class="text-xs text-[var(--muted)]">{{ t('tickets.admin.statsOpen') }}</p>
            <p class="mt-1 text-xl font-semibold" style="color: var(--warning);">{{ summary.open }}</p>
          </button>
          <button
            type="button"
            class="pearl-account-surface p-4 text-left transition hover:border-[var(--accent)]"
            @click="filters.status = filters.status === 'in_progress' ? '' : 'in_progress'; loadTickets(1)"
          >
            <p class="text-xs text-[var(--muted)]">{{ t('tickets.admin.statsInProgress') }}</p>
            <p class="mt-1 text-xl font-semibold" style="color: var(--accent);">{{ summary.in_progress }}</p>
          </button>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('tickets.admin.statsUnread') }}</p>
            <p class="mt-1 text-xl font-semibold" style="color: var(--danger);">{{ summary.unread }}</p>
          </div>
        </div>
      </template>

      <template #filters>
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="pearl-segment-switch" role="tablist">
              <button
                v-for="tab in scopeTabs"
                :key="tab.value"
                type="button"
                :aria-pressed="filters.scope === tab.value"
                @click="changeScope(tab.value)"
              >
                {{ tab.label }}
              </button>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <input
                v-model="filters.search"
                type="text"
                class="input w-64"
                :placeholder="t('tickets.common.searchPlaceholder')"
                @keyup.enter="loadTickets(1)"
              />
              <select v-model="filters.status" class="input w-36" @change="loadTickets(1)">
                <option value="">{{ t('tickets.statuses.all') }}</option>
                <option value="open">{{ t('tickets.statuses.open') }}</option>
                <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                <option value="closed">{{ t('tickets.statuses.closed') }}</option>
              </select>
            </div>
          </div>

          <div data-testid="admin-ticket-filter-categories" class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-category=""
              :aria-pressed="filters.category === ''"
              class="rounded-full border px-3 py-1 text-xs font-medium transition"
              :class="
                filters.category === ''
                  ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-primary-400 hover:text-[var(--text)]'
              "
              @click="changeCategory('')"
            >
              {{ t('tickets.common.allCategories') }}
            </button>
            <button
              v-for="cat in categoryOptions"
              :key="cat"
              type="button"
              :data-category="cat"
              :aria-pressed="filters.category === cat"
              class="rounded-full border px-3 py-1 text-xs font-medium transition"
              :class="
                filters.category === cat
                  ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-primary-400 hover:text-[var(--text)]'
              "
              @click="changeCategory(cat)"
            >
              {{ t(`tickets.categories.${cat}`) }}
            </button>
          </div>
        </div>
      </template>

      <template #table>
        <div class="space-y-4 p-4">
          <!-- Split Workspace -->
          <div class="pearl-split-desk">
            <!-- List Column -->
            <div class="flex min-h-[520px] flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <div v-if="loading && tickets.length === 0" class="flex flex-1 items-center justify-center py-12">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>

              <div v-else-if="tickets.length === 0" class="flex flex-1 flex-col items-center justify-center p-6 text-center text-[var(--muted)]">
                <MessageSquare :size="32" class="mb-2 opacity-50" />
                <p class="text-sm">{{ t('tickets.user.empty') }}</p>
              </div>

              <div v-else class="divide-y divide-[var(--border)] overflow-y-auto">
                <button
                  v-for="item in tickets"
                  :key="item.id"
                  type="button"
                  class="w-full px-4 py-3 text-left transition hover:bg-[var(--surface-soft)]"
                  :style="activeTicket?.id === item.id ? 'background: var(--accent-soft);' : undefined"
                  @click="selectTicket(item.id)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-mono text-xs text-[var(--muted)]">{{ item.ticket_no }}</span>
                    <div class="flex items-center gap-1.5">
                      <span
                        v-if="item.escalated_at"
                        class="badge badge-warning rounded-full px-2 py-0.5 text-[10px] font-medium"
                      >
                        {{ t('tickets.admin.escalatedBadge') }}
                      </span>
                      <span class="badge rounded-full px-2 py-0.5 text-[11px] font-medium" :class="statusBadgeClass(item.status)">
                        {{ t(`tickets.statuses.${item.status}`) }}
                      </span>
                    </div>
                  </div>
                  <div class="mt-1 flex items-center gap-1.5">
                    <span
                      v-if="item.staff_unread"
                      class="inline-block h-2 w-2 shrink-0 rounded-full"
                      style="background: var(--danger);"
                    />
                    <p class="truncate text-sm font-medium text-[var(--text)]">{{ item.subject }}</p>
                  </div>
                  <div class="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
                    <span class="truncate">{{ item.user_email || `#${item.user_id}` }}</span>
                    <span class="shrink-0">
                      {{ item.subsite_name ? item.subsite_name : t('tickets.admin.mainSiteLabel') }}
                    </span>
                  </div>
                  <div class="mt-1 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>{{ t(`tickets.categories.${item.category}`) }} · {{ t(`tickets.priorities.${item.priority}`) }}</span>
                    <span>{{ formatDateTime(item.updated_at) }}</span>
                  </div>
                </button>
              </div>

              <div v-if="totalPages > 1" class="mt-auto flex items-center justify-between border-t border-[var(--border)] px-3 py-2 text-xs">
                <button class="btn btn-secondary btn-sm" :disabled="currentPage <= 1" @click="loadTickets(currentPage - 1)">
                  &lt;
                </button>
                <span class="text-[var(--muted)]">{{ currentPage }} / {{ totalPages }}</span>
                <button class="btn btn-secondary btn-sm" :disabled="currentPage >= totalPages" @click="loadTickets(currentPage + 1)">
                  &gt;
                </button>
              </div>
            </div>

            <!-- Detail Column -->
            <div class="flex min-h-[520px] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div v-if="detailLoading" class="flex flex-1 items-center justify-center">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>

              <div v-else-if="!activeTicket" class="flex flex-1 flex-col items-center justify-center text-center text-[var(--muted)]">
                <MessageSquare :size="36" class="mb-3 opacity-40" />
                <p class="text-sm">{{ t('tickets.user.selectTicket') }}</p>
              </div>

              <template v-else>
                <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span class="font-mono text-[var(--muted)]">{{ activeTicket.ticket_no }}</span>
                      <span class="rounded-full bg-gray-100 px-2 py-0.5 text-gray-700 dark:bg-dark-700 dark:text-gray-300">
                        {{
                          activeTicket.subsite_name
                            ? t('tickets.admin.fromSubsite', { name: activeTicket.subsite_name })
                            : t('tickets.admin.mainSiteLabel')
                        }}
                      </span>
                      <span v-if="activeTicket.user_email" class="text-[var(--muted)]">
                        {{ t('tickets.fields.user') }}: {{ activeTicket.user_email }}
                      </span>
                    </div>
                    <h3 class="text-base font-semibold text-[var(--text)]">{{ activeTicket.subject }}</h3>
                    <div v-if="activeTicket.related_order_no || activeTicket.related_request_id" class="flex flex-wrap gap-3 text-xs text-[var(--muted)]">
                      <span v-if="activeTicket.related_order_no">
                        {{ t('tickets.fields.orderNo') }}: <code class="font-mono">{{ activeTicket.related_order_no }}</code>
                      </span>
                      <span v-if="activeTicket.related_request_id">
                        {{ t('tickets.fields.requestId') }}: <code class="font-mono">{{ activeTicket.related_request_id }}</code>
                      </span>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    <select
                      :value="activeTicket.status"
                      class="input w-36"
                      :disabled="submitting"
                      @change="changeTicketStatus(($event.target as HTMLSelectElement).value as TicketStatus)"
                    >
                      <option value="open">{{ t('tickets.statuses.open') }}</option>
                      <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                      <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                      <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                      <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                    </select>
                    <select
                      :value="activeTicket.priority"
                      class="input w-28"
                      :disabled="submitting"
                      @change="changeTicketPriority(($event.target as HTMLSelectElement).value as TicketPriority)"
                    >
                      <option value="low">{{ t('tickets.priorities.low') }}</option>
                      <option value="normal">{{ t('tickets.priorities.normal') }}</option>
                      <option value="high">{{ t('tickets.priorities.high') }}</option>
                      <option value="urgent">{{ t('tickets.priorities.urgent') }}</option>
                    </select>
                  </div>
                </div>

                <div
                  v-if="activeTicket.escalation_note"
                  class="pearl-callout pearl-callout--warning mt-3 px-3 py-2 text-xs"
                >
                  {{ t('tickets.admin.escalateNote', { note: activeTicket.escalation_note }) }}
                </div>

                <TicketInvoiceCard
                  v-if="activeTicket.invoice"
                  :invoice="activeTicket.invoice"
                  show-copy
                  :editable-fee="activeTicket.status !== 'closed'"
                  :saving-fee="savingInvoiceFee"
                  class="mt-3"
                  @save-fee="handleSaveInvoiceFee"
                />

                <!-- Messages -->
                <div class="my-4 flex-1 space-y-3 overflow-y-auto pr-1" style="max-height: 430px;">
                  <div
                    v-for="msg in activeTicket.messages || []"
                    :key="msg.id"
                    class="flex"
                    :class="
                      msg.sender_role === 'admin'
                        ? 'justify-end'
                        : msg.sender_role === 'system'
                          ? 'justify-center'
                          : 'justify-start'
                    "
                  >
                    <div
                      v-if="msg.sender_role === 'system'"
                      class="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-500 dark:bg-dark-700 dark:text-gray-400"
                    >
                      {{ msg.body }} · {{ formatDateTime(msg.created_at) }}
                    </div>
                    <div
                      v-else
                      class="max-w-[85%] rounded-2xl border px-4 py-3 text-sm"
                      :class="
                        msg.is_internal_note
                          ? 'border-dashed border-amber-500/60 bg-amber-500/10 text-[var(--text)]'
                          : msg.sender_role === 'admin'
                            ? 'border-primary-500/30 bg-primary-50/70 text-[var(--text)] dark:bg-primary-950/30'
                            : 'border-[var(--border)] bg-black/[0.02] text-[var(--text)] dark:bg-white/[0.03]'
                      "
                    >
                      <div class="mb-1 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted)]">
                        <div class="flex items-center gap-2">
                          <span class="font-medium">{{ t(`tickets.roles.${msg.sender_role}`) }}</span>
                          <span v-if="msg.sender_email">{{ msg.sender_email }}</span>
                          <span
                            v-if="msg.is_internal_note"
                            class="badge badge-warning rounded px-1.5 py-0.5 text-[10px] font-semibold"
                          >
                            {{ t('tickets.admin.internalNoteBadge') }}
                          </span>
                        </div>
                        <span>{{ formatDateTime(msg.created_at) }}</span>
                      </div>
                      <p class="whitespace-pre-wrap break-words leading-relaxed">{{ msg.body }}</p>
                      <div v-if="msg.attachments && msg.attachments.length > 0" class="mt-2.5 flex flex-wrap gap-2">
                        <TicketAttachmentImage
                          v-for="att in msg.attachments"
                          :key="att.id"
                          :attachment="att"
                          :ticket-id="activeTicket.id"
                          scope="admin"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Reply Form -->
                <div v-if="activeTicket.status !== 'closed'" class="space-y-3 border-t border-[var(--border)] pt-3">
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <label class="flex cursor-pointer items-center gap-2 text-xs" style="color: var(--warning);">
                      <Toggle v-model="replyForm.is_internal_note" />
                      <span>{{ t('tickets.admin.internalNoteLabel') }}</span>
                    </label>
                    <div class="flex items-center gap-2 text-xs">
                      <span class="text-[var(--muted)]">{{ t('tickets.admin.nextStatusLabel') }}</span>
                      <select v-model="replyForm.next_status" class="input w-36">
                        <option value="">{{ t('tickets.admin.keepCurrentStatus') }}</option>
                        <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                        <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                        <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                        <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                      </select>
                    </div>
                  </div>

                  <textarea
                    v-model="replyForm.body"
                    rows="3"
                    class="input w-full"
                    :placeholder="t('tickets.user.replyPlaceholder')"
                    @paste="replyUploaderRef?.handlePaste($event)"
                  />
                  <TicketScreenshotUploader ref="replyUploaderRef" v-model="replyAttachments" />
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      class="btn btn-secondary text-red-600 dark:text-red-400"
                      :disabled="submitting"
                      @click="changeTicketStatus('closed')"
                    >
                      <X :size="14" />
                      <span>{{ t('tickets.admin.closeTicketNow') }}</span>
                    </button>
                    <button
                      class="btn btn-primary"
                      :disabled="submitting || (!replyForm.body.trim() && replyAttachments.length === 0)"
                      @click="submitReply"
                    >
                      <Send :size="14" />
                      <span>{{ t('tickets.user.sendReply') }}</span>
                    </button>
                  </div>
                </div>
                <div
                  v-else
                  class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <LockKeyhole :size="14" />
                    <span>{{ t('tickets.admin.closedBanner') }}</span>
                  </span>
                  <button
                    v-if="activeTicket.category !== 'invoice'"
                    type="button"
                    class="btn btn-secondary"
                    :disabled="submitting"
                    @click="changeTicketStatus('open')"
                  >
                    <RotateCcw :size="14" />
                    <span>{{ t('tickets.admin.reopenTicket') }}</span>
                  </button>
                </div>
              </template>
            </div>
          </div>
        </div>
      </template>
    </TablePageLayout>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LockKeyhole, MessageSquare, RefreshCw, RotateCcw, Send, X } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import Toggle from '@/components/common/Toggle.vue'
import TicketAttachmentImage from '@/components/tickets/TicketAttachmentImage.vue'
import TicketInvoiceCard from '@/components/tickets/TicketInvoiceCard.vue'
import TicketScreenshotUploader from '@/components/tickets/TicketScreenshotUploader.vue'
import adminTicketsAPI from '@/api/admin/tickets'
import type {
  SupportTicket,
  TicketAttachment,
  TicketCategory,
  TicketPriority,
  TicketStatus,
  TicketSummary,
} from '@/api/tickets'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const detailLoading = ref(false)
const submitting = ref(false)
const savingInvoiceFee = ref(false)
const currentPage = ref(1)
const totalPages = ref(1)
const tickets = ref<SupportTicket[]>([])
const activeTicket = ref<SupportTicket | null>(null)
const summary = ref<TicketSummary>({
  total: 0,
  open: 0,
  in_progress: 0,
  waiting_user: 0,
  resolved: 0,
  closed: 0,
  unread: 0,
})

const filters = reactive({
  scope: '',
  search: '',
  status: '',
  category: '',
})

const scopeTabs = computed(() => [
  { value: '', label: t('tickets.admin.scopeAll') },
  { value: 'admin', label: t('tickets.admin.scopeAdmin') },
  { value: 'subsite_owner', label: t('tickets.admin.scopeSubsite') },
])

const categoryOptions: TicketCategory[] = [
  'billing',
  'api_error',
  'account',
  'subsite',
  'invoice',
  'ip_whitelist',
  'other',
]

const replyForm = reactive({
  body: '',
  is_internal_note: false,
  next_status: 'waiting_user' as TicketStatus | '',
})
watch(
  () => replyForm.is_internal_note,
  (isInternal) => {
    replyForm.next_status = isInternal ? '' : 'waiting_user'
  }
)
const replyAttachments = ref<TicketAttachment[]>([])
const replyUploaderRef = ref<InstanceType<typeof TicketScreenshotUploader> | null>(null)

function statusBadgeClass(status: TicketStatus): string {
  switch (status) {
    case 'open':
      return 'badge-warning'
    case 'in_progress':
    case 'waiting_user':
      return 'badge-primary'
    case 'resolved':
      return 'badge-success'
    default:
      return ''
  }
}

async function changeScope(scope: string): Promise<void> {
  filters.scope = scope
  await loadTickets(1)
}

async function changeCategory(category: string): Promise<void> {
  filters.category = category
  await loadTickets(1)
}

async function loadTickets(page = 1): Promise<void> {
  loading.value = true
  currentPage.value = page
  try {
    const res = await adminTicketsAPI.list({
      page,
      page_size: 20,
      scope: filters.scope || undefined,
      status: filters.status || undefined,
      category: filters.category || undefined,
      search: filters.search.trim() || undefined,
    })
    tickets.value = res.items || []
    summary.value = res.summary || summary.value
    totalPages.value = Math.max(1, res.pages || 1)
    if (!activeTicket.value && tickets.value.length > 0) {
      await selectTicket(tickets.value[0].id)
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load tickets'))
  } finally {
    loading.value = false
  }
}

async function selectTicket(id: number): Promise<void> {
  detailLoading.value = true
  try {
    activeTicket.value = await adminTicketsAPI.get(id)
    replyForm.body = ''
    replyForm.is_internal_note = false
    replyForm.next_status = 'waiting_user'
    replyAttachments.value = []
    const row = tickets.value.find((item) => item.id === id)
    if (row) {
      row.staff_unread = false
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load ticket detail'))
  } finally {
    detailLoading.value = false
  }
}

async function changeTicketStatus(status: TicketStatus): Promise<void> {
  if (!activeTicket.value) return
  submitting.value = true
  try {
    await adminTicketsAPI.updateStatusOrPriority(activeTicket.value.id, { status })
    appStore.showSuccess(t('tickets.admin.updateSuccess'))
    await Promise.all([selectTicket(activeTicket.value.id), loadTickets(currentPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update ticket status'))
  } finally {
    submitting.value = false
  }
}

async function changeTicketPriority(priority: TicketPriority): Promise<void> {
  if (!activeTicket.value) return
  submitting.value = true
  try {
    await adminTicketsAPI.updateStatusOrPriority(activeTicket.value.id, { priority })
    appStore.showSuccess(t('tickets.admin.updateSuccess'))
    await Promise.all([selectTicket(activeTicket.value.id), loadTickets(currentPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update ticket priority'))
  } finally {
    submitting.value = false
  }
}

async function handleSaveInvoiceFee(feeAmount: number): Promise<void> {
  if (!activeTicket.value) return
  savingInvoiceFee.value = true
  try {
    activeTicket.value = await adminTicketsAPI.updateInvoiceFee(activeTicket.value.id, feeAmount)
    appStore.showSuccess(t('tickets.invoice.feeUpdatedSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update invoice fee'))
  } finally {
    savingInvoiceFee.value = false
  }
}

async function submitReply(): Promise<void> {
  if (!activeTicket.value) return
  if (!replyForm.body.trim() && replyAttachments.value.length === 0) return
  submitting.value = true
  try {
    await adminTicketsAPI.reply(activeTicket.value.id, {
      body: replyForm.body.trim(),
      is_internal_note: replyForm.is_internal_note,
      attachment_ids: replyAttachments.value.map((a) => a.id),
      next_status: replyForm.next_status || undefined,
    })
    replyForm.body = ''
    replyForm.is_internal_note = false
    replyForm.next_status = 'waiting_user'
    replyAttachments.value = []
    appStore.showSuccess(t('tickets.user.replySuccess'))
    await Promise.all([selectTicket(activeTicket.value.id), loadTickets(currentPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to send reply'))
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void loadTickets(1)
})
</script>
