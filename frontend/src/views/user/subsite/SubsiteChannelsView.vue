<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteChannels')" @refresh="refreshAll">
    <div v-if="overview" class="space-y-4">
      <div class="pearl-segment-switch" role="tablist">
        <button
          type="button"
          :aria-pressed="subTab === 'distribution'"
          @click="requestSwitchSubTab('distribution')"
        >
          {{ t('subsite.workspace.channels.distributionTab') }}
        </button>
        <button
          type="button"
          :aria-pressed="subTab === 'selfGroups'"
          @click="requestSwitchSubTab('selfGroups')"
        >
          {{ t('subsite.workspace.channels.selfGroupsTab') }}
        </button>
        <button
          type="button"
          :aria-pressed="subTab === 'selfAccounts'"
          @click="requestSwitchSubTab('selfAccounts')"
        >
          {{ t('subsite.workspace.channels.selfAccountsTab') }}
        </button>
      </div>

      <!-- Sub-tab 1: L1 Distribution Groups -->
      <section v-if="subTab === 'distribution'" class="space-y-4">
        <div class="pearl-account-surface flex flex-col gap-3 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-2">
              <label for="dist-group-search" class="sr-only">{{ t('subsite.workspace.groups.searchPlaceholder') }}</label>
              <input
                id="dist-group-search"
                v-model="ownerGroupSearch"
                type="text"
                class="input w-56 text-xs"
                :placeholder="t('subsite.workspace.groups.searchPlaceholder')"
              />
              <span class="rounded-full bg-[var(--surface-soft)] px-2.5 py-0.5 font-mono text-xs text-[var(--muted)]">
                {{
                  t('subsite.workspace.groups.enabledSummary', {
                    enabled: ownerGroups.filter(g => g.enabled).length,
                    total: ownerGroups.length,
                  })
                }}
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="btn btn-secondary px-3 py-1.5 text-xs"
                :disabled="saving || isReadOnly || !filteredOwnerGroups.length"
                :title="batchDistributionDisabledReason"
                @click="batchToggleOwnerGroups(filteredOwnerGroups, true)"
              >
                {{ t('subsite.workspace.groups.enableFiltered') }}
              </button>
              <button
                type="button"
                class="btn btn-secondary px-3 py-1.5 text-xs"
                :disabled="saving || isReadOnly || !filteredOwnerGroups.length"
                :title="batchDistributionDisabledReason"
                @click="batchToggleOwnerGroups(filteredOwnerGroups, false)"
              >
                {{ t('subsite.workspace.groups.disableFiltered') }}
              </button>
              <button
                v-if="dirtyOwnerGroups.length > 0"
                type="button"
                class="btn btn-primary px-3 py-1.5 text-xs"
                :disabled="saving || isReadOnly"
                :title="isReadOnly ? t('subsite.workspace.channels.disabledReadOnly') : undefined"
                @click="saveAllDirtyOwnerGroups"
              >
                {{ t('subsite.workspace.groups.saveAllDirty', { count: dirtyOwnerGroups.length }) }}
              </button>
            </div>
          </div>
          <div v-if="ownerGroupPlatformStats.length" class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="rounded-full border px-3 py-1 text-xs transition"
              :class="
                ownerGroupPlatformFilter === 'all'
                  ? 'border-[var(--accent)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                  : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
              "
              @click="ownerGroupPlatformFilter = 'all'"
            >
              {{ t('subsite.workspace.groups.allPlatforms') }} ({{ ownerGroups.length }})
            </button>
            <button
              v-for="stat in ownerGroupPlatformStats"
              :key="stat.platform"
              type="button"
              class="rounded-full border px-3 py-1 text-xs transition"
              :class="
                ownerGroupPlatformFilter === stat.platform
                  ? 'border-[var(--accent)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                  : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
              "
              @click="ownerGroupPlatformFilter = stat.platform"
            >
              {{ stat.label }} · {{ stat.enabled }}/{{ stat.total }}
            </button>
          </div>
          <!-- Auto-Follow, 48h Rate Hints & Bulk Pricing Controls -->
          <div class="flex flex-wrap items-start justify-between gap-4 border-t border-[var(--border)] pt-3">
            <div class="flex flex-wrap items-start gap-5">
              <div class="flex items-start gap-2.5">
                <Toggle
                  :model-value="overview.subsite.auto_follow_main_price_increase ?? true"
                  :disabled="autoFollowSaving || isReadOnly"
                  :class="{ 'pointer-events-none opacity-50': autoFollowSaving || isReadOnly }"
                  @update:model-value="toggleAutoFollowMainIncrease"
                />
                <div class="text-xs">
                  <div class="font-medium text-[var(--text)]">{{ t('subsite.workspace.groups.autoFollowLabel') }}</div>
                  <p class="max-w-xs text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.groups.autoFollowHint') }}</p>
                </div>
              </div>
              <div class="flex items-start gap-2.5">
                <Toggle
                  :model-value="overview.subsite.show_rate_change_hints ?? true"
                  :disabled="rateHintsSaving || isReadOnly"
                  :class="{ 'pointer-events-none opacity-50': rateHintsSaving || isReadOnly }"
                  @update:model-value="toggleShowRateChangeHints"
                />
                <div class="text-xs">
                  <div class="font-medium text-[var(--text)]">{{ t('subsite.workspace.groups.rateHintsLabel') }}</div>
                  <p class="max-w-xs text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.groups.rateHintsHint') }}</p>
                </div>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.batchPricingLabel') }}:</span>
              <select
                v-model="bulkPricingMode"
                class="input w-44 text-xs"
                :disabled="isReadOnly"
                @change="onBulkPricingModeChange"
              >
                <option value="markup_percent">{{ t('subsite.workspace.groups.modeMarkupPercent') }}</option>
                <option value="markup_delta">{{ t('subsite.workspace.groups.modeMarkupDelta') }}</option>
                <option value="fixed">{{ t('subsite.workspace.groups.modeFixed') }}</option>
              </select>
              <input
                v-if="bulkPricingMode !== 'fixed'"
                v-model.number="bulkMarkupValue"
                type="number"
                min="0"
                :step="bulkPricingMode === 'markup_percent' ? '1' : '0.05'"
                class="input w-24 font-mono text-xs tabular-nums"
                :disabled="isReadOnly"
              />
              <button
                type="button"
                class="btn btn-secondary px-3 py-1.5 text-xs"
                :disabled="saving || isReadOnly || !filteredOwnerGroups.length"
                :title="batchDistributionDisabledReason"
                @click="applyBulkPricingToFiltered"
              >
                {{ t('subsite.workspace.groups.applyPricingToFiltered') }}
              </button>
            </div>
          </div>
          <!-- Auto-Join New / Revised Distributable Groups -->
          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
            <div class="flex items-start gap-2.5">
              <Toggle
                v-model="autoSyncForm.enabled"
                :disabled="autoSyncSaving || isReadOnly"
                :class="{ 'pointer-events-none opacity-50': autoSyncSaving || isReadOnly }"
              />
              <div class="text-xs">
                <div class="font-medium text-[var(--text)]">{{ t('subsite.workspace.groups.autoSyncLabel') }}</div>
                <p class="max-w-lg text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.groups.autoSyncHint') }}</p>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select
                v-model="autoSyncForm.pricing_mode"
                class="input w-44 text-xs"
                :disabled="autoSyncSaving || isReadOnly"
                @change="onAutoSyncPricingModeChange"
              >
                <option value="markup_percent">{{ t('subsite.workspace.groups.modeMarkupPercent') }}</option>
                <option value="markup_delta">{{ t('subsite.workspace.groups.modeMarkupDelta') }}</option>
                <option value="fixed">{{ t('subsite.workspace.groups.modeFixed') }}</option>
              </select>
              <input
                v-model.number="autoSyncForm.markup_value"
                type="number"
                min="0"
                :step="autoSyncForm.pricing_mode === 'markup_percent' ? '1' : '0.05'"
                class="input w-24 font-mono text-xs tabular-nums"
                :disabled="autoSyncSaving || isReadOnly"
              />
              <label
                v-if="autoSyncForm.enabled"
                class="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--muted)]"
              >
                <input
                  v-model="autoSyncForm.apply_existing"
                  type="checkbox"
                  class="checkbox"
                  :disabled="autoSyncSaving || isReadOnly"
                />
                <span>{{ t('subsite.workspace.groups.autoSyncApplyExisting') }}</span>
              </label>
              <button
                type="button"
                class="btn btn-secondary px-3 py-1.5 text-xs"
                :disabled="autoSyncSaving || isReadOnly"
                @click="saveAutoSyncRule"
              >
                {{ t('subsite.workspace.groups.autoSyncSaveBtn') }}
              </button>
            </div>
          </div>
        </div>

        <div v-if="!filteredOwnerGroups.length" class="pearl-account-surface p-8 text-center text-sm text-[var(--muted)]">
          {{ t('subsite.common.empty') }}
        </div>
        <div v-for="grp in filteredOwnerGroups" :key="grp.group_id" class="pearl-account-surface p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-sm font-semibold text-[var(--text)]">{{ grp.group_name }}</h3>
                <span
                  v-if="grp.floor_breached"
                  class="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-500"
                >
                  {{
                    t('subsite.workspace.groups.floorBreachedBadge', {
                      configured: grp.configured_rate ?? grp.rate_multiplier,
                      floor: grp.platform_base_rate,
                    })
                  }}
                </span>
              </div>
              <p class="text-xs text-[var(--muted)]">
                {{ grp.platform }} · {{ t('subsite.workspace.groups.floorLabel') }}: {{ grp.platform_base_rate }}x · {{ t('subsite.workspace.groups.capLabel') }}: {{ grp.max_allowed_rate }}x
              </p>
              <div
                v-if="grp.image_rate_independent || grp.video_rate_independent || grp.peak_rate_enabled"
                class="mt-1.5 flex flex-wrap items-center gap-1.5"
              >
                <span
                  v-if="grp.image_rate_independent"
                  class="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
                >
                  {{ t('subsite.workspace.groups.independentImageRateBadge', { rate: grp.image_rate_multiplier }) }}
                </span>
                <span
                  v-if="grp.video_rate_independent"
                  class="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
                >
                  {{ t('subsite.workspace.groups.independentVideoRateBadge', { rate: grp.video_rate_multiplier }) }}
                </span>
                <span
                  v-if="grp.peak_rate_enabled"
                  class="rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-600 dark:text-sky-400"
                >
                  {{
                    t('subsite.workspace.groups.peakRateFollowBadge', {
                      start: grp.peak_start || '--:--',
                      end: grp.peak_end || '--:--',
                      rate: grp.peak_rate_multiplier ?? 1,
                    })
                  }}
                </span>
              </div>
            </div>
            <div class="flex items-center gap-2.5 text-sm">
              <Toggle
                v-model="grp.enabled"
                :disabled="isReadOnly"
                :class="{ 'pointer-events-none opacity-50': isReadOnly }"
              />
              <span>{{ t('subsite.workspace.groups.enabledLabel') }}</span>
            </div>
          </div>
          <div class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label :for="`dist-name-${grp.group_id}`" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.groups.displayName') }}
              </label>
              <input :id="`dist-name-${grp.group_id}`" v-model="grp.display_name" type="text" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label :for="`dist-mode-${grp.group_id}`" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.groups.pricingModeLabel') }}
              </label>
              <select
                :id="`dist-mode-${grp.group_id}`"
                v-model="grp.pricing_mode"
                class="input w-full"
                :disabled="isReadOnly"
                @change="onGroupPricingModeChange(grp)"
              >
                <option value="fixed">{{ t('subsite.workspace.groups.modeFixed') }}</option>
                <option value="markup_percent">{{ t('subsite.workspace.groups.modeMarkupPercent') }}</option>
                <option value="markup_delta">{{ t('subsite.workspace.groups.modeMarkupDelta') }}</option>
              </select>
            </div>
            <div>
              <label :for="`dist-rate-${grp.group_id}`" class="mb-1 block text-xs text-[var(--muted)]">
                {{
                  normalizePricingMode(grp.pricing_mode) === 'markup_percent'
                    ? t('subsite.workspace.groups.markupPercentLabel')
                    : normalizePricingMode(grp.pricing_mode) === 'markup_delta'
                      ? t('subsite.workspace.groups.markupDeltaLabel')
                      : t('subsite.workspace.groups.rateMultiplier')
                }}
              </label>
              <input
                v-if="normalizePricingMode(grp.pricing_mode) === 'fixed'"
                :id="`dist-rate-${grp.group_id}`"
                v-model.number="grp.rate_multiplier"
                type="number"
                :min="grp.platform_base_rate"
                :max="grp.max_allowed_rate"
                step="0.001"
                class="input w-full"
                :class="{ 'border-red-500 focus:border-red-500': isGroupRateInvalid(grp) }"
                :disabled="isReadOnly"
              />
              <input
                v-else
                :id="`dist-rate-${grp.group_id}`"
                v-model.number="grp.markup_value"
                type="number"
                min="0"
                :step="normalizePricingMode(grp.pricing_mode) === 'markup_percent' ? '1' : '0.01'"
                class="input w-full"
                :class="{ 'border-red-500 focus:border-red-500': isGroupRateInvalid(grp) }"
                :disabled="isReadOnly"
                @input="syncDynamicRatePreview(grp)"
              />
              <div
                v-if="normalizePricingMode(grp.pricing_mode) !== 'fixed' && !isGroupRateInvalid(grp)"
                class="mt-1 font-mono text-[11px] text-[var(--muted)]"
              >
                {{ t('subsite.workspace.groups.effectivePreview', { rate: previewEffectiveRate(grp) }) }}
              </div>
              <div v-if="isGroupRateInvalid(grp)" class="mt-1 flex items-center justify-between gap-2 text-xs text-red-500">
                <span>{{ t('subsite.workspace.groups.rateOutOfRangeInline', { min: grp.platform_base_rate, max: grp.max_allowed_rate }) }}</span>
                <button
                  type="button"
                  class="shrink-0 underline hover:opacity-80"
                  :disabled="isReadOnly"
                  @click="resetGroupRateToFloor(grp)"
                >
                  {{ t('subsite.workspace.groups.resetToFloor') }}
                </button>
              </div>
            </div>
            <div>
              <label :for="`dist-desc-${grp.group_id}`" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.groups.description') }}
              </label>
              <input :id="`dist-desc-${grp.group_id}`" v-model="grp.description" type="text" class="input w-full" :disabled="isReadOnly" />
            </div>
          </div>
          <div class="mt-3 flex justify-end">
            <button
              type="button"
              class="btn btn-primary px-3 py-1.5 text-xs"
              :disabled="saving || isReadOnly || isGroupRateInvalid(grp)"
              :title="groupSaveDisabledReason(grp)"
              @click="saveOwnerGroup(grp)"
            >
              {{ t('subsite.common.save') }}
            </button>
          </div>
        </div>
      </section>

      <!-- Sub-tab 2: Self-Operated Groups -->
      <section v-else-if="subTab === 'selfGroups'" class="space-y-4">
        <div
          v-if="selfOperatedDisabled"
          class="pearl-callout pearl-callout--warning p-3 text-xs"
        >
          {{ t('subsite.workspace.selfOperated.disabledNotice') }}
        </div>

        <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
          <div class="text-xs text-[var(--muted)]">
            <span>{{ t('subsite.workspace.selfOperated.groupQuota') }}:</span>
            <strong class="ml-1 font-mono text-[var(--text)]">
              {{ selfOperatedGroups.length }} / {{ selfOperatedOverview?.max_groups ?? 5 }}
            </strong>
          </div>
          <button
            type="button"
            class="btn btn-primary px-3 py-1.5 text-xs"
            :disabled="saving || isReadOnly || selfOperatedDisabled || groupQuotaFull"
            :title="createSelfGroupDisabledReason"
            @click="openSelfGroupDialog()"
          >
            <Plus :size="14" />
            <span>{{ t('subsite.workspace.selfOperated.createGroupBtn') }}</span>
          </button>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.channels.selfGroupsTab')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.nameCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.platformCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.fundingModeCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.groups.rateMultiplier') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.boundAccountsCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.statusCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <template v-if="tabLoading && !selfOperatedGroups.length">
                <tr v-for="n in 3" :key="n" class="animate-pulse">
                  <td colspan="7" class="px-4 py-3.5"><div class="h-4 w-full rounded bg-gray-200/70 dark:bg-dark-700" /></td>
                </tr>
              </template>
              <tr v-else-if="!selfOperatedGroups.length">
                <td colspan="7" class="px-4 py-10 text-center">
                  <p class="text-sm text-[var(--muted)]">{{ t('subsite.common.empty') }}</p>
                  <button
                    v-if="!selfOperatedDisabled && !isReadOnly && !groupQuotaFull"
                    type="button"
                    class="btn btn-primary btn-sm mt-3"
                    @click="openSelfGroupDialog()"
                  >
                    <Plus :size="14" />
                    <span>{{ t('subsite.workspace.selfOperated.createGroupBtn') }}</span>
                  </button>
                </td>
              </tr>
              <tr v-for="g in selfOperatedGroups" :key="g.id">
                <td class="px-4 py-3">
                  <div class="font-medium text-[var(--text)]">{{ g.name }}</div>
                  <div v-if="g.description" class="text-xs text-[var(--muted)]">{{ g.description }}</div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ ownerPlatformLabel(g.platform) }}</td>
                <td class="px-4 py-3 text-xs">
                  <span
                    class="badge px-2 py-0.5 text-[11px] font-medium"
                    :class="g.self_operated_funding_mode === 'bonus_only' ? 'badge-purple' : 'badge-primary'"
                  >
                    {{
                      g.self_operated_funding_mode === 'bonus_only'
                        ? t('subsite.workspace.selfOperated.modeBonusOnly')
                        : t('subsite.workspace.selfOperated.modeBalanceOnly')
                    }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-xs tabular-nums">
                  <div>{{ g.rate_multiplier }}x</div>
                  <div
                    v-if="g.search_price_per_1k !== null && g.search_price_per_1k !== undefined"
                    class="mt-0.5 text-[11px] text-[var(--muted)]"
                  >
                    {{
                      g.search_price_per_1k === 0
                        ? t('subsite.workspace.selfOperated.searchPriceBadgeFree')
                        : t('subsite.workspace.selfOperated.searchPriceBadgeValue', { price: g.search_price_per_1k })
                    }}
                  </div>
                </td>
                <td class="px-4 py-3 font-mono text-xs">{{ g.active_account_count }} / {{ g.account_count }}</td>
                <td class="px-4 py-3 text-xs">
                  {{ g.status === 'active' ? t('subsite.common.active') : t('subsite.common.disabled') }}
                </td>
                <td class="px-4 py-3 text-right">
                  <div class="flex flex-wrap justify-end gap-1.5">
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="isReadOnly || selfOperatedDisabled"
                      :title="selfOperatedActionDisabledReason"
                      @click="openBindAccountsDialog(g)"
                    >
                      {{ t('subsite.workspace.selfOperated.bindAccountsBtn') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="isReadOnly || selfOperatedDisabled"
                      :title="selfOperatedActionDisabledReason"
                      @click="openSelfGroupDialog(g)"
                    >
                      {{ t('subsite.common.edit') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      style="color: var(--danger);"
                      :disabled="isReadOnly || selfOperatedDisabled"
                      :title="selfOperatedActionDisabledReason"
                      @click="removeSelfGroup(g)"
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

      <!-- Sub-tab 3: Self-Operated Accounts -->
      <section v-else class="space-y-4">
        <div
          v-if="selfOperatedDisabled"
          class="pearl-callout pearl-callout--warning p-3 text-xs"
        >
          {{ t('subsite.workspace.selfOperated.disabledNotice') }}
        </div>

        <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
          <div class="flex flex-wrap items-center gap-2">
            <label for="self-acc-search" class="sr-only">{{ t('subsite.workspace.selfOperated.searchAccountPlaceholder') }}</label>
            <input
              id="self-acc-search"
              v-model="accountFilters.search"
              type="text"
              class="input w-56 text-xs"
              :placeholder="t('subsite.workspace.selfOperated.searchAccountPlaceholder')"
              @keyup.enter="loadSelfAccounts()"
            />
            <select v-model="accountFilters.platform" class="input w-36 text-xs" @change="loadSelfAccounts()">
              <option value="">{{ t('subsite.workspace.groups.allPlatforms') }}</option>
              <option v-for="p in SELF_OPERATED_PLATFORMS" :key="p" :value="p">{{ ownerPlatformLabel(p) }}</option>
            </select>
            <span class="rounded-full bg-[var(--surface-soft)] px-2.5 py-0.5 font-mono text-xs text-[var(--muted)]">
              {{ selfOperatedAccounts.length }} / {{ selfOperatedOverview?.max_accounts ?? 10 }}
            </span>
          </div>
          <button
            type="button"
            class="btn btn-primary px-3 py-1.5 text-xs"
            :disabled="saving || isReadOnly || selfOperatedDisabled || accountQuotaFull"
            :title="createSelfAccountDisabledReason"
            @click="openSelfAccountDialog()"
          >
            <Plus :size="14" />
            <span>{{ t('subsite.workspace.selfOperated.createAccountBtn') }}</span>
          </button>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.channels.selfAccountsTab')"
          class="pearl-account-surface overflow-x-auto"
        >
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.nameCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.platformTypeCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.credentialCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.priorityConcCol') }}</th>
                <th class="px-4 py-3">{{ t('subsite.workspace.selfOperated.statusCol') }}</th>
                <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!selfOperatedAccounts.length">
                <td colspan="6" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="acc in selfOperatedAccounts" :key="acc.id">
                <td class="px-4 py-3">
                  <div class="font-medium text-[var(--text)]">{{ acc.name }}</div>
                  <div v-if="acc.base_url" class="font-mono text-[11px] text-[var(--muted)]">{{ acc.base_url }}</div>
                </td>
                <td class="px-4 py-3 text-xs">
                  <span class="font-mono">{{ ownerPlatformLabel(acc.platform) }}</span>
                  <span class="ml-1.5 rounded bg-[var(--surface-soft)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--muted)]">
                    {{ accountTypeLabel(acc.type) }}
                  </span>
                </td>
                <td class="px-4 py-3 font-mono text-xs text-[var(--muted)]">
                  {{ acc.masked_credential || '—' }}
                </td>
                <td class="px-4 py-3 font-mono text-xs">
                  P{{ acc.priority }} / {{ acc.concurrency }} · {{ acc.rate_multiplier }}x
                </td>
                <td class="px-4 py-3 text-xs">
                  <span :style="{ color: acc.status === 'active' && acc.schedulable ? 'var(--success)' : 'var(--warning)' }">
                    {{ acc.status === 'active' ? t('subsite.common.active') : t('subsite.common.disabled') }}
                    {{ acc.schedulable ? '' : `(${t('subsite.workspace.selfOperated.unschedulable')})` }}
                  </span>
                </td>
                <td class="px-4 py-3 text-right">
                  <div class="flex justify-end gap-1.5">
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="isReadOnly || selfOperatedDisabled"
                      :title="selfOperatedActionDisabledReason"
                      @click="openSelfAccountDialog(acc)"
                    >
                      {{ t('subsite.common.edit') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      style="color: var(--danger);"
                      :disabled="isReadOnly || selfOperatedDisabled"
                      :title="selfOperatedActionDisabledReason"
                      @click="removeSelfAccount(acc)"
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
    </div>

    <!-- Self-Operated Group Create/Edit Dialog -->
    <BaseDialog
      :show="showGroupDialog"
      :title="editingGroupId ? t('subsite.workspace.selfOperated.editGroupTitle') : t('subsite.workspace.selfOperated.createGroupBtn')"
      @close="showGroupDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label for="so-group-name" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.nameCol') }}</label>
          <input id="so-group-name" v-model="groupForm.name" type="text" class="input w-full" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="so-group-platform" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.platformCol') }}</label>
            <select id="so-group-platform" v-model="groupForm.platform" class="input w-full" :disabled="Boolean(editingGroupId)">
              <option v-for="p in SELF_OPERATED_PLATFORMS" :key="p" :value="p">{{ ownerPlatformLabel(p) }}</option>
            </select>
          </div>
          <div>
            <label for="so-group-funding" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.fundingModeCol') }}</label>
            <select id="so-group-funding" v-model="groupForm.self_operated_funding_mode" class="input w-full">
              <option value="balance_only">{{ t('subsite.workspace.selfOperated.modeBalanceOnly') }}</option>
              <option value="bonus_only">{{ t('subsite.workspace.selfOperated.modeBonusOnly') }}</option>
            </select>
          </div>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="so-group-rate" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.rateMultiplier') }}</label>
            <input id="so-group-rate" v-model.number="groupForm.rate_multiplier" type="number" min="0.01" max="1000" step="0.05" class="input w-full tabular-nums" />
          </div>
          <div>
            <label for="so-group-search-price" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.searchPriceLabel') }}</label>
            <input
              id="so-group-search-price"
              v-model="groupForm.search_price_per_1k"
              type="text"
              inputmode="decimal"
              class="input w-full font-mono text-xs tabular-nums"
              :placeholder="t('subsite.workspace.selfOperated.searchPricePlaceholder')"
            />
            <p v-if="searchPriceError" class="mt-1 text-[11px]" style="color: var(--danger);">{{ searchPriceError }}</p>
          </div>
        </div>
        <div v-if="editingGroupId">
          <label for="so-group-status" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.statusCol') }}</label>
          <select id="so-group-status" v-model="groupForm.status" class="input w-full">
            <option value="active">{{ t('subsite.common.active') }}</option>
            <option value="inactive">{{ t('subsite.common.disabled') }}</option>
          </select>
        </div>
        <div>
          <label for="so-group-desc" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.description') }}</label>
          <input id="so-group-desc" v-model="groupForm.description" type="text" class="input w-full" />
        </div>
        <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.fundingModeHint') }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showGroupDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || !groupForm.name.trim() || Boolean(searchPriceError)"
          :title="!groupForm.name.trim() ? t('subsite.workspace.channels.disabledNameRequired') : (searchPriceError || undefined)"
          @click="handleSubmitSelfGroupClick"
        >
          {{ t('subsite.common.save') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Bind Accounts to Self-Operated Group Dialog -->
    <BaseDialog
      :show="showBindDialog"
      :title="`${t('subsite.workspace.selfOperated.bindAccountsBtn')} · ${bindingGroup?.name || ''}`"
      @close="showBindDialog = false"
    >
      <div class="space-y-3">
        <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.bindAccountsHint') }}</p>
        <div v-if="!samePlatformAccounts.length" class="py-4 text-center text-xs text-[var(--muted)]">
          {{ t('subsite.common.empty') }}
        </div>
        <div v-else class="max-h-64 space-y-2 overflow-y-auto">
          <label
            v-for="acc in samePlatformAccounts"
            :key="acc.id"
            class="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-2.5 text-xs"
          >
            <div class="flex items-center gap-2">
              <input v-model="selectedAccountIds" type="checkbox" :value="acc.id" class="checkbox" />
              <span class="font-medium text-[var(--text)]">{{ acc.name }}</span>
              <span class="font-mono text-[var(--muted)]">({{ accountTypeLabel(acc.type) }})</span>
            </div>
            <span class="font-mono text-[var(--muted)]">{{ acc.masked_credential }}</span>
          </label>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showBindDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="saving" @click="submitBindAccounts">
          {{ t('subsite.common.save') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Self-Operated Account Create/Edit Dialog -->
    <BaseDialog
      :show="showAccountDialog"
      :title="editingAccountId ? t('subsite.workspace.selfOperated.editAccountTitle') : t('subsite.workspace.selfOperated.createAccountBtn')"
      width="wide"
      @close="showAccountDialog = false"
    >
      <div class="grid gap-3">
        <div class="grid gap-3 sm:grid-cols-3">
          <div>
            <label for="so-acc-name" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.nameCol') }}</label>
            <input id="so-acc-name" v-model="accountForm.name" type="text" class="input w-full" />
          </div>
          <div>
            <label for="so-acc-platform" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.platformCol') }}</label>
            <select id="so-acc-platform" v-model="accountForm.platform" class="input w-full" :disabled="Boolean(editingAccountId)">
              <option v-for="p in SELF_OPERATED_PLATFORMS" :key="p" :value="p">{{ ownerPlatformLabel(p) }}</option>
            </select>
          </div>
          <div>
            <label for="so-acc-type" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.accountTypeLabel') }}</label>
            <select id="so-acc-type" v-model="accountForm.type" class="input w-full" :disabled="Boolean(editingAccountId)">
              <option v-for="tp in SELF_OPERATED_TYPES" :key="tp" :value="tp">{{ accountTypeLabel(tp) }}</option>
            </select>
          </div>
        </div>

        <div class="grid gap-3 sm:grid-cols-3">
          <div>
            <label for="so-acc-priority" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.priorityLabel') }}</label>
            <input id="so-acc-priority" v-model.number="accountForm.priority" type="number" min="0" max="1000" class="input w-full" />
            <p class="mt-1 text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.priorityHint') }}</p>
          </div>
          <div>
            <label for="so-acc-conc" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.concurrencyLabel') }}</label>
            <input id="so-acc-conc" v-model.number="accountForm.concurrency" type="number" min="1" max="1000" class="input w-full" />
          </div>
          <div>
            <label for="so-acc-rate" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.upstreamRateLabel') }}</label>
            <input id="so-acc-rate" v-model.number="accountForm.rate_multiplier" type="number" min="0.01" max="100" step="0.05" class="input w-full" />
            <p class="mt-1 text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.upstreamRateHint') }}</p>
          </div>
        </div>

        <div v-if="editingAccountId" class="grid gap-3 sm:grid-cols-2">
          <div>
            <label for="so-acc-status" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.statusCol') }}</label>
            <select id="so-acc-status" v-model="accountForm.status" class="input w-full">
              <option value="active">{{ t('subsite.common.active') }}</option>
              <option value="disabled">{{ t('subsite.common.disabled') }}</option>
            </select>
          </div>
          <div class="flex items-center gap-2 pt-5 text-xs">
            <Toggle v-model="accountForm.schedulable" />
            <span>{{ t('subsite.workspace.selfOperated.schedulableLabel') }}</span>
          </div>
        </div>

        <!-- Credential fields by type -->
        <div class="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
          <p class="text-xs font-semibold text-[var(--text)]">{{ t('subsite.workspace.selfOperated.credentialsSection') }}</p>
          <p v-if="editingAccountId" class="text-[11px] text-[var(--muted)]">
            {{ t('subsite.workspace.selfOperated.editCredentialHint') }}
          </p>

          <template v-if="accountForm.type === 'apikey' || accountForm.type === 'upstream'">
            <div>
              <label for="so-acc-base-url" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credBaseUrlLabel') }}</label>
              <input id="so-acc-base-url" v-model="accountForm.base_url" type="url" class="input w-full font-mono text-xs" placeholder="https://api.example.com" />
            </div>
            <div>
              <label for="so-acc-api-key" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credApiKeyLabel') }}</label>
              <input id="so-acc-api-key" v-model="accountForm.api_key" type="password" autocomplete="off" class="input w-full font-mono text-xs" placeholder="sk-..." />
            </div>
          </template>

          <template v-else-if="accountForm.type === 'oauth' || accountForm.type === 'setup-token'">
            <div>
              <label for="so-acc-access-token" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credAccessTokenLabel') }}</label>
              <input id="so-acc-access-token" v-model="accountForm.access_token" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
            </div>
            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <label for="so-acc-refresh-token" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credRefreshTokenLabel') }}</label>
                <input id="so-acc-refresh-token" v-model="accountForm.refresh_token" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
              </div>
              <div>
                <label for="so-acc-session-key" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credSessionKeyLabel') }}</label>
                <input id="so-acc-session-key" v-model="accountForm.session_key" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
              </div>
            </div>
          </template>

          <template v-else-if="accountForm.type === 'bedrock'">
            <div class="grid gap-3 sm:grid-cols-2">
              <div>
                <label for="so-acc-region" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credAwsRegionLabel') }}</label>
                <input id="so-acc-region" v-model="accountForm.region" type="text" class="input w-full font-mono text-xs" placeholder="us-east-1" />
              </div>
              <div>
                <label for="so-acc-auth-mode" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credAuthModeLabel') }}</label>
                <select id="so-acc-auth-mode" v-model="accountForm.auth_mode" class="input w-full text-xs">
                  <option value="aksk">AK / SK</option>
                  <option value="apikey">{{ t('subsite.workspace.selfOperated.credBedrockApiKeyLabel') }}</option>
                </select>
              </div>
            </div>
            <template v-if="accountForm.auth_mode === 'apikey'">
              <div>
                <label for="so-acc-bedrock-apikey" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credBedrockApiKeyLabel') }}</label>
                <input id="so-acc-bedrock-apikey" v-model="accountForm.api_key" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
              </div>
            </template>
            <template v-else>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label for="so-acc-ak" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credAccessKeyIdLabel') }}</label>
                  <input id="so-acc-ak" v-model="accountForm.access_key_id" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
                </div>
                <div>
                  <label for="so-acc-sk" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.selfOperated.credSecretAccessKeyLabel') }}</label>
                  <input id="so-acc-sk" v-model="accountForm.secret_access_key" type="password" autocomplete="off" class="input w-full font-mono text-xs" />
                </div>
              </div>
            </template>
          </template>
        </div>

        <div>
          <label for="so-acc-notes" class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.notesLabel') }}</label>
          <input id="so-acc-notes" v-model="accountForm.notes" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="showAccountDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="saving || !accountForm.name.trim()"
          :title="!accountForm.name.trim() ? t('subsite.workspace.channels.disabledNameRequired') : undefined"
          @click="submitSelfAccount"
        >
          {{ t('subsite.common.save') }}
        </button>
      </template>
    </BaseDialog>

    <ConfirmDialog
      :show="Boolean(pendingDeleteGroup)"
      :title="t('subsite.common.delete')"
      :message="pendingDeleteGroup ? t('subsite.workspace.selfOperated.deleteGroupConfirm', { name: pendingDeleteGroup.name }) : ''"
      :confirm-text="t('subsite.common.delete')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmRemoveSelfGroup"
      @cancel="pendingDeleteGroup = null"
    />

    <ConfirmDialog
      :show="Boolean(pendingDeleteAccount)"
      :title="t('subsite.common.delete')"
      :message="pendingDeleteAccount ? t('subsite.workspace.selfOperated.deleteAccountConfirm', { name: pendingDeleteAccount.name }) : ''"
      :confirm-text="t('subsite.common.delete')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmRemoveSelfAccount"
      @cancel="pendingDeleteAccount = null"
    />

    <ConfirmDialog
      data-testid="funding-mode-flip-confirm"
      :show="showFundingModeFlipConfirm"
      :title="t('subsite.workspace.selfOperated.fundingModeFlipTitle')"
      :message="fundingModeFlipMessage"
      :confirm-text="t('subsite.common.confirm')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmFundingModeFlip"
      @cancel="showFundingModeFlipConfirm = false"
    />

    <ConfirmDialog
      data-testid="unsaved-tab-switch-confirm"
      :show="Boolean(pendingTabSwitch)"
      :title="t('subsite.workspace.channels.unsavedSwitchTitle')"
      :message="t('subsite.workspace.channels.unsavedSwitchMessage', { count: dirtyOwnerGroups.length })"
      :confirm-text="t('subsite.common.confirm')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmSwitchSubTab"
      @cancel="pendingTabSwitch = null"
    />
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus } from '@lucide/vue'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI, {
  type SelfOperatedFundingMode,
  type SubsiteGroupConfigView,
  type SubsitePricingMode,
  type SubsiteSelfOperatedAccountItem,
  type SubsiteSelfOperatedGroupItem,
} from '@/api/subsiteAdmin'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const SELF_OPERATED_PLATFORMS = ['anthropic', 'openai', 'gemini', 'antigravity', 'grok'] as const
const SELF_OPERATED_TYPES = ['apikey', 'upstream', 'oauth', 'setup-token', 'bedrock'] as const

const { t } = useI18n()
const appStore = useAppStore()
const { overview, selfOperatedOverview, isReadOnly, loadOverview } = useSubsiteWorkspace()

type ChannelsSubTab = 'distribution' | 'selfGroups' | 'selfAccounts'
const appInstance = getCurrentInstance()
function resolveInitialChannelTab(): ChannelsSubTab {
  const raw =
    (appInstance?.appContext.config.globalProperties.$route as { query?: Record<string, unknown> } | undefined)?.query?.tab ??
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null)
  if (raw === 'selfGroups' || raw === 'selfAccounts' || raw === 'distribution') return raw
  return 'distribution'
}
const subTab = ref<ChannelsSubTab>(resolveInitialChannelTab())
const tabLoading = ref(false)
const saving = ref(false)
const pendingDeleteGroup = ref<SubsiteSelfOperatedGroupItem | null>(null)
const pendingDeleteAccount = ref<SubsiteSelfOperatedAccountItem | null>(null)
const pendingTabSwitch = ref<ChannelsSubTab | null>(null)
const showFundingModeFlipConfirm = ref(false)
const originalGroupFundingMode = ref<SelfOperatedFundingMode>('balance_only')

// Distribution Groups (L1)
const ownerGroups = ref<SubsiteGroupConfigView[]>([])
const ownerGroupsSnapshot = ref<
  Record<
    number,
    {
      enabled: boolean
      display_name: string
      description: string
      pricing_mode: SubsitePricingMode
      markup_value: number
      rate_multiplier: number
      sort_order: number
    }
  >
>({})
const ownerGroupPlatformFilter = ref<string>('all')
const ownerGroupSearch = ref('')
const autoFollowSaving = ref(false)
const rateHintsSaving = ref(false)
const autoSyncSaving = ref(false)
const autoSyncForm = reactive<{
  enabled: boolean
  pricing_mode: SubsitePricingMode
  markup_value: number
  apply_existing: boolean
}>({
  enabled: false,
  pricing_mode: 'markup_percent',
  markup_value: 0,
  apply_existing: false,
})
const bulkPricingMode = ref<SubsitePricingMode>('markup_percent')
const bulkMarkupValue = ref<number>(15)

watch(
  () => overview.value?.subsite?.group_auto_sync_rule,
  (rule) => {
    if (!rule) return
    autoSyncForm.enabled = Boolean(rule.enabled)
    autoSyncForm.pricing_mode = normalizePricingMode(rule.pricing_mode)
    autoSyncForm.markup_value = Number(rule.markup_value ?? 0)
  },
  { immediate: true },
)

// Self-Operated Groups & Accounts
const selfOperatedGroups = ref<SubsiteSelfOperatedGroupItem[]>([])
const selfOperatedAccounts = ref<SubsiteSelfOperatedAccountItem[]>([])
const accountFilters = reactive({ search: '', platform: '' })

const selfOperatedDisabled = computed(() => !selfOperatedOverview.value?.self_operated_enabled)
const groupQuotaFull = computed(
  () => Boolean(selfOperatedOverview.value && selfOperatedGroups.value.length >= selfOperatedOverview.value.max_groups),
)
const accountQuotaFull = computed(
  () => Boolean(selfOperatedOverview.value && selfOperatedAccounts.value.length >= selfOperatedOverview.value.max_accounts),
)
const batchDistributionDisabledReason = computed<string | undefined>(() => {
  if (isReadOnly.value) return t('subsite.workspace.channels.disabledReadOnly')
  if (!filteredOwnerGroups.value.length) return t('subsite.workspace.channels.disabledNoMatchingGroups')
  return undefined
})
const selfOperatedActionDisabledReason = computed<string | undefined>(() => {
  if (isReadOnly.value) return t('subsite.workspace.channels.disabledReadOnly')
  if (selfOperatedDisabled.value) return t('subsite.workspace.selfOperated.disabledNotice')
  return undefined
})
const createSelfGroupDisabledReason = computed<string | undefined>(() => {
  if (selfOperatedActionDisabledReason.value) return selfOperatedActionDisabledReason.value
  if (groupQuotaFull.value) return t('subsite.workspace.channels.disabledGroupQuotaFull')
  return undefined
})
const createSelfAccountDisabledReason = computed<string | undefined>(() => {
  if (selfOperatedActionDisabledReason.value) return selfOperatedActionDisabledReason.value
  if (accountQuotaFull.value) return t('subsite.workspace.channels.disabledAccountQuotaFull')
  return undefined
})
function groupSaveDisabledReason(grp: SubsiteGroupConfigView): string | undefined {
  if (isReadOnly.value) return t('subsite.workspace.channels.disabledReadOnly')
  if (isGroupRateInvalid(grp)) return t('subsite.workspace.channels.disabledRateInvalid')
  return undefined
}
const fundingModeLabel = (mode: SelfOperatedFundingMode): string =>
  mode === 'bonus_only'
    ? t('subsite.workspace.selfOperated.modeBonusOnly')
    : t('subsite.workspace.selfOperated.modeBalanceOnly')
const fundingModeFlipMessage = computed(() =>
  t('subsite.workspace.selfOperated.fundingModeFlipMessage', {
    name: groupForm.name.trim(),
    from: fundingModeLabel(originalGroupFundingMode.value),
    to: fundingModeLabel(groupForm.self_operated_funding_mode),
  }),
)

// Dialog states
const showGroupDialog = ref(false)
const editingGroupId = ref<number | null>(null)
const groupForm = reactive({
  name: '',
  description: '',
  platform: 'anthropic',
  rate_multiplier: 1,
  search_price_per_1k: '',
  self_operated_funding_mode: 'balance_only' as SelfOperatedFundingMode,
  status: 'active',
})

const searchPriceError = computed(() => {
  const raw = groupForm.search_price_per_1k.trim()
  if (!raw) return ''
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999999) {
    return t('subsite.workspace.selfOperated.searchPriceInvalid')
  }
  return ''
})

const showBindDialog = ref(false)
const bindingGroup = ref<SubsiteSelfOperatedGroupItem | null>(null)
const selectedAccountIds = ref<number[]>([])

const samePlatformAccounts = computed(() => {
  if (!bindingGroup.value) return []
  return selfOperatedAccounts.value.filter((a) => a.platform === bindingGroup.value!.platform)
})

const showAccountDialog = ref(false)
const editingAccountId = ref<number | null>(null)
const originalBaseUrl = ref('')
const accountForm = reactive({
  name: '',
  platform: 'anthropic',
  type: 'apikey',
  status: 'active',
  schedulable: true,
  priority: 10,
  concurrency: 5,
  rate_multiplier: 1,
  notes: '',
  base_url: '',
  api_key: '',
  access_token: '',
  refresh_token: '',
  session_key: '',
  region: 'us-east-1',
  auth_mode: 'aksk',
  access_key_id: '',
  secret_access_key: '',
})

function ownerPlatformLabel(raw: string): string {
  const key = (raw || '').trim().toLowerCase()
  const labels: Record<string, string> = {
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
  return labels[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Other')
}

function accountTypeLabel(type: string): string {
  const map: Record<string, string> = {
    apikey: 'API Key',
    upstream: 'Upstream',
    oauth: 'OAuth',
    'setup-token': 'Setup Token',
    bedrock: 'Bedrock',
  }
  return map[type] || type
}

function normalizePricingMode(mode?: string): SubsitePricingMode {
  if (mode === 'markup_percent' || mode === 'markup_delta') return mode
  return 'fixed'
}

function quantizeRate(val: number): number {
  return Math.round(val * 10000) / 10000
}

function previewEffectiveRate(grp: SubsiteGroupConfigView): number {
  const floor = Number(grp.platform_base_rate) || 0
  const mode = normalizePricingMode(grp.pricing_mode)
  if (mode === 'markup_percent') {
    const pct = Number(grp.markup_value)
    if (!Number.isFinite(pct) || pct < 0 || pct > 10000) return Number.NaN
    return quantizeRate(floor * (1 + pct / 100))
  }
  if (mode === 'markup_delta') {
    const delta = Number(grp.markup_value)
    if (!Number.isFinite(delta) || delta < 0) return Number.NaN
    return quantizeRate(floor + delta)
  }
  return Number(grp.rate_multiplier)
}

function syncDynamicRatePreview(grp: SubsiteGroupConfigView): void {
  const val = previewEffectiveRate(grp)
  if (Number.isFinite(val) && val > 0) {
    grp.rate_multiplier = val
  }
}

function onGroupPricingModeChange(grp: SubsiteGroupConfigView): void {
  const mode = normalizePricingMode(grp.pricing_mode)
  grp.pricing_mode = mode
  const floor = Number(grp.platform_base_rate) || 0
  const cur = Number(grp.rate_multiplier) || floor
  if (mode === 'markup_percent') {
    const pct = floor > 0 && cur > floor ? Math.round(((cur - floor) / floor) * 10000) / 100 : 0
    grp.markup_value = Math.max(0, pct)
    syncDynamicRatePreview(grp)
  } else if (mode === 'markup_delta') {
    const delta = cur > floor ? quantizeRate(cur - floor) : 0
    grp.markup_value = Math.max(0, delta)
    syncDynamicRatePreview(grp)
  } else {
    grp.rate_multiplier = Number.isFinite(cur) && cur > 0 ? cur : floor
    grp.markup_value = 0
  }
}

function resetGroupRateToFloor(grp: SubsiteGroupConfigView): void {
  const mode = normalizePricingMode(grp.pricing_mode)
  if (mode === 'markup_percent' || mode === 'markup_delta') {
    grp.markup_value = 0
  }
  grp.rate_multiplier = grp.platform_base_rate
}

function onBulkPricingModeChange(): void {
  if (bulkPricingMode.value === 'markup_percent') {
    bulkMarkupValue.value = 15
  } else if (bulkPricingMode.value === 'markup_delta') {
    bulkMarkupValue.value = 0.15
  }
}

function applyBulkPricingToFiltered(): void {
  const targets = filteredOwnerGroups.value
  if (!targets.length || isReadOnly.value) return
  const mode = bulkPricingMode.value
  const rawVal = Number(bulkMarkupValue.value)
  if (mode !== 'fixed' && (!Number.isFinite(rawVal) || rawVal < 0)) {
    return
  }
  for (const grp of targets) {
    if (mode === 'fixed') {
      const eff = previewEffectiveRate(grp)
      grp.pricing_mode = 'fixed'
      grp.markup_value = 0
      grp.rate_multiplier = Number.isFinite(eff) && eff > 0 ? eff : grp.platform_base_rate
    } else {
      grp.pricing_mode = mode
      grp.markup_value = rawVal
      syncDynamicRatePreview(grp)
    }
  }
  appStore.showSuccess(t('subsite.workspace.groups.batchPricingApplied', { count: targets.length }))
}

async function toggleAutoFollowMainIncrease(enabled: boolean): Promise<void> {
  if (isReadOnly.value || autoFollowSaving.value || !overview.value) return
  const prev = Boolean(overview.value.subsite.auto_follow_main_price_increase)
  // 0ms 乐观切换 + 撤销与失败回滚
  overview.value.subsite.auto_follow_main_price_increase = enabled
  autoFollowSaving.value = true
  try {
    await subsiteAdminAPI.updateBrand({ auto_follow_main_price_increase: enabled })
    if (typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: t('subsite.workspace.groups.autoFollowSaved'),
        duration: 5000,
        onUndo: async () => {
          if (overview.value) overview.value.subsite.auto_follow_main_price_increase = prev
          try {
            await subsiteAdminAPI.updateBrand({ auto_follow_main_price_increase: prev })
          } catch (err) {
            if (overview.value) overview.value.subsite.auto_follow_main_price_increase = enabled
            appStore.showError(extractApiErrorMessage(err, 'Failed to revert auto-follow setting'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('subsite.workspace.groups.autoFollowSaved'))
    }
  } catch (err) {
    if (overview.value) overview.value.subsite.auto_follow_main_price_increase = prev
    appStore.showError(extractApiErrorMessage(err, 'Failed to update auto-follow setting'))
  } finally {
    autoFollowSaving.value = false
  }
}

async function toggleShowRateChangeHints(enabled: boolean): Promise<void> {
  if (isReadOnly.value || rateHintsSaving.value || !overview.value) return
  const prev = overview.value.subsite.show_rate_change_hints ?? true
  overview.value.subsite.show_rate_change_hints = enabled
  rateHintsSaving.value = true
  try {
    await subsiteAdminAPI.updateBrand({ show_rate_change_hints: enabled })
    if (typeof appStore.showUndoToast === 'function') {
      appStore.showUndoToast({
        type: 'success',
        message: t('subsite.workspace.groups.rateHintsSaved'),
        duration: 5000,
        onUndo: async () => {
          if (overview.value) overview.value.subsite.show_rate_change_hints = prev
          try {
            await subsiteAdminAPI.updateBrand({ show_rate_change_hints: prev })
          } catch (err) {
            if (overview.value) overview.value.subsite.show_rate_change_hints = enabled
            appStore.showError(extractApiErrorMessage(err, 'Failed to revert rate-change hint setting'))
          }
        },
      })
    } else {
      appStore.showSuccess(t('subsite.workspace.groups.rateHintsSaved'))
    }
  } catch (err) {
    if (overview.value) overview.value.subsite.show_rate_change_hints = prev
    appStore.showError(extractApiErrorMessage(err, 'Failed to update rate-change hint setting'))
  } finally {
    rateHintsSaving.value = false
  }
}

function onAutoSyncPricingModeChange(): void {
  if (!Number.isFinite(autoSyncForm.markup_value) || autoSyncForm.markup_value < 0) {
    autoSyncForm.markup_value = 0
  }
}

async function saveAutoSyncRule(): Promise<void> {
  if (isReadOnly.value || autoSyncSaving.value || !overview.value) return
  const rawVal = Number(autoSyncForm.markup_value)
  if (!Number.isFinite(rawVal) || rawVal < 0) {
    appStore.showError(t('subsite.workspace.groups.autoSyncValueInvalid'))
    return
  }
  autoSyncSaving.value = true
  try {
    const res = await subsiteAdminAPI.updateGroupAutoSyncRule({
      enabled: autoSyncForm.enabled,
      pricing_mode: autoSyncForm.pricing_mode,
      markup_value: rawVal,
      apply_existing: autoSyncForm.enabled && autoSyncForm.apply_existing,
    })
    overview.value.subsite.group_auto_sync_rule = res.rule
    autoSyncForm.enabled = res.rule.enabled
    autoSyncForm.pricing_mode = normalizePricingMode(res.rule.pricing_mode)
    autoSyncForm.markup_value = Number(res.rule.markup_value ?? 0)
    if (autoSyncForm.apply_existing || res.added_count > 0) {
      appStore.showSuccess(
        t('subsite.workspace.groups.autoSyncSavedWithCounts', {
          added: res.added_count,
          skipped: res.skipped_count,
        }),
      )
      await loadDistributionGroups()
    } else {
      appStore.showSuccess(t('subsite.workspace.groups.autoSyncSaved'))
    }
    autoSyncForm.apply_existing = false
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save auto-sync rule'))
  } finally {
    autoSyncSaving.value = false
  }
}

function setOwnerGroupsList(list: SubsiteGroupConfigView[]): void {
  const normalized = list.map((g) => ({
    ...g,
    pricing_mode: normalizePricingMode(g.pricing_mode),
    markup_value: Number(g.markup_value ?? 0),
  }))
  ownerGroups.value = normalized
  const snap: Record<
    number,
    {
      enabled: boolean
      display_name: string
      description: string
      pricing_mode: SubsitePricingMode
      markup_value: number
      rate_multiplier: number
      sort_order: number
    }
  > = {}
  for (const g of normalized) {
    snap[g.group_id] = {
      enabled: g.enabled,
      display_name: g.display_name,
      description: g.description,
      pricing_mode: normalizePricingMode(g.pricing_mode),
      markup_value: Number(g.markup_value ?? 0),
      rate_multiplier: g.rate_multiplier,
      sort_order: g.sort_order,
    }
  }
  ownerGroupsSnapshot.value = snap
}

const ownerGroupPlatformStats = computed(() => {
  const map = new Map<string, { platform: string; label: string; total: number; enabled: number }>()
  for (const g of ownerGroups.value) {
    const key = (g.platform || '').trim().toLowerCase() || 'other'
    let entry = map.get(key)
    if (!entry) {
      entry = { platform: key, label: ownerPlatformLabel(key), total: 0, enabled: 0 }
      map.set(key, entry)
    }
    entry.total++
    if (g.enabled) entry.enabled++
  }
  return Array.from(map.values()).sort((a, b) => a.platform.localeCompare(b.platform))
})

const filteredOwnerGroups = computed(() => {
  const q = ownerGroupSearch.value.trim().toLowerCase()
  return ownerGroups.value.filter((g) => {
    const p = (g.platform || '').trim().toLowerCase() || 'other'
    if (ownerGroupPlatformFilter.value !== 'all' && p !== ownerGroupPlatformFilter.value) return false
    if (!q) return true
    return g.group_name.toLowerCase().includes(q) || g.display_name.toLowerCase().includes(q) || p.includes(q)
  })
})

const dirtyOwnerGroups = computed(() =>
  ownerGroups.value.filter((g) => {
    const orig = ownerGroupsSnapshot.value[g.group_id]
    if (!orig) return false
    return (
      g.enabled !== orig.enabled ||
      g.display_name !== orig.display_name ||
      g.description !== orig.description ||
      normalizePricingMode(g.pricing_mode) !== orig.pricing_mode ||
      Number(g.markup_value ?? 0) !== orig.markup_value ||
      g.rate_multiplier !== orig.rate_multiplier ||
      g.sort_order !== orig.sort_order
    )
  }),
)

async function loadDistributionGroups(): Promise<void> {
  setOwnerGroupsList(await subsiteAdminAPI.listGroups())
}

async function loadSelfGroups(): Promise<void> {
  selfOperatedGroups.value = await subsiteAdminAPI.listSelfOperatedGroups()
}

async function loadSelfAccounts(): Promise<void> {
  const res = await subsiteAdminAPI.listSelfOperatedAccounts({
    page: 1,
    page_size: 100,
    platform: accountFilters.platform,
    search: accountFilters.search.trim(),
  })
  selfOperatedAccounts.value = res.items || []
}

function requestSwitchSubTab(tab: ChannelsSubTab): void {
  if (tab === subTab.value) return
  if (subTab.value === 'distribution' && dirtyOwnerGroups.value.length > 0) {
    pendingTabSwitch.value = tab
    return
  }
  void switchSubTab(tab)
}

function confirmSwitchSubTab(): void {
  const target = pendingTabSwitch.value
  pendingTabSwitch.value = null
  if (target) {
    void switchSubTab(target)
  }
}

async function switchSubTab(tab: ChannelsSubTab): Promise<void> {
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
  tabLoading.value = true
  try {
    if (tab === 'distribution') {
      await loadDistributionGroups()
    } else if (tab === 'selfGroups') {
      await Promise.all([loadSelfGroups(), loadSelfAccounts()])
    } else {
      await loadSelfAccounts()
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load channel data'))
  } finally {
    tabLoading.value = false
  }
}

async function refreshAll(): Promise<void> {
  await loadOverview()
  if (overview.value) {
    await switchSubTab(subTab.value)
  }
}

function isGroupRateInvalid(grp: SubsiteGroupConfigView): boolean {
  const val = previewEffectiveRate(grp)
  const min = Number(grp.platform_base_rate)
  const max = Number(grp.max_allowed_rate)
  if (!Number.isFinite(val) || val <= 0) return true
  if (val + 1e-9 < min) return true
  if (max > 0 && val - 1e-9 > max) return true
  return false
}

async function saveOwnerGroup(grp: SubsiteGroupConfigView): Promise<void> {
  if (isGroupRateInvalid(grp)) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: grp.display_name || grp.group_name,
        min: grp.platform_base_rate,
        max: grp.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    const mode = normalizePricingMode(grp.pricing_mode)
    await subsiteAdminAPI.upsertGroup(grp.group_id, {
      enabled: grp.enabled,
      display_name: grp.display_name,
      description: grp.description,
      pricing_mode: mode,
      markup_value: mode === 'fixed' ? 0 : Number(grp.markup_value ?? 0),
      rate_multiplier: previewEffectiveRate(grp),
      sort_order: grp.sort_order,
    })
    appStore.showSuccess(t('subsite.workspace.groups.saveSuccess'))
    await loadDistributionGroups()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save group pricing'))
  } finally {
    saving.value = false
  }
}

async function batchToggleOwnerGroups(targets: SubsiteGroupConfigView[], enabled: boolean): Promise<void> {
  if (!targets.length || isReadOnly.value) return
  const invalid = targets.find(isGroupRateInvalid)
  if (invalid) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: invalid.display_name || invalid.group_name,
        min: invalid.platform_base_rate,
        max: invalid.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    const updated = await subsiteAdminAPI.batchUpsertGroups(
      targets.map((grp) => {
        const mode = normalizePricingMode(grp.pricing_mode)
        return {
          group_id: grp.group_id,
          enabled,
          display_name: grp.display_name,
          description: grp.description,
          pricing_mode: mode,
          markup_value: mode === 'fixed' ? 0 : Number(grp.markup_value ?? 0),
          rate_multiplier: previewEffectiveRate(grp),
          sort_order: grp.sort_order,
        }
      }),
    )
    setOwnerGroupsList(updated)
    appStore.showSuccess(t('subsite.workspace.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to batch update group pricing'))
  } finally {
    saving.value = false
  }
}

async function saveAllDirtyOwnerGroups(): Promise<void> {
  const targets = dirtyOwnerGroups.value
  if (!targets.length || isReadOnly.value) return
  const invalid = targets.find(isGroupRateInvalid)
  if (invalid) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: invalid.display_name || invalid.group_name,
        min: invalid.platform_base_rate,
        max: invalid.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    const updated = await subsiteAdminAPI.batchUpsertGroups(
      targets.map((grp) => {
        const mode = normalizePricingMode(grp.pricing_mode)
        return {
          group_id: grp.group_id,
          enabled: grp.enabled,
          display_name: grp.display_name,
          description: grp.description,
          pricing_mode: mode,
          markup_value: mode === 'fixed' ? 0 : Number(grp.markup_value ?? 0),
          rate_multiplier: previewEffectiveRate(grp),
          sort_order: grp.sort_order,
        }
      }),
    )
    setOwnerGroupsList(updated)
    appStore.showSuccess(t('subsite.workspace.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save modified group pricing'))
  } finally {
    saving.value = false
  }
}

function openSelfGroupDialog(group?: SubsiteSelfOperatedGroupItem): void {
  if (group) {
    editingGroupId.value = group.id
    groupForm.name = group.name
    groupForm.description = group.description || ''
    groupForm.platform = group.platform
    groupForm.rate_multiplier = group.rate_multiplier
    groupForm.search_price_per_1k =
      group.search_price_per_1k !== null && group.search_price_per_1k !== undefined
        ? String(group.search_price_per_1k)
        : ''
    const mode: SelfOperatedFundingMode =
      group.self_operated_funding_mode === 'bonus_only' ? 'bonus_only' : 'balance_only'
    groupForm.self_operated_funding_mode = mode
    originalGroupFundingMode.value = mode
    groupForm.status = group.status || 'active'
  } else {
    editingGroupId.value = null
    groupForm.name = ''
    groupForm.description = ''
    groupForm.platform = 'anthropic'
    groupForm.rate_multiplier = 1
    groupForm.search_price_per_1k = ''
    groupForm.self_operated_funding_mode = 'balance_only'
    originalGroupFundingMode.value = 'balance_only'
    groupForm.status = 'active'
  }
  showGroupDialog.value = true
}

function handleSubmitSelfGroupClick(): void {
  if (
    editingGroupId.value &&
    originalGroupFundingMode.value !== groupForm.self_operated_funding_mode
  ) {
    showFundingModeFlipConfirm.value = true
    return
  }
  void submitSelfGroup()
}

function confirmFundingModeFlip(): void {
  showFundingModeFlipConfirm.value = false
  void submitSelfGroup()
}

async function submitSelfGroup(): Promise<void> {
  if (searchPriceError.value) {
    appStore.showError(searchPriceError.value)
    return
  }
  const trimmedSearchPrice = groupForm.search_price_per_1k.trim()
  const searchPricePayload = trimmedSearchPrice === '' ? null : Number(trimmedSearchPrice)
  saving.value = true
  try {
    if (editingGroupId.value) {
      await subsiteAdminAPI.updateSelfOperatedGroup(editingGroupId.value, {
        name: groupForm.name.trim(),
        description: groupForm.description.trim(),
        status: groupForm.status,
        rate_multiplier: groupForm.rate_multiplier,
        search_price_per_1k: searchPricePayload,
        self_operated_funding_mode: groupForm.self_operated_funding_mode,
      })
    } else {
      await subsiteAdminAPI.createSelfOperatedGroup({
        name: groupForm.name.trim(),
        description: groupForm.description.trim(),
        platform: groupForm.platform,
        rate_multiplier: groupForm.rate_multiplier,
        search_price_per_1k: searchPricePayload,
        self_operated_funding_mode: groupForm.self_operated_funding_mode,
      })
    }
    showGroupDialog.value = false
    appStore.showSuccess(t('subsite.workspace.selfOperated.groupSaved'))
    await Promise.all([loadSelfGroups(), loadOverview()])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save self-operated group'))
  } finally {
    saving.value = false
  }
}

function removeSelfGroup(g: SubsiteSelfOperatedGroupItem): void {
  pendingDeleteGroup.value = g
}

async function confirmRemoveSelfGroup(): Promise<void> {
  const g = pendingDeleteGroup.value
  if (!g) return
  pendingDeleteGroup.value = null
  const prevGroups = [...selfOperatedGroups.value]
  selfOperatedGroups.value = prevGroups.filter((item) => item.id !== g.id)
  try {
    await subsiteAdminAPI.deleteSelfOperatedGroup(g.id)
    appStore.showSuccess(t('subsite.workspace.selfOperated.groupDeleted'))
    await loadOverview()
  } catch (err) {
    selfOperatedGroups.value = prevGroups
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete self-operated group'))
  }
}

async function openBindAccountsDialog(g: SubsiteSelfOperatedGroupItem): Promise<void> {
  bindingGroup.value = g
  selectedAccountIds.value = [...(g.account_ids || [])]
  if (!selfOperatedAccounts.value.length) {
    await loadSelfAccounts()
  }
  showBindDialog.value = true
}

async function submitBindAccounts(): Promise<void> {
  if (!bindingGroup.value) return
  saving.value = true
  try {
    await subsiteAdminAPI.bindSelfOperatedGroupAccounts(bindingGroup.value.id, selectedAccountIds.value)
    showBindDialog.value = false
    appStore.showSuccess(t('subsite.workspace.selfOperated.groupSaved'))
    await loadSelfGroups()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to bind accounts'))
  } finally {
    saving.value = false
  }
}

function openSelfAccountDialog(acc?: SubsiteSelfOperatedAccountItem): void {
  if (acc) {
    editingAccountId.value = acc.id
    originalBaseUrl.value = acc.base_url || ''
    accountForm.name = acc.name
    accountForm.platform = acc.platform
    accountForm.type = acc.type
    accountForm.status = acc.status || 'active'
    accountForm.schedulable = acc.schedulable
    accountForm.priority = acc.priority
    accountForm.concurrency = acc.concurrency
    accountForm.rate_multiplier = acc.rate_multiplier
    accountForm.notes = acc.notes || ''
    accountForm.base_url = acc.base_url || ''
    accountForm.region = acc.region || 'us-east-1'
    accountForm.auth_mode = acc.auth_mode || 'aksk'
  } else {
    editingAccountId.value = null
    originalBaseUrl.value = ''
    accountForm.name = ''
    accountForm.platform = 'anthropic'
    accountForm.type = 'apikey'
    accountForm.status = 'active'
    accountForm.schedulable = true
    accountForm.priority = 10
    accountForm.concurrency = 5
    accountForm.rate_multiplier = 1
    accountForm.notes = ''
    accountForm.base_url = ''
    accountForm.region = 'us-east-1'
    accountForm.auth_mode = 'aksk'
  }
  accountForm.api_key = ''
  accountForm.access_token = ''
  accountForm.refresh_token = ''
  accountForm.session_key = ''
  accountForm.access_key_id = ''
  accountForm.secret_access_key = ''
  showAccountDialog.value = true
}

function buildCredentialsPayload(): Record<string, unknown> {
  const creds: Record<string, unknown> = {}
  const tp = accountForm.type
  if (tp === 'apikey' || tp === 'upstream') {
    if (accountForm.base_url.trim()) creds.base_url = accountForm.base_url.trim()
    if (accountForm.api_key.trim()) creds.api_key = accountForm.api_key.trim()
  } else if (tp === 'oauth' || tp === 'setup-token') {
    if (accountForm.access_token.trim()) creds.access_token = accountForm.access_token.trim()
    if (accountForm.refresh_token.trim()) creds.refresh_token = accountForm.refresh_token.trim()
    if (accountForm.session_key.trim()) creds.session_key = accountForm.session_key.trim()
  } else if (tp === 'bedrock') {
    if (accountForm.region.trim()) creds.region = accountForm.region.trim()
    creds.auth_mode = accountForm.auth_mode
    if (accountForm.auth_mode === 'apikey') {
      if (accountForm.api_key.trim()) creds.api_key = accountForm.api_key.trim()
    } else {
      if (accountForm.access_key_id.trim()) creds.access_key_id = accountForm.access_key_id.trim()
      if (accountForm.secret_access_key.trim()) creds.secret_access_key = accountForm.secret_access_key.trim()
    }
  }
  return creds
}

async function submitSelfAccount(): Promise<void> {
  const creds = buildCredentialsPayload()
  if (
    editingAccountId.value &&
    (accountForm.type === 'apikey' || accountForm.type === 'upstream') &&
    accountForm.base_url.trim() !== originalBaseUrl.value.trim() &&
    !accountForm.api_key.trim()
  ) {
    appStore.showWarning(t('subsite.workspace.selfOperated.baseUrlChangeNeedKey'))
    return
  }

  saving.value = true
  try {
    if (editingAccountId.value) {
      await subsiteAdminAPI.updateSelfOperatedAccount(editingAccountId.value, {
        name: accountForm.name.trim(),
        status: accountForm.status,
        schedulable: accountForm.schedulable,
        priority: accountForm.priority,
        concurrency: accountForm.concurrency,
        rate_multiplier: accountForm.rate_multiplier,
        notes: accountForm.notes.trim(),
        ...(Object.keys(creds).length > 0 ? { credentials: creds } : {}),
      })
    } else {
      await subsiteAdminAPI.createSelfOperatedAccount({
        name: accountForm.name.trim(),
        platform: accountForm.platform,
        type: accountForm.type,
        priority: accountForm.priority,
        concurrency: accountForm.concurrency,
        rate_multiplier: accountForm.rate_multiplier,
        notes: accountForm.notes.trim(),
        credentials: creds,
      })
    }
    showAccountDialog.value = false
    appStore.showSuccess(t('subsite.workspace.selfOperated.accountSaved'))
    await Promise.all([loadSelfAccounts(), loadOverview()])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save self-operated account'))
  } finally {
    saving.value = false
  }
}

function removeSelfAccount(acc: SubsiteSelfOperatedAccountItem): void {
  pendingDeleteAccount.value = acc
}

async function confirmRemoveSelfAccount(): Promise<void> {
  const acc = pendingDeleteAccount.value
  if (!acc) return
  pendingDeleteAccount.value = null
  const prevAccounts = [...selfOperatedAccounts.value]
  selfOperatedAccounts.value = prevAccounts.filter((item) => item.id !== acc.id)
  try {
    await subsiteAdminAPI.deleteSelfOperatedAccount(acc.id)
    appStore.showSuccess(t('subsite.workspace.selfOperated.accountDeleted'))
    await loadOverview()
  } catch (err) {
    selfOperatedAccounts.value = prevAccounts
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete self-operated account'))
  }
}

onMounted(() => {
  void refreshAll()
})
</script>
