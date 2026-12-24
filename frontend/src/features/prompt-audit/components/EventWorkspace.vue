<template>
  <section aria-labelledby="prompt-events-title" class="pt-5">
    <div class="flex flex-wrap items-start justify-between gap-3 px-5">
      <div>
        <h2 id="prompt-events-title" class="text-[15px] font-semibold text-[var(--text)]">{{ t('admin.promptAudit.events.title') }}</h2>
        <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('admin.promptAudit.events.description') }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-secondary btn-sm" :disabled="selectedIds.length === 0" @click="$emit('batch-delete')">
          {{ t('admin.promptAudit.events.deleteSelected', { count: selectedIds.length }) }}
        </button>
        <button type="button" class="btn btn-danger btn-sm" data-test="filter-delete" @click="$emit('preview-delete')">
          {{ t('admin.promptAudit.events.deleteByFilter') }}
        </button>
      </div>
    </div>

    <form class="mt-4 space-y-3 px-5 pb-4" @submit.prevent="applyFilters">
      <div class="grid items-end gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(140px,0.8fr)_minmax(140px,0.8fr)_minmax(220px,1.4fr)_auto]">
        <label class="text-xs text-[var(--muted)]">
          <span>{{ t('admin.promptAudit.events.decision') }}</span>
          <select v-model="localFilters.decision" class="input mt-1 h-[34px] w-full" :aria-label="t('admin.promptAudit.events.decision')" @change="filtersChanged">
            <option value="">{{ t('common.all') }}</option>
            <option value="pass">{{ t('admin.promptAudit.decisions.pass') }}</option>
            <option value="flag">{{ t('admin.promptAudit.decisions.flag') }}</option>
            <option value="critical">{{ t('admin.promptAudit.decisions.critical') }}</option>
          </select>
        </label>
        <label class="text-xs text-[var(--muted)]">
          <span>{{ t('admin.promptAudit.events.risk') }}</span>
          <select v-model="localFilters.risk_level" class="input mt-1 h-[34px] w-full" :aria-label="t('admin.promptAudit.events.risk')" @change="filtersChanged">
            <option value="">{{ t('common.all') }}</option>
            <option value="low">{{ t('admin.promptAudit.riskLevels.low') }}</option>
            <option value="medium">{{ t('admin.promptAudit.riskLevels.medium') }}</option>
            <option value="high">{{ t('admin.promptAudit.riskLevels.high') }}</option>
            <option value="critical">{{ t('admin.promptAudit.riskLevels.critical') }}</option>
          </select>
        </label>
        <FilterInput v-model="localFilters.keyword" :label="t('admin.promptAudit.events.keyword')" @change="filtersChanged" />
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="btn btn-secondary btn-sm h-[34px]" @click="showMoreFilters = !showMoreFilters">
            {{ t('common.more') }}{{ t('common.filter') }}
            <span v-if="activeMoreFiltersCount > 0" class="ml-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[var(--accent-soft)] px-1 text-[10px] font-semibold text-[var(--accent)]">{{ activeMoreFiltersCount }}</span>
          </button>
          <button type="submit" class="btn btn-primary btn-sm h-[34px]">{{ t('common.search') }}</button>
          <button type="button" class="btn btn-ghost btn-sm h-[34px]" @click="resetFilters">{{ t('common.reset') }}</button>
        </div>
      </div>

      <div v-show="showMoreFilters" class="grid gap-2.5 rounded-xl bg-[var(--surface-soft)]/70 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <FilterInput v-model="localFilters.endpoint" :label="t('admin.promptAudit.events.endpoint')" @change="filtersChanged" />
        <FilterInput v-model="localFilters.group_id" :label="t('admin.promptAudit.events.groupId')" type="number" @change="filtersChanged" />
        <FilterInput v-model="localFilters.user_id" :label="t('admin.promptAudit.events.userId')" type="number" @change="filtersChanged" />
        <FilterInput v-model="localFilters.api_key_id" :label="t('admin.promptAudit.events.apiKeyId')" type="number" @change="filtersChanged" />
        <FilterInput v-model="localFilters.request_id" :label="t('admin.promptAudit.events.requestId')" @change="filtersChanged" />
        <FilterInput v-model="localFilters.prompt_hash" :label="t('admin.promptAudit.events.promptHash')" @change="filtersChanged" />
        <label class="text-xs text-[var(--muted)]">
          <span>{{ t('admin.promptAudit.events.startAt') }}</span>
          <input v-model="localFilters.start_at" type="datetime-local" class="input mt-1 h-[34px] w-full" :aria-label="t('admin.promptAudit.events.startAt')" @change="filtersChanged" />
        </label>
        <label class="text-xs text-[var(--muted)]">
          <span>{{ t('admin.promptAudit.events.endAt') }}</span>
          <input v-model="localFilters.end_at" type="datetime-local" class="input mt-1 h-[34px] w-full" :aria-label="t('admin.promptAudit.events.endAt')" @change="filtersChanged" />
        </label>
      </div>
    </form>
    <div v-if="error" role="alert" class="mx-5 mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/30 dark:text-red-300">{{ error }}</div>
    <div class="overflow-x-auto border-t border-[var(--pearl-divider,var(--border))]">
      <table class="min-w-[1120px] w-full text-left text-sm">
        <thead class="bg-[var(--surface-soft)] text-xs text-[var(--muted)]">
          <tr>
            <th class="w-12 pl-5 pr-2 py-3"><input type="checkbox" :checked="allSelected" :aria-label="t('admin.promptAudit.events.selectAll')" @change="toggleAll" /></th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.time') }}</th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.identity') }}</th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.group') }}</th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.route') }}</th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.result') }}</th>
            <th class="px-3 py-3 font-medium">{{ t('admin.promptAudit.events.preview') }}</th>
            <th class="pl-3 pr-5 py-3 text-right font-medium">{{ t('admin.promptAudit.common.actions') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--pearl-divider,var(--border))] bg-[var(--surface)]">
          <tr v-if="loading"><td colspan="8" class="px-5 py-12 text-center text-[var(--muted)]" aria-busy="true">{{ t('common.loading') }}</td></tr>
          <tr v-else-if="events.length === 0"><td colspan="8" class="px-5 py-12 text-center text-[var(--muted)]">{{ t('admin.promptAudit.events.empty') }}</td></tr>
          <tr v-for="event in events" v-else :key="event.id" :data-test="`event-${event.id}`" class="align-top hover:bg-[var(--surface-soft)]/50">
            <td class="pl-5 pr-2 py-3"><input type="checkbox" :checked="selectedIds.includes(event.id)" :aria-label="t('admin.promptAudit.events.selectEvent', { id: event.id })" @change="toggleOne(event.id)" /></td>
            <td class="whitespace-nowrap px-3 py-3 text-xs tabular-nums text-[var(--muted)]">{{ formatDate(event.created_at) }}</td>
            <td class="px-3 py-3">
              <CopyLine :label="t('admin.promptAudit.events.user')" :value="event.snapshot.username" />
              <CopyLine :label="t('admin.promptAudit.events.email')" :value="event.snapshot.user_email" />
              <CopyLine :label="t('admin.promptAudit.events.apiKey')" :value="event.snapshot.api_key_name" />
            </td>
            <td class="px-3 py-3 text-[var(--text)]">{{ event.snapshot.group_name || '—' }}</td>
            <td class="px-3 py-3">
              <p class="font-medium text-[var(--text)]">{{ event.snapshot.endpoint }}</p>
              <p class="mt-1 text-xs text-[var(--muted)]">{{ event.snapshot.model }} · {{ event.snapshot.protocol }} · {{ event.snapshot.stage || 'http' }}</p>
            </td>
            <td class="px-3 py-3">
              <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="decisionClass(event.decision)">{{ formatDecisionRisk(event.decision, event.risk_level) }}</span>
              <p class="mt-2 max-w-48 truncate text-xs text-[var(--muted)]" :title="formatCategories(event.categories)">{{ formatCategories(event.categories) }}</p>
            </td>
            <td class="max-w-xs px-3 py-3"><p class="line-clamp-2 break-words text-[var(--muted)]">{{ event.snapshot.redacted_preview || '—' }}</p></td>
            <td class="whitespace-nowrap pl-3 pr-5 py-3 text-right">
              <button type="button" class="btn btn-ghost btn-sm" @click="$emit('view', event.id)">{{ t('common.view') }}</button>
              <button type="button" class="btn btn-ghost btn-sm text-red-600" @click="$emit('delete', event.id)">{{ t('common.delete') }}</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="border-t border-[var(--pearl-divider,var(--border))] px-5 py-2.5">
        <Pagination :total="total" :page="page" :page-size="pageSize" @update:page="$emit('page', $event)" @update:page-size="$emit('page-size', $event)" />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, defineComponent, h, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Pagination from '@/components/common/Pagination.vue'
import type { PromptAuditEvent, PromptEventFilters } from '../types'
import { cloneData, emptyEventFilters, SCANNER_CATALOG } from '../viewModel'

const props = defineProps<{
  events: PromptAuditEvent[]; total: number; page: number; pageSize: number
  filters: PromptEventFilters; selectedIds: number[]; loading: boolean; error: string
}>()
const emit = defineEmits<{
  (event: 'filters-change', value: PromptEventFilters): void
  (event: 'search', value: PromptEventFilters): void
  (event: 'selection', value: number[]): void
  (event: 'page', value: number): void
  (event: 'page-size', value: number): void
  (event: 'view', id: number): void
  (event: 'delete', id: number): void
  (event: 'batch-delete'): void
  (event: 'preview-delete'): void
}>()
const { t, locale } = useI18n()
const localFilters = reactive<PromptEventFilters>(cloneData(props.filters))
const showMoreFilters = ref(false)
const activeMoreFiltersCount = computed(() =>
  [
    localFilters.endpoint,
    localFilters.group_id,
    localFilters.user_id,
    localFilters.api_key_id,
    localFilters.request_id,
    localFilters.prompt_hash,
    localFilters.start_at,
    localFilters.end_at,
  ].filter((v) => String(v ?? '').trim() !== '').length
)
watch(() => props.filters, (value) => Object.assign(localFilters, cloneData(value)), { deep: true })
const allSelected = computed(() => props.events.length > 0 && props.events.every((event) => props.selectedIds.includes(event.id)))

const FilterInput = defineComponent({
  props: { modelValue: { type: String, required: true }, label: { type: String, required: true }, type: { type: String, default: 'text' } },
  emits: ['update:modelValue', 'change'],
  setup(componentProps, { emit: componentEmit }) {
    return () => h('label', { class: 'text-xs text-[var(--muted)]' }, [
      h('span', componentProps.label),
      h('input', {
        value: componentProps.modelValue, type: componentProps.type, class: 'input mt-1 h-[34px] w-full', 'aria-label': componentProps.label,
        onInput: (event: Event) => componentEmit('update:modelValue', (event.target as HTMLInputElement).value),
        onChange: () => componentEmit('change'),
      }),
    ])
  },
})

const CopyLine = defineComponent({
  props: { label: { type: String, required: true }, value: { type: String, default: '' } },
  setup(componentProps) {
    return () => h('div', { class: 'flex max-w-56 items-center gap-1 text-xs' }, [
      h('span', { class: 'w-16 flex-none text-gray-500 dark:text-dark-400' }, componentProps.label),
      h('span', { class: 'min-w-0 flex-1 truncate text-gray-800 dark:text-dark-100' }, componentProps.value || '—'),
      componentProps.value ? h('button', {
        type: 'button', class: 'text-primary-600 hover:underline', 'aria-label': `${t('common.copy')} ${componentProps.label}`,
        onClick: () => navigator.clipboard?.writeText(componentProps.value),
      }, t('common.copy')) : null,
    ])
  },
})

function filtersChanged() {
  emit('filters-change', cloneData(localFilters))
}
function applyFilters() {
  const value = cloneData(localFilters)
  emit('filters-change', value)
  emit('search', value)
}
function resetFilters() {
  Object.assign(localFilters, emptyEventFilters())
  applyFilters()
}
function toggleOne(id: number) {
  const selected = new Set(props.selectedIds)
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  emit('selection', [...selected])
}
function toggleAll() {
  emit('selection', allSelected.value ? [] : props.events.map((event) => event.id))
}
function formatDate(value: string): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'medium' }).format(new Date(value))
}
function decisionClass(decision: string): string {
  if (decision === 'critical') return 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
  if (decision === 'flag') return 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
  return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
}
const DECISIONS = new Set(['pass', 'flag', 'critical'])
const RISK_LEVELS = new Set(['low', 'medium', 'high', 'critical'])

function translateDecision(decision: string): string {
  return DECISIONS.has(decision) ? t(`admin.promptAudit.decisions.${decision}`) : decision
}
function translateRiskLevel(riskLevel: string): string {
  return RISK_LEVELS.has(riskLevel) ? t(`admin.promptAudit.riskLevels.${riskLevel}`) : riskLevel
}
function translateCategory(category: string): string {
  return SCANNER_CATALOG.some((scanner) => scanner.id === category)
    ? t(`admin.promptAudit.scanners.${category}`)
    : category
}
function formatDecisionRisk(decision: string, riskLevel: string): string {
  return `${translateDecision(decision)} · ${translateRiskLevel(riskLevel)}`
}
function formatCategories(categories: string[]): string {
  if (!categories.length) return '—'
  return categories.map(translateCategory).join(', ')
}
</script>
