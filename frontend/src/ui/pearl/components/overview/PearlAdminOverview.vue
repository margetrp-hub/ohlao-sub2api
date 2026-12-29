<template>
  <section class="pearl-admin-overview">
    <header v-show="!isDocked" class="overview-heading">
      <div v-if="!isDocked" class="overview-title-block">
        <p class="eyebrow">OPERATIONS OVERVIEW</p>
        <h1>{{ t('admin.dashboard.title') }}</h1>
      </div>
      <div class="overview-heading-right">
        <span
          v-if="!isDocked && (snapshotAt || stats.stats_updated_at)"
          class="snapshot-time"
          :class="{ stale: snapshotError || stats.stats_stale }"
          :title="`当前范围的数据快照；汇总统计更新于 ${formatDate(stats.stats_updated_at)}`"
        >
          <Clock3 :size="13" />数据快照
          <time :datetime="snapshotAt || stats.stats_updated_at">{{ formatDate(snapshotAt || stats.stats_updated_at) }}</time>
          <span v-if="snapshotError">· 刷新失败</span>
          <span v-else-if="stats.stats_stale">· 统计更新中</span>
        </span>
        <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
          <nav class="ops-action-strip" aria-label="快捷运维状态">
            <RouterLink to="/admin/accounts" class="ops-pill" :class="{ 'is-alert': (stats.error_accounts ?? 0) > 0 }">
              <span class="pearl-live-dot" :class="{ 'is-danger': (stats.error_accounts ?? 0) > 0 }" aria-hidden="true" />
              <span v-if="(stats.error_accounts ?? 0) > 0">{{ stats.error_accounts }} {{ isZh ? '个异常账号待处理' : 'error accounts' }}</span>
              <span v-else>{{ isZh ? '账号池状态平稳' : 'Accounts healthy' }}</span>
              <ArrowUpRight :size="12" />
            </RouterLink>
            <RouterLink to="/admin/account-health" class="ops-pill"><ShieldAlert :size="13" />{{ isZh ? '账号健康诊断' : 'Account Health' }}</RouterLink>
            <RouterLink to="/admin/ops" class="ops-pill"><Activity :size="13" />{{ isZh ? 'OPS 实时监控' : 'OPS Monitor' }}</RouterLink>
            <RouterLink to="/admin/groups" class="ops-pill"><Layers3 :size="13" />{{ isZh ? '分组与定价' : 'Groups & Pricing' }}</RouterLink>
            <RouterLink v-if="showBatchImage" to="/batch-image" class="ops-pill"><Sparkles :size="13" />{{ t('admin.dashboard.batchImage') }}</RouterLink>
          </nav>
        </Teleport>
      </div>
    </header>
    <div class="overview-grid pearl-stagger">
      <UiGlowBorder class="billing-summary-glow" frame="flush" trigger="hover" intensity="subtle" :duration="7">
      <section class="billing-summary">
        <UiDitherCanvas v-if="canRenderCanvas" class="billing-dither" :color="ditherColor" :intensity="0.22" paused />
        <svg class="pearl-card-topo" viewBox="0 0 360 220" preserveAspectRatio="none" aria-hidden="true">
          <path d="M-20 185 C 70 115, 160 205, 255 125 T 390 65" fill="none" stroke="currentColor" stroke-width="1" />
          <path d="M-20 140 C 80 75, 175 165, 275 85 T 390 25" fill="none" stroke="currentColor" stroke-width="1" />
          <circle cx="315" cy="48" r="32" fill="none" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 4" />
        </svg>
        <header><span class="summary-icon"><Wallet :size="18" /></span><h2>{{ period === 'today' ? t('admin.dashboard.todayCost') : t('admin.dashboard.totalCost') }}</h2><div class="period-switch" role="group" aria-label="账务范围"><button type="button" :aria-pressed="period === 'today'" @click="period = 'today'">{{ isZh ? '今日' : 'Today' }}</button><button type="button" :aria-pressed="period === 'total'" @click="period = 'total'">{{ isZh ? '累计' : 'Total' }}</button></div></header>
        <p class="billing-label">{{ t('admin.dashboard.actual') }}</p><p class="billing-value"><PearlAnimatedNumber :value="(period === 'today' ? stats.today_actual_cost : stats.total_actual_cost) ?? NaN" prefix="$" :precision="4" :duration="280" /></p>
        <dl class="billing-detail">
          <div><dt>{{ t('admin.dashboard.accountCost') }}</dt><dd>{{ money(period === 'today' ? stats.today_account_cost : stats.total_account_cost) }}</dd></div>
          <div><dt>{{ t('admin.dashboard.standard') }}</dt><dd>{{ money(period === 'today' ? stats.today_cost : stats.total_cost) }}</dd></div>
        </dl>
        <RouterLink to="/admin/usage" class="billing-link">{{ t('nav.usage') }}<ArrowUpRight :size="14" /></RouterLink>
      </section>
      </UiGlowBorder>
      <section class="traffic-summary">
        <div class="section-heading"><h2>{{ t('admin.dashboard.todayRequests') }}</h2><div class="section-heading-tools"><PearlLiveBars :bars="5" speed="normal" /><Activity :size="16" /></div></div>
        <p class="traffic-number"><PearlAnimatedNumber :value="stats.today_requests ?? NaN" compact :duration="280" /></p>
        <span class="traffic-total">{{ t('common.total') }} {{ number(stats.total_requests) }}</span>
        <dl class="traffic-facts"><div><dt>{{ t('admin.dashboard.todayTokens') }}</dt><dd :title="number(stats.today_tokens)">{{ compactNumber(stats.today_tokens ?? NaN) }}</dd></div><div><dt>{{ t('admin.dashboard.totalTokens') }}</dt><dd :title="number(stats.total_tokens)">{{ compactNumber(stats.total_tokens ?? NaN) }}</dd></div></dl>
        <PearlMicroGauge class="card-micro-gauge" mode="spectrum" :values="trendSpark" label="SPECTRUM" />
      </section>
      <section class="performance-summary">
        <div class="section-heading"><h2>{{ t('admin.dashboard.performance') }}</h2><div class="section-heading-tools"><PearlLiveBars :bars="5" speed="normal" /><Gauge :size="16" /></div></div>
        <dl>
          <div class="performance-main"><dt>RPM</dt><dd><PearlDotNumber :value="rpmText" size="lg" tone="accent" :aria-label="`RPM ${rpmText}`" /></dd></div>
          <div><dt>TPM</dt><dd :title="number(stats.tpm)">{{ compactNumber(stats.tpm ?? NaN) }}</dd></div>
          <div><dt>{{ t('admin.dashboard.avgResponse') }}</dt><dd>{{ formatDurationMs(stats.average_duration_ms) }}</dd></div>
          <div><dt>{{ t('admin.dashboard.activeUsers') }}</dt><dd>{{ number(stats.active_users) }}</dd></div>
        </dl>
        <PearlMicroGauge class="card-micro-gauge" mode="ruler" :ratio="rpmLoadRatio" :ideal-ratio="0.7" label="LOAD SCALE" />
      </section>
    </div>
    <div class="inventory-strip pearl-stagger">
      <div class="inventory-item"><span class="inventory-icon"><KeyRound :size="17" /></span><span><small>{{ t('admin.dashboard.apiKeys') }}</small><strong><PearlDotNumber :value="dotInteger(stats.total_api_keys)" size="sm" /><em>{{ number(stats.active_api_keys) }} {{ t('common.active') }}</em></strong></span></div>
      <RouterLink to="/admin/accounts" class="inventory-item" :class="{ 'is-alert-pulse': (stats.error_accounts ?? 0) > 0 }"><span class="inventory-icon"><Server :size="17" /></span><span><small>{{ t('admin.dashboard.accounts') }}</small><strong><PearlDotNumber :value="dotInteger(stats.total_accounts)" size="sm" /><em>{{ number(stats.normal_accounts) }} {{ t('common.active') }}<b v-if="stats.error_accounts" class="error-count"> · {{ stats.error_accounts }} {{ t('common.error') }}</b></em></strong></span><ArrowUpRight :size="13" /></RouterLink>
      <RouterLink to="/admin/users" class="inventory-item"><span class="inventory-icon"><Users :size="17" /></span><span><small>{{ t('admin.dashboard.users') }}</small><strong><PearlDotNumber :value="dotPlusInteger(stats.today_new_users)" size="sm" tone="accent" /><em>{{ t('common.total') }} {{ number(stats.total_users) }}</em></strong></span><ArrowUpRight :size="13" /></RouterLink>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import PearlAnimatedNumber from '@/ui/pearl/components/primitives/PearlAnimatedNumber.vue'
import PearlDotNumber from '@/ui/pearl/components/primitives/PearlDotNumber.vue'
import PearlLiveBars from '@/ui/pearl/components/primitives/PearlLiveBars.vue'
import PearlMicroGauge from '@/ui/pearl/components/primitives/PearlMicroGauge.vue'
import { useI18n } from 'vue-i18n'
import { Activity, ArrowUpRight, Clock3, Gauge, KeyRound, Layers3, Server, ShieldAlert, Sparkles, Users, Wallet } from '@lucide/vue'
import { formatDate } from '@/utils/format'
import { compactNumber } from '../usage/usageAnalytics'
import { UiDitherCanvas, UiGlowBorder } from '@ai-design-system/ui/effects'
import { PALETTE_DITHER_COLOR, pearlPalette } from '@/ui/pearl/appearance'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import type { DashboardStats } from '@/types'

const props = defineProps<{ stats: DashboardStats; snapshotAt?: string; snapshotError?: boolean; showBatchImage?: boolean; trendSpark?: number[] }>()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const period = ref<'today' | 'total'>('today')
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: t('admin.dashboard.title'),
  hasActions: true,
}))
const canRenderCanvas = typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent || '')
const ditherColor = computed(() => PALETTE_DITHER_COLOR[pearlPalette.value] ?? '#38bdf8')
const number = (value: number) => Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 1 }) : '—'
const money = (value: number) => Number.isFinite(value) ? `$${value.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}` : '—'
const formatDurationMs = (value: number) => Number.isFinite(value) && value >= 0 ? value < 1000 ? `${value.toFixed(0)} ms` : `${(value / 1000).toFixed(2)} s` : '—'
const rpmText = computed(() => {
  const v = props.stats?.rpm
  if (!Number.isFinite(v)) return '—'
  if (Math.abs(v) >= 100) return String(Math.round(v))
  return v.toFixed(1)
})
const rpmLoadRatio = computed(() => {
  const v = props.stats?.rpm
  if (!Number.isFinite(v) || v <= 0) return 0
  return Math.min(1, v / 120)
})
const dotInteger = (value?: number) => Number.isFinite(value) ? compactNumber(Number(value)).toUpperCase() : '—'
const dotPlusInteger = (value?: number) => Number.isFinite(value) ? `+${compactNumber(Number(value)).toUpperCase()}` : '—'
</script>

<style scoped>
.pearl-admin-overview{display:grid;gap:var(--section-gap,14px);min-width:0;color:var(--text)}
.overview-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;margin-bottom:0}
.overview-title-block{min-width:0;flex:0 0 auto}
.eyebrow{font-size:11.5px;font-weight:550;letter-spacing:.15em;color:var(--muted);margin-bottom:2px}
.overview-heading h1{font-family:var(--font-display);font-size:21px;font-weight:600;letter-spacing:-.03em;line-height:1.25}
.overview-heading-right{display:flex;flex-direction:column;align-items:flex-end;gap:5px;min-width:0;flex:1 1 auto}
.snapshot-time{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border:1px solid var(--border);border-radius:999px;background:var(--surface-soft);color:var(--muted);font-size:11.5px;font-variant-numeric:tabular-nums}
.snapshot-time.stale{color:var(--warning);border-color:color-mix(in srgb,var(--warning) 40%,var(--border))}
.ops-action-strip{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;flex-wrap:balance;gap:6px}
.ops-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid var(--border);border-radius:var(--radius-control,8px);background:var(--surface);color:var(--text);font-size:12px;transition:border-color 180ms ease,background-color 180ms ease}
.ops-pill:hover{border-color:color-mix(in srgb,var(--accent) 42%,var(--border));background:var(--surface-soft)}
.ops-pill.is-alert{border-color:var(--danger-border,color-mix(in srgb,var(--danger) 40%,var(--border)));background:var(--danger-soft,color-mix(in srgb,var(--danger) 10%,var(--surface)));color:var(--danger);font-weight:550}
.overview-grid{display:grid;grid-template-columns:minmax(0,1.28fr) minmax(0,1fr) minmax(0,.92fr);gap:var(--section-gap,14px)}
.overview-grid>.billing-summary-glow{display:flex;flex-direction:column;min-width:0;--ui-glow-radius:var(--radius-panel,14px);border-radius:var(--radius-panel,14px)}
.overview-grid>section,.overview-grid>.billing-summary-glow>section{display:flex;flex-direction:column;min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);padding:16px 18px;background:var(--surface);box-shadow:var(--panel-shadow);transition:border-color 180ms ease}
.overview-grid>.billing-summary-glow>.billing-summary{flex:1;height:100%;position:relative;overflow:hidden;background:var(--surface);border-color:color-mix(in srgb,var(--accent) 28%,var(--border))}
.overview-grid>.traffic-summary{position:relative;overflow:hidden;background:var(--surface)}
.overview-grid>.performance-summary{position:relative;overflow:hidden;background:var(--surface)}
.billing-summary>:not(.pearl-card-topo):not(.billing-dither){position:relative;z-index:1}
.billing-summary>.billing-dither.ui-dither-canvas{position:absolute;inset:0;width:100%;height:100%;min-height:0;border-radius:inherit;opacity:.16;pointer-events:none;z-index:0}
.pearl-card-topo{position:absolute;inset:0;width:100%;height:100%;color:var(--accent);opacity:.07;pointer-events:none;z-index:0}
.billing-summary>header,.section-heading{display:flex;align-items:center;gap:8px;justify-content:space-between}
.billing-summary h2,.section-heading h2{font-size:13.5px;font-weight:600;line-height:1.35}
.billing-summary h2{margin-right:auto}
.summary-icon{color:var(--accent);display:flex}
.section-heading>svg,.section-heading-tools{color:var(--muted)}
.section-heading-tools{display:inline-flex;align-items:center;gap:8px;flex:none}
.period-switch{display:flex;align-items:center;gap:2px;padding:2px;border:0;border-radius:var(--radius-control,8px);background:transparent}
.period-switch button{border:1px solid transparent;border-radius:var(--radius-control-inner,7px);padding:3px 9px;font-size:12px;font-weight:450;color:var(--muted);transition:background-color 180ms ease,color 180ms ease,border-color 180ms ease}
.period-switch button:hover{color:var(--text)}
.period-switch button[aria-pressed=true]{background:var(--ui-btn-bg,var(--surface));border-color:var(--ui-btn-border,var(--border));color:var(--text);font-weight:500;box-shadow:var(--ui-btn-shadow,none)}
.billing-label{color:var(--muted);font-size:12px;margin-top:10px}
.billing-value{display:flex;gap:6px;align-items:baseline;font-family:var(--font-display);font-size:clamp(24px,2.5vw,32px);font-weight:540;letter-spacing:-.04em;line-height:1.2;overflow-wrap:anywhere;font-variant-numeric:tabular-nums lining-nums}
.billing-value>span:not(.animated-number){font-size:16px;color:var(--muted)}
.billing-detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:12px 0}
.billing-detail dt{font-size:12px;color:var(--muted);margin-bottom:3px}
.billing-detail dd{font-size:13px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.billing-link{margin-top:auto;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--pearl-divider,var(--border));padding-top:10px;font-size:12.5px;color:var(--accent)}
.traffic-number{font-family:var(--font-display);font-size:30px;font-weight:540;line-height:1.2;letter-spacing:-.04em;margin-top:10px;font-variant-numeric:tabular-nums lining-nums;overflow-wrap:anywhere}
.traffic-total{font-size:12px;color:var(--muted)}
.traffic-facts{display:grid;gap:8px;border-top:1px solid var(--pearl-divider,var(--border));padding-top:10px;margin-top:12px}
.traffic-facts>div,.performance-summary dl>div{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:12.5px}
.traffic-facts dt,.performance-summary dt{color:var(--muted);font-size:12px}
.traffic-facts dd,.performance-summary dd{font-variant-numeric:tabular-nums;text-align:right}
.performance-summary dl{display:grid;gap:9px;margin-top:12px}
.performance-summary dl>.performance-main{align-items:center}
.performance-main dd{display:flex;align-items:center;justify-content:flex-end}
.performance-summary dl>div:nth-child(3){border-top:1px solid var(--pearl-divider,var(--border));padding-top:10px}
.card-micro-gauge{margin-top:auto;padding-top:10px}
.inventory-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);overflow:hidden}
.inventory-item{display:flex;align-items:center;gap:10px;padding:13px 16px;min-width:0;transition:background-color 200ms ease}
.inventory-item:hover{background:color-mix(in srgb,var(--accent) 5%,transparent)}
.inventory-item.is-alert-pulse{background:radial-gradient(circle at 12% 50%,color-mix(in srgb,var(--danger) 12%,transparent),transparent 70%)}
.inventory-item+.inventory-item{border-left:1px solid var(--pearl-divider,var(--border))}
.inventory-icon{display:grid;place-items:center;width:32px;height:32px;flex:none;border:1px solid var(--ui-btn-border,var(--border));border-radius:9px;background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);color:var(--accent)}
.inventory-item.is-alert-pulse .inventory-icon{border-color:color-mix(in srgb,var(--danger) 40%,var(--border));color:var(--danger)}
.inventory-item>span:nth-child(2){min-width:0;flex:1}
.inventory-item small{display:block;font-size:12px;color:var(--muted);margin-bottom:3px}
.inventory-item strong{display:flex;gap:8px;align-items:center;font-family:var(--font-display);font-size:18px;font-weight:560;font-variant-numeric:tabular-nums lining-nums;flex-wrap:wrap}
.inventory-item em{font-size:11.5px;font-weight:400;font-style:normal;color:var(--muted)}
.inventory-item>svg{color:var(--muted);flex:none}
.error-count{font-weight:500;color:var(--danger)}
.pearl-admin-overview a:focus-visible,.period-switch button:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:5px}
@media(max-width:1120px){.overview-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.overview-grid>.billing-summary-glow{grid-column:1/-1}.billing-value{font-size:32px}.inventory-item{padding:12px;gap:8px}.inventory-icon{display:none}}
@media(max-width:960px){.overview-heading{align-items:flex-start;flex-direction:column;gap:8px}.overview-heading-right{align-items:flex-start;width:100%}.ops-action-strip{justify-content:flex-start}}
@media(max-width:640px){.overview-heading h1{font-size:21px}.overview-grid{grid-template-columns:1fr}.overview-grid>section,.overview-grid>.billing-summary-glow>section{padding:16px}.inventory-strip{grid-template-columns:1fr}.inventory-item+.inventory-item{border-left:0;border-top:1px solid var(--border)}.inventory-icon{display:grid}.billing-value{font-size:29px}}
</style>
