<template>
  <UiGlowBorder class="pearl-purchase-plan-glow" frame="flush" trigger="hover" intensity="subtle" :duration="7">
  <article class="pearl-purchase-plan">
    <header class="pearl-purchase-plan-heading">
      <span class="pearl-purchase-platform">{{ pLabel }}</span>
      <span v-if="isRenewal" class="pearl-purchase-current">{{ t('payment.activeSubscription') }}</span>
    </header>
    <h3 :title="plan.name">{{ plan.name }}</h3>
    <p v-if="plan.description" class="pearl-purchase-description">{{ plan.description }}</p>
    <div class="pearl-purchase-price"><span class="pearl-purchase-price-value">{{ planCurrencySymbol }}<span>{{ plan.price }}</span><small v-if="plan.currency">{{ plan.currency }}</small></span><span>/ {{ validitySuffix }}</span></div>
    <div v-if="plan.original_price" class="pearl-purchase-original"><s>{{ planCurrencySymbol }}{{ plan.original_price }}<template v-if="plan.currency">{{ plan.currency }}</template></s><span v-if="discountText">{{ discountText }}</span></div>
    <dl class="pearl-purchase-limits">
      <div><dt>{{ t('payment.planCard.rate') }}</dt><dd>{{ rateDisplay }}</dd></div>
      <div v-if="hasPeakRate" class="pearl-purchase-limit-wide"><dt>{{ t('payment.planCard.peakRate') }}</dt><dd>{{ peakRateDisplay }}</dd></div>
      <div v-if="plan.daily_limit_usd != null"><dt>{{ t('payment.planCard.dailyLimit') }}</dt><dd>${{ plan.daily_limit_usd }}</dd></div>
      <div v-if="plan.weekly_limit_usd != null"><dt>{{ t('payment.planCard.weeklyLimit') }}</dt><dd>${{ plan.weekly_limit_usd }}</dd></div>
      <div v-if="plan.monthly_limit_usd != null"><dt>{{ t('payment.planCard.monthlyLimit') }}</dt><dd>${{ plan.monthly_limit_usd }}</dd></div>
      <div v-if="plan.daily_limit_usd == null && plan.weekly_limit_usd == null && plan.monthly_limit_usd == null"><dt>{{ t('payment.planCard.quota') }}</dt><dd>{{ t('payment.planCard.unlimited') }}</dd></div>
      <div v-if="modelScopeLabels.length" class="pearl-purchase-limit-wide"><dt>{{ t('payment.planCard.models') }}</dt><dd class="pearl-purchase-models"><span v-for="scope in modelScopeLabels" :key="scope">{{ scope }}</span></dd></div>
    </dl>
    <ul v-if="plan.features.length" class="pearl-purchase-features"><li v-for="feature in plan.features" :key="feature"><Check :size="14" aria-hidden="true" /><span>{{ feature }}</span></li></ul>
    <button type="button" class="btn btn-primary pearl-purchase-select" @click="emit('select', plan)">{{ isRenewal ? t('payment.renewNow') : t('payment.subscribeNow') }}<ArrowUpRight :size="15" aria-hidden="true" /></button>
  </article>
  </UiGlowBorder>
</template>
<script setup lang="ts">
import './payment.css'
import { ArrowUpRight, Check } from '@lucide/vue'
import { UiGlowBorder } from '@ai-design-system/ui/effects'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SubscriptionPlan } from '@/types/payment'
import type { UserSubscription } from '@/types'
import { useAppStore } from '@/stores/app'
import { hasPeakRate as groupHasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { planValiditySuffix } from '@/components/payment/validity'
import { currencySymbol } from '@/components/payment/currency'
import { platformLabel } from '@/utils/platformColors'

const props = defineProps<{ plan: SubscriptionPlan; activeSubscriptions?: UserSubscription[] }>()
const emit = defineEmits<{ select: [plan: SubscriptionPlan] }>()
const { t } = useI18n()

const platform = computed(() => props.plan.group_platform || '')
const isRenewal = computed(() =>
  props.activeSubscriptions?.some(s => s.group_id === props.plan.group_id && s.status === 'active') ?? false
)

const pLabel = computed(() => platformLabel(platform.value))

const discountText = computed(() => {
  if (!props.plan.original_price || props.plan.original_price <= 0) return ''
  const pct = Math.round((1 - props.plan.price / props.plan.original_price) * 100)
  return pct > 0 ? `-${pct}%` : ''
})

const rateDisplay = computed(() => {
  const rate = props.plan.rate_multiplier ?? 1
  return `×${Number(rate.toPrecision(10))}`
})

const appStore = useAppStore()
const planCurrencySymbol = computed(() => currencySymbol(props.plan.currency || 'USD'))

const hasPeakRate = computed(() => groupHasPeakRate(props.plan))

const peakRateDisplay = computed(() => {
  return formatPeakRateWindow(props.plan, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
})

const MODEL_SCOPE_LABELS: Record<string, string> = {
  claude: 'Claude',
  gemini_text: 'Gemini',
  gemini_image: 'Imagen',
}

const modelScopeLabels = computed(() => {
  if (platform.value !== 'antigravity') return []
  const scopes = props.plan.supported_model_scopes
  if (!scopes || scopes.length === 0) return []
  return scopes.map(s => MODEL_SCOPE_LABELS[s] || s)
})

const validitySuffix = computed(() => planValiditySuffix(props.plan, t))
</script>
