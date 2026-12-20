<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteSupport')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-4">
      <div class="pearl-segment-switch max-w-full overflow-x-auto" role="tablist">
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'announcements'" @click="switchSubTab('announcements')">
          {{ t('subsite.workspace.tabs.announcements') }}
        </button>
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'tickets'" @click="switchSubTab('tickets')">
          {{ t('tickets.workspace.tabLabel') }}
        </button>
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'audit'" @click="switchSubTab('audit')">
          {{ t('subsite.workspace.tabs.audit') }}
        </button>
      </div>

      <!-- Sub-tab 1: Announcements -->
      <section v-if="subTab === 'announcements'" class="space-y-4">
        <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
          <p class="text-xs text-[var(--muted)]">
            {{
              overview.subsite.show_main_announcements
                ? t('subsite.workspace.announcements.mainSyncOn')
                : t('subsite.workspace.announcements.mainSyncOff')
            }}
          </p>
          <div class="flex items-center gap-2">
            <button type="button" class="btn btn-secondary" @click="loadAnnouncements()">{{ t('subsite.common.refresh') }}</button>
            <button type="button" class="btn btn-primary" :disabled="isReadOnly" @click="openAnnouncementDialog()">
              <Plus :size="15" />
              <span>{{ t('subsite.workspace.announcements.createBtn') }}</span>
            </button>
          </div>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.tabs.announcements')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.announcements.titleLabel') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.announcements.statusLabel') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.announcements.notifyModeLabel') }}</th>
                <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <template v-if="announcementsLoading && !announcements.length">
                <tr v-for="n in 3" :key="`ann-sk-${n}`">
                  <td colspan="5" class="px-4 py-3">
                    <div class="h-4 w-full animate-pulse rounded bg-[var(--surface-soft)]" />
                  </td>
                </tr>
              </template>
              <tr v-else-if="!announcements.length">
                <td colspan="5" class="px-4 py-8 text-center text-[var(--muted)]">
                  <p>{{ t('subsite.common.empty') }}</p>
                  <button
                    v-if="!isReadOnly"
                    type="button"
                    class="btn btn-primary btn-sm mt-3 inline-flex items-center gap-1"
                    @click="openAnnouncementDialog()"
                  >
                    <Plus :size="14" />
                    <span>{{ t('subsite.workspace.announcements.createBtn') }}</span>
                  </button>
                </td>
              </tr>
              <tr v-for="ann in announcements" :key="ann.id">
                <td class="px-4 py-3">
                  <div class="font-medium text-[var(--text)]">{{ ann.title }}</div>
                  <div class="line-clamp-1 max-w-md text-xs text-[var(--muted)]">{{ ann.content }}</div>
                </td>
                <td class="px-4 py-3 text-xs">{{ announcementStatusLabel(ann.status) }}</td>
                <td class="px-4 py-3 text-xs">{{ announcementNotifyLabel(ann.notify_mode) }}</td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(ann.created_at) }}</td>
                <td class="px-4 py-3 text-right">
                  <div class="flex justify-end gap-1.5">
                    <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="isReadOnly" @click="openAnnouncementDialog(ann)">
                      {{ t('subsite.workspace.announcements.editBtn') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      style="color: var(--danger);"
                      :disabled="isReadOnly"
                      @click="removeAnnouncement(ann)"
                    >
                      {{ t('subsite.common.delete') }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Sub-tab 2: Subsite Tickets -->
      <section v-else-if="subTab === 'tickets'" class="space-y-4">
        <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('tickets.workspace.title') }}</h3>
            <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('tickets.workspace.subtitle') }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input
              v-model="ticketFilters.search"
              type="text"
              class="input w-48"
              :placeholder="t('tickets.common.searchPlaceholder')"
              @keyup.enter="loadSubsiteTickets(1)"
            />
            <select v-model="ticketFilters.status" class="input w-36" @change="loadSubsiteTickets(1)">
              <option value="">{{ t('tickets.statuses.all') }}</option>
              <option value="open">{{ t('tickets.statuses.open') }}</option>
              <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
              <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
              <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
              <option value="closed">{{ t('tickets.statuses.closed') }}</option>
            </select>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="ticketLoading" @click="loadSubsiteTickets(ticketPage)">
              <RefreshCw :size="14" :class="{ 'animate-spin': ticketLoading }" />
              <span>{{ t('tickets.common.refresh') }}</span>
            </button>
          </div>
        </div>

        <div class="pearl-split-desk">
          <div class="pearl-account-surface flex min-h-[440px] flex-col overflow-hidden">
            <div v-if="ticketLoading && subsiteTickets.length === 0" class="flex flex-1 items-center justify-center py-12">
              <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
            </div>
            <div v-else-if="subsiteTickets.length === 0" class="flex flex-1 flex-col items-center justify-center p-6 text-center text-[var(--muted)]">
              <MessageSquare :size="30" class="mb-2 opacity-50" />
              <p class="text-sm">{{ t('tickets.user.empty') }}</p>
            </div>
            <div v-else class="divide-y divide-[var(--border)] overflow-y-auto">
              <button
                v-for="item in subsiteTickets"
                :key="item.id"
                type="button"
                class="w-full px-4 py-3 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                :style="activeSubsiteTicket?.id === item.id ? 'background: var(--accent-soft);' : undefined"
                @click="selectSubsiteTicket(item.id)"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-mono text-xs text-[var(--muted)]">{{ item.ticket_no }}</span>
                  <div class="flex items-center gap-1">
                    <span
                      v-if="item.handler_scope === 'admin'"
                      class="badge badge-purple px-2 py-0.5 text-[10px] font-medium"
                    >
                      {{ t('tickets.workspace.alreadyEscalated') }}
                    </span>
                    <span class="badge rounded-full px-2 py-0.5 text-[11px] font-medium" :class="ticketStatusClass(item.status)">
                      {{ t(`tickets.statuses.${item.status}`) }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 flex items-center gap-1.5">
                  <span v-if="item.staff_unread" class="inline-block h-2 w-2 shrink-0 rounded-full" style="background: var(--danger);" />
                  <p class="truncate text-sm font-medium text-[var(--text)]">{{ item.subject }}</p>
                </div>
                <div class="mt-1 flex items-center justify-between text-xs text-[var(--muted)]">
                  <span class="truncate">{{ item.user_email || `#${item.user_id}` }}</span>
                  <span>{{ formatDateTime(item.updated_at) }}</span>
                </div>
              </button>
            </div>
          </div>

          <div class="pearl-account-surface flex min-h-[440px] flex-col p-4">
            <div v-if="ticketDetailLoading" class="flex flex-1 items-center justify-center">
              <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
            </div>
            <div v-else-if="!activeSubsiteTicket" class="flex flex-1 flex-col items-center justify-center text-center text-[var(--muted)]">
              <MessageSquare :size="34" class="mb-2 opacity-40" />
              <p class="text-sm">{{ t('tickets.user.selectTicket') }}</p>
            </div>
            <template v-else>
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2 text-xs">
                    <span class="font-mono text-[var(--muted)]">{{ activeSubsiteTicket.ticket_no }}</span>
                    <span v-if="activeSubsiteTicket.user_email" class="text-[var(--muted)]">
                      {{ t('tickets.fields.user') }}: {{ activeSubsiteTicket.user_email }}
                    </span>
                    <span
                      v-if="activeSubsiteTicket.handler_scope === 'admin'"
                      class="badge badge-purple px-2 py-0.5"
                    >
                      {{ t('tickets.workspace.alreadyEscalated') }}
                    </span>
                    <RouterLink
                      v-if="activeSubsiteTicket.related_order_no"
                      :to="{ path: '/subsite-admin/finance', query: { tab: 'orders', search: activeSubsiteTicket.related_order_no } }"
                      class="rounded bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent)] underline decoration-dotted underline-offset-2 transition hover:bg-[var(--accent-soft)]"
                    >
                      {{ t('payment.orders.orderNo') }}: {{ activeSubsiteTicket.related_order_no }}
                    </RouterLink>
                  </div>
                  <h4 class="mt-1 text-base font-semibold text-[var(--text)]">{{ activeSubsiteTicket.subject }}</h4>
                </div>

                <div v-if="activeSubsiteTicket.handler_scope === 'subsite_owner'" class="flex flex-wrap items-center gap-2">
                  <select
                    :value="activeSubsiteTicket.status"
                    class="input w-36"
                    :disabled="ticketSubmitting"
                    @change="changeSubsiteTicketStatus(($event.target as HTMLSelectElement).value as TicketStatus)"
                  >
                    <option value="open">{{ t('tickets.statuses.open') }}</option>
                    <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                    <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                    <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                    <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                  </select>
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    :disabled="ticketSubmitting"
                    @click="openEscalateDialog"
                  >
                    {{ t('tickets.workspace.escalateButton') }}
                  </button>
                </div>
              </div>

              <div class="my-4 flex-1 space-y-3 overflow-y-auto pr-1" style="max-height: 400px;">
                <div
                  v-for="msg in activeSubsiteTicket.messages || []"
                  :key="msg.id"
                  class="flex"
                  :class="
                    msg.sender_role === 'subsite_owner'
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
                    class="max-w-[85%] rounded-2xl border px-4 py-3 text-sm text-[var(--text)]"
                    :style="
                      msg.is_internal_note
                        ? 'border-style: dashed; border-color: var(--warning-border); background: var(--warning-soft);'
                        : msg.sender_role === 'subsite_owner'
                          ? 'border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); background: var(--accent-soft);'
                          : 'border-color: var(--border); background: var(--surface-inset);'
                    "
                  >
                    <div class="mb-1 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted)]">
                      <div class="flex items-center gap-2">
                        <span class="font-medium">{{ t(`tickets.roles.${msg.sender_role}`) }}</span>
                        <span
                          v-if="msg.is_internal_note"
                          class="badge badge-warning px-1.5 py-0.5 text-[10px] font-semibold"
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
                        :ticket-id="activeSubsiteTicket.id"
                        scope="subsite"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div
                v-if="activeSubsiteTicket.handler_scope === 'subsite_owner' && activeSubsiteTicket.status !== 'closed'"
                class="space-y-3 border-t border-[var(--border)] pt-3"
              >
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div class="flex items-center gap-2" style="color: var(--warning);">
                    <Toggle v-model="ticketReplyForm.is_internal_note" />
                    <span>{{ t('tickets.admin.internalNoteLabel') }}</span>
                  </div>
                  <select v-model="ticketReplyForm.next_status" class="input w-36">
                    <option value="">{{ t('tickets.admin.keepCurrentStatus') }}</option>
                    <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                    <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                    <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                    <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                  </select>
                </div>
                <textarea
                  v-model="ticketReplyForm.body"
                  rows="3"
                  class="input w-full"
                  :placeholder="t('tickets.user.replyPlaceholder')"
                  @paste="subsiteReplyUploaderRef?.handlePaste($event)"
                />
                <TicketScreenshotUploader ref="subsiteReplyUploaderRef" v-model="subsiteReplyAttachments" />
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    class="btn btn-secondary text-red-600 dark:text-red-400"
                    :disabled="ticketSubmitting"
                    @click="changeSubsiteTicketStatus('closed')"
                  >
                    <X :size="14" />
                    <span>{{ t('tickets.admin.closeTicketNow') }}</span>
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary"
                    :disabled="ticketSubmitting || (!ticketReplyForm.body.trim() && subsiteReplyAttachments.length === 0)"
                    @click="submitSubsiteTicketReply"
                  >
                    <Send :size="14" />
                    <span>{{ t('tickets.user.sendReply') }}</span>
                  </button>
                </div>
              </div>
              <div
                v-else-if="activeSubsiteTicket.handler_scope === 'admin'"
                class="border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]"
              >
                {{ t('tickets.workspace.alreadyEscalated') }}
              </div>
              <div
                v-else-if="activeSubsiteTicket.handler_scope === 'subsite_owner' && activeSubsiteTicket.status === 'closed'"
                class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]"
              >
                <span class="inline-flex items-center gap-1.5">
                  <LockKeyhole :size="14" />
                  <span>{{ t('tickets.admin.closedBanner') }}</span>
                </span>
                <button
                  type="button"
                  class="btn btn-secondary"
                  :disabled="ticketSubmitting"
                  @click="changeSubsiteTicketStatus('open')"
                >
                  <RotateCcw :size="14" />
                  <span>{{ t('tickets.admin.reopenTicket') }}</span>
                </button>
              </div>
            </template>
          </div>
        </div>
      </section>

      <!-- Sub-tab 3: Audit Logs -->
      <section
        v-else
        tabindex="0"
        role="region"
        :aria-label="t('subsite.workspace.tabs.audit')"
        class="pearl-account-surface overflow-x-auto"
      >
        <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
          <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
            <tr>
              <th class="px-4 py-3">{{ t('subsite.common.action') }}</th>
              <th class="px-4 py-3">{{ t('subsite.common.target') }}</th>
              <th class="px-4 py-3">IP</th>
              <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            <tr v-if="!auditLogs.length">
              <td colspan="4" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
            </tr>
            <tr v-for="log in auditLogs" :key="log.id">
              <td class="px-4 py-3 font-mono text-xs">{{ log.action }}</td>
              <td class="px-4 py-3 text-xs">{{ log.target_type }}:{{ log.target_id }}</td>
              <td class="px-4 py-3 font-mono text-xs">{{ log.ip || '—' }}</td>
              <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(log.created_at) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>

    <!-- Subsite Announcement Create/Edit Dialog -->
    <BaseDialog
      :show="showAnnouncementDialog"
      :title="editingAnnouncementId ? t('subsite.workspace.announcements.editBtn') : t('subsite.workspace.announcements.createBtn')"
      width="wide"
      @close="showAnnouncementDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label for="ann-title" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.titleLabel') }}</label>
          <input id="ann-title" v-model="announcementForm.title" type="text" class="input w-full" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="ann-status" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.statusLabel') }}</label>
            <select id="ann-status" v-model="announcementForm.status" class="input w-full">
              <option value="draft">{{ t('subsite.workspace.announcements.statusDraft') }}</option>
              <option value="active">{{ t('subsite.workspace.announcements.statusActive') }}</option>
              <option value="archived">{{ t('subsite.workspace.announcements.statusArchived') }}</option>
            </select>
          </div>
          <div>
            <label for="ann-notify" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.notifyModeLabel') }}</label>
            <select id="ann-notify" v-model="announcementForm.notify_mode" class="input w-full">
              <option value="silent">{{ t('subsite.workspace.announcements.notifySilent') }}</option>
              <option value="popup">{{ t('subsite.workspace.announcements.notifyPopup') }}</option>
            </select>
          </div>
        </div>
        <div>
          <label for="ann-content" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.contentLabel') }}</label>
          <textarea id="ann-content" v-model="announcementForm.content" rows="6" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showAnnouncementDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || !announcementForm.title.trim() || !announcementForm.content.trim()"
          @click="submitAnnouncement"
        >
          {{ t('subsite.common.save') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Escalate Subsite Ticket Dialog -->
    <BaseDialog
      :show="showEscalateDialog"
      :title="t('tickets.workspace.escalateModalTitle')"
      @close="showEscalateDialog = false"
    >
      <div class="space-y-3">
        <p class="text-xs text-[var(--muted)]">{{ t('tickets.workspace.escalateModalDesc') }}</p>
        <div>
          <label for="ticket-escalate-note" class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.workspace.escalateNoteLabel') }}</label>
          <textarea
            id="ticket-escalate-note"
            v-model="escalateNoteInput"
            rows="3"
            class="input w-full"
            :placeholder="t('tickets.workspace.escalateNotePlaceholder')"
          />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showEscalateDialog = false">{{ t('tickets.common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="ticketSubmitting" @click="confirmEscalateTicket">
          {{ t('tickets.workspace.escalateButton') }}
        </button>
      </template>
    </BaseDialog>
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { getCurrentInstance, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { LockKeyhole, MessageSquare, Plus, RefreshCw, RotateCcw, Send, X } from '@lucide/vue'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import TicketAttachmentImage from '@/components/tickets/TicketAttachmentImage.vue'
import TicketScreenshotUploader from '@/components/tickets/TicketScreenshotUploader.vue'
import type { SupportTicket, TicketAttachment, TicketStatus } from '@/api/tickets'
import subsiteAdminAPI, { type SubsiteAnnouncementItem } from '@/api/subsiteAdmin'
import type { SubsiteAuditLogItem } from '@/api/admin/subsites'
import { useAppStore } from '@/stores/app'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const currentInstance = getCurrentInstance()
const { overview, isReadOnly, loadOverview, announcementStatusLabel, announcementNotifyLabel } = useSubsiteWorkspace()

type SupportSubTab = 'announcements' | 'tickets' | 'audit'
const VALID_SUPPORT_TABS: SupportSubTab[] = ['announcements', 'tickets', 'audit']
function readInitialSupportTab(): SupportSubTab {
  const qTab = currentInstance?.appContext.config.globalProperties.$route?.query?.tab
  const raw = Array.isArray(qTab) ? qTab[0] : qTab
  if (typeof raw === 'string' && VALID_SUPPORT_TABS.includes(raw as SupportSubTab)) {
    return raw as SupportSubTab
  }
  return 'announcements'
}
const subTab = ref<SupportSubTab>(readInitialSupportTab())
const saving = ref(false)
const announcementsLoading = ref(false)

const announcements = ref<SubsiteAnnouncementItem[]>([])
const showAnnouncementDialog = ref(false)
const editingAnnouncementId = ref<number | null>(null)
const announcementForm = reactive({
  title: '',
  content: '',
  status: 'active',
  notify_mode: 'silent',
})

const auditLogs = ref<SubsiteAuditLogItem[]>([])

const ticketLoading = ref(false)
const ticketDetailLoading = ref(false)
const ticketSubmitting = ref(false)
const ticketPage = ref(1)
const subsiteTickets = ref<SupportTicket[]>([])
const activeSubsiteTicket = ref<SupportTicket | null>(null)
const ticketFilters = reactive({ search: '', status: '' })
const ticketReplyForm = reactive({
  body: '',
  is_internal_note: false,
  next_status: 'waiting_user' as TicketStatus | '',
})
watch(
  () => ticketReplyForm.is_internal_note,
  (isInternal) => {
    ticketReplyForm.next_status = isInternal ? '' : 'waiting_user'
  },
)
const subsiteReplyAttachments = ref<TicketAttachment[]>([])
const subsiteReplyUploaderRef = ref<InstanceType<typeof TicketScreenshotUploader> | null>(null)
const showEscalateDialog = ref(false)
const escalateNoteInput = ref('')

function ticketStatusClass(status: TicketStatus): string {
  switch (status) {
    case 'open': return 'badge-warning'
    case 'in_progress': return 'badge-primary'
    case 'waiting_user': return 'badge-purple'
    case 'resolved': return 'badge-success'
    default: return 'badge-gray'
  }
}

async function loadAnnouncements(page = 1): Promise<void> {
  announcementsLoading.value = true
  try {
    const res = await subsiteAdminAPI.listAnnouncements({ page, page_size: 30 })
    announcements.value = res.items || []
  } finally {
    announcementsLoading.value = false
  }
}

function openAnnouncementDialog(ann?: SubsiteAnnouncementItem): void {
  if (ann) {
    editingAnnouncementId.value = ann.id
    announcementForm.title = ann.title
    announcementForm.content = ann.content
    announcementForm.status = ann.status
    announcementForm.notify_mode = ann.notify_mode
  } else {
    editingAnnouncementId.value = null
    announcementForm.title = ''
    announcementForm.content = ''
    announcementForm.status = 'active'
    announcementForm.notify_mode = 'silent'
  }
  showAnnouncementDialog.value = true
}

async function submitAnnouncement(): Promise<void> {
  saving.value = true
  try {
    const payload = {
      title: announcementForm.title.trim(),
      content: announcementForm.content.trim(),
      status: announcementForm.status,
      notify_mode: announcementForm.notify_mode,
    }
    if (editingAnnouncementId.value) {
      await subsiteAdminAPI.updateAnnouncement(editingAnnouncementId.value, payload)
    } else {
      await subsiteAdminAPI.createAnnouncement(payload)
    }
    appStore.showSuccess(t('subsite.workspace.announcements.saved'))
    showAnnouncementDialog.value = false
    await loadAnnouncements()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save announcement'))
  } finally {
    saving.value = false
  }
}

async function removeAnnouncement(ann: SubsiteAnnouncementItem): Promise<void> {
  const prevAnnouncements = [...announcements.value]
  announcements.value = announcements.value.filter((item) => item.id !== ann.id)

  const commitDelete = async () => {
    try {
      await subsiteAdminAPI.deleteAnnouncement(ann.id)
    } catch (err) {
      announcements.value = prevAnnouncements
      appStore.showError(extractApiErrorMessage(err, 'Failed to delete announcement'))
    }
  }

  if (typeof appStore.showUndoToast === 'function') {
    appStore.showUndoToast({
      type: 'warning',
      message: t('subsite.workspace.announcements.deleted'),
      duration: 5000,
      onUndo: () => {
        announcements.value = prevAnnouncements
      },
      onCommit: () => {
        void commitDelete()
      },
    })
  } else {
    await commitDelete()
    appStore.showSuccess(t('subsite.workspace.announcements.deleted'))
  }
}

async function loadSubsiteTickets(page = 1): Promise<void> {
  ticketLoading.value = true
  ticketPage.value = page
  try {
    const res = await subsiteAdminAPI.listTickets({
      page,
      page_size: 20,
      status: ticketFilters.status || undefined,
      search: ticketFilters.search.trim() || undefined,
    })
    subsiteTickets.value = res.items || []
    if (!activeSubsiteTicket.value && subsiteTickets.value.length > 0) {
      await selectSubsiteTicket(subsiteTickets.value[0].id)
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite tickets'))
  } finally {
    ticketLoading.value = false
  }
}

async function selectSubsiteTicket(id: number): Promise<void> {
  ticketDetailLoading.value = true
  try {
    activeSubsiteTicket.value = await subsiteAdminAPI.getTicket(id)
    ticketReplyForm.body = ''
    ticketReplyForm.is_internal_note = false
    ticketReplyForm.next_status = 'waiting_user'
    subsiteReplyAttachments.value = []
    const row = subsiteTickets.value.find((item) => item.id === id)
    if (row) row.staff_unread = false
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load ticket detail'))
  } finally {
    ticketDetailLoading.value = false
  }
}

async function changeSubsiteTicketStatus(status: TicketStatus): Promise<void> {
  if (!activeSubsiteTicket.value) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.updateTicketStatus(activeSubsiteTicket.value.id, status)
    appStore.showSuccess(t('tickets.admin.updateSuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update ticket status'))
  } finally {
    ticketSubmitting.value = false
  }
}

async function submitSubsiteTicketReply(): Promise<void> {
  if (!activeSubsiteTicket.value) return
  if (!ticketReplyForm.body.trim() && subsiteReplyAttachments.value.length === 0) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.replyTicket(activeSubsiteTicket.value.id, {
      body: ticketReplyForm.body.trim(),
      is_internal_note: ticketReplyForm.is_internal_note,
      attachment_ids: subsiteReplyAttachments.value.map((a) => a.id),
      next_status: ticketReplyForm.next_status || undefined,
    })
    ticketReplyForm.body = ''
    ticketReplyForm.is_internal_note = false
    ticketReplyForm.next_status = 'waiting_user'
    subsiteReplyAttachments.value = []
    appStore.showSuccess(t('tickets.user.replySuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to send reply'))
  } finally {
    ticketSubmitting.value = false
  }
}

function openEscalateDialog(): void {
  escalateNoteInput.value = ''
  showEscalateDialog.value = true
}

async function confirmEscalateTicket(): Promise<void> {
  if (!activeSubsiteTicket.value) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.escalateTicket(activeSubsiteTicket.value.id, escalateNoteInput.value.trim())
    showEscalateDialog.value = false
    appStore.showSuccess(t('tickets.workspace.escalateSuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to escalate ticket'))
  } finally {
    ticketSubmitting.value = false
  }
}

async function loadAuditLogs(): Promise<void> {
  const res = await subsiteAdminAPI.listAuditLogs({ page: 1, page_size: 30 })
  auditLogs.value = res.items || []
}

async function switchSubTab(tab: SupportSubTab): Promise<void> {
  subTab.value = tab
  const router = currentInstance?.appContext.config.globalProperties.$router
  const route = currentInstance?.appContext.config.globalProperties.$route
  if (router && typeof router.replace === 'function') {
    const nextQuery = { ...(route?.query || {}) }
    if (tab === 'announcements') delete nextQuery.tab
    else nextQuery.tab = tab
    void router.replace({ query: nextQuery }).catch(() => {})
  }
  if (tab === 'announcements') {
    await loadAnnouncements()
  } else if (tab === 'tickets') {
    await loadSubsiteTickets(1)
  } else {
    await loadAuditLogs()
  }
}

async function refreshAll(): Promise<void> {
  await loadOverview()
  if (overview.value) {
    await switchSubTab(subTab.value)
  }
}

onMounted(() => {
  void refreshAll()
})
</script>
