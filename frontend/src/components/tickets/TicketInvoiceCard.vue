<template>
  <div class="pearl-callout pearl-callout--accent p-4">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b pb-3" style="border-color: var(--pearl-divider);">
      <div class="flex flex-wrap items-center gap-2">
        <Receipt :size="16" style="color: var(--accent);" />
        <span class="text-sm font-semibold text-[var(--text)]">{{ t('tickets.invoice.cardTitle') }}</span>
        <span class="badge badge-primary rounded-full px-2.5 py-0.5 text-xs font-medium">
          {{ invoice.item_name }}
        </span>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <div class="text-right">
          <div class="font-mono text-base font-bold" style="color: var(--accent);">
            ¥{{ invoice.total_amount.toFixed(2) }}
          </div>
          <div v-if="feeAmount > 0" class="text-[11px] text-[var(--muted)]">
            {{ t('tickets.invoice.ordersSubtotalLabel') }} ¥{{ ordersAmount.toFixed(2) }} + {{ t('tickets.invoice.feeAmountLabel') }} ¥{{ feeAmount.toFixed(2) }}
          </div>
        </div>
        <button
          v-if="showCopy"
          type="button"
          class="btn btn-secondary btn-sm"
          @click="copyInvoiceDetails"
        >
          <Copy :size="13" />
          <span>{{ t('tickets.invoice.copyButton') }}</span>
        </button>
      </div>
    </div>

    <div class="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
      <div>
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.typeLabel') }}：</span>
        <span class="font-medium text-[var(--text)]">{{ t(`tickets.invoice.types.${invoice.invoice_type}`) }}</span>
      </div>
      <div>
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.itemLabel') }}：</span>
        <span class="font-medium text-[var(--text)]">{{ invoice.item_name }}</span>
      </div>
      <div>
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.titleLabel') }}：</span>
        <span class="font-medium text-[var(--text)]">{{ invoice.title }}</span>
      </div>
      <div v-if="invoice.tax_id">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.taxIdLabel') }}：</span>
        <code class="font-mono text-[var(--text)]">{{ invoice.tax_id }}</code>
      </div>
      <div>
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.emailLabel') }}：</span>
        <span class="text-[var(--text)]">{{ invoice.receive_email }}</span>
      </div>
      <div>
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.orderCountLabel') }}：</span>
        <span class="font-medium text-[var(--text)]">{{ invoice.order_count }}</span>
      </div>
      <div v-if="feeAmount > 0 || editableFee">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.ordersSubtotalLabel') }}：</span>
        <span class="font-mono font-medium text-[var(--text)]">¥{{ ordersAmount.toFixed(2) }}</span>
      </div>
      <div v-if="feeAmount > 0 || editableFee" :class="{ 'sm:col-span-2': editingFee }">
        <template v-if="!editingFee">
          <span class="text-[var(--muted)]">{{ t('tickets.invoice.feeAmountLabel') }}：</span>
          <span class="font-mono font-medium text-[var(--text)]">¥{{ feeAmount.toFixed(2) }}</span>
          <button
            v-if="editableFee"
            type="button"
            class="ml-2 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
            @click="startEditFee"
          >
            {{ feeAmount > 0 ? t('tickets.invoice.editFeeButton') : t('tickets.invoice.addFeeButton') }}
          </button>
        </template>
        <div v-else class="flex flex-wrap items-center gap-2">
          <span class="text-[var(--muted)]">{{ t('tickets.invoice.feeAmountLabel') }}：</span>
          <input
            v-model="feeDraft"
            type="number"
            min="0"
            max="1000000"
            step="0.01"
            class="input w-32 py-1 text-xs"
            :disabled="savingFee"
            :placeholder="t('tickets.invoice.feeAmountPlaceholder')"
          />
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="savingFee || !feeDraftValid"
            @click="submitEditFee"
          >
            {{ t('tickets.invoice.saveFeeButton') }}
          </button>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="savingFee"
            @click="editingFee = false"
          >
            {{ t('tickets.common.cancel') }}
          </button>
        </div>
      </div>
      <div v-if="invoice.bank_name">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.bankNameLabel') }}：</span>
        <span class="text-[var(--text)]">{{ invoice.bank_name }}</span>
      </div>
      <div v-if="invoice.bank_account">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.bankAccountLabel') }}：</span>
        <code class="font-mono text-[var(--text)]">{{ invoice.bank_account }}</code>
      </div>
      <div v-if="invoice.company_address" class="sm:col-span-2">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.addressLabel') }}：</span>
        <span class="text-[var(--text)]">{{ invoice.company_address }}</span>
      </div>
      <div v-if="invoice.company_phone">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.phoneLabel') }}：</span>
        <span class="text-[var(--text)]">{{ invoice.company_phone }}</span>
      </div>
      <div v-if="invoice.remark" class="sm:col-span-2">
        <span class="text-[var(--muted)]">{{ t('tickets.invoice.remarkLabel') }}：</span>
        <span class="text-[var(--text)]">{{ invoice.remark }}</span>
      </div>
    </div>

    <div v-if="invoice.orders && invoice.orders.length > 0" class="mt-3 overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
      <table class="min-w-full divide-y divide-[var(--border)] text-left text-xs">
        <thead>
          <tr>
            <th class="px-3 py-2">{{ t('tickets.invoice.orderNoCol') }}</th>
            <th class="px-3 py-2">{{ t('tickets.invoice.orderTypeCol') }}</th>
            <th class="px-3 py-2 text-right">{{ t('tickets.invoice.payAmountCol') }}</th>
            <th class="px-3 py-2">{{ t('tickets.invoice.paidAtCol') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-[var(--border)]">
          <tr v-for="ord in invoice.orders" :key="ord.payment_order_id">
            <td class="px-3 py-1.5 font-mono">{{ ord.order_no }}</td>
            <td class="px-3 py-1.5">{{ orderTypeLabel(ord.order_type) }}</td>
            <td class="px-3 py-1.5 text-right font-mono font-medium">¥{{ ord.pay_amount.toFixed(2) }}</td>
            <td class="px-3 py-1.5 text-[var(--muted)]">{{ ord.paid_at ? formatDateTime(ord.paid_at) : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Copy, Receipt } from '@lucide/vue'
import type { TicketInvoiceInfo } from '@/api/tickets'
import { useClipboard } from '@/composables/useClipboard'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{
  invoice: TicketInvoiceInfo
  showCopy?: boolean
  editableFee?: boolean
  savingFee?: boolean
}>()

const emit = defineEmits<{
  'save-fee': [feeAmount: number]
}>()

const { t } = useI18n()
const { copyToClipboard } = useClipboard()

const editingFee = ref(false)
const feeDraft = ref('')

const feeAmount = computed(() => {
  const n = Number(props.invoice.fee_amount || 0)
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
})

const ordersAmount = computed(() => {
  if (typeof props.invoice.orders_amount === 'number' && Number.isFinite(props.invoice.orders_amount)) {
    return Math.round(props.invoice.orders_amount * 100) / 100
  }
  return Math.max(0, Math.round((props.invoice.total_amount - feeAmount.value) * 100) / 100)
})

const parsedFeeDraft = computed(() => {
  const raw = String(feeDraft.value ?? '').trim()
  if (raw === '') return 0
  const n = Number(raw)
  if (!Number.isFinite(n)) return NaN
  return Math.round(n * 100) / 100
})

const feeDraftValid = computed(() => {
  const v = parsedFeeDraft.value
  return Number.isFinite(v) && v >= 0 && v <= 1000000
})

watch(
  () => props.invoice.fee_amount,
  () => {
    editingFee.value = false
  },
)

function startEditFee(): void {
  feeDraft.value = feeAmount.value > 0 ? feeAmount.value.toFixed(2) : '0'
  editingFee.value = true
}

function submitEditFee(): void {
  if (!feeDraftValid.value) return
  emit('save-fee', parsedFeeDraft.value)
}

function orderTypeLabel(raw: string): string {
  if (raw === 'balance' || raw === 'subscription') {
    return t(`tickets.invoice.orderTypes.${raw}`)
  }
  return raw || '—'
}

async function copyInvoiceDetails(): Promise<void> {
  const inv = props.invoice
  const lines = [
    `${t('tickets.invoice.itemLabel')}: ${inv.item_name}`,
    `${t('tickets.invoice.typeLabel')}: ${t(`tickets.invoice.types.${inv.invoice_type}`)}`,
    `${t('tickets.invoice.titleLabel')}: ${inv.title}`,
    ...(inv.tax_id ? [`${t('tickets.invoice.taxIdLabel')}: ${inv.tax_id}`] : []),
    ...(feeAmount.value > 0
      ? [
          `${t('tickets.invoice.ordersSubtotalLabel')}: ¥${ordersAmount.value.toFixed(2)}`,
          `${t('tickets.invoice.feeAmountLabel')}: ¥${feeAmount.value.toFixed(2)}`,
        ]
      : []),
    `${t('tickets.invoice.totalAmountLabel')}: ¥${inv.total_amount.toFixed(2)}`,
    `${t('tickets.invoice.emailLabel')}: ${inv.receive_email}`,
    ...(inv.bank_name ? [`${t('tickets.invoice.bankNameLabel')}: ${inv.bank_name}`] : []),
    ...(inv.bank_account ? [`${t('tickets.invoice.bankAccountLabel')}: ${inv.bank_account}`] : []),
    ...(inv.company_address ? [`${t('tickets.invoice.addressLabel')}: ${inv.company_address}`] : []),
    ...(inv.company_phone ? [`${t('tickets.invoice.phoneLabel')}: ${inv.company_phone}`] : []),
    ...(inv.remark ? [`${t('tickets.invoice.remarkLabel')}: ${inv.remark}`] : []),
    ...(inv.orders?.length
      ? [`${t('tickets.invoice.orderNoCol')}: ${inv.orders.map((o) => `${o.order_no}(¥${o.pay_amount.toFixed(2)})`).join(', ')}`]
      : []),
  ]
  await copyToClipboard(lines.join('\n'), t('tickets.invoice.copiedSuccess'))
}
</script>
