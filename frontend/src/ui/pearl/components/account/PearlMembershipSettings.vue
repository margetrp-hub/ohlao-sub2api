<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { LoaderCircle, Save, RefreshCw, Award } from '@lucide/vue'
import { getMembershipSettings, saveMembershipSettings, type MembershipTier } from '@/api/membership'
import { getPointsPolicy, savePointsPolicy, type PointsPolicy } from '@/api/points'
import { useAppStore } from '@/stores/app'
const { locale } = useI18n()
let appStore: ReturnType<typeof useAppStore> | null = null
try {
  appStore = useAppStore()
} catch {
  appStore = null
}
const text = (zh: string, en: string) => locale.value.startsWith('zh') ? zh : en
const tiers = ref<MembershipTier[]>([]), policy = ref<PointsPolicy | null>(null)
const loading = ref(false), saving = ref(false), error = ref(''), pointsError = ref('')
async function load() {
  if (loading.value || saving.value) return
  loading.value = true; error.value = ''; pointsError.value = ''
  // Retry only the missing section so an unrelated retry cannot discard a draft.
  const results = await Promise.allSettled([tiers.value.length ? Promise.resolve(tiers.value) : getMembershipSettings(), policy.value ? Promise.resolve(policy.value) : getPointsPolicy()])
  if (results[0].status === 'fulfilled') tiers.value = results[0].value
  else error.value = text('会员设置读取失败，请重试', 'Could not load membership settings. Retry.')
  if (results[1].status === 'fulfilled') policy.value = results[1].value
  else pointsError.value = text('积分设置读取失败，请重试', 'Could not load points settings. Retry.')
  loading.value = false
}
async function save(kind: 'tiers' | 'points') {
  if (saving.value || loading.value) return
  saving.value = true; error.value = ''; pointsError.value = ''
  try {
    if (kind === 'tiers') tiers.value = await saveMembershipSettings(tiers.value)
    else if (policy.value) policy.value = await savePointsPolicy(policy.value)
    appStore?.showSuccess(text('已保存', 'Saved'))
  } catch (e) {
    const message = (e as {message?: string})?.message || text('保存失败，修改已保留，请重试', 'Save failed. Your changes are retained; retry.')
    if (kind === 'tiers') error.value = message; else pointsError.value = message
  } finally { saving.value = false }
}
onMounted(load)
</script>

<template>
  <section class="member-settings card" :aria-busy="loading || saving">
    <header><h2><Award :size="18" />{{ text('会员等级与优惠', 'Membership & discounts') }}</h2><button type="button" class="btn btn-secondary" :disabled="loading || saving || tiers.length > 0" :aria-label="text('重新读取会员设置', 'Reload membership settings')" @click="load"><RefreshCw :size="15" /></button></header>
    <p>{{ text('按累计实际消费（美元）升级。消费折扣乘以现有客户倍率，1.00 为不打折；仅影响保存后的新请求。', 'Levels use lifetime actual USD consumption. The discount multiplies the existing customer rate; 1.00 means no discount. Applies to new requests only.') }}</p>
    <div v-if="loading && !tiers.length" role="status" class="member-loading"><LoaderCircle :size="18" />{{ text('读取设置', 'Loading settings') }}</div>
    <div v-if="error" class="member-error" role="alert">{{ error }}</div>
    <div v-if="tiers.length" class="member-rows">
      <div class="member-labels" aria-hidden="true"><span>{{ text('等级名称', 'Level name') }}</span><span>{{ text('消费门槛 ($)', 'Threshold ($)') }}</span><span>{{ text('消费折扣', 'Discount') }}</span></div>
      <div v-for="tier in tiers" :key="tier.level" class="member-row"><label><small>{{ text('等级名称', 'Level name') }} V{{ tier.level + 1 }}</small><input v-model="tier.name" :aria-label="text('等级名称 ', 'Level name ') + (tier.level + 1)" maxlength="24" class="input" :disabled="saving" /></label><label><small>{{ text('消费门槛 ($)', 'Threshold ($)') }}</small><input v-model.number="tier.threshold" type="number" min="0" max="1000000000" step="0.01" :aria-label="text('消费门槛 ', 'Threshold ') + (tier.level + 1)" class="input" :disabled="saving || tier.level === 0" /></label><label><small>{{ text('消费折扣', 'Discount') }}</small><input v-model.number="tier.discount" type="number" min="0.01" max="1" step="0.01" :aria-label="text('消费折扣 ', 'Discount ') + (tier.level + 1)" class="input" :disabled="saving" /></label></div>
      <footer><button type="button" class="btn btn-primary" :disabled="saving" @click="save('tiers')"><LoaderCircle v-if="saving" :size="15" /><Save v-else :size="15" />{{ text('保存会员设置', 'Save membership') }}</button></footer>
    </div>
    <div class="points-settings"><h3>{{ text('统一积分', 'Unified points') }}</h3><div v-if="pointsError" class="member-error" role="alert">{{ pointsError }}</div><div v-if="policy" class="points-controls"><label><input v-model="policy.check_in_enabled" type="checkbox" :disabled="saving" />{{ text('开放每日签到', 'Enable daily check-in') }}</label><label>{{ text('每日积分', 'Daily points') }}<input v-model.number="policy.check_in_points" type="number" min="1" max="100000" step="1" class="input" :disabled="saving" /></label><button type="button" class="btn btn-secondary" :disabled="saving" @click="save('points')">{{ text('保存积分设置', 'Save points policy') }}</button></div><button v-else-if="!loading" type="button" class="btn btn-secondary" @click="load">{{ text('重试读取', 'Retry loading') }}</button></div>
  </section>
</template>

<style scoped>
.member-settings{padding:24px;color:var(--text)}header{display:flex;align-items:center;justify-content:space-between;gap:16px}h2{display:flex;align-items:center;gap:8px;font-size:1rem;font-weight:550}.member-settings>p{font-size:.8rem;line-height:1.6;color:var(--muted);margin:12px 0 20px}.member-labels,.member-row{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,.75fr);gap:12px}.member-labels{color:var(--muted);font-size:.78rem;margin-bottom:10px}.member-row{margin:10px 0}.member-row label{min-width:0}.member-row small{display:none}.member-row .input{width:100%;min-width:0;font-variant-numeric:tabular-nums}footer{display:flex;justify-content:flex-end;margin-top:20px}.member-error{padding:12px;border:1px solid var(--border);border-radius:10px;font-size:.8rem}.points-settings{margin-top:24px;padding-top:22px;border-top:1px solid var(--border)}h3{font-weight:500;font-size:.9rem}.points-controls{display:flex;flex-wrap:wrap;align-items:center;gap:18px;margin-top:16px}.points-controls label{display:flex;align-items:center;gap:8px;font-size:.8rem}.points-controls .input{width:110px}.member-loading{display:flex;align-items:center;gap:8px;margin:20px 0}@media(max-width:550px){.member-settings{padding:18px}.member-labels{display:none}.member-row{grid-template-columns:1fr 1fr;border-bottom:1px solid var(--border);padding-bottom:14px}.member-row label:first-child{grid-column:1/-1}.member-row small{display:block;color:var(--muted);font-size:.75rem;margin-bottom:6px}.points-controls{align-items:flex-start;flex-direction:column}}
</style>
