<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { UiCraftCard, UiRollingNumber } from '@ai-design-system/ui/core'
import { opsAPI, type OpsAccountAvailabilityStatsResponse, type OpsConcurrencyStatsResponse, type OpsUserConcurrencyStatsResponse } from '@/api/admin/ops'

interface Props {
  platformFilter?: string
  groupIdFilter?: number | null
  refreshToken: number
}

const props = withDefaults(defineProps<Props>(), {
  platformFilter: '',
  groupIdFilter: null
})

const { t } = useI18n()

const loading = ref(false)
const errorMessage = ref('')
const concurrency = ref<OpsConcurrencyStatsResponse | null>(null)
const availability = ref<OpsAccountAvailabilityStatsResponse | null>(null)
const userConcurrency = ref<OpsUserConcurrencyStatsResponse | null>(null)

// 用户视图开关
const showByUser = ref(false)

const realtimeEnabled = computed(() => {
  return (concurrency.value?.enabled ?? true) && (availability.value?.enabled ?? true)
})

function safeNumber(n: unknown): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : 0
}

// 计算显示维度
const displayDimension = computed<'platform' | 'group' | 'account' | 'user'>(() => {
  if (showByUser.value) {
    return 'user'
  }
  if (typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0) {
    return 'account'
  }
  if (props.platformFilter) {
    return 'group'
  }
  return 'platform'
})

// 平台/分组汇总行数据
interface SummaryRow {
  key: string
  name: string
  platform?: string
  // 账号统计
  total_accounts: number
  available_accounts: number
  rate_limited_accounts: number
  error_accounts: number
  // 并发统计
  total_concurrency: number
  used_concurrency: number
  waiting_in_queue: number
  // 计算字段
  availability_percentage: number
  concurrency_percentage: number
}

// 账号详细行数据
interface AccountRow {
  key: string
  name: string
  platform: string
  group_name: string
  // 并发
  current_in_use: number
  max_capacity: number
  waiting_in_queue: number
  load_percentage: number
  // 状态
  is_available: boolean
  is_rate_limited: boolean
  rate_limit_remaining_sec?: number
  is_overloaded: boolean
  overload_remaining_sec?: number
  has_error: boolean
  error_message?: string
}

// 用户行数据
interface UserRow {
  key: string
  user_id: number
  user_email: string
  username: string
  current_in_use: number
  max_capacity: number
  waiting_in_queue: number
  load_percentage: number
}

// 平台维度汇总
const platformRows = computed((): SummaryRow[] => {
  const concStats = concurrency.value?.platform || {}
  const availStats = availability.value?.platform || {}

  const platforms = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  return Array.from(platforms).map(platform => {
    const conc = concStats[platform] || {}
    const avail = availStats[platform] || {}

    const totalAccounts = safeNumber(avail.total_accounts)
    const availableAccounts = safeNumber(avail.available_count)
    const totalConcurrency = safeNumber(conc.max_capacity)
    const usedConcurrency = safeNumber(conc.current_in_use)

    return {
      key: platform,
      name: platform.toUpperCase(),
      total_accounts: totalAccounts,
      available_accounts: availableAccounts,
      rate_limited_accounts: safeNumber(avail.rate_limit_count),

      error_accounts: safeNumber(avail.error_count),
      total_concurrency: totalConcurrency,
      used_concurrency: usedConcurrency,
      waiting_in_queue: safeNumber(conc.waiting_in_queue),
      availability_percentage: totalAccounts > 0 ? Math.round((availableAccounts / totalAccounts) * 100) : 0,
      concurrency_percentage: totalConcurrency > 0 ? Math.round((usedConcurrency / totalConcurrency) * 100) : 0
    }
  }).sort((a, b) => b.concurrency_percentage - a.concurrency_percentage)
})

// 分组维度汇总
const groupRows = computed((): SummaryRow[] => {
  const concStats = concurrency.value?.group || {}
  const availStats = availability.value?.group || {}

  const groupIds = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  const rows = Array.from(groupIds)
    .map(gid => {
      const conc = concStats[gid] || {}
      const avail = availStats[gid] || {}

      // 只显示匹配的平台
      if (props.platformFilter && conc.platform !== props.platformFilter && avail.platform !== props.platformFilter) {
        return null
      }

      const totalAccounts = safeNumber(avail.total_accounts)
      const availableAccounts = safeNumber(avail.available_count)
      const totalConcurrency = safeNumber(conc.max_capacity)
      const usedConcurrency = safeNumber(conc.current_in_use)

      return {
        key: gid,
        name: String(conc.group_name || avail.group_name || `Group ${gid}`),
        platform: String(conc.platform || avail.platform || ''),
        total_accounts: totalAccounts,
        available_accounts: availableAccounts,
        rate_limited_accounts: safeNumber(avail.rate_limit_count),
  
        error_accounts: safeNumber(avail.error_count),
        total_concurrency: totalConcurrency,
        used_concurrency: usedConcurrency,
        waiting_in_queue: safeNumber(conc.waiting_in_queue),
        availability_percentage: totalAccounts > 0 ? Math.round((availableAccounts / totalAccounts) * 100) : 0,
        concurrency_percentage: totalConcurrency > 0 ? Math.round((usedConcurrency / totalConcurrency) * 100) : 0
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)

  return rows.sort((a, b) => b.concurrency_percentage - a.concurrency_percentage)
})

// 账号维度详细
const accountRows = computed((): AccountRow[] => {
  const concStats = concurrency.value?.account || {}
  const availStats = availability.value?.account || {}

  const accountIds = new Set([...Object.keys(concStats), ...Object.keys(availStats)])

  const rows = Array.from(accountIds)
    .map(aid => {
      const conc = concStats[aid] || {}
      const avail = availStats[aid] || {}

      // 只显示匹配的分组
      if (typeof props.groupIdFilter === 'number' && props.groupIdFilter > 0) {
        if (conc.group_id !== props.groupIdFilter && avail.group_id !== props.groupIdFilter) {
          return null
        }
      }

      return {
        key: aid,
        name: String(conc.account_name || avail.account_name || `Account ${aid}`),
        platform: String(conc.platform || avail.platform || ''),
        group_name: String(conc.group_name || avail.group_name || ''),
        current_in_use: safeNumber(conc.current_in_use),
        max_capacity: safeNumber(conc.max_capacity),
        waiting_in_queue: safeNumber(conc.waiting_in_queue),
        load_percentage: safeNumber(conc.load_percentage),
        is_available: avail.is_available || false,
        is_rate_limited: avail.is_rate_limited || false,
        rate_limit_remaining_sec: avail.rate_limit_remaining_sec,
        is_overloaded: avail.is_overloaded || false,
        overload_remaining_sec: avail.overload_remaining_sec,
        has_error: avail.has_error || false,
        error_message: avail.error_message || ''
      }
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)

  return rows.sort((a, b) => {
    // 优先显示异常账号
    if (a.has_error !== b.has_error) return a.has_error ? -1 : 1
    if (a.is_rate_limited !== b.is_rate_limited) return a.is_rate_limited ? -1 : 1
    // 然后按负载排序
    return b.load_percentage - a.load_percentage
  })
})

// 用户维度详细
const userRows = computed((): UserRow[] => {
  const userStats = userConcurrency.value?.user || {}

  return Object.keys(userStats)
    .map(uid => {
      const u = userStats[uid] || {}
      return {
        key: uid,
        user_id: safeNumber(u.user_id),
        user_email: u.user_email || `User ${uid}`,
        username: u.username || '',
        current_in_use: safeNumber(u.current_in_use),
        max_capacity: safeNumber(u.max_capacity),
        waiting_in_queue: safeNumber(u.waiting_in_queue),
        load_percentage: safeNumber(u.load_percentage)
      }
    })
    .sort((a, b) => b.current_in_use - a.current_in_use || b.load_percentage - a.load_percentage)
})

// 根据维度选择数据
const displayRows = computed(() => {
  if (displayDimension.value === 'user') return userRows.value
  if (displayDimension.value === 'account') return accountRows.value
  if (displayDimension.value === 'group') return groupRows.value
  return platformRows.value
})

const displayTitle = computed(() => {
  if (displayDimension.value === 'user') return t('admin.ops.concurrency.byUser')
  if (displayDimension.value === 'account') return t('admin.ops.concurrency.byAccount')
  if (displayDimension.value === 'group') return t('admin.ops.concurrency.byGroup')
  return t('admin.ops.concurrency.byPlatform')
})

const aggregateSummary = computed(() => {
  if (displayDimension.value === 'user') {
    const rows = userRows.value
    const used = rows.reduce((s, r) => s + r.current_in_use, 0)
    const cap = rows.reduce((s, r) => s + r.max_capacity, 0)
    const queued = rows.reduce((s, r) => s + r.waiting_in_queue, 0)
    return {
      used,
      cap,
      loadPct: cap > 0 ? Math.round((used / cap) * 100) : 0,
      queued,
      availText: '',
    }
  }
  if (displayDimension.value === 'account') {
    const rows = accountRows.value
    const used = rows.reduce((s, r) => s + r.current_in_use, 0)
    const cap = rows.reduce((s, r) => s + r.max_capacity, 0)
    const queued = rows.reduce((s, r) => s + r.waiting_in_queue, 0)
    const avail = rows.filter((r) => r.is_available).length
    return {
      used,
      cap,
      loadPct: cap > 0 ? Math.round((used / cap) * 100) : 0,
      queued,
      availText: rows.length > 0 ? `${avail}/${rows.length}` : '',
    }
  }
  const rows = displayDimension.value === 'group' ? groupRows.value : platformRows.value
  const used = rows.reduce((s, r) => s + r.used_concurrency, 0)
  const cap = rows.reduce((s, r) => s + r.total_concurrency, 0)
  const queued = rows.reduce((s, r) => s + r.waiting_in_queue, 0)
  const avail = rows.reduce((s, r) => s + r.available_accounts, 0)
  const totalAcc = rows.reduce((s, r) => s + r.total_accounts, 0)
  return {
    used,
    cap,
    loadPct: cap > 0 ? Math.round((used / cap) * 100) : 0,
    queued,
    availText: totalAcc > 0 ? `${avail}/${totalAcc}` : '',
  }
})

async function loadData() {
  loading.value = true
  errorMessage.value = ''
  try {
    if (showByUser.value) {
      // 用户视图模式只加载用户并发数据
      const userData = await opsAPI.getUserConcurrencyStats()
      userConcurrency.value = userData
    } else {
      // 常规模式加载账号/平台/分组数据
      const [concData, availData] = await Promise.all([
        opsAPI.getConcurrencyStats(props.platformFilter, props.groupIdFilter),
        opsAPI.getAccountAvailabilityStats(props.platformFilter, props.groupIdFilter)
      ])
      concurrency.value = concData
      availability.value = availData
    }
  } catch (err: any) {
    console.error('[OpsConcurrencyCard] Failed to load data', err)
    errorMessage.value = err?.response?.data?.detail || t('admin.ops.concurrency.loadFailed')
  } finally {
    loading.value = false
  }
}

// 刷新节奏由父组件统一控制（OpsDashboard Header 的刷新状态/倒计时）
watch(
  () => props.refreshToken,
  () => {
    if (!realtimeEnabled.value) return
    loadData()
  }
)

// 切换用户视图时重新加载数据
watch(
  () => showByUser.value,
  () => {
    loadData()
  }
)

function getLoadBarColor(loadPct: number): string {
  if (loadPct >= 90) return 'var(--danger)'
  if (loadPct >= 70) return 'var(--warning)'
  if (loadPct > 0) return 'var(--accent)'
  return 'transparent'
}

function getLoadBarStyle(loadPct: number): Record<string, string> {
  const pct = Math.min(100, Math.max(0, loadPct))
  return {
    width: pct > 0 ? `${Math.max(4, pct)}%` : '0%',
    background: getLoadBarColor(pct),
  }
}

function getLoadTextStyle(loadPct: number): Record<string, string> {
  if (loadPct >= 90) return { color: 'var(--danger)' }
  if (loadPct >= 70) return { color: 'var(--warning)' }
  if (loadPct > 0) return { color: 'var(--accent)' }
  return { color: 'var(--muted)' }
}

function getAvailabilityToneStyle(pct: number): Record<string, string> {
  if (pct < 50) return { color: 'var(--danger)' }
  if (pct < 75) return { color: 'var(--warning)' }
  return { color: 'var(--success)' }
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0s'
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  return `${hours}h`
}


watch(
  () => realtimeEnabled.value,
  async (enabled) => {
    if (enabled) {
      await loadData()
    }
  },
  { immediate: true }
)
</script>

<template>
  <UiCraftCard surface="porcelain" feel="fluid" class="h-full">
    <div class="flex h-full min-w-0 flex-col p-5">
      <!-- 头部 -->
      <div class="mb-3 flex shrink-0 items-center justify-between gap-2.5 border-b border-[color-mix(in_srgb,var(--border)_72%,transparent)] pb-3">
        <h3 class="flex min-w-0 items-center gap-2 text-[14.5px] font-semibold tracking-[-0.01em] text-[var(--text)]">
          <svg class="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          <span class="truncate">{{ t('admin.ops.concurrency.title') }}</span>
        </h3>
        <div class="flex shrink-0 items-center gap-1.5">
          <!-- 用户视图切换按钮 -->
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors"
            :class="showByUser
              ? 'border-[color-mix(in_srgb,var(--accent)_40%,var(--border))] bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'"
            :title="showByUser ? t('admin.ops.concurrency.switchToPlatform') : t('admin.ops.concurrency.switchToUser')"
            @click="showByUser = !showByUser"
          >
            <svg class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </button>
          <!-- 刷新按钮 -->
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] transition-colors hover:bg-[var(--surface-soft)] hover:text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-45"
            :disabled="loading"
            :title="t('common.refresh')"
            @click="loadData"
          >
            <svg class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.75" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
        </div>
      </div>

      <!-- 错误提示 -->
      <div
        v-if="errorMessage"
        class="mb-2.5 shrink-0 rounded-lg border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-2.5 py-2 text-xs text-[var(--danger)]"
      >
        {{ errorMessage }}
      </div>

      <!-- 禁用状态 -->
      <div
        v-if="!realtimeEnabled"
        class="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border)] text-xs text-[var(--muted)]"
      >
        {{ t('admin.ops.concurrency.disabledHint') }}
      </div>

      <!-- 数据展示区域 -->
      <div v-else class="flex min-h-0 flex-1 flex-col">
        <!-- 实时汇总读数带 -->
        <div class="mb-2 flex shrink-0 items-center justify-between gap-2 pb-2 border-b border-[color-mix(in_srgb,var(--border)_55%,transparent)]">
          <div class="flex items-baseline gap-1.5 min-w-0">
            <span class="font-mono text-[17px] font-medium tracking-[-0.03em] text-[var(--text)]">
              <UiRollingNumber :value="aggregateSummary.used.toLocaleString()" />
            </span>
            <span class="font-mono text-[11px] text-[var(--muted)]">
              / {{ aggregateSummary.cap.toLocaleString() }}
            </span>
            <span
              class="ml-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium tabular-nums bg-[var(--surface-soft)]"
              :style="getLoadTextStyle(aggregateSummary.loadPct)"
            >
              {{ aggregateSummary.loadPct }}%
            </span>
          </div>
          <div class="flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--muted)]">
            <span>{{ displayTitle }}</span>
            <span class="font-mono tabular-nums opacity-85">{{ t('admin.ops.concurrency.totalRows', { count: displayRows.length }) }}</span>
          </div>
        </div>

        <!-- 空状态 -->
        <div v-if="displayRows.length === 0" class="flex flex-1 items-center justify-center text-xs text-[var(--muted)]">
          {{ t('admin.ops.concurrency.empty') }}
        </div>

        <!-- 用户视图 -->
        <div
          v-else-if="displayDimension === 'user'"
          class="relative min-h-[248px] flex-1"
        >
          <div class="custom-scrollbar absolute inset-0 divide-y divide-[color-mix(in_srgb,var(--border)_58%,transparent)] overflow-y-auto pr-1">
            <div
              v-for="row in (displayRows as UserRow[])"
              :key="row.key"
              class="ops-conc-row py-2.5 px-1.5 rounded-lg transition-colors"
            >
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <div class="flex min-w-0 flex-1 items-center gap-1.5">
                  <span class="truncate text-[12px] font-medium text-[var(--text)]" :title="row.username || row.user_email">
                    {{ row.username || row.user_email }}
                  </span>
                  <span v-if="row.username" class="shrink-0 truncate text-[10.5px] text-[var(--muted)]" :title="row.user_email">
                    {{ row.user_email }}
                  </span>
                </div>
                <div class="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span class="text-[var(--text)]">{{ row.current_in_use }}/{{ row.max_capacity }}</span>
                  <span class="w-8 text-right font-medium" :style="getLoadTextStyle(row.load_percentage)">
                    {{ Math.round(row.load_percentage) }}%
                  </span>
                </div>
              </div>

              <div class="h-[3px] w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--border)_85%,transparent)]">
                <div class="h-full rounded-full transition-[width,background-color] duration-300" :style="getLoadBarStyle(row.load_percentage)" />
              </div>

              <div v-if="row.waiting_in_queue > 0" class="mt-1.5 flex justify-end">
                <span class="rounded-full border border-[color-mix(in_srgb,var(--warning)_32%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                  {{ t('admin.ops.concurrency.queued', { count: row.waiting_in_queue }) }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- 汇总视图（平台/分组） -->
        <div
          v-else-if="displayDimension === 'platform' || displayDimension === 'group'"
          class="relative min-h-[248px] flex-1"
        >
          <div class="custom-scrollbar absolute inset-0 divide-y divide-[color-mix(in_srgb,var(--border)_58%,transparent)] overflow-y-auto pr-1">
            <div
              v-for="row in (displayRows as SummaryRow[])"
              :key="row.key"
              class="ops-conc-row py-1.5 px-1.5 rounded-lg transition-colors"
            >
              <div class="mb-1 flex items-center justify-between gap-2">
                <div class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-[12px] font-medium tracking-[0.01em] text-[var(--text)]" :title="row.name">
                    {{ row.name }}
                  </span>
                  <span v-if="displayDimension === 'group' && row.platform" class="text-[10px] uppercase text-[var(--muted)]">
                    {{ row.platform }}
                  </span>
                </div>
                <div class="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                  <span class="text-[var(--text)]">{{ row.used_concurrency }}/{{ row.total_concurrency }}</span>
                  <span class="w-8 text-right font-medium" :style="getLoadTextStyle(row.concurrency_percentage)">
                    {{ row.concurrency_percentage }}%
                  </span>
                </div>
              </div>

              <!-- 发丝负载轨 -->
              <div class="mb-1 h-[3.5px] w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--text)_10%,transparent)]">
                <div
                  class="h-full rounded-full transition-[width,background-color] duration-300"
                  :style="getLoadBarStyle(row.concurrency_percentage)"
                />
              </div>

              <!-- 账号与状态元数据 -->
              <div class="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 text-[10.5px] text-[var(--muted)]">
                <div class="flex items-center gap-1.5 font-mono tabular-nums">
                  <svg class="h-3 w-3 shrink-0 opacity-75" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="1.75"
                      d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                  <span>
                    <span class="font-medium" :style="getAvailabilityToneStyle(row.availability_percentage)">{{ row.available_accounts }}</span>/{{ row.total_accounts }}
                  </span>
                  <span class="opacity-80">{{ row.availability_percentage }}%</span>
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-if="row.rate_limited_accounts > 0"
                    class="rounded-full border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]"
                  >
                    {{ t('admin.ops.concurrency.rateLimited', { count: row.rate_limited_accounts }) }}
                  </span>
                  <span
                    v-if="row.error_accounts > 0"
                    class="rounded-full border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)]"
                  >
                    {{ t('admin.ops.concurrency.errorAccounts', { count: row.error_accounts }) }}
                  </span>
                  <span
                    v-if="row.waiting_in_queue > 0"
                    class="rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]"
                  >
                    {{ t('admin.ops.concurrency.queued', { count: row.waiting_in_queue }) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 账号详细视图 -->
        <div
          v-else
          class="relative min-h-[248px] flex-1"
        >
          <div class="custom-scrollbar absolute inset-0 divide-y divide-[color-mix(in_srgb,var(--border)_58%,transparent)] overflow-y-auto pr-1">
            <div
              v-for="row in (displayRows as AccountRow[])"
              :key="row.key"
              class="ops-conc-row py-2.5 px-1.5 rounded-lg transition-colors"
            >
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[12px] font-medium text-[var(--text)]" :title="row.name">
                    {{ row.name }}
                  </div>
                  <div class="mt-0.5 text-[10px] text-[var(--muted)]">
                    {{ row.group_name }}
                  </div>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <span class="font-mono text-[11px] font-medium tabular-nums text-[var(--text)]">
                    {{ row.current_in_use }}/{{ row.max_capacity }}
                  </span>
                  <span
                    v-if="row.is_available"
                    class="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[color-mix(in_srgb,var(--success)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--success)]"
                  >
                    {{ t('admin.ops.accountAvailability.available') }}
                  </span>
                  <span
                    v-else-if="row.is_rate_limited"
                    class="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning)]"
                  >
                    {{ formatDuration(row.rate_limit_remaining_sec || 0) }}
                  </span>
                  <span
                    v-else-if="row.is_overloaded"
                    class="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)]"
                  >
                    {{ formatDuration(row.overload_remaining_sec || 0) }}
                  </span>
                  <span
                    v-else-if="row.has_error"
                    class="inline-flex items-center gap-1 rounded-full border border-[color-mix(in_srgb,var(--danger)_30%,transparent)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--danger)]"
                  >
                    {{ t('admin.ops.accountAvailability.accountError') }}
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]"
                  >
                    {{ t('admin.ops.accountAvailability.unavailable') }}
                  </span>
                </div>
              </div>

              <div class="h-[3px] w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--border)_85%,transparent)]">
                <div class="h-full rounded-full transition-[width,background-color] duration-300" :style="getLoadBarStyle(row.load_percentage)" />
              </div>

              <div v-if="row.waiting_in_queue > 0" class="mt-1.5 flex justify-end">
                <span class="rounded-full border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                  {{ t('admin.ops.concurrency.queued', { count: row.waiting_in_queue }) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </UiCraftCard>
</template>

<style scoped>
.ops-conc-row:hover {
  background: color-mix(in srgb, var(--text) 3.5%, transparent);
}
.custom-scrollbar {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--muted) 28%, transparent) transparent;
}
.custom-scrollbar::-webkit-scrollbar {
  width: 5px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background-color: color-mix(in srgb, var(--muted) 28%, transparent);
  border-radius: 999px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background-color: color-mix(in srgb, var(--muted) 45%, transparent);
}
</style>
