<template>
  <BaseDialog :show="true" width="extra-wide" :title="label(view === 'quality' ? 'quality' : 'timeline')" @close="emit('close')">
    <div class="space-y-4 text-sm">
      <div v-if="view === 'quality'" class="flex flex-wrap gap-2">
        <button v-for="d in dimensions" :key="d" type="button" class="btn" :class="by === d ? 'btn-primary' : 'btn-secondary'" :aria-pressed="by === d" @click="by = d">{{ label(d) }}</button>
      </div>
      <div v-else class="flex flex-wrap items-center gap-2">
        <code class="break-all font-mono text-xs">{{ view.scheduling_trace?.id }}</code>
        <span class="text-gray-500">{{ label('source') }} · {{ label(view.scheduling_trace?.source || 'none') }}</span>
      </div>
      <p v-if="loading" role="status">{{ label('loading') }}</p>
      <div v-else-if="error" role="alert" class="space-y-2">
        <p>{{ label('error') }}</p>
        <button class="btn btn-secondary" type="button" @click="load">{{ label('retry') }}</button>
      </div>
      <template v-else-if="view === 'quality'">
        <p v-if="limited" class="text-xs text-amber-700 dark:text-amber-400">{{ label('limited') }}</p>
        <div v-if="rows.length" class="overflow-x-auto">
          <table class="w-full whitespace-nowrap text-right text-xs tabular-nums">
            <thead><tr class="text-gray-500 dark:text-gray-400">
              <th v-for="key in [by,'coverage','hits','switches','before','after','cost']" :key="key" class="px-3 py-2 text-right font-medium first:text-left">{{ label(key) }}</th>
            </tr></thead>
            <tbody>
              <tr v-for="r in rows" :key="r.id" class="border-t border-gray-100 dark:border-dark-700">
                <td class="px-3 py-3 text-left font-medium">{{ r.id ? `#${r.id}` : '—' }}</td>
                <td class="px-3">{{ r.tracked }} / {{ r.total }}</td>
                <td class="px-3" :title="`${r.hits} / ${r.decisions}`">{{ ratio(r.hits, r.decisions) }}</td>
                <td class="px-3">{{ r.pairs ? `${r.switches} / ${r.pairs}` : '—' }}</td>
                <td class="px-3">{{ ratio(r.before_read, r.before_input) }}</td>
                <td class="px-3">{{ ratio(r.after_read, r.after_input) }}</td>
                <td class="px-3">${{ r.uncached_cost.toFixed(6) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else>{{ label('empty') }}</p>
        <p class="text-xs leading-relaxed text-gray-500 dark:text-gray-400">{{ label('hint') }}</p>
      </template>
      <template v-else>
        <p v-if="!logs.length">{{ label('empty') }}</p>
        <p class="text-xs text-gray-500 dark:text-gray-400">{{ label('timingHint') }}</p>
        <ol class="divide-y divide-gray-100 dark:divide-dark-700">
          <li v-for="log in logs" :key="log.id" class="space-y-2 py-3">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <time class="font-medium tabular-nums">{{ formatDateTime(log.scheduling_trace?.started_at || log.created_at) }}</time>
              <span>{{ log.model }}</span>
              <span v-if="log.scheduling_trace?.hit != null" :class="log.scheduling_trace.hit ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-500'">{{ label(log.scheduling_trace.hit ? 'hit' : 'miss') }}</span>
              <span v-if="log.scheduling_trace?.reason" class="text-amber-700 dark:text-amber-400">{{ label(log.scheduling_trace.reason === 'retry' ? 'retryReason' : log.scheduling_trace.reason) }}</span>
            </div>
            <dl class="grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-3 lg:grid-cols-5">
              <div v-for="cell in details(log)" :key="cell[0]" class="min-w-0 space-y-1">
                <dt class="text-gray-500 dark:text-gray-400">{{ label(cell[0]) }}</dt>
                <dd class="break-words">{{ cell[1] }}</dd>
              </div>
            </dl>
          </li>
        </ol>
        <div v-if="page > 1 || hasMore" class="flex items-center justify-end gap-2">
          <button type="button" class="btn btn-secondary" :disabled="page <= 1" @click="page--">{{ label('previous') }}</button>
          <span>{{ page }}</span>
          <button type="button" class="btn btn-secondary" :disabled="!hasMore" @click="page++">{{ label('next') }}</button>
        </div>
      </template>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { cacheQuality, list, type AdminUsageQueryParams, type CacheQualityRow, type QualityDimension } from '@/api/admin/usage'
import type { AdminUsageLog } from '@/types'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{ view: 'quality' | AdminUsageLog; filters: AdminUsageQueryParams }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const label = (key: string) => t(`admin.usage.affinity.${key}`)
const ratio = (n: number, d: number) => d > 0 ? `${(100 * n / d).toFixed(1)}%` : '—'
const dimensions: QualityDimension[] = ['user', 'group', 'channel', 'account']
const by = ref<QualityDimension>('user')
const page = ref(1)
const logs = ref<AdminUsageLog[]>([])
const rows = ref<CacheQualityRow[]>([])
const limited = ref(false)
const hasMore = ref(false)
const error = ref(false)
const loading = ref(false)
let controller: AbortController | undefined

function details(log: AdminUsageLog): [string, string][] {
  const trace = log.scheduling_trace
  const path = trace?.attempt_accounts?.length ? trace.attempt_accounts : [log.account_id]
  const ids = [trace?.bound_account_id, ...path].filter((id, i, arr) => !i || id !== arr[i - 1])
  return [
    ['route', ids.map(id => id ? `#${id}` : '—').join(' → ')],
    ['tier', [trace?.sent_tier, trace?.observed_tier, log.service_tier].map(v => v || '—').join(' / ')],
    ['timing', [trace?.queue_ms, trace?.selection_ms, trace?.headers_ms, log.first_token_ms].map(v => v ?? '—').join(' / ')],
    ['cache', ratio(log.cache_read_tokens, log.input_tokens + log.cache_read_tokens + log.cache_creation_tokens)],
    ['actual', `$${log.actual_cost.toFixed(6)}`]
  ]
}

async function load() {
  controller?.abort()
  const { signal } = controller = new AbortController()
  loading.value = true
  error.value = false
  try {
    if (props.view === 'quality') {
      const report = await cacheQuality(props.filters, by.value, signal)
      if (signal.aborted) return
      rows.value = report.rows
      limited.value = report.sample_limited
    } else {
      // Keep the time window but drop account/model filters so a switch cannot disappear.
      const { start_time, end_time, start_date, end_date } = props.filters
      const id = props.view.scheduling_trace?.id
      if (!id) throw new Error('Missing session scope')
      const res = await list({ start_time, end_time, start_date, end_date, user_id: props.view.user_id,
        api_key_id: props.view.api_key_id, scheduling_id: id, page: page.value, page_size: 20, sort_order: 'desc' }, { signal })
      if (signal.aborted) return
      logs.value = res.items
      hasMore.value = res.total > page.value * 20
    }
  } catch {
    if (!signal.aborted) error.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
watch([by, page], load, { immediate: true })
onBeforeUnmount(() => controller?.abort())
</script>
