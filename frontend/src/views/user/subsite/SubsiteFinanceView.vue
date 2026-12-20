<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteFinance')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-5">
      <div class="pearl-segment-switch max-w-full overflow-x-auto" role="tablist">
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'wallet'" @click="switchSubTab('wallet')">
          {{ t('subsite.workspace.tabs.wallet') }}
        </button>
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'redeemCodes'" @click="switchSubTab('redeemCodes')">
          {{ t('subsite.workspace.tabs.redeemCodes') }}
        </button>
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'bonusCodes'" @click="switchSubTab('bonusCodes')">
          {{ t('subsite.workspace.tabs.bonusCodes') }}
        </button>
        <button type="button" class="shrink-0" :aria-pressed="subTab === 'orders'" @click="switchSubTab('orders')">
          {{ t('subsite.workspace.tabs.orders') }}
        </button>
      </div>

      <!-- Sub-tab 1: Wallet & Commission Ledger -->
      <section v-if="subTab === 'wallet'" class="space-y-5">
        <div class="grid gap-4 lg:grid-cols-2">
          <div class="pearl-account-surface p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.wallet.transferTitle') }}</h2>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="saving || isReadOnly" @click="thawWallet">
                {{ t('subsite.workspace.wallet.thawBtn') }}
              </button>
            </div>
            <dl class="commission-values mt-3 grid gap-3 text-xs">
              <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.available') }}</dt>
                <dd class="mt-1 font-mono font-semibold" style="color: var(--success);">
                  {{ formatCommission(overview.wallet?.available_commission ?? 0) }}
                </dd>
              </div>
              <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.frozen') }}</dt>
                <dd class="mt-1 font-mono font-semibold">{{ formatCommission(overview.wallet?.frozen_commission ?? 0) }}</dd>
              </div>
              <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.totalEarned') }}</dt>
                <dd class="mt-1 font-mono font-semibold">{{ formatCommission(overview.wallet?.total_earned ?? 0) }}</dd>
              </div>
              <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.totalWithdrawn') }}</dt>
                <dd class="mt-1 font-mono font-semibold">{{ formatCommission(overview.wallet?.total_withdrawn ?? 0) }}</dd>
              </div>
              <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.totalServiceFees') }}</dt>
                <dd class="mt-1 font-mono font-semibold">{{ formatCommission(overview.wallet?.total_service_fees ?? 0) }}</dd>
              </div>
            </dl>
            <div
              v-if="(overview.wallet?.debt_balance ?? 0) > 0"
              class="pearl-callout pearl-callout--danger mt-3 p-2.5 text-xs"
            >
              {{ t('subsite.workspace.wallet.debtNotice', { debt: formatCommission(overview.wallet?.debt_balance ?? 0) }) }}
            </div>
            <div class="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label for="wallet-transfer-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.wallet.transferAmount') }}</label>
                <div class="flex items-center gap-2">
                  <input
                    id="wallet-transfer-amount" v-model.trim="transferForm.amount"
                    type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"
                    class="input min-w-0 flex-1 font-mono tabular-nums" :disabled="transferLocked"
                    :aria-invalid="!!transferError" :aria-describedby="transferError ? 'wallet-transfer-error' : undefined"
                  />
                  <button
                    type="button" class="btn btn-secondary shrink-0" :disabled="transferLocked || available <= 0"
                    @click="fillAll"
                  >{{ t('subsite.workspace.wallet.transferAll') }}</button>
                </div>
                <p v-if="transferError" id="wallet-transfer-error" role="alert" class="mt-1 text-xs text-[var(--danger)]">
                  {{ transferError }}
                </p>
              </div>
              <div>
                <label for="wallet-transfer-note" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.wallet.transferNote') }}</label>
                <input id="wallet-transfer-note" v-model="transferForm.note" type="text" class="input w-full" :disabled="transferLocked" />
              </div>
            </div>
            <div class="mt-3">
              <button
                type="button"
                class="btn btn-primary"
                :disabled="!canTransfer"
                @click="submitTransfer"
              >
                {{ t('subsite.workspace.wallet.transferBtn') }}
              </button>
            </div>
          </div>

          <div
            tabindex="0"
            role="region"
            :aria-label="t('subsite.workspace.wallet.dailyTitle')"
            class="pearl-account-surface overflow-x-auto p-5"
          >
            <h3 class="mb-3 text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.wallet.dailyTitle') }}</h3>
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-xs">
              <thead class="text-[var(--muted)]">
                <tr>
                  <th class="py-2">{{ t('subsite.workspace.wallet.dateCol') }}</th>
                  <th class="py-2">{{ t('subsite.workspace.wallet.requestsCol') }}</th>
                  <th class="py-2">{{ t('subsite.workspace.wallet.billedCol') }}</th>
                  <th class="py-2">{{ t('subsite.workspace.wallet.spreadCol') }}</th>
                  <th class="py-2">{{ t('subsite.workspace.wallet.newUsersCol') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!usageDaily.length">
                  <td colspan="5" class="py-6 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="d in usageDaily" :key="d.bucket_date">
                  <td class="py-2 font-mono">{{ d.bucket_date }}</td>
                  <td class="py-2 font-mono">{{ d.requests }}</td>
                  <td class="py-2 font-mono">{{ formatCurrency(d.billed_amount) }}</td>
                  <td class="py-2 font-mono" style="color: var(--success);">{{ formatCurrency(d.spread_amount) }}</td>
                  <td class="py-2 font-mono">{{ d.new_users }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.wallet.ledgerTitle')"
          class="pearl-account-surface overflow-x-auto"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
            <span class="text-sm font-semibold text-[var(--text)]">
              {{ t('subsite.workspace.wallet.ledgerTitle') }}
            </span>
            <div class="flex flex-wrap items-center gap-2">
              <div class="w-64">
                <UserEmailAutocomplete
                  v-model="ledgerSearch"
                  input-id="subsite-ledger-user-search"
                  :fetch-options="fetchSubsiteUserOptions"
                  :placeholder="t('subsite.workspace.wallet.searchUserPlaceholder')"
                  :empty-text="t('subsite.common.noMatchingUsers')"
                  :loading-text="t('subsite.common.loading')"
                  @submit="loadLedger(1)"
                />
              </div>
              <button type="button" class="btn btn-secondary px-3 py-1.5 text-xs" @click="loadLedger(1)">
                {{ t('subsite.common.refresh') }}
              </button>
            </div>
          </div>
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">ID</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.userCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.sourceType') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.billedCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.costCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.spreadCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.wallet.statusCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!ledgerItems.length">
                <td colspan="8" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="row in ledgerItems" :key="row.id">
                <td class="px-4 py-3 font-mono text-xs">#{{ row.id }}</td>
                <td class="px-4 py-3 text-xs">
                  <div v-if="row.user_email" class="font-medium text-[var(--text)]">{{ row.user_email }}</div>
                  <div v-if="row.user_id" class="font-mono text-[11px] text-[var(--muted)]">#{{ row.user_id }}</div>
                  <span v-if="!row.user_email && !row.user_id" class="text-[var(--muted)]">—</span>
                </td>
                <td class="px-4 py-3 text-xs">
                  <div>{{ ledgerSourceLabel(row.source_type) }}</div>
                  <div v-if="row.note" class="mt-0.5 max-w-[260px] truncate text-[11px] text-[var(--muted)]" :title="row.note">
                    {{ row.note }}
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(row.billed_amount) }}</td>
                <td class="px-4 py-3 font-mono text-xs">
                  {{ row.source_type === 'sub_user_reclaim' ? '—' : formatCurrency(row.platform_cost) }}
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  <div :style="{ color: row.spread_amount >= 0 ? 'var(--success)' : 'var(--warning)' }">
                    {{ formatCommission(row.spread_amount) }}
                  </div>
                  <div
                    v-if="(row.reversed_amount ?? 0) > 0 || (row.absorbed_amount ?? 0) > 0"
                    class="mt-0.5 space-y-0.5 text-[11px] text-[var(--muted)]"
                    data-testid="ledger-deduction-breakdown"
                  >
                    <div v-if="(row.reversed_amount ?? 0) > 0" class="text-red-600 dark:text-red-400">
                      {{ t('subsite.workspace.wallet.ledgerReversedShort', { amount: formatCommission(row.reversed_amount ?? 0) }) }}
                    </div>
                    <div v-if="(row.absorbed_amount ?? 0) > 0" class="text-amber-600 dark:text-amber-400">
                      {{ t('subsite.workspace.wallet.ledgerAbsorbedShort', { amount: formatCommission(row.absorbed_amount ?? 0) }) }}
                    </div>
                    <div v-if="row.spread_amount > 0">
                      {{ t('subsite.workspace.wallet.ledgerNetThawableShort', { amount: formatCommission(netThawableAmount(row)) }) }}
                    </div>
                  </div>
                </td>
                <td class="px-4 py-3 text-xs">
                  <div>{{ ledgerStatusLabel(row.status) }}</div>
                  <div v-if="row.status === 'frozen' && row.thaw_at" class="mt-0.5 text-[11px] text-[var(--muted)]">
                    {{ t('subsite.workspace.wallet.thawAtShort') }}: {{ formatDateTime(row.thaw_at) }}
                  </div>
                </td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(row.created_at) }}</td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="ledgerTotal > 0"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)]"
          >
            <span>{{ t('subsite.common.pageInfo', { page: ledgerPage, pages: ledgerPages, total: ledgerTotal }) }}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="ledgerPage <= 1" @click="loadLedger(ledgerPage - 1)">
                {{ t('subsite.common.prevPage') }}
              </button>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="ledgerPage >= ledgerPages" @click="loadLedger(ledgerPage + 1)">
                {{ t('subsite.common.nextPage') }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Sub-tab 2: Pre-funded Redeem Codes -->
      <section v-else-if="subTab === 'redeemCodes'" class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-4">
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.totalCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ redeemSummary.total_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold" style="color: var(--success);">{{ redeemSummary.unused_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.usedCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ redeemSummary.used_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedAmount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ formatCurrency(redeemSummary.unused_face_amount) }}</p>
          </div>
        </div>

        <div class="pearl-account-surface p-5">
          <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.redeem.issueTitle') }}</h3>
          <div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label for="rc-count" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.countLabel') }}</label>
              <input id="rc-count" v-model.number="redeemForm.count" type="number" min="1" max="100" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="rc-value" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.valueLabel') }}</label>
              <input id="rc-value" v-model.number="redeemForm.value" type="number" min="0.01" step="1" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="rc-funding" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.fundingLabel') }}</label>
              <select id="rc-funding" v-model="redeemForm.funding_source" class="input w-full" :disabled="isReadOnly">
                <option value="wallet">{{ t('subsite.workspace.redeem.fundingWallet') }} ({{ formatCurrency(available) }})</option>
                <option value="balance">{{ t('subsite.workspace.redeem.fundingBalance') }} ({{ formatCurrency(ownerMainBalance) }})</option>
              </select>
              <p class="mt-1 text-[11px] text-[var(--muted)]">
                {{ t('subsite.workspace.redeem.fundingSourceBalanceHint', { balance: formatCurrency(selectedRedeemFundingBalance) }) }}
              </p>
            </div>
            <div>
              <label for="rc-exp" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.expiresDaysLabel') }}</label>
              <input id="rc-exp" v-model.number="redeemForm.expires_in_days" type="number" min="0" max="3650" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="rc-notes" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.notesLabel') }}</label>
              <input id="rc-notes" v-model="redeemForm.notes" type="text" class="input w-full" :disabled="isReadOnly" />
            </div>
          </div>
          <div
            v-if="redeemForm.funding_source === 'wallet' && (overview.wallet?.debt_balance ?? 0) > 0"
            class="pearl-callout pearl-callout--danger mt-3 p-2.5 text-xs"
            data-testid="redeem-funding-debt-warning"
          >
            {{ t('subsite.workspace.redeem.fundingDebtWarning', { debt: formatCommission(overview.wallet?.debt_balance ?? 0) }) }}
          </div>
          <p
            v-else-if="isRedeemFundingInsufficient"
            class="mt-2 text-xs text-red-600 dark:text-red-400"
            data-testid="redeem-funding-insufficient"
          >
            {{ t('subsite.workspace.redeem.fundingSourceInsufficient', { cost: formatCurrency(redeemBatchTotalCost) }) }}
          </p>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving || isReadOnly || isRedeemFundingInsufficient || (redeemForm.funding_source === 'wallet' && (overview.wallet?.debt_balance ?? 0) > 0)"
              @click="submitIssueRedeemCodes"
            >
              {{ t('subsite.workspace.redeem.issueBtn') }}
            </button>
            <span class="font-mono text-xs text-[var(--muted)]">
              = {{ formatCurrency(redeemBatchTotalCost) }}
            </span>
          </div>

          <div v-if="lastMintedCodes.length" class="pearl-callout pearl-callout--success mt-4 p-3">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold">
                {{ t('subsite.workspace.redeem.mintedTitle') }} ({{ lastMintedCodes.length }})
              </span>
              <button type="button" class="btn btn-secondary px-2 py-1 text-xs" @click="copyAllMintedCodes(lastMintedCodes)">
                {{ t('subsite.workspace.redeem.copyAll') }}
              </button>
            </div>
            <pre class="max-h-36 overflow-auto font-mono text-xs text-[var(--text)]">{{ lastMintedCodes.map(c => c.code).join('\n') }}</pre>
          </div>
        </div>

        <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
          <select v-model="redeemStatusFilter" class="input w-40" @change="loadRedeemCodes(1)">
            <option value="">{{ t('subsite.common.all') }}</option>
            <option value="unused">{{ t('subsite.workspace.redeem.statusUnused') }}</option>
            <option value="used">{{ t('subsite.workspace.redeem.statusUsed') }}</option>
            <option value="disabled">{{ t('subsite.workspace.redeem.statusDisabled') }}</option>
          </select>
          <input
            v-model="redeemSearch"
            type="text"
            class="input w-64"
            :placeholder="t('subsite.workspace.redeem.searchPlaceholder')"
            @keyup.enter="loadRedeemCodes(1)"
          />
          <button type="button" class="btn btn-secondary" @click="loadRedeemCodes(1)">{{ t('subsite.common.refresh') }}</button>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.tabs.redeemCodes')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.codeCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.valueCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.fundingCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.statusCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.usedByCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.expiresCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!redeemCodes.length">
                <td colspan="7" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="rc in redeemCodes" :key="rc.id">
                <td class="px-4 py-3 font-mono text-xs">
                  <div class="flex items-center gap-1.5">
                    <span>{{ rc.code }}</span>
                    <button type="button" class="btn btn-secondary px-1.5 py-0.5 text-[11px]" @click="copySingleCode(rc.code)">
                      {{ t('subsite.common.copy') }}
                    </button>
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(rc.value) }}</td>
                <td class="px-4 py-3 text-xs">
                  {{ rc.funding === 'balance' ? t('subsite.workspace.redeem.fundingBalance') : t('subsite.workspace.redeem.fundingWallet') }}
                </td>
                <td class="px-4 py-3 text-xs">{{ redeemStatusLabel(rc.status) }}</td>
                <td class="px-4 py-3 text-xs">{{ rc.used_email || '—' }}</td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ rc.expires_at ? formatDateTime(rc.expires_at) : '—' }}</td>
                <td class="px-4 py-3 text-right">
                  <button
                    v-if="rc.status === 'unused'"
                    type="button"
                    class="btn btn-secondary px-2.5 py-1 text-xs"
                    style="color: var(--danger);"
                    :disabled="saving || isReadOnly"
                    @click="handleRevokeCode(rc)"
                  >
                    {{ t('subsite.workspace.redeem.revokeBtn') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="redeemTotal > 0"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)]"
          >
            <span>{{ t('subsite.common.pageInfo', { page: redeemPage, pages: redeemPages, total: redeemTotal }) }}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="redeemPage <= 1" @click="loadRedeemCodes(redeemPage - 1)">
                {{ t('subsite.common.prevPage') }}
              </button>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="redeemPage >= redeemPages" @click="loadRedeemCodes(redeemPage + 1)">
                {{ t('subsite.common.nextPage') }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Sub-tab 3: Zero-Cost Self-Operated Bonus Codes (SN-) -->
      <section v-else-if="subTab === 'bonusCodes'" class="space-y-4">
        <div class="pearl-callout pearl-callout--info p-3.5 text-xs">
          {{ t('subsite.workspace.bonusCodes.zeroCostHint') }}
        </div>

        <div class="grid gap-3 sm:grid-cols-4">
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.totalCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ bonusSummary.total_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold" style="color: var(--success);">{{ bonusSummary.unused_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.usedCount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ bonusSummary.used_count }}</p>
          </div>
          <div class="pearl-account-surface p-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedAmount') }}</p>
            <p class="mt-1 font-mono text-base font-semibold">{{ formatCurrency(bonusSummary.unused_face_amount) }}</p>
          </div>
        </div>

        <div class="pearl-account-surface p-5">
          <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.bonusCodes.issueTitle') }}</h3>
          <div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label for="bc-count" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.countLabel') }}</label>
              <input id="bc-count" v-model.number="bonusForm.count" type="number" min="1" max="500" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="bc-amount" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.valueLabel') }}</label>
              <input id="bc-amount" v-model.number="bonusForm.amount_per_code" type="number" min="0.01" step="1" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="bc-exp-days" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.expiresDaysLabel') }}</label>
              <input id="bc-exp-days" v-model.number="bonusForm.expires_in_days" type="number" min="0" max="3650" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label for="bc-notes" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.notesLabel') }}</label>
              <input id="bc-notes" v-model="bonusForm.notes" type="text" class="input w-full" :disabled="isReadOnly" />
            </div>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" class="btn btn-primary" :disabled="saving || isReadOnly" @click="submitIssueBonusCodes">
              {{ t('subsite.workspace.bonusCodes.issueBtn') }}
            </button>
            <span class="font-mono text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.bonusCodes.costZeroBadge') }} ·
              {{ formatCurrency((bonusForm.count || 0) * (bonusForm.amount_per_code || 0)) }}
            </span>
          </div>

          <div v-if="lastMintedBonusCodes.length" class="pearl-callout pearl-callout--success mt-4 p-3">
            <div class="mb-2 flex items-center justify-between">
              <span class="text-xs font-semibold">
                {{ t('subsite.workspace.redeem.mintedTitle') }} ({{ lastMintedBonusCodes.length }})
              </span>
              <button type="button" class="btn btn-secondary px-2 py-1 text-xs" @click="copyAllMintedCodes(lastMintedBonusCodes)">
                {{ t('subsite.workspace.redeem.copyAll') }}
              </button>
            </div>
            <pre class="max-h-36 overflow-auto font-mono text-xs text-[var(--text)]">{{ lastMintedBonusCodes.map(c => c.code).join('\n') }}</pre>
          </div>
        </div>

        <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
          <select v-model="bonusStatusFilter" class="input w-40" @change="loadBonusCodes(1)">
            <option value="">{{ t('subsite.common.all') }}</option>
            <option value="unused">{{ t('subsite.workspace.redeem.statusUnused') }}</option>
            <option value="used">{{ t('subsite.workspace.redeem.statusUsed') }}</option>
            <option value="expired">{{ t('subsite.workspace.redeem.statusExpired') }}</option>
          </select>
          <input
            v-model="bonusSearch"
            type="text"
            class="input w-64"
            :placeholder="t('subsite.workspace.redeem.searchPlaceholder')"
            @keyup.enter="loadBonusCodes(1)"
          />
          <button type="button" class="btn btn-secondary" @click="loadBonusCodes(1)">{{ t('subsite.common.refresh') }}</button>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.tabs.bonusCodes')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.codeCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.valueCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.statusCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.usedByCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.redeem.expiresCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!bonusCodes.length">
                <td colspan="6" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="bc in bonusCodes" :key="bc.id">
                <td class="px-4 py-3 font-mono text-xs">
                  <div class="flex items-center gap-1.5">
                    <span>{{ bc.code }}</span>
                    <button type="button" class="btn btn-secondary px-1.5 py-0.5 text-[11px]" @click="copySingleCode(bc.code)">
                      {{ t('subsite.common.copy') }}
                    </button>
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(bc.value) }}</td>
                <td class="px-4 py-3 text-xs">{{ redeemStatusLabel(bc.status) }}</td>
                <td class="px-4 py-3 text-xs">{{ bc.used_email || '—' }}</td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ bc.expires_at ? formatDateTime(bc.expires_at) : '—' }}</td>
                <td class="px-4 py-3 text-right">
                  <button
                    v-if="bc.status === 'unused'"
                    type="button"
                    class="btn btn-secondary px-2.5 py-1 text-xs"
                    style="color: var(--danger);"
                    :disabled="saving || isReadOnly"
                    @click="handleRevokeBonusCode(bc)"
                  >
                    {{ t('subsite.workspace.bonusCodes.revokeBtn') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="bonusTotal > 0"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)]"
          >
            <span>{{ t('subsite.common.pageInfo', { page: bonusPage, pages: bonusPages, total: bonusTotal }) }}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="bonusPage <= 1" @click="loadBonusCodes(bonusPage - 1)">
                {{ t('subsite.common.prevPage') }}
              </button>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="bonusPage >= bonusPages" @click="loadBonusCodes(bonusPage + 1)">
                {{ t('subsite.common.nextPage') }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Sub-tab 4: Downstream Orders -->
      <section v-else class="space-y-4">
        <div class="rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm text-[var(--muted)]">
          {{ t('subsite.workspace.orders.refundTicketGuidance') }}
        </div>
        <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
          <select v-model="orderStatusFilter" class="input w-44" @change="loadOrders(1)">
            <option value="">{{ t('subsite.common.all') }}</option>
            <option value="COMPLETED">{{ t('subsite.workspace.orders.statusCompleted') }}</option>
            <option value="PENDING">{{ t('subsite.workspace.orders.statusPending') }}</option>
            <option value="REFUND_REQUESTED">{{ t('payment.status.refund_requested') }}</option>
            <option value="REFUNDED">{{ t('subsite.workspace.orders.statusRefunded') }}</option>
            <option value="PARTIALLY_REFUNDED">{{ t('subsite.workspace.orders.statusPartiallyRefunded') }}</option>
          </select>
          <div class="w-64">
            <UserEmailAutocomplete
              v-model="orderSearch"
              input-id="subsite-order-search"
              :fetch-options="fetchSubsiteUserOptions"
              :placeholder="t('subsite.workspace.orders.searchPlaceholder')"
              :empty-text="t('subsite.common.noMatchingUsers')"
              :loading-text="t('subsite.common.loading')"
              @submit="loadOrders(1)"
            />
          </div>
          <button type="button" class="btn btn-secondary" @click="loadOrders(1)">{{ t('subsite.common.refresh') }}</button>
        </div>
        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.tabs.orders')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.orderNoCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.userCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.typeCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.amountCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.statusCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.refundCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.rebateCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.orders.timeCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.workspace.orders.actionsCol') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!ownerOrders.length">
                <td colspan="9" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="ord in ownerOrders" :key="ord.id">
                <td class="px-4 py-3 font-mono text-xs">{{ ord.out_trade_no }}</td>
                <td class="px-4 py-3 text-xs">{{ ord.user_email }}</td>
                <td class="px-4 py-3 text-xs">{{ orderTypeLabel(ord.order_type) }} / {{ paymentTypeLabel(ord.payment_type) }}</td>
                <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(ord.amount) }} / {{ formatCurrency(ord.pay_amount) }}</td>
                <td class="px-4 py-3 text-xs">{{ orderStatusLabel(ord.status) }}</td>
                <td class="px-4 py-3 text-xs">
                  <div v-if="(ord.refund_amount ?? 0) > 0" class="font-mono text-red-600 dark:text-red-400">
                    -{{ formatCurrency(ord.refund_amount ?? 0) }}
                  </div>
                  <div v-if="(ord.refund_requested_amount ?? 0) > 0" class="font-mono text-amber-600 dark:text-amber-400">
                    {{ t('payment.admin.refundRequestedAmount') }}: {{ formatCurrency(ord.refund_requested_amount ?? 0) }}
                  </div>
                  <div v-if="subsiteOrderReviewLabel(ord.subsite_review_status)" class="mt-0.5 text-[11px] text-[var(--muted)]">
                    {{ subsiteOrderReviewLabel(ord.subsite_review_status) }}
                  </div>
                  <div v-if="ord.subsite_review_status === 'pending_subsite' && ord.subsite_review_deadline_at" class="text-[11px] text-amber-600 dark:text-amber-400">
                    {{ t('subsite.workspace.orders.reviewDeadlineLabel') }}: {{ formatDateTime(ord.subsite_review_deadline_at) }}
                  </div>
                  <div v-if="ord.refund_request_reason" class="mt-0.5 max-w-[200px] truncate text-[11px] text-[var(--muted)]" :title="ord.refund_request_reason">
                    {{ ord.refund_request_reason }}
                  </div>
                  <span v-if="!(ord.refund_amount ?? 0) && !(ord.refund_requested_amount ?? 0) && !subsiteOrderReviewLabel(ord.subsite_review_status)" class="text-[var(--muted)]">—</span>
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  <span v-if="ord.rebate_amount > 0" style="color: var(--success);">
                    +{{ formatCurrency(ord.rebate_amount) }} ({{ ledgerStatusLabel(ord.rebate_status || '') }})
                  </span>
                  <span v-else class="text-[var(--muted)]">—</span>
                </td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(ord.created_at) }}</td>
                <td class="px-4 py-3 text-right">
                  <div v-if="ord.status === 'REFUND_REQUESTED' && ord.subsite_review_status === 'pending_subsite'" class="flex justify-end gap-1.5">
                    <button
                      type="button"
                      class="btn btn-primary px-2 py-1 text-xs"
                      :disabled="saving || isReadOnly"
                      @click="openOrderReviewDialog(ord, 'approve')"
                    >
                      {{ t('subsite.workspace.orders.reviewApproveBtn') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2 py-1 text-xs"
                      style="color: var(--danger);"
                      :disabled="saving || isReadOnly"
                      @click="openOrderReviewDialog(ord, 'reject')"
                    >
                      {{ t('subsite.workspace.orders.reviewRejectBtn') }}
                    </button>
                  </div>
                  <span v-else class="text-xs text-[var(--muted)]">—</span>
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="ordersTotal > 0"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--muted)]"
          >
            <span>{{ t('subsite.common.pageInfo', { page: ordersPage, pages: ordersPages, total: ordersTotal }) }}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="ordersPage <= 1" @click="loadOrders(ordersPage - 1)">
                {{ t('subsite.common.prevPage') }}
              </button>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="ordersPage >= ordersPages" @click="loadOrders(ordersPage + 1)">
                {{ t('subsite.common.nextPage') }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Subsite Refund Initial Review Dialog -->
    <BaseDialog
      :show="showOrderReviewDialog"
      :title="`${t('subsite.workspace.orders.reviewDialogTitle')} · #${reviewOrderTarget?.id || ''}`"
      @close="showOrderReviewDialog = false"
    >
      <div v-if="reviewOrderTarget" class="space-y-3 text-sm">
        <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3 text-xs space-y-1">
          <div><strong>{{ reviewOrderTarget.out_trade_no }}</strong> · {{ reviewOrderTarget.user_email }}</div>
          <div>{{ t('payment.admin.refundRequestedAmount') }}: <strong>{{ formatCurrency(reviewOrderTarget.refund_requested_amount || reviewOrderTarget.amount) }}</strong></div>
          <div v-if="(reviewOrderTarget.refund_fee_amount ?? 0) > 0" class="text-amber-700 dark:text-amber-300" data-testid="review-refund-fee">
            {{ t('subsite.workspace.orders.reviewRefundFee', { amount: formatCurrency(reviewOrderTarget.refund_fee_amount ?? 0) }) }}
          </div>
          <div v-if="(reviewOrderTarget.rebate_amount ?? 0) > 0" class="text-red-600 dark:text-red-400" data-testid="review-rebate-clawback">
            {{ t('subsite.workspace.orders.reviewRebateClawback', { amount: formatCurrency(reviewOrderTarget.rebate_amount) }) }}
          </div>
          <div v-if="reviewOrderTarget.refund_request_reason">{{ t('payment.admin.refundRequestReason') }}: {{ reviewOrderTarget.refund_request_reason }}</div>
        </div>
        <p class="rounded-md border border-[var(--border)] bg-[var(--surface-soft)] p-3 text-xs text-[var(--muted)]">
          {{ t('subsite.workspace.orders.refundTicketGuidance') }}
        </p>
        <p class="text-xs text-[var(--muted)]">
          {{ reviewAction === 'approve' ? t('subsite.workspace.orders.reviewActionApprove') : t('subsite.workspace.orders.reviewActionReject') }}
        </p>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.orders.reviewNoteLabel') }}</label>
          <textarea
            v-model="reviewNote"
            rows="3"
            class="input w-full"
            :placeholder="t('subsite.workspace.orders.reviewNotePlaceholder')"
          />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showOrderReviewDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || (reviewAction === 'reject' && !reviewNote.trim())"
          @click="submitOrderRefundReview"
        >
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <ConfirmDialog
      :show="Boolean(pendingRevokeCode)"
      :title="t('subsite.common.confirm')"
      :message="
        pendingRevokeCode
          ? pendingRevokeCode.kind === 'bonus'
            ? t('subsite.workspace.bonusCodes.revokeConfirm', { code: pendingRevokeCode.code })
            : t('subsite.workspace.redeem.revokeConfirm', { code: pendingRevokeCode.code })
          : ''
      "
      :confirm-text="t('subsite.common.confirm')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmRevokeCode"
      @cancel="pendingRevokeCode = null"
    />
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import UserEmailAutocomplete, { type UserEmailOption } from '@/components/common/UserEmailAutocomplete.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI, {
  type SubsiteOrderItem,
  type SubsiteRedeemCodeItem,
  type SubsiteRedeemCodeSummary,
  type SubsiteUsageDailyItem,
} from '@/api/subsiteAdmin'
import type { SubsiteCommissionLedgerItem } from '@/api/admin/subsites'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useClipboard } from '@/composables/useClipboard'
import { extractApiErrorCode, extractApiErrorMessage } from '@/utils/apiError'
import { formatCommission, formatCurrency, formatDateTime } from '@/utils/format'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()
const {
  overview,
  isReadOnly,
  loadOverview,
  ledgerSourceLabel,
  ledgerStatusLabel,
  redeemStatusLabel,
  orderStatusLabel,
  orderTypeLabel,
  paymentTypeLabel,
} = useSubsiteWorkspace()

type FinanceSubTab = 'wallet' | 'redeemCodes' | 'bonusCodes' | 'orders'
const appInstance = getCurrentInstance()
function resolveInitialFinanceTab(): FinanceSubTab {
  const raw =
    (appInstance?.appContext.config.globalProperties.$route as { query?: Record<string, unknown> } | undefined)?.query?.tab ??
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null)
  if (raw === 'wallet' || raw === 'redeemCodes' || raw === 'bonusCodes' || raw === 'orders') return raw
  return 'wallet'
}
function resolveInitialOrderSearch(): string {
  const raw =
    (appInstance?.appContext.config.globalProperties.$route as { query?: Record<string, unknown> } | undefined)?.query?.search ??
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('search') : null)
  const val = Array.isArray(raw) ? raw[0] : raw
  return typeof val === 'string' ? val.trim() : ''
}
const subTab = ref<FinanceSubTab>(resolveInitialFinanceTab())
const pendingRevokeCode = ref<{ kind: 'redeem' | 'bonus'; item: SubsiteRedeemCodeItem; code: string } | null>(null)
const saving = ref(false)

const ledgerItems = ref<SubsiteCommissionLedgerItem[]>([])
const ledgerSearch = ref('')
const ledgerPage = ref(1)
const ledgerPages = ref(1)
const ledgerTotal = ref(0)
const usageDaily = ref<SubsiteUsageDailyItem[]>([])
const transferForm = reactive({ amount: '', note: '' })
const available = computed(() => overview.value?.wallet?.available_commission ?? 0)
const ownerMainBalance = computed(() => Number(authStore.user?.balance ?? 0))

function netThawableAmount(row: SubsiteCommissionLedgerItem): number {
  return Math.max(0, Number(row.spread_amount || 0) - Number(row.reversed_amount || 0) - Number(row.absorbed_amount || 0))
}
const transferLocked = computed(() => saving.value || isReadOnly.value || (overview.value?.wallet?.debt_balance ?? 0) > 0)
const transferError = computed(() => {
  const { amount } = transferForm
  if (!amount) return ''
  if (!/^(?:\d+|\d*\.\d{1,8})$/.test(amount) || Number(amount) <= 0) return t('subsite.workspace.wallet.invalidAmount')
  if (Number(amount) > available.value) return t('subsite.workspace.wallet.exceedsAvailable', { amount: formatCommission(available.value) })
  return ''
})
const canTransfer = computed(() => !transferLocked.value && !!transferForm.amount && !transferError.value)

function fillAll() {
  // Preserve a fixed-point decimal even for the smallest wallet unit (1e-8).
  transferForm.amount = available.value.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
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

const redeemCodes = ref<SubsiteRedeemCodeItem[]>([])
const redeemSummary = ref<SubsiteRedeemCodeSummary>({ total_count: 0, unused_count: 0, used_count: 0, unused_face_amount: 0 })
const redeemStatusFilter = ref('')
const redeemSearch = ref('')
const redeemPage = ref(1)
const redeemPages = ref(1)
const redeemTotal = ref(0)
const lastMintedCodes = ref<SubsiteRedeemCodeItem[]>([])
const redeemForm = reactive({
  count: 5,
  value: 10,
  funding_source: 'wallet' as 'wallet' | 'balance',
  expires_in_days: 30,
  notes: '',
})
const redeemBatchTotalCost = computed(() => Math.max(0, (Number(redeemForm.count) || 0) * (Number(redeemForm.value) || 0)))
const selectedRedeemFundingBalance = computed(() =>
  redeemForm.funding_source === 'balance' ? ownerMainBalance.value : available.value,
)
const isRedeemFundingInsufficient = computed(
  () => redeemBatchTotalCost.value > 0 && redeemBatchTotalCost.value > selectedRedeemFundingBalance.value + 0.0001,
)

const bonusCodes = ref<SubsiteRedeemCodeItem[]>([])
const bonusSummary = ref<SubsiteRedeemCodeSummary>({ total_count: 0, unused_count: 0, used_count: 0, unused_face_amount: 0 })
const bonusStatusFilter = ref('')
const bonusSearch = ref('')
const bonusPage = ref(1)
const bonusPages = ref(1)
const bonusTotal = ref(0)
const lastMintedBonusCodes = ref<SubsiteRedeemCodeItem[]>([])
const bonusForm = reactive({
  count: 5,
  amount_per_code: 10,
  expires_in_days: 30,
  notes: '',
})

const ownerOrders = ref<SubsiteOrderItem[]>([])
const orderStatusFilter = ref('')
const orderSearch = ref(resolveInitialOrderSearch())
const ordersPage = ref(1)
const ordersPages = ref(1)
const ordersTotal = ref(0)
const showOrderReviewDialog = ref(false)
const reviewOrderTarget = ref<SubsiteOrderItem | null>(null)
const reviewAction = ref<'approve' | 'reject'>('approve')
const reviewNote = ref('')

function subsiteOrderReviewLabel(status?: string): string {
  switch (status) {
    case 'pending_subsite': return t('payment.orders.reviewPendingSubsite')
    case 'subsite_approved': return t('payment.orders.reviewSubsiteApproved')
    case 'subsite_rejected': return t('payment.orders.reviewSubsiteRejected')
    case 'escalated_to_admin': return t('payment.orders.reviewEscalatedToAdmin')
    default: return ''
  }
}

function openOrderReviewDialog(ord: SubsiteOrderItem, action: 'approve' | 'reject'): void {
  reviewOrderTarget.value = ord
  reviewAction.value = action
  reviewNote.value = ''
  showOrderReviewDialog.value = true
}

async function submitOrderRefundReview(): Promise<void> {
  if (!reviewOrderTarget.value) return
  if (reviewAction.value === 'reject' && !reviewNote.value.trim()) return
  saving.value = true
  try {
    await subsiteAdminAPI.reviewOrderRefund(reviewOrderTarget.value.id, {
      action: reviewAction.value,
      note: reviewNote.value.trim(),
    })
    appStore.showSuccess(t('subsite.workspace.orders.reviewSuccess'))
    showOrderReviewDialog.value = false
    await loadOrders(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to submit refund review'))
  } finally {
    saving.value = false
  }
}

async function loadLedger(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  const ledgerRes = await subsiteAdminAPI.listCommissionLedger({
    page: targetPage,
    page_size: 30,
    search: ledgerSearch.value.trim(),
  })
  ledgerItems.value = ledgerRes.items || []
  ledgerTotal.value = ledgerRes.total || 0
  ledgerPage.value = ledgerRes.page || targetPage
  ledgerPages.value = Math.max(1, ledgerRes.pages || Math.ceil((ledgerRes.total || 0) / 30))
}

async function loadWalletData(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  const [ledgerRes, dailyRes] = await Promise.all([
    subsiteAdminAPI.listCommissionLedger({
      page: targetPage,
      page_size: 30,
      search: ledgerSearch.value.trim(),
    }),
    subsiteAdminAPI.getUsageSummary(14),
  ])
  ledgerItems.value = ledgerRes.items || []
  ledgerTotal.value = ledgerRes.total || 0
  ledgerPage.value = ledgerRes.page || targetPage
  ledgerPages.value = Math.max(1, ledgerRes.pages || Math.ceil((ledgerRes.total || 0) / 30))
  usageDaily.value = dailyRes || []
}

async function thawWallet(): Promise<void> {
  saving.value = true
  try {
    const res = await subsiteAdminAPI.thawDueCommissions()
    appStore.showSuccess(t('subsite.workspace.wallet.thawDone', { count: res.thawed_count, amount: formatCommission(res.thawed_amount) }))
    await Promise.all([loadOverview(), loadWalletData()])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to thaw commissions'))
  } finally {
    saving.value = false
  }
}

async function submitTransfer(): Promise<void> {
  if (!canTransfer.value) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.transferCommissionToBalance(Number(transferForm.amount), transferForm.note)
    transferForm.amount = ''
    transferForm.note = ''
    if (overview.value) overview.value.wallet = res.wallet
    appStore.showSuccess(t('subsite.workspace.wallet.transferSuccess', { balance: formatCommission(res.new_user_balance) }))
    // A refresh failure must not be reported as a failed transfer or retried.
    await Promise.all([
      loadOverview(),
      loadWalletData().catch(() => appStore.showError(t('subsite.workspace.wallet.refreshFailed'))),
      authStore.refreshUser().catch(() => undefined),
    ])
  } catch (err) {
    if (extractApiErrorCode(err) === 'SUBSITE_INSUFFICIENT_BALANCE') {
      transferForm.amount = ''
      await loadOverview(false)
      appStore.showError(t('subsite.workspace.wallet.balanceChanged'))
    } else {
      appStore.showError(extractApiErrorMessage(err, 'Transfer failed'))
    }
  } finally {
    saving.value = false
  }
}

async function loadRedeemCodes(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  const res = await subsiteAdminAPI.listRedeemCodes({
    page: targetPage,
    page_size: 20,
    status: redeemStatusFilter.value,
    search: redeemSearch.value.trim(),
  })
  redeemCodes.value = res.items || []
  redeemTotal.value = res.total || 0
  redeemPage.value = res.page || targetPage
  redeemPages.value = Math.max(1, res.pages || Math.ceil((res.total || 0) / 20))
  if (res.summary) redeemSummary.value = res.summary
}

async function submitIssueRedeemCodes(): Promise<void> {
  saving.value = true
  try {
    const res = await subsiteAdminAPI.issueRedeemCodes({
      count: redeemForm.count,
      value: redeemForm.value,
      funding_source: redeemForm.funding_source,
      expires_in_days: redeemForm.expires_in_days,
      notes: redeemForm.notes.trim(),
    })
    lastMintedCodes.value = res.codes || []
    appStore.showSuccess(t('subsite.workspace.redeem.issueSuccess', { count: lastMintedCodes.value.length }))
    await Promise.all([loadOverview(), loadRedeemCodes(1), authStore.refreshUser().catch(() => undefined)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to issue redeem codes'))
  } finally {
    saving.value = false
  }
}

function handleRevokeCode(rc: SubsiteRedeemCodeItem): void {
  pendingRevokeCode.value = { kind: 'redeem', item: rc, code: rc.code }
}

async function confirmRevokeCode(): Promise<void> {
  const pending = pendingRevokeCode.value
  if (!pending) return
  pendingRevokeCode.value = null
  saving.value = true
  try {
    if (pending.kind === 'redeem') {
      await subsiteAdminAPI.revokeRedeemCode(pending.item.id)
      appStore.showSuccess(t('subsite.workspace.redeem.revokedSuccess'))
      await Promise.all([loadOverview(), loadRedeemCodes(redeemPage.value), authStore.refreshUser().catch(() => undefined)])
    } else {
      await subsiteAdminAPI.revokeBonusCode(pending.item.id)
      appStore.showSuccess(t('subsite.workspace.bonusCodes.revokedSuccess'))
      await loadBonusCodes(bonusPage.value)
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to revoke code'))
  } finally {
    saving.value = false
  }
}

async function loadBonusCodes(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  const res = await subsiteAdminAPI.listBonusCodes({
    page: targetPage,
    page_size: 20,
    status: bonusStatusFilter.value,
    search: bonusSearch.value.trim(),
  })
  bonusCodes.value = res.items || []
  bonusTotal.value = res.total || 0
  bonusPage.value = res.page || targetPage
  bonusPages.value = Math.max(1, res.pages || Math.ceil((res.total || 0) / 20))
  if (res.summary) bonusSummary.value = res.summary
}

async function submitIssueBonusCodes(): Promise<void> {
  saving.value = true
  try {
    const expiresAt =
      bonusForm.expires_in_days > 0
        ? new Date(Date.now() + bonusForm.expires_in_days * 86400 * 1000).toISOString()
        : null
    const minted = await subsiteAdminAPI.issueBonusCodes({
      count: bonusForm.count,
      amount_per_code: bonusForm.amount_per_code,
      expires_at: expiresAt,
      notes: bonusForm.notes.trim(),
    })
    lastMintedBonusCodes.value = minted || []
    appStore.showSuccess(t('subsite.workspace.redeem.issueSuccess', { count: lastMintedBonusCodes.value.length }))
    await Promise.all([loadOverview(), loadBonusCodes(1)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to issue bonus codes'))
  } finally {
    saving.value = false
  }
}

function handleRevokeBonusCode(bc: SubsiteRedeemCodeItem): void {
  pendingRevokeCode.value = { kind: 'bonus', item: bc, code: bc.code }
}

async function copyAllMintedCodes(list: SubsiteRedeemCodeItem[]): Promise<void> {
  if (!list.length) return
  await copyToClipboard(list.map((c) => c.code).join('\n'), t('subsite.common.copied'))
}

async function copySingleCode(code: string): Promise<void> {
  await copyToClipboard(code, t('subsite.common.copied'))
}

async function loadOrders(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  const res = await subsiteAdminAPI.listOrders({
    page: targetPage,
    page_size: 20,
    status: orderStatusFilter.value,
    search: orderSearch.value.trim(),
  })
  ownerOrders.value = res.items || []
  ordersTotal.value = res.total || 0
  ordersPage.value = res.page || targetPage
  ordersPages.value = Math.max(1, res.pages || Math.ceil((res.total || 0) / 20))
}

async function switchSubTab(tab: FinanceSubTab): Promise<void> {
  subTab.value = tab
  const globalRouter = appInstance?.appContext.config.globalProperties.$router as
    | { replace?: (loc: { query: Record<string, string | undefined> }) => Promise<unknown> }
    | undefined
  const globalRoute = appInstance?.appContext.config.globalProperties.$route as
    | { query?: Record<string, unknown> }
    | undefined
  if (typeof globalRouter?.replace === 'function') {
    void globalRouter
      .replace({ query: { ...((globalRoute?.query as Record<string, string | undefined>) || {}), tab } })
      .catch(() => undefined)
  }
  if (tab === 'wallet') {
    await loadWalletData()
  } else if (tab === 'redeemCodes') {
    await loadRedeemCodes(1)
  } else if (tab === 'bonusCodes') {
    await loadBonusCodes(1)
  } else {
    await loadOrders(1)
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

<style scoped>
.commission-values {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 136px), 1fr));
}
.commission-values > div { container-type: inline-size; }
.commission-values dd {
  font-size: clamp(12px, 11.8cqi, 16px);
  overflow-wrap: anywhere;
}
</style>
