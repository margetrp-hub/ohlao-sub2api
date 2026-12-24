<template>
  <AppLayout>
    <PearlAccountPage :title="t('tickets.user.title')">
      <template #actions>
        <div class="flex flex-wrap items-center gap-2">
          <button class="btn btn-secondary" :disabled="loading" @click="loadTickets(currentPage)">
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('tickets.common.refresh') }}</span>
          </button>
          <button
            v-if="appStore.ticketEnabled"
            data-testid="ticket-ip-whitelist-action"
            class="btn btn-secondary"
            @click="openCreateModal('ip_whitelist')"
          >
            <ShieldCheck :size="15" />
            <span>{{ t('tickets.ipWhitelist.actionButton') }}</span>
          </button>
          <button
            v-if="appStore.ticketEnabled"
            class="btn btn-secondary"
            :disabled="isBelowMinBalance"
            :class="{ 'cursor-not-allowed opacity-50': isBelowMinBalance }"
            @click="openCreateModal('invoice')"
          >
            <Receipt :size="15" />
            <span>{{ t('tickets.invoice.actionButton') }}</span>
          </button>
          <button
            v-if="appStore.ticketEnabled"
            class="btn btn-primary"
            :disabled="isBelowMinBalance"
            :class="{ 'cursor-not-allowed opacity-50': isBelowMinBalance }"
            @click="openCreateModal('billing')"
          >
            <Plus :size="15" />
            <span>{{ t('tickets.user.newTicket') }}</span>
          </button>
        </div>
      </template>

      <div class="space-y-4">

        <div
          v-if="appStore.ticketEnabled && isBelowMinBalance"
          data-testid="ticket-min-balance-banner"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
        >
          <div class="flex items-center gap-2.5">
            <AlertCircle :size="17" class="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {{
                t('tickets.user.minBalanceBanner', {
                  min: formatUsdAmount(minTicketBalance),
                  current: formatUsdAmount(currentUserBalance),
                })
              }}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm shrink-0"
            @click="goToRecharge"
          >
            {{ t('tickets.user.goRecharge') }}
          </button>
        </div>

        <!-- Filter Bar（内置紧凑状态统计胶囊，不再单独占一行大卡片） -->
        <div class="pearl-account-surface space-y-2.5 px-5 py-3.5">
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex flex-wrap items-center gap-1.5" data-testid="user-tickets-summary-pills" :aria-label="t('tickets.user.title')">
              <button
                type="button"
                class="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
                :class="
                  filters.status === ''
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
                "
                @click="quickFilterTicketStatus('')"
              >
                <span>{{ t('tickets.statuses.all') }}</span>
                <strong class="font-semibold tabular-nums text-[var(--text)]">{{ ticketSummary.total }}</strong>
              </button>
              <button
                type="button"
                class="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
                :class="
                  filters.status === 'waiting_user'
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-amber-400 hover:text-[var(--text)]'
                "
                @click="quickFilterTicketStatus('waiting_user')"
              >
                <span>{{ t('tickets.statuses.waiting_user') }}</span>
                <strong class="font-semibold tabular-nums" :style="ticketSummary.waitingUser > 0 ? 'color: var(--warning);' : undefined">{{ ticketSummary.waitingUser }}</strong>
              </button>
              <button
                type="button"
                class="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
                :class="
                  filters.status === 'active'
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
                "
                @click="quickFilterTicketStatus('active')"
              >
                <span>{{ t('tickets.statuses.in_progress') }}</span>
                <strong class="font-semibold tabular-nums" style="color: var(--accent);">{{ ticketSummary.active }}</strong>
              </button>
              <button
                type="button"
                class="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition"
                :class="
                  filters.status === 'resolved_group'
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-emerald-400 hover:text-[var(--text)]'
                "
                @click="quickFilterTicketStatus('resolved_group')"
              >
                <span>{{ t('tickets.statuses.resolved') }}</span>
                <strong class="font-semibold tabular-nums" style="color: var(--success, #06815b);">{{ ticketSummary.resolved }}</strong>
              </button>
            </div>
            <div class="relative min-w-[220px] flex-1">
              <input
                v-model="filters.search"
                type="text"
                class="input h-[34px] w-full text-xs"
                :placeholder="t('tickets.common.searchPlaceholder')"
                @keyup.enter="loadTickets(1)"
              />
            </div>
          </div>
          <div data-testid="ticket-filter-categories" class="flex flex-wrap items-center gap-1.5 border-t border-[var(--pearl-divider,var(--border))] pt-2.5">
            <button
              type="button"
              data-category=""
              :aria-pressed="filters.category === ''"
              class="rounded-full border px-3 py-1 text-xs font-medium transition"
              :class="
                filters.category === ''
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
              "
              @click="changeFilterCategory('')"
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
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
              "
              @click="changeFilterCategory(cat)"
            >
              {{ t(`tickets.categories.${cat}`) }}
            </button>
          </div>
        </div>

        <!-- Unified Empty State when no tickets exist -->
        <div
          v-if="!loading && tickets.length === 0 && !activeTicket"
          class="pearl-account-surface pearl-empty-cta min-h-[320px]"
        >
          <span class="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-soft)] text-[var(--muted)]">
            <MessageSquare :size="22" />
          </span>
          <p class="text-sm font-medium text-[var(--text)]">{{ t('tickets.user.empty') }}</p>
          <p class="max-w-md text-xs text-[var(--muted)]">{{ t('tickets.user.emptyHint') }}</p>
          <div v-if="appStore.ticketEnabled" class="pearl-empty-cta-actions">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="isBelowMinBalance"
              :class="{ 'cursor-not-allowed opacity-50': isBelowMinBalance }"
              @click="openCreateModal('billing')"
            >
              <Plus :size="15" />
              <span>{{ t('tickets.user.newTicket') }}</span>
            </button>
            <button
              type="button"
              class="btn btn-secondary"
              @click="openCreateModal('ip_whitelist')"
            >
              <ShieldCheck :size="15" />
              <span>{{ t('tickets.ipWhitelist.actionButton') }}</span>
            </button>
          </div>
        </div>

        <!-- Main Split View -->
        <div v-else class="pearl-account-surface overflow-hidden">
        <div class="pearl-split-desk is-flush">
          <!-- Ticket List -->
          <div class="flex min-h-[480px] flex-col overflow-hidden">
            <div v-if="loading && tickets.length === 0" class="flex flex-1 items-center justify-center py-12">
              <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
            </div>

            <div v-else-if="tickets.length === 0" class="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <MessageSquare :size="32" class="mb-3 text-[var(--muted)] opacity-60" />
              <p class="text-sm font-medium text-[var(--text)]">{{ t('tickets.user.empty') }}</p>
              <p class="mt-1 text-xs text-[var(--muted)]">{{ t('tickets.user.emptyHint') }}</p>
            </div>

            <div v-else class="divide-y divide-[var(--border)] overflow-y-auto">
              <button
                v-for="item in tickets"
                :key="item.id"
                type="button"
                class="w-full px-5 py-3 text-left transition hover:bg-[var(--surface-soft)]"
                :style="activeTicket?.id === item.id ? 'background: var(--accent-soft);' : undefined"
                @click="selectTicket(item.id)"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-mono text-xs text-[var(--muted)]">{{ item.ticket_no }}</span>
                  <span class="badge rounded-full px-2 py-0.5 text-[11px] font-medium" :class="statusBadgeClass(item.status)">
                    {{ t(`tickets.statuses.${item.status}`) }}
                  </span>
                </div>
                <div class="mt-1 flex items-center gap-1.5">
                  <span
                    v-if="item.user_unread"
                    class="inline-block h-2 w-2 shrink-0 rounded-full"
                    style="background: var(--danger);"
                    :title="t('tickets.user.unreadBadge')"
                  />
                  <p class="truncate text-sm font-medium text-[var(--text)]">{{ item.subject }}</p>
                </div>
                <div class="mt-1.5 flex items-center justify-between text-xs text-[var(--muted)]">
                  <span>{{ t(`tickets.categories.${item.category}`) }} · {{ t(`tickets.priorities.${item.priority}`) }}</span>
                  <span>{{ formatDateTime(item.updated_at) }}</span>
                </div>
              </button>
            </div>

            <div v-if="totalPages > 1" class="mt-auto flex items-center justify-between border-t border-[var(--border)] px-4 py-2.5 text-xs">
              <button class="btn btn-secondary btn-sm" :disabled="currentPage <= 1" @click="loadTickets(currentPage - 1)">
                &lt;
              </button>
              <span class="text-[var(--muted)]">{{ currentPage }} / {{ totalPages }}</span>
              <button class="btn btn-secondary btn-sm" :disabled="currentPage >= totalPages" @click="loadTickets(currentPage + 1)">
                &gt;
              </button>
            </div>
          </div>

          <!-- Ticket Detail -->
          <div class="flex min-h-[480px] flex-col p-5">
            <div v-if="detailLoading" class="flex flex-1 items-center justify-center">
              <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
            </div>

            <div v-else-if="!activeTicket" class="flex flex-1 flex-col items-center justify-center text-center text-[var(--muted)]">
              <MessageSquare :size="36" class="mb-3 opacity-40" />
              <p class="text-sm">{{ t('tickets.user.selectTicket') }}</p>
            </div>

            <template v-else>
              <!-- Detail Header -->
              <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-xs text-[var(--muted)]">{{ activeTicket.ticket_no }}</span>
                    <span class="badge rounded-full px-2 py-0.5 text-xs font-medium" :class="statusBadgeClass(activeTicket.status)">
                      {{ t(`tickets.statuses.${activeTicket.status}`) }}
                    </span>
                    <span class="badge rounded-full px-2 py-0.5 text-xs">
                      {{ t(`tickets.categories.${activeTicket.category}`) }}
                    </span>
                    <span class="badge rounded-full px-2 py-0.5 text-xs font-medium" :class="priorityBadgeClass(activeTicket.priority)">
                      {{ t(`tickets.priorities.${activeTicket.priority}`) }}
                    </span>
                  </div>
                  <h3 class="mt-1.5 text-base font-semibold text-[var(--text)]">{{ activeTicket.subject }}</h3>
                  <div v-if="activeTicket.related_order_no || activeTicket.related_request_id" class="mt-1 flex flex-wrap gap-3 text-xs text-[var(--muted)]">
                    <span v-if="activeTicket.related_order_no">
                      {{ t('tickets.fields.orderNo') }}: <code class="font-mono">{{ activeTicket.related_order_no }}</code>
                    </span>
                    <span v-if="activeTicket.related_request_id">
                      {{ t('tickets.fields.requestId') }}: <code class="font-mono">{{ activeTicket.related_request_id }}</code>
                    </span>
                  </div>
                </div>

                <button
                  v-if="activeTicket.status !== 'closed'"
                  class="btn btn-secondary btn-sm"
                  :disabled="submitting"
                  @click="showCloseConfirm = true"
                >
                  <CheckCircle2 :size="14" />
                  <span>{{ t('tickets.user.closeButton') }}</span>
                </button>
              </div>

              <TicketInvoiceCard
                v-if="activeTicket.invoice"
                :invoice="activeTicket.invoice"
                class="mt-3"
              />

              <!-- Conversation Timeline -->
              <div class="my-4 flex-1 space-y-3 overflow-y-auto pr-1" style="max-height: 440px;">
                <div
                  v-for="msg in activeTicket.messages || []"
                  :key="msg.id"
                  class="flex"
                  :class="msg.sender_role === 'user' ? 'justify-end' : msg.sender_role === 'system' ? 'justify-center' : 'justify-start'"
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
                      msg.sender_role === 'user'
                        ? 'border-primary-500/30 bg-primary-50/70 text-[var(--text)] dark:bg-primary-950/30'
                        : 'border-[var(--border)] bg-black/[0.02] text-[var(--text)] dark:bg-white/[0.03]'
                    "
                  >
                    <div class="mb-1 flex items-center justify-between gap-4 text-xs text-[var(--muted)]">
                      <span class="font-medium">{{ t(`tickets.roles.${msg.sender_role}`) }}</span>
                      <span>{{ formatDateTime(msg.created_at) }}</span>
                    </div>
                    <p class="whitespace-pre-wrap break-words leading-relaxed">{{ msg.body }}</p>
                    <div v-if="msg.attachments && msg.attachments.length > 0" class="mt-2.5 flex flex-wrap gap-2">
                      <TicketAttachmentImage
                        v-for="att in msg.attachments"
                        :key="att.id"
                        :attachment="att"
                        :ticket-id="activeTicket.id"
                        scope="user"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <!-- Reply Form -->
              <div v-if="activeTicket.status === 'closed'" class="rounded-xl border border-[var(--border)] bg-black/[0.02] p-3 text-center text-xs text-[var(--muted)] dark:bg-white/[0.02]">
                {{ t('tickets.user.closedHint') }}
              </div>
              <div v-else class="space-y-3 border-t border-[var(--border)] pt-3">
                <textarea
                  v-model="replyBody"
                  rows="3"
                  class="input w-full resize-none"
                  :placeholder="t('tickets.user.replyPlaceholder')"
                  @paste="replyUploaderRef?.handlePaste($event)"
                />
                <TicketScreenshotUploader ref="replyUploaderRef" v-model="replyAttachments" />
                <div class="flex justify-end">
                  <button
                    class="btn btn-primary"
                    :disabled="submitting || (!replyBody.trim() && replyAttachments.length === 0)"
                    @click="submitReply"
                  >
                    <Send :size="14" />
                    <span>{{ t('tickets.user.sendReply') }}</span>
                  </button>
                </div>
              </div>
            </template>
          </div>
        </div>
        </div>
      </div>
    </PearlAccountPage>

    <!-- Create Ticket Modal -->
    <BaseDialog
      :show="showCreateModal"
      :title="t('tickets.user.createModalTitle')"
      width="wide"
      @close="showCreateModal = false"
    >
      <div class="space-y-3">
        <div>
          <label class="mb-1.5 block text-xs text-[var(--muted)]">{{ t('tickets.user.categoryLabel') }}</label>
          <div data-testid="ticket-create-categories" class="flex flex-wrap gap-2">
            <button
              v-for="cat in categoryOptions"
              :key="cat"
              type="button"
              :data-category="cat"
              :aria-pressed="createForm.category === cat"
              class="rounded-full border px-3 py-1.5 text-xs font-medium transition"
              :class="
                createForm.category === cat
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]'
              "
              @click="selectCreateCategory(cat)"
            >
              {{ t(`tickets.categories.${cat}`) }}
            </button>
          </div>
        </div>

        <!-- IP Whitelist Self-Service Section -->
        <template v-if="createForm.category === 'ip_whitelist'">
          <TicketIPWhitelistPanel />
          <div class="border-t border-[var(--border)] pt-2">
            <button
              type="button"
              data-testid="ip-whitelist-manual-toggle"
              class="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              @click="showIpWhitelistManualTicket = !showIpWhitelistManualTicket"
            >
              {{ showIpWhitelistManualTicket ? '▾' : '▸' }} {{ t('tickets.ipWhitelist.manualTicketToggle') }}
            </button>
            <p v-if="showIpWhitelistManualTicket" class="mt-1 text-xs text-[var(--muted)]">
              {{ t('tickets.ipWhitelist.manualTicketHint') }}
            </p>
          </div>
        </template>

        <div
          v-if="showCreateTicketFields && isBelowMinBalance"
          data-testid="ticket-modal-min-balance-hint"
          class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <span>
            {{
              t('tickets.user.minBalanceBanner', {
                min: formatUsdAmount(minTicketBalance),
                current: formatUsdAmount(currentUserBalance),
              })
            }}
          </span>
          <button type="button" class="btn btn-secondary btn-sm" @click="goToRecharge">
            {{ t('tickets.user.goRecharge') }}
          </button>
        </div>

        <template v-if="showCreateTicketFields">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.user.priorityLabel') }}</label>
            <select v-model="createForm.priority" class="input w-full sm:w-64">
              <option value="low">{{ t('tickets.priorities.low') }}</option>
              <option value="normal">{{ t('tickets.priorities.normal') }}</option>
              <option value="high">{{ t('tickets.priorities.high') }}</option>
              <option value="urgent">{{ t('tickets.priorities.urgent') }}</option>
            </select>
          </div>

        <!-- Invoice Specific Section -->
        <template v-if="createForm.category === 'invoice'">
          <div class="pearl-callout pearl-callout--accent flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <div>
              <span class="text-[var(--muted)]">{{ t('tickets.invoice.itemLabel') }}：</span>
              <span class="font-semibold" style="color: var(--accent);">{{ defaultInvoiceItemName }}</span>
            </div>
            <span class="font-mono font-semibold" style="color: var(--accent);">
              {{
                parsedInvoiceFeeAmount > 0
                  ? t('tickets.invoice.selectedSummaryWithFee', {
                      count: invoiceForm.order_ids.length,
                      ordersAmount: `¥${selectedInvoiceOrdersTotal.toFixed(2)}`,
                      feeAmount: `¥${parsedInvoiceFeeAmount.toFixed(2)}`,
                      amount: `¥${selectedInvoiceTotal.toFixed(2)}`,
                    })
                  : t('tickets.invoice.selectedSummary', {
                      count: invoiceForm.order_ids.length,
                      amount: `¥${selectedInvoiceTotal.toFixed(2)}`,
                    })
              }}
            </span>
          </div>

          <!-- Select Orders (Single / Multi) -->
          <div class="space-y-2 rounded-xl border border-[var(--border)] p-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-medium text-[var(--text)]">{{ t('tickets.invoice.ordersLabel') }}</span>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" class="btn btn-secondary btn-sm" @click="selectAllInvoiceOrders">
                  {{ t('tickets.invoice.selectAllAvailable') }}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" @click="selectRecent30dOrders">
                  {{ t('tickets.invoice.selectLast30Days') }}
                </button>
                <button type="button" class="btn btn-secondary btn-sm" @click="invoiceForm.order_ids = []">
                  {{ t('tickets.invoice.clearSelection') }}
                </button>
              </div>
            </div>

            <div v-if="invoiceOrdersLoading" class="py-4 text-center text-xs text-[var(--muted)]">
              {{ t('tickets.invoice.ordersLoading') }}
            </div>
            <div v-else-if="invoiceOrders.length === 0" class="py-4 text-center text-xs text-[var(--muted)]">
              {{ t('tickets.invoice.ordersEmpty') }}
            </div>
            <div v-else class="max-h-48 divide-y divide-[var(--border)] overflow-y-auto rounded-lg border border-[var(--border)]">
              <label
                v-for="ord in invoiceOrders"
                :key="ord.order_id"
                class="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                :class="{ 'cursor-not-allowed opacity-55': ord.already_invoiced }"
              >
                <div class="flex min-w-0 items-center gap-2.5">
                  <input
                    type="checkbox"
                    :disabled="ord.already_invoiced"
                    :checked="invoiceForm.order_ids.includes(ord.order_id)"
                    @change="toggleInvoiceOrder(ord.order_id)"
                  />
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="truncate font-mono font-medium text-[var(--text)]">{{ ord.order_no }}</span>
                      <span class="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-600 dark:bg-dark-700 dark:text-gray-300">
                        {{ orderTypeLabel(ord.order_type) }}
                      </span>
                      <span
                        v-if="ord.already_invoiced"
                        class="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300"
                      >
                        {{ t('tickets.invoice.alreadyInvoicedBadge', { ticketNo: ord.invoice_ticket_no || '-' }) }}
                      </span>
                    </div>
                    <p class="text-[11px] text-[var(--muted)]">
                      {{ formatDateTime(ord.paid_at || ord.created_at) }}
                    </p>
                  </div>
                </div>
                <span class="shrink-0 font-mono font-semibold text-[var(--text)]">
                  ¥{{ ord.invoiceable_amount.toFixed(2) }}
                </span>
              </label>
            </div>
          </div>

          <!-- Extra Invoice Handling Fee (Optional) -->
          <div class="rounded-xl border border-[var(--border)] p-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <label class="text-xs font-medium text-[var(--text)]">{{ t('tickets.invoice.feeAmountOptionalLabel') }}</label>
              <div class="flex items-center gap-1.5">
                <span class="text-xs text-[var(--muted)]">¥</span>
                <input
                  v-model="invoiceForm.fee_amount"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  class="input w-40 text-right font-mono"
                  :placeholder="t('tickets.invoice.feeAmountPlaceholder')"
                />
              </div>
            </div>
            <p class="mt-1 text-[11px]" :class="invoiceFeeInvalid ? 'text-red-500' : 'text-[var(--muted)]'">
              {{ invoiceFeeInvalid ? t('tickets.invoice.feeAmountInvalid') : t('tickets.invoice.feeAmountHint') }}
            </p>
          </div>

          <!-- Saved Invoice Profiles Bar -->
          <div class="space-y-2 rounded-xl border border-[var(--border)] bg-black/[0.015] p-3 dark:bg-white/[0.02]">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-medium text-[var(--text)]">{{ t('tickets.invoice.savedProfilesLabel') }}</span>
              <div class="flex flex-wrap gap-1.5">
                <button type="button" class="btn btn-secondary btn-sm" @click="resetInvoiceProfileForm">
                  {{ t('tickets.invoice.newProfileButton') }}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  :disabled="savingProfile"
                  @click="saveCurrentInvoiceProfile"
                >
                  {{ t('tickets.invoice.saveProfileButton') }}
                </button>
              </div>
            </div>
            <div v-if="savedInvoiceProfiles.length > 0" class="flex flex-wrap gap-2">
              <div
                v-for="prof in savedInvoiceProfiles"
                :key="prof.id || prof.title"
                class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition cursor-pointer"
                :class="
                  activeProfileId && prof.id === activeProfileId
                    ? 'border-primary-500 bg-primary-500/10 text-primary-700 dark:text-primary-300 font-medium'
                    : 'border-[var(--border)] bg-white text-[var(--text)] hover:border-primary-400 dark:bg-dark-800'
                "
                @click="applySavedProfile(prof, true)"
              >
                <span class="max-w-[200px] truncate">{{ prof.title }}</span>
                <span
                  v-if="prof.is_default"
                  class="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300"
                >
                  {{ t('tickets.invoice.defaultBadge') }}
                </span>
                <button
                  v-if="prof.id"
                  type="button"
                  class="ml-0.5 rounded-full px-1 text-[11px] text-[var(--muted)] hover:bg-red-500/15 hover:text-red-500"
                  :title="t('common.delete')"
                  @click.stop="removeInvoiceProfile(prof)"
                >
                  ×
                </button>
              </div>
            </div>
          </div>

          <!-- Invoice Title Form -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.typeLabel') }}</label>
              <select v-model="invoiceForm.invoice_type" class="input w-full" @change="onInvoiceTypeChange">
                <option value="company_normal">{{ t('tickets.invoice.types.company_normal') }}</option>
                <option value="company_special">{{ t('tickets.invoice.types.company_special') }}</option>
                <option value="personal_normal">{{ t('tickets.invoice.types.personal_normal') }}</option>
              </select>
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.emailLabel') }} *</label>
              <input
                v-model="invoiceForm.receive_email"
                type="email"
                class="input w-full"
                :placeholder="t('tickets.invoice.emailPlaceholder')"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div :class="{ 'sm:col-span-2': invoiceForm.invoice_type === 'personal_normal' }">
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.titleLabel') }} *</label>
              <input
                v-model="invoiceForm.title"
                type="text"
                class="input w-full"
                :placeholder="t('tickets.invoice.titlePlaceholder')"
              />
            </div>
            <div v-if="invoiceForm.invoice_type !== 'personal_normal'">
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.taxIdLabel') }} *</label>
              <input
                v-model="invoiceForm.tax_id"
                type="text"
                class="input w-full uppercase"
                :placeholder="t('tickets.invoice.taxIdPlaceholder')"
              />
            </div>
          </div>

          <div>
            <button
              type="button"
              class="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              @click="showMoreInvoiceFields = !showMoreInvoiceFields"
            >
              {{ showMoreInvoiceFields ? '▾' : '▸' }} {{ t('tickets.invoice.moreFieldsToggle') }}
            </button>
            <div v-if="showMoreInvoiceFields" class="mt-2 grid grid-cols-1 gap-3 rounded-lg border border-[var(--border)] p-3 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.bankNameLabel') }}</label>
                <input v-model="invoiceForm.bank_name" type="text" class="input w-full" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.bankAccountLabel') }}</label>
                <input v-model="invoiceForm.bank_account" type="text" class="input w-full" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.addressLabel') }}</label>
                <input v-model="invoiceForm.company_address" type="text" class="input w-full" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.phoneLabel') }}</label>
                <input v-model="invoiceForm.company_phone" type="text" class="input w-full" />
              </div>
              <div class="sm:col-span-2">
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.invoice.remarkLabel') }}</label>
                <input v-model="invoiceForm.remark" type="text" class="input w-full" />
              </div>
            </div>
          </div>

          <label class="flex cursor-pointer items-center gap-2 text-xs text-[var(--muted)]">
            <input v-model="saveProfileOnSubmit" type="checkbox" />
            <span>{{ t('tickets.invoice.saveProfileCheckbox') }}</span>
          </label>
        </template>

          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">
              {{ createForm.category === 'invoice' ? t('tickets.invoice.subjectOptionalLabel') : t('tickets.user.subjectLabel') }}
            </label>
            <input
              v-model="createForm.subject"
              type="text"
              class="input w-full"
              :placeholder="t('tickets.user.subjectPlaceholder')"
            />
          </div>

          <div v-if="createForm.category !== 'invoice'" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.user.orderNoLabel') }}</label>
              <input
                v-model="createForm.related_order_no"
                type="text"
                class="input w-full"
                :placeholder="t('tickets.user.orderNoPlaceholder')"
              />
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.user.requestIdLabel') }}</label>
              <input
                v-model="createForm.related_request_id"
                type="text"
                class="input w-full"
                :placeholder="t('tickets.user.requestIdPlaceholder')"
              />
            </div>
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">
              {{ createForm.category === 'invoice' ? t('tickets.invoice.bodyOptionalLabel') : t('tickets.user.bodyLabel') }}
            </label>
            <textarea
              v-model="createForm.body"
              :rows="createForm.category === 'invoice' ? 3 : 5"
              class="input w-full resize-none"
              :placeholder="createForm.category === 'invoice' ? t('tickets.invoice.bodyOptionalPlaceholder') : t('tickets.user.bodyPlaceholder')"
              @paste="createUploaderRef?.handlePaste($event)"
            />
          </div>
          <TicketScreenshotUploader ref="createUploaderRef" v-model="createAttachments" />
        </template>
      </div>
      <template #footer>
        <template v-if="createForm.category === 'ip_whitelist' && !showIpWhitelistManualTicket">
          <button class="btn btn-secondary" @click="showCreateModal = false">
            {{ t('tickets.ipWhitelist.closeButton') }}
          </button>
        </template>
        <template v-else>
          <span
            v-if="createDisabledReason"
            data-testid="ticket-create-disabled-hint"
            class="mr-auto text-xs text-[var(--muted)]"
          >
            {{ createDisabledReason }}
          </span>
          <button class="btn btn-secondary" @click="showCreateModal = false">
            {{ t('tickets.common.cancel') }}
          </button>
          <button
            class="btn btn-primary"
            :disabled="submitting || isBelowMinBalance || !canSubmitCreate"
            @click="submitCreate"
          >
            {{ t('tickets.common.submit') }}
          </button>
        </template>
      </template>
    </BaseDialog>

    <!-- Close Confirm Dialog -->
    <BaseDialog
      :show="showCloseConfirm"
      :title="t('tickets.user.closeConfirmTitle')"
      @close="showCloseConfirm = false"
    >
      <p class="text-sm text-[var(--muted)]">{{ t('tickets.user.closeConfirmMessage') }}</p>
      <template #footer>
        <button class="btn btn-secondary" @click="showCloseConfirm = false">
          {{ t('tickets.common.cancel') }}
        </button>
        <button class="btn btn-primary" :disabled="submitting" @click="confirmCloseTicket">
          {{ t('tickets.user.closeButton') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { AlertCircle, CheckCircle2, MessageSquare, Plus, Receipt, RefreshCw, Send, ShieldCheck } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import TicketAttachmentImage from '@/components/tickets/TicketAttachmentImage.vue'
import TicketInvoiceCard from '@/components/tickets/TicketInvoiceCard.vue'
import TicketIPWhitelistPanel from '@/components/tickets/TicketIPWhitelistPanel.vue'
import TicketScreenshotUploader from '@/components/tickets/TicketScreenshotUploader.vue'
import ticketsAPI, {
  type InvoiceableOrder,
  type InvoiceProfile,
  type SupportTicket,
  type TicketAttachment,
  type TicketCategory,
  type TicketInvoiceType,
  type TicketPriority,
  type TicketStatus,
} from '@/api/tickets'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatDateTime } from '@/utils/format'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()

const categoryOptions: TicketCategory[] = [
  'billing',
  'api_error',
  'account',
  'subsite',
  'invoice',
  'ip_whitelist',
  'other',
]

const minTicketBalance = computed(() => appStore.ticketMinBalance)
const currentUserBalance = computed(() => Number(authStore.user?.balance ?? 0))
const isBelowMinBalance = computed(
  () => minTicketBalance.value > 0 && currentUserBalance.value + 1e-9 < minTicketBalance.value,
)

function formatUsdAmount(value: number): string {
  const num = Number(value) || 0
  return num < 0 ? `-$${Math.abs(num).toFixed(2)}` : `$${num.toFixed(2)}`
}

function goToRecharge(): void {
  void router.push('/purchase')
}

const loading = ref(false)
const detailLoading = ref(false)
const submitting = ref(false)
const currentPage = ref(1)
const totalPages = ref(1)
const tickets = ref<SupportTicket[]>([])
const activeTicket = ref<SupportTicket | null>(null)

const filters = reactive({
  search: '',
  status: '',
  category: '',
})

const ticketSummary = reactive({
  total: 0,
  waitingUser: 0,
  active: 0,
  resolved: 0,
})
let summaryRequestVersion = 0

function applyServerSummary(summary: { total: number; open: number; in_progress: number; waiting_user: number; resolved: number; closed: number }): void {
  ticketSummary.total = summary.total ?? 0
  ticketSummary.waitingUser = summary.waiting_user ?? 0
  ticketSummary.active = (summary.open ?? 0) + (summary.in_progress ?? 0)
  ticketSummary.resolved = (summary.resolved ?? 0) + (summary.closed ?? 0)
}

async function refreshGlobalSummaryBuckets(total: number, category?: string, search?: string): Promise<void> {
  const version = ++summaryRequestVersion
  try {
    const base = { page: 1, page_size: 1, category, search }
    const [waitingRes, openRes, progressRes, resolvedRes, closedRes] = await Promise.all([
      ticketsAPI.listMyTickets({ ...base, status: 'waiting_user' }),
      ticketsAPI.listMyTickets({ ...base, status: 'open' }),
      ticketsAPI.listMyTickets({ ...base, status: 'in_progress' }),
      ticketsAPI.listMyTickets({ ...base, status: 'resolved' }),
      ticketsAPI.listMyTickets({ ...base, status: 'closed' }),
    ])
    if (version !== summaryRequestVersion) return
    ticketSummary.total = total
    ticketSummary.waitingUser = waitingRes.total ?? 0
    ticketSummary.active = (openRes.total ?? 0) + (progressRes.total ?? 0)
    ticketSummary.resolved = (resolvedRes.total ?? 0) + (closedRes.total ?? 0)
  } catch {
    // Keep last known counts if bucket refresh fails
  }
}

function quickFilterTicketStatus(status: string): void {
  filters.status = filters.status === status ? '' : status
  void loadTickets(1)
}

const replyBody = ref('')
const replyAttachments = ref<TicketAttachment[]>([])
const replyUploaderRef = ref<InstanceType<typeof TicketScreenshotUploader> | null>(null)

const showCreateModal = ref(false)
const showCloseConfirm = ref(false)
const showIpWhitelistManualTicket = ref(false)
const createAttachments = ref<TicketAttachment[]>([])
const createUploaderRef = ref<InstanceType<typeof TicketScreenshotUploader> | null>(null)
const createForm = reactive({
  subject: '',
  category: 'billing' as TicketCategory,
  priority: 'normal' as TicketPriority,
  related_order_no: '',
  related_request_id: '',
  body: '',
})

const showCreateTicketFields = computed(
  () => createForm.category !== 'ip_whitelist' || showIpWhitelistManualTicket.value,
)

const invoiceOrdersLoading = ref(false)
const invoiceOrders = ref<InvoiceableOrder[]>([])
const savedInvoiceProfiles = ref<InvoiceProfile[]>([])
const activeProfileId = ref<number | null>(null)
const saveProfileOnSubmit = ref(true)
const savingProfile = ref(false)
const defaultInvoiceItemName = ref('信息技术服务费')
const showMoreInvoiceFields = ref(false)
const invoiceForm = reactive({
  invoice_type: 'company_normal' as TicketInvoiceType,
  title: '',
  tax_id: '',
  receive_email: '',
  bank_name: '',
  bank_account: '',
  company_address: '',
  company_phone: '',
  remark: '',
  fee_amount: '',
  order_ids: [] as number[],
})

const selectedInvoiceOrdersTotal = computed(() => {
  const picked = new Set(invoiceForm.order_ids)
  return invoiceOrders.value.reduce((acc, ord) => {
    if (!picked.has(ord.order_id)) return acc
    return acc + ord.invoiceable_amount
  }, 0)
})

const parsedInvoiceFeeAmount = computed(() => {
  const raw = String(invoiceForm.fee_amount ?? '').trim()
  if (raw === '') return 0
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 1000000) return 0
  return Math.round(n * 100) / 100
})

const invoiceFeeInvalid = computed(() => {
  const raw = String(invoiceForm.fee_amount ?? '').trim()
  if (raw === '') return false
  const n = Number(raw)
  return !Number.isFinite(n) || n < 0 || n > 1000000
})

const selectedInvoiceTotal = computed(() => {
  return Math.round((selectedInvoiceOrdersTotal.value + parsedInvoiceFeeAmount.value) * 100) / 100
})

const canSubmitCreate = computed(() => {
  if (createForm.category !== 'invoice') {
    return Boolean(createForm.subject.trim() && createForm.body.trim())
  }
  if (!invoiceForm.title.trim() || !invoiceForm.receive_email.trim() || !invoiceForm.receive_email.includes('@')) {
    return false
  }
  if (invoiceForm.invoice_type !== 'personal_normal' && !invoiceForm.tax_id.trim()) {
    return false
  }
  if (invoiceFeeInvalid.value) {
    return false
  }
  return invoiceForm.order_ids.length > 0
})

const createDisabledReason = computed(() => {
  if (submitting.value || isBelowMinBalance.value) return ''
  if (createForm.category !== 'invoice') {
    if (!createForm.subject.trim()) return t('tickets.user.submitHintMissingSubject')
    if (!createForm.body.trim()) return t('tickets.user.submitHintMissingBody')
    return ''
  }
  if (invoiceForm.order_ids.length === 0) return t('tickets.invoice.submitHintMissingOrders')
  if (!invoiceForm.title.trim()) return t('tickets.invoice.submitHintMissingTitle')
  if (!invoiceForm.receive_email.trim() || !invoiceForm.receive_email.includes('@')) {
    return t('tickets.invoice.submitHintInvalidEmail')
  }
  if (invoiceForm.invoice_type !== 'personal_normal' && !invoiceForm.tax_id.trim()) {
    return t('tickets.invoice.submitHintMissingTaxId')
  }
  if (invoiceFeeInvalid.value) return t('tickets.invoice.feeAmountInvalid')
  return ''
})

function orderTypeLabel(raw: string): string {
  if (raw === 'balance' || raw === 'subscription') {
    return t(`tickets.invoice.orderTypes.${raw}`)
  }
  return raw || '—'
}

function toggleInvoiceOrder(orderId: number): void {
  const idx = invoiceForm.order_ids.indexOf(orderId)
  if (idx >= 0) {
    invoiceForm.order_ids.splice(idx, 1)
  } else {
    invoiceForm.order_ids.push(orderId)
  }
}

function selectAllInvoiceOrders(): void {
  invoiceForm.order_ids = invoiceOrders.value
    .filter((o) => !o.already_invoiced)
    .slice(0, 50)
    .map((o) => o.order_id)
}

function selectRecent30dOrders(): void {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000
  invoiceForm.order_ids = invoiceOrders.value
    .filter((o) => {
      if (o.already_invoiced) return false
      const ts = Date.parse(o.paid_at || o.created_at)
      return Number.isFinite(ts) && ts >= cutoff
    })
    .slice(0, 50)
    .map((o) => o.order_id)
}

function onInvoiceTypeChange(): void {
  if (invoiceForm.invoice_type === 'company_special') {
    showMoreInvoiceFields.value = true
  }
}

function applySavedProfile(profile: InvoiceProfile, forceOverwrite = true): void {
  if (!forceOverwrite && invoiceForm.title.trim()) return
  activeProfileId.value = profile.id ?? null
  if (profile.invoice_type) {
    invoiceForm.invoice_type = profile.invoice_type
  }
  invoiceForm.title = profile.title || ''
  invoiceForm.tax_id = profile.tax_id || ''
  invoiceForm.receive_email = profile.receive_email || authStore.user?.email || ''
  invoiceForm.bank_name = profile.bank_name || ''
  invoiceForm.bank_account = profile.bank_account || ''
  invoiceForm.company_address = profile.company_address || ''
  invoiceForm.company_phone = profile.company_phone || ''
  if (
    profile.invoice_type === 'company_special' ||
    profile.bank_name ||
    profile.bank_account ||
    profile.company_address ||
    profile.company_phone
  ) {
    showMoreInvoiceFields.value = true
  }
}

function resetInvoiceProfileForm(): void {
  activeProfileId.value = null
  invoiceForm.title = ''
  invoiceForm.tax_id = ''
  invoiceForm.receive_email = authStore.user?.email || ''
  invoiceForm.bank_name = ''
  invoiceForm.bank_account = ''
  invoiceForm.company_address = ''
  invoiceForm.company_phone = ''
}

async function saveCurrentInvoiceProfile(): Promise<void> {
  if (!invoiceForm.title.trim() || !invoiceForm.receive_email.trim() || !invoiceForm.receive_email.includes('@')) {
    appStore.showError(t('tickets.invoice.profileNeedTitleEmail'))
    return
  }
  if (invoiceForm.invoice_type !== 'personal_normal' && !invoiceForm.tax_id.trim()) {
    appStore.showError(t('tickets.invoice.profileNeedTitleEmail'))
    return
  }
  savingProfile.value = true
  try {
    const saved = await ticketsAPI.saveInvoiceProfile({
      id: activeProfileId.value ?? undefined,
      invoice_type: invoiceForm.invoice_type,
      title: invoiceForm.title.trim(),
      tax_id: invoiceForm.invoice_type === 'personal_normal' ? '' : invoiceForm.tax_id.trim(),
      receive_email: invoiceForm.receive_email.trim(),
      bank_name: invoiceForm.bank_name.trim(),
      bank_account: invoiceForm.bank_account.trim(),
      company_address: invoiceForm.company_address.trim(),
      company_phone: invoiceForm.company_phone.trim(),
      is_default: true,
    })
    activeProfileId.value = saved.id ?? null
    const existingIdx = savedInvoiceProfiles.value.findIndex((p) => p.id === saved.id)
    if (existingIdx >= 0) {
      savedInvoiceProfiles.value.splice(existingIdx, 1, saved)
    } else {
      savedInvoiceProfiles.value.unshift(saved)
    }
    appStore.showSuccess(t('tickets.invoice.profileSavedSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save invoice profile'))
  } finally {
    savingProfile.value = false
  }
}

async function removeInvoiceProfile(profile: InvoiceProfile): Promise<void> {
  if (!profile.id) return
  try {
    await ticketsAPI.deleteInvoiceProfile(profile.id)
    savedInvoiceProfiles.value = savedInvoiceProfiles.value.filter((p) => p.id !== profile.id)
    if (activeProfileId.value === profile.id) {
      activeProfileId.value = null
    }
    appStore.showSuccess(t('tickets.invoice.profileDeletedSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete invoice profile'))
  }
}

async function loadInvoiceableData(): Promise<void> {
  invoiceOrdersLoading.value = true
  try {
    const res = await ticketsAPI.listInvoiceableOrders()
    invoiceOrders.value = res.items || []
    savedInvoiceProfiles.value = res.saved_profiles || []
    if (res.default_item_name) {
      defaultInvoiceItemName.value = res.default_item_name
    }
    const preferredProfile =
      savedInvoiceProfiles.value.find((p) => p.is_default) ||
      savedInvoiceProfiles.value[0] ||
      res.last_profile
    if (preferredProfile && !invoiceForm.title.trim()) {
      applySavedProfile(preferredProfile, false)
    }
    if (!invoiceForm.receive_email && authStore.user?.email) {
      invoiceForm.receive_email = authStore.user.email
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load invoiceable orders'))
  } finally {
    invoiceOrdersLoading.value = false
  }
}

watch(
  () => createForm.category,
  (val) => {
    if (showCreateModal.value && val === 'invoice') {
      void loadInvoiceableData()
    }
  },
)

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

function priorityBadgeClass(priority: TicketPriority): string {
  switch (priority) {
    case 'urgent':
      return 'badge-danger'
    case 'high':
      return 'badge-warning'
    case 'normal':
      return 'badge-primary'
    default:
      return ''
  }
}

async function loadTickets(page = 1): Promise<void> {
  loading.value = true
  currentPage.value = page
  try {
    const category = filters.category || undefined
    const search = filters.search.trim() || undefined

    if (filters.status === 'active' || filters.status === 'resolved_group') {
      const statuses = filters.status === 'active' ? (['open', 'in_progress'] as const) : (['resolved', 'closed'] as const)
      const [firstRes, secondRes] = await Promise.all(
        statuses.map((st) =>
          ticketsAPI.listMyTickets({
            page: 1,
            page_size: 50,
            status: st,
            category,
            search,
          }),
        ),
      )
      const mergedMap = new Map<number, SupportTicket>()
      for (const item of [...(firstRes.items || []), ...(secondRes.items || [])]) {
        mergedMap.set(item.id, item)
      }
      tickets.value = [...mergedMap.values()].sort(
        (a, b) => Date.parse(b.updated_at || b.created_at) - Date.parse(a.updated_at || a.created_at),
      )
      totalPages.value = 1
      if (firstRes.summary) {
        applyServerSummary(firstRes.summary)
      } else if (!category && !search) {
        const groupTotal = (firstRes.total ?? firstRes.items?.length ?? 0) + (secondRes.total ?? secondRes.items?.length ?? 0)
        if (filters.status === 'active') ticketSummary.active = groupTotal
        else ticketSummary.resolved = groupTotal
      }
    } else {
      const res = await ticketsAPI.listMyTickets({
        page,
        page_size: 20,
        status: filters.status || undefined,
        category,
        search,
      })
      tickets.value = res.items || []
      totalPages.value = Math.max(1, res.pages || 1)
      if (res.summary) {
        applyServerSummary(res.summary)
      } else if (!filters.status) {
        const serverTotal = typeof res.total === 'number' ? res.total : tickets.value.length
        if (serverTotal <= tickets.value.length) {
          let waitingUser = 0
          let active = 0
          let resolved = 0
          for (const item of tickets.value) {
            if (item.status === 'waiting_user') waitingUser += 1
            else if (item.status === 'open' || item.status === 'in_progress') active += 1
            else if (item.status === 'resolved' || item.status === 'closed') resolved += 1
          }
          ticketSummary.total = serverTotal
          ticketSummary.waitingUser = waitingUser
          ticketSummary.active = active
          ticketSummary.resolved = resolved
        } else {
          ticketSummary.total = serverTotal
          void refreshGlobalSummaryBuckets(serverTotal, category, search)
        }
      }
    }

    if (!activeTicket.value && tickets.value.length > 0) {
      await selectTicket(tickets.value[0].id)
    } else if (activeTicket.value) {
      const updated = tickets.value.find((item) => item.id === activeTicket.value?.id)
      if (!updated && tickets.value.length > 0) {
        await selectTicket(tickets.value[0].id)
      }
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
    activeTicket.value = await ticketsAPI.getMyTicket(id)
    const row = tickets.value.find((item) => item.id === id)
    if (row) {
      row.user_unread = false
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load ticket detail'))
  } finally {
    detailLoading.value = false
  }
}

function changeFilterCategory(category: string): void {
  filters.category = category
  void loadTickets(1)
}

function selectCreateCategory(category: TicketCategory): void {
  createForm.category = category
  if (category === 'ip_whitelist') {
    showIpWhitelistManualTicket.value = false
  }
}

function openCreateModal(defaultCategory: TicketCategory = 'billing'): void {
  if (defaultCategory !== 'ip_whitelist' && isBelowMinBalance.value) {
    appStore.showError(
      t('tickets.user.minBalanceBanner', {
        min: formatUsdAmount(minTicketBalance.value),
        current: formatUsdAmount(currentUserBalance.value),
      }),
    )
    return
  }
  createForm.subject = ''
  createForm.category = defaultCategory
  createForm.priority = 'normal'
  createForm.related_order_no = ''
  createForm.related_request_id = ''
  createForm.body = ''
  showIpWhitelistManualTicket.value = false
  createAttachments.value = []
  invoiceForm.order_ids = []
  invoiceForm.fee_amount = ''
  invoiceForm.remark = ''
  showMoreInvoiceFields.value = false
  showCreateModal.value = true
  if (defaultCategory === 'invoice') {
    void loadInvoiceableData()
  }
}

async function submitCreate(): Promise<void> {
  if (!canSubmitCreate.value) return
  submitting.value = true
  try {
    const isInvoice = createForm.category === 'invoice'
    const created = await ticketsAPI.createMyTicket({
      subject: createForm.subject.trim() || undefined,
      category: createForm.category,
      priority: createForm.priority,
      body: createForm.body.trim() || undefined,
      related_order_no: createForm.related_order_no.trim() || undefined,
      related_request_id: createForm.related_request_id.trim() || undefined,
      attachment_ids: createAttachments.value.map((a) => a.id),
      invoice: isInvoice
        ? {
            invoice_type: invoiceForm.invoice_type,
            title: invoiceForm.title.trim(),
            tax_id: invoiceForm.invoice_type === 'personal_normal' ? '' : invoiceForm.tax_id.trim(),
            receive_email: invoiceForm.receive_email.trim(),
            bank_name: invoiceForm.bank_name.trim() || undefined,
            bank_account: invoiceForm.bank_account.trim() || undefined,
            company_address: invoiceForm.company_address.trim() || undefined,
            company_phone: invoiceForm.company_phone.trim() || undefined,
            remark: invoiceForm.remark.trim() || undefined,
            fee_amount: parsedInvoiceFeeAmount.value,
            save_profile: saveProfileOnSubmit.value,
            order_ids: [...invoiceForm.order_ids],
          }
        : undefined,
    })
    showCreateModal.value = false
    appStore.showSuccess(t('tickets.user.createSuccess'))
    await loadTickets(1)
    await selectTicket(created.id)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to submit ticket'))
  } finally {
    submitting.value = false
  }
}

async function submitReply(): Promise<void> {
  if (!activeTicket.value) return
  if (!replyBody.value.trim() && replyAttachments.value.length === 0) return
  submitting.value = true
  try {
    await ticketsAPI.replyMyTicket(activeTicket.value.id, {
      body: replyBody.value.trim(),
      attachment_ids: replyAttachments.value.map((a) => a.id),
    })
    replyBody.value = ''
    replyAttachments.value = []
    appStore.showSuccess(t('tickets.user.replySuccess'))
    await Promise.all([selectTicket(activeTicket.value.id), loadTickets(currentPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to send reply'))
  } finally {
    submitting.value = false
  }
}

async function confirmCloseTicket(): Promise<void> {
  if (!activeTicket.value) return
  submitting.value = true
  try {
    await ticketsAPI.closeMyTicket(activeTicket.value.id)
    showCloseConfirm.value = false
    appStore.showSuccess(t('tickets.user.closeSuccess'))
    await Promise.all([selectTicket(activeTicket.value.id), loadTickets(currentPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to close ticket'))
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void authStore.refreshUser?.().catch(() => undefined)
  void loadTickets(1)
  if (route.query.category === 'ip_whitelist') {
    openCreateModal('ip_whitelist')
    void router.replace({ path: '/tickets' })
  }
})
</script>
