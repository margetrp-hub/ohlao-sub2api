<template>
  <section
    class="pearl-doctor-card rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
    :class="props.collapsible && !expanded ? 'px-4 py-2.5' : 'p-5'"
    data-test="stationmaster-doctor-panel"
  >
    <div class="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0 space-y-1">
        <div class="flex flex-wrap items-center gap-2.5">
          <h2 class="font-semibold text-[var(--text)]" :class="props.collapsible && !expanded ? 'text-sm' : 'text-base'">
            {{ isZh ? '站长防封与开站体检管家' : 'Stationmaster Anti-Ban & Readiness Doctor' }}
          </h2>
          <span v-if="report" class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="gradeBadgeClass">
            {{ gradeLabel }} · {{ report.score }} {{ isZh ? '分' : 'pts' }}
          </span>
          <span v-if="props.collapsible && !expanded && compactSummary" class="text-xs text-[var(--muted)]">
            {{ compactSummary }}
          </span>
        </div>
        <p v-if="!props.collapsible || expanded" class="text-xs text-[var(--muted)]">
          {{ isZh
            ? '自动排查 OAuth 直连裸跑、单代理超密绑号、TLS 指纹一致性与开站分组就绪状态，出现问题点击右侧即可直达处理。'
            : 'Checks OAuth proxy binding, proxy density, TLS alignment, and store group readiness.'
          }}
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <button
          v-if="props.collapsible"
          type="button"
          data-test="doctor-toggle-btn"
          class="btn btn-secondary btn-xs"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          {{ expanded ? (isZh ? '收起体检' : 'Collapse') : (isZh ? '展开体检' : 'Expand') }}
        </button>
        <button type="button" class="btn btn-secondary btn-sm shrink-0" :disabled="loading" @click="load">
          {{ loading ? (isZh ? '体检中...' : 'Scanning...') : (isZh ? '重新体检' : 'Re-scan') }}
        </button>
      </div>
    </div>

    <template v-if="!props.collapsible || expanded">
      <div v-if="loading && !report" class="py-5 text-xs text-[var(--muted)]">
        {{ isZh ? '正在扫描号池防封配置...' : 'Scanning pool anti-ban posture...' }}
      </div>
      <p v-else-if="loadError" class="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2 text-xs text-[var(--muted)]">
        {{ loadError }}
      </p>
      <div v-else-if="report" class="mt-4 space-y-3">
        <!-- 关键指标速览条 -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2">
            <p class="text-[11px] text-[var(--muted)]">{{ isZh ? '活跃账号' : 'Active Accounts' }}</p>
            <p class="mt-0.5 text-base font-semibold text-[var(--text)]">{{ report.summary.total_active_accounts }}</p>
          </div>
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2">
            <p class="text-[11px] text-[var(--muted)]">{{ isZh ? 'OAuth 未绑代理' : 'OAuth No Proxy' }}</p>
            <p class="mt-0.5 text-base font-semibold" :class="report.summary.oauth_without_proxy_count > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'">
              {{ report.summary.oauth_without_proxy_count }}
            </p>
          </div>
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2">
            <p class="text-[11px] text-[var(--muted)]">{{ isZh ? '超密代理 (>3)' : 'Dense Proxies (>3)' }}</p>
            <p class="mt-0.5 text-base font-semibold" :class="report.summary.high_density_proxy_count > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'">
              {{ report.summary.high_density_proxy_count }}
            </p>
          </div>
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2">
            <p class="text-[11px] text-[var(--muted)]">{{ isZh ? '异常/连坐冷却' : 'Error / Cooling' }}</p>
            <p class="mt-0.5 text-base font-semibold" :class="(report.summary.error_accounts_count + report.summary.isolated_or_cooldown_count) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--text)]'">
              {{ report.summary.error_accounts_count }} / {{ report.summary.isolated_or_cooldown_count }}
            </p>
          </div>
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2">
            <p class="text-[11px] text-[var(--muted)]">{{ isZh ? '可用售卖分组' : 'Active Groups' }}</p>
            <p class="mt-0.5 text-base font-semibold" :class="report.summary.active_groups_count === 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'">
              {{ report.summary.active_groups_count }}
            </p>
          </div>
        </div>

        <!-- 逐项体检列表 -->
        <div class="space-y-2">
          <div
            v-for="item in report.checks"
            :key="item.id"
            class="flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            :class="checkRowClass(item.severity)"
          >
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase" :class="severityTagClass(item.severity)">
                  {{ severityLabel(item.severity) }}
                </span>
                <span class="text-sm font-medium text-[var(--text)]">
                  {{ isZh ? item.title_zh : item.title_en }}
                </span>
              </div>
              <p class="text-xs text-[var(--muted)]">
                {{ isZh ? item.detail_zh : item.detail_en }}
              </p>
              <div v-if="item.affected_items?.length" class="flex flex-wrap gap-1.5 pt-1">
                <span v-for="(aff, idx) in item.affected_items" :key="idx" class="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                  {{ aff }}
                </span>
              </div>
            </div>

            <button
              v-if="item.action_route"
              type="button"
              data-test="doctor-action-btn"
              class="btn btn-secondary btn-xs shrink-0 self-start sm:self-center"
              @click="goTo(item.action_route)"
            >
              {{ isZh ? item.action_label_zh : item.action_label_en }}
            </button>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getAntiBanDoctor, type AntiBanDoctorReport } from '@/api/admin/antiBanDoctor'

const props = withDefaults(defineProps<{ collapsible?: boolean }>(), { collapsible: false })
const expanded = ref(!props.collapsible)

const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appInstance = getCurrentInstance()

const loading = ref(false)
const loadError = ref('')
const report = ref<AntiBanDoctorReport | null>(null)

const compactSummary = computed(() => {
  if (loading.value && !report.value) {
    return isZh.value ? '正在扫描号池防封配置...' : 'Scanning...'
  }
  if (loadError.value) {
    return loadError.value
  }
  if (!report.value) return ''
  const criticalCount = report.value.checks.filter((item) => item.severity === 'critical').length
  const warningCount = report.value.checks.filter((item) => item.severity === 'warning').length
  if (criticalCount === 0 && warningCount === 0) {
    return isZh.value ? '全部防封项正常' : 'All anti-ban checks healthy'
  }
  if (isZh.value) {
    const parts: string[] = []
    if (criticalCount > 0) parts.push(`高危 ${criticalCount} 项`)
    if (warningCount > 0) parts.push(`建议优化 ${warningCount} 项`)
    return parts.join(' · ')
  }
  const parts: string[] = []
  if (criticalCount > 0) parts.push(`${criticalCount} critical`)
  if (warningCount > 0) parts.push(`${warningCount} warning`)
  return parts.join(' · ')
})

const gradeBadgeClass = computed(() => {
  switch (report.value?.grade) {
    case 'excellent':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
    case 'good':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
    case 'warning':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
    default:
      return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
  }
})

const gradeLabel = computed(() => {
  const g = report.value?.grade
  if (!isZh.value) return (g || 'unknown').toUpperCase()
  if (g === 'excellent') return '防封健康'
  if (g === 'good') return '总体良好'
  if (g === 'warning') return '存在隐患'
  return '高风险待处理'
})

function severityLabel(sev: 'critical' | 'warning' | 'pass'): string {
  if (!isZh.value) return sev.toUpperCase()
  if (sev === 'critical') return '高危'
  if (sev === 'warning') return '建议优化'
  return '已就绪'
}

function checkRowClass(sev: 'critical' | 'warning' | 'pass'): string {
  if (sev === 'critical') return 'border-red-200/80 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/25'
  if (sev === 'warning') return 'border-amber-200/80 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/25'
  return 'border-[var(--border)] bg-[var(--surface-soft)]'
}

function severityTagClass(sev: 'critical' | 'warning' | 'pass'): string {
  if (sev === 'critical') return 'bg-red-600 text-white'
  if (sev === 'warning') return 'bg-amber-500 text-white'
  return 'bg-emerald-600 text-white'
}

function goTo(path: string) {
  const proxyRouter = (appInstance?.proxy as { $router?: { push?: (p: string) => void } } | null | undefined)?.$router
  const globalRouter = appInstance?.appContext.config.globalProperties.$router as { push?: (p: string) => void } | undefined
  const router = proxyRouter || globalRouter
  if (router?.push) {
    router.push(path)
  } else if (typeof window !== 'undefined') {
    window.location.assign(path)
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    report.value = await getAntiBanDoctor()
  } catch {
    loadError.value = isZh.value ? '防封体检数据暂未加载（请确认后端已更新并重启）' : 'Anti-ban doctor report unavailable'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})
</script>
