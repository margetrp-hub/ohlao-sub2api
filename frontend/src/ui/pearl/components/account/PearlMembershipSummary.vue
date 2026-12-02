<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Award, Check, Crown, Gem, Info, Medal, RefreshCw, Sparkles } from '@lucide/vue'
import { getMembership, type UserMembership, type MembershipTier } from '@/api/membership'
import PearlRollingNumber from '../primitives/PearlRollingNumber.vue'
const props = defineProps<{ userId?: number }>()
const { locale } = useI18n()
const text = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const icons = [Award, Medal, Award, Crown, Gem, Sparkles]
const name = (tier: MembershipTier) => tier.name
const member = ref<UserMembership | null>(null)
const loading = ref(false)
const failed = ref(false)
let controller: AbortController | null = null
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
        <span v-if="member" class="pmc-badge" data-testid="membership-badge"><component :is="icons[member.tier.level]" :size="19" />{{ name(member.tier) }}<small>V{{ member.tier.level + 1 }}</small></span>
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
      <div class="pmc-next"><span class="pmc-label">{{ member?.next_tier ? text('距下一等级', 'To next level') : member ? text('会员成长', 'Membership') : text('距下一等级', 'To next level') }}</span><strong v-if="member?.next_tier"><PearlRollingNumber :value="member.remaining" :precision="2" prefix="$" /></strong><strong v-else-if="member">{{ text('已达最高等级', 'Highest level reached') }}</strong><span v-else class="pmc-placeholder">—</span></div>
      <div class="pmc-account-facts"><slot name="account-facts" /></div>
    </div>
    <template v-if="member">
      <p class="pmc-label" data-testid="membership-discount">{{ text('消费折扣', 'Usage discount') }} ×{{ (member.tier.discount ?? 1).toFixed(2) }}</p>
      <div class="pmc-progress" role="progressbar" :aria-label="text('当前等级成长进度', 'Progress to next level')" :aria-valuenow="Math.round(member.progress * 100)" :aria-valuemin="0" :aria-valuemax="100"><span :style="{ width: `${member.progress * 100}%` }" /></div>
      <div class="pmc-progress-labels"><span>{{ name(member.tier) }}</span><span>{{ member.next_tier ? name(member.next_tier) + ' · ' + dollars(member.next_tier.threshold) : name(member.tier) }}</span></div>
      <ol class="pmc-tier-track" :aria-label="text('会员等级', 'Membership tiers')"><li v-for="tier in member.tiers" :key="tier.level" :data-current="tier.level === member.tier.level" :data-reached="tier.level <= member.tier.level" :aria-current="tier.level === member.tier.level ? 'step' : undefined"><component :is="icons[tier.level]" :size="17" /><span>{{ name(tier) }}<small>{{ dollars(tier.threshold) }}</small></span><Check v-if="tier.level < member.tier.level" class="pmc-tier-check" :size="12" /></li></ol>
    </template>
    <div v-else-if="!failed" class="pmc-skeleton" aria-hidden="true" />
  </section>
</template>

<style scoped>
.pearl-member-card{--member-accent:var(--wallet-button-bg,#dbb96a);position:relative;min-width:0;padding:26px 30px;border:1px solid var(--wallet-border);border-radius:22px;background:var(--wallet-surface);color:var(--wallet-text);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--wallet-text) 7%,transparent);overflow:visible}
.pmc-header{display:flex;align-items:center;justify-content:space-between;gap:20px}.pmc-membership{display:flex;align-items:center;gap:10px;flex:none}.pmc-badge{display:inline-flex;align-items:center;gap:9px;border:1px solid color-mix(in srgb,var(--member-accent) 55%,transparent);background:color-mix(in srgb,var(--member-accent) 10%,transparent);padding:10px 14px;border-radius:99px;color:var(--member-accent);font-size:.85rem;font-weight:550;box-shadow:inset 0 1px 0 color-mix(in srgb,var(--member-accent) 18%,transparent)}.pmc-badge small{font-size:.7rem;opacity:.8}.pmc-muted{color:var(--wallet-muted);border-color:var(--wallet-border)}
.pmc-refresh{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:9px;color:var(--wallet-muted)}.pmc-refresh:hover{background:color-mix(in srgb,var(--wallet-text) 8%,transparent)}.pmc-refresh:focus-visible,.pmc-history-note:focus-visible{outline:2px solid var(--member-accent);outline-offset:3px}.pmc-refresh:disabled{opacity:.5}
.pmc-facts{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr) minmax(0,1.2fr);gap:24px;align-items:end;margin:26px 0 22px}.pmc-label{display:flex;align-items:center;gap:7px;font-size:.77rem;color:var(--wallet-muted);margin-bottom:12px}.pmc-consumption>strong{font-size:clamp(1.8rem,2.6vw,2.7rem);font-weight:500;letter-spacing:-.045em;color:var(--member-accent)}.pmc-next>strong{font-size:clamp(1.25rem,1.65vw,1.75rem);font-weight:500;letter-spacing:-.025em}.pmc-placeholder{display:block;font-size:2rem;line-height:1.1;color:var(--wallet-muted)}.pmc-account-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;padding-left:24px;border-left:1px solid var(--wallet-border);min-width:0}
.pmc-progress{height:6px;overflow:hidden;border-radius:99px;background:color-mix(in srgb,var(--wallet-text) 11%,transparent)}.pmc-progress>span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,color-mix(in srgb,var(--member-accent) 55%,transparent),var(--member-accent));transition:width 1.6s cubic-bezier(.22,.7,.18,1)}.pmc-progress-labels{display:flex;justify-content:space-between;gap:12px;margin-top:10px;color:var(--wallet-muted);font-size:.72rem}
.pmc-tier-track{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;margin:22px 0 0;padding:0;list-style:none}.pmc-tier-track>li{display:flex;align-items:center;gap:9px;min-width:0;padding:11px 10px;border:1px solid var(--wallet-border);border-radius:12px;color:var(--wallet-muted)}.pmc-tier-track>li>svg{flex:none}.pmc-tier-track>li>span{font-size:.73rem;min-width:0}.pmc-tier-track small{display:block;margin-top:4px;font-size:.72rem;opacity:.8;font-variant-numeric:tabular-nums}.pmc-tier-track>li[data-current=true]{background:color-mix(in srgb,var(--member-accent) 12%,transparent);border-color:color-mix(in srgb,var(--member-accent) 65%,transparent);color:var(--member-accent)}.pmc-tier-check{margin-left:auto;color:var(--member-accent)}
.pmc-error{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:16px;font-size:.8rem;color:var(--wallet-text)}.pmc-error button{text-decoration:underline;text-underline-offset:3px}.pmc-skeleton{height:6px;background:linear-gradient(110deg,color-mix(in srgb,var(--wallet-text) 8%,transparent) 25%,color-mix(in srgb,var(--wallet-text) 20%,transparent) 50%,color-mix(in srgb,var(--wallet-text) 8%,transparent) 75%);background-size:240% 100%;animation:pmc-shimmer 2.4s ease-in-out infinite;border-radius:9px}@keyframes pmc-shimmer{0%{background-position:200% 0;opacity:.55}50%{opacity:.9}100%{background-position:-200% 0;opacity:.55}}.pmc-history-note{position:relative;display:inline-flex}.pmc-history-note>[role=tooltip]{display:none;position:absolute;z-index:5;top:24px;left:-60px;width:min(260px,70vw);padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--text);font-size:.75rem;line-height:1.6;box-shadow:var(--panel-shadow)}.pmc-history-note:hover>[role=tooltip],.pmc-history-note:focus>[role=tooltip]{display:block}.pmc-spin{animation:pmc-spin 1.8s linear infinite}@keyframes pmc-spin{to{transform:rotate(360deg)}}
@media(max-width:1100px){.pmc-facts{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.pmc-account-facts{grid-column:1/-1;border-left:0;border-top:1px solid var(--wallet-border);padding:18px 0 0}.pmc-tier-track{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:600px){.pearl-member-card{padding:20px 18px;border-radius:18px}.pmc-header{align-items:flex-start;flex-direction:column;gap:16px}.pmc-membership{align-self:stretch;justify-content:space-between}.pmc-facts{gap:20px 16px}.pmc-next>strong{font-size:1.2rem}.pmc-consumption>strong{font-size:1.8rem}.pmc-tier-track{gap:7px}.pmc-tier-track>li{flex-direction:column;align-items:flex-start;gap:8px;padding:10px 8px;position:relative}.pmc-tier-check{position:absolute;right:7px;top:10px}.pmc-account-facts{gap:12px}}
@media(max-width:420px){.pmc-facts{grid-template-columns:minmax(0,1fr)}.pmc-next{display:flex;align-items:baseline;justify-content:space-between;gap:10px}.pmc-next .pmc-label{margin-bottom:0}}
@media(prefers-reduced-motion:reduce){.pmc-progress>span{transition:none}.pmc-spin{animation:none}}
</style>
