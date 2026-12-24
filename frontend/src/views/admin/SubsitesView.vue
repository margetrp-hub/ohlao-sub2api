<template>
  <AppLayout>
    <TablePageLayout class="pearl-admin-page" surface-kind="subsites">
      <template #actions>
        <div class="pearl-admin-command-group pearl-admin-command-grid">
          <button
            class="btn btn-secondary"
            :disabled="loading"
            :title="t('subsite.common.refresh')"
            @click="refreshCurrentTab"
          >
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('subsite.common.refresh') }}</span>
          </button>
          <button
            v-if="activeTab === 'subsites'"
            class="btn btn-primary"
            @click="openCreateDialog"
          >
            <Plus :size="15" />
            <span>{{ t('subsite.admin.actions.createSubsite') }}</span>
          </button>
        </div>
      </template>

      <template #summary>
        <!-- Summary Strip（置于筛选与数据区上方，保证主次重心正确） -->
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div class="pearl-account-surface px-5 py-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.admin.stats.totalSubsites') }}</p>
            <p class="mt-1.5 text-2xl font-semibold tabular-nums leading-none text-[var(--text)]">{{ subsitesTotal }}</p>
          </div>
          <div class="pearl-account-surface px-5 py-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.admin.stats.awaitingDomains') }}</p>
            <p class="mt-1.5 text-2xl font-semibold tabular-nums leading-none" style="color: var(--warning);">
              {{ adminConfig?.awaiting_domain_count ?? 0 }}
            </p>
          </div>
          <div class="pearl-account-surface px-5 py-4">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.admin.stats.edgeReady') }}</p>
            <p
              class="mt-1.5 inline-flex items-center gap-1.5 text-lg font-semibold leading-none"
              :style="{ color: adminConfig?.edge_secret_ready ? 'var(--success)' : 'var(--danger)' }"
            >
              <span class="h-2 w-2 rounded-full bg-current" />
              {{ adminConfig?.edge_secret_ready ? t('subsite.admin.stats.edgeConfigured') : t('subsite.admin.stats.edgeMissing') }}
            </p>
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

          <div v-if="activeTab === 'subsites'" class="flex flex-wrap items-center gap-2">
            <div class="w-64">
              <UserEmailAutocomplete
                v-model="searchQuery"
                input-id="admin-subsite-search"
                :fetch-options="fetchMainSiteUserOptions"
                :placeholder="t('subsite.common.searchPlaceholder')"
                :empty-text="t('subsite.common.noMatchingUsers')"
                :loading-text="t('subsite.common.loading')"
                @submit="loadSubsites(1)"
              />
            </div>
            <select v-model="statusFilter" class="input w-36" @change="loadSubsites(1)">
              <option value="">{{ t('subsite.common.all') }}</option>
              <option value="active">{{ t('subsite.common.active') }}</option>
              <option value="pending">{{ t('subsite.common.pending') }}</option>
              <option value="suspended">{{ t('subsite.common.suspended') }}</option>
              <option value="closed">{{ t('subsite.common.closed') }}</option>
            </select>
            <div class="flex items-center gap-2 text-sm text-[var(--muted)]">
              <Toggle v-model="awaitingOnly" @update:model-value="loadSubsites(1)" />
              <span>{{ t('subsite.admin.filters.awaitingDomainsOnly') }}</span>
            </div>
          </div>

          <div v-else-if="activeTab === 'applications'" class="flex flex-wrap items-center gap-2">
            <div class="w-56">
              <UserEmailAutocomplete
                v-model="appSearch"
                input-id="admin-subsite-app-search"
                :fetch-options="fetchMainSiteUserOptions"
                :placeholder="t('subsite.common.searchPlaceholder')"
                :empty-text="t('subsite.common.noMatchingUsers')"
                :loading-text="t('subsite.common.loading')"
                @submit="loadApplications(1)"
              />
            </div>
            <select v-model="appStatus" class="input w-36" @change="loadApplications(1)">
              <option value="">{{ t('subsite.common.all') }}</option>
              <option value="pending">{{ t('subsite.common.pending') }}</option>
              <option value="approved">{{ t('subsite.common.approved') }}</option>
              <option value="rejected">{{ t('subsite.common.rejected') }}</option>
            </select>
          </div>

          <div v-else-if="activeTab === 'selfOperated'" class="flex flex-wrap items-center gap-2">
            <div class="w-56">
              <UserEmailAutocomplete
                v-model="selfOpSearch"
                input-id="admin-subsite-selfop-search"
                :fetch-options="fetchMainSiteUserOptions"
                :placeholder="t('subsite.common.searchPlaceholder')"
                :empty-text="t('subsite.common.noMatchingUsers')"
                :loading-text="t('subsite.common.loading')"
                @submit="loadSelfOperatedOverview(1)"
              />
            </div>
            <select v-model="selfOpStatus" class="input w-36" @change="loadSelfOperatedOverview(1)">
              <option value="">{{ t('subsite.common.all') }}</option>
              <option value="active">{{ t('subsite.common.active') }}</option>
              <option value="suspended">{{ t('subsite.common.suspended') }}</option>
            </select>
          </div>
        </div>
      </template>

      <template #table>
        <div>
        <!-- Tab 1: Subsites -->
        <div v-if="activeTab === 'subsites'" class="overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--pearl-divider,var(--border))] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs text-[var(--muted)]">
              <tr>
                <th class="whitespace-nowrap pl-5 pr-3 py-2.5 font-medium">{{ t('subsite.admin.columns.id') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.siteName') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.owner') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.status') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.rebateMode') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.discountRate') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.maxMarkup') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.domains') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.users') }}</th>
                <th class="whitespace-nowrap px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.wallet') }}</th>
                <th class="whitespace-nowrap pl-3 pr-5 py-2.5 text-right font-medium">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--pearl-divider,var(--border))]">
              <tr v-if="!subsites.length">
                <td colspan="11" class="px-5 py-10 text-center text-[var(--muted)]">
                  {{ loading ? t('subsite.common.loading') : t('subsite.common.empty') }}
                </td>
              </tr>
              <tr v-for="item in subsites" :key="item.id" class="hover:bg-[var(--surface-soft)]/50">
                <td class="pl-5 pr-3 py-3 font-mono text-xs">#{{ item.id }}</td>
                <td class="px-3 py-3">
                  <div class="font-medium text-[var(--text)]">{{ item.site_name }}</div>
                  <div v-if="primaryDomain(item)" class="text-xs text-[var(--muted)]">{{ primaryDomain(item) }}</div>
                </td>
                <td class="px-3 py-3">
                  <div class="text-[var(--text)]">{{ item.owner_email || `User #${item.owner_user_id}` }}</div>
                  <div v-if="item.owner_username" class="text-xs text-[var(--muted)]">@{{ item.owner_username }}</div>
                </td>
                <td class="whitespace-nowrap px-3 py-3">
                  <span class="badge inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium" :class="statusBadgeClass(item.status)">
                    {{ statusLabel(item.status) }}
                  </span>
                  <div v-if="item.allow_studio || item.allow_game" class="mt-1 flex flex-wrap gap-1">
                    <span v-if="item.allow_studio" class="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                      Studio {{ item.studio_enabled ? 'ON' : 'OFF' }}
                    </span>
                    <span v-if="item.allow_game" class="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
                      Game {{ item.game_enabled ? 'ON' : 'OFF' }}
                    </span>
                  </div>
                </td>
                <td class="whitespace-nowrap px-3 py-3 text-xs">
                  {{ item.rebate_mode === 'spread_only' ? t('subsite.common.spreadOnly') : t('subsite.common.hybrid') }}
                </td>
                <td class="whitespace-nowrap px-3 py-3 font-mono text-xs">
                  <span
                    class="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="(item.discount_rate ?? 1) < 1 ? 'badge badge-primary' : 'text-[var(--muted)]'"
                  >
                    {{ (item.discount_rate ?? 1).toFixed(2) }}x
                  </span>
                </td>
                <td class="px-3 py-3 font-mono text-xs">{{ item.max_markup_ratio }}x</td>
                <td class="px-3 py-3 font-mono text-xs">
                  {{ activeDomainCount(item) }} / {{ item.domains?.length ?? 0 }}
                </td>
                <td class="px-3 py-3 font-mono text-xs">{{ item.user_count ?? 0 }}</td>
                <td class="px-3 py-3 font-mono text-xs">
                  <div>
                    {{ formatCurrency(item.wallet?.available_commission ?? 0) }} / {{ formatCurrency(item.wallet?.frozen_commission ?? 0) }}
                  </div>
                  <div v-if="(item.wallet?.debt_balance ?? 0) > 0" class="mt-1">
                    <span class="rounded bg-red-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-red-500">
                      {{ t('subsite.admin.columns.debtBadge', { amount: formatCurrency(item.wallet?.debt_balance ?? 0) }) }}
                    </span>
                  </div>
                  <div v-if="(item.wallet?.total_service_fees ?? 0) > 0" class="mt-0.5 text-[11px] text-[var(--muted)]">
                    {{ t('subsite.admin.columns.serviceFeesShort', { amount: formatCurrency(item.wallet?.total_service_fees ?? 0) }) }}
                  </div>
                </td>
                <td class="pl-3 pr-5 py-3">
                  <div class="flex flex-wrap justify-end gap-1.5">
                    <button class="btn btn-secondary px-2 py-1 text-xs" @click="openDomainsDialog(item)">
                      {{ t('subsite.admin.actions.manageDomains') }}
                    </button>
                    <button class="btn btn-secondary px-2 py-1 text-xs" @click="openPolicyDialog(item)">
                      {{ t('subsite.admin.actions.editPolicy') }}
                    </button>
                    <button
                      v-if="item.status === 'pending'"
                      class="btn btn-primary px-2 py-1 text-xs"
                      @click="approveSubsiteItem(item)"
                    >
                      {{ t('subsite.admin.actions.approve') }}
                    </button>
                    <button
                      v-if="item.status === 'active'"
                      class="btn btn-secondary px-2 py-1 text-xs"
                      style="color: var(--warning);"
                      @click="openReasonDialog('suspend', item.id)"
                    >
                      {{ t('subsite.admin.actions.suspend') }}
                    </button>
                    <button
                      v-if="item.status === 'suspended'"
                      class="btn btn-primary px-2 py-1 text-xs"
                      @click="resumeSubsiteItem(item)"
                    >
                      {{ t('subsite.admin.actions.resume') }}
                    </button>
                    <button
                      v-if="item.status !== 'closed'"
                      class="btn btn-secondary px-2 py-1 text-xs"
                      style="color: var(--danger);"
                      @click="openReasonDialog('close', item.id)"
                    >
                      {{ t('subsite.admin.actions.close') }}
                    </button>
                    <button
                      v-if="(item.wallet?.frozen_commission ?? 0) > 0 && item.status !== 'closed'"
                      class="btn btn-secondary px-2 py-1 text-xs"
                      @click="openThawDialog(item)"
                    >
                      {{ t('subsite.admin.actions.thaw') }}
                    </button>
                    <button
                      class="btn btn-secondary px-2 py-1 text-xs"
                      @click="openAdjustWalletDialog(item)"
                    >
                      {{ t('subsite.admin.actions.adjustWallet') }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <div
            v-if="subsitesTotal > 0"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pearl-divider,var(--border))] px-5 py-3 text-xs text-[var(--muted)]"
          >
            <span>{{ t('subsite.common.pageInfo', { page: subsitesPage, pages: subsitesPages, total: subsitesTotal }) }}</span>
            <div class="flex items-center gap-1.5">
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="subsitesPage <= 1" @click="loadSubsites(subsitesPage - 1)">
                {{ t('subsite.common.prevPage') }}
              </button>
              <button type="button" class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="subsitesPage >= subsitesPages" @click="loadSubsites(subsitesPage + 1)">
                {{ t('subsite.common.nextPage') }}
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 2: Applications -->
        <div v-else-if="activeTab === 'applications'" class="overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--pearl-divider,var(--border))] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs text-[var(--muted)]">
              <tr>
                <th class="pl-5 pr-3 py-2.5 font-medium">ID</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.owner') }}</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.siteName') }}</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.apply.reasonLabel') }}</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.status') }}</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.rechargeAndFee') }}</th>
                <th class="px-3 py-2.5 font-medium">{{ t('subsite.admin.columns.createdAt') }}</th>
                <th class="pl-3 pr-5 py-2.5 text-right font-medium">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!applications.length">
                <td colspan="8" class="px-4 py-10 text-center text-[var(--muted)]">
                  {{ loading ? t('subsite.common.loading') : t('subsite.common.empty') }}
                </td>
              </tr>
              <tr v-for="appItem in applications" :key="appItem.id">
                <td class="px-4 py-3 font-mono text-xs">#{{ appItem.id }}</td>
                <td class="px-4 py-3">
                  <div>{{ appItem.user_email || `User #${appItem.user_id}` }}</div>
                  <div v-if="appItem.username" class="text-xs text-[var(--muted)]">@{{ appItem.username }}</div>
                </td>
                <td class="px-4 py-3 font-medium">{{ appItem.site_name }}</td>
                <td class="max-w-xs truncate px-4 py-3 text-xs text-[var(--muted)]" :title="appItem.apply_reason">
                  {{ appItem.apply_reason }}
                </td>
                <td class="px-4 py-3">
                  <span class="badge rounded-full px-2 py-0.5 text-xs font-medium" :class="statusBadgeClass(appItem.status)">
                    {{ statusLabel(appItem.status) }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  {{ formatCurrency(appItem.total_recharged_snapshot) }} / {{ formatCurrency(appItem.fee_amount) }}
                </td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(appItem.created_at) }}</td>
                <td class="px-4 py-3 text-right">
                  <div v-if="appItem.status === 'pending'" class="flex justify-end gap-1.5">
                    <button class="btn btn-primary px-2 py-1 text-xs" @click="approveApp(appItem)">
                      {{ t('subsite.admin.actions.approveApp') }}
                    </button>
                    <button class="btn btn-secondary px-2 py-1 text-xs" style="color: var(--danger);" @click="openReasonDialog('reject_app', appItem.id)">
                      {{ t('subsite.admin.actions.rejectApp') }}
                    </button>
                  </div>
                  <span v-else class="text-xs text-[var(--muted)]">{{ appItem.review_note || '—' }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 3: Distributable Groups (L0) -->
        <div v-else-if="activeTab === 'groups'" class="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <div class="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-sm font-medium text-[var(--text)]">{{ t('subsite.admin.groups.title') }}</span>
                  <span class="rounded-full bg-[var(--surface-soft)] px-2.5 py-0.5 font-mono text-xs text-[var(--muted)]">
                    {{
                      t('subsite.admin.groups.enabledSummary', {
                        enabled: activeDistributableGroups.filter(g => g.subsite_distributable).length,
                        total: activeDistributableGroups.length,
                      })
                    }}
                  </span>
                </div>
                <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('subsite.admin.groups.activeOnlyHint') }}</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input
                  v-model="groupSearchQuery"
                  type="text"
                  class="input w-48 text-xs"
                  :placeholder="t('subsite.admin.groups.searchPlaceholder')"
                />
                <button
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  :disabled="saving || !filteredDistributableGroups.length"
                  @click="batchToggleGroups(filteredDistributableGroups, true)"
                >
                  {{ t('subsite.admin.groups.enableFiltered') }}
                </button>
                <button
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  :disabled="saving || !filteredDistributableGroups.length"
                  @click="requestBatchDisableGroups(filteredDistributableGroups, t('subsite.admin.groups.filteredListScope'))"
                >
                  {{ t('subsite.admin.groups.disableFiltered') }}
                </button>
                <button
                  v-if="dirtyDistributableGroups.length > 0"
                  class="btn btn-primary px-3 py-1.5 text-xs"
                  :disabled="saving"
                  @click="saveAllDirtyGroups"
                >
                  {{ t('subsite.admin.groups.saveAllDirty', { count: dirtyDistributableGroups.length }) }}
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="rounded-full border px-3 py-1 text-xs transition"
                :class="
                  groupPlatformFilter === 'all'
                    ? 'border-[var(--primary)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                "
                @click="groupPlatformFilter = 'all'"
              >
                {{ t('subsite.admin.groups.allPlatforms') }} ({{ activeDistributableGroups.length }})
              </button>
              <button
                v-for="stat in groupPlatformStats"
                :key="stat.platform"
                type="button"
                class="rounded-full border px-3 py-1 text-xs transition"
                :class="
                  groupPlatformFilter === stat.platform
                    ? 'border-[var(--primary)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                "
                @click="groupPlatformFilter = stat.platform"
              >
                {{ stat.label }} · {{ stat.enabled }}/{{ stat.total }}
              </button>
            </div>
          </div>

          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.groupCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.platformCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.groupRateCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.distributableCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.floorRateCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.groups.effectiveBaseCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!groupedDistributableSections.length">
                <td colspan="7" class="px-4 py-10 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <template v-for="sec in groupedDistributableSections" :key="sec.platform">
                <tr class="bg-[var(--surface-soft)]/70">
                  <td colspan="7" class="px-4 py-2">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex items-center gap-2 text-xs font-semibold text-[var(--text)]">
                        <span>{{ sec.label }}</span>
                        <span class="font-mono font-normal text-[var(--muted)]">
                          {{ t('subsite.admin.groups.enabledSummary', { enabled: sec.enabledCount, total: sec.items.length }) }}
                        </span>
                      </div>
                      <div class="flex items-center gap-1.5">
                        <button
                          type="button"
                          class="btn btn-secondary px-2.5 py-1 text-xs"
                          :disabled="saving"
                          @click="batchToggleGroups(sec.items, true)"
                        >
                          {{ t('subsite.admin.groups.enablePlatform') }}
                        </button>
                        <button
                          type="button"
                          class="btn btn-secondary px-2.5 py-1 text-xs"
                          :disabled="saving"
                          @click="requestBatchDisableGroups(sec.items, sec.label)"
                        >
                          {{ t('subsite.admin.groups.disablePlatform') }}
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
                <tr v-for="grp in sec.items" :key="grp.id">
                  <td class="px-4 py-3 font-medium">
                    {{ grp.name }}
                    <span class="text-xs text-[var(--muted)]">#{{ grp.id }}</span>
                    <span
                      v-if="isGroupDistDirty(grp)"
                      class="ml-2 rounded bg-[var(--surface-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--primary)]"
                    >
                      {{ t('subsite.admin.groups.unsavedBadge') }}
                    </span>
                  </td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatPlatformLabel(grp.platform) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ grp.rate_multiplier }}x</td>
                  <td class="px-4 py-3">
                    <Toggle v-model="grp.editDistributable" />
                  </td>
                  <td class="px-4 py-3">
                    <input
                      v-model="grp.editMinRate"
                      type="number"
                      min="0.01"
                      step="0.05"
                      class="input w-28"
                      :placeholder="String(grp.rate_multiplier)"
                    />
                  </td>
                  <td class="px-4 py-3 font-mono text-xs">{{ grp.effective_base_rate }}x</td>
                  <td class="px-4 py-3 text-right">
                    <button class="btn btn-primary px-3 py-1 text-xs" :disabled="saving" @click="saveGroupDist(grp)">
                      {{ t('subsite.admin.groups.saveGroup') }}
                    </button>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>

        <!-- Tab 3b: Self-Operated Governance -->
        <div
          v-else-if="activeTab === 'selfOperated'"
          tabindex="0"
          role="region"
          :aria-label="t('subsite.admin.tabs.selfOperated')"
          class="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.admin.columns.siteName') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.selfOperated.stateCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.selfOperated.quotaUsageCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.selfOperated.feeRateOverrideCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.selfOperated.volume30dCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.admin.selfOperated.platformFee30dCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!selfOperatedItems.length">
                <td colspan="7" class="px-4 py-10 text-center text-[var(--muted)]">
                  {{ loading ? t('subsite.common.loading') : t('subsite.common.empty') }}
                </td>
              </tr>
              <tr v-for="item in selfOperatedItems" :key="item.subsite_id">
                <td class="px-4 py-3">
                  <div class="font-medium text-[var(--text)]">#{{ item.subsite_id }} · {{ item.site_name }}</div>
                  <div class="text-xs text-[var(--muted)]">{{ item.owner_email }}</div>
                </td>
                <td class="px-4 py-3 text-xs">
                  <span class="badge px-2 py-0.5 text-[11px] font-medium" :class="item.self_operated_enabled ? 'badge-success' : 'badge-danger'">
                    {{ item.self_operated_enabled ? t('subsite.admin.selfOperated.enabled') : t('subsite.admin.selfOperated.disabled') }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  <div>{{ t('subsite.admin.selfOperated.accountsShort') }}: {{ item.account_count }} / {{ item.self_operated_max_accounts }}</div>
                  <div>{{ t('subsite.admin.selfOperated.groupsShort') }}: {{ item.group_count }} / {{ item.self_operated_max_groups }}</div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  {{ formatRatePct(item.self_operated_balance_fee_rate) }} / {{ formatRatePct(item.self_operated_bonus_base_fee_rate) }}
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  <div>{{ t('subsite.admin.selfOperated.balanceVol') }}: {{ formatCurrency(item.balance_usage_volume_30d) }}</div>
                  <div>{{ t('subsite.admin.selfOperated.bonusVol') }}: {{ formatCurrency(item.bonus_usage_volume_30d) }}</div>
                </td>
                <td class="px-4 py-3 font-mono text-xs font-semibold" style="color: var(--success);">
                  {{ formatCurrency(item.platform_service_fees_30d) }}
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    type="button"
                    class="btn btn-secondary px-2.5 py-1 text-xs"
                    :style="{ color: item.self_operated_enabled ? 'var(--danger)' : 'var(--success)' }"
                    @click="openSelfOpToggleDialog(item)"
                  >
                    {{ item.self_operated_enabled ? t('subsite.admin.selfOperated.disableAction') : t('subsite.admin.selfOperated.enableAction') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Tab 4: Global Config -->
        <div v-else-if="activeTab === 'config'" class="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6">
          <div class="grid max-w-2xl gap-5">
            <div>
              <label class="mb-1.5 block text-sm font-medium text-[var(--text)]">{{ t('subsite.admin.config.cnameTarget') }}</label>
              <input v-model="configForm.cname_target" type="text" class="input w-full" placeholder="edge.example.com" />
              <p class="mt-1 text-xs text-[var(--muted)]">
                {{ t('subsite.admin.config.cnameTargetHint') }}
                <span v-if="adminConfig?.env_cname_target"> ({{ t('subsite.admin.config.envCnameTarget') }}: {{ adminConfig.env_cname_target }})</span>
              </p>
            </div>

            <div class="border-t border-[var(--border)] pt-4">
              <h3 class="mb-3 text-sm font-semibold text-[var(--text)]">{{ t('subsite.admin.config.selfApplyTitle') }}</h3>
              <div class="space-y-3">
                <div class="flex items-center gap-2.5 text-sm">
                  <Toggle v-model="configForm.self_apply.enabled" />
                  <span>{{ t('subsite.admin.config.selfApplyEnabled') }}</span>
                </div>
                <div class="flex items-center gap-2.5 text-sm">
                  <Toggle v-model="configForm.self_apply.auto_approve" />
                  <span>{{ t('subsite.admin.config.selfApplyAutoApprove') }}</span>
                </div>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.config.selfApplyMinRecharge') }}</label>
                    <input v-model.number="configForm.self_apply.min_total_recharged" type="number" min="0" step="1" class="input w-full" />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.config.selfApplyBalanceFee') }}</label>
                    <input v-model.number="configForm.self_apply.balance_fee" type="number" min="0" step="1" class="input w-full" />
                  </div>
                </div>
              </div>
            </div>

            <div class="border-t border-[var(--border)] pt-4">
              <h3 class="mb-1 text-sm font-semibold text-[var(--text)]">{{ t('subsite.admin.config.selfOperatedTitle') }}</h3>
              <p class="mb-3 text-xs text-[var(--muted)]">{{ t('subsite.admin.config.selfOperatedHint') }}</p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label for="cfg-so-balance-fee" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.selfOperatedBalanceFeePct') }}
                  </label>
                  <input id="cfg-so-balance-fee" v-model.number="configForm.self_operated_pct.balance_fee_pct" type="number" min="0" max="50" step="0.1" class="input w-full" />
                </div>
                <div>
                  <label for="cfg-so-bonus-fee" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.selfOperatedBonusBaseFeePct') }}
                  </label>
                  <input id="cfg-so-bonus-fee" v-model.number="configForm.self_operated_pct.bonus_base_fee_pct" type="number" min="0" max="50" step="0.1" class="input w-full" />
                </div>
                <div>
                  <label for="cfg-so-max-acc" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.selfOperatedDefaultMaxAccounts') }}
                  </label>
                  <input id="cfg-so-max-acc" v-model.number="configForm.self_operated_pct.default_max_accounts" type="number" min="1" max="500" class="input w-full" />
                </div>
                <div>
                  <label for="cfg-so-max-grp" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.selfOperatedDefaultMaxGroups') }}
                  </label>
                  <input id="cfg-so-max-grp" v-model.number="configForm.self_operated_pct.default_max_groups" type="number" min="1" max="200" class="input w-full" />
                </div>
              </div>
            </div>

            <div class="border-t border-[var(--border)] pt-4">
              <h3 class="mb-1 text-sm font-semibold text-[var(--text)]">{{ t('subsite.admin.config.refundTitle') }}</h3>
              <p class="mb-3 text-xs text-[var(--muted)]">{{ t('subsite.admin.config.refundHint') }}</p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label for="cfg-refund-fee" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.refundFeeRatePct') }}
                  </label>
                  <input id="cfg-refund-fee" v-model.number="configForm.refund_pct.refund_fee_pct" type="number" min="0" max="50" step="0.1" class="input w-full" />
                </div>
                <div>
                  <label for="cfg-refund-hours" class="mb-1 block text-xs text-[var(--muted)]">
                    {{ t('subsite.admin.config.refundReviewHours') }}
                  </label>
                  <input id="cfg-refund-hours" v-model.number="configForm.refund_pct.refund_review_hours" type="number" min="1" max="168" step="1" class="input w-full" />
                </div>
              </div>
            </div>

            <div>
              <button class="btn btn-primary" :disabled="saving" @click="saveConfig">
                {{ t('subsite.common.save') }}
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 4: Audit Logs -->
        <div v-else class="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">ID</th>
                <th class="px-4 py-3">{{ t('subsite.admin.columns.siteName') }}</th>
                <th class="px-4 py-3">{{ t('subsite.common.action') }}</th>
                <th class="px-4 py-3">{{ t('subsite.common.target') }}</th>
                <th class="px-4 py-3">IP</th>
                <th class="px-4 py-3">{{ t('subsite.admin.columns.createdAt') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!auditLogs.length">
                <td colspan="6" class="px-4 py-10 text-center text-[var(--muted)]">
                  {{ loading ? t('subsite.common.loading') : t('subsite.common.empty') }}
                </td>
              </tr>
              <tr v-for="log in auditLogs" :key="log.id">
                <td class="px-4 py-3 font-mono text-xs">#{{ log.id }}</td>
                <td class="px-4 py-3 text-xs">{{ log.subsite_name || `#${log.subsite_id}` }}</td>
                <td class="px-4 py-3 font-mono text-xs">{{ log.action }}</td>
                <td class="px-4 py-3 text-xs">{{ log.target_type }}:{{ log.target_id }}</td>
                <td class="px-4 py-3 font-mono text-xs">{{ log.ip || '—' }}</td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(log.created_at) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        </div>
      </template>
    </TablePageLayout>

    <!-- Create Subsite Dialog -->
    <BaseDialog :show="showCreateDialog" :title="t('subsite.admin.dialogs.createTitle')" @close="showCreateDialog = false">
      <div class="grid gap-3">
        <div>
          <label for="admin-create-subsite-owner" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.ownerEmail') }}</label>
          <UserEmailAutocomplete
            v-model="createForm.owner_email"
            input-id="admin-create-subsite-owner"
            :fetch-options="fetchMainSiteUserOptions"
            :placeholder="t('subsite.admin.dialogs.ownerEmailPlaceholder')"
            :empty-text="t('subsite.common.noMatchingUsers')"
            :loading-text="t('subsite.common.loading')"
          />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.siteName') }}</label>
          <input v-model="createForm.site_name" type="text" class="input w-full" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.initialDomain') }}</label>
          <input v-model="createForm.initial_domain" type="text" class="input w-full" placeholder="ai.partner.com" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.rebateMode') }}</label>
            <select v-model="createForm.rebate_mode" class="input w-full">
              <option value="hybrid">{{ t('subsite.common.hybrid') }}</option>
              <option value="spread_only">{{ t('subsite.common.spreadOnly') }}</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.maxMarkupRatio') }}</label>
            <input v-model.number="createForm.max_markup_ratio" type="number" min="1" max="20" step="0.1" class="input w-full" />
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.freezeDays') }}</label>
            <input v-model.number="createForm.commission_freeze_days" type="number" min="0" max="365" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.dailyTransferLimit') }}</label>
            <input v-model.number="createForm.daily_transfer_limit" type="number" min="0" step="10" class="input w-full" />
          </div>
        </div>
        <div>
          <div class="mb-1 flex items-center justify-between gap-2">
            <label class="text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.discountRate') }}</label>
            <div class="flex gap-1">
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="createForm.discount_rate = 1">1.00</button>
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="createForm.discount_rate = 0.97">0.97</button>
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="createForm.discount_rate = 0.94">0.94</button>
            </div>
          </div>
          <input v-model.number="createForm.discount_rate" type="number" min="0.5" max="1" step="0.01" class="input w-full" />
          <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.discountRateHint') }}</p>
        </div>
        <div class="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.selfOperatedEnabled') }}</span>
            <Toggle v-model="createForm.self_operated_enabled" />
          </div>
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label for="create-so-max-acc" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedMaxAccounts') }}</label>
              <input id="create-so-max-acc" v-model.number="createForm.self_operated_max_accounts" type="number" min="0" max="500" class="input w-full" />
            </div>
            <div>
              <label for="create-so-max-grp" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedMaxGroups') }}</label>
              <input id="create-so-max-grp" v-model.number="createForm.self_operated_max_groups" type="number" min="0" max="200" class="input w-full" />
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showCreateDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitCreate">{{ t('subsite.common.confirm') }}</button>
      </template>
    </BaseDialog>

    <!-- Edit Policy Dialog -->
    <BaseDialog :show="showPolicyDialog" :title="t('subsite.admin.dialogs.policyTitle')" @close="showPolicyDialog = false">
      <div class="grid gap-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.columns.siteName') }}</label>
          <input v-model="policyForm.site_name" type="text" class="input w-full" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.rebateMode') }}</label>
            <select v-model="policyForm.rebate_mode" class="input w-full">
              <option value="hybrid">{{ t('subsite.common.hybrid') }}</option>
              <option value="spread_only">{{ t('subsite.common.spreadOnly') }}</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.maxMarkupRatio') }}</label>
            <input v-model.number="policyForm.max_markup_ratio" type="number" min="1" max="20" step="0.1" class="input w-full" />
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.freezeDays') }}</label>
            <input v-model.number="policyForm.commission_freeze_days" type="number" min="0" max="365" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.dailyTransferLimit') }}</label>
            <input v-model.number="policyForm.daily_transfer_limit" type="number" min="0" step="10" class="input w-full" />
          </div>
        </div>
        <div>
          <div class="mb-1 flex items-center justify-between gap-2">
            <label class="text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.discountRate') }}</label>
            <div class="flex gap-1">
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="policyForm.discount_rate = 1">1.00</button>
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="policyForm.discount_rate = 0.97">0.97</button>
              <button type="button" class="btn btn-secondary px-2 py-0.5 text-[11px]" @click="policyForm.discount_rate = 0.94">0.94</button>
            </div>
          </div>
          <input v-model.number="policyForm.discount_rate" type="number" min="0.5" max="1" step="0.01" class="input w-full" />
          <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.discountRateHint') }}</p>
        </div>
        <div class="grid gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.allowStudio') }}</span>
            <Toggle v-model="policyForm.allow_studio" />
          </div>
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.allowGame') }}</span>
            <Toggle v-model="policyForm.allow_game" />
          </div>
          <div class="flex items-center justify-between gap-3">
            <span class="text-xs font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.selfOperatedEnabled') }}</span>
            <Toggle v-model="policyForm.self_operated_enabled" />
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="policy-so-bal-fee" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedBalanceFeeOverridePct') }}</label>
            <input id="policy-so-bal-fee" v-model="policyForm.self_operated_balance_fee_pct" type="number" min="0" max="50" step="0.1" class="input w-full" :placeholder="t('subsite.admin.dialogs.followGlobalPlaceholder')" />
          </div>
          <div>
            <label for="policy-so-bon-fee" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedBonusBaseFeeOverridePct') }}</label>
            <input id="policy-so-bon-fee" v-model="policyForm.self_operated_bonus_base_fee_pct" type="number" min="0" max="50" step="0.1" class="input w-full" :placeholder="t('subsite.admin.dialogs.followGlobalPlaceholder')" />
          </div>
          <div>
            <label for="policy-so-max-acc" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedMaxAccounts') }}</label>
            <input id="policy-so-max-acc" v-model.number="policyForm.self_operated_max_accounts" type="number" min="0" max="500" class="input w-full" />
          </div>
          <div>
            <label for="policy-so-max-grp" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.selfOperatedMaxGroups') }}</label>
            <input id="policy-so-max-grp" v-model.number="policyForm.self_operated_max_groups" type="number" min="0" max="200" class="input w-full" />
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.adminNote') }}</label>
          <input v-model="policyForm.admin_note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showPolicyDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitPolicy">{{ t('subsite.common.save') }}</button>
      </template>
    </BaseDialog>

    <!-- Self-Operated Toggle Reason Dialog -->
    <BaseDialog :show="showSelfOpToggleDialog" :title="selfOpToggleTarget?.self_operated_enabled ? t('subsite.admin.selfOperated.disableAction') : t('subsite.admin.selfOperated.enableAction')" @close="showSelfOpToggleDialog = false">
      <div class="space-y-3">
        <p class="text-xs text-[var(--muted)]">
          #{{ selfOpToggleTarget?.subsite_id }} · {{ selfOpToggleTarget?.site_name }}
        </p>
        <div>
          <label for="so-toggle-reason" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.reasonLabel') }}</label>
          <input id="so-toggle-reason" v-model="selfOpToggleReason" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showSelfOpToggleDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="submitSelfOpToggle">{{ t('subsite.common.confirm') }}</button>
      </template>
    </BaseDialog>

    <!-- Domains Dialog -->
    <BaseDialog :show="showDomainsDialog" :title="`${t('subsite.admin.dialogs.domainsTitle')} · ${activeSubsite?.site_name || ''}`" width="wide" @close="showDomainsDialog = false">
      <div v-if="!modalDomains.length" class="py-8 text-center text-sm text-[var(--muted)]">
        {{ t('subsite.common.empty') }}
      </div>
      <div v-else class="space-y-2">
        <div v-for="dom in modalDomains" :key="dom.id" class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3">
          <div>
            <div class="font-mono text-sm font-medium">{{ dom.domain }}</div>
            <div class="mt-0.5 text-xs text-[var(--muted)]">
              {{ statusLabel(dom.status) }} · DNS {{ dom.dns_verified_at ? '✓' : '—' }} · {{ t('subsite.workspace.domains.certCol') }}: {{ certStatusLabel(dom.cert_status) }}
            </div>
          </div>
          <div class="flex gap-1.5">
            <button v-if="dom.status !== 'active' && dom.dns_verified_at" class="btn btn-primary px-2.5 py-1 text-xs" @click="activateModalDomain(dom.id)">
              {{ t('subsite.admin.actions.activateDomain') }}
            </button>
            <button v-if="dom.status === 'active'" class="btn btn-secondary px-2.5 py-1 text-xs" @click="disableModalDomain(dom.id)">
              {{ t('subsite.admin.actions.disableDomain') }}
            </button>
            <button class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);" @click="deleteModalDomain(dom.id)">
              {{ t('subsite.admin.actions.deleteDomain') }}
            </button>
          </div>
        </div>
      </div>
    </BaseDialog>

    <!-- Reason Confirmation Dialog -->
    <BaseDialog :show="showReasonDialog" :title="reasonDialogTitle" @close="showReasonDialog = false">
      <div class="space-y-3">
        <div
          v-if="reasonAction === 'close' && reasonTargetSubsite"
          data-testid="close-subsite-blast-radius"
          class="space-y-1.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800 dark:bg-red-900/20 dark:text-red-300"
        >
          <p class="font-semibold">
            {{ t('subsite.admin.dialogs.closeBlastRadiusTitle') }} · #{{ reasonTargetSubsite.id }} {{ reasonTargetSubsite.site_name }}
          </p>
          <ul class="list-disc space-y-0.5 pl-4">
            <li>{{ t('subsite.admin.dialogs.closeBlastRadiusUsers', { count: reasonTargetSubsite.user_count ?? 0 }) }}</li>
            <li>{{ t('subsite.admin.dialogs.closeBlastRadiusDomains', { active: activeDomainCount(reasonTargetSubsite), total: (reasonTargetSubsite.domains || []).length }) }}</li>
            <li>
              {{
                t('subsite.admin.dialogs.closeBlastRadiusWallet', {
                  available: formatCurrency(reasonTargetSubsite.wallet?.available_commission ?? 0),
                  frozen: formatCurrency(reasonTargetSubsite.wallet?.frozen_commission ?? 0),
                })
              }}
            </li>
            <li v-if="(reasonTargetSubsite.wallet?.debt_balance ?? 0) > 0">
              {{ t('subsite.admin.dialogs.closeBlastRadiusDebt', { debt: formatCurrency(reasonTargetSubsite.wallet?.debt_balance ?? 0) }) }}
            </li>
          </ul>
          <p class="pt-1 opacity-90">{{ t('subsite.admin.dialogs.closeBlastRadiusWarning') }}</p>
        </div>
        <p v-if="reasonAction === 'reject_app'" class="text-xs" style="color: var(--warning);">
          {{ t('subsite.admin.dialogs.rejectTip') }}
        </p>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.reasonLabel') }}</label>
          <input v-model="reasonText" type="text" class="input w-full" :placeholder="t('subsite.admin.dialogs.reasonPlaceholder')" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showReasonDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          :class="reasonAction === 'close' ? 'btn btn-danger' : 'btn btn-primary'"
          :disabled="saving || !reasonText.trim()"
          @click="submitReasonAction"
        >
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <ConfirmDialog
      data-testid="batch-disable-groups-confirm"
      :show="Boolean(pendingBatchDisableGroups)"
      :title="t('subsite.admin.groups.batchDisableConfirmTitle')"
      :message="
        pendingBatchDisableGroups
          ? t('subsite.admin.groups.batchDisableConfirmMessage', {
              scope: pendingBatchDisableGroups.scopeLabel,
              count: pendingBatchDisableGroups.targets.length,
            })
          : ''
      "
      :confirm-text="t('subsite.common.confirm')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmBatchDisableGroups"
      @cancel="pendingBatchDisableGroups = null"
    />

    <!-- Admin Thaw Commissions Dialog -->
    <BaseDialog
      :show="showThawDialog"
      :title="`${t('subsite.admin.dialogs.thawTitle')} · #${thawTarget?.id ?? ''}`"
      @close="showThawDialog = false"
    >
      <div v-if="thawTarget" class="space-y-3">
        <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3 text-xs">
          <div class="font-medium text-[var(--text)]">{{ thawTarget.site_name }}</div>
          <div class="mt-1.5 flex flex-wrap gap-3 font-mono text-[var(--muted)]">
            <span>{{ t('subsite.admin.dialogs.thawFrozenAmount') }}: <strong class="text-amber-500">{{ formatCurrency(thawTarget.wallet?.frozen_commission ?? 0) }}</strong></span>
            <span>{{ t('subsite.admin.dialogs.thawAvailableAmount') }}: <strong class="text-[var(--text)]">{{ formatCurrency(thawTarget.wallet?.available_commission ?? 0) }}</strong></span>
            <span v-if="(thawTarget.wallet?.debt_balance ?? 0) > 0" class="text-red-500">
              {{ t('subsite.admin.columns.debtBadge', { amount: formatCurrency(thawTarget.wallet?.debt_balance ?? 0) }) }}
            </span>
          </div>
        </div>
        <div class="space-y-2">
          <label class="block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.thawModeLabel') }}</label>
          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors"
            :class="thawForm.force ? 'border-amber-500/60 bg-amber-500/10' : 'border-[var(--border)] bg-[var(--surface)]'"
          >
            <input v-model="thawForm.force" type="radio" :value="true" class="mt-0.5" />
            <div>
              <div class="font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.thawModeForce') }}</div>
              <div class="mt-0.5 text-[var(--muted)]">{{ t('subsite.admin.dialogs.thawModeForceHint') }}</div>
            </div>
          </label>
          <label
            class="flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-xs transition-colors"
            :class="!thawForm.force ? 'border-[var(--primary)] bg-[var(--surface-soft)]' : 'border-[var(--border)] bg-[var(--surface)]'"
          >
            <input v-model="thawForm.force" type="radio" :value="false" class="mt-0.5" />
            <div>
              <div class="font-medium text-[var(--text)]">{{ t('subsite.admin.dialogs.thawModeDueOnly') }}</div>
              <div class="mt-0.5 text-[var(--muted)]">{{ t('subsite.admin.dialogs.thawModeDueOnlyHint') }}</div>
            </div>
          </label>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.thawNoteLabel') }}</label>
          <input
            v-model="thawForm.note"
            type="text"
            class="input w-full"
            :placeholder="t('subsite.admin.dialogs.thawNotePlaceholder')"
          />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showThawDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitThawSubsite">
          {{ thawForm.force ? t('subsite.admin.dialogs.thawConfirmForce') : t('subsite.admin.dialogs.thawConfirmDue') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Admin Wallet Adjust Dialog -->
    <BaseDialog :show="showAdjustWalletDialog" :title="`${t('subsite.admin.dialogs.adjustTitle')} · #${adjustTargetId}`" @close="showAdjustWalletDialog = false">
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.adjustAction') }}</label>
          <select v-model="adjustForm.action" class="input w-full">
            <option value="credit_available">{{ t('subsite.admin.dialogs.adjustCredit') }}</option>
            <option value="debit_available">{{ t('subsite.admin.dialogs.adjustDebit') }}</option>
            <option value="debit_frozen">{{ t('subsite.admin.dialogs.adjustDebitFrozen') }}</option>
            <option value="add_debt">{{ t('subsite.admin.dialogs.adjustAddDebt') }}</option>
            <option value="clear_debt">{{ t('subsite.admin.dialogs.adjustClearDebt') }}</option>
          </select>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.adjustAmount') }}</label>
          <input v-model.number="adjustForm.amount" type="number" min="0.01" step="1" class="input w-full" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.admin.dialogs.adjustNote') }}</label>
          <input v-model="adjustForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showAdjustWalletDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="saving || adjustForm.amount <= 0 || !adjustForm.note.trim()" @click="submitAdjustWallet">
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, RefreshCw } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import UserEmailAutocomplete, { type UserEmailOption } from '@/components/common/UserEmailAutocomplete.vue'
import * as adminUsersAPI from '@/api/admin/users'
import adminSubsitesAPI, {
  type AdminSubsiteConfig,
  type AdminSubsiteSelfOperatedOverviewItem,
  type DistributableGroupItem,
  type SubsiteApplicationItem,
  type SubsiteAuditLogItem,
  type SubsiteDomain,
  type SubsiteItem,
} from '@/api/admin/subsites'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatCurrency, formatDateTime } from '@/utils/format'

type TabId = 'subsites' | 'applications' | 'groups' | 'selfOperated' | 'config' | 'audit'

interface EditableDistributableGroup extends DistributableGroupItem {
  editDistributable: boolean
  editMinRate: string
}

const { t } = useI18n()
const appStore = useAppStore()

const activeTab = ref<TabId>('subsites')
const loading = ref(false)
const saving = ref(false)
const adminConfig = ref<AdminSubsiteConfig | null>(null)

const subsites = ref<SubsiteItem[]>([])
const subsitesTotal = ref(0)
const subsitesPage = ref(1)
const subsitesPages = ref(1)
const searchQuery = ref('')
const statusFilter = ref('')
const awaitingOnly = ref(false)

const applications = ref<SubsiteApplicationItem[]>([])
const appSearch = ref('')
const appStatus = ref('pending')

const showThawDialog = ref(false)
const thawTarget = ref<SubsiteItem | null>(null)
const thawForm = reactive({
  force: true,
  note: '',
})

const showAdjustWalletDialog = ref(false)
const adjustTargetId = ref(0)
const adjustForm = reactive({
  action: 'credit_available' as 'credit_available' | 'debit_available' | 'debit_frozen' | 'add_debt' | 'clear_debt',
  amount: 10,
  note: '',
})

const auditLogs = ref<SubsiteAuditLogItem[]>([])
const distributableGroups = ref<EditableDistributableGroup[]>([])
const groupPlatformFilter = ref<string>('all')
const groupSearchQuery = ref('')

const PLATFORM_LABELS: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  grok: 'Grok',
  deepseek: 'DeepSeek',
  kimi: 'Kimi',
  zhipu: 'Zhipu',
  minimax: 'MiniMax',
  antigravity: 'Antigravity',
}
const PLATFORM_ORDER = ['openai', 'anthropic', 'gemini', 'grok', 'deepseek', 'kimi', 'zhipu', 'minimax', 'antigravity']

function normalizePlatform(raw: string): string {
  return (raw || '').trim().toLowerCase() || 'other'
}

function formatPlatformLabel(raw: string): string {
  const key = normalizePlatform(raw)
  return PLATFORM_LABELS[key] || (key.charAt(0).toUpperCase() + key.slice(1))
}

function platformRank(raw: string): number {
  const idx = PLATFORM_ORDER.indexOf(normalizePlatform(raw))
  return idx >= 0 ? idx : PLATFORM_ORDER.length
}

const activeDistributableGroups = computed(() =>
  distributableGroups.value.filter(g => !g.status || g.status === 'active'),
)

const groupPlatformStats = computed(() => {
  const map = new Map<string, { platform: string; label: string; total: number; enabled: number }>()
  for (const grp of activeDistributableGroups.value) {
    const key = normalizePlatform(grp.platform)
    let entry = map.get(key)
    if (!entry) {
      entry = { platform: key, label: formatPlatformLabel(key), total: 0, enabled: 0 }
      map.set(key, entry)
    }
    entry.total++
    if (grp.subsite_distributable) entry.enabled++
  }
  return Array.from(map.values()).sort((a, b) => {
    const ra = platformRank(a.platform)
    const rb = platformRank(b.platform)
    if (ra !== rb) return ra - rb
    return a.platform.localeCompare(b.platform)
  })
})

const filteredDistributableGroups = computed(() => {
  const query = groupSearchQuery.value.trim().toLowerCase()
  return activeDistributableGroups.value
    .filter(grp => {
      const p = normalizePlatform(grp.platform)
      if (groupPlatformFilter.value !== 'all' && p !== groupPlatformFilter.value) return false
      if (!query) return true
      return (
        grp.name.toLowerCase().includes(query) ||
        `#${grp.id}`.includes(query) ||
        String(grp.id) === query ||
        p.includes(query)
      )
    })
    .slice()
    .sort((a, b) => {
      const ra = platformRank(a.platform)
      const rb = platformRank(b.platform)
      if (ra !== rb) return ra - rb
      const pa = normalizePlatform(a.platform)
      const pb = normalizePlatform(b.platform)
      if (pa !== pb) return pa.localeCompare(pb)
      return a.id - b.id
    })
})

const groupedDistributableSections = computed(() => {
  const sections: Array<{ platform: string; label: string; items: EditableDistributableGroup[]; enabledCount: number }> = []
  const byPlatform = new Map<string, EditableDistributableGroup[]>()
  for (const grp of filteredDistributableGroups.value) {
    const key = normalizePlatform(grp.platform)
    let bucket = byPlatform.get(key)
    if (!bucket) {
      bucket = []
      byPlatform.set(key, bucket)
    }
    bucket.push(grp)
  }
  for (const [platform, items] of byPlatform.entries()) {
    sections.push({
      platform,
      label: formatPlatformLabel(platform),
      items,
      enabledCount: items.filter(i => i.subsite_distributable).length,
    })
  }
  return sections
})

function parsedMinRateFor(grp: EditableDistributableGroup): number | null {
  const trimmed = String(grp.editMinRate ?? '').trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  return Number.isFinite(num) && num > 0 ? num : null
}

function isGroupDistDirty(grp: EditableDistributableGroup): boolean {
  if (grp.editDistributable !== grp.subsite_distributable) return true
  const orig = grp.subsite_min_rate_multiplier != null && grp.subsite_min_rate_multiplier > 0 ? grp.subsite_min_rate_multiplier : null
  return parsedMinRateFor(grp) !== orig
}

const dirtyDistributableGroups = computed(() =>
  activeDistributableGroups.value.filter(isGroupDistDirty),
)

const configForm = reactive({
  cname_target: '',
  self_apply: {
    enabled: false,
    auto_approve: false,
    min_total_recharged: 100,
    balance_fee: 50,
  },
  self_operated_pct: {
    balance_fee_pct: 4,
    bonus_base_fee_pct: 1,
    default_max_accounts: 10,
    default_max_groups: 5,
  },
  refund_pct: {
    refund_fee_pct: 0,
    refund_review_hours: 48,
  },
})

const selfOperatedItems = ref<AdminSubsiteSelfOperatedOverviewItem[]>([])
const selfOpSearch = ref('')
const selfOpStatus = ref('')
const showSelfOpToggleDialog = ref(false)
const selfOpToggleTarget = ref<AdminSubsiteSelfOperatedOverviewItem | null>(null)
const selfOpToggleReason = ref('')

const showCreateDialog = ref(false)

async function fetchMainSiteUserOptions(query: string): Promise<UserEmailOption[]> {
  const res = await adminUsersAPI.list(1, 8, { search: query })
  return (res.items || []).map((u) => ({
    id: u.id,
    email: u.email,
    username: u.username || undefined,
    meta: formatCurrency(u.balance),
  }))
}
const createForm = reactive({
  owner_email: '',
  site_name: '',
  initial_domain: '',
  rebate_mode: 'hybrid',
  max_markup_ratio: 3,
  commission_freeze_days: 7,
  daily_transfer_limit: 1000,
  discount_rate: 1,
  self_operated_enabled: true,
  self_operated_max_accounts: 10,
  self_operated_max_groups: 5,
})

const showPolicyDialog = ref(false)
const policyTargetId = ref(0)
const policyForm = reactive({
  site_name: '',
  rebate_mode: 'hybrid',
  max_markup_ratio: 3,
  commission_freeze_days: 7,
  daily_transfer_limit: 1000,
  discount_rate: 1,
  allow_studio: false,
  allow_game: false,
  self_operated_enabled: true,
  self_operated_balance_fee_pct: '',
  self_operated_bonus_base_fee_pct: '',
  self_operated_max_accounts: 10,
  self_operated_max_groups: 5,
  admin_note: '',
})

const showDomainsDialog = ref(false)
const activeSubsite = ref<SubsiteItem | null>(null)
const modalDomains = ref<SubsiteDomain[]>([])

const showReasonDialog = ref(false)
const reasonAction = ref<'suspend' | 'close' | 'reject_app'>('suspend')
const reasonTargetId = ref(0)
const reasonText = ref('')
const pendingBatchDisableGroups = ref<{ targets: EditableDistributableGroup[]; scopeLabel: string } | null>(null)
const reasonTargetSubsite = computed(() => subsites.value.find(s => s.id === reasonTargetId.value) ?? null)

const tabs = computed(() => [
  { id: 'subsites' as const, label: t('subsite.admin.tabs.subsites') },
  {
    id: 'applications' as const,
    label: t('subsite.admin.tabs.applications'),
    badge: applications.value.filter(a => a.status === 'pending').length,
  },
  { id: 'groups' as const, label: t('subsite.admin.tabs.groups') },
  { id: 'selfOperated' as const, label: t('subsite.admin.tabs.selfOperated') },
  { id: 'config' as const, label: t('subsite.admin.tabs.config') },
  { id: 'audit' as const, label: t('subsite.admin.tabs.audit') },
])

const reasonDialogTitle = computed(() => {
  if (reasonAction.value === 'close') return t('subsite.admin.dialogs.closeTitle')
  if (reasonAction.value === 'reject_app') return t('subsite.admin.dialogs.rejectTitle')
  return t('subsite.admin.dialogs.suspendTitle')
})

function primaryDomain(item: SubsiteItem): string {
  const doms = item.domains || []
  return (doms.find(d => d.is_primary) || doms[0])?.domain || ''
}

function activeDomainCount(item: SubsiteItem): number {
  return (item.domains || []).filter(d => d.status === 'active').length
}

function statusLabel(status: string): string {
  switch (status) {
    case 'active': return t('subsite.common.active')
    case 'pending': return t('subsite.common.pending')
    case 'suspended': return t('subsite.common.suspended')
    case 'closed': return t('subsite.common.closed')
    case 'pending_dns': return t('subsite.common.pendingDns')
    case 'dns_verified': return t('subsite.common.dnsVerified')
    case 'disabled': return t('subsite.common.disabled')
    case 'revoked': return t('subsite.common.revoked')
    case 'approved': return t('subsite.common.approved')
    case 'rejected': return t('subsite.common.rejected')
    default: return status
  }
}

function certStatusLabel(status: string): string {
  switch (status) {
    case 'active': return t('subsite.common.active')
    case 'pending_dns': return t('subsite.common.pendingDns')
    case 'pending_cert': return t('subsite.workspace.domains.certPending')
    case 'error': return t('subsite.workspace.domains.certError')
    default: return status
  }
}

function statusBadgeClass(status: string): string {
  if (status === 'active' || status === 'approved') return 'badge-success'
  if (status === 'suspended' || status === 'pending' || status === 'pending_dns') return 'badge-warning'
  return 'badge-danger'
}

function formatRatePct(rate?: number | null): string {
  if (rate == null || !Number.isFinite(rate)) return t('subsite.admin.selfOperated.followGlobal')
  return `${Number((rate * 100).toFixed(2))}%`
}

async function loadAdminConfig(): Promise<void> {
  try {
    const cfg = await adminSubsitesAPI.getConfig()
    adminConfig.value = cfg
    configForm.cname_target = cfg.db_cname_target || ''
    configForm.self_apply = { ...cfg.self_apply }
    if (cfg.self_operated) {
      configForm.self_operated_pct.balance_fee_pct = Number(((cfg.self_operated.balance_fee_rate ?? 0.04) * 100).toFixed(2))
      configForm.self_operated_pct.bonus_base_fee_pct = Number(((cfg.self_operated.bonus_base_fee_rate ?? 0.01) * 100).toFixed(2))
      configForm.self_operated_pct.default_max_accounts = cfg.self_operated.default_max_accounts ?? 10
      configForm.self_operated_pct.default_max_groups = cfg.self_operated.default_max_groups ?? 5
    }
    if (cfg.refund) {
      configForm.refund_pct.refund_fee_pct = Number(((cfg.refund.refund_fee_rate ?? 0) * 100).toFixed(2))
      configForm.refund_pct.refund_review_hours = cfg.refund.refund_review_hours ?? 48
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite config'))
  }
}

async function loadSelfOperatedOverview(page = 1): Promise<void> {
  loading.value = true
  try {
    const res = await adminSubsitesAPI.listSelfOperatedOverview({
      page,
      page_size: 20,
      search: selfOpSearch.value.trim(),
      status: selfOpStatus.value,
    })
    selfOperatedItems.value = res.items || []
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load self-operated overview'))
  } finally {
    loading.value = false
  }
}

function openSelfOpToggleDialog(item: AdminSubsiteSelfOperatedOverviewItem): void {
  selfOpToggleTarget.value = item
  selfOpToggleReason.value = ''
  showSelfOpToggleDialog.value = true
}

async function submitSelfOpToggle(): Promise<void> {
  if (!selfOpToggleTarget.value) return
  saving.value = true
  try {
    await adminSubsitesAPI.toggleSelfOperated(
      selfOpToggleTarget.value.subsite_id,
      !selfOpToggleTarget.value.self_operated_enabled,
      selfOpToggleReason.value.trim(),
    )
    showSelfOpToggleDialog.value = false
    appStore.showSuccess(t('subsite.admin.messages.policyUpdated'))
    await Promise.all([loadSelfOperatedOverview(1), loadSubsites(1)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to toggle self-operated status'))
  } finally {
    saving.value = false
  }
}

async function loadSubsites(page = 1): Promise<void> {
  const targetPage = Math.max(1, page)
  loading.value = true
  try {
    const res = await adminSubsitesAPI.list({
      page: targetPage,
      page_size: 20,
      status: statusFilter.value,
      search: searchQuery.value.trim(),
      awaiting_domains: awaitingOnly.value,
    })
    subsites.value = res.items || []
    subsitesTotal.value = res.total || 0
    subsitesPage.value = res.page || targetPage
    subsitesPages.value = Math.max(1, res.pages || Math.ceil((res.total || 0) / 20))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load subsites'))
  } finally {
    loading.value = false
  }
}

async function loadApplications(page = 1): Promise<void> {
  loading.value = true
  try {
    const res = await adminSubsitesAPI.listApplications({
      page,
      page_size: 20,
      status: appStatus.value,
      search: appSearch.value.trim(),
    })
    applications.value = res.items || []
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load applications'))
  } finally {
    loading.value = false
  }
}

async function loadAuditLogs(page = 1): Promise<void> {
  loading.value = true
  try {
    const res = await adminSubsitesAPI.listAuditLogs({ page, page_size: 30 })
    auditLogs.value = res.items || []
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load audit logs'))
  } finally {
    loading.value = false
  }
}

function switchTab(tab: TabId): void {
  activeTab.value = tab
  void refreshCurrentTab()
}

function applyDistributableGroupsList(items: DistributableGroupItem[]): void {
  distributableGroups.value = items
    .filter(g => !g.status || g.status === 'active')
    .map(g => ({
      ...g,
      editDistributable: g.subsite_distributable,
      editMinRate: g.subsite_min_rate_multiplier != null ? String(g.subsite_min_rate_multiplier) : '',
    }))
}

async function loadDistributableGroups(): Promise<void> {
  loading.value = true
  try {
    const items = await adminSubsitesAPI.listDistributableGroups()
    applyDistributableGroupsList(items)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load distributable groups'))
  } finally {
    loading.value = false
  }
}

async function saveGroupDist(grp: EditableDistributableGroup): Promise<void> {
  saving.value = true
  try {
    await adminSubsitesAPI.updateGroupDistribution(grp.id, {
      subsite_distributable: grp.editDistributable,
      subsite_min_rate_multiplier: parsedMinRateFor(grp),
    })
    appStore.showSuccess(t('subsite.admin.groups.saved'))
    await loadDistributableGroups()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save group settings'))
  } finally {
    saving.value = false
  }
}

function requestBatchDisableGroups(targets: EditableDistributableGroup[], scopeLabel: string): void {
  if (!targets.length) return
  pendingBatchDisableGroups.value = { targets: [...targets], scopeLabel }
}

async function confirmBatchDisableGroups(): Promise<void> {
  const pending = pendingBatchDisableGroups.value
  if (!pending) return
  pendingBatchDisableGroups.value = null
  await batchToggleGroups(pending.targets, false)
}

async function batchToggleGroups(targets: EditableDistributableGroup[], distributable: boolean): Promise<void> {
  if (!targets.length) return
  saving.value = true
  try {
    const updated = await adminSubsitesAPI.batchUpdateGroupDistribution(
      targets.map(grp => ({
        group_id: grp.id,
        subsite_distributable: distributable,
        subsite_min_rate_multiplier: parsedMinRateFor(grp),
      })),
    )
    applyDistributableGroupsList(updated)
    appStore.showSuccess(t('subsite.admin.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to batch update groups'))
  } finally {
    saving.value = false
  }
}

async function saveAllDirtyGroups(): Promise<void> {
  const targets = dirtyDistributableGroups.value
  if (!targets.length) return
  saving.value = true
  try {
    const updated = await adminSubsitesAPI.batchUpdateGroupDistribution(
      targets.map(grp => ({
        group_id: grp.id,
        subsite_distributable: grp.editDistributable,
        subsite_min_rate_multiplier: parsedMinRateFor(grp),
      })),
    )
    applyDistributableGroupsList(updated)
    appStore.showSuccess(t('subsite.admin.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save modified groups'))
  } finally {
    saving.value = false
  }
}

function openThawDialog(item: SubsiteItem): void {
  thawTarget.value = item
  thawForm.force = true
  thawForm.note = ''
  showThawDialog.value = true
}

async function submitThawSubsite(): Promise<void> {
  if (!thawTarget.value) return
  saving.value = true
  try {
    const res = await adminSubsitesAPI.thawCommissions(thawTarget.value.id, {
      force: thawForm.force,
      note: thawForm.note.trim() || undefined,
    })
    const key = res.force ? 'subsite.admin.groups.forceThawDone' : 'subsite.admin.groups.thawDone'
    appStore.showSuccess(t(key, { count: res.thawed_count, amount: formatCurrency(res.thawed_amount) }))
    showThawDialog.value = false
    await loadSubsites(subsitesPage.value)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to thaw commissions'))
  } finally {
    saving.value = false
  }
}

async function refreshCurrentTab(): Promise<void> {
  await loadAdminConfig()
  if (activeTab.value === 'subsites') await loadSubsites(1)
  else if (activeTab.value === 'applications') await loadApplications(1)
  else if (activeTab.value === 'groups') await loadDistributableGroups()
  else if (activeTab.value === 'selfOperated') await loadSelfOperatedOverview(1)
  else if (activeTab.value === 'audit') await loadAuditLogs(1)
}

function openCreateDialog(): void {
  createForm.owner_email = ''
  createForm.site_name = ''
  createForm.initial_domain = ''
  createForm.discount_rate = 1
  createForm.self_operated_enabled = true
  createForm.self_operated_max_accounts = configForm.self_operated_pct.default_max_accounts || 10
  createForm.self_operated_max_groups = configForm.self_operated_pct.default_max_groups || 5
  showCreateDialog.value = true
}

async function submitCreate(): Promise<void> {
  const rawOwner = createForm.owner_email.trim()
  if (!rawOwner || !createForm.site_name.trim()) {
    appStore.showError(t('subsite.admin.dialogs.ownerEmailPlaceholder'))
    return
  }
  saving.value = true
  try {
    const isNumericId = /^\d+$/.test(rawOwner)
    const { owner_email: _omit, ...rest } = createForm
    await adminSubsitesAPI.create({
      ...rest,
      ...(isNumericId ? { owner_user_id: Number(rawOwner) } : { owner_email: rawOwner }),
    })
    appStore.showSuccess(t('subsite.admin.messages.created'))
    showCreateDialog.value = false
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to create subsite'))
  } finally {
    saving.value = false
  }
}

function openAdjustWalletDialog(item: SubsiteItem): void {
  adjustTargetId.value = item.id
  adjustForm.action = (item.wallet?.debt_balance ?? 0) > 0 ? 'clear_debt' : 'credit_available'
  adjustForm.amount = (item.wallet?.debt_balance ?? 0) > 0 ? Number(item.wallet?.debt_balance ?? 10) : 10
  adjustForm.note = ''
  showAdjustWalletDialog.value = true
}

async function submitAdjustWallet(): Promise<void> {
  if (!adjustTargetId.value || adjustForm.amount <= 0 || !adjustForm.note.trim()) return
  saving.value = true
  try {
    await adminSubsitesAPI.adjustSubsiteWallet(adjustTargetId.value, {
      action: adjustForm.action,
      amount: adjustForm.amount,
      note: adjustForm.note.trim(),
    })
    appStore.showSuccess(t('subsite.admin.messages.walletAdjusted'))
    showAdjustWalletDialog.value = false
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to adjust wallet'))
  } finally {
    saving.value = false
  }
}

function openPolicyDialog(item: SubsiteItem): void {
  policyTargetId.value = item.id
  policyForm.site_name = item.site_name
  policyForm.rebate_mode = item.rebate_mode
  policyForm.max_markup_ratio = item.max_markup_ratio
  policyForm.commission_freeze_days = item.commission_freeze_days
  policyForm.daily_transfer_limit = item.daily_transfer_limit
  policyForm.discount_rate = item.discount_rate ?? 1
  policyForm.allow_studio = Boolean(item.allow_studio)
  policyForm.allow_game = Boolean(item.allow_game)
  policyForm.self_operated_enabled = item.self_operated_enabled ?? true
  policyForm.self_operated_balance_fee_pct =
    item.self_operated_balance_fee_rate != null ? String(Number((item.self_operated_balance_fee_rate * 100).toFixed(2))) : ''
  policyForm.self_operated_bonus_base_fee_pct =
    item.self_operated_bonus_base_fee_rate != null ? String(Number((item.self_operated_bonus_base_fee_rate * 100).toFixed(2))) : ''
  policyForm.self_operated_max_accounts = item.self_operated_max_accounts ?? 10
  policyForm.self_operated_max_groups = item.self_operated_max_groups ?? 5
  policyForm.admin_note = item.admin_note || ''
  showPolicyDialog.value = true
}

async function submitPolicy(): Promise<void> {
  saving.value = true
  try {
    const rawBalPct = String(policyForm.self_operated_balance_fee_pct ?? '').trim()
    const rawBonPct = String(policyForm.self_operated_bonus_base_fee_pct ?? '').trim()
    await adminSubsitesAPI.updatePolicy(policyTargetId.value, {
      site_name: policyForm.site_name,
      rebate_mode: policyForm.rebate_mode,
      max_markup_ratio: policyForm.max_markup_ratio,
      commission_freeze_days: policyForm.commission_freeze_days,
      daily_transfer_limit: policyForm.daily_transfer_limit,
      discount_rate: policyForm.discount_rate,
      allow_studio: policyForm.allow_studio,
      allow_game: policyForm.allow_game,
      self_operated_enabled: policyForm.self_operated_enabled,
      ...(rawBalPct === ''
        ? { clear_self_operated_balance_fee_rate: true }
        : { self_operated_balance_fee_rate: Number(rawBalPct) / 100 }),
      ...(rawBonPct === ''
        ? { clear_self_operated_bonus_base_fee_rate: true }
        : { self_operated_bonus_base_fee_rate: Number(rawBonPct) / 100 }),
      self_operated_max_accounts: policyForm.self_operated_max_accounts,
      self_operated_max_groups: policyForm.self_operated_max_groups,
      admin_note: policyForm.admin_note,
    })
    appStore.showSuccess(t('subsite.admin.messages.policyUpdated'))
    showPolicyDialog.value = false
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update policy'))
  } finally {
    saving.value = false
  }
}

async function approveSubsiteItem(item: SubsiteItem): Promise<void> {
  try {
    await adminSubsitesAPI.approve(item.id)
    appStore.showSuccess(t('subsite.admin.messages.approved'))
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to approve subsite'))
  }
}

async function resumeSubsiteItem(item: SubsiteItem): Promise<void> {
  try {
    await adminSubsitesAPI.resume(item.id)
    appStore.showSuccess(t('subsite.admin.messages.resumed'))
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to resume subsite'))
  }
}

function openReasonDialog(action: 'suspend' | 'close' | 'reject_app', targetId: number): void {
  reasonAction.value = action
  reasonTargetId.value = targetId
  reasonText.value = ''
  showReasonDialog.value = true
}

async function submitReasonAction(): Promise<void> {
  saving.value = true
  try {
    const reason = reasonText.value.trim()
    if (reasonAction.value === 'suspend') {
      await adminSubsitesAPI.suspend(reasonTargetId.value, reason)
      appStore.showSuccess(t('subsite.admin.messages.suspended'))
      await loadSubsites(1)
    } else if (reasonAction.value === 'close') {
      await adminSubsitesAPI.close(reasonTargetId.value, reason)
      appStore.showSuccess(t('subsite.admin.messages.closed'))
      await loadSubsites(1)
    } else {
      await adminSubsitesAPI.rejectApplication(reasonTargetId.value, reason)
      appStore.showSuccess(t('subsite.admin.messages.appRejected'))
      await loadApplications(1)
    }
    showReasonDialog.value = false
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Operation failed'))
  } finally {
    saving.value = false
  }
}

async function openDomainsDialog(item: SubsiteItem): Promise<void> {
  activeSubsite.value = item
  showDomainsDialog.value = true
  modalDomains.value = await adminSubsitesAPI.listDomains(item.id)
}

async function activateModalDomain(domainId: number): Promise<void> {
  if (!activeSubsite.value) return
  try {
    await adminSubsitesAPI.activateDomain(activeSubsite.value.id, domainId)
    appStore.showSuccess(t('subsite.admin.messages.domainActivated'))
    modalDomains.value = await adminSubsitesAPI.listDomains(activeSubsite.value.id)
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to activate domain'))
  }
}

async function disableModalDomain(domainId: number): Promise<void> {
  if (!activeSubsite.value) return
  try {
    await adminSubsitesAPI.disableDomain(activeSubsite.value.id, domainId)
    appStore.showSuccess(t('subsite.admin.messages.domainDisabled'))
    modalDomains.value = await adminSubsitesAPI.listDomains(activeSubsite.value.id)
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to disable domain'))
  }
}

async function deleteModalDomain(domainId: number): Promise<void> {
  if (!activeSubsite.value) return
  try {
    await adminSubsitesAPI.deleteDomain(activeSubsite.value.id, domainId)
    appStore.showSuccess(t('subsite.admin.messages.domainDeleted'))
    modalDomains.value = await adminSubsitesAPI.listDomains(activeSubsite.value.id)
    await loadSubsites(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete domain'))
  }
}

async function approveApp(appItem: SubsiteApplicationItem): Promise<void> {
  try {
    await adminSubsitesAPI.approveApplication(appItem.id)
    appStore.showSuccess(t('subsite.admin.messages.appApproved'))
    await Promise.all([loadApplications(1), loadSubsites(1)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to approve application'))
  }
}

async function saveConfig(): Promise<void> {
  saving.value = true
  try {
    const cfg = await adminSubsitesAPI.updateConfig({
      cname_target: configForm.cname_target.trim(),
      self_apply: { ...configForm.self_apply },
      self_operated: {
        balance_fee_rate: Math.max(0, Math.min(0.5, Number(configForm.self_operated_pct.balance_fee_pct || 0) / 100)),
        bonus_base_fee_rate: Math.max(0, Math.min(0.5, Number(configForm.self_operated_pct.bonus_base_fee_pct || 0) / 100)),
        default_max_accounts: Math.max(1, Math.floor(Number(configForm.self_operated_pct.default_max_accounts || 10))),
        default_max_groups: Math.max(1, Math.floor(Number(configForm.self_operated_pct.default_max_groups || 5))),
      },
      refund: {
        refund_fee_rate: Math.max(0, Math.min(0.5, Number(configForm.refund_pct.refund_fee_pct || 0) / 100)),
        refund_review_hours: Math.max(1, Math.min(168, Math.floor(Number(configForm.refund_pct.refund_review_hours || 48)))),
      },
    })
    adminConfig.value = cfg
    await appStore.fetchPublicSettings(true)
    appStore.showSuccess(t('subsite.admin.config.saveSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save config'))
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  void refreshCurrentTab()
})
</script>
