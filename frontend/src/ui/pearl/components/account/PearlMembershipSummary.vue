<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Award, Check, Crown, Gem, Info, Medal, RefreshCw, Sparkles } from '@lucide/vue'
import { getMembership, type UserMembership, type MembershipTier } from '@/api/membership'
import { useAppStore } from '@/stores/app'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import PearlRollingNumber from '../primitives/PearlRollingNumber.vue'
const props = defineProps<{ userId?: number }>()
const appStore = useAppStore()
const { locale } = useI18n()
const text = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const icons = [Award, Medal, Award, Crown, Gem, Sparkles]
const name = (tier: MembershipTier) => tier.name
const member = ref<UserMembership | null>(null)
const loading = ref(false)
const failed = ref(false)
let controller: AbortController | null = null
const isDedicatedTrack = computed(() => (member.value?.tiers?.length ?? 0) === 1)
const isSubsiteOwnerTrack = computed(() => Boolean(member.value?.tier?.name?.includes('站长')))
const showCheckinLink = computed(() => {
  if (isSubsiteOwnerTrack.value) return false
  if (appStore.isSubsite) return isFeatureFlagEnabled(FeatureFlags.game)
  return true
})
const dedicatedTrackHint = computed(() => {
  const tier = member.value?.tier
  if (!tier) return ''
  if (tier.name.includes('站长')) {
    return (tier.discount ?? 1) < 1
      ? text(`分站站长专属拿货折扣率 ×${(tier.discount ?? 1).toFixed(2)}，站内消耗与分润均按此底价结算。`, `Subsite owner dedicated cost rate ×${(tier.discount ?? 1).toFixed(2)}; personal API keys and spread profit settle at this base rate.`)
      : text('分站站长专属费率轨道，不叠加 C 端消费阶梯与充值阶梯赠金。', 'Subsite owner dedicated track; C2C membership tiers and recharge bonus tiers do not apply.')
  }
  if (tier.name.includes('团队')) {
    return text(`企业团队专属共享折扣 ×${(tier.discount ?? 1).toFixed(2)}，已替代个人阶梯成长体系。`, `Enterprise team shared discount ×${(tier.discount ?? 1).toFixed(2)} replaces individual membership tiers.`)
  }
  return text('当前账户按所在站点定价与费率规则独立结算。', 'Your account is billed according to this site\'s pricing rules.')
})
async function refresh() {
  controller?.abort()
  if (!props.userId) return
  const request = new AbortController()
  controller = request
  loading.value = true
  failed.value = false
  try {
    const result = await getMembership(request.signal)
    if (!request.signal.aborted) member.value = result
  } catch {
    if (!request.signal.aborted) failed.value = true
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}
watch(() => props.userId, () => { member.value = null; void refresh() }, { immediate: true })
onBeforeUnmount(() => controller?.abort())
const dollars = (value: number) => '$' + value.toLocaleString('en-US', { maximumFractionDigits: 2 })
</script>

<template>
  <section class="pearl-member-card" data-testid="profile-overview-hero" :data-level="member?.tier.level" :aria-busy="loading || !userId">
    <header class="pmc-header">
      <slot name="identity" />
      <div class="pmc-membership">
        <span v-if="member" class="pmc-badge" data-testid="membership-badge"><component :is="icons[member.tier.level] || Award" :size="18" />{{ name(member.tier) }}<small v-if="!isDedicatedTrack">V{{ member.tier.level + 1 }}</small></span>
        <span v-else class="pmc-badge pmc-muted">{{ failed ? text('等级暂不可用', 'Membership unavailable') : text('读取会员信息', 'Loading membership') }}</span>
        <button type="button" class="pmc-refresh" :disabled="loading || !userId" :aria-label="text('刷新会员信息', 'Refresh membership')" @click="refresh"><RefreshCw :size="15" :class="{ 'pmc-spin': loading }" /></button>
      </div>
    </header>
    <div v-if="failed" class="pmc-error" role="alert">{{ text('消费信息读取失败', 'Could not load consumption') }}<span v-if="member"> · {{ text('保留上次结果', 'Showing the previous result') }}</span><button type="button" @click="refresh">{{ text('重试', 'Retry') }}</button></div>
    <div class="pmc-facts">
      <div class="pmc-consumption">
        <span class="pmc-label">{{ text('累计消费', 'Total consumption') }}
          <span v-if="member && !member.history_complete" class="pmc-history-note" tabindex="0"><Info :size="13" /><span role="tooltip">{{ text('按现存记录及后续实际扣费累计；已清理的历史尚未计入。记录起于 ', 'Retained history plus subsequent charges; deleted history is not included. Records from ') }}{{ new Date(member.history_from).toLocaleDateString() }}</span></span>
        </span>
        <strong v-if="member" data-testid="membership-total"><PearlRollingNumber :value="member.total_consumption" :precision="2" prefix="$" /></strong><span v-else class="pmc-placeholder" aria-hidden="true">—</span>
      </div>
      <div class="pmc-next">
        <span class="pmc-label">{{ isDedicatedTrack ? text('计费轨道', 'Billing track') : member?.next_tier ? text('距下一等级', 'To next level') : member ? text('会员成长', 'Membership') : text('距下一等级', 'To next level') }}</span>
        <strong v-if="isDedicatedTrack">{{ text('专属费率轨道', 'Dedicated rate track') }}</strong>
        <strong v-else-if="member?.next_tier"><PearlRollingNumber :value="member.remaining" :precision="2" prefix="$" /></strong>
        <strong v-else-if="member">{{ text('已达最高等级', 'Highest level reached') }}</strong>
        <span v-else class="pmc-placeholder">—</span>
      </div>
      <div class="pmc-account-facts"><slot name="account-facts" /></div>
    </div>
    <template v-if="member">
      <div class="pmc-discount-row">
        <p class="pmc-label" data-testid="membership-discount">{{ text('消费折扣', 'Usage discount') }} ×{{ (member.tier.discount ?? 1).toFixed(2) }}</p>
        <RouterLink v-if="showCheckinLink" to="/activities/checkin" class="pmc-checkin-link" data-testid="membership-checkin-link">{{ text('前往积分签到 →', 'Daily Check-in & Points →') }}</RouterLink>
      </div>
      <div v-if="isDedicatedTrack" class="pmc-dedicated-note" data-testid="membership-dedicated-track">
        {{ dedicatedTrackHint }}
      </div>
      <template v-else>
        <div class="pmc-progress" role="progressbar" :aria-label="text('当前等级成长进度', 'Progress to next level')" :aria-valuenow="Math.round(member.progress * 100)" :aria-valuemin="0" :aria-valuemax="100"><span :style="{ width: `${member.progress * 100}%` }" /></div>
        <div class="pmc-progress-labels"><span>{{ name(member.tier) }}</span><span>{{ member.next_tier ? name(member.next_tier) + ' · ' + dollars(member.next_tier.threshold) : name(member.tier) }}</span></div>
        <ol class="pmc-tier-track" :aria-label="text('会员等级', 'Membership tiers')"><li v-for="tier in member.tiers" :key="tier.level" :data-current="tier.level === member.tier.level" :data-reached="tier.level <= member.tier.level" :aria-current="tier.level === member.tier.level ? 'step' : undefined"><component :is="icons[tier.level] || Award" :size="16" /><span>{{ name(tier) }}<small>{{ dollars(tier.threshold) }}</small></span><Check v-if="tier.level < member.tier.level" class="pmc-tier-check" :size="12" /></li></ol>
      </template>
    </template>
    <div v-else-if="!failed" class="pmc-skeleton" aria-hidden="true" />
  </section>
</template>

<style scoped>
.pearl-member-card{--member-accent:var(--wallet-button-bg,#dbb96a);position:relative;min-width:0;padding:18px 20px;border:1px solid var(--wallet-border);border-radius:var(--radius-panel,14px);background:var(--wallet-surface);color:var(--wallet-text);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--wallet-text) 7%,transparent);overflow:visible}
.pmc-header{display:flex;align-items:center;justify-content:space-between;gap:16px}.pmc-membership{display:flex;align-items:center;gap:8px;flex:none}.pmc-badge{display:inline-flex;align-items:center;gap:8px;border:1px solid color-mix(in srgb,var(--member-accent) 55%,transparent);background:color-mix(in srgb,var(--member-accent) 10%,transparent);padding:7px 12px;border-radius:99px;color:var(--member-accent);font-size:.82rem;font-weight:550;box-shadow:inset 0 1px 0 color-mix(in srgb,var(--member-accent) 18%,transparent)}.pmc-badge small{font-size:.7rem;opacity:.8}.pmc-muted{color:var(--wallet-muted);border-color:var(--wallet-border)}
.pmc-refresh{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:8px;color:var(--wallet-muted)}.pmc-refresh:hover{background:color-mix(in srgb,var(--wallet-text) 8%,transparent)}.pmc-refresh:focus-visible,.pmc-history-note:focus-visible{outline:2px solid var(--member-accent);outline-offset:3px}.pmc-refresh:disabled{opacity:.5}
.pmc-facts{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr) minmax(0,1.2fr);gap:18px;align-items:end;margin:16px 0 14px}.pmc-label{display:flex;align-items:center;gap:6px;font-size:.76rem;color:var(--wallet-muted);margin-bottom:8px}.pmc-consumption>strong{font-size:clamp(1.6rem,2.3vw,2.3rem);font-weight:500;letter-spacing:-.045em;color:var(--member-accent)}.pmc-next>strong{font-size:clamp(1.1rem,1.45vw,1.45rem);font-weight:500;letter-spacing:-.025em}.pmc-placeholder{display:block;font-size:1.75rem;line-height:1.1;color:var(--wallet-muted)}.pmc-account-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding-left:18px;border-left:1px solid var(--wallet-border);min-width:0}
.pmc-dedicated-note{margin-top:8px;padding:10px 12px;border:1px solid var(--wallet-border);border-radius:10px;background:color-mix(in srgb,var(--wallet-text) 5%,transparent);font-size:.78rem;line-height:1.55;color:var(--wallet-muted)}
.pmc-discount-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px}.pmc-discount-row .pmc-label{margin-bottom:0}.pmc-checkin-link{font-size:.76rem;font-weight:500;color:var(--member-accent);text-decoration:none;white-space:nowrap}.pmc-checkin-link:hover{text-decoration:underline;text-underline-offset:3px}.pmc-checkin-link:focus-visible{outline:2px solid var(--member-accent);outline-offset:3px;border-radius:4px}
.pmc-progress{height:6px;overflow:hidden;border-radius:99px;background:color-mix(in srgb,var(--wallet-text) 11%,transparent)}.pmc-progress>span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,color-mix(in srgb,var(--member-accent) 55%,transparent),var(--member-accent));transition:width 480ms cubic-bezier(.22,1,.36,1)}.pmc-progress-labels{display:flex;justify-content:space-between;gap:12px;margin-top:8px;color:var(--wallet-muted);font-size:.72rem}
.pmc-tier-track{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin:14px 0 0;padding:0;list-style:none}.pmc-tier-track>li{display:flex;align-items:center;gap:8px;min-width:0;padding:8px 9px;border:1px solid color-mix(in srgb,var(--wallet-text) 14%,transparent);border-radius:10px;background:color-mix(in srgb,var(--wallet-text) 4%,transparent);color:var(--wallet-muted)}.pmc-tier-track>li>svg{flex:none}.pmc-tier-track>li>span{font-size:.72rem;min-width:0}.pmc-tier-track small{display:block;margin-top:2px;font-size:.7rem;opacity:.8;font-variant-numeric:tabular-nums}.pmc-tier-track>li[data-current=true]{background:color-mix(in srgb,var(--member-accent) 12%,transparent);border-color:color-mix(in srgb,var(--member-accent) 65%,transparent);color:var(--member-accent)}.pmc-tier-check{margin-left:auto;color:var(--member-accent)}
.pmc-error{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px;font-size:.8rem;color:var(--wallet-text)}.pmc-error button{text-decoration:underline;text-underline-offset:3px}.pmc-skeleton{height:6px;background:color-mix(in srgb,var(--wallet-text) 14%,transparent);animation:pmc-shimmer 2.4s ease-in-out infinite;border-radius:9px}@keyframes pmc-shimmer{0%,100%{opacity:.55}50%{opacity:.9}}.pmc-history-note{position:relative;display:inline-flex}.pmc-history-note>[role=tooltip]{display:none;position:absolute;z-index:5;top:24px;left:-60px;width:min(260px,70vw);padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--text);font-size:.75rem;line-height:1.6;box-shadow:var(--panel-shadow)}.pmc-history-note:hover>[role=tooltip],.pmc-history-note:focus>[role=tooltip]{display:block}.pmc-spin{animation:pmc-spin 1.8s linear infinite}@keyframes pmc-spin{to{transform:rotate(360deg)}}
@media(max-width:1100px){.pmc-facts{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.pmc-account-facts{grid-column:1/-1;border-left:0;border-top:1px solid var(--wallet-border);padding:14px 0 0}.pmc-tier-track{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:600px){.pearl-member-card{padding:16px;border-radius:var(--radius-panel,14px)}.pmc-header{align-items:flex-start;flex-direction:column;gap:12px}.pmc-membership{align-self:stretch;justify-content:space-between}.pmc-facts{gap:14px 12px}.pmc-next>strong{font-size:1.1rem}.pmc-consumption>strong{font-size:1.6rem}.pmc-tier-track{gap:6px}.pmc-tier-track>li{flex-direction:column;align-items:flex-start;gap:6px;padding:8px 7px;position:relative}.pmc-tier-check{position:absolute;right:7px;top:8px}.pmc-account-facts{gap:10px}}
@media(max-width:420px){.pmc-facts{grid-template-columns:minmax(0,1fr)}.pmc-next{display:flex;align-items:baseline;justify-content:space-between;gap:10px}.pmc-next .pmc-label{margin-bottom:0}}
@media(prefers-reduced-motion:reduce){.pmc-progress>span{transition:none}.pmc-spin{animation:none}}
</style>
