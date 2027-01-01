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

      <template #filters>
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <UiTabs
              :model-value="filters.scope"
              :items="scopeTabs"
              :label="t('tickets.admin.scopeActive')"
              variant="segment"
              size="sm"
              hide-panels
              data-testid="admin-tickets-scope-tabs"
              @update:model-value="(val) => val && changeScope(String(val))"
            />

            <!-- 紧凑统计胶囊（嵌入筛选栏中段，点击快捷筛选状态） -->
            <div class="flex flex-wrap items-center gap-1.5" data-testid="admin-tickets-summary-pills">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition"
                :class="
                  !filters.status && !filters.unread
                    ? 'bg-[var(--surface-soft)] text-[var(--text)] ring-1 ring-[var(--border)]'
                    : 'bg-transparent text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'
                "
                @click="filterBySummaryCard('all')"
              >
                <span>{{ t('tickets.admin.statsTotal') }}</span>
                <strong class="font-semibold tabular-nums text-[var(--text)]">{{ summary.total }}</strong>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition"
                :class="
                  filters.status === 'open'
                    ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-300/80 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-700/60'
                    : 'bg-transparent text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'
                "
                @click="filterBySummaryCard('open')"
              >
                <span>{{ t('tickets.admin.statsOpen') }}</span>
                <strong class="font-semibold tabular-nums" style="color: var(--warning);">{{ summary.open }}</strong>
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition"
                :class="
                  filters.status === 'in_progress'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                    : 'bg-transparent text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'
                "
                @click="filterBySummaryCard('in_progress')"
              >
                <span>{{ t('tickets.admin.statsInProgress') }}</span>
                <strong class="font-semibold tabular-nums" style="color: var(--accent);">{{ summary.in_progress }}</strong>
              </button>
              <button
                type="button"
                data-testid="admin-tickets-filter-unread"
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition"
                :class="
                  filters.unread
                    ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-300/80 dark:bg-rose-950/40 dark:text-rose-200 dark:ring-rose-700/60'
                    : 'bg-transparent text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'
                "
                @click="filterBySummaryCard('unread')"
              >
                <span>{{ t('tickets.admin.statsUnread') }}</span>
                <strong class="font-semibold tabular-nums" style="color: var(--danger);">{{ summary.unread }}</strong>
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
              <UiSelect
                v-if="filters.scope !== 'history'"
                v-model="filters.status"
                :label="t('tickets.statuses.all')"
                :options="filterStatusOptions"
                hide-label
                data-testid="admin-tickets-status-select"
                class="w-36"
                @update:model-value="loadTickets(1)"
              />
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
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-transparent bg-[var(--surface-soft)]/70 text-[var(--muted)] hover:text-[var(--text)]'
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
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-transparent bg-[var(--surface-soft)]/70 text-[var(--muted)] hover:text-[var(--text)]'
              "
              @click="changeCategory(cat)"
            >
              {{ t(`tickets.categories.${cat}`) }}
            </button>
          </div>
        </div>
      </template>

      <template #table>
        <div>
          <!-- Split Workspace -->
          <div class="pearl-split-desk is-flush">
            <!-- List Column -->
            <div class="flex min-h-[540px] flex-col overflow-hidden bg-transparent">
              <div v-if="loading && tickets.length === 0" class="flex flex-1 items-center justify-center py-12">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>

              <div v-else-if="tickets.length === 0" class="flex flex-1 flex-col items-center justify-center p-6 text-center text-[var(--muted)]">
                <MessageSquare :size="32" class="mb-2 text-ui-faint" />
                <p class="text-sm">{{ filters.scope === 'history' ? t('tickets.admin.emptyHistory') : t('tickets.user.empty') }}</p>
              </div>

              <div v-else class="divide-y divide-[var(--pearl-divider,var(--border))] overflow-y-auto">
                <button
                  v-for="item in tickets"
                  :key="item.id"
                  type="button"
                  class="w-full px-5 py-3.5 text-left transition hover:bg-[var(--surface-soft)]"
                  :style="activeTicket?.id === item.id ? 'background: var(--accent-soft);' : undefined"
                  @click="selectTicket(item.id)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-mono text-xs text-[var(--muted)]">{{ item.ticket_no }}</span>
                    <div class="flex items-center gap-1.5">
                      <UiBadge v-if="item.escalated_at" variant="dot" tone="warning">
                        {{ t('tickets.admin.escalatedBadge') }}
                      </UiBadge>
                      <UiBadge variant="dot" :tone="statusBadgeTone(item.status)">
                        {{ t(`tickets.statuses.${item.status}`) }}
                      </UiBadge>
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
            <div class="flex min-h-[540px] flex-col bg-transparent p-5">
              <div v-if="detailLoading" class="flex flex-1 items-center justify-center">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>

              <div v-else-if="!activeTicket" class="flex flex-1 flex-col items-center justify-center text-center text-[var(--muted)]">
                <MessageSquare :size="36" class="mb-3 text-ui-faint" />
                <p class="text-sm">{{ t('tickets.user.selectTicket') }}</p>
              </div>

              <template v-else>
                <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div class="min-w-0 flex-1 space-y-1">
                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span class="font-mono text-[var(--muted)]">{{ activeTicket.ticket_no }}</span>
                      <UiBadge variant="quiet">
                        {{
                          activeTicket.subsite_name
                            ? t('tickets.admin.fromSubsite', { name: activeTicket.subsite_name })
                            : t('tickets.admin.mainSiteLabel')
                        }}
                      </UiBadge>
                      <span v-if="activeTicket.user_email" class="text-[var(--muted)]">
                        {{ t('tickets.fields.user') }}: {{ activeTicket.user_email }}
                      </span>
                    </div>
                    <h3 class="text-base font-semibold text-[var(--text)]">{{ activeTicket.subject }}</h3>
                    <!-- 站长一键排障跳转栏 -->
                    <div class="flex flex-wrap items-center gap-1.5 pt-1 text-xs" data-testid="admin-ticket-quick-triage">
                      <RouterLink
                        :to="{ path: '/admin/users', query: { search: activeTicket.user_email || String(activeTicket.user_id) } }"
                        class="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <span>{{ isZh ? '查用户 / 调余额' : 'Inspect User' }}</span>
                      </RouterLink>
                      <RouterLink
                        :to="activeTicket.related_order_no
                          ? { path: '/admin/orders', query: { search: activeTicket.related_order_no } }
                          : { path: '/admin/orders', query: { user_id: String(activeTicket.user_id) } }"
                        class="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <span>{{ activeTicket.related_order_no ? `${isZh ? '查订单' : 'Order'}: ${activeTicket.related_order_no}` : (isZh ? '查该用户订单' : 'User Orders') }}</span>
                      </RouterLink>
                      <RouterLink
                        :to="{ path: '/admin/usage', query: { search: activeTicket.related_request_id || activeTicket.user_email || '' } }"
                        class="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        <span>{{ activeTicket.related_request_id ? `Req: ${activeTicket.related_request_id}` : (isZh ? '查调用日志' : 'Usage Logs') }}</span>
                      </RouterLink>
                      <button
                        v-if="nextPendingTicket"
                        type="button"
                        class="inline-flex items-center gap-1 rounded-md border border-amber-300/70 bg-amber-50/70 px-2 py-0.5 font-medium text-amber-800 transition hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200"
                        @click="selectTicket(nextPendingTicket.id)"
                      >
                        <span>{{ isZh ? '下一条待处理' : 'Next Pending' }}</span>
                        <ArrowRight :size="12" />
                      </button>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-2">
                    <UiSelect
                      :model-value="activeTicket.status"
                      :label="isZh ? '工单状态' : 'Ticket status'"
                      :options="ticketStatusOptions"
                      hide-label
                      class="w-36"
                      :disabled="submitting"
                      @update:model-value="(val) => changeTicketStatus(val as TicketStatus)"
                    />
                    <UiSelect
                      :model-value="activeTicket.priority"
                      :label="isZh ? '工单优先级' : 'Ticket priority'"
                      :options="ticketPriorityOptions"
                      hide-label
                      class="w-28"
                      :disabled="submitting"
                      @update:model-value="(val) => changeTicketPriority(val as TicketPriority)"
                    />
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
                <div class="my-3 space-y-3 overflow-y-auto pr-1" style="min-height: 72px; max-height: 420px;">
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
                      class="rounded-full bg-ui-soft px-3 py-1 text-xs text-ui-muted"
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
                          <span v-if="msg.sender_role === 'user' && msg.sender_email">{{ msg.sender_email }}</span>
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
                      <UiSelect
                        v-model="replyForm.next_status"
                        :label="t('tickets.admin.nextStatusLabel')"
                        :options="replyNextStatusOptions"
                        hide-label
                        class="w-36"
                      />
                    </div>
                  </div>

                  <div v-if="!replyForm.is_internal_note" class="flex flex-wrap items-center gap-1.5" data-testid="admin-ticket-quick-replies">
                    <span class="text-[11px] text-[var(--muted)]">{{ isZh ? '快捷回复:' : 'Quick reply:' }}</span>
                    <button
                      v-for="tpl in quickReplyOptions"
                      :key="tpl.id"
                      type="button"
                      class="rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-2.5 py-0.5 text-xs text-[var(--text)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      @click="applyQuickReply(tpl)"
                    >
                      {{ isZh ? tpl.labelZh : tpl.labelEn }}
                    </button>
                  </div>

                  <textarea
                    ref="replyTextareaRef"
                    v-model="replyForm.body"
                    rows="3"
                    class="input w-full resize-none"
                    :placeholder="isZh ? `${t('tickets.user.replyPlaceholder')}（Ctrl+Enter 快速发送）` : `${t('tickets.user.replyPlaceholder')} (Ctrl+Enter to send)`"
                    @keydown.ctrl.enter.prevent="submitReply()"
                    @keydown.meta.enter.prevent="submitReply()"
                    @paste="replyUploaderRef?.handlePaste($event)"
                  />
                  <TicketScreenshotUploader ref="replyUploaderRef" v-model="replyAttachments" />
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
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
                        v-if="activeTicket.status !== 'resolved'"
                        type="button"
                        class="btn btn-secondary"
                        :disabled="submitting"
                        @click="changeTicketStatus('resolved')"
                      >
                        <CheckCircle2 :size="14" />
                        <span>{{ isZh ? '直接标记已解决' : 'Mark Resolved' }}</span>
                      </button>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <button
                        v-if="!replyForm.is_internal_note"
                        type="button"
                        data-testid="admin-ticket-send-and-resolve"
                        class="btn btn-secondary border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                        :disabled="submitting || (!replyForm.body.trim() && replyAttachments.length === 0)"
                        @click="submitReply('resolved')"
                      >
                        <CheckCircle2 :size="14" />
                        <span>{{ isZh ? '发送并已解决' : 'Send & Resolve' }}</span>
                      </button>
                      <button
                        type="button"
                        class="btn btn-primary"
                        :disabled="submitting || (!replyForm.body.trim() && replyAttachments.length === 0)"
                        @click="submitReply()"
                      >
                        <Send :size="14" />
                        <span>{{ t('tickets.user.sendReply') }}</span>
                      </button>
                    </div>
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
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, CheckCircle2, LockKeyhole, MessageSquare, RefreshCw, RotateCcw, Send, X } from '@lucide/vue'
import { UiBadge, UiSelect, UiTabs } from '@ai-design-system/ui/primitives'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import Toggle from '@/components/common/Toggle.vue'
import TicketAttachmentImage from '@/components/tickets/TicketAttachmentImage.vue'
import TicketInvoiceCard from '@/components/tickets/TicketInvoiceCard.vue'
import TicketScreenshotUploader from '@/components/tickets/TicketScreenshotUploader.vue'
import adminTicketsAPI from '@/api/admin/tickets'
import {
  getQuickRepliesForCategory,
  pickNextActionableTicket,
  pickPreferredInitialTicket,
  type TicketQuickReplyTemplate,
} from '@/constants/ticketQuickReplies'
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

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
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
  scope: 'active',
  search: '',
  status: '',
  category: '',
  unread: false,
})

const scopeTabs = computed(() => [
  { value: 'active', label: t('tickets.admin.scopeActive') },
  { value: 'admin', label: t('tickets.admin.scopeAdmin') },
  { value: 'subsite_owner', label: t('tickets.admin.scopeSubsite') },
  { value: 'history', label: t('tickets.admin.scopeHistory') },
])

const filterStatusOptions = computed(() => [
  { value: '', label: t('tickets.statuses.all') },
  { value: 'open', label: t('tickets.statuses.open') },
  { value: 'in_progress', label: t('tickets.statuses.in_progress') },
  { value: 'waiting_user', label: t('tickets.statuses.waiting_user') },
  { value: 'resolved', label: t('tickets.statuses.resolved') },
])

const ticketStatusOptions = computed(() => [
  { value: 'open', label: t('tickets.statuses.open') },
  { value: 'in_progress', label: t('tickets.statuses.in_progress') },
  { value: 'waiting_user', label: t('tickets.statuses.waiting_user') },
  { value: 'resolved', label: t('tickets.statuses.resolved') },
  { value: 'closed', label: t('tickets.statuses.closed') },
])

const ticketPriorityOptions = computed(() => [
  { value: 'low', label: t('tickets.priorities.low') },
  { value: 'normal', label: t('tickets.priorities.normal') },
  { value: 'high', label: t('tickets.priorities.high') },
  { value: 'urgent', label: t('tickets.priorities.urgent') },
])

const replyNextStatusOptions = computed(() => [
  { value: '', label: t('tickets.admin.keepCurrentStatus') },
  { value: 'waiting_user', label: t('tickets.statuses.waiting_user') },
  { value: 'in_progress', label: t('tickets.statuses.in_progress') },
  { value: 'resolved', label: t('tickets.statuses.resolved') },
  { value: 'closed', label: t('tickets.statuses.closed') },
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
const replyTextareaRef = ref<HTMLTextAreaElement | null>(null)
const quickReplyOptions = computed(() => getQuickRepliesForCategory(activeTicket.value?.category))
const nextPendingTicket = computed(() => pickNextActionableTicket(tickets.value, activeTicket.value?.id))

function applyQuickReply(tpl: TicketQuickReplyTemplate): void {
  replyForm.body = isZh.value ? tpl.bodyZh : tpl.bodyEn
  if (tpl.resolveOnApply && !replyForm.is_internal_note) {
    replyForm.next_status = 'resolved'
  }
  void nextTick(() => replyTextareaRef.value?.focus())
}

function statusBadgeTone(status: TicketStatus): 'warning' | 'accent' | 'success' | 'neutral' {
  switch (status) {
    case 'open':
      return 'warning'
    case 'in_progress':
    case 'waiting_user':
      return 'accent'
    case 'resolved':
      return 'success'
    default:
      return 'neutral'
  }
}

function filterBySummaryCard(target: 'all' | 'open' | 'in_progress' | 'unread'): void {
  if (target === 'all') {
    filters.status = ''
    filters.unread = false
    void loadTickets(1)
    return
  }
  if (filters.scope === 'history') {
    filters.scope = 'active'
    activeTicket.value = null
  }
  if (target === 'unread') {
    filters.unread = !filters.unread
    if (filters.unread) filters.status = ''
  } else {
    filters.unread = false
    filters.status = filters.status === target ? '' : target
  }
  void loadTickets(1)
}

async function changeScope(scope: string): Promise<void> {
  if (filters.scope === scope) return
  filters.scope = scope
  if (scope === 'history') {
    filters.status = ''
    filters.unread = false
  }
  activeTicket.value = null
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
      unread: filters.unread || undefined,
    })
    tickets.value = res.items || []
    summary.value = res.summary || summary.value
    totalPages.value = Math.max(1, res.pages || 1)
    if (tickets.value.length === 0 && page > 1) {
      await loadTickets(page - 1)
      return
    }
    if (!activeTicket.value && tickets.value.length > 0) {
      const preferred = pickPreferredInitialTicket(tickets.value)
      if (preferred) await selectTicket(preferred.id)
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
  const ticketId = activeTicket.value.id
  const ticketNo = activeTicket.value.ticket_no
  const prevStatus = activeTicket.value.status
  submitting.value = true
  try {
    await adminTicketsAPI.updateStatusOrPriority(ticketId, { status })
    if (status === 'closed' && prevStatus !== 'closed' && typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: isZh.value
          ? `已关闭工单 ${ticketNo || `#${ticketId}`}`
          : `Closed ticket ${ticketNo || `#${ticketId}`}`,
        duration: 6000,
        onUndo: async () => {
          try {
            await adminTicketsAPI.updateStatusOrPriority(ticketId, { status: prevStatus })
            appStore.showSuccess(
              isZh.value
                ? `已撤销关闭，工单 ${ticketNo || `#${ticketId}`} 已恢复`
                : `Reopened ticket ${ticketNo || `#${ticketId}`}`,
            )
            await Promise.all([
              activeTicket.value?.id === ticketId ? selectTicket(ticketId) : Promise.resolve(),
              loadTickets(currentPage.value),
            ])
          } catch (undoErr) {
            appStore.showError(extractApiErrorMessage(undoErr, 'Failed to undo ticket close'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('tickets.admin.updateSuccess'))
    }
    await Promise.all([selectTicket(ticketId), loadTickets(currentPage.value)])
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

async function submitReply(overrideStatus?: TicketStatus): Promise<void> {
  if (!activeTicket.value) return
  if (!replyForm.body.trim() && replyAttachments.value.length === 0) return
  submitting.value = true
  try {
    const targetStatus = overrideStatus ?? (replyForm.next_status || undefined)
    await adminTicketsAPI.reply(activeTicket.value.id, {
      body: replyForm.body.trim(),
      is_internal_note: replyForm.is_internal_note,
      attachment_ids: replyAttachments.value.map((a) => a.id),
      next_status: targetStatus,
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
