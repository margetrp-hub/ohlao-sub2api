<template>
  <section
    v-if="loaded && overview"
    class="rounded-3xl bg-white shadow-sm ring-1 ring-gray-900/5 transition-all dark:bg-dark-800 dark:ring-dark-700"
  >
    <!-- 在 OPS 中被折叠隐藏时的极薄一行恢复栏 -->
    <div
      v-if="!overview.config.show_in_ops"
      class="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-gray-500 dark:text-dark-400"
    >
      <div class="flex items-center gap-2">
        <Icon name="shield" size="xs" class="text-gray-400" />
        <span>
          {{
            isZh
              ? 'GPT 分组降智动态监控已在 OPS 看板折叠（仅管理员可见）'
              : 'GPT Degradation Probe is collapsed in OPS (Admin only)'
          }}
        </span>
        <span
          class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
          :class="
            overview.config.enabled
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
              : 'bg-gray-100 text-gray-500 dark:bg-dark-700 dark:text-dark-300'
          "
        >
          {{ overview.config.enabled ? (isZh ? '后台巡检已开' : 'Auto ON') : (isZh ? '后台巡检已关' : 'Auto OFF') }}
        </span>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-primary-600 hover:bg-primary-50 dark:text-primary-400 dark:hover:bg-primary-900/20"
          :disabled="saving"
          @click="toggleShowInOps(true)"
        >
          <Icon name="eye" size="xs" />
          {{ isZh ? '在 OPS 展开显示' : 'Show in OPS' }}
        </button>
        <router-link
          to="/admin/channels/monitor?tab=degrade"
          class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-dark-300 dark:hover:bg-dark-700"
        >
          {{ isZh ? '前往完整面板' : 'Open Panel' }}
          <Icon name="arrowRight" size="xs" />
        </router-link>
      </div>
    </div>

    <!-- 正常在 OPS 展示态 -->
    <div v-else class="p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 items-center gap-2.5">
          <span
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
            :class="headerIconTone"
          >
            <Icon name="sparkles" size="sm" />
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                {{ isZh ? 'GPT 分组降智动态监控' : 'GPT Group Quality Probe' }}
              </h3>
              <span
                class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-600 dark:bg-dark-700 dark:text-dark-300"
              >
                <Icon name="lock" size="xs" />
                {{ isZh ? '仅管理员私有' : 'Admin Only' }}
              </span>
              <span
                v-if="overview.config.enabled"
                class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300"
              >
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {{ isZh ? `每 ${overview.config.interval_minutes} 分钟巡检` : `Every ${overview.config.interval_minutes}m` }}
              </span>
              <span
                v-else
                class="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500 dark:bg-dark-700 dark:text-dark-400"
              >
                {{ isZh ? '自动巡检已关闭 · 零后台消耗' : 'Paused · 0 background cost' }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-dark-400">
              {{
                isZh
                  ? `模型 ${overview.config.model} · 4 维随机防背题探针（逻辑/算术/代码/协议）`
                  : `Model ${overview.config.model} · 4D crypto-random anti-memorization probe`
              }}
              <span v-if="overview.summary.last_run_at" class="ml-1.5 text-gray-400 dark:text-dark-500">
                · {{ isZh ? '上次检测' : 'Last run' }} {{ formatRelative(overview.summary.last_run_at) }}
              </span>
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <label class="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1 text-xs text-gray-700 dark:border-dark-600 dark:bg-dark-700/60 dark:text-dark-200">
            <span>{{ isZh ? '巡检开关' : 'Auto' }}</span>
            <Toggle
              :model-value="overview.config.enabled"
              :disabled="saving"
              @update:model-value="toggleEnabled"
            />
          </label>
          <button
            type="button"
            class="btn btn-secondary !px-3 !py-1.5 text-xs"
            :disabled="running || overview.running"
            @click="handleRunNow"
          >
            <Icon name="play" size="xs" :class="running || overview.running ? 'animate-spin' : ''" />
            {{
              running || overview.running
                ? isZh
                  ? '检测中…'
                  : 'Probing…'
                : isZh
                  ? '立即巡检'
                  : 'Probe Now'
            }}
          </button>
          <router-link
            to="/admin/channels/monitor?tab=degrade"
            class="btn btn-secondary !px-3 !py-1.5 text-xs"
          >
            {{ isZh ? '详细配置' : 'Details' }}
            <Icon name="arrowRight" size="xs" />
          </router-link>
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-dark-700 dark:hover:text-dark-200"
            :title="isZh ? '在 OPS 看板收起此模块' : 'Hide from OPS'"
            :disabled="saving"
            @click="toggleShowInOps(false)"
          >
            <Icon name="eyeOff" size="xs" />
          </button>
        </div>
      </div>

      <!-- 摘要统计 + 各分组绿黄红胶囊（仅在开启或已有检测历史时展示） -->
      <div
        v-if="overview.config.enabled || hasAnyResult"
        class="mt-3.5 border-t border-gray-100 pt-3.5 dark:border-dark-700"
      >
        <div class="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div class="flex items-center gap-1.5">
            <span class="text-gray-500 dark:text-dark-400">{{ isZh ? '监控分组' : 'Groups' }}</span>
            <strong class="font-semibold tabular-nums text-gray-900 dark:text-white">
              {{ overview.summary.monitored_groups }}
            </strong>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="text-gray-500 dark:text-dark-400">{{ isZh ? '满血通过' : 'Healthy' }}</span>
            <strong class="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              {{ overview.summary.healthy_groups }}
            </strong>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="text-gray-500 dark:text-dark-400">{{ isZh ? '波动/降智/异常' : 'Alerts' }}</span>
            <strong
              class="font-semibold tabular-nums"
              :class="
                alertCount > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-gray-700 dark:text-dark-300'
              "
            >
              {{ alertCount }}
            </strong>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="text-gray-500 dark:text-dark-400">{{ isZh ? '动态均分' : 'Avg IQ' }}</span>
            <strong class="font-semibold tabular-nums text-gray-900 dark:text-white">
              {{ hasAnyResult ? `${overview.summary.avg_score.toFixed(1)} / 100` : '--' }}
            </strong>
          </div>
        </div>

        <div v-if="overview.groups.length > 0" class="flex flex-wrap gap-2">
          <router-link
            v-for="grp in overview.groups"
            :key="grp.group_id"
            to="/admin/channels/monitor?tab=degrade"
            class="inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition-colors hover:border-primary-300 dark:hover:border-primary-600"
            :class="pillClass(grp.latest?.status)"
          >
            <span class="h-2 w-2 shrink-0 rounded-full" :class="dotClass(grp.latest?.status)" />
            <span class="max-w-[140px] truncate font-medium text-gray-900 dark:text-white">
              {{ grp.group_name }}
            </span>
            <span class="font-semibold tabular-nums" :class="scoreClass(grp.latest?.status)">
              {{ grp.latest ? (grp.latest.status === 'error' ? 'ERR' : `${grp.latest.score}`) : '--' }}
            </span>
            <span
              v-if="grp.latest?.model_mismatch"
              class="rounded bg-red-100 px-1 py-0.5 text-[10px] font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300"
              :title="isZh ? '响应模型名疑似降级' : 'Response model mismatch'"
            >
              {{ isZh ? '模型异' : 'Model!' }}
            </span>
            <span
              v-else-if="grp.latest?.reasoning_drop_detected"
              class="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
              :title="isZh ? '思考深度骤降' : 'Reasoning token drop'"
            >
              {{ isZh ? '思考降' : 'Think↓' }}
            </span>
          </router-link>
        </div>
        <p v-else class="text-xs text-gray-400 dark:text-dark-500">
          {{ isZh ? '当前暂无可调度的活跃 OpenAI/GPT 分组。' : 'No active OpenAI/GPT groups available yet.' }}
        </p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  gptDegradeAPI,
  type GPTDegradeOverview,
  type GPTDegradeStatus,
} from '@/api/admin/gptDegrade'

const props = defineProps<{
  refreshToken?: number
}>()

const { locale } = useI18n()
const appStore = useAppStore()
const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const loaded = ref(false)
const saving = ref(false)
const running = ref(false)
const overview = ref<GPTDegradeOverview | null>(null)

const hasAnyResult = computed(() =>
  Boolean(overview.value?.groups.some((g) => Boolean(g.latest)))
)

const alertCount = computed(() => {
  const s = overview.value?.summary
  if (!s) return 0
  return s.degraded_groups + s.suspected_groups + s.error_groups
})

const headerIconTone = computed(() => {
  const s = overview.value?.summary
  if (!s || !overview.value?.config.enabled) {
    return 'bg-gray-100 text-gray-500 dark:bg-dark-700 dark:text-dark-300'
  }
  if (s.suspected_groups > 0 || s.error_groups > 0) {
    return 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400'
  }
  if (s.degraded_groups > 0) {
    return 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
  }
  return 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
})

async function fetchOverview() {
  try {
    overview.value = await gptDegradeAPI.getOverview()
    loaded.value = true
  } catch {
    // 静默降级：绝不污染 OPS 主看板错误态或单测
  }
}

async function toggleEnabled(next: boolean) {
  if (!overview.value || saving.value) return
  saving.value = true
  try {
    const updated = await gptDegradeAPI.updateConfig({
      ...overview.value.config,
      enabled: next,
    })
    overview.value = { ...overview.value, config: updated }
    appStore.showSuccess(
      next
        ? isZh.value
          ? '已开启 GPT 分组降智定时巡检'
          : 'GPT degradation auto-probe enabled'
        : isZh.value
          ? '已关闭 GPT 分组降智定时巡检'
          : 'GPT degradation auto-probe paused'
    )
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '更新开关失败' : 'Failed to update toggle'))
  } finally {
    saving.value = false
  }
}

async function toggleShowInOps(next: boolean) {
  if (!overview.value || saving.value) return
  saving.value = true
  try {
    const updated = await gptDegradeAPI.updateConfig({
      ...overview.value.config,
      show_in_ops: next,
    })
    overview.value = { ...overview.value, config: updated }
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '更新展示状态失败' : 'Failed to update OPS display'))
  } finally {
    saving.value = false
  }
}

async function handleRunNow() {
  if (running.value) return
  running.value = true
  try {
    const res = await gptDegradeAPI.runNow()
    if (res.overview) {
      overview.value = res.overview
    } else {
      await fetchOverview()
    }
    appStore.showSuccess(
      isZh.value
        ? `已完成 ${res.runs?.length ?? 0} 个 GPT 分组的动态降智检测`
        : `Completed dynamic probe for ${res.runs?.length ?? 0} GPT group(s)`
    )
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '执行动态降智检测失败' : 'Probe run failed'))
  } finally {
    running.value = false
  }
}

function pillClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-800/40 dark:bg-emerald-950/20'
    case 'degraded':
      return 'border-amber-200/90 bg-amber-50/70 dark:border-amber-800/50 dark:bg-amber-950/20'
    case 'suspected_downgrade':
    case 'error':
      return 'border-red-200/90 bg-red-50/70 dark:border-red-800/50 dark:bg-red-950/20'
    default:
      return 'border-gray-200 bg-gray-50/60 dark:border-dark-600 dark:bg-dark-700/40'
  }
}

function dotClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-emerald-500'
    case 'degraded':
      return 'bg-amber-500'
    case 'suspected_downgrade':
    case 'error':
      return 'bg-red-500'
    default:
      return 'bg-gray-300 dark:bg-dark-500'
  }
}

function scoreClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-emerald-700 dark:text-emerald-300'
    case 'degraded':
      return 'text-amber-700 dark:text-amber-300'
    case 'suspected_downgrade':
    case 'error':
      return 'text-red-700 dark:text-red-300'
    default:
      return 'text-gray-400 dark:text-dark-400'
  }
}

function formatRelative(iso?: string): string {
  if (!iso) return ''
  const t = new Date(iso).getTime()
  if (!Number.isFinite(t)) return iso
  const diffSec = Math.max(0, Math.floor((Date.now() - t) / 1000))
  if (diffSec < 60) return isZh.value ? '刚刚' : 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return isZh.value ? `${diffMin} 分钟前` : `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return isZh.value ? `${diffHr} 小时前` : `${diffHr}h ago`
  return new Date(t).toLocaleString()
}

onMounted(() => {
  void fetchOverview()
})

watch(
  () => props.refreshToken,
  (next, prev) => {
    if (next !== undefined && next !== prev && !running.value) {
      void fetchOverview()
    }
  }
)
</script>
