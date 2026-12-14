<template>
  <BaseDialog :show="show" :title="operation === 'add' ? t('admin.users.deposit') : t('admin.users.withdraw')" width="narrow" :close-on-escape="!submitting" :show-close-button="!submitting" @close="$emit('close')">
    <form v-if="user" id="balance-form" class="pearl-balance-form" @submit.prevent="handleBalanceSubmit">
      <header class="balance-form-user"><div><strong>{{ user.username || user.email }}</strong><span v-if="user.username">{{ user.email }}</span></div><dl><dt>{{ t('admin.users.currentBalance') }}</dt><dd>{{ '$' + formatBalance(user.balance) }}</dd></dl></header>
      <div class="balance-form-field"><label for="balance-amount">{{ operation === 'add' ? t('admin.users.depositAmount') : t('admin.users.withdrawAmount') }} <span>USD</span></label><div class="balance-form-amount"><span aria-hidden="true">$</span><input id="balance-amount" v-model.number="form.amount" type="number" step="any" min="0" required :disabled="submitting" class="input" /><button v-if="operation === 'subtract'" type="button" :disabled="submitting" class="btn btn-secondary" @click="fillAllBalance">{{ t('admin.users.withdrawAll') }}</button></div></div>
      <div class="balance-form-field"><label for="balance-notes">{{ t('admin.users.notes') }}</label><textarea id="balance-notes" v-model="form.notes" :disabled="submitting" rows="3" class="input" /></div>
      <div v-if="form.amount > 0" class="balance-form-preview"><span>{{ t('admin.users.newBalance') }}</span><strong>{{ '$' + formatBalance(calculateNewBalance()) }}</strong></div>
      <button type="button" :disabled="submitting" class="balance-form-history" @click="$emit('history')">{{ t('admin.users.balanceHistory') }}<span aria-hidden="true">↗</span></button>
      <button type="button" :disabled="submitting" class="balance-form-history" @click="$emit('orders')">{{ t('admin.users.viewRechargeOrders') }}<span aria-hidden="true">↗</span></button>
    </form>
    <template #footer><div class="balance-form-actions"><button type="button" :disabled="submitting" class="btn btn-secondary" @click="$emit('close')">{{ t(backToHistory ? 'common.back' : 'common.cancel') }}</button><button type="submit" form="balance-form" :disabled="submitting || !form.amount" class="btn" :class="operation === 'add' ? 'btn-primary' : 'btn-danger'">{{ submitting ? t('common.saving') : t('common.confirm') }}</button></div></template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'

const props = defineProps<{ show: boolean, user: AdminUser | null, operation: 'add' | 'subtract'; backToHistory?: boolean }>()
const emit = defineEmits(['close', 'success', 'history', 'orders']); const { t } = useI18n(); const appStore = useAppStore()

const submitting = ref(false); const form = reactive({ amount: 0, notes: '' })
watch([() => props.user?.id, () => props.operation], () => { form.amount = 0; form.notes = '' }, { immediate: true })

// 格式化余额：显示完整精度，去除尾部多余的0
const formatBalance = (value: number) => {
  if (value === 0) return '0.00'
  // 最多保留8位小数，去除尾部的0
  const formatted = value.toFixed(8).replace(/\.?0+$/, '')
  // 确保至少有2位小数
  const parts = formatted.split('.')
  if (parts.length === 1) return formatted + '.00'
  if (parts[1].length === 1) return formatted + '0'
  return formatted
}

// 填入全部余额
const fillAllBalance = () => {
  if (props.user) {
    form.amount = props.user.balance
  }
}

const calculateNewBalance = () => {
  if (!props.user) return 0
  const result = props.operation === 'add' ? props.user.balance + form.amount : props.user.balance - form.amount
  // 避免浮点数精度问题导致的 -0.00 显示
  return Math.abs(result) < 1e-10 ? 0 : result
}
const handleBalanceSubmit = async () => {
  if (!props.user || submitting.value) return
  if (!form.amount || form.amount <= 0) {
    appStore.showError(t('admin.users.amountRequired'))
    return
  }
  // 退款时验证金额不超过实际余额
  if (props.operation === 'subtract' && form.amount > props.user.balance) {
    appStore.showError(t('admin.users.insufficientBalance'))
    return
  }
  submitting.value = true
  try {
    const updatedUser = await adminAPI.users.updateBalance(props.user.id, form.amount, props.operation, form.notes)
    appStore.showSuccess(t('common.success')); emit('success', updatedUser); emit('close')
  } catch (e: any) {
    console.error('Failed to update balance:', e)
    appStore.showError(extractApiErrorMessage(e, t('common.error')))
  } finally { submitting.value = false }
}
</script>

<style scoped>
.pearl-balance-form{display:grid;gap:22px;min-width:0;color:var(--text)}.balance-form-user{display:grid;gap:18px;padding-bottom:20px;border-bottom:1px solid var(--border)}.balance-form-user>div{display:grid;gap:6px;min-width:0}.balance-form-user strong{font-size:14px;font-weight:500;overflow-wrap:anywhere}.balance-form-user>div>span{font-size:11px;color:var(--muted);overflow-wrap:anywhere}.balance-form-user dl{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0}.balance-form-user dt{font-size:11px;color:var(--muted)}.balance-form-user dd{font-size:21px;font-weight:450;letter-spacing:-.5px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.balance-form-field{display:grid;gap:9px;min-width:0}.balance-form-field>label{font-size:12px;color:var(--text)}.balance-form-field>label>span{margin-left:5px;font-size:10px;color:var(--muted)}.balance-form-field .input{min-width:0;border-color:var(--border);background:var(--surface-soft);color:var(--text);border-radius:9px;font-size:13px}.balance-form-amount{display:flex;align-items:center;gap:8px;position:relative;min-width:0}.balance-form-amount>span{position:absolute;left:13px;color:var(--muted);font-size:14px}.balance-form-amount input{flex:1;padding-left:29px;width:0;min-height:44px}.balance-form-amount button{flex:none;white-space:nowrap;font-size:11px;min-height:44px}.balance-form-preview{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:14px;border:1px solid var(--border);border-radius:10px;background:var(--accent-soft)}.balance-form-preview>span{font-size:11px;color:var(--muted)}.balance-form-preview>strong{font-size:18px;font-weight:500;color:var(--accent);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.balance-form-history{display:inline-flex;justify-self:start;align-items:center;gap:8px;min-height:38px;color:var(--accent);font-size:11px;text-align:left}.balance-form-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;width:100%}.balance-form-actions .btn{white-space:nowrap;min-height:40px}.pearl-balance-form :disabled{opacity:.5}
</style>
