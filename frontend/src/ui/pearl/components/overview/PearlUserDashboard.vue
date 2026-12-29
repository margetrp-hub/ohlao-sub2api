<template>
  <div class="pearl-workspace">
    <header v-show="!isDocked" class="workspace-heading">
      <div v-if="!isDocked"><p class="eyebrow">{{ t('workbench.title') }}</p><h1>{{ headline }}</h1></div>
      <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
        <RouterLink :to="plazaEnabled ? '/keys/connect' : '/keys'" class="connect-action" data-pearl-action="primary"><Code2 :size="15" />{{ t(plazaEnabled ? 'workbench.connect' : 'workbench.manageKeys') }}<ArrowUpRight :size="14" /></RouterLink>
      </Teleport>
    </header>
    <UiGlowBorder class="workspace-quickbar-glow" frame="flush" color="#60a5fa" :duration="6">
      <div class="workspace-quickbar" data-pearl-spotlight>
        <div class="quickbar-endpoint">
          <span class="pearl-live-dot" aria-hidden="true" />
          <span class="quickbar-label">{{ isZh ? 'API 接入地址' : 'API Base URL' }}</span>
          <code>{{ gatewayBaseUrl }}</code>
          <button type="button" class="quickbar-copy" :class="{ 'is-copied': copiedBase }" :aria-label="isZh ? '复制 API 接入地址' : 'Copy API Base URL'" @click="copyBaseUrl">
            <Check v-if="copiedBase" :size="13" class="pearl-pop-check" />
            <Copy v-else :size="13" />
            <span aria-live="polite">{{ copiedBase ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制' : 'Copy') }}</span>
          </button>
        </div>
        <div class="quickbar-links">
          <RouterLink to="/keys" class="quickbar-chip"><KeyRound :size="13" />{{ t('workbench.manageKeys') }}</RouterLink>
          <RouterLink v-if="plazaEnabled" to="/model-plaza" class="quickbar-chip"><Sparkles :size="13" />{{ t('workbench.browse') }}</RouterLink>
          <RouterLink v-if="channelMonitorEnabled" to="/monitor" class="quickbar-chip"><Activity :size="13" />{{ isZh ? '渠道监控' : 'Channel Health' }}</RouterLink>
        </div>
      </div>
    </UiGlowBorder>
    <!-- 上下文感知 + 意图驱动行动带：仅在检测到缺密钥或低余额时动态浮现，平时零噪音 -->
    <section v-if="contextAction" class="workspace-intent-banner" :data-tone="contextAction.tone" role="region" :aria-label="contextAction.title">
      <div class="intent-banner-copy">
        <strong>{{ contextAction.title }}</strong>
      </div>
      <RouterLink :to="contextAction.to" class="btn btn-primary btn-sm intent-banner-cta">
        <span>{{ contextAction.cta }}</span>
        <ArrowRight :size="14" aria-hidden="true" />
      </RouterLink>
    </section>
    <dl class="workspace-metrics pearl-stagger" :class="{ 'simple-mode': authStore.isSimpleMode }">
      <div class="metric-with-gauge"><dt><Activity :size="14" />{{ t('dashboard.todayRequests') }}</dt><dd><PearlAnimatedNumber :value="stats?.today_requests ?? NaN" :duration="280" /></dd><small>{{ t('common.total') }} {{ stats?.total_requests.toLocaleString() ?? '—' }}</small><PearlMicroGauge class="metric-micro-gauge" mode="spectrum" :values="recentActivitySpark" /></div>
      <div><dt><Layers3 :size="14" />{{ t('dashboard.todayTokens') }}</dt><dd><PearlAnimatedNumber :value="stats?.today_tokens ?? NaN" compact :duration="280" /></dd><small :title="stats?.total_tokens.toLocaleString()">{{ t('dashboard.totalTokens') }} {{ compactNumber(stats?.total_tokens ?? NaN) }}</small></div>
      <div v-if="!authStore.isSimpleMode"><dt><Wallet :size="14" />{{ t('dashboard.todayCost') }}<PearlHint :title="isZh ? '实际扣费' : 'Actual cost'" :text="isZh ? '基准价 × 分组倍率 × 个人或会员折扣。缓存命中享折扣。' : 'List price × group rate × discount. Cache rates apply.'" :label="isZh ? '查看实际扣费说明' : 'Explain actual cost'" /></dt><dd><PearlAnimatedNumber :value="stats?.today_actual_cost ?? NaN" prefix="$" :precision="4" :duration="280" /></dd><small>{{ t('dashboard.actual') }} · USD</small></div>
      <div class="metric-with-gauge"><dt><Gauge :size="14" />{{ t('dashboard.performance') }}<PearlHint align="right" :title="isZh ? '吞吐量' : 'Live Throughput'" :text="isZh ? '每分钟请求数（RPM）和 Token 数（TPM）。' : 'Requests (RPM) and tokens (TPM) per minute.'" :label="isZh ? '查看 RPM/TPM 说明' : 'Explain RPM and TPM'" /></dt><dd class="metric-dot-dd"><PearlAnimatedNumber :value="stats?.rpm ?? NaN" :precision="1" :duration="280" /><span>RPM</span></dd><small :title="stats?.tpm.toLocaleString()">{{ compactNumber(stats?.tpm ?? NaN) }} TPM</small><PearlMicroGauge class="metric-micro-gauge" mode="ruler" :ratio="userRpmRatio" :ideal-ratio="0.7" /></div>
    </dl>
    <div class="workspace-overview">
      <div class="workspace-primary">
        <section class="workspace-activity"><slot name="charts" /></section>
        <section class="workspace-models" :aria-busy="historyLoading">
          <div class="section-heading"><h2>{{ t('workbench.recent') }}</h2><RouterLink v-if="plazaEnabled" to="/model-plaza" class="section-link">{{ t('workbench.browse') }}<ArrowUpRight :size="13" /></RouterLink><RouterLink v-else-if="availableChannelsEnabled" to="/available-channels" class="section-link">{{ t('nav.availableChannels') }}<ArrowUpRight :size="13" /></RouterLink></div>
          <p v-if="historyLoading && !historyLoaded" class="workspace-empty" role="status">{{ t('common.loading') }}</p>
          <p v-else-if="!historyLoaded" class="workspace-empty">{{ t('workbench.historyUnavailable') }}</p>
          <div v-else-if="sessions.length" class="session-grid pearl-stagger">
            <RouterLink v-for="session in sessions" :key="JSON.stringify([session.model, session.group_id])" :to="plazaEnabled ? continuationRoute(session) : '/keys'" class="session-card" data-pearl-action="card">
              <div class="session-top"><span class="session-icon"><PlatformIcon :platform="(session.group?.platform || 'unknown') as GroupPlatform" size="md" /></span><ArrowUpRight :size="15" /></div>
              <h3>{{ session.model }}</h3><PearlGroupBadge :group-id="session.group?.id ?? session.group_id" :name="session.group?.name" :platform="session.group?.platform" />
              <p><Clock3 :size="12" /><time :datetime="session.created_at">{{ formatDate(session.created_at) }}</time></p>
            </RouterLink>
          </div>
          <div v-else class="workspace-empty"><h3>{{ t(isNew ? 'workbench.welcome' : 'workbench.empty') }}</h3><RouterLink :to="plazaEnabled ? '/keys/connect' : '/keys'" class="section-link">{{ t(plazaEnabled ? 'workbench.connect' : 'workbench.manageKeys') }}<ArrowRight :size="14" /></RouterLink></div>
        </section>
        <section class="workspace-recent"><slot name="recent" /></section>
      </div>
      <aside class="workspace-account">
        <UiGlowBorder v-if="!authStore.isSimpleMode" class="wallet-card-glow" frame="flush" trigger="hover" :duration="7">
        <section class="wallet-card">
          <UiDitherCanvas v-if="canRenderCanvas" class="wallet-dither" :color="ditherColor" :intensity="0.24" paused />
          <svg class="pearl-card-topo" viewBox="0 0 320 220" preserveAspectRatio="none" aria-hidden="true">
            <path d="M-20 180 C 60 120, 140 210, 220 130 T 350 70" fill="none" stroke="currentColor" stroke-width="1" />
            <path d="M-20 140 C 70 80, 150 175, 240 95 T 350 35" fill="none" stroke="currentColor" stroke-width="1" />
            <path d="M-20 100 C 80 45, 160 140, 260 55 T 350 5" fill="none" stroke="currentColor" stroke-width="1" />
            <circle cx="272" cy="44" r="28" fill="none" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 4" />
          </svg>
          <div class="wallet-heading"><span class="wallet-icon" data-pearl-glint="icon" aria-hidden="true"><Wallet :size="18" :stroke-width="1.6" /></span><span>{{ t('dashboard.balance') }}</span><PearlLiveBars :bars="4" tone="wallet" speed="calm" /><small>USD</small></div>
          <p class="wallet-value"><span>$</span><b class="wallet-number"><PearlAnimatedNumber :value="user?.balance ?? NaN" :precision="2" :duration="280" /></b></p>
          <dl v-if="(user?.frozen_balance ?? 0) > 0" class="wallet-frozen">
            <dt class="inline-flex items-center gap-1">
              <Clock3 :size="13" />
              <span>{{ isZh ? '冻结金额' : 'Frozen' }}</span>
              <PearlHint
                align="right"
                :title="isZh ? '冻结金额说明' : 'Frozen balance'"
                :text="isZh ? '包含正在进行的 API 请求预占额度，以及退款审核期间暂锁的余额；请求结算或审核结束后自动处理。' : 'Includes temporary holds for in-flight API requests and funds locked during pending refund reviews; settled automatically once complete.'"
                :label="isZh ? '查看冻结金额说明' : 'Explain frozen balance'"
              />
            </dt>
            <dd>${{ (user?.frozen_balance ?? 0).toFixed(2) }}</dd>
          </dl>
          <RouterLink :to="walletAction.to" class="wallet-action" data-pearl-action="primary" data-pearl-glint="action"><span class="wallet-action-label">{{ walletAction.label }}</span><ArrowRight :size="15" aria-hidden="true" /></RouterLink>
        </section>
        </UiGlowBorder>
        <section v-if="!authStore.isSimpleMode && bonusWallets.length" class="account-card" data-pearl-spotlight>
          <div class="section-heading"><h2>{{ isZh ? '赠金钱包' : 'Bonus Wallets' }}</h2><Wallet :size="15" /></div>
          <dl class="account-facts">
            <div v-for="bw in bonusWallets" :key="bw.subsite_id">
              <dt>{{ bw.site_name || `#${bw.subsite_id}` }}</dt>
              <dd class="font-mono font-semibold" style="color: var(--accent);">${{ bw.balance.toFixed(2) }}</dd>
            </div>
          </dl>
          <button type="button" class="section-link" @click="openBonusLedgerModal">
            {{ isZh ? '查看赠金明细' : 'View Bonus Ledger' }}<ArrowUpRight :size="13" />
          </button>
        </section>
        <section class="account-card" data-pearl-spotlight>
          <div class="section-heading"><h2>{{ t('workbench.account') }}</h2><KeyRound :size="15" /></div>
          <dl class="account-facts"><div><dt>{{ t('dashboard.apiKeys') }}</dt><dd>{{ stats?.active_api_keys ?? '—' }} / {{ stats?.total_api_keys ?? '—' }}</dd></div><div><dt class="inline-flex items-center gap-1">{{ t('workbench.concurrency') }}<PearlHint align="right" :text="isZh ? '并发超限时返回 429。' : 'Excess requests return 429.'" :label="isZh ? '查看并发说明' : 'Explain concurrency'" /></dt><dd>{{ user?.concurrency ?? '—' }}</dd></div><div><dt class="inline-flex items-center gap-1">{{ t('workbench.rpm') }}<PearlHint align="right" :text="isZh ? '不限时仍受渠道容量限制。' : 'Channel limits still apply.'" :label="isZh ? '查看 RPM 限制说明' : 'Explain RPM limit'" /></dt><dd>{{ user?.rpm_limit || t('workbench.unlimited') }}</dd></div></dl>
          <RouterLink to="/keys" class="section-link">{{ t('workbench.manageKeys') }}<ArrowUpRight :size="13" /></RouterLink>
        </section>
        <section v-if="!authStore.isSimpleMode && subscriptionsEnabled" class="account-card subscriptions-card" data-pearl-spotlight>
          <div class="section-heading"><h2>{{ t('workbench.subscriptions') }}</h2><Layers3 :size="15" /></div>
          <p v-if="!subscriptions.loaded" class="muted-note" :role="subscriptions.loading ? 'status' : undefined">{{ t(subscriptions.loading ? 'common.loading' : 'common.notAvailable') }}</p>
          <p v-else-if="!subscriptions.activeSubscriptions.length" class="muted-note">{{ t('workbench.noSubscriptions') }}</p>
          <article v-for="subscription in subscriptions.activeSubscriptions" :key="subscription.id" class="subscription-row">
            <PearlGroupBadge :group-id="subscription.group_id" :name="subscription.group?.name" :platform="subscription.group?.platform" />
            <dl class="account-facts"><div v-if="subscription.group?.daily_limit_usd != null"><dt>{{ t('dashboard.platformQuota.daily') }}</dt><dd>${{ subscription.daily_usage_usd.toFixed(2) }} / ${{ subscription.group.daily_limit_usd.toFixed(2) }}</dd></div><div v-if="subscription.group?.monthly_limit_usd != null"><dt>{{ t('dashboard.platformQuota.monthly') }}</dt><dd>${{ subscription.monthly_usage_usd.toFixed(2) }} / ${{ subscription.group.monthly_limit_usd.toFixed(2) }}</dd></div><div><dt>{{ t('keys.expiresAt') }}</dt><dd>{{ subscription.expires_at ? formatDate(subscription.expires_at) : t('keys.noExpiration') }}</dd></div></dl>
          </article>
          <RouterLink to="/subscriptions" class="section-link">{{ t('nav.mySubscriptions') }}<ArrowUpRight :size="13" /></RouterLink>
        </section>
        <section class="account-card quick-ecosystem-card" data-pearl-spotlight>
          <div class="section-heading"><h2>{{ isZh ? '快捷入口' : 'Quick Links' }}</h2><Compass :size="15" /></div>
          <nav class="ecosystem-links">
            <RouterLink v-if="gameEnabled" to="/activities/game" class="ecosystem-link"><span>{{ isZh ? '游戏中心' : 'Game Center' }}</span><ArrowUpRight :size="13" /></RouterLink>
            <RouterLink v-if="studioEnabled" to="/studio" class="ecosystem-link"><span>{{ isZh ? 'AI 创作工坊' : 'AI Studio' }}</span><ArrowUpRight :size="13" /></RouterLink>
            <RouterLink to="/profile" class="ecosystem-link"><span>{{ appStore.isSubsite ? (isZh ? '个人中心' : 'Profile') : (isZh ? '会员等级' : 'Membership Tier') }}</span><ArrowUpRight :size="13" /></RouterLink>
            <RouterLink v-if="pointsActivityEnabled" to="/activities/checkin" class="ecosystem-link"><span>{{ isZh ? '签到积分' : 'Check-In Points' }}</span><ArrowUpRight :size="13" /></RouterLink>
            <RouterLink to="/redeem" class="ecosystem-link"><span>{{ isZh ? '兑换码 / 卡密激活' : 'Redeem Code' }}</span><ArrowUpRight :size="13" /></RouterLink>
            <RouterLink to="/docs" class="ecosystem-link"><span>{{ isZh ? '接入指南与 SDK 示例' : 'API Docs & SDKs' }}</span><ArrowUpRight :size="13" /></RouterLink>
          </nav>
        </section>
      </aside>
    </div>
    <details v-if="stats" class="workspace-details"><summary>{{ t('workbench.details') }}</summary><div class="details-body"><PearlWorkspaceDetails :stats="stats" :platform-quotas="platformQuotas" :simple="authStore.isSimpleMode" /></div></details>
    <BaseDialog :show="showBonusLedger" :title="isZh ? '赠金收支明细' : 'Bonus Ledger'" width="wide" @close="showBonusLedger = false">
      <div v-if="bonusLedgerLoading" class="py-8 text-center text-xs text-[var(--muted)]" role="status">{{ t('common.loading') }}</div>
      <div v-else-if="bonusLedgerError" class="flex flex-col items-center gap-3 py-8 text-center text-xs" role="alert">
        <p class="text-[var(--danger)]">{{ bonusLedgerError }}</p>
        <button type="button" class="btn btn-secondary btn-xs" @click="openBonusLedgerModal">{{ isZh ? '重新加载' : 'Retry' }}</button>
      </div>
      <div v-else-if="!bonusLedgerItems.length" class="py-8 text-center text-xs text-[var(--muted)]">{{ isZh ? '暂无赠金流水' : 'No bonus ledger entries' }}</div>
      <div v-else tabindex="0" role="region" :aria-label="isZh ? '赠金流水' : 'Bonus ledger'" class="overflow-x-auto">
        <table class="min-w-full divide-y divide-[var(--border)] text-left text-xs">
          <thead class="text-[var(--muted)]">
            <tr>
              <th class="py-2 pr-3">{{ isZh ? '类型' : 'Action' }}</th>
              <th class="py-2 pr-3">{{ isZh ? '变动' : 'Amount' }}</th>
              <th class="py-2 pr-3">{{ isZh ? '余额变化' : 'Balance' }}</th>
              <th class="py-2 pr-3">{{ isZh ? '备注' : 'Remark' }}</th>
              <th class="py-2">{{ isZh ? '时间' : 'Time' }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--border)]">
            <tr v-for="entry in bonusLedgerItems" :key="entry.id">
              <td class="py-2 pr-3">{{ bonusActionLabel(entry.action) }}</td>
              <td class="py-2 pr-3 font-mono" :style="{ color: entry.amount >= 0 ? 'var(--success)' : 'var(--warning)' }">
                {{ entry.amount >= 0 ? '+' : '' }}{{ entry.amount.toFixed(4) }}
              </td>
              <td class="py-2 pr-3 font-mono">${{ entry.balance_before.toFixed(2) }} → ${{ entry.balance_after.toFixed(2) }}</td>
              <td class="py-2 pr-3">{{ entry.remark || '—' }}</td>
              <td class="py-2 text-[var(--muted)]">{{ formatDate(entry.created_at) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Activity, ArrowRight, ArrowUpRight, Check, Clock3, Code2, Compass, Copy, Gauge, KeyRound, Layers3, Sparkles, Wallet } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { formatDate } from '@/utils/format'
import { compactNumber } from '../usage/usageAnalytics'
import { recentModelSessions, isNewWorkbenchUser, continuationRoute } from '@/components/user/dashboard/workbench'
import PearlWorkspaceDetails from './PearlWorkspaceDetails.vue'
import PearlAnimatedNumber from '@/ui/pearl/components/primitives/PearlAnimatedNumber.vue'
import PearlLiveBars from '@/ui/pearl/components/primitives/PearlLiveBars.vue'
import PearlMicroGauge from '@/ui/pearl/components/primitives/PearlMicroGauge.vue'
import PearlHint from '@/ui/pearl/components/primitives/PearlHint.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import PearlGroupBadge from '@/ui/pearl/components/keys/PearlGroupBadge.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { listMyBonusLedger, listMyBonusWallets, type SubsiteBonusLedgerItem, type SubsiteBonusWalletView } from '@/api/subsiteAdmin'
import { UiDitherCanvas, UiGlowBorder } from '@ai-design-system/ui/effects'
import { PALETTE_DITHER_COLOR, pearlPalette } from '@/ui/pearl/appearance'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import type { UserDashboardStats } from '@/api/usage'
import type { GroupPlatform, PlatformQuotaItem, UsageLog } from '@/types'

const props = defineProps<{ stats: UserDashboardStats | null; platformQuotas: PlatformQuotaItem[] | null; recentUsage: UsageLog[]; historyLoaded: boolean; historyLoading: boolean }>()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const authStore = useAuthStore()
const appStore = useAppStore()
const subscriptions = useSubscriptionStore()
const canRenderCanvas = typeof navigator === 'undefined' || !/jsdom/i.test(navigator.userAgent || '')
const ditherColor = computed(() => PALETTE_DITHER_COLOR[pearlPalette.value] ?? '#38bdf8')
const user = computed(() => authStore.user)
const headline = computed(() => {
  const name = user.value?.username?.trim()
  if (isZh.value) return name ? `${name}，欢迎回到工作台` : '开发者工作台'
  return name ? `Welcome back, ${name}` : 'Developer Workbench'
})
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: headline.value,
  hasActions: true,
}))
const gatewayBaseUrl = computed(() => {
  const configured = String(appStore.cachedPublicSettings?.api_base_url || appStore.apiBaseUrl || '').trim()
  if (configured) return `${configured.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1`
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://api.example.com'
  return `${origin.replace(/\/+$/, '')}/v1`
})
const copiedBase = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copyTimer))
async function copyBaseUrl() {
  try {
    await navigator.clipboard.writeText(gatewayBaseUrl.value)
    clearTimeout(copyTimer)
    copiedBase.value = true
    copyTimer = setTimeout(() => { copiedBase.value = false }, 1800)
  } catch {
    copiedBase.value = false
    appStore.showError(isZh.value ? '复制失败，请手动复制地址' : 'Copy failed. Select the address to copy it manually.')
  }
}
const plazaEnabled = computed(() => appStore.cachedPublicSettings?.model_plaza_enabled !== false)
const paymentEnabled = computed(() => appStore.cachedPublicSettings?.payment_enabled !== false)
const walletAction = computed(() =>
  paymentEnabled.value
    ? { to: '/purchase', label: isZh.value ? '充值余额' : 'Top Up Balance' }
    : { to: '/redeem', label: t('dashboard.redeemCode') },
)
const availableChannelsEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.availableChannels))
const channelMonitorEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.channelMonitor))
const subscriptionsEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))
const gameEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.game))
const pointsActivityEnabled = computed(() => !appStore.isSubsite || gameEnabled.value)
const studioEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.studio))
const sessions = computed(() => recentModelSessions(props.recentUsage))
const isNew = computed(() => props.stats != null && isNewWorkbenchUser(props.stats, props.historyLoaded, props.recentUsage))
const userRpmRatio = computed(() => {
  const v = props.stats?.rpm
  if (!Number.isFinite(v) || Number(v) <= 0) return 0
  return Math.min(1, Number(v) / 60)
})
const recentActivitySpark = computed(() =>
  (props.recentUsage ?? []).slice(0, 16).reverse().map((row) =>
    Number((row.input_tokens || 0) + (row.output_tokens || 0) + (row.cache_read_tokens || 0) + (row.cache_creation_tokens || 0)),
  ),
)
const bonusWallets = ref<SubsiteBonusWalletView[]>([])
const showBonusLedger = ref(false)
const bonusLedgerLoading = ref(false)
const bonusLedgerError = ref('')
const bonusLedgerItems = ref<SubsiteBonusLedgerItem[]>([])

const contextAction = computed(() => {
  if (props.stats && props.stats.active_api_keys === 0) {
    return {
      tone: 'accent',
      title: isZh.value ? '暂无可用密钥' : 'No active API key yet',
      cta: isZh.value ? '创建密钥' : 'Create key',
      to: '/keys?action=create',
    }
  }
  const bal = user.value?.balance
  const hasSubs = subscriptions.activeSubscriptions.length > 0
  if (!authStore.isSimpleMode && typeof bal === 'number' && bal < 2 && !hasSubs && appStore.cachedPublicSettings?.payment_enabled !== false) {
    return {
      tone: 'warning',
      title: isZh.value ? `余额偏低（$${bal.toFixed(2)}）` : `Low available balance ($${bal.toFixed(2)})`,
      cta: isZh.value ? '快速充值 ¥100' : 'Quick Top Up',
      to: '/purchase?amount=100',
    }
  }
  return null
})

function bonusActionLabel(action: string): string {
  if (!isZh.value) return action
  if (action === 'redeem') return '赠金码兑换'
  if (action === 'usage') return '自营通道消费'
  if (action === 'admin_adjust' || action === 'adjust') return '调账'
  return action
}

async function loadBonusWallets(): Promise<void> {
  if (authStore.isSimpleMode || typeof listMyBonusWallets !== 'function') return
  try {
    bonusWallets.value = (await listMyBonusWallets()) || []
  } catch {
    bonusWallets.value = []
  }
}

async function openBonusLedgerModal(): Promise<void> {
  showBonusLedger.value = true
  if (typeof listMyBonusLedger !== 'function') return
  bonusLedgerLoading.value = true
  bonusLedgerError.value = ''
  try {
    const subsiteId = bonusWallets.value[0]?.subsite_id
    const res = await listMyBonusLedger({ page: 1, page_size: 30, ...(subsiteId ? { subsite_id: subsiteId } : {}) })
    bonusLedgerItems.value = res.items || []
  } catch {
    bonusLedgerItems.value = []
    bonusLedgerError.value = isZh.value ? '加载赠金流水失败，请稍后重试' : 'Failed to load bonus ledger'
  } finally {
    bonusLedgerLoading.value = false
  }
}

onMounted(() => {
  if (!authStore.isSimpleMode) {
    if (subscriptionsEnabled.value) {
      subscriptions.fetchActiveSubscriptions().catch(() => {})
    }
    void loadBonusWallets()
  }
})
</script>

<style scoped>
.pearl-workspace{display:grid;gap:var(--section-gap,14px);min-width:0;color:var(--text)}
.workspace-intent-banner{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 16px;border:1px solid color-mix(in srgb,var(--accent) 28%,var(--border));border-radius:12px;background:color-mix(in srgb,var(--accent) 6%,var(--surface))}
.workspace-intent-banner[data-tone='warning']{border-color:color-mix(in srgb,var(--warning,#d97706) 36%,var(--border));background:color-mix(in srgb,var(--warning,#d97706) 8%,var(--surface))}
.intent-banner-copy{min-width:0}
.intent-banner-copy strong{display:block;font-size:13.5px;font-weight:600;color:var(--text)}
.intent-banner-cta{flex:none;display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
@media(max-width:640px){.workspace-intent-banner{flex-direction:column;align-items:flex-start}}
.workspace-heading,.section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}
.eyebrow{color:var(--muted);font-size:12px;font-weight:550;letter-spacing:.15em;margin-bottom:2px}
.workspace-heading h1{font-family:var(--font-display);font-size:clamp(20px,1.8vw,24px);font-weight:560;letter-spacing:-.035em;line-height:1.2;overflow-wrap:anywhere}
.workspace-heading>div{min-width:0}
.connect-action{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-size:12px;font-weight:500;background:var(--accent);color:var(--on-accent,#ffffff);padding:8px 13px;border-radius:var(--radius-control,10px);white-space:nowrap}
.workspace-quickbar-glow{--ui-glow-radius:var(--radius-panel,14px);border-radius:var(--radius-panel,14px)}
.wallet-card-glow{--ui-glow-radius:var(--radius-panel,14px);border-radius:var(--radius-panel,14px)}
.workspace-quickbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:9px 14px;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow)}
.quickbar-endpoint{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.quickbar-label{font-size:12px;color:var(--muted);white-space:nowrap}
.quickbar-endpoint code{font-family:var(--font-mono,ui-monospace,monospace);font-size:12px;line-height:1.4;color:var(--text);padding:3px 10px;border-radius:var(--radius-control,7px);background:var(--ui-btn-bg,var(--surface));border:1px solid var(--ui-btn-border,var(--border));overflow-wrap:anywhere}
.quickbar-copy{display:inline-flex;min-width:calc(3em + 39px);justify-content:center;align-items:center;gap:5px;padding:4px 10px;border:1px solid color-mix(in srgb,var(--accent) 32%,var(--border));border-radius:var(--radius-control,7px);background:var(--accent-soft);color:var(--accent);font-size:12px;font-weight:500;cursor:pointer;transition:background .2s ease,transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.quickbar-copy:hover{background:color-mix(in srgb,var(--accent) 20%,var(--surface));transform:translateY(-1px)}
.quickbar-links{display:flex;align-items:center;gap:7px;flex-wrap:wrap}
.quickbar-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border:1px solid var(--ui-btn-border,var(--border));border-radius:var(--radius-control,8px);background:var(--ui-btn-bg,var(--surface));box-shadow:var(--ui-btn-shadow,none);color:var(--text);font-size:12px;font-weight:500;transition:border-color .2s ease,background-color .2s ease,box-shadow .2s ease,color .2s ease,transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.quickbar-chip:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--border));background:var(--ui-btn-bg-hover,var(--surface));box-shadow:var(--ui-btn-shadow-hover,none);color:var(--accent);transform:translateY(-1px)}
.quickbar-copy.is-copied{background:var(--success-soft,color-mix(in srgb,var(--success) 10%,transparent));color:var(--success);border-color:color-mix(in srgb,var(--success) 32%,var(--border))}
.quickbar-copy:focus-visible,.quickbar-chip:focus-visible,.wallet-action:focus-visible{outline:2px solid currentColor;outline-offset:2px}
@media(prefers-reduced-motion:no-preference){
  .quickbar-copy,.quickbar-chip{transition-duration:160ms}
  .quickbar-copy:active,.quickbar-chip:active{transform:translateY(1px);transition-duration:90ms}
  .wallet-action>svg{transition:transform 180ms var(--craft-spring)}
  .wallet-action:is(:hover,:focus-visible)>svg{transform:translateX(3px)}
}
.workspace-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);overflow:hidden}
.workspace-metrics>div{display:flex;flex-direction:column;min-width:0;padding:15px 18px}
.workspace-metrics>div+div{border-left:1px solid var(--pearl-divider,var(--border))}
.workspace-metrics dt{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px;font-weight:500}
.workspace-metrics dd{font-family:var(--font-display);font-size:clamp(22px,2vw,28px);font-weight:540;letter-spacing:-.035em;line-height:1.25;margin:5px 0 3px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums lining-nums}
.workspace-metrics dd.metric-dot-dd{display:flex;align-items:baseline;gap:6px;min-height:36px}
.workspace-metrics dd>span:not(.animated-number):not(.pearl-dot-number){font-size:14px;color:var(--muted);letter-spacing:0;margin:0 5px}
.workspace-metrics small{font-size:11.5px;color:var(--muted)}
.metric-micro-gauge{margin-top:auto;padding-top:8px}
.workspace-metrics.simple-mode{grid-template-columns:repeat(3,minmax(0,1fr))}
.workspace-overview{display:grid;grid-template-columns:minmax(0,1fr) 280px;align-items:start;gap:var(--section-gap,14px)}
.workspace-primary{display:grid;align-content:start;gap:var(--section-gap,14px);min-width:0}
.workspace-activity,.workspace-account,.workspace-models,.workspace-recent{min-width:0}
.workspace-models{border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);padding:16px 20px}
.workspace-account{display:grid;gap:var(--section-gap,14px)}
.wallet-card{position:relative;overflow:hidden;padding:16px 18px;border:1px solid var(--wallet-border);border-radius:var(--radius-panel,14px);background:var(--wallet-surface);color:var(--wallet-text);box-shadow:var(--panel-shadow)}
.wallet-card>:not(.pearl-card-topo):not(.wallet-dither){position:relative;z-index:1}
.wallet-card>.wallet-dither.ui-dither-canvas{position:absolute;inset:0;width:100%;height:100%;min-height:0;border-radius:inherit;opacity:.18;pointer-events:none;z-index:0}
.pearl-card-topo{position:absolute;inset:0;width:100%;height:100%;color:var(--wallet-text,var(--accent));opacity:.08;pointer-events:none;z-index:0}
.wallet-heading{display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:550}
.wallet-icon{width:30px;height:30px;flex:none;display:grid;place-items:center;border:1px solid var(--wallet-border);border-radius:9px;background:color-mix(in srgb,var(--wallet-text) 8%,transparent);color:var(--wallet-text)}
.wallet-heading small{margin-left:auto;font-family:var(--font-mono,monospace);font-size:11.5px;color:var(--wallet-muted)}
.wallet-value{display:flex;gap:6px;align-items:baseline;margin:12px 0 14px;font-family:var(--font-display);font-size:32px;font-weight:540;line-height:1.15;letter-spacing:-.05em;overflow-wrap:anywhere;font-variant-numeric:tabular-nums lining-nums}
.wallet-value>span{font-size:18px;color:var(--wallet-muted)}
.wallet-number{min-width:0;font-weight:inherit;overflow-wrap:anywhere}
.wallet-frozen{display:flex;justify-content:space-between;gap:12px;font-size:12px;color:var(--wallet-muted);margin-bottom:10px}
.wallet-frozen dt{display:flex;gap:6px;align-items:center}
.wallet-frozen dd{color:var(--wallet-text);font-variant-numeric:tabular-nums}
.wallet-action{display:grid;grid-template-columns:15px minmax(0,1fr) 15px;align-items:center;gap:10px;min-height:36px;border:1px solid var(--wallet-border);border-radius:var(--radius-control,10px);padding:7px 10px;font-size:12px;line-height:1.4;color:var(--wallet-text);background:color-mix(in srgb,var(--wallet-text) 8%,transparent)}
.wallet-action-label{grid-column:2;grid-row:1;min-width:0;text-align:center;overflow-wrap:anywhere;font-weight:500}
.wallet-action>svg{grid-column:3;grid-row:1}
.account-card{border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);padding:16px 18px}
.section-heading h2{font-size:15px;font-weight:600;line-height:1.35}
.section-heading>svg{color:var(--muted)}
.account-facts{display:grid;gap:8px;margin:12px 0}
.account-facts>div{display:flex;justify-content:space-between;gap:10px;font-size:12.5px}
.account-facts>div>*{min-width:0}
.account-facts dt{color:var(--muted);font-size:12px}
.account-facts dd{text-align:right;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.section-link{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--accent)}
.muted-note{font-size:12px;color:var(--muted);margin:12px 0}
.subscription-row{margin-top:10px;border-bottom:1px solid var(--pearl-divider,var(--border))}
.subscriptions-card>.section-link{margin-top:10px}
.ecosystem-links{display:grid;gap:3px;margin-top:10px}
.ecosystem-link{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 9px;border-radius:8px;font-size:12.5px;color:var(--text);transition:background-color .2s ease,color .2s ease,transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.ecosystem-link:hover{background:var(--surface-soft);color:var(--accent);transform:translateX(2px)}
.session-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),280px));gap:12px;margin-top:12px}
.session-card{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:6px 10px;min-width:0;padding:12px 14px;border:1px solid var(--ui-btn-border,var(--border));border-radius:12px;background:var(--ui-btn-bg,var(--surface));transition:border-color 200ms ease,background-color 200ms ease,box-shadow 200ms ease,transform 240ms var(--craft-spring-soft,cubic-bezier(.22,1.12,.36,1));box-shadow:var(--ui-btn-shadow,none)}
.session-card:hover{border-color:color-mix(in srgb,var(--accent) 42%,var(--border));background:var(--ui-btn-bg-hover,var(--surface));box-shadow:var(--ui-btn-shadow-hover,none)}
.session-top{display:contents}.session-top>svg{display:none}.session-card>*:not(.session-top):not(h3){grid-column:1/-1}
.session-icon{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;border:1px solid color-mix(in srgb,var(--accent) 20%,var(--border));background:color-mix(in srgb,var(--accent) 9%,var(--surface));color:var(--accent)}
.session-card h3{font-size:13.5px;font-weight:600;overflow-wrap:anywhere;letter-spacing:-.015em;margin:0}
.session-card p{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-top:auto;padding-top:4px}
.workspace-empty{padding:28px;border:1px dashed var(--border);border-radius:var(--radius-panel,12px);font-size:12px;color:var(--muted);margin-top:14px}
.workspace-empty h3{font-size:14.5px;color:var(--text);margin-bottom:12px}
.workspace-details{border-top:1px solid var(--pearl-divider,var(--border));padding-top:16px;font-size:12px;color:var(--muted)}
.workspace-details summary{cursor:pointer;width:fit-content}
.details-body{display:grid;gap:16px;padding-top:20px}
.pearl-workspace a:focus-visible,.workspace-details summary:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:5px}
:deep(.workspace-recent>.card){border-radius:var(--radius-panel,14px);border-color:var(--border);background:var(--surface);box-shadow:none}
:deep(.details-body .dashboard-stat-card){border-radius:10px;box-shadow:none;border-color:var(--border);background:var(--surface)}
@media(max-width:1200px){.workspace-overview{grid-template-columns:minmax(0,1fr) 260px}.workspace-metrics>div{padding:18px}}
@media(max-width:960px){.workspace-overview{grid-template-columns:minmax(0,1fr)}.workspace-account{order:-1;grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}.subscriptions-card,.quick-ecosystem-card{grid-column:1/-1}.workspace-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.workspace-metrics>div:nth-child(3){border-left:0}.workspace-metrics>div:nth-child(n+3){border-top:1px solid var(--border)}.workspace-metrics.simple-mode>div:nth-child(3){border-top:0;border-left:1px solid var(--border)}}
@media(max-width:560px){.workspace-heading{align-items:flex-start;gap:12px}.workspace-heading h1{font-size:22px}.connect-action{font-size:12.5px;padding:9px 11px;gap:5px}.workspace-metrics>div{padding:16px}.workspace-metrics dd{font-size:25px}.workspace-account{grid-template-columns:1fr}.session-card{flex-basis:100%}.session-card p{margin-top:0}.workspace-metrics dt{font-size:12.5px}.wallet-value{font-size:34px}.workspace-metrics.simple-mode{grid-template-columns:1fr}.workspace-metrics.simple-mode>div+div{border-left:0;border-top:1px solid var(--border)}}
@media(max-width:420px){.workspace-heading{flex-direction:column}.workspace-metrics:not(.simple-mode)>div{padding:14px 12px}.workspace-metrics dd{font-size:23px}.workspace-metrics dt{flex-wrap:wrap}.wallet-value{font-size:30px}}
@media(prefers-reduced-motion:reduce){.session-card,.ecosystem-link,.quickbar-chip,.quickbar-copy{transition:none}.session-card:hover,.ecosystem-link:hover,.quickbar-chip:hover,.quickbar-copy:hover{transform:none}}
</style>
