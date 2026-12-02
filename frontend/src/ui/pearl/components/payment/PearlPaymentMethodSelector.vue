<template>
  <fieldset class="pearl-checkout-methods">
    <legend class="pearl-checkout-field-heading">{{ t('payment.paymentMethod') }}</legend>
    <div data-testid="payment-method-grid" class="pearl-checkout-method-list">
      <button v-for="method in sortedMethods" :key="method.type" type="button" class="pearl-checkout-method"
        :title="methodLabel(method)" :disabled="!method.available" :aria-pressed="selected === method.type"
        @click="method.available && emit('select', method.type)">
        <img :src="methodIcon(method.type)" alt="" />
        <span class="pearl-checkout-method-copy">
          <span data-testid="payment-method-label">{{ methodLabel(method) }}</span>
          <small v-if="method.fee_rate > 0">{{ t('payment.fee') }} {{ method.fee_rate }}%</small>
        </span>
        <span class="pearl-checkout-choice" aria-hidden="true"><Check v-if="selected === method.type" :size="12" /></span>
      </button>
    </div>
  </fieldset>
</template>
<script setup lang="ts">
import './payment.css'
import { Check } from '@lucide/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { METHOD_ORDER, isBuiltInAlipayMethod, isBuiltInWxpayMethod } from '@/components/payment/providerConfig'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'
import stripeIcon from '@/assets/icons/stripe.svg'
import airwallexIcon from '@/assets/icons/airwallex.svg'
import paymentIcon from '@/assets/icons/payment.svg'

export interface PaymentMethodOption {
  type: string
  display_name?: string
  fee_rate: number
  available: boolean
}

const props = defineProps<{
  methods: PaymentMethodOption[]
  selected: string
}>()

const emit = defineEmits<{
  select: [type: string]
}>()

const { t } = useI18n()

const METHOD_ICONS: Record<string, string> = {
  alipay: alipayIcon,
  wxpay: wxpayIcon,
  stripe: stripeIcon,
  airwallex: airwallexIcon,
  credit_card: paymentIcon,
}

const sortedMethods = computed(() => {
  const order: readonly string[] = METHOD_ORDER
  return [...props.methods].sort((a, b) => {
    const ai = order.indexOf(a.type)
    const bi = order.indexOf(b.type)
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
})

function methodIcon(type: string): string {
  if (isBuiltInAlipayMethod(type)) return METHOD_ICONS.alipay
  if (isBuiltInWxpayMethod(type)) return METHOD_ICONS.wxpay
  if (type === 'airwallex') return METHOD_ICONS.airwallex
  return METHOD_ICONS[type] || paymentIcon
}

function methodLabel(method: PaymentMethodOption): string {
  return method.display_name || t(`payment.methods.${method.type}`, method.type)
}

</script>
