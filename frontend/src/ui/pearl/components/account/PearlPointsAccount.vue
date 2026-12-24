<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useI18n } from 'vue-i18n'
import { Link2, Copy, RefreshCw, Coins, Unlink, Check, Sparkles } from '@lucide/vue'
import {
  getPoints,
  registerPoints,
  checkinPoints,
  getPointsBindings,
  createPointsBinding,
  revokePointsBinding,
  getPointsRedeemCatalog,
  redeemPointsItem,
  type PointsAccount,
  type PointsIdentity,
  type PointsRedeemCatalog,
  type PointsRedeemItem,
  type PointsRedeemResult,
} from '@/api/points'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
const props = withDefaults(defineProps<{ userId?: number; embedded?: boolean }>(), { embedded: false })
const emit = defineEmits<{ 'open-game': [] }>()
const { locale } = useI18n()
const appStore = useAppStore()
const activePinia = getActivePinia()
const authStore = activePinia ? useAuthStore() : null
const subscriptionStore = activePinia ? useSubscriptionStore() : null
const text = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const account = ref<PointsAccount | null>(null), bindings = ref<PointsIdentity[]>([])
const catalog = ref<PointsRedeemCatalog | null>(null), redeemBusyId = ref<string>(''), lastRedeem = ref<PointsRedeemResult | null>(null)
const busy = ref(false), error = ref(''), needsAccount = ref(false)
const code = ref<{code: string; expires_at: string} | null>(null)
const pendingRevoke = ref<PointsIdentity | null>(null), history = ref(false)
let generation = 0, alive = true
const message = (e: unknown) => (e as { message?: string })?.message || text('操作失败，请刷新核对后重试', 'Could not confirm the result. Refresh before retrying.')
function entryLabel(entryType: string): string {
  switch (entryType) {
    case 'register': return text('开户奖励', 'Welcome bonus')
    case 'check_in':
    case 'checkin': return text('每日签到', 'Daily check-in')
    case 'invite': return text('邀请奖励', 'Invitation reward')
    case 'consumption_reward': return text('消费返积分', 'Usage rebate')
    case 'quest_reward': return text('每日任务 / 彩蛋', 'Daily quest')
    case 'points_redeem':
    case 'redemption': return text('积分兑换', 'Points redeem')
    case 'lottery':
    case 'lottery_draw': return text('幸运转盘消耗', 'Lottery draw')
    case 'lottery_reward': return text('转盘返积分', 'Lottery reward')
    case 'refund': return text('退款返还', 'Refund credit')
    case 'adjustment':
    case 'manual': return text('系统调账', 'System adjustment')
    default: return text('积分变动', 'Points adjustment')
  }
}
async function refresh(offset = 0) {
  if (!props.userId || busy.value) return
  const current = generation; busy.value = true; error.value = ''
  try {
    const catalogReq = typeof getPointsRedeemCatalog === 'function' ? getPointsRedeemCatalog().catch(() => null) : Promise.resolve(null)
    const results = await Promise.allSettled([getPoints(offset), getPointsBindings(), catalogReq])
    if (!alive || current !== generation) return
    if (results[2].status === 'fulfilled') catalog.value = results[2].value
    if (results[1].status === 'fulfilled') {
      const previous = new Set(bindings.value.map(item => JSON.stringify([item.transport, item.instance, item.subject])))
      bindings.value = results[1].value
      if (bindings.value.some(item => !previous.has(JSON.stringify([item.transport, item.instance, item.subject])))) code.value = null
    }
    else throw results[1].reason
    if (results[0].status === 'fulfilled') { account.value = results[0].value; needsAccount.value = false }
    else if ((results[0].reason as {reason?: string; code?: string})?.reason === 'points_account_required' || (results[0].reason as {code?: string})?.code === 'points_account_required') needsAccount.value = true
    else throw results[0].reason
  } catch (e) { if (alive && current === generation) error.value = message(e) }
  finally { if (alive && current === generation) busy.value = false }
}
async function redeemItem(itemId: string) {
  if (busy.value || redeemBusyId.value || !props.userId || typeof redeemPointsItem !== 'function') return
  const current = generation; redeemBusyId.value = itemId; error.value = ''
  try {
    const res = await redeemPointsItem(itemId)
    if (!alive || current !== generation) return
    lastRedeem.value = res
    if (account.value) account.value = { ...account.value, balance: res.points }
    if (catalog.value) {
      catalog.value = {
        ...catalog.value,
        balance: res.points,
        redeemTodayCount: catalog.value.redeemTodayCount + 1,
        redeemRemainingToday: Math.max(0, catalog.value.redeemRemainingToday - 1),
      }
    }
    if (res.kind === 'subscription_pass') {
      appStore.showSuccess(text(`兑换成功！已开通 ${res.groupName || ''} +${res.durationHours || 0} 小时`, `Redeemed ${res.groupName || ''} +${res.durationHours || 0}h`))
      void subscriptionStore?.fetchActiveSubscriptions?.(true).catch(() => {})
    } else {
      appStore.showSuccess(text(`兑换成功！+$${res.rewardUsd.toFixed(2)} 已入账`, `Redeemed +$${res.rewardUsd.toFixed(2)}`))
    }
    void authStore?.refreshUser?.().catch(() => {})
    void refresh()
  } catch (e) { if (alive && current === generation) error.value = message(e) }
  finally { if (alive && current === generation) redeemBusyId.value = '' }
}
function redeemDisabledReason(item: PointsRedeemItem): string {
  if (!catalog.value?.redeemAvailable) return text('暂不可兑换', 'Temporarily unavailable')
  if (catalog.value.redeemRemainingToday <= 0) return text('今日次数已用完', 'Daily limit reached')
  if (!account.value || account.value.balance < item.cost_points) return text('积分不足', 'Insufficient points')
  return ''
}
function redeemButtonTitle(item: PointsRedeemItem): string | undefined {
  const reason = redeemDisabledReason(item)
  if (!reason) return undefined
  if (!account.value || account.value.balance < item.cost_points) {
    return text(`需要 ${item.cost_points} 积分，当前可用 ${account.value?.balance ?? 0} 积分`, `Requires ${item.cost_points} pts (available: ${account.value?.balance ?? 0})`)
  }
  return reason
}
async function act(kind: 'register' | 'checkin' | 'code' | 'revoke') {
  if (busy.value || !props.userId) return
  const current = generation; busy.value = true; error.value = ''
  try {
    if (kind === 'code') { const result = await createPointsBinding(); if (alive && current === generation) code.value = result }
    if (kind === 'register') { const result = await registerPoints(); if (alive && current === generation) { account.value = result; needsAccount.value = false; appStore.showSuccess(text('积分账户已开通', 'Points account opened')) } }
    if (kind === 'checkin') { const result = await checkinPoints(); if (alive && current === generation) { account.value = result.account; if (result.awarded) appStore.showSuccess(text('签到已入账', 'Check-in credited')); else appStore.showInfo(text('今天已经签到', 'Already checked in today')) } }
    if (kind === 'revoke' && pendingRevoke.value) { const result = await revokePointsBinding(pendingRevoke.value); if (alive && current === generation) { bindings.value = result; pendingRevoke.value = null; code.value = null; appStore.showSuccess(text('已解除关联，积分保留在本站账号', 'Unlinked. Your points remain on this account.')) } }
  } catch (e) { if (alive && current === generation) error.value = message(e) }
  finally { if (alive && current === generation) busy.value = false }
}
async function copy() {
  if (!code.value) return
  try { await navigator.clipboard.writeText('/绑定账号 ' + code.value.code); appStore.showSuccess(text('绑定指令已复制', 'Binding command copied')) }
  catch { error.value = text('复制失败，请手动选择下方指令', 'Copy failed. Select the command below.') }
}
watch(() => props.userId, () => { generation++; busy.value = false; account.value = null; bindings.value = []; catalog.value = null; lastRedeem.value = null; redeemBusyId.value = ''; code.value = null; pendingRevoke.value = null; error.value = ''; needsAccount.value = false; void refresh() }, { immediate: true })
onBeforeUnmount(() => { alive = false; generation++ })
</script>

<template>
  <section class="pearl-points" :aria-busy="busy">
    <header><h3><Coins :size="18" />{{ text('积分与账号关联', 'Points & linked accounts') }}</h3><button type="button" class="btn btn-secondary" :disabled="busy" :aria-label="text('刷新积分与关联', 'Refresh points and links')" @click="refresh()"><RefreshCw :size="15" /></button></header>
    <div v-if="error" class="points-error" role="alert">{{ error }}<button type="button" :disabled="busy" @click="refresh()">{{ text('刷新核对', 'Refresh') }}</button></div>
    <div class="points-grid">
      <div class="points-panel points-panel-balance" data-pearl-spotlight>
        <div class="points-balance-heading">
          <h4><Coins :size="16" />{{ text('可用积分', 'Available points') }}</h4>
          <button v-if="needsAccount" type="button" class="btn btn-primary" :disabled="busy" @click="act('register')">{{ text('开通积分', 'Open account') }}</button>
          <button v-else-if="account" type="button" class="btn btn-secondary" :disabled="busy || account.checkedIn || !account.checkInEnabled" @click="act('checkin')"><Check v-if="account.checkedIn" :size="15" />{{ account.checkedIn ? text('今日已签到', 'Checked in') : account.checkInEnabled ? text('签到 +', 'Check in +') + account.checkInPoints : text('签到暂未开放', 'Check-in closed') }}</button>
        </div>
        <div class="points-balance"><strong>{{ account ? account.balance.toLocaleString() : '—' }}</strong><small>{{ text('站内活动与外部机器人通用积分', 'Shared across site activities & linked bots') }}</small></div>
        <div class="points-balance-links"><button v-if="account" type="button" class="points-text" :aria-expanded="history" @click="history = !history">{{ text('积分明细', 'Points history') }}</button><button v-if="embedded" type="button" class="points-text points-game-link" @click="emit('open-game')">{{ text('前往游戏中心 →', 'Go to Game Center →') }}</button><RouterLink v-else to="/activities/game" class="points-text points-game-link">{{ text('前往游戏中心 →', 'Go to Game Center →') }}</RouterLink></div>
        <div v-if="history && account" class="points-history"><p v-if="!account.entries.length" class="points-empty">{{ text('暂无积分记录', 'No entries yet') }}</p><ol v-else><li v-for="entry in account.entries" :key="entry.id"><div><span>{{ entryLabel(entry.type) }}</span><small>{{ new Date(entry.createdAt).toLocaleString() }}</small></div><strong>{{ entry.points > 0 ? '+' : '' }}{{ entry.points.toLocaleString() }}</strong></li></ol><nav><button type="button" :disabled="busy || account.offset === 0" @click="refresh(Math.max(0, account.offset - account.limit))">{{ text('上一页', 'Previous') }}</button><button type="button" :disabled="busy || !account.hasMore" @click="refresh(account.offset + account.limit)">{{ text('下一页', 'Next') }}</button></nav></div>
      </div>
      <div class="points-panel points-panel-bindings" data-pearl-spotlight>
        <div class="points-binding-heading"><h4><Link2 :size="16" />{{ text('外部账号', 'External accounts') }}</h4><button type="button" class="btn btn-secondary" :disabled="busy" @click="act('code')">{{ text('生成绑定码', 'Create binding code') }}</button></div>
        <div v-if="code" class="points-code"><p>{{ text('将以下指令私聊发送给外部积分机器人。仅向你信任的机器人发送；绑定后该身份可使用此积分账户。', 'Send this command privately to your trusted external points bot. The linked identity will share this points account.') }}</p><div><code>/绑定账号 {{ code.code }}</code><button type="button" :aria-label="text('复制绑定指令', 'Copy binding command')" @click="copy"><Copy :size="16" /></button></div><small>{{ text('失效时间：', 'Expires: ') }}{{ new Date(code.expires_at).toLocaleString() }}</small><button type="button" class="points-text" :disabled="busy" @click="refresh()">{{ text('已发送，刷新关联结果', 'Sent · refresh links') }}</button></div>
        <ul v-if="bindings.length" class="points-bindings"><li v-for="item in bindings" :key="item.transport + ':' + item.instance + ':' + item.subject"><div><strong>{{ item.transport === 'newapi' ? 'New API' : 'QQ · ' + item.transport }}</strong><span>{{ item.subject }}</span><small>{{ item.instance }}</small></div><button type="button" class="btn btn-secondary" :disabled="busy" :aria-label="text('解除关联 ', 'Unlink ') + item.subject" @click="pendingRevoke = item"><Unlink :size="15" /></button></li></ul>
        <p v-else class="points-empty">{{ text('尚未关联外部账号', 'No linked external account') }}</p>
        <div v-if="pendingRevoke" class="points-confirm" role="group" :aria-label="text('确认解除关联', 'Confirm unlink')"><p>{{ text('解除后该账号不能再使用本站积分，已入账积分保留。', 'This identity will lose access to your points. Your credited points are retained.') }} {{ pendingRevoke.subject }}</p><div><button type="button" class="btn btn-secondary" :disabled="busy" @click="pendingRevoke = null">{{ text('取消', 'Cancel') }}</button><button type="button" class="btn btn-primary" :disabled="busy" @click="act('revoke')">{{ text('解除关联', 'Unlink') }}</button></div></div>
      </div>
    </div>
    <div v-if="catalog && catalog.redeemEnabled && catalog.items.length" class="points-redeem-box">
      <div class="points-redeem-head">
        <div>
          <h4><Sparkles :size="15" />{{ text('积分兑换', 'Points redeem') }}</h4>
          <small>{{ text(`今日剩余 ${catalog.redeemRemainingToday} / ${catalog.redeemDailyLimit} 次 · 仅限积分兑换`, `${catalog.redeemRemainingToday} / ${catalog.redeemDailyLimit} left today`) }}</small>
        </div>
      </div>
      <div v-if="lastRedeem && lastRedeem.kind === 'subscription_pass'" class="points-redeem-banner">
        <span>{{ text(`已解锁「${lastRedeem.groupName || ''}」至 ${lastRedeem.grantedExpiresAt ? new Date(lastRedeem.grantedExpiresAt).toLocaleString() : ''}`, `Unlocked ${lastRedeem.groupName || ''}`) }}</span>
        <div class="points-redeem-links"><RouterLink to="/keys">{{ text('去绑定 API Key →', 'Bind API Key →') }}</RouterLink><RouterLink to="/subscriptions">{{ text('我的订阅 →', 'My subscriptions →') }}</RouterLink></div>
      </div>
      <div class="points-redeem-grid">
        <div v-for="item in catalog.items" :key="item.id" class="points-redeem-item">
          <div class="points-redeem-info">
            <div class="points-redeem-title-row">
              <strong>{{ item.label }}</strong>
              <span class="points-redeem-tag">{{ item.kind === 'subscription_pass' ? text(`+${item.duration_hours || 0}小时 · ${item.group_name || '专属分组'}`, `+${item.duration_hours || 0}h Pass`) : `+$${Number(item.reward_usd || 0).toFixed(2)}` }}</span>
            </div>
            <small>{{ item.detail || (item.kind === 'subscription_pass' ? text('有效期内免余额畅用（可叠加续时）', 'Stackable pass, zero wallet charge') : text('实时到账账户余额', 'Instant wallet credit')) }}</small>
          </div>
          <button
            type="button"
            class="btn btn-primary points-redeem-btn"
            :title="redeemButtonTitle(item)"
            :disabled="busy || !!redeemBusyId || Boolean(redeemDisabledReason(item))"
            @click="redeemItem(item.id)"
          >
            {{ redeemBusyId === item.id ? text('兑换中…', 'Redeeming…') : redeemDisabledReason(item) || text(`${item.cost_points} 积分兑换`, `${item.cost_points} pts`) }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pearl-points{min-width:0;padding:18px 20px;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);color:var(--text)}header,.points-balance-heading,.points-binding-heading,.points-bindings li,.points-history li{display:flex;align-items:center;justify-content:space-between;gap:14px}header{margin-bottom:14px}h3,h4{display:flex;align-items:center;gap:8px;font-weight:600}h3{font-size:15px}h4{font-size:13px}.points-grid{display:grid;grid-template-columns:minmax(220px,.9fr) minmax(0,1.1fr);gap:var(--section-gap,14px);align-items:stretch}.points-panel{display:flex;flex-direction:column;min-width:0;padding:16px 18px;border:0;border-radius:14px;background:var(--surface-inset,var(--surface-soft))}.points-balance-heading,.points-binding-heading{min-height:38px;padding-bottom:10px;border-bottom:1px solid var(--pearl-divider,var(--border))}.points-balance{padding:14px 0 8px}.points-balance small,.points-bindings small,.points-history small{display:block;color:var(--muted);font-size:11.5px;margin-top:4px}.points-balance strong{display:block;font-family:var(--font-display);font-size:32px;line-height:1.15;font-weight:580;letter-spacing:-.035em;font-variant-numeric:tabular-nums lining-nums;color:var(--accent)}.points-empty{padding:14px 0 4px;color:var(--muted);font-size:12px}.points-code,.points-confirm{padding:14px;margin-top:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface);font-size:12px;line-height:1.6}.points-code>div{display:flex;align-items:center;gap:12px;margin:12px 0}.points-code code{overflow-wrap:anywhere;user-select:all;flex:1;min-width:0}.points-code button{flex:none}.points-code small{display:block;color:var(--muted)}.points-text{display:inline-flex;align-items:center;font-size:12px;font-weight:500;color:var(--accent);text-decoration:none;padding:4px 8px;margin-inline:-8px;border-radius:7px;transition:background-color 160ms ease,color 160ms ease}.points-text:hover{background:var(--accent-soft)}.points-balance-links{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:auto;padding-top:10px}.points-bindings,.points-history ol{padding:0;list-style:none}.points-bindings li,.points-history li{padding:12px 0;border-bottom:1px solid var(--pearl-divider,var(--border));font-size:12px}.points-bindings li:last-child,.points-history li:last-child{border-bottom:0}.points-bindings li>div{min-width:0;overflow-wrap:anywhere}.points-bindings span{display:block;margin:4px 0}.points-confirm>div,.points-history nav{display:flex;justify-content:flex-end;gap:12px;margin-top:12px}.points-history strong{font-variant-numeric:tabular-nums}.points-error{margin-bottom:14px;padding:12px;border:1px solid var(--border);border-radius:10px;font-size:12px}.points-error button{margin-left:10px;color:var(--accent);font-weight:500}.points-redeem-box{margin-top:var(--section-gap,14px);padding:16px 18px;border:0;border-radius:14px;background:var(--surface-inset,var(--surface-soft))}.points-redeem-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}.points-redeem-head small{display:block;margin-top:4px;color:var(--muted);font-size:11.5px}.points-redeem-banner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface);font-size:12px}.points-redeem-links{display:flex;gap:12px}.points-redeem-links a{color:var(--accent);font-weight:500;text-decoration:none}.points-redeem-links a:hover{text-decoration:underline;text-underline-offset:3px}.points-redeem-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px}.points-redeem-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border:1px solid color-mix(in srgb,var(--border) 72%,transparent);border-radius:12px;background:var(--surface)}.points-redeem-info{min-width:0;flex:1}.points-redeem-title-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:13px}.points-redeem-tag{padding:2px 8px;border-radius:999px;border:0;background:var(--accent-soft);font-size:11.5px;font-weight:500;color:var(--accent)}.points-redeem-info small{display:block;margin-top:4px;color:var(--muted);font-size:11.5px}.points-redeem-btn{flex:none;white-space:nowrap}button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}button:disabled{opacity:.5}@media(max-width:680px){.points-grid{grid-template-columns:minmax(0,1fr)}}@media(max-width:480px){.pearl-points{padding:16px}.points-balance-heading,.points-binding-heading{align-items:flex-start;flex-wrap:wrap}}
</style>
