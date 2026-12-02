<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, Coins, Check } from '@lucide/vue'
import { getPoints, registerPoints, checkinPoints, type PointsAccount } from '@/api/points'
import { useAppStore } from '@/stores/app'
const props = defineProps<{ userId?: number }>()
const { locale } = useI18n()
const appStore = useAppStore()
const text = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const account = ref<PointsAccount | null>(null)
const busy = ref(false), error = ref(''), needsAccount = ref(false)
const history = ref(false)
let generation = 0, alive = true
const message = (e: unknown) => (e as { message?: string })?.message || text('操作失败，请刷新核对后重试', 'Could not confirm the result. Refresh before retrying.')
async function refresh(offset = 0) {
  if (!props.userId || busy.value) return
  const current = generation; busy.value = true; error.value = ''
  try {
    const result = await getPoints(offset)
    if (!alive || current !== generation) return
    account.value = result
    needsAccount.value = false
  } catch (e) {
    if (!alive || current !== generation) return
    if ((e as { reason?: string; code?: string })?.reason === 'points_account_required' || (e as { code?: string })?.code === 'points_account_required') {
      needsAccount.value = true
    } else {
      error.value = message(e)
    }
  } finally {
    if (alive && current === generation) busy.value = false
  }
}
async function act(kind: 'register' | 'checkin') {
  if (busy.value || !props.userId) return
  const current = generation; busy.value = true; error.value = ''
  try {
    if (kind === 'register') {
      const result = await registerPoints()
      if (alive && current === generation) {
        account.value = result
        needsAccount.value = false
        appStore.showSuccess(text('积分账户已开通', 'Points account opened'))
      }
    }
    if (kind === 'checkin') {
      const result = await checkinPoints()
      if (alive && current === generation) {
        account.value = result.account
        if (result.awarded) appStore.showSuccess(text('签到已入账', 'Check-in credited'))
        else appStore.showInfo(text('今天已经签到', 'Already checked in today'))
      }
    }
  } catch (e) { if (alive && current === generation) error.value = message(e) }
  finally { if (alive && current === generation) busy.value = false }
}
watch(() => props.userId, () => { generation++; busy.value = false; account.value = null; error.value = ''; needsAccount.value = false; void refresh() }, { immediate: true })
onBeforeUnmount(() => { alive = false; generation++ })
</script>

<template>
  <section class="pearl-points" :aria-busy="busy">
    <header><h3><Coins :size="18" />{{ text('积分与每日签到', 'Points & Daily Check-in') }}</h3><button type="button" class="btn btn-secondary" :disabled="busy" :aria-label="text('刷新积分', 'Refresh points')" @click="refresh()"><RefreshCw :size="15" /></button></header>
    <div v-if="error" class="points-error" role="alert">{{ error }}<button type="button" :disabled="busy" @click="refresh()">{{ text('刷新核对', 'Refresh') }}</button></div>
    <div class="points-panel points-panel-balance">
      <div class="points-balance"><div><small>{{ text('可用积分', 'Available points') }}</small><strong>{{ account ? account.balance.toLocaleString() : '—' }}</strong></div><button v-if="needsAccount" type="button" class="btn btn-primary" :disabled="busy" @click="act('register')">{{ text('开通积分', 'Open account') }}</button><button v-else-if="account" type="button" class="btn btn-secondary" :disabled="busy || account.checkedIn || !account.checkInEnabled" @click="act('checkin')"><Check v-if="account.checkedIn" :size="15" />{{ account.checkedIn ? text('今日已签到', 'Checked in') : account.checkInEnabled ? text('签到 +', 'Check in +') + account.checkInPoints : text('签到暂未开放', 'Check-in closed') }}</button></div>
      <button v-if="account" type="button" class="points-text" :aria-expanded="history" @click="history = !history">{{ text('积分明细', 'Points history') }}</button>
      <div v-if="history && account" class="points-history"><p v-if="!account.entries.length" class="points-empty">{{ text('暂无积分记录', 'No entries yet') }}</p><ol v-else><li v-for="entry in account.entries" :key="entry.id"><div><span>{{ entry.type === 'check_in' ? text('每日签到', 'Daily check-in') : entry.type === 'invite' ? text('邀请奖励', 'Invitation reward') : text('积分调整', 'Points adjustment') }}</span><small>{{ new Date(entry.createdAt).toLocaleString() }}</small></div><strong>{{ entry.points > 0 ? '+' : '' }}{{ entry.points.toLocaleString() }}</strong></li></ol><nav><button type="button" :disabled="busy || account.offset === 0" @click="refresh(Math.max(0, account.offset - account.limit))">{{ text('上一页', 'Previous') }}</button><button type="button" :disabled="busy || !account.hasMore" @click="refresh(account.offset + account.limit)">{{ text('下一页', 'Next') }}</button></nav></div>
    </div>
  </section>
</template>

<style scoped>
.pearl-points{min-width:0;padding:22px;border:1px solid var(--border);border-radius:18px;background:var(--surface);color:var(--text)}header,.points-balance,.points-history li{display:flex;align-items:center;justify-content:space-between;gap:14px}header{margin-bottom:16px}h3{display:flex;align-items:center;gap:8px;font-weight:560;font-size:15px}.points-panel{min-width:0;padding:16px 18px;border:1px solid var(--border);border-radius:12px;background:var(--surface-inset,var(--surface-soft))}.points-balance{padding:2px 0 8px}.points-balance small,.points-history small{display:block;color:var(--muted);font-size:11.5px}.points-balance strong{display:block;margin-top:6px;font-family:var(--font-display);font-size:32px;font-weight:560;letter-spacing:-.035em;font-variant-numeric:tabular-nums lining-nums;color:var(--accent)}.points-empty{padding:14px 0 4px;color:var(--muted);font-size:12px}.points-text{font-size:12px;text-decoration:underline;text-underline-offset:4px;margin-top:10px}.points-history ol{padding:0;list-style:none}.points-history li{padding:12px 0;border-bottom:1px solid var(--border);font-size:12px}.points-history li:last-child{border-bottom:0}.points-history nav{display:flex;justify-content:flex-end;gap:12px;margin-top:12px}.points-history strong{font-variant-numeric:tabular-nums}.points-error{margin-bottom:14px;padding:12px;border:1px solid var(--border);border-radius:10px;font-size:12px}.points-error button{margin-left:10px;text-decoration:underline}button:focus-visible{outline:2px solid var(--accent);outline-offset:3px}button:disabled{opacity:.5}@media(max-width:480px){.pearl-points{padding:18px}.points-balance{gap:12px}}
</style>
