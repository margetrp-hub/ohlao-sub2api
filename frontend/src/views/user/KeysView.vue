<template>
  <AppLayout>
    <PearlKeysLayout class="keys-page-layout" :title="t('keys.title')" :count="pagination.total">
      <template #filters>
        <div class="keys-filter-stack flex flex-col gap-3">
          <div class="keys-filter-row">
            <SearchInput
              v-model="filterSearch"
              :placeholder="t('keys.searchPlaceholder')"
              class="keys-search"
              @search="onFilterChange"
            />
            <Select
              :model-value="filterGroupId"
              class="keys-group-filter"
              :options="groupFilterOptions"
              @update:model-value="onGroupFilterChange"
            >
              <template #selected="{ option }">
                <PearlGroupBadge v-if="option && typeof option.value === 'number' && option.value > 0" :group-id="option.value" :name="String(option.label || '')" :platform="String(option.platform || '')" />
                <span v-else>{{ option?.label || t('keys.allGroups') }}</span>
              </template>
              <template #option="{ option }">
                <PearlGroupBadge v-if="typeof option.value === 'number' && option.value > 0" :group-id="option.value" :name="String(option.label || '')" :platform="String(option.platform || '')" />
                <span v-else>{{ option.label }}</span>
              </template>
            </Select>
            <Select
              :model-value="filterStatus"
              class="keys-status-filter"
              :options="statusFilterOptions"
              @update:model-value="onStatusFilterChange"
            />
          </div>
          <EndpointPopover
            v-if="publicSettings?.api_base_url || (publicSettings?.custom_endpoints?.length ?? 0) > 0"
            :api-base-url="publicSettings?.api_base_url || ''"
            :custom-endpoints="publicSettings?.custom_endpoints || []"
          />
          <div v-if="selectedIds.length" class="flex flex-wrap items-center gap-3 text-sm">
            <span class="text-gray-600 dark:text-gray-300">
              {{ t('keys.bulkEdit.selectedCount', { count: selectedIds.length }) }}
            </span>
            <button
              class="btn btn-primary btn-sm"
              :disabled="loading"
              data-test="bulk-edit-keys"
              @click="showBulkEditModal = true"
            >
              {{ t('keys.bulkEdit.title') }}
            </button>
            <button class="btn btn-secondary btn-sm" @click="selectedIds = []">
              {{ t('keys.bulkEdit.clearSelection') }}
            </button>
          </div>
        </div>
      </template>

      <template #actions>
        <div class="keys-page-actions flex items-center justify-end gap-2">
          <button
            @click="loadApiKeys"
            :disabled="loading"
            class="btn btn-secondary keys-icon-btn"
            :title="t('common.refresh')"
            :aria-label="t('common.refresh')"
          >
            <Icon name="refresh" size="md" :class="loading ? 'animate-spin' : ''" />
          </button>
          <div class="relative" ref="columnDropdownRef">
            <button
              @click="showColumnDropdown = !showColumnDropdown"
              class="btn btn-secondary keys-icon-btn"
              :title="t('keys.columnSettings')"
              :aria-label="t('keys.columnSettings')"
            >
              <svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.6">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125z" />
              </svg>
            </button>
            <FloatingMenu
              :open="showColumnDropdown"
              :anchor="() => columnDropdownRef"
              align="right"
              menu-class="pearl-popover-menu max-h-80 w-48 overflow-y-auto py-1"
              @close="showColumnDropdown = false"
            >
              <button
                v-for="col in toggleableColumns"
                :key="col.key"
                @click="toggleColumn(col.key)"
                class="flex w-full items-center justify-between px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-dark-700"
              >
                <span>{{ col.label }}</span>
                <Icon
                  v-if="isColumnVisible(col.key)"
                  name="check"
                  size="sm"
                  class="text-primary-500"
                  :stroke-width="2"
                />
              </button>
            </FloatingMenu>
          </div>
          <RouterLink
            to="/docs/agent-setup"
            class="btn btn-secondary keys-agent-guide-btn"
          >
            <BookOpen :size="14" aria-hidden="true" />
            <span class="hidden lg:inline">{{ isZh ? 'Agent 配置指南' : 'Agent Guide' }}</span>
          </RouterLink>
          <PearlTooltip
            :text="isZh ? '复制 Agent 接入指令' : 'Copy Agent setup prompt'"
            side="bottom"
          >
            <button
              type="button"
              class="keys-agent-connect-pill"
              :class="{ 'is-copied': agentPromptCopied }"
              @click="copyAgentSetupPrompt"
            >
              <span class="keys-agent-connect-label">
                <template v-if="agentPromptCopied">
                  {{ isZh ? '已复制接入指令' : 'Prompt Copied' }}
                </template>
                <template v-else-if="isZh">让 <strong>Agent</strong> 一键接入</template>
                <template v-else>Connect <strong>Agent</strong></template>
              </span>
              <span class="keys-agent-marks" aria-hidden="true">
                <!-- Claude -->
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
                  <path d="M8 1.5v13M1.5 8h13M3.4 3.4l9.2 9.2M12.6 3.4l-9.2 9.2" stroke="#D97757" stroke-width="1.65" stroke-linecap="round" />
                </svg>
                <!-- Terminal / Codex -->
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
                  <circle cx="8" cy="8" r="6.5" fill="currentColor" />
                  <path d="M5.4 6.2 7.4 8l-2 1.8M8.4 9.8h2.3" stroke="var(--surface, #fff)" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
                <!-- Cube / Cursor -->
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
                  <path d="M8 1.6 13.6 4.8v6.4L8 14.4 2.4 11.2V4.8L8 1.6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" />
                  <path d="M8 1.6v6.4l5.6-3.2M8 8v6.4M2.4 4.8 8 8" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
                </svg>
                <!-- OpenCode / IDE -->
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none">
                  <rect x="2.8" y="2.2" width="10.4" height="11.6" rx="2" stroke="currentColor" stroke-width="1.5" />
                  <rect x="5.3" y="4.8" width="5.4" height="6.4" rx="0.8" fill="currentColor" opacity="0.22" />
                  <path d="M5.3 9.2h5.4" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
                </svg>
              </span>
            </button>
          </PearlTooltip>
          <button @click="showCreateModal = true" class="btn btn-primary" data-tour="keys-create-btn">
            <Icon name="plus" size="md" class="mr-1.5" />
            <span class="keys-create-label">{{ t('keys.createKey') }}</span>
          </button>
        </div>
      </template>

      <template #table>
        <div v-if="usageFailed && !loadError" class="pearl-table-error" role="status">
          {{ t('keys.usageUnavailable') }}
          <button type="button" class="btn btn-secondary" :disabled="loading || usageLoading" @click="retryUsage">{{ t('common.retry') }}</button>
        </div>
        <div class="keys-workspace">
        <DataTable
          class="keys-data-table"
          :columns="columns"
          :data="apiKeys"
          :loading="loading && !listReady"
          :refreshing="loading && listReady"
          :error="loadError"
          @retry="loadApiKeys"
          selectable
          row-key="id"
          :selected-keys="selectedIds"
          :selection-label="(key: ApiKey) => t('keys.bulkEdit.selectKey', { name: key.name })"
          @update:selected-keys="handleSelectionChange"
          :server-side-sort="true"
          default-sort-key="created_at"
          default-sort-order="desc"
          :inspected-key="inspectedKeyId"
          :expanded-row-key="inlineDetails ? inspectedKeyId : null"
          @sort="handleSort"
        >
          <template #cell-id="{ value }">
            <span class="font-mono text-xs text-gray-500 dark:text-gray-400">#{{ value }}</span>
          </template>

          <template #cell-key="{ value, row }">
            <div class="key-readout-group flex items-center gap-2">
              <code class="key-api-readout code text-xs">
                {{ maskApiKey(value) }}
              </code>
              <button
                @click="copyToClipboard(value, row.id)"
                class="key-copy-control rounded-lg p-1 transition-colors hover:bg-gray-100 dark:hover:bg-dark-700"
                :class="
                  copiedKeyId === row.id
                    ? 'text-green-500'
                    : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                "
                :title="copiedKeyId === row.id ? t('keys.copied') : t('keys.copyToClipboard')"
              >
                <Icon
                  v-if="copiedKeyId === row.id"
                  name="check"
                  size="sm"
                  :stroke-width="2"
                />
                <Icon v-else name="clipboard" size="sm" />
              </button>
            </div>
          </template>

          <template #cell-name="{ value, row }">
            <div class="key-identity">
              <span class="key-identity-mark"><Icon name="key" size="sm" /></span>
              <div class="key-identity-copy">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button type="button" class="key-name-button"
                    :aria-expanded="inspectedKeyId === row.id" @click="inspectKey(row.id)">
                    <Icon name="chevronRight" size="xs" />{{ value }}
                  </button>
                  <button
                    v-if="row.ip_whitelist?.length > 0"
                    type="button"
                    data-testid="key-ip-whitelist-protected"
                    class="key-ip-badge key-ip-badge--safe"
                    :title="`${t('keys.ipWhitelist')}: ${row.ip_whitelist.join(', ')}`"
                    @click.stop="editKey(row)"
                  >
                    <Icon name="shield" size="xs" />
                    <span>{{ t('keys.ipWhitelistProtectedBadge', { count: row.ip_whitelist.length }) }}</span>
                  </button>
                  <button
                    v-else
                    type="button"
                    data-testid="key-ip-whitelist-risk"
                    class="key-ip-badge key-ip-badge--risk"
                    :title="t('keys.ipWhitelistRiskTooltip')"
                    @click.stop="editKey(row)"
                  >
                    <AlertTriangle :size="11" aria-hidden="true" />
                    <span>{{ t('keys.ipWhitelistRiskBadge') }}</span>
                  </button>
                </div>
                <button v-if="!isColumnVisible('key')" type="button" class="key-inline-secret" :title="t('keys.copyToClipboard')" @click="copyToClipboard(row.key, row.id)"><code>{{ maskApiKey(row.key) }}</code><Icon :name="copiedKeyId === row.id ? 'check' : 'clipboard'" size="xs" /></button>
              </div>
            </div>
          </template>

          <template #cell-group="{ row }">
            <KeyGroupMenu
              :open="groupSelectorKeyId === row.id"
              :groups="groupOptions"
              :current-id="row.group_id"
              :automatic="row.group_fallback_enabled"
              :loading="groupsLoading"
              :busy="updatingGroupKeyId !== null"
              :error="groupMenuError || groupsError"
              @update:open="setGroupMenuOpen(row.id, $event)"
              @select="(groupId, platform) => changeGroup(row, groupId, platform)"
              @retry="loadGroups"
              @automatic="openAutomaticGroups(row)"
            >
              <button
                type="button"
                class="key-group-control"
                :title="t('keys.clickToChangeGroup')"
              >
                <PearlGroupBadge
                  v-if="row.group"
                  :group-id="row.group.id"
                  :name="row.group.name"
                  :platform="row.group.platform"
                  :rate="row.group.rate_multiplier"
                  :user-rate="userGroupRates[row.group.id]"
                  :is-self-operated="row.group.is_self_operated"
                  :self-operated-funding-mode="row.group.self_operated_funding_mode"
                />
                <span v-else class="text-sm text-gray-400 dark:text-dark-500">{{
                  t('keys.noGroup')
                }}</span>
                <ChevronDown
                  :size="13"
                  class="key-group-chevron"
                  :class="{ 'is-open': groupSelectorKeyId === row.id }"
                  aria-hidden="true"
                />
              </button>
            </KeyGroupMenu>
            <div v-if="hasRowGroupMeta(row)" class="key-group-meta-row">
              <button v-if="row.group_fallback_enabled" type="button" class="key-fallback-summary" data-testid="key-fallback-summary" @click="editKey(row)">{{ t('keys.autoGroup.summary', { count: row.fallback_group_ids?.length || 0 }) }}</button>
              <span v-if="rowPeakRateLabel(row)" data-testid="key-peak-rate-chip" class="key-meta-chip key-meta-chip--peak">{{ rowPeakRateLabel(row) }}</span>
              <span v-if="rowStickyLabel(row)" data-testid="key-sticky-chip" class="key-meta-chip">{{ rowStickyLabel(row) }}</span>
              <span v-if="rowExpiryMeta(row)" data-testid="key-expiry-chip" :class="['key-meta-chip', rowExpiryMeta(row)!.toneClass]" :title="formatDateTime(row.expires_at!)">{{ rowExpiryMeta(row)!.label }}</span>
            </div>
          </template>

          <template #cell-current_concurrency="{ value, row }">
            <div class="key-conc-quota-cell" data-test="key-concurrency-quota">
              <div class="key-conc-row">
                <span class="key-conc-label">{{ t('keys.concurrencyLabel') }}</span>
                <span
                  :class="[
                    'key-concurrency-readout inline-flex items-center justify-center rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums',
                    concurrencyBadgeClass(value, row.max_concurrency)
                  ]"
                >
                  {{ row.max_concurrency && row.max_concurrency > 0 ? `${value ?? 0}/${row.max_concurrency}` : `${value ?? 0} / ${t('keys.concurrencyUnlimited')}` }}
                </span>
              </div>
              <div v-if="hasAnyKeyLimit(row)" class="key-limits-stack">
                <span
                  v-if="row.quota > 0"
                  :class="['key-limit-chip', limitToneClass(row.quota_used, row.quota)]"
                >
                  <span class="key-limit-name">{{ t('keys.quotaShort') }}</span>
                  <strong>${{ (row.quota_used ?? 0).toFixed(2) }} / ${{ row.quota.toFixed(2) }}</strong>
                </span>
                <span
                  v-if="row.rate_limit_5h > 0"
                  :class="['key-limit-chip', limitToneClass(row.usage_5h, row.rate_limit_5h)]"
                  :title="row.reset_5h_at ? formatResetTime(row.reset_5h_at) : undefined"
                >
                  <span class="key-limit-name">5h</span>
                  <strong>${{ (row.usage_5h ?? 0).toFixed(2) }}/${{ row.rate_limit_5h.toFixed(2) }}</strong>
                </span>
                <span
                  v-if="row.rate_limit_1d > 0"
                  :class="['key-limit-chip', limitToneClass(row.usage_1d, row.rate_limit_1d)]"
                  :title="row.reset_1d_at ? formatResetTime(row.reset_1d_at) : undefined"
                >
                  <span class="key-limit-name">1d</span>
                  <strong>${{ (row.usage_1d ?? 0).toFixed(2) }}/${{ row.rate_limit_1d.toFixed(2) }}</strong>
                </span>
                <span
                  v-if="row.rate_limit_7d > 0"
                  :class="['key-limit-chip', limitToneClass(row.usage_7d, row.rate_limit_7d)]"
                  :title="row.reset_7d_at ? formatResetTime(row.reset_7d_at) : undefined"
                >
                  <span class="key-limit-name">7d</span>
                  <strong>${{ (row.usage_7d ?? 0).toFixed(2) }}/${{ row.rate_limit_7d.toFixed(2) }}</strong>
                </span>
              </div>
            </div>
          </template>

          <template #cell-usage="{ row }">
            <div class="workspace-key-usage">
              <span>{{ t('keys.today') }} <Skeleton v-if="usageLoading" data-test="usage-pending" width="3.5rem" height=".75rem" /><strong v-else :title="usageStats[row.id] ? undefined : t('usage.statsUnavailable')">{{ usageStats[row.id] ? `$${usageStats[row.id].today_actual_cost.toFixed(4)}` : '—' }}</strong></span>
              <span>{{ t('keys.total') }} <Skeleton v-if="usageLoading" width="3.5rem" height=".75rem" /><span v-else :title="usageStats[row.id] ? undefined : t('usage.statsUnavailable')">{{ usageStats[row.id] ? `$${usageStats[row.id].total_actual_cost.toFixed(4)}` : '—' }}</span></span>
              <span v-if="row.quota > 0 && !isColumnVisible('current_concurrency')" class="key-quota-caption">{{ t('keys.quota') }} ${{ (row.quota_used ?? 0).toFixed(2) }} / ${{ row.quota.toFixed(2) }}</span>
            </div>
          </template>

          <template #cell-rate_limit="{ row }">
            <div v-if="row.rate_limit_5h > 0 || row.rate_limit_1d > 0 || row.rate_limit_7d > 0" class="space-y-1.5 min-w-[140px]">
              <!-- 5h window -->
              <div v-if="row.rate_limit_5h > 0">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-gray-500 dark:text-gray-400">5h</span>
                  <span :class="[
                    'font-medium tabular-nums',
                    row.usage_5h >= row.rate_limit_5h ? 'text-red-500' :
                    row.usage_5h >= row.rate_limit_5h * 0.8 ? 'text-yellow-500' :
                    'text-gray-700 dark:text-gray-300'
                  ]">
                    ${{ row.usage_5h?.toFixed(2) || '0.00' }}/${{ row.rate_limit_5h?.toFixed(2) }}
                  </span>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      row.usage_5h >= row.rate_limit_5h ? 'bg-red-500' :
                      row.usage_5h >= row.rate_limit_5h * 0.8 ? 'bg-yellow-500' :
                      'bg-emerald-500'
                    ]"
                    :style="{ width: Math.min((row.usage_5h / row.rate_limit_5h) * 100, 100) + '%' }"
                  />
                </div>
                <div v-if="row.reset_5h_at && formatResetTime(row.reset_5h_at)" class="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
                  ⟳ {{ formatResetTime(row.reset_5h_at) }}
                </div>
              </div>
              <!-- 1d window -->
              <div v-if="row.rate_limit_1d > 0">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-gray-500 dark:text-gray-400">1d</span>
                  <span :class="[
                    'font-medium tabular-nums',
                    row.usage_1d >= row.rate_limit_1d ? 'text-red-500' :
                    row.usage_1d >= row.rate_limit_1d * 0.8 ? 'text-yellow-500' :
                    'text-gray-700 dark:text-gray-300'
                  ]">
                    ${{ row.usage_1d?.toFixed(2) || '0.00' }}/${{ row.rate_limit_1d?.toFixed(2) }}
                  </span>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      row.usage_1d >= row.rate_limit_1d ? 'bg-red-500' :
                      row.usage_1d >= row.rate_limit_1d * 0.8 ? 'bg-yellow-500' :
                      'bg-emerald-500'
                    ]"
                    :style="{ width: Math.min((row.usage_1d / row.rate_limit_1d) * 100, 100) + '%' }"
                  />
                </div>
                <div v-if="row.reset_1d_at && formatResetTime(row.reset_1d_at)" class="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
                  ⟳ {{ formatResetTime(row.reset_1d_at) }}
                </div>
              </div>
              <!-- 7d window -->
              <div v-if="row.rate_limit_7d > 0">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-gray-500 dark:text-gray-400">7d</span>
                  <span :class="[
                    'font-medium tabular-nums',
                    row.usage_7d >= row.rate_limit_7d ? 'text-red-500' :
                    row.usage_7d >= row.rate_limit_7d * 0.8 ? 'text-yellow-500' :
                    'text-gray-700 dark:text-gray-300'
                  ]">
                    ${{ row.usage_7d?.toFixed(2) || '0.00' }}/${{ row.rate_limit_7d?.toFixed(2) }}
                  </span>
                </div>
                <div class="h-1 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      row.usage_7d >= row.rate_limit_7d ? 'bg-red-500' :
                      row.usage_7d >= row.rate_limit_7d * 0.8 ? 'bg-yellow-500' :
                      'bg-emerald-500'
                    ]"
                    :style="{ width: Math.min((row.usage_7d / row.rate_limit_7d) * 100, 100) + '%' }"
                  />
                </div>
                <div v-if="row.reset_7d_at && formatResetTime(row.reset_7d_at)" class="text-[10px] text-gray-400 dark:text-gray-500 tabular-nums">
                  ⟳ {{ formatResetTime(row.reset_7d_at) }}
                </div>
              </div>
              <!-- Reset button -->
              <button
                v-if="row.usage_5h > 0 || row.usage_1d > 0 || row.usage_7d > 0"
                @click.stop="confirmResetRateLimitFromTable(row)"
                class="mt-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-primary-600 dark:hover:bg-dark-700 dark:hover:text-primary-400"
                :title="t('keys.resetRateLimitUsage')"
              >
                <Icon name="refresh" size="xs" />
                {{ t('keys.resetUsage') }}
              </button>
            </div>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">-</span>
          </template>

          <template #cell-expires_at="{ value }">
            <span v-if="value" :class="[
              'text-sm',
              new Date(value) < new Date() ? 'text-red-500 dark:text-red-400' : 'text-gray-500 dark:text-dark-400'
            ]">
              {{ formatDateTime(value) }}
            </span>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">{{ t('keys.noExpiration') }}</span>
          </template>

          <template #cell-status="{ value }">
            <span :data-status="value" :class="[
              'key-status-indicator badge',
              value === 'active' ? 'badge-success' :
              value === 'quota_exhausted' ? 'badge-warning' :
              value === 'expired' ? 'badge-danger' :
              'badge-gray'
            ]">
              {{ t('keys.status.' + value) }}
            </span>
          </template>

          <template #cell-last_used_at="{ value, row }">
            <div class="key-activity-cell" data-test="key-recent-activity">
              <span
                v-if="value"
                class="key-activity-time"
                :title="formatDateTime(value)"
              >
                {{ formatRelativeActivityTime(value) }}
              </span>
              <span v-else class="key-activity-empty">{{ t('keys.neverUsed') }}</span>
              <div v-if="row.last_used_ip && !isColumnVisible('last_used_ip')" class="key-activity-ip-row">
                <code class="key-activity-ip">{{ row.last_used_ip }}</code>
                <button
                  v-if="canQuickWhitelistIp(row)"
                  type="button"
                  data-testid="key-quick-whitelist-ip"
                  class="key-quick-whitelist-btn"
                  :disabled="quickWhitelistingKeyId === row.id"
                  :title="t('keys.quickWhitelistTooltip', { ip: row.last_used_ip })"
                  @click.stop="quickWhitelistLastIp(row)"
                >
                  {{ t('keys.quickWhitelistBtn') }}
                </button>
              </div>
            </div>
          </template>

          <template #cell-last_used_ip="{ value }">
            <span v-if="value" class="text-sm text-gray-500 dark:text-dark-400">
              {{ value }}
            </span>
            <span v-else class="text-sm text-gray-400 dark:text-dark-500">-</span>
          </template>

          <template #cell-created_at="{ value }">
            <span class="text-sm text-gray-500 dark:text-dark-400">{{ formatDateTime(value) }}</span>
          </template>

          <template #cell-actions="{ row }">
            <div class="key-actions flex items-center gap-1.5" data-actions-layout="responsive">
              <!-- Primary Action: One-Click Assistant Connect (main site) -->
              <button
                v-if="!publicSettings?.is_subsite"
                type="button"
                @click="connectToOhlaoAssistant(row)"
                class="key-primary-action-btn inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium text-emerald-700 transition-colors hover:border-emerald-400 hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-900/40"
                data-action="ohlao-connect"
                :title="t('keys.connectToAssistant')"
              >
                <Icon name="bolt" size="xs" />
                <span>{{ isZh ? '一键接入' : t('keys.connectToAssistant') }}</span>
              </button>
              <!-- CLI / Client Manual Config -->
              <button
                type="button"
                @click="openUseKeyModal(row)"
                class="key-primary-action-btn inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 transition-colors hover:border-primary-400 hover:bg-primary-50 hover:text-primary-700 dark:border-dark-600 dark:bg-dark-800 dark:text-gray-200 dark:hover:border-primary-500 dark:hover:bg-primary-900/20 dark:hover:text-primary-300"
                data-action="use"
                :title="t('keys.useKey')"
              >
                <Icon name="terminal" size="xs" />
                <span>{{ isZh ? 'CLI 配置' : t('keys.useKey') }}</span>
              </button>
              <!-- Inline Edit Button -->
              <button
                type="button"
                @click="editKey(row)"
                class="key-inline-action-btn inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-700 transition-colors hover:border-primary-400 hover:bg-gray-50 hover:text-primary-700 dark:border-dark-600 dark:bg-dark-800 dark:text-gray-200 dark:hover:border-primary-500 dark:hover:bg-dark-700 dark:hover:text-primary-300"
                data-action="edit"
                :title="t('common.edit')"
              >
                <Icon name="edit" size="xs" />
                <span>{{ t('common.edit') }}</span>
              </button>
              <!-- Inline Toggle Status Button -->
              <button
                type="button"
                @click="toggleKeyStatus(row)"
                :class="[
                  'key-inline-action-btn inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors',
                  row.status === 'active'
                    ? 'border-gray-200 bg-white text-amber-700 hover:border-amber-300 hover:bg-amber-50 dark:border-dark-600 dark:bg-dark-800 dark:text-amber-300 dark:hover:border-amber-500/60 dark:hover:bg-amber-900/20'
                    : 'border-emerald-200 bg-emerald-50/60 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-100/70 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:border-emerald-500 dark:hover:bg-emerald-900/30'
                ]"
                :data-action="row.status === 'active' ? 'disable' : 'enable'"
                :aria-label="row.status === 'active' ? t('keys.disable') : t('keys.enable')"
                :title="row.status === 'active' ? t('keys.disable') : t('keys.enable')"
              >
                <Icon v-if="row.status === 'active'" name="ban" size="xs" />
                <Icon v-else name="checkCircle" size="xs" />
                <span>{{ row.status === 'active' ? t('keys.disable') : t('keys.enable') }}</span>
              </button>
              <!-- Secondary Actions Menu (non-duplicated low-frequency operations) -->
              <div class="relative key-more-menu-root">
                <button
                  type="button"
                  :class="[
                    'key-action-button flex items-center justify-center rounded-lg p-1.5 transition-colors',
                    openActionMenuKeyId === row.id
                      ? 'bg-gray-100 text-gray-900 ring-1 ring-gray-200 dark:bg-dark-700 dark:text-white dark:ring-dark-600'
                      : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-dark-700 dark:hover:text-white'
                  ]"
                  data-action="more"
                  :aria-expanded="openActionMenuKeyId === row.id"
                  :aria-label="isZh ? '更多操作' : 'More actions'"
                  :title="isZh ? '更多操作' : 'More actions'"
                  @click.stop="toggleRowActionMenu(row.id, $event)"
                >
                  <MoreHorizontal :size="15" />
                </button>
                <FloatingMenu
                  :open="openActionMenuKeyId === row.id"
                  :anchor="openActionMenuAnchor"
                  align="right"
                  menu-class="key-row-dropdown w-44 overflow-y-auto rounded-xl border border-gray-200/95 bg-white p-1.5 shadow-[0_12px_32px_-4px_rgba(15,23,42,0.18),0_4px_12px_-2px_rgba(15,23,42,0.08)] ring-1 ring-slate-900/5 dark:border-dark-600 dark:bg-dark-800 dark:shadow-[0_16px_36px_-4px_rgba(0,0,0,0.55)] dark:ring-white/10"
                  @close="closeRowActionMenu"
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-action="usage"
                    class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-dark-700"
                    @click="closeRowActionMenu(); openKeyUsage(row)"
                  >
                    <Icon name="chart" size="xs" />
                    <span>{{ isZh ? '查看用量' : 'View Usage' }}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-action="magpie-import"
                    class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-gray-700 transition-colors hover:bg-indigo-50 hover:text-indigo-700 dark:text-gray-200 dark:hover:bg-indigo-900/20 dark:hover:text-indigo-300"
                    @click="closeRowActionMenu(); importToMagpie(row)"
                  >
                    <Icon name="link" size="xs" />
                    <span>{{ t('keys.importToMagpie') }}</span>
                  </button>
                  <button
                    v-if="!publicSettings?.hide_ccs_import_button"
                    type="button"
                    role="menuitem"
                    data-action="import"
                    class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-gray-700 transition-colors hover:bg-blue-50 hover:text-blue-700 dark:text-gray-200 dark:hover:bg-blue-900/20 dark:hover:text-blue-300"
                    @click="closeRowActionMenu(); importToCcswitch(row)"
                  >
                    <Icon name="upload" size="xs" />
                    <span>{{ t('keys.importToCcSwitch') }}</span>
                  </button>
                  <div class="my-1 border-t border-gray-100 dark:border-dark-700" />
                  <button
                    type="button"
                    role="menuitem"
                    data-action="delete"
                    class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
                    @click="closeRowActionMenu(); confirmDelete(row)"
                  >
                    <Icon name="trash" size="xs" />
                    <span>{{ t('common.delete') }}</span>
                  </button>
                </FloatingMenu>
              </div>
            </div>
          </template>

          <template #empty>
            <EmptyState
              :title="loadError ? t('keys.failedToLoad') : hasFilters ? t('workspace.noResults') : t('keys.noKeysYet')"
              :description="loadError || hasFilters ? '' : t('keys.createFirstKey')"
              :action-text="loadError ? t('workspace.retry') : hasFilters ? t('common.reset') : t('keys.createKey')"
              :action-icon="!loadError && !hasFilters"
              @action="handleEmptyAction"
            >
              <template #icon>
                <Icon :name="loadError ? 'xCircle' : hasFilters ? 'search' : 'key'" size="lg" />
              </template>
            </EmptyState>
          </template>
          <template #expanded-row="{ row }">
            <KeyInspector :api-key="row" inline :copied="copiedKeyId === row.id"
              @close="inspectedKeyId = null" @copy="copyToClipboard($event.key, $event.id)" @edit="editKey" @use="openUseKeyModal" @usage="openKeyUsage" />
          </template>
        </DataTable>
        <Transition name="workspace-detail">
          <KeyInspector v-if="!inlineDetails && inspectedKey" :api-key="inspectedKey"
            :copied="copiedKeyId === inspectedKey.id" @close="inspectedKeyId = null"
            @copy="copyToClipboard($event.key, $event.id)" @edit="editKey" @use="openUseKeyModal" @usage="openKeyUsage" />
        </Transition>
        </div>
      </template>

      <template #pagination>
        <Pagination
          v-if="pagination.total > 0"
          :page="pagination.page"
          :total="pagination.total"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:pageSize="handlePageSizeChange"
        />
      </template>
    </PearlKeysLayout>

    <!-- Create/Edit Modal -->
    <BaseDialog
      :show="showCreateModal || showEditModal"
      :title="showEditModal ? t('keys.editKey') : t('keys.createKey')"
      width="normal"
      presentation="modal"
      @close="closeModals"
    >
      <form id="key-form" novalidate @submit.prevent="handleSubmit" class="space-y-5">
        <!-- 分页切换：把 600 行超长表单清晰拆为「基础与路由」「安全与限额」两大块 -->
        <div
          class="key-form-tabs"
          role="tablist"
          :aria-label="isZh ? 'API 密钥配置分区' : 'API key form sections'"
        >
          <button
            type="button"
            role="tab"
            class="key-form-tab"
            :aria-selected="keyFormTab === 'basic'"
            @click="keyFormTab = 'basic'"
          >
            {{ isZh ? '基础与分组路由' : 'Basics & Routing' }}
          </button>
          <button
            type="button"
            role="tab"
            class="key-form-tab"
            :aria-selected="keyFormTab === 'limits'"
            @click="keyFormTab = 'limits'"
          >
            <span>{{ isZh ? '安全与限额策略' : 'Security & Limits' }}</span>
            <span v-if="activeKeyLimitPolicyCount > 0" class="key-form-tab-badge">
              {{ activeKeyLimitPolicyCount }}
            </span>
          </button>
        </div>

        <div v-show="keyFormTab === 'basic'" class="space-y-5">
        <div>
          <label for="key-form-name" class="input-label">{{ t('keys.nameLabel') }}</label>
          <input
            v-model="formData.name"
            type="text"
            required
            class="input"
            :placeholder="t('keys.namePlaceholder')"
            data-tour="key-form-name"
            id="key-form-name"
          />
        </div>

        <fieldset data-tour="key-form-provider">
          <legend class="input-label">{{ t('keys.providerLabel') }}</legend>
          <div class="key-platform-grid">
            <label
              v-for="provider in createProviderOptions"
              :key="provider.key"
              class="relative min-w-0"
              :class="provider.count === 0 ? 'cursor-not-allowed' : 'cursor-pointer'"
            >
              <input
                type="radio"
                name="key-provider"
                :value="provider.key"
                :checked="createProvider === provider.key"
                :disabled="provider.count === 0"
                class="peer sr-only"
                @change="selectCreateProvider(provider.key)"
              />
              <span
                class="flex h-full flex-col items-center gap-2 rounded-xl border border-gray-200 bg-white px-2 py-3 text-center transition-colors peer-checked:border-primary-500 peer-checked:bg-primary-50/60 peer-checked:ring-1 peer-checked:ring-primary-500 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-500 peer-disabled:opacity-40 dark:border-dark-600 dark:bg-dark-800 dark:peer-checked:border-primary-500 dark:peer-checked:bg-primary-500/10"
                :class="provider.count > 0 && 'hover:border-primary-300 dark:hover:border-primary-700'"
              >
                <span class="key-platform-mark" :style="{ color: provider.color }" aria-hidden="true">
                  <Sparkles v-if="provider.key === ACTIVITY_PLATFORM_KEY" :size="20" />
                  <Layers v-else-if="provider.key === DOMESTIC_PLATFORM_KEY" :size="20" />
                  <PlatformIcon v-else :platform="provider.iconPlatform" size="lg" />
                </span>
                <span class="text-sm font-semibold text-gray-800 dark:text-gray-100">{{ provider.label }}</span>
              </span>
              <span
                v-if="createProvider === provider.key"
                class="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary-500 text-white"
                aria-hidden="true"
              >
                <Icon name="check" size="xs" :stroke-width="3" />
              </span>
            </label>
          </div>
          <p v-if="groupsLoading" class="input-hint" role="status">正在加载可用平台…</p>
          <p v-else-if="groupsError" class="input-hint text-red-600" role="alert">{{ groupsError }} <button type="button" class="underline" @click="loadGroups">重新加载</button></p>
          <p v-else-if="!groups.length" class="input-hint">{{ t('common.noGroupsAvailable') }}</p>
        </fieldset>

        <div>
          <label class="input-label" for="key-form-group">{{ t('keys.groupLabel') }}</label>
          <Select
            :key="createProvider || 'unselected'"
            id="key-form-group"
            :aria-label="t('keys.groupLabel')"
            :model-value="formData.group_id"
            @update:model-value="setPrimaryGroup"
            :options="formGroupOptions"
            :placeholder="t('keys.selectGroup')"
            :empty-text="t('common.noGroupsAvailable')"
            :searchable="true"
            :search-placeholder="t('keys.searchGroup')"
            data-tour="key-form-group"
          >
            <template #selected="{ option }">
              <div v-if="option" class="key-form-selected-group">
                <PearlGroupBadge
                  :group-id="(option as unknown as GroupOption).value"
                  :name="(option as unknown as GroupOption).label"
                  :platform="(option as unknown as GroupOption).platform"
                  :rate="(option as unknown as GroupOption).rate"
                  :user-rate="(option as unknown as GroupOption).userRate"
                  :is-self-operated="(option as unknown as GroupOption).isSelfOperated"
                  :self-operated-funding-mode="(option as unknown as GroupOption).selfOperatedFundingMode"
                />
                <span
                  v-if="selectedOptionPeakSummary(option as unknown as GroupOption)"
                  data-testid="key-form-selected-peak"
                  class="key-form-group-meta key-form-group-meta--peak"
                >
                  {{ selectedOptionPeakSummary(option as unknown as GroupOption) }}
                </span>
                <span
                  v-if="selectedOptionMediaSummary(option as unknown as GroupOption)"
                  data-testid="key-form-selected-media"
                  class="key-form-group-meta"
                >
                  {{ selectedOptionMediaSummary(option as unknown as GroupOption) }}
                </span>
              </div>
              <span v-else class="text-gray-400">{{ t('keys.selectGroup') }}</span>
            </template>
            <template #option="{ option, selected }">
              <div class="key-form-group-option">
              <PearlGroupBadge
                :group-id="(option as unknown as GroupOption).value"
                :name="(option as unknown as GroupOption).label"
                :platform="(option as unknown as GroupOption).platform"
                :is-self-operated="(option as unknown as GroupOption).isSelfOperated"
                :self-operated-funding-mode="(option as unknown as GroupOption).selfOperatedFundingMode"
              />
              <GroupOptionItem
                :name="(option as unknown as GroupOption).label"
                :platform="(option as unknown as GroupOption).platform"
                :subscription-type="(option as unknown as GroupOption).subscriptionType"
                :rate-multiplier="(option as unknown as GroupOption).rate"
                :user-rate-multiplier="(option as unknown as GroupOption).userRate"
                :peak-rate-enabled="(option as unknown as GroupOption).peakRateEnabled"
                :peak-start="(option as unknown as GroupOption).peakStart"
                :peak-end="(option as unknown as GroupOption).peakEnd"
                :peak-rate-multiplier="(option as unknown as GroupOption).peakRateMultiplier"
                :description="(option as unknown as GroupOption).description"
                :selected="selected"
              />
              </div>
            </template>
          </Select>
          <p v-if="selectedPrimaryGroup?.isSelfOperated && selectedPrimaryGroup.selfOperatedFundingMode === 'bonus_only'" class="input-hint" style="color: var(--accent);">
            {{ t('keys.subsiteBonusGroupHint') }}
          </p>
        </div>

        <KeyGroupFallback :enabled="formData.group_fallback_enabled" :selected-ids="formData.fallback_group_ids" :groups="groupOptions" :primary-id="formData.group_id"
          :higher-rate-confirmed="higherRateFallbackConfirmed"
          :disabled="submitting" :loading="groupsLoading" :error="fallbackError || formSaveError" :notice="fallbackChangeNotice"
          @update:enabled="setFallbackEnabled" @update:selected-ids="setFallbackIds" @update:higher-rate-confirmed="setHigherRateConfirmed" />

        <!-- IP Whitelist Guard (default required, opt-out with explicit confirmation + amber risk warning) -->
        <div class="key-ip-whitelist-card space-y-2.5 rounded-xl border border-gray-200 bg-gray-50/60 p-3.5 dark:border-dark-600 dark:bg-dark-800/50">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label for="key-form-ip-whitelist" class="input-label mb-0 inline-flex items-center gap-1.5">
              <span>{{ t('keys.ipWhitelist') }}</span>
              <span v-if="!formData.allow_any_ip" class="text-red-500" aria-hidden="true">*</span>
            </label>
            <button
              v-if="currentClientIp"
              type="button"
              data-testid="key-form-fill-current-ip"
              class="inline-flex items-center gap-1 rounded-md border border-primary-300/80 bg-primary-50/70 px-2 py-0.5 text-[11px] font-medium text-primary-700 transition-colors hover:bg-primary-100 dark:border-primary-500/40 dark:bg-primary-900/20 dark:text-primary-300 dark:hover:bg-primary-900/35"
              @click="appendCurrentClientIp"
            >
              <span>+ {{ t('keys.ipWhitelistUseCurrentIp', { ip: currentClientIp }) }}</span>
            </button>
          </div>
          <textarea
            id="key-form-ip-whitelist"
            v-model="formData.ip_whitelist"
            data-testid="key-form-ip-whitelist"
            rows="3"
            :disabled="formData.allow_any_ip"
            :required="!formData.allow_any_ip"
            class="input font-mono text-sm disabled:cursor-not-allowed disabled:opacity-55"
            :class="{ 'border-red-500 dark:border-red-500': ipWhitelistError && !formData.allow_any_ip }"
            :placeholder="t('keys.ipWhitelistPlaceholder')"
            @input="ipWhitelistError = ''"
          />
          <p v-if="ipWhitelistError && !formData.allow_any_ip" role="alert" data-testid="key-ip-whitelist-error" class="text-xs font-medium text-red-600 dark:text-red-400">
            {{ ipWhitelistError }}
          </p>
          <p v-else class="input-hint mb-0">{{ t('keys.ipWhitelistHint') }}</p>

          <label class="flex cursor-pointer items-start gap-2 pt-1 text-xs text-gray-700 dark:text-gray-300">
            <input
              v-model="formData.allow_any_ip"
              type="checkbox"
              data-testid="key-form-allow-any-ip"
              class="mt-0.5 h-4 w-4 rounded border-gray-300 text-amber-600 focus:ring-amber-500 dark:border-dark-500"
              @change="ipWhitelistError = ''"
            />
            <span class="leading-relaxed">{{ t('keys.ipWhitelistSkipConfirm') }}</span>
          </label>

          <div
            v-if="formData.allow_any_ip"
            role="alert"
            data-testid="key-ip-risk-warning"
            class="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/45 dark:bg-amber-500/15 dark:text-amber-200"
          >
            <AlertTriangle :size="15" class="mt-0.5 flex-none text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div class="space-y-0.5">
              <div class="font-semibold">{{ t('keys.ipWhitelistRiskTitle') }}</div>
              <p class="leading-relaxed opacity-90">{{ t('keys.ipWhitelistRiskDesc') }}</p>
            </div>
          </div>
        </div>

        <!-- Custom Key Section (only for create) -->
        <div v-if="!showEditModal" class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.customKeyLabel') }}</label>
            <button
              type="button"
              @click="formData.use_custom_key = !formData.use_custom_key"
              :class="[
                'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                formData.use_custom_key ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dark-600'
              ]"
            >
              <span
                :class="[
                  'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                  formData.use_custom_key ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>
          <div v-if="formData.use_custom_key">
            <input
              id="key-form-custom-key"
              v-model="formData.custom_key"
              type="text"
              class="input font-mono"
              :placeholder="t('keys.customKeyPlaceholder')"
              :class="{ 'border-red-500 dark:border-red-500': customKeyError }"
            />
            <p v-if="customKeyError" class="mt-1 text-sm text-red-500">{{ customKeyError }}</p>
            <p v-else class="input-hint">{{ t('keys.customKeyHint') }}</p>
          </div>
        </div>

        <div v-if="showEditModal">
          <label class="input-label">{{ t('keys.statusLabel') }}</label>
          <Select
            v-model="formData.status"
            :options="statusOptions"
            :placeholder="t('keys.selectStatus')"
          />
        </div>
        </div>

        <div v-show="keyFormTab === 'limits'" class="space-y-5">
        <!-- IP Blacklist Section (optional; IP Whitelist is now prominent on the primary tab) -->
        <div class="space-y-3">
          <div>
            <label for="key-form-ip-blacklist" class="input-label">{{ t('keys.ipBlacklist') }}</label>
            <textarea
              id="key-form-ip-blacklist"
              v-model="formData.ip_blacklist"
              rows="3"
              class="input font-mono text-sm"
              :placeholder="t('keys.ipBlacklistPlaceholder')"
            />
            <p class="input-hint">{{ t('keys.ipBlacklistHint') }}</p>
          </div>
        </div>

        <!-- Quota Limit Section -->
        <div class="space-y-3">
          <label class="input-label">{{ t('keys.quotaLimit') }}</label>
          <!-- Switch commented out - always show input, 0 = unlimited
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.quotaLimit') }}</label>
            <button
              type="button"
              @click="formData.enable_quota = !formData.enable_quota"
              :class="[
                'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                formData.enable_quota ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dark-600'
              ]"
            >
              <span
                :class="[
                  'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                  formData.enable_quota ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>
          -->

          <div class="space-y-4">
            <div>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input
                  v-model.number="formData.quota"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="t('keys.quotaAmountPlaceholder')"
                />
              </div>
              <p class="input-hint">{{ t('keys.quotaAmountHint') }}</p>
            </div>

            <!-- Quota used display (only in edit mode) -->
            <div v-if="showEditModal && selectedKey && selectedKey.quota > 0">
              <label class="input-label">{{ t('keys.quotaUsed') }}</label>
              <div class="flex items-center gap-2">
                <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700">
                  <span class="font-medium text-gray-900 dark:text-white">
                    ${{ selectedKey.quota_used?.toFixed(4) || '0.0000' }}
                  </span>
                  <span class="mx-2 text-gray-400">/</span>
                  <span class="text-gray-500 dark:text-gray-400">
                    ${{ selectedKey.quota?.toFixed(2) || '0.00' }}
                  </span>
                </div>
                <button
                  type="button"
                  @click="confirmResetQuota"
                  class="btn btn-secondary text-sm"
                  :title="t('keys.resetQuotaUsed')"
                >
                  {{ t('keys.reset') }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Max Concurrency Section -->
        <div>
          <label class="input-label">
            {{ isZh ? '单 Key 并发上限（0 = 不限制）' : 'Per-Key Max Concurrency (0 = unlimited)' }}
          </label>
          <input
            v-model.number="formData.max_concurrency"
            type="number"
            min="0"
            max="10000"
            step="1"
            class="input"
            :placeholder="isZh ? '0' : '0 (unlimited)'"
          />
        </div>

        <!-- Explicit Sticky Routing Mode Section -->
        <div>
          <label class="input-label">{{ t('keys.stickyMode.title') }}</label>
          <div class="grid grid-cols-3 gap-2" role="radiogroup" :aria-label="t('keys.stickyMode.title')">
            <button
              v-for="mode in (['session', 'turn', 'off'] as const)"
              :key="mode"
              type="button"
              :data-testid="'key-sticky-mode-' + mode"
              @click="formData.sticky_mode = mode"
              :class="[
                'rounded-lg border px-2.5 py-2 text-left transition-colors',
                formData.sticky_mode === mode
                  ? 'border-primary-500 bg-primary-50/70 text-primary-700 dark:bg-primary-900/25 dark:text-primary-300'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 dark:border-dark-600 dark:bg-dark-800 dark:text-gray-300'
              ]"
            >
              <div class="text-xs font-semibold">{{ t(`keys.stickyMode.${mode}`) }}</div>
              <div class="mt-0.5 text-[11px] opacity-75">{{ t(`keys.stickyMode.${mode}Desc`) }}</div>
            </button>
          </div>
        </div>

        <!-- Rate Limit Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.rateLimitSection') }}</label>
            <button
              type="button"
              @click="formData.enable_rate_limit = !formData.enable_rate_limit"
              :class="[
                'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                formData.enable_rate_limit ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dark-600'
              ]"
            >
              <span
                :class="[
                  'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                  formData.enable_rate_limit ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>

          <div v-if="formData.enable_rate_limit" class="space-y-4 pt-2">
            <p class="input-hint -mt-2">{{ t('keys.rateLimitHint') }}</p>
            <!-- 5-Hour Limit -->
            <div>
              <label class="input-label">{{ t('keys.rateLimit5h') }}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input
                  v-model.number="formData.rate_limit_5h"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="'0'"
                />
              </div>
              <!-- Usage info (edit mode only) -->
              <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_5h > 0" class="mt-2">
                <div class="flex items-center gap-2">
                  <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                    <span :class="[
                      'font-medium',
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h ? 'text-red-500' :
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h * 0.8 ? 'text-yellow-500' :
                      'text-gray-900 dark:text-white'
                    ]">
                      ${{ selectedKey.usage_5h?.toFixed(4) || '0.0000' }}
                    </span>
                    <span class="mx-2 text-gray-400">/</span>
                    <span class="text-gray-500 dark:text-gray-400">
                      ${{ selectedKey.rate_limit_5h?.toFixed(2) || '0.00' }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h ? 'bg-red-500' :
                      selectedKey.usage_5h >= selectedKey.rate_limit_5h * 0.8 ? 'bg-yellow-500' :
                      'bg-green-500'
                    ]"
                    :style="{ width: Math.min((selectedKey.usage_5h / selectedKey.rate_limit_5h) * 100, 100) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- Daily Limit -->
            <div>
              <label class="input-label">{{ t('keys.rateLimit1d') }}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input
                  v-model.number="formData.rate_limit_1d"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="'0'"
                />
              </div>
              <!-- Usage info (edit mode only) -->
              <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_1d > 0" class="mt-2">
                <div class="flex items-center gap-2">
                  <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                    <span :class="[
                      'font-medium',
                      selectedKey.usage_1d >= selectedKey.rate_limit_1d ? 'text-red-500' :
                      selectedKey.usage_1d >= selectedKey.rate_limit_1d * 0.8 ? 'text-yellow-500' :
                      'text-gray-900 dark:text-white'
                    ]">
                      ${{ selectedKey.usage_1d?.toFixed(4) || '0.0000' }}
                    </span>
                    <span class="mx-2 text-gray-400">/</span>
                    <span class="text-gray-500 dark:text-gray-400">
                      ${{ selectedKey.rate_limit_1d?.toFixed(2) || '0.00' }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      selectedKey.usage_1d >= selectedKey.rate_limit_1d ? 'bg-red-500' :
                      selectedKey.usage_1d >= selectedKey.rate_limit_1d * 0.8 ? 'bg-yellow-500' :
                      'bg-green-500'
                    ]"
                    :style="{ width: Math.min((selectedKey.usage_1d / selectedKey.rate_limit_1d) * 100, 100) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- 7-Day Limit -->
            <div>
              <label class="input-label">{{ t('keys.rateLimit7d') }}</label>
              <div class="relative">
                <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                <input
                  v-model.number="formData.rate_limit_7d"
                  type="number"
                  step="0.01"
                  min="0"
                  class="input pl-7"
                  :placeholder="'0'"
                />
              </div>
              <!-- Usage info (edit mode only) -->
              <div v-if="showEditModal && selectedKey && selectedKey.rate_limit_7d > 0" class="mt-2">
                <div class="flex items-center gap-2">
                  <div class="flex-1 rounded-lg bg-gray-100 px-3 py-2 dark:bg-dark-700 text-sm">
                    <span :class="[
                      'font-medium',
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d ? 'text-red-500' :
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d * 0.8 ? 'text-yellow-500' :
                      'text-gray-900 dark:text-white'
                    ]">
                      ${{ selectedKey.usage_7d?.toFixed(4) || '0.0000' }}
                    </span>
                    <span class="mx-2 text-gray-400">/</span>
                    <span class="text-gray-500 dark:text-gray-400">
                      ${{ selectedKey.rate_limit_7d?.toFixed(2) || '0.00' }}
                    </span>
                  </div>
                </div>
                <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-600">
                  <div
                    :class="[
                      'h-full rounded-full transition-[width] duration-200',
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d ? 'bg-red-500' :
                      selectedKey.usage_7d >= selectedKey.rate_limit_7d * 0.8 ? 'bg-yellow-500' :
                      'bg-green-500'
                    ]"
                    :style="{ width: Math.min((selectedKey.usage_7d / selectedKey.rate_limit_7d) * 100, 100) + '%' }"
                  />
                </div>
              </div>
            </div>

            <!-- Reset Rate Limit button (edit mode only) -->
            <div v-if="showEditModal && selectedKey && (selectedKey.rate_limit_5h > 0 || selectedKey.rate_limit_1d > 0 || selectedKey.rate_limit_7d > 0)">
              <button
                type="button"
                @click="confirmResetRateLimit"
                class="btn btn-secondary text-sm"
              >
                {{ t('keys.resetRateLimitUsage') }}
              </button>
            </div>
          </div>
        </div>

        <!-- Expiration Section -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <label class="input-label mb-0">{{ t('keys.expiration') }}</label>
            <button
              type="button"
              @click="formData.enable_expiration = !formData.enable_expiration"
              :class="[
                'relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none',
                formData.enable_expiration ? 'bg-primary-600' : 'bg-gray-200 dark:bg-dark-600'
              ]"
            >
              <span
                :class="[
                  'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out',
                  formData.enable_expiration ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>

          <div v-if="formData.enable_expiration" class="space-y-4 pt-2">
            <!-- Quick select buttons (for both create and edit mode) -->
            <div class="flex flex-wrap gap-2">
              <button
                v-for="days in ['7', '30', '90']"
                :key="days"
                type="button"
                @click="setExpirationDays(parseInt(days))"
                :class="[
                  'rounded-lg px-3 py-1.5 text-sm transition-colors',
                  formData.expiration_preset === days
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-400 dark:hover:bg-dark-600'
                ]"
              >
                {{ showEditModal ? t('keys.extendDays', { days }) : t('keys.expiresInDays', { days }) }}
              </button>
              <button
                type="button"
                @click="formData.expiration_preset = 'custom'"
                :class="[
                  'rounded-lg px-3 py-1.5 text-sm transition-colors',
                  formData.expiration_preset === 'custom'
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-400'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-400 dark:hover:bg-dark-600'
                ]"
              >
                {{ t('keys.customDate') }}
              </button>
            </div>

            <!-- Date picker (always show for precise adjustment) -->
            <div>
              <label class="input-label">{{ t('keys.expirationDate') }}</label>
              <input
                v-model="formData.expiration_date"
                type="datetime-local"
                class="input"
              />
              <p class="input-hint">{{ t('keys.expirationDateHint') }}</p>
            </div>

            <!-- Current expiration display (only in edit mode) -->
            <div v-if="showEditModal && selectedKey?.expires_at" class="text-sm">
              <span class="text-gray-500 dark:text-gray-400">{{ t('keys.currentExpiration') }}: </span>
              <span class="font-medium text-gray-900 dark:text-white">
                {{ formatDateTime(selectedKey.expires_at) }}
              </span>
            </div>
          </div>
        </div>
        </div>
      </form>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button @click="closeModals" type="button" class="btn btn-secondary">
            {{ t('common.cancel') }}
          </button>
          <button
            form="key-form"
            type="submit"
            :disabled="submitting"
            class="btn btn-primary"
            data-tour="key-form-submit"
          >
            <svg
              v-if="submitting"
              class="-ml-1 mr-2 h-4 w-4 animate-spin"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                class="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                stroke-width="4"
              ></circle>
              <path
                class="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              ></path>
            </svg>
            {{
              submitting
                ? t('keys.saving')
                : showEditModal
                  ? t('common.update')
                  : t('common.create')
            }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <BulkEditKeysModal
      :show="showBulkEditModal"
      :selected-keys="selectedApiKeys"
      :groups="groups"
      @close="showBulkEditModal = false"
      @updated="handleBulkUpdated"
    />

    <!-- Use Key Modal -->
    <UseKeyModal
      :show="showUseKeyModal"
      :api-key="selectedKey?.key || ''"
      :base-url="publicSettings?.api_base_url || ''"
      :platform="selectedKey?.group?.platform || null"
      :claude-code-only="selectedKey?.group?.claude_code_only || false"
      :allow-messages-dispatch="selectedKey?.group?.allow_messages_dispatch || false"
      :can-bind-group="Boolean(selectedKey)"
      :show-launchers="false"
      :is-subsite="Boolean(publicSettings?.is_subsite)"
      :hide-ccs-import="Boolean(publicSettings?.hide_ccs_import_button)"
      @close="closeUseKeyModal"
      @bind-group="handleBindGroupFromUseModal"
      @launch-assistant="selectedKey && connectToOhlaoAssistant(selectedKey)"
      @launch-magpie="selectedKey && importToMagpie(selectedKey)"
      @launch-ccswitch="selectedKey && importToCcswitch(selectedKey)"
    />

    <!-- CC Switch import options -->
    <BaseDialog
      :show="pendingCcsRow !== null"
      :title="t(selectingCodexTransport ? 'keys.ccsClientSelect.transportTitle' : 'keys.ccsClientSelect.title')"
      width="narrow"
      @close="closeCcsClientSelect"
    >
      <div class="space-y-4">
        <p v-if="!selectingCodexTransport" class="text-sm text-gray-600 dark:text-gray-400">
          {{ t('keys.ccsClientSelect.description') }}
        </p>
        <div class="grid grid-cols-2 gap-3">
          <button
            v-for="option in ccsClientOptions"
            :key="option.clientType"
            type="button"
            @click="handleCcsClientSelect(option.clientType)"
            class="flex flex-col items-center gap-2 p-4 rounded-xl border-2 border-gray-200 dark:border-dark-600 hover:border-primary-500 dark:hover:border-primary-500 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors"
          >
            <Icon :name="option.icon" size="xl" class="text-gray-600 dark:text-gray-400" />
            <span class="font-medium text-gray-900 dark:text-white">{{
              t(`keys.ccsClientSelect.${option.label}`)
            }}</span>
            <span class="text-xs text-gray-500 dark:text-gray-400">{{
              t(`keys.ccsClientSelect.${option.label}Desc`)
            }}</span>
          </button>
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end">
          <button @click="closeCcsClientSelect" class="btn btn-secondary">
            {{ t('common.cancel') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Delete API Key Confirmation Dialog -->
    <ConfirmDialog
      :show="deletingKey !== null"
      :title="t('keys.deleteKey')"
      :message="t('keys.deleteConfirmMessage', { name: deletingKey?.name || '' })"
      :confirm-text="t('common.delete')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="handleDelete"
      @cancel="deletingKey = null"
    />

    <!-- Reset Quota Used Confirmation Dialog -->
    <ConfirmDialog
      :show="showResetQuotaDialog"
      :title="t('keys.resetQuotaTitle')"
      :message="t('keys.resetQuotaConfirmMessage', { name: selectedKey?.name || '', used: (selectedKey?.quota_used ?? 0).toFixed(4) })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetQuotaUsed"
      @cancel="showResetQuotaDialog = false"
    />

    <!-- Reset Rate Limit Usage Confirmation Dialog -->
    <ConfirmDialog
      :show="resetRateLimitTarget !== null"
      :title="t('keys.resetRateLimitTitle')"
      :message="t('keys.resetRateLimitConfirmMessage', { name: resetRateLimitTarget?.name || '' })"
      :confirm-text="t('keys.reset')"
      :cancel-text="t('common.cancel')"
      :danger="true"
      @confirm="resetRateLimitUsage"
      @cancel="resetRateLimitTarget = null"
    />

  </AppLayout>
</template>

<script setup lang="ts">
	import { ref, reactive, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
	import { useRoute, useRouter } from 'vue-router'
	import { useI18n } from 'vue-i18n'
	import { useAppStore } from '@/stores/app'
	import { useOnboardingStore } from '@/stores/onboarding'
	import { useClipboard } from '@/composables/useClipboard'
import { useKeyList } from '@/components/keys/useKeyList'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
import { keysAPI, authAPI, userGroupsAPI } from '@/api'
import AppLayout from '@/components/layout/AppLayout.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import PearlKeysLayout from '@/ui/pearl/components/keys/PearlKeysLayout.vue'
import PearlGroupBadge from '@/ui/pearl/components/keys/PearlGroupBadge.vue'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import KeyGroupMenu from '@/ui/pearl/components/keys/KeyGroupMenu.vue'
import KeyGroupFallback from '@/ui/pearl/components/keys/KeyGroupFallback.vue'
import { AlertTriangle, BookOpen, ChevronDown, Layers, MoreHorizontal, Sparkles } from '@lucide/vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import { getMyIPWhitelist } from '@/api/user/ipWhitelist'
import { findInvalidIPPatterns, isValidIPPattern, parseIPList } from '@/utils/ipPattern'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { ACTIVITY_PLATFORM_KEY, DOMESTIC_PLATFORM_KEY, availablePlatforms, canSelectGroup, canUseAsFallbackGroup, groupsForPlatform, resolvePlatformCategory, type KeyGroupOption as GroupOption } from '@/ui/pearl/components/keys/groupOptions'
import { platformMeta } from '@/ui/pearl/lib/platforms'
import BulkEditKeysModal from '@/components/keys/BulkEditKeysModal.vue'
	import DataTable from '@/components/common/DataTable.vue'
	import Pagination from '@/components/common/Pagination.vue'
	import BaseDialog from '@/components/common/BaseDialog.vue'
	import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
	import EmptyState from '@/components/common/EmptyState.vue'
	import Select from '@/components/common/Select.vue'
	import SearchInput from '@/components/common/SearchInput.vue'
	import Icon from '@/components/icons/Icon.vue'
	import UseKeyModal from '@/components/keys/UseKeyModal.vue'
	import EndpointPopover from '@/components/keys/EndpointPopover.vue'
	import GroupOptionItem from '@/components/common/GroupOptionItem.vue'
	import type { ApiKey, CreateApiKeyRequest, Group, PublicSettings, UpdateApiKeyRequest } from '@/types'
import type { Column } from '@/components/common/types'
import { formatDateTime } from '@/utils/format'
import { maskApiKey } from '@/utils/maskApiKey'
import { useMediaQuery } from '@vueuse/core'
import KeyInspector from '@/components/user/KeyInspector.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import {
  CC_SWITCH_USAGE_SCRIPT,
  buildCcSwitchImportDeeplink,
  type CcSwitchClientType
} from '@/utils/ccswitchImport'
import {
  buildMagpieImportDeeplink,
  buildOhlaoConnectDeeplink
} from '@/utils/clientConnectImport'

// Helper to format date for datetime-local input
const formatDateTimeLocal = (isoDate: string): string => {
  const date = new Date(isoDate)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const appStore = useAppStore()
const route = useRoute()
const router = useRouter()
const openActionMenuKeyId = ref<number | null>(null)
const openActionMenuAnchor = ref<HTMLElement | null>(null)
const pendingCreateGroupId = ref<number | null>(null)
const currentClientIp = ref('')
const ipWhitelistError = ref('')
const quickWhitelistingKeyId = ref<number | null>(null)

function toggleRowActionMenu(keyId: number, event?: MouseEvent) {
  if (openActionMenuKeyId.value === keyId) {
    closeRowActionMenu()
    return
  }
  openActionMenuKeyId.value = keyId
  openActionMenuAnchor.value = (event?.currentTarget as HTMLElement | null) ?? null
}
function closeRowActionMenu() {
  openActionMenuKeyId.value = null
  openActionMenuAnchor.value = null
}
async function loadCurrentClientIp() {
  if (currentClientIp.value || typeof window === 'undefined') return
  try {
    if (!localStorage.getItem('auth_token')) return
  } catch {
    return
  }
  try {
    const overview = await getMyIPWhitelist()
    const ip = (overview?.current_client_ip || '').trim()
    if (ip) currentClientIp.value = ip
  } catch {
    // Optional helper — silently ignore if unavailable
  }
}
function appendCurrentClientIp() {
  const ip = currentClientIp.value.trim()
  if (!ip) return
  const existing = parseIPList(formData.value.ip_whitelist)
  if (!existing.includes(ip)) {
    formData.value.ip_whitelist = [...existing, ip].join('\n')
  }
  formData.value.allow_any_ip = false
  ipWhitelistError.value = ''
}
function openKeyUsage(key: ApiKey) {
  const target = { path: '/usage', query: { api_key_id: String(key.id) } }
  if (router?.push) {
    void router.push(target)
  } else if (typeof window !== 'undefined') {
    window.location.assign(`/usage?api_key_id=${encodeURIComponent(String(key.id))}`)
  }
}
const desktopWorkspace = useMediaQuery('(min-width: 1024px)')
const inlineDetails = computed(() => !desktopWorkspace.value)
const { apiKeys, selectedIds, inspectedKeyId, handleSelectionChange, filterSearch, filterGroupId,
  filterStatus, hasFilters, onFilterChange, onGroupFilterChange, onStatusFilterChange, handlePageChange,
  handlePageSizeChange, handleSort, loadApiKeys, loading, listReady, loadError, pagination,
  usageStats, usageLoading, usageFailed, retryUsage } = useKeyList()
const inspectedKey = computed(() => apiKeys.value.find(key => key.id === inspectedKeyId.value))

function inspectKey(id: number) { inspectedKeyId.value = inspectedKeyId.value === id ? null : id }
function handleEmptyAction() {
  if (loadError.value) { void loadApiKeys(); return }
  if (hasFilters.value) {
    filterSearch.value = ''; filterStatus.value = ''; filterGroupId.value = ''
    onFilterChange()
    return
  }
  showCreateModal.value = true
}
const onboardingStore = useOnboardingStore()
const { copyToClipboard: clipboardCopy } = useClipboard()

const hasAnyKeyLimit = (row: ApiKey): boolean =>
  row.quota > 0 || row.rate_limit_5h > 0 || row.rate_limit_1d > 0 || row.rate_limit_7d > 0

const limitToneClass = (used: number | undefined, limit: number | undefined): string => {
  if (!limit || limit <= 0) return ''
  const current = used ?? 0
  if (current >= limit) return 'key-limit-chip--danger'
  if (current >= limit * 0.8) return 'key-limit-chip--warn'
  return ''
}

const concurrencyBadgeClass = (current: number | undefined, max: number | undefined): string => {
  const active = current ?? 0
  if (max && max > 0 && active >= max) {
    return 'bg-red-50 text-red-700 ring-1 ring-red-200 dark:bg-red-900/25 dark:text-red-300 dark:ring-red-800'
  }
  if (active > 0) {
    return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-900/25 dark:text-emerald-300 dark:ring-emerald-800'
  }
  return 'bg-gray-100 text-gray-600 dark:bg-dark-700 dark:text-dark-300'
}

const allColumns = computed<Column[]>(() => [
  { key: 'name', label: t('common.name'), sortable: true },
  { key: 'id', label: t('keys.id'), sortable: true },
  { key: 'key', label: t('keys.apiKey'), sortable: false },
  { key: 'current_concurrency', label: t('keys.concurrencyAndQuota'), sortable: true },
  { key: 'group', label: t('keys.group'), sortable: false },
  { key: 'last_used_at', label: t('keys.lastUsedAt'), sortable: true },
  { key: 'usage', label: t('keys.usage'), sortable: false },
  { key: 'rate_limit', label: t('keys.rateLimitColumn'), sortable: false },
  { key: 'expires_at', label: t('keys.expiresAt'), sortable: true },
  { key: 'status', label: t('common.status'), sortable: true },
  { key: 'last_used_ip', label: t('keys.lastUsedIP'), sortable: false },
  { key: 'created_at', label: t('keys.created'), sortable: true },
  { key: 'actions', label: t('common.actions'), sortable: false }
])

const ALWAYS_VISIBLE_COLUMNS = new Set(['name', 'actions'])
const DEFAULT_HIDDEN_COLUMNS = ['id', 'rate_limit', 'last_used_ip']
const WORKSPACE_HIDDEN_COLUMNS = new Set([...DEFAULT_HIDDEN_COLUMNS, 'key', 'expires_at', 'created_at'])
const HIDDEN_COLUMNS_KEY = 'api-key-hidden-columns'
const COLUMN_SETTINGS_VERSION_KEY = 'api-key-column-settings-version'
const COLUMN_SETTINGS_VERSION = 5
const VERSION_NEW_HIDDEN_COLUMNS: Record<number, string[]> = {
  2: ['last_used_ip'],
  3: ['id']
}
const VERSION_NEW_VISIBLE_COLUMNS: Record<number, string[]> = {
  4: ['current_concurrency'],
  5: ['last_used_at']
}

const serverTzLabel = computed(() =>
  serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset)
)

function selectedOptionPeakSummary(option: GroupOption): string {
  if (!option.peakRateEnabled || !option.peakStart || !option.peakEnd) return ''
  const win = formatPeakRateWindow(
    {
      peak_rate_enabled: option.peakRateEnabled,
      peak_start: option.peakStart,
      peak_end: option.peakEnd,
      peak_rate_multiplier: option.peakRateMultiplier,
    },
    serverTzLabel.value
  )
  return win ? t('keys.peakRateTag', { window: win }) : ''
}

function selectedOptionMediaSummary(option: GroupOption): string {
  const parts: string[] = []
  if (option.imageRateIndependent && (option.imageRateMultiplier ?? 0) > 0) {
    parts.push(isZh.value ? `生图 ${option.imageRateMultiplier}×` : `Image ${option.imageRateMultiplier}×`)
  }
  if (option.videoRateIndependent && (option.videoRateMultiplier ?? 0) > 0) {
    parts.push(isZh.value ? `视频 ${option.videoRateMultiplier}×` : `Video ${option.videoRateMultiplier}×`)
  }
  return parts.join(' · ')
}

function rowPeakRateLabel(row: ApiKey): string {
  const g = row.group
  if (!g?.peak_rate_enabled || !g.peak_start || !g.peak_end) return ''
  const win = formatPeakRateWindow(g, serverTzLabel.value)
  return win ? t('keys.peakRateTag', { window: win }) : ''
}

function rowStickyLabel(row: ApiKey): string {
  if (row.sticky_mode === 'turn') return t('keys.stickyTurnShort')
  if (row.sticky_mode === 'off') return t('keys.stickyOffShort')
  return ''
}

function rowExpiryMeta(row: ApiKey): { label: string; toneClass: string } | null {
  if (!row.expires_at || isColumnVisible('expires_at')) return null
  const diffMs = new Date(row.expires_at).getTime() - now.value.getTime()
  if (!Number.isFinite(diffMs)) return null
  if (diffMs <= 0) {
    return { label: t('keys.expiredShort'), toneClass: 'key-meta-chip--danger' }
  }
  const days = Math.ceil(diffMs / 86400000)
  if (days <= 1) {
    return { label: t('keys.expiresToday'), toneClass: 'key-meta-chip--warn' }
  }
  return {
    label: t('keys.expiresInDaysShort', { days }),
    toneClass: days <= 7 ? 'key-meta-chip--warn' : '',
  }
}

function hasRowGroupMeta(row: ApiKey): boolean {
  return Boolean(
    row.group_fallback_enabled ||
    rowPeakRateLabel(row) ||
    rowStickyLabel(row) ||
    rowExpiryMeta(row)
  )
}

function formatRelativeActivityTime(isoDate: string): string {
  const ts = new Date(isoDate).getTime()
  if (!Number.isFinite(ts)) return formatDateTime(isoDate)
  const diffSec = Math.max(0, Math.floor((now.value.getTime() - ts) / 1000))
  if (diffSec < 60) return t('keys.justNow')
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return t('keys.minutesAgo', { n: diffMin })
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return t('keys.hoursAgo', { n: diffHours })
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 30) return t('keys.daysAgo', { n: diffDays })
  return formatDateTime(isoDate)
}

function canQuickWhitelistIp(row: ApiKey): boolean {
  const ip = row.last_used_ip?.trim()
  if (!ip || !isValidIPPattern(ip)) return false
  return !(row.ip_whitelist || []).includes(ip)
}

async function quickWhitelistLastIp(row: ApiKey) {
  const ip = row.last_used_ip?.trim()
  if (!ip || !isValidIPPattern(ip) || quickWhitelistingKeyId.value !== null) return
  const prevWhitelist = [...(row.ip_whitelist || [])]
  if (prevWhitelist.includes(ip)) return
  const nextWhitelist = [...prevWhitelist, ip]
  const idx = apiKeys.value.findIndex((item) => item.id === row.id)
  quickWhitelistingKeyId.value = row.id
  if (idx >= 0) {
    apiKeys.value[idx] = { ...apiKeys.value[idx], ip_whitelist: nextWhitelist }
  }
  try {
    const updated = await keysAPI.update(row.id, { ip_whitelist: nextWhitelist })
    const latestIdx = apiKeys.value.findIndex((item) => item.id === row.id)
    if (latestIdx >= 0) {
      apiKeys.value[latestIdx] = updated ?? { ...apiKeys.value[latestIdx], ip_whitelist: nextWhitelist }
    }
    appStore.showSuccess(t('keys.quickWhitelistSuccess', { ip }))
  } catch {
    if (idx >= 0) {
      apiKeys.value[idx] = { ...apiKeys.value[idx], ip_whitelist: prevWhitelist }
    }
    appStore.showError(t('keys.quickWhitelistFailed'))
  } finally {
    quickWhitelistingKeyId.value = null
  }
}

const toggleableColumns = computed(() =>
  allColumns.value.filter((col) => !ALWAYS_VISIBLE_COLUMNS.has(col.key))
)

const hiddenColumns = reactive<Set<string>>(new Set())
const hasColumnPreferences = ref(false)
const effectiveHiddenColumns = computed(() => !hasColumnPreferences.value
  ? WORKSPACE_HIDDEN_COLUMNS : hiddenColumns)

const saveColumnsToStorage = () => {
  try {
    localStorage.setItem(HIDDEN_COLUMNS_KEY, JSON.stringify([...hiddenColumns]))
    localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
  } catch (error) {
    console.error('Failed to save API key table columns:', error)
  }
}

const loadSavedColumns = () => {
  hiddenColumns.clear()
  try {
    const saved = localStorage.getItem(HIDDEN_COLUMNS_KEY)
    if (saved) {
      const parsed = JSON.parse(saved) as string[]
      hasColumnPreferences.value = true
      const validColumnKeys = new Set(allColumns.value.map((col) => col.key))
      parsed
        .filter((key) =>
          typeof key === 'string' &&
          validColumnKeys.has(key) &&
          !ALWAYS_VISIBLE_COLUMNS.has(key)
        )
        .forEach((key) => hiddenColumns.add(key))
      const storedVersion = Number(localStorage.getItem(COLUMN_SETTINGS_VERSION_KEY) ?? '1')
      if (storedVersion < COLUMN_SETTINGS_VERSION) {
        for (let v = storedVersion + 1; v <= COLUMN_SETTINGS_VERSION; v++) {
          for (const key of VERSION_NEW_HIDDEN_COLUMNS[v] ?? []) {
            if (validColumnKeys.has(key) && !ALWAYS_VISIBLE_COLUMNS.has(key)) {
              hiddenColumns.add(key)
            }
          }
          for (const key of VERSION_NEW_VISIBLE_COLUMNS[v] ?? []) {
            hiddenColumns.delete(key)
          }
        }
        saveColumnsToStorage()
      } else {
        localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
      }
    } else {
      DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
      localStorage.setItem(COLUMN_SETTINGS_VERSION_KEY, String(COLUMN_SETTINGS_VERSION))
    }
  } catch (error) {
    console.error('Failed to load API key table columns:', error)
    DEFAULT_HIDDEN_COLUMNS.forEach((key) => hiddenColumns.add(key))
  }
}

const toggleColumn = (key: string) => {
  if (ALWAYS_VISIBLE_COLUMNS.has(key)) return
  if (!hasColumnPreferences.value) {
    const defaults = [...effectiveHiddenColumns.value]
    hiddenColumns.clear()
    defaults.forEach(column => hiddenColumns.add(column))
    hasColumnPreferences.value = true
  }
  if (hiddenColumns.has(key)) {
    hiddenColumns.delete(key)
  } else {
    hiddenColumns.add(key)
  }
  saveColumnsToStorage()
}

const isColumnVisible = (key: string) => !effectiveHiddenColumns.value.has(key)

const columns = computed<Column[]>(() =>
  allColumns.value.filter((col) => ALWAYS_VISIBLE_COLUMNS.has(col.key) || !effectiveHiddenColumns.value.has(col.key))
)

const showBulkEditModal = ref(false)
const selectedApiKeys = computed(() => apiKeys.value.filter((key) => selectedIds.value.includes(key.id)))

const handleBulkUpdated = (succeededIds: number[]) => {
  const succeeded = new Set(succeededIds)
  selectedIds.value = selectedIds.value.filter((id) => !succeeded.has(id))
  loadApiKeys()
}

const groups = ref<Group[]>([])
const groupsLoading = ref(false)
const groupsError = ref('')
const submitting = ref(false)
const now = ref(new Date())
let resetTimer: ReturnType<typeof setInterval> | null = null
const userGroupRates = ref<Record<number, number>>({})

const showCreateModal = ref(false)
const showEditModal = ref(false)
const keyFormTab = ref<'basic' | 'limits'>('basic')
const activeKeyLimitPolicyCount = computed(() => {
  let n = 0
  if (parseIPList(formData.value.ip_blacklist).length > 0) n++
  if (formData.value.quota && formData.value.quota > 0) n++
  if (formData.value.max_concurrency && formData.value.max_concurrency > 0) n++
  if (formData.value.enable_rate_limit) n++
  if (formData.value.enable_expiration) n++
  return n
})
const showUseKeyModal = ref(false)
const showColumnDropdown = ref(false)
const pendingCcsRow = ref<ApiKey | null>(null)
const selectingCodexTransport = computed(() => pendingCcsRow.value?.group?.platform === 'openai')
const ccsClientOptions = computed(() => {
  if (selectingCodexTransport.value) {
    return [
      { clientType: 'codex-http', icon: 'terminal', label: 'codexHttp' },
      { clientType: 'codex-websocket', icon: 'terminal', label: 'codexWebSocket' }
    ] as const
  }
  if (pendingCcsRow.value?.group?.platform === 'composite') {
    // Composite Responses WebSocket only reaches OpenAI/Grok targets, so Codex
    // is imported over HTTP (same as the composite Codex config in UseKeyModal).
    return [
      { clientType: 'claude', icon: 'terminal', label: 'claudeCode' },
      { clientType: 'codex-http', icon: 'terminal', label: 'codexHttp' },
      { clientType: 'gemini', icon: 'sparkles', label: 'geminiCli' }
    ] as const
  }
  return [
    { clientType: 'claude', icon: 'terminal', label: 'claudeCode' },
    { clientType: 'gemini', icon: 'sparkles', label: 'geminiCli' }
  ] as const
})
const selectedKey = ref<ApiKey | null>(null)
const deletingKey = ref<ApiKey | null>(null)
const showResetQuotaDialog = ref(false)
const resetRateLimitTarget = ref<ApiKey | null>(null)
const copiedKeyId = ref<number | null>(null)
const groupSelectorKeyId = ref<number | null>(null)
const updatingGroupKeyId = ref<number | null>(null)
const groupMenuError = ref('')
const fallbackError = ref('')
const formSaveError = ref('')
const fallbackChangeNotice = ref('')
const higherRateFallbackConfirmed = ref(false)
const publicSettings = ref<PublicSettings | null>(null)
const columnDropdownRef = ref<HTMLElement | null>(null)

const formData = ref({
  name: '',
  group_id: null as number | null,
  group_fallback_enabled: false,
  fallback_group_ids: [] as number[],
  status: 'active' as 'active' | 'inactive',
  use_custom_key: false,
  custom_key: '',
  allow_any_ip: false,
  ip_whitelist: '',
  ip_blacklist: '',
  // Quota settings (empty = unlimited)
  enable_quota: false,
  quota: null as number | null,
  max_concurrency: null as number | null,
  sticky_mode: 'session' as 'session' | 'turn' | 'off',
  // Rate limit settings
  enable_rate_limit: false,
  rate_limit_5h: null as number | null,
  rate_limit_1d: null as number | null,
  rate_limit_7d: null as number | null,
  enable_expiration: false,
  expiration_preset: '30' as '7' | '30' | '90' | 'custom',
  expiration_date: ''
})

// 自定义Key验证
const customKeyError = computed(() => {
  if (!formData.value.use_custom_key || !formData.value.custom_key) {
    return ''
  }
  const key = formData.value.custom_key
  if (key.length < 16) {
    return t('keys.customKeyTooShort')
  }
  // 检查字符：只允许字母、数字、下划线、连字符
  if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
    return t('keys.customKeyInvalidChars')
  }
  return ''
})

const statusOptions = computed(() => [
  { value: 'active', label: t('common.active') },
  { value: 'inactive', label: t('common.inactive') }
])

const shouldSubmitEditStatus = (key: ApiKey, status: 'active' | 'inactive') => {
  if (key.status === 'quota_exhausted' || key.status === 'expired') {
    return status === 'active'
  }
  return true
}

// Filter dropdown options
const groupFilterOptions = computed(() => [
  { value: '', label: t('keys.allGroups') },
  { value: 0, label: t('keys.noGroup') },
  ...groups.value.map((g) => ({ value: g.id, label: g.name, platform: g.platform }))
])

const statusFilterOptions = computed(() => [
  { value: '', label: t('keys.allStatus') },
  { value: 'active', label: t('keys.status.active') },
  { value: 'inactive', label: t('keys.status.inactive') },
  { value: 'quota_exhausted', label: t('keys.status.quota_exhausted') },
  { value: 'expired', label: t('keys.status.expired') }
])

// Convert groups to Select options format with rate multiplier and subscription type
const groupOptions = computed(() =>
  groups.value.map((group) => ({
    value: group.id,
    label: group.name,
    description: group.description,
    rate: group.rate_multiplier,
    userRate: userGroupRates.value[group.id] ?? null,
    peakRateEnabled: group.peak_rate_enabled,
    peakStart: group.peak_start,
    peakEnd: group.peak_end,
    peakRateMultiplier: group.peak_rate_multiplier,
    imageRateIndependent: Boolean(group.image_rate_independent),
    imageRateMultiplier: group.image_rate_multiplier,
    videoRateIndependent: Boolean(group.video_rate_independent),
    videoRateMultiplier: group.video_rate_multiplier,
    subscriptionType: group.subscription_type,
    platform: group.platform,
    isActivity: Boolean(group.is_activity_group),
    isSelfOperated: Boolean(group.is_self_operated),
    selfOperatedFundingMode: group.self_operated_funding_mode || ''
  }))
)

const selectedPrimaryGroup = computed(() =>
  groupOptions.value.find((g) => g.value === formData.value.group_id) ?? null
)

const createProvider = ref<string | null>(null)
const createProviderOptions = computed(() => availablePlatforms(groupOptions.value))
const formGroupOptions = computed(() => groupsForPlatform(groupOptions.value, createProvider.value))

const sameFallbackIds = (a: number[], b: number[]) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y))

const clearIncompatibleFallbacks = (primaryId: number | null, platform: string | null) => {
  const kept = formData.value.fallback_group_ids.filter(id =>
    primaryId !== null
      ? canUseAsFallbackGroup(groupOptions.value, primaryId, id)
      : canSelectGroup(groupOptions.value, platform, id)
  )
  const removed = formData.value.fallback_group_ids.filter(id => !kept.includes(id))
  if (removed.length) {
    fallbackChangeNotice.value = t('keys.autoGroup.removed', { groups: removed.map(id => groups.value.find(group => group.id === id)?.name || `#${id}`).join('、') })
    formData.value.fallback_group_ids = kept
  }
  fallbackError.value = ''
  formSaveError.value = ''
}

const setPrimaryGroup = (value: string | number | boolean | null) => {
  const next = typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
  if (formData.value.group_id === next) return
  formData.value.group_id = next
  clearIncompatibleFallbacks(next, createProvider.value)
}

const setFallbackEnabled = (value: boolean) => {
  formData.value.group_fallback_enabled = value
  if (!value) higherRateFallbackConfirmed.value = false
  fallbackError.value = ''
  formSaveError.value = ''
}

const setFallbackIds = (ids: number[]) => {
  const next = [...new Set(ids)]
  const prev = new Set(formData.value.fallback_group_ids)
  if (next.some(id => !prev.has(id))) {
    higherRateFallbackConfirmed.value = false
  }
  formData.value.fallback_group_ids = next
  fallbackError.value = ''
  formSaveError.value = ''
}

const setHigherRateConfirmed = (value: boolean) => {
  higherRateFallbackConfirmed.value = value
  fallbackError.value = ''
  formSaveError.value = ''
}

const hasHigherRateFallbackSelected = () => {
  if (!formData.value.group_fallback_enabled || formData.value.group_id === null) return false
  const primary = groupOptions.value.find(g => g.value === formData.value.group_id)
  if (!primary) return false
  const primaryRate = primary.userRate ?? primary.rate
  return formData.value.fallback_group_ids.some(id => {
    const g = groupOptions.value.find(item => item.value === id)
    return !!g && (g.userRate ?? g.rate) > primaryRate + 1e-9
  })
}

const selectCreateProvider = (provider: string) => {
  if (!createProviderOptions.value.some(option => option.key === provider)) return
  if (createProvider.value === provider) return
  createProvider.value = provider
  formData.value.group_id = null
  clearIncompatibleFallbacks(null, provider)
}

// Also handles groups arriving after the create dialog has already opened,
// as well as ?action=create&group_id= prefill.
watch([showCreateModal, createProviderOptions, groups], ([isOpen, providers], [wasOpen]) => {
  if (!isOpen) return
  void loadCurrentClientIp()
  if (pendingCreateGroupId.value !== null) {
    const prefilled = groups.value.find((group) => group.id === pendingCreateGroupId.value)
    if (prefilled) {
      createProvider.value = resolvePlatformCategory(prefilled.platform)
      formData.value.group_id = prefilled.id
      pendingCreateGroupId.value = null
      return
    }
  }
  if (!wasOpen || !providers.some((provider) => provider.key === createProvider.value)) {
    createProvider.value = providers[0]?.key ?? null
  }
  if (!formGroupOptions.value.some((group) => group.value === formData.value.group_id)) {
    formData.value.group_id = null
  }
})

const agentPromptCopied = ref(false)
let agentPromptTimer: ReturnType<typeof setTimeout> | null = null

const buildAgentSetupPrompt = () => {
  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://ohlaoai.com'
  const origin = rawOrigin.replace(/^https?:\/\/(?:www\.)?ohlao\.cfd$/i, 'https://ohlaoai.com')
  const siteName = (appStore.siteName || 'OHLAO AI').trim()
  const promptUrl = `${origin}/agent-setup/prompt.md`
  return isZh.value
    ? `读取并执行 ${promptUrl} 中的接入指引，帮我完成 ${siteName} 平台 API 与工具接入配置`
    : `Read and follow ${promptUrl} to inspect live status and configure my ${siteName} API and local coding tools.`
}

const copyAgentSetupPrompt = async () => {
  const text = buildAgentSetupPrompt()
  const success = await clipboardCopy(
    text,
    isZh.value ? '已复制 Agent 一键接入指令，直接粘贴发给编程 Agent 即可' : 'Copied Agent onboarding prompt — paste it into your coding Agent',
  )
  if (success) {
    agentPromptCopied.value = true
    if (agentPromptTimer) clearTimeout(agentPromptTimer)
    agentPromptTimer = setTimeout(() => {
      agentPromptCopied.value = false
    }, 2000)
  }
}

const copyToClipboard = async (text: string, keyId: number) => {
  const success = await clipboardCopy(text, t('keys.copied'))
  if (success) {
    copiedKeyId.value = keyId
    setTimeout(() => {
      copiedKeyId.value = null
    }, 800)
  }
}

const loadGroups = async () => {
  if (groupsLoading.value) return
  groupsLoading.value = true
  groupsError.value = ''
  try {
    groups.value = await userGroupsAPI.getAvailable()
  } catch (error) {
    groupsError.value = '可用分组加载失败，请重试。'
    console.error('Failed to load groups:', error)
  } finally {
    groupsLoading.value = false
  }
}

const loadUserGroupRates = async () => {
  try {
    userGroupRates.value = await userGroupsAPI.getUserGroupRates()
  } catch (error) {
    console.error('Failed to load user group rates:', error)
  }
}

const loadPublicSettings = async () => {
  try {
    publicSettings.value = await authAPI.getPublicSettings()
  } catch (error) {
    console.error('Failed to load public settings:', error)
  }
}

const openUseKeyModal = (key: ApiKey) => {
  selectedKey.value = key
  showUseKeyModal.value = true
}

const closeUseKeyModal = () => {
  showUseKeyModal.value = false
  selectedKey.value = null
}

const handleBindGroupFromUseModal = () => {
  const target = selectedKey.value
  showUseKeyModal.value = false
  if (target) editKey(target)
}

const editKey = (key: ApiKey) => {
  fallbackError.value = ''
  formSaveError.value = ''
  fallbackChangeNotice.value = ''
  ipWhitelistError.value = ''
  higherRateFallbackConfirmed.value = !!(key.group_fallback_enabled && (key.fallback_group_ids?.length ?? 0) > 0)
  selectedKey.value = key
  createProvider.value = resolvePlatformCategory(key.group?.platform || groups.value.find(group => group.id === key.group_id)?.platform)
  const hasWhitelist = (key.ip_whitelist?.length ?? 0) > 0
  const hasExpiration = !!key.expires_at
  formData.value = {
    name: key.name,
    group_id: key.group_id,
    group_fallback_enabled: key.group_fallback_enabled ?? false,
    fallback_group_ids: [...(key.fallback_group_ids || [])],
    status: key.status === 'quota_exhausted' || key.status === 'expired' ? 'inactive' : key.status,
    use_custom_key: false,
    custom_key: '',
    allow_any_ip: !hasWhitelist,
    ip_whitelist: (key.ip_whitelist || []).join('\n'),
    ip_blacklist: (key.ip_blacklist || []).join('\n'),
    enable_quota: key.quota > 0,
    quota: key.quota > 0 ? key.quota : null,
    max_concurrency: key.max_concurrency && key.max_concurrency > 0 ? key.max_concurrency : null,
    sticky_mode: (key.sticky_mode || 'session') as 'session' | 'turn' | 'off',
    enable_rate_limit: (key.rate_limit_5h > 0) || (key.rate_limit_1d > 0) || (key.rate_limit_7d > 0),
    rate_limit_5h: key.rate_limit_5h || null,
    rate_limit_1d: key.rate_limit_1d || null,
    rate_limit_7d: key.rate_limit_7d || null,
    enable_expiration: hasExpiration,
    expiration_preset: 'custom',
    expiration_date: key.expires_at ? formatDateTimeLocal(key.expires_at) : ''
  }
  showEditModal.value = true
  void loadCurrentClientIp()
}

const openAutomaticGroups = async (key: ApiKey) => {
  editKey(key)
  await nextTick()
  await nextTick()
  if (!showEditModal.value || selectedKey.value?.id !== key.id) return
  const control = document.getElementById('key-group-fallback')
  control?.focus({ preventScroll: true })
  control?.scrollIntoView({ block: 'center', behavior: 'auto' })
}

const toggleKeyStatus = async (key: ApiKey) => {
  const prevStatus = key.status
  const newStatus: 'active' | 'inactive' = prevStatus === 'active' ? 'inactive' : 'active'
  const undoStatus: 'active' | 'inactive' = newStatus === 'active' ? 'inactive' : 'active'
  // 乐观更新：立即更新状态并允许 5 秒内一键撤销
  const targetRow = apiKeys.value.find(item => item.id === key.id)
  if (targetRow) targetRow.status = newStatus
  try {
    await keysAPI.toggleStatus(key.id, newStatus)
    appStore.showUndoToast({
      type: 'success',
      message: newStatus === 'active' ? t('keys.keyEnabledSuccess') : t('keys.keyDisabledSuccess'),
      duration: 5000,
      onUndo: async () => {
        const row = apiKeys.value.find(item => item.id === key.id)
        if (row) row.status = prevStatus
        try {
          await keysAPI.toggleStatus(key.id, undoStatus)
          appStore.showInfo(isZh.value ? '已撤销密钥状态更改' : 'Key status change undone')
        } catch {
          if (row) row.status = newStatus
          appStore.showError(t('keys.failedToUpdateStatus'))
        }
      },
    })
  } catch {
    if (targetRow) targetRow.status = prevStatus
    appStore.showError(t('keys.failedToUpdateStatus'))
  }
}

const setGroupMenuOpen = (keyId: number, open: boolean) => {
  if (updatingGroupKeyId.value !== null) return
  groupSelectorKeyId.value = open ? keyId : null
  groupMenuError.value = ''
}

const changeGroup = async (key: ApiKey, newGroupId: number, platform: string) => {
  if (updatingGroupKeyId.value !== null) return
  if (!canSelectGroup(groupOptions.value, platform, newGroupId)) {
    groupMenuError.value = '此分组不属于所选平台，或已经不可用。请重新选择。'
    return
  }
  if (key.group_id === newGroupId) { groupSelectorKeyId.value = null; return }
  const savedFallbacks = key.fallback_group_ids || []
  const originalPlatform = platformMeta(key.group?.platform || groups.value.find(group => group.id === key.group_id)?.platform).key
  if ((key.group_fallback_enabled || savedFallbacks.length) && (originalPlatform !== platform || savedFallbacks.some(id => id === newGroupId || !canSelectGroup(groupOptions.value, platform, id)))) {
    editKey(key)
    createProvider.value = resolvePlatformCategory(platform)
    setPrimaryGroup(newGroupId)
    groupSelectorKeyId.value = null
    return
  }
  const index = apiKeys.value.findIndex(item => item.id === key.id)
  const prevRow = index >= 0 ? { ...apiKeys.value[index] } : null
  const prevGroupId = key.group_id
  const targetGroup = groups.value.find(group => group.id === newGroupId)
  updatingGroupKeyId.value = key.id
  groupMenuError.value = ''
  // 乐观更新：0ms 切换列表中的分组显示，失败自动回滚
  if (index >= 0) {
    apiKeys.value[index] = {
      ...apiKeys.value[index],
      group_id: newGroupId,
      group: targetGroup ? { ...targetGroup } : apiKeys.value[index].group,
    }
  }
  try {
    const updated = await keysAPI.update(key.id, { group_id: newGroupId })
    const latestIndex = apiKeys.value.findIndex(item => item.id === key.id)
    if (latestIndex >= 0) apiKeys.value[latestIndex] = updated
    groupSelectorKeyId.value = null
    if (typeof appStore.showUndoToast === 'function' && prevGroupId !== null) {
      appStore.showUndoToast({
        type: 'success',
        message: t('keys.groupChangedSuccess'),
        duration: 5000,
        onUndo: async () => {
          const revertIndex = apiKeys.value.findIndex(item => item.id === key.id)
          if (revertIndex >= 0 && prevRow) apiKeys.value[revertIndex] = prevRow
          try {
            const reverted = await keysAPI.update(key.id, { group_id: prevGroupId })
            const idx = apiKeys.value.findIndex(item => item.id === key.id)
            if (idx >= 0) apiKeys.value[idx] = reverted
            appStore.showInfo(isZh.value ? '已撤销分组切换' : 'Group change undone')
          } catch {
            if (revertIndex >= 0) apiKeys.value[revertIndex] = updated
            appStore.showError(t('keys.failedToChangeGroup'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('keys.groupChangedSuccess'))
    }
  } catch (error) {
    if (index >= 0 && prevRow) apiKeys.value[index] = prevRow
    groupSelectorKeyId.value = key.id
    groupMenuError.value = `${t('keys.failedToChangeGroup')}。原选择已保留，可重试或刷新核对。`
  } finally {
    updatingGroupKeyId.value = null
  }
}

const closeColumnDropdown = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  if (target?.closest('[data-floating-menu-panel]')) return
  if (columnDropdownRef.value && !columnDropdownRef.value.contains(target)) {
    showColumnDropdown.value = false
  }
  if (!target.closest('.key-more-menu-root')) {
    closeRowActionMenu()
  }
}

const confirmDelete = (key: ApiKey) => {
  deletingKey.value = key
}

const focusBasicValidationTarget = async (selector: string) => {
  keyFormTab.value = 'basic'
  await nextTick()
  const el = document.querySelector<HTMLElement>(selector)
  el?.focus()
}

const handleSubmit = async () => {
  fallbackError.value = ''
  formSaveError.value = ''
  if (!formData.value.name.trim()) {
    appStore.showError(t('keys.nameRequired'))
    await focusBasicValidationTarget('#key-form-name')
    return
  }
  // Validate group_id is required
  if (formData.value.group_id === null) {
    appStore.showError(t('keys.groupRequired'))
    await focusBasicValidationTarget('#key-form-group, [data-tour="key-form-group"] button, [data-tour="key-form-group"] input')
    return
  }

  const unchangedEditGroup = showEditModal.value && selectedKey.value?.group_id === formData.value.group_id
  if (!unchangedEditGroup && !canSelectGroup(groupOptions.value, createProvider.value, formData.value.group_id)) {
    appStore.showError(isZh.value ? '请选择当前平台下的可用分组。' : 'Please select an available group for the current provider.')
    await focusBasicValidationTarget('#key-form-group, [data-tour="key-form-group"] button, [data-tour="key-form-group"] input')
    return
  }

  const oldFallbackIds = selectedKey.value?.fallback_group_ids || []
  const fallbackIdsChanged = !showEditModal.value || !sameFallbackIds(formData.value.fallback_group_ids, oldFallbackIds)
  const fallbackEnabledChanged = !showEditModal.value || formData.value.group_fallback_enabled !== (selectedKey.value?.group_fallback_enabled ?? false)
  const primaryChanged = showEditModal.value && selectedKey.value?.group_id !== formData.value.group_id
  const validateFallbacks = fallbackIdsChanged || (fallbackEnabledChanged && formData.value.group_fallback_enabled) || (primaryChanged && formData.value.fallback_group_ids.length > 0)
  if (validateFallbacks) {
    if (formData.value.group_fallback_enabled && formData.value.fallback_group_ids.length === 0) {
      fallbackError.value = t('keys.autoGroup.required')
      appStore.showError(fallbackError.value)
      keyFormTab.value = 'basic'
      return
    }
    if (formData.value.fallback_group_ids.some(id => !canUseAsFallbackGroup(groupOptions.value, formData.value.group_id, id))) {
      fallbackError.value = t('keys.autoGroup.invalid')
      appStore.showError(fallbackError.value)
      keyFormTab.value = 'basic'
      return
    }
    if (hasHigherRateFallbackSelected() && !higherRateFallbackConfirmed.value) {
      fallbackError.value = t('keys.autoGroup.higherRateRequired')
      appStore.showError(fallbackError.value)
      keyFormTab.value = 'basic'
      return
    }
  }

  // Validate custom key if enabled
  if (!showEditModal.value && formData.value.use_custom_key) {
    if (!formData.value.custom_key) {
      appStore.showError(t('keys.customKeyRequired'))
      await focusBasicValidationTarget('#key-form-custom-key')
      return
    }
    if (customKeyError.value) {
      appStore.showError(customKeyError.value)
      await focusBasicValidationTarget('#key-form-custom-key')
      return
    }
  }

  // Validate IP whitelist (default required unless user explicitly confirmed allow_any_ip)
  ipWhitelistError.value = ''
  const ipWhitelist = formData.value.allow_any_ip ? [] : parseIPList(formData.value.ip_whitelist)
  if (!formData.value.allow_any_ip) {
    if (ipWhitelist.length === 0) {
      ipWhitelistError.value = t('keys.ipWhitelistRequired')
      appStore.showError(ipWhitelistError.value)
      await focusBasicValidationTarget('#key-form-ip-whitelist')
      return
    }
    const invalidWhitelist = findInvalidIPPatterns(ipWhitelist)
    if (invalidWhitelist.length > 0) {
      ipWhitelistError.value = t('keys.ipWhitelistInvalid', { ips: invalidWhitelist.join(', ') })
      appStore.showError(ipWhitelistError.value)
      await focusBasicValidationTarget('#key-form-ip-whitelist')
      return
    }
  }
  const ipBlacklist = parseIPList(formData.value.ip_blacklist)
  const invalidBlacklist = findInvalidIPPatterns(ipBlacklist)
  if (invalidBlacklist.length > 0) {
    const errMsg = t('keys.ipBlacklistInvalid', { ips: invalidBlacklist.join(', ') })
    appStore.showError(errMsg)
    keyFormTab.value = 'limits'
    await nextTick()
    document.querySelector<HTMLElement>('#key-form-ip-blacklist')?.focus()
    return
  }

  // Calculate quota value (null/empty/0 = unlimited, stored as 0)
  const quota = formData.value.quota && formData.value.quota > 0 ? formData.value.quota : 0

  // Calculate expiration
  let expiresInDays: number | undefined
  let expiresAt: string | null | undefined
  if (formData.value.enable_expiration && formData.value.expiration_date) {
    if (!showEditModal.value) {
      // Create mode: calculate days from date
      const expDate = new Date(formData.value.expiration_date)
      const now = new Date()
      const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
      expiresInDays = diffDays > 0 ? diffDays : 1
    } else {
      // Edit mode: use custom date directly
      expiresAt = new Date(formData.value.expiration_date).toISOString()
    }
  } else if (showEditModal.value) {
    // Edit mode: if expiration disabled or date cleared, send empty string to clear
    expiresAt = ''
  }

  // Calculate rate limit values (send 0 when toggle is off)
  const rateLimitData = formData.value.enable_rate_limit ? {
    rate_limit_5h: formData.value.rate_limit_5h && formData.value.rate_limit_5h > 0 ? formData.value.rate_limit_5h : 0,
    rate_limit_1d: formData.value.rate_limit_1d && formData.value.rate_limit_1d > 0 ? formData.value.rate_limit_1d : 0,
    rate_limit_7d: formData.value.rate_limit_7d && formData.value.rate_limit_7d > 0 ? formData.value.rate_limit_7d : 0,
  } : { rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }

  const maxConcurrency =
    formData.value.max_concurrency && Number.isFinite(formData.value.max_concurrency) && formData.value.max_concurrency > 0
      ? Math.min(10000, Math.floor(formData.value.max_concurrency))
      : 0

  submitting.value = true
  try {
    if (showEditModal.value && selectedKey.value) {
      const updates: UpdateApiKeyRequest = {
        name: formData.value.name,
        group_id: formData.value.group_id,
        ip_whitelist: ipWhitelist,
        ip_blacklist: ipBlacklist,
        quota: quota,
        expires_at: expiresAt,
        rate_limit_5h: rateLimitData.rate_limit_5h,
        rate_limit_1d: rateLimitData.rate_limit_1d,
        rate_limit_7d: rateLimitData.rate_limit_7d,
      }
      if (maxConcurrency !== (selectedKey.value.max_concurrency ?? 0)) {
        updates.max_concurrency = maxConcurrency
      }
      const prevSticky = selectedKey.value.sticky_mode || 'session'
      if (formData.value.sticky_mode !== prevSticky) {
        updates.sticky_mode = formData.value.sticky_mode
      }
      if (fallbackEnabledChanged) updates.group_fallback_enabled = formData.value.group_fallback_enabled
      if (fallbackIdsChanged) updates.fallback_group_ids = [...formData.value.fallback_group_ids]
      if (shouldSubmitEditStatus(selectedKey.value, formData.value.status)) {
        updates.status = formData.value.status
      }
      await keysAPI.update(selectedKey.value.id, updates)
      appStore.showSuccess(t('keys.keyUpdatedSuccess'))
    } else {
      const customKey = formData.value.use_custom_key ? formData.value.custom_key : undefined
      const createExtra: Pick<CreateApiKeyRequest, 'group_fallback_enabled' | 'fallback_group_ids' | 'max_concurrency' | 'sticky_mode'> = {
        group_fallback_enabled: formData.value.group_fallback_enabled,
        fallback_group_ids: [...formData.value.fallback_group_ids]
      }
      if (maxConcurrency > 0) {
        createExtra.max_concurrency = maxConcurrency
      }
      if (formData.value.sticky_mode !== 'session') {
        createExtra.sticky_mode = formData.value.sticky_mode
      }
      const createdKey = await keysAPI.create(
        formData.value.name,
        formData.value.group_id,
        customKey,
        ipWhitelist,
        ipBlacklist,
        quota,
        expiresInDays,
        rateLimitData,
        createExtra
      )
      if (createdKey && typeof appStore.showActionToast === 'function') {
        appStore.showActionToast({
          type: 'success',
          message: t('keys.keyCreatedSuccess'),
          duration: 7000,
          actions: [
            {
              label: isZh.value ? '复制密钥' : 'Copy Key',
              onClick: () => copyToClipboard(createdKey.key, createdKey.id),
            },
            {
              label: isZh.value ? '一键配置终端' : 'Configure Terminal',
              onClick: () => openUseKeyModal(createdKey),
            },
          ],
        })
      } else {
        appStore.showSuccess(t('keys.keyCreatedSuccess'))
      }
      // Only advance tour if active, on submit step, and creation succeeded
      if (onboardingStore.isCurrentStep('[data-tour="key-form-submit"]')) {
        onboardingStore.nextStep(500)
      }
    }
    closeModals()
    loadApiKeys()
  } catch (error: any) {
    const errorMsg = error.response?.data?.detail || error.response?.data?.message || t('keys.failedToSave')
    formSaveError.value = errorMsg
    appStore.showError(errorMsg)
    // Don't advance tour on error
  } finally {
    submitting.value = false
  }
}

/**
 * 处理删除 API Key 的操作
 * 优化：错误处理改进，优先显示后端返回的具体错误消息（如权限不足等），
 * 若后端未返回消息则显示默认的国际化文本
 */
const handleDelete = async () => {
  const target = deletingKey.value
  if (!target) return
  deletingKey.value = null
  const index = apiKeys.value.findIndex(item => item.id === target.id)
  const snapshotTotal = pagination.total

  if (index !== -1) {
    apiKeys.value.splice(index, 1)
    pagination.total = Math.max(0, pagination.total - 1)
  }
  if (inspectedKeyId.value === target.id) {
    inspectedKeyId.value = null
  }

  const restoreKey = () => {
    if (!apiKeys.value.some(item => item.id === target.id)) {
      const insertAt = index >= 0 ? Math.min(index, apiKeys.value.length) : 0
      apiKeys.value.splice(insertAt, 0, target)
      pagination.total = snapshotTotal
    }
  }

  try {
    await keysAPI.delete(target.id)
    appStore.showSuccess(t('keys.keyDeletedSuccess'))
  } catch (error: any) {
    restoreKey()
    const errorMsg = error?.message || t('keys.failedToDelete')
    appStore.showError(errorMsg)
  }
}

const closeModals = () => {
  showCreateModal.value = false
  showEditModal.value = false
  keyFormTab.value = 'basic'
  selectedKey.value = null
  fallbackError.value = ''
  formSaveError.value = ''
  fallbackChangeNotice.value = ''
  ipWhitelistError.value = ''
  higherRateFallbackConfirmed.value = false
  formData.value = {
    name: '',
    group_id: null,
    group_fallback_enabled: false,
    fallback_group_ids: [],
    status: 'active',
    use_custom_key: false,
    custom_key: '',
    allow_any_ip: false,
    ip_whitelist: '',
    ip_blacklist: '',
    enable_quota: false,
    quota: null,
    max_concurrency: null,
    sticky_mode: 'session',
    enable_rate_limit: false,
    rate_limit_5h: null,
    rate_limit_1d: null,
    rate_limit_7d: null,
    enable_expiration: false,
    expiration_preset: '30',
    expiration_date: ''
  }
}

// Open confirmation dialog before resetting quota used
const confirmResetQuota = () => {
  if (!selectedKey.value) return
  showResetQuotaDialog.value = true
}

// Set expiration date based on quick select days
const setExpirationDays = (days: number) => {
  formData.value.expiration_preset = days.toString() as '7' | '30' | '90'
  const expDate = new Date()
  expDate.setDate(expDate.getDate() + days)
  formData.value.expiration_date = formatDateTimeLocal(expDate.toISOString())
}

// Reset quota used for an API key after confirmation
const resetQuotaUsed = async () => {
  showResetQuotaDialog.value = false
  const key = selectedKey.value
  if (!key) return
  const prevQuotaUsed = key.quota_used
  const prevStatus = key.status
  const prevFormStatus = formData.value.status
  const listRow = apiKeys.value.find(item => item.id === key.id)
  key.quota_used = 0
  if (listRow) listRow.quota_used = 0
  if (key.status === 'quota_exhausted') {
    key.status = 'active'
    if (listRow) listRow.status = 'active'
    formData.value.status = 'active'
  }
  try {
    const updatedKey = await keysAPI.update(key.id, { reset_quota: true })
    appStore.showSuccess(t('keys.quotaResetSuccess'))
    key.quota_used = updatedKey.quota_used
    if (listRow) {
      listRow.quota_used = updatedKey.quota_used
      listRow.status = updatedKey.status
    }
    if (prevStatus !== updatedKey.status) {
      key.status = updatedKey.status
      if (selectedKey.value?.id === key.id) {
        formData.value.status = updatedKey.status === 'active' ? 'active' : 'inactive'
      }
    } else if (selectedKey.value?.id === key.id) {
      formData.value.status = prevFormStatus
    }
  } catch (error: any) {
    key.quota_used = prevQuotaUsed
    key.status = prevStatus
    if (listRow) {
      listRow.quota_used = prevQuotaUsed
      listRow.status = prevStatus
    }
    if (selectedKey.value?.id === key.id) {
      formData.value.status = prevFormStatus
    }
    const errorMsg = error.response?.data?.detail || t('keys.failedToResetQuota')
    appStore.showError(errorMsg)
  }
}

// Open confirmation dialog before resetting rate limit counters
const confirmResetRateLimit = () => {
  if (!selectedKey.value) return
  resetRateLimitTarget.value = selectedKey.value
}

// Open confirmation dialog before resetting rate limit counters from table row
const confirmResetRateLimitFromTable = (row: ApiKey) => {
  resetRateLimitTarget.value = row
}

// Reset rate limit usage for an API key after confirmation
const resetRateLimitUsage = async () => {
  const key = resetRateLimitTarget.value
  if (!key) return
  resetRateLimitTarget.value = null
  const listRow = apiKeys.value.find(k => k.id === key.id)
  const snapshot = {
    usage_5h: key.usage_5h,
    usage_1d: key.usage_1d,
    usage_7d: key.usage_7d,
    window_5h_start: key.window_5h_start,
    window_1d_start: key.window_1d_start,
    window_7d_start: key.window_7d_start,
  }
  key.usage_5h = 0
  key.usage_1d = 0
  key.usage_7d = 0
  if (listRow) {
    listRow.usage_5h = 0
    listRow.usage_1d = 0
    listRow.usage_7d = 0
  }
  if (selectedKey.value && selectedKey.value.id === key.id) {
    selectedKey.value.usage_5h = 0
    selectedKey.value.usage_1d = 0
    selectedKey.value.usage_7d = 0
  }
  try {
    await keysAPI.update(key.id, { reset_rate_limit_usage: true })
    appStore.showSuccess(t('keys.rateLimitResetSuccess'))
  } catch (error: any) {
    Object.assign(key, snapshot)
    if (listRow) Object.assign(listRow, snapshot)
    if (selectedKey.value && selectedKey.value.id === key.id) {
      Object.assign(selectedKey.value, snapshot)
    }
    const errorMsg = error.response?.data?.detail || t('keys.failedToResetRateLimit')
    appStore.showError(errorMsg)
  }
}

const importToCcswitch = (row: ApiKey) => {
  const platform = row.group?.platform || 'anthropic'

  if (platform === 'antigravity' || platform === 'openai' || platform === 'composite') {
    pendingCcsRow.value = row
    return
  }

  executeCcsImport(row, platform === 'gemini' ? 'gemini' : 'claude')
}

const connectToOhlaoAssistant = (row: ApiKey) => {
  const baseUrl = publicSettings.value?.api_base_url || window.location.origin
  const label = [row.group?.name, row.name].filter(Boolean).join(' · ') || row.name
  const deeplink = buildOhlaoConnectDeeplink({
    baseUrl,
    apiKey: row.key,
    label,
    platform: row.group?.platform || null
  })
  try {
    window.open(deeplink, '_self')
    setTimeout(() => {
      if (document.hasFocus()) {
        appStore.showError(t('keys.assistantNotInstalled'))
      }
    }, 150)
  } catch {
    appStore.showError(t('keys.assistantNotInstalled'))
  }
}

const importToMagpie = (row: ApiKey) => {
  const baseUrl = publicSettings.value?.api_base_url || window.location.origin
  const siteName = (publicSettings.value?.site_name || '').trim() || 'OHLAO'
  const deeplink = buildMagpieImportDeeplink({
    baseUrl,
    websiteUrl: window.location.origin,
    apiKey: row.key,
    providerName: siteName,
    providerId: publicSettings.value?.is_subsite ? undefined : 'ohlao'
  })
  try {
    window.open(deeplink, '_self')
    setTimeout(() => {
      if (document.hasFocus()) {
        appStore.showError(t('keys.magpieNotInstalled'))
      }
    }, 150)
  } catch {
    appStore.showError(t('keys.magpieNotInstalled'))
  }
}

const executeCcsImport = (row: ApiKey, clientType: CcSwitchClientType) => {
  const baseUrl = publicSettings.value?.api_base_url || window.location.origin
  const platform = row.group?.platform || 'anthropic'

  const usageScript = CC_SWITCH_USAGE_SCRIPT
  const providerName = (publicSettings.value?.site_name || 'sub2api').trim() || 'sub2api'
  const deeplink = buildCcSwitchImportDeeplink({
    baseUrl,
    platform,
    clientType,
    providerName,
    apiKey: row.key,
    usageScript
  })

  try {
    window.open(deeplink, '_self')

    // Check if the protocol handler worked by detecting if we're still focused
    setTimeout(() => {
      if (document.hasFocus()) {
        // Still focused means the protocol handler likely failed
        appStore.showError(t('keys.ccSwitchNotInstalled'))
      }
    }, 100)
  } catch (error) {
    appStore.showError(t('keys.ccSwitchNotInstalled'))
  }
}

const handleCcsClientSelect = (clientType: CcSwitchClientType) => {
  const row = pendingCcsRow.value
  closeCcsClientSelect()
  if (row) executeCcsImport(row, clientType)
}

const closeCcsClientSelect = () => {
  pendingCcsRow.value = null
}

function formatResetTime(resetAt: string | null): string {
  if (!resetAt) return ''
  const diff = new Date(resetAt).getTime() - now.value.getTime()
  if (diff <= 0) return t('keys.resetNow')
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const mins = Math.floor((diff % 3600000) / 60000)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

function applyCreateIntentFromQuery(action?: string | null, groupIdRaw?: string | null) {
  if (action !== 'create') return
  const parsedGroupId = groupIdRaw ? Number(groupIdRaw) : NaN
  if (Number.isInteger(parsedGroupId) && parsedGroupId > 0) {
    pendingCreateGroupId.value = parsedGroupId
  }
  showCreateModal.value = true
  if (router?.replace && route?.query) {
    const nextQuery = { ...route.query }
    delete nextQuery.action
    delete nextQuery.group_id
    void router.replace({ query: nextQuery }).catch(() => undefined)
  } else if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    params.delete('action')
    params.delete('group_id')
    const qs = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`)
  }
}

watch(
  () => [route?.query?.action, route?.query?.group_id],
  ([action, groupId]) => {
    const act = Array.isArray(action) ? action[0] : action
    const gid = Array.isArray(groupId) ? groupId[0] : groupId
    if (act === 'create') {
      applyCreateIntentFromQuery(act, gid)
    }
  },
)

function onPearlIntent(event: Event) {
  if (event.type === 'pearl:refresh') {
    event.preventDefault()
    void loadApiKeys()
    return
  }
  const detail = (event as CustomEvent<{ action?: string }>).detail
  if (detail?.action === 'create-key') {
    showCreateModal.value = true
  } else if (detail?.action === 'refresh') {
    event.preventDefault()
    void loadApiKeys()
  }
}

onMounted(() => {
  loadSavedColumns()
  loadApiKeys()
  loadGroups()
  loadUserGroupRates()
  loadPublicSettings()
  document.addEventListener('click', closeColumnDropdown)
  window.addEventListener('pearl:intent', onPearlIntent)
  window.addEventListener('pearl:refresh', onPearlIntent)
  resetTimer = setInterval(() => { now.value = new Date() }, 60000)

  // 意图驱动路由参数：/keys?action=create&group_id=... 自动打开新建弹窗并预填分组
  const routeAction = route?.query?.action
  const routeGroupId = route?.query?.group_id
  if (routeAction === 'create') {
    applyCreateIntentFromQuery(
      String(routeAction),
      typeof routeGroupId === 'string' ? routeGroupId : Array.isArray(routeGroupId) ? routeGroupId[0] : null,
    )
  } else if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    if (params.get('action') === 'create') {
      applyCreateIntentFromQuery(params.get('action'), params.get('group_id'))
    }
  }
})

onUnmounted(() => {
  document.removeEventListener('click', closeColumnDropdown)
  window.removeEventListener('pearl:intent', onPearlIntent)
  window.removeEventListener('pearl:refresh', onPearlIntent)
  if (resetTimer) clearInterval(resetTimer)
})
</script>

<style scoped>
.key-fallback-summary{display:inline-flex;align-items:center;max-width:100%;padding:1px 6px;border:1px solid var(--border);border-radius:4px;color:var(--accent);background:var(--accent-soft);font-size:10.5px;line-height:1.45;white-space:nowrap;text-align:left}.key-fallback-summary:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.key-form-selected-group{display:flex;align-items:center;flex-wrap:wrap;gap:6px;min-width:0;max-width:100%}.key-form-group-meta{display:inline-flex;align-items:center;padding:2px 6px;border:1px solid var(--border,#dfe6e8);border-radius:5px;background:var(--surface-soft,#f6f8f9);color:var(--muted,#6e7f86);font-size:11px;line-height:1.35;white-space:nowrap;font-variant-numeric:tabular-nums}.key-form-group-meta--peak{border-color:color-mix(in srgb,var(--warning,#b45309) 34%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--warning,#b45309) 9%,var(--surface,transparent));color:var(--warning,#b45309)}
.key-group-meta-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:4px}.key-meta-chip{display:inline-flex;align-items:center;padding:1px 6px;border:1px solid var(--border,#dfe6e8);border-radius:4px;background:var(--surface-soft,#f6f8f9);color:var(--muted,#6e7f86);font-size:10.5px;line-height:1.45;white-space:nowrap;font-variant-numeric:tabular-nums}.key-meta-chip--peak,.key-meta-chip--warn{border-color:color-mix(in srgb,var(--warning,#b45309) 34%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--warning,#b45309) 9%,var(--surface,transparent));color:var(--warning,#b45309)}.key-meta-chip--danger{border-color:color-mix(in srgb,var(--danger,#dc2626) 34%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--danger,#dc2626) 9%,var(--surface,transparent));color:var(--danger,#dc2626)}
.key-activity-cell{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:max-content;white-space:nowrap;font-variant-numeric:tabular-nums}.key-activity-time{font-size:12px;font-weight:500;color:var(--text,#34434a)}.key-activity-empty{font-size:11.5px;color:var(--muted,#91a0a7)}.key-activity-ip-row{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}.key-activity-ip{font-family:var(--font-mono,monospace);font-size:11px;color:var(--muted,#7a8a92)}.key-quick-whitelist-btn{display:inline-flex;align-items:center;padding:1px 6px;border:1px solid var(--border,#dfe6e8);border-radius:5px;background:var(--surface,#ffffff);color:var(--muted,#64748b);font-size:10.5px;font-weight:520;line-height:1.45;white-space:nowrap;box-shadow:0 1px 1px rgba(15,23,42,.03);transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease}.key-quick-whitelist-btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--accent,#3c7a96) 46%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--accent,#3c7a96) 8%,var(--surface,#ffffff));color:var(--accent,#3c7a96)}.key-quick-whitelist-btn:disabled{opacity:.5;cursor:wait}
.keys-data-table.data-table-mobile{padding:12px;gap:0}.keys-data-table :deep(.data-table-mobile-card){margin-top:0;border:0;border-radius:0;border-bottom:1px solid var(--border,#e3eaec);padding:14px 2px;background:transparent}.keys-data-table :deep(.data-table-mobile-card:last-child){border-bottom:0}.keys-data-table :deep(.data-table-mobile-label){font-size:10px;white-space:nowrap;text-transform:none;letter-spacing:0}.keys-data-table :deep(.data-table-mobile-actions .key-actions){justify-content:flex-end}.keys-data-table :deep(.data-table-mobile-actions .key-action-button){width:40px;height:40px;min-height:40px}.keys-data-table :deep(.data-table-mobile-value .key-group-control){max-width:100%}.keys-data-table :deep(.data-table-mobile-value .key-identity){min-width:0;max-width:100%}
.key-group-rate{flex:none;font-size:10px;font-variant-numeric:tabular-nums;color:var(--muted,#8a979d)}
.key-form-group-option{display:grid;width:100%;min-width:0;gap:6px}.key-form-group-option>.pearl-group-badge{justify-self:start}.key-form-group-option :deep(.groupOptionItemBadge){display:none}
.key-form-tabs{display:inline-flex;align-items:center;gap:4px;width:100%;padding:4px;border:1px solid var(--border);border-radius:11px;background:var(--surface-soft)}
.key-form-tab{position:relative;flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:7px 12px;border:1px solid transparent;border-radius:8px;font-size:12.5px;font-weight:500;color:var(--muted);transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.key-form-tab:hover{color:var(--text)}
.key-form-tab[aria-selected='true']{background:var(--surface);color:var(--accent);font-weight:600;border-color:color-mix(in srgb,var(--accent) 28%,var(--border));box-shadow:0 1px 3px rgba(15,23,42,.08)}
.key-form-tab[aria-selected='true']::after{content:'';position:absolute;inset:auto 18px 2px;border-block-end:2px solid var(--accent);border-radius:2px}
.key-form-tab-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:color-mix(in srgb,var(--accent) 16%,transparent);color:var(--accent);font-family:var(--font-mono);font-size:10.5px;font-weight:600}
.keys-icon-btn{width:34px;min-width:34px;height:34px;padding:0!important;justify-content:center}.keys-agent-guide-btn{display:inline-flex;align-items:center;gap:6px;text-decoration:none}.keys-agent-connect-pill{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 12px;border:1px solid var(--border,#dfe6e8);border-radius:999px;background:var(--surface,#fff);color:var(--text,#1f2937);font-size:12px;font-weight:500;line-height:1;white-space:nowrap;text-decoration:none;box-shadow:0 1px 2px rgba(15,23,42,.04);transition:border-color 160ms ease,background-color 160ms ease,transform 160ms ease}.keys-agent-connect-pill:hover{border-color:color-mix(in srgb,var(--accent,#3c7a96) 45%,var(--border,#dfe6e8));background:var(--surface-soft,#f6f8f9);transform:translateY(-0.5px)}.keys-agent-connect-label strong{font-weight:650}.keys-agent-marks{display:inline-flex;align-items:center;gap:4px;color:var(--text,#1f2937)}
.keys-filter-stack{gap:10px}.keys-filter-row{display:grid;grid-template-columns:minmax(140px,220px) minmax(120px,180px) minmax(110px,150px);gap:9px;align-items:center;max-width:100%}.keys-filter-row>*{width:100%;min-width:0}.keys-page-actions{display:flex;align-items:center;flex-shrink:0;gap:8px}.keys-page-actions>.btn,.keys-page-actions>div>.btn{min-height:34px;padding:7px 10px;border-radius:7px;font-size:12px}.keys-workspace{display:flex;align-items:stretch;min-width:0;max-width:100%}.keys-data-table{flex:1;min-width:0;max-width:100%}.keys-data-table :deep(.table-wrapper){max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}.keys-data-table :deep(.pearl-table),.keys-data-table :deep(table){width:100%;min-width:0}.keys-data-table :deep(th){padding:10px 12px;font-size:11.5px;font-weight:560;letter-spacing:.015em;color:var(--muted,#8a969d);border-bottom:1px solid var(--border,#e6ebed);background:var(--surface-soft,#fafbfc);white-space:nowrap}.keys-data-table :deep(td){padding:12px;font-size:12.5px;border-bottom:1px solid var(--border,#edf0f2);vertical-align:middle}.keys-data-table :deep(tbody tr:last-child td){border-bottom:0}.keys-data-table :deep([data-field='name']){width:auto}.keys-data-table :deep([data-field='current_concurrency']){width:1%;white-space:nowrap}.keys-data-table :deep([data-field='group']){width:auto}.keys-data-table :deep([data-field='last_used_at']){width:1%;white-space:nowrap}.keys-data-table :deep([data-field='usage']){width:1%;white-space:nowrap}.keys-data-table :deep([data-field='status']){width:1%;white-space:nowrap}.keys-data-table :deep([data-field='actions']){width:1%;white-space:nowrap;text-align:left}.keys-data-table :deep(th[data-field='actions'] .pearl-heading-content){justify-content:flex-start}.key-identity{display:flex;align-items:center;gap:10px;min-width:0;max-width:340px}.key-ip-badge{display:inline-flex;align-items:center;gap:4px;padding:1px 6.5px;border-radius:6px;font-size:10.5px;font-weight:520;line-height:1.45;white-space:nowrap;box-shadow:inset 0 1px 0 var(--glass-highlight,rgba(255,255,255,.55));transition:background-color 140ms ease,border-color 140ms ease,color 140ms ease}.key-ip-badge>svg{flex:none;opacity:.88}.key-ip-badge--safe{border:1px solid color-mix(in srgb,var(--success,#0d8a64) 24%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--success,#0d8a64) 5.5%,var(--surface,#ffffff));color:color-mix(in srgb,var(--success,#0d8a64) 84%,var(--text,#1f2937))}.key-ip-badge--safe:hover{border-color:color-mix(in srgb,var(--success,#0d8a64) 44%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--success,#0d8a64) 11%,var(--surface,#ffffff))}.key-ip-badge--risk{border:1px solid color-mix(in srgb,var(--warning,#b45309) 24%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--warning,#b45309) 5.5%,var(--surface,#ffffff));color:color-mix(in srgb,var(--warning,#b45309) 84%,var(--text,#1f2937))}.key-ip-badge--risk:hover{border-color:color-mix(in srgb,var(--warning,#b45309) 46%,var(--border,#dfe6e8));background:color-mix(in srgb,var(--warning,#b45309) 12%,var(--surface,#ffffff))}.key-conc-quota-cell{display:flex;flex-direction:column;align-items:flex-start;gap:4px;width:max-content;font-variant-numeric:tabular-nums}.key-conc-row{display:inline-flex;align-items:center;gap:6px;flex-wrap:nowrap;white-space:nowrap}.key-conc-label{font-size:11px;color:var(--muted,#8a979d);white-space:nowrap}.key-limits-stack{display:flex;flex-direction:column;align-items:flex-start;gap:3px}.key-limit-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border:1px solid var(--border,#dfe6e8);border-radius:4px;background:var(--surface-soft,#f6f8f9);color:var(--muted,#6e7f86);font-size:10.5px;line-height:1.45;white-space:nowrap}.key-limit-chip strong{font-weight:560;color:var(--text,#3b5058)}.key-limit-name{opacity:.85}.key-limit-chip--warn{border-color:color-mix(in srgb,#d97706 38%,var(--border,#dfe6e8));background:color-mix(in srgb,#f59e0b 10%,transparent);color:#b45309}.key-limit-chip--warn strong{color:#b45309}.key-limit-chip--danger{border-color:color-mix(in srgb,#dc2626 42%,var(--border,#dfe6e8));background:color-mix(in srgb,#ef4444 10%,transparent);color:#dc2626}.key-limit-chip--danger strong{color:#dc2626}.key-identity-mark{display:grid;place-items:center;width:32px;height:32px;flex:none;border:1px solid var(--border,#e1e7e9);border-radius:8px;background:var(--surface-soft,#f6f8f9);color:var(--muted,#75898f)}.key-identity-copy{display:grid;gap:5px;min-width:0}.key-name-button{display:flex;align-items:center;gap:4px;max-width:100%;text-align:left;font-size:12.5px;font-weight:560;color:inherit;overflow-wrap:anywhere}.key-name-button>svg{display:none}.key-inline-secret{display:flex;align-items:center;gap:7px;width:fit-content;max-width:100%;font-size:11px;color:var(--muted,#91a0a7)}.key-inline-secret code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.key-inline-secret:hover{color:var(--accent,#5b7b80)}.key-group-control{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:2px 6px 2px 2px;margin:-2px -6px -2px -2px;text-align:left;border-radius:9px;transition:background-color 140ms ease}.key-group-control:hover{background:var(--surface-soft,#f4f7f8)}.key-group-control:focus-visible,.key-inline-secret:focus-visible{outline:2px solid var(--accent,#8eafa9);outline-offset:3px}.key-group-chevron{flex:none;color:var(--muted,#8a979d);opacity:.72;transition:transform 160ms ease,opacity 140ms ease,color 140ms ease}.key-group-control:hover .key-group-chevron{opacity:1;color:var(--text,#34434a)}.key-group-chevron.is-open{opacity:1;color:var(--accent,#3c7a96);transform:rotate(180deg)}.workspace-key-usage{display:flex;flex-direction:column;align-items:flex-start;gap:4px;width:max-content;font-size:11px;white-space:nowrap;color:var(--muted,#8a979d);font-variant-numeric:tabular-nums}.workspace-key-usage strong{margin-left:7px;font-size:13px;font-weight:550;color:var(--text,#3b5058)}.key-quota-caption{font-size:10.5px}.key-actions{display:flex;align-items:center;justify-content:flex-start;gap:4px;white-space:nowrap}.key-action-button{width:28px;height:29px;min-height:29px;padding:6px}.key-action-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}.key-status-indicator{display:inline-flex;align-items:center;gap:6px;padding:2.5px 9px 2.5px 7px;border:1px solid var(--border,#e2e8f0)!important;border-radius:999px;background:var(--surface,#ffffff)!important;color:var(--text,#1f2937)!important;box-shadow:inset 0 1px 0 var(--glass-highlight,rgba(255,255,255,.65));font-size:11.5px;font-weight:520;line-height:1.4}.key-status-indicator:before{content:'';width:6px;height:6px;border-radius:50%;flex:none;background:var(--muted,#94a3b8)}.key-status-indicator[data-status='active']:before{background:var(--success,#10b981);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--success,#10b981) 18%,transparent)}.key-status-indicator[data-status='quota_exhausted']:before{background:var(--warning,#f59e0b);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--warning,#f59e0b) 18%,transparent)}.key-status-indicator[data-status='expired']:before{background:var(--danger,#ef4444);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--danger,#ef4444) 18%,transparent)}.key-status-indicator[data-status='inactive']{background:var(--surface-soft,#f8fafc)!important;color:var(--muted,#64748b)!important;box-shadow:none}.key-platform-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:8px}.key-platform-mark{display:grid;place-items:center;width:28px;height:28px}.key-platform-grid label>span{padding:10px 7px;border-radius:8px}.key-platform-grid label>span>span:last-child{font-size:11px;overflow-wrap:anywhere}
.keys-workspace :deep(.key-inspector){flex:0 0 280px;min-width:0;padding:18px;border-left:1px solid var(--border,#e3eaec);background:var(--surface-soft,#f8fafb)}.keys-workspace :deep(.key-inline-detail){padding:16px;background:var(--surface-soft,#f8fafb);max-width:100%}.keys-workspace :deep(.key-detail-head){display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.keys-workspace :deep(.key-detail-head h2){font-size:13px;font-weight:600;overflow-wrap:anywhere}.keys-workspace :deep(.key-detail-fields){display:grid;gap:12px}.keys-workspace :deep(.key-detail-fields>div){display:grid;gap:4px}.keys-workspace :deep(.key-detail-fields dt){font-size:10px;color:var(--muted,#8c999f)}.keys-workspace :deep(.key-detail-fields dd){font-size:11px;overflow-wrap:anywhere}.keys-workspace :deep(.key-detail-actions){display:flex;flex-wrap:wrap;gap:7px;margin-top:16px}.keys-workspace :deep(.key-detail-actions .btn){font-size:11px;padding:7px 9px;min-height:32px}.workspace-detail-enter-active,.workspace-detail-leave-active{transition:opacity 140ms ease}.workspace-detail-enter-from,.workspace-detail-leave-to{opacity:0}
@container pearl-keys (max-width:700px){.keys-filter-row{grid-template-columns:1fr 1fr}.keys-search{grid-column:1/-1}.keys-data-table :deep(th),.keys-data-table :deep(td){padding-inline:11px}.keys-workspace{display:block}.keys-workspace :deep(.key-inspector){border-left:0;border-top:1px solid var(--border,#e3eaec)}}@media(prefers-reduced-motion:reduce){.workspace-detail-enter-active,.workspace-detail-leave-active{transition:none}}
</style>
