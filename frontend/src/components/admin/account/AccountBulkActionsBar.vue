<template>
  <div
    class="transition-colors"
    :class="
      selectedIds.length > 0
        ? 'sticky bottom-4 z-30 mx-auto my-2 flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center justify-center gap-3 rounded-2xl border border-[var(--accent)]/40 bg-[var(--surface)]/95 px-4 py-2.5 shadow-lg backdrop-blur-md'
        : 'flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pearl-divider,var(--border))] bg-[var(--surface-soft)]/55 px-5 py-1.5'
    "
  >
    <div class="flex flex-wrap items-center gap-2.5">
      <span v-if="allResultsSelected" class="text-xs font-semibold tabular-nums text-[var(--text)]">
        {{ t('admin.accounts.bulkActions.selectedAll', { count: selectedIds.length }) }}
      </span>
      <span v-else-if="selectedIds.length > 0" class="text-xs font-semibold tabular-nums text-[var(--text)]">
        {{ t('admin.accounts.bulkActions.selected', { count: selectedIds.length }) }}
      </span>
      <span v-else class="text-xs font-medium text-[var(--muted)]">
        {{ t('admin.accounts.bulkEdit.title') }}
      </span>
      <template v-if="selectedIds.length > 0">
        <span class="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />
        <button
          type="button"
          @click="$emit('select-page')"
          class="text-xs font-medium text-[var(--accent)] hover:underline"
        >
          {{ t('admin.accounts.bulkActions.selectCurrentPage') }}
        </button>
      </template>
      <template v-if="!allResultsSelected && totalResults > selectedIds.length">
        <span v-if="selectedIds.length > 0" class="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />
        <button
          type="button"
          :disabled="selectingAll"
          @click="$emit('select-all-results')"
          class="text-xs font-medium text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:text-[var(--muted)]"
        >
          {{
            selectingAll
              ? t('admin.accounts.bulkActions.selectingAll')
              : t('admin.accounts.bulkActions.selectAllResults', { count: totalResults })
          }}
        </button>
      </template>
      <template v-if="selectedIds.length > 0">
        <span class="h-3.5 w-px bg-[var(--border)]" aria-hidden="true" />
        <button
          type="button"
          @click="$emit('clear')"
          class="text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
        >
          {{ t('admin.accounts.bulkActions.clear') }}
        </button>
      </template>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <template v-if="selectedIds.length > 0">
        <button type="button" @click="$emit('delete')" class="btn btn-danger btn-sm">{{ t('admin.accounts.bulkActions.delete') }}</button>
        <button type="button" @click="$emit('reset-status')" class="btn btn-secondary btn-sm">{{ t('admin.accounts.bulkActions.resetStatus') }}</button>
        <button type="button" @click="$emit('refresh-token')" class="btn btn-secondary btn-sm">{{ t('admin.accounts.bulkActions.refreshToken') }}</button>
        <button type="button" @click="$emit('probe-upstream-billing')" class="btn btn-secondary btn-sm">{{ t('admin.accounts.bulkActions.probeUpstreamBilling') }}</button>
        <button type="button" @click="$emit('toggle-schedulable', true)" class="btn btn-success btn-sm">{{ t('admin.accounts.bulkActions.enableScheduling') }}</button>
        <button type="button" @click="$emit('toggle-schedulable', false)" class="btn btn-warning btn-sm">{{ t('admin.accounts.bulkActions.disableScheduling') }}</button>
        <button type="button" @click="$emit('edit-selected')" class="btn btn-primary btn-sm">{{ t('admin.accounts.bulkActions.edit') }}</button>
      </template>
      <button
        type="button"
        data-testid="bulk-edit-filtered-btn"
        :disabled="!hasActiveFilters || totalResults === 0"
        :title="!hasActiveFilters ? t('admin.accounts.bulkEdit.editFilteredRequiresFilter') : undefined"
        @click="$emit('edit-filtered')"
        class="btn btn-secondary btn-sm disabled:cursor-not-allowed disabled:text-[var(--muted)]"
      >
        {{ t('admin.accounts.bulkEdit.editFilteredAll', { total: totalResults }) }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  selectedIds: number[]
  totalResults: number
  selectingAll: boolean
  allResultsSelected: boolean
  hasActiveFilters?: boolean
}>()

defineEmits([
  'delete',
  'edit-selected',
  'edit-filtered',
  'clear',
  'select-page',
  'select-all-results',
  'toggle-schedulable',
  'reset-status',
  'refresh-token',
  'probe-upstream-billing'
])

const { t } = useI18n()
</script>
