<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { AdminUsageLog } from '@/types'
import { formatMultiplier } from '@/utils/formatters'
import { formatTokenPricePerMillion } from '@/utils/usagePricing'
import { getUsageServiceTierLabel } from '@/utils/usageServiceTier'
import { BILLING_MODE_TOKEN, isImageUsage, imageUnitPrice } from '@/utils/billingMode'
import { formatImageBillingSize, formatImageInputSize, formatImageOutputSize, formatImageSizeBreakdown, formatImageSizeSource, hasImageOutputTokens, textOutputTokens, hasImageOutputCost, hasImageInputTokens, textInputTokens, hasImageInputCost } from '@/utils/imageUsage'
import UsageMetricPopover from './UsageMetricPopover.vue'

defineProps<{ row: AdminUsageLog; showAccountBilling: boolean }>()
const { t, locale } = useI18n()
const money = (value: number | null | undefined, digits: number) => value == null ? '—' : '$' + value.toFixed(digits)
function accountCost(row: { total_cost?: number | null; account_stats_cost?: number | null; account_rate_multiplier?: number | null }): number {
  const base = row.account_stats_cost != null ? row.account_stats_cost : (row.total_cost ?? 0)
  const result = base * (row.account_rate_multiplier ?? 1)
  return Number.isNaN(result) ? 0 : result
}
</script>

<template>
  <div class="text-xs">
    <UsageMetricPopover :title="t('usage.costDetails')" :label="t('usage.costDetails') + ' · ' + row.model + ' · ' + money(row.actual_cost, 6)">
      <template #trigger>
        <span class="usage-charge-amount">{{ money(row.actual_cost, 6) }}</span>
        <span v-if="row.long_context_billing_applied" data-testid="long-context-billing-marker" :title="t('admin.usage.longContextPricingTooltip')" class="inline-flex items-center rounded px-1 py-px text-[10px] font-semibold leading-tight bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">{{ t('admin.usage.longContext') }}</span>
      </template>
    <div class="space-y-1">
    <!-- Cost Breakdown -->
    <div class="mb-1.5 border-b border-gray-700 pb-1.5">
      <div v-if="row.input_cost > 0" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('admin.usage.inputCost') }}</span>
        <span class="font-medium text-white">${{ row.input_cost.toFixed(8) }}</span>
      </div>
      <div v-if="hasImageInputCost(row)" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('usage.imageInputCost') }}</span>
        <span class="font-medium text-fuchsia-300">${{ row.image_input_cost.toFixed(8) }}</span>
      </div>
      <div v-if="row.output_cost > 0" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('admin.usage.outputCost') }}</span>
        <span class="font-medium text-white">${{ row.output_cost.toFixed(8) }}</span>
      </div>
      <div v-if="hasImageOutputCost(row)" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('usage.imageOutputCost') }}</span>
        <span class="font-medium text-pink-300">${{ row.image_output_cost.toFixed(8) }}</span>
      </div>
      <!-- Token billing: show unit prices per 1M tokens -->
      <template v-if="!isImageUsage(row) && (!row.billing_mode || row.billing_mode === BILLING_MODE_TOKEN)">
        <div v-if="textInputTokens(row) > 0" class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.inputTokenPrice') }}</span>
          <span class="font-medium text-sky-300">{{ formatTokenPricePerMillion(row.input_cost, textInputTokens(row)) }} {{ t('usage.perMillionTokens') }}</span>
        </div>
        <div v-if="hasImageInputTokens(row)" class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageInputTokenPrice') }}</span>
          <span class="font-medium text-fuchsia-300">{{ formatTokenPricePerMillion(row.image_input_cost ?? 0, row.image_input_tokens) }} {{ t('usage.perMillionTokens') }}</span>
        </div>
        <div v-if="row.output_cost > 0 && textOutputTokens(row) > 0" class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.outputTokenPrice') }}</span>
          <span class="font-medium text-violet-300">{{ formatTokenPricePerMillion(row.output_cost, textOutputTokens(row)) }} {{ t('usage.perMillionTokens') }}</span>
        </div>
        <div v-if="hasImageOutputTokens(row)" class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageOutputTokenPrice') }}</span>
          <span class="font-medium text-pink-300">{{ formatTokenPricePerMillion(row.image_output_cost ?? 0, row.image_output_tokens) }} {{ t('usage.perMillionTokens') }}</span>
        </div>
      </template>
      <template v-else-if="isImageUsage(row)">
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageCount') }}</span>
          <span class="font-medium text-white">{{ row.image_count }}{{ t('usage.imageUnit') }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageBillingSize') }}</span>
          <span class="font-medium text-white">{{ formatImageBillingSize(row, t) }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageSizeSource') }}</span>
          <span class="font-medium text-white">{{ formatImageSizeSource(row, t) }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageInputSize') }}</span>
          <span class="font-medium text-white">{{ formatImageInputSize(row, t) }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageOutputSize') }}</span>
          <span class="font-medium text-white">{{ formatImageOutputSize(row, t) }}</span>
        </div>
        <div v-if="formatImageSizeBreakdown(row)" class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageSizeBreakdown') }}</span>
          <span class="font-medium text-white">{{ formatImageSizeBreakdown(row) }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageUnitPrice') }}</span>
          <span class="font-medium text-sky-300">${{ imageUnitPrice(row).toFixed(8) }}</span>
        </div>
        <div class="flex items-center justify-between gap-4">
          <span class="text-gray-400">{{ t('usage.imageTotalPrice') }}</span>
          <span class="font-medium text-white">{{ money(row.total_cost, 8) }}</span>
        </div>
      </template>
      <div v-else class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('usage.unitPrice') }}</span>
        <span class="font-medium text-sky-300">{{ money(row.total_cost, 8) }}</span>
      </div>
      <div v-if="row.cache_creation_cost > 0" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('admin.usage.cacheCreationCost') }}</span>
        <span class="font-medium text-white">${{ row.cache_creation_cost.toFixed(8) }}</span>
      </div>
      <div v-if="row.cache_read_cost > 0" class="flex items-center justify-between gap-4">
        <span class="text-gray-400">{{ t('admin.usage.cacheReadCost') }}</span>
        <span class="font-medium text-white">${{ row.cache_read_cost.toFixed(8) }}</span>
      </div>
    </div>
    <!-- Rate and Summary -->
    <div class="flex items-center justify-between gap-6">
      <span class="text-gray-400">{{ t('usage.settledTier') }}</span>
      <span class="font-semibold text-cyan-300">{{ row.service_tier ? getUsageServiceTierLabel(row.service_tier, t) : t('usage.tierUnrecorded') }}</span>
    </div>
    <div class="flex items-center justify-between gap-6">
      <span class="text-gray-400">{{ t('usage.rate') }}</span>
      <span class="font-semibold text-blue-400">{{ formatMultiplier(row.rate_multiplier ?? 1) }}x</span>
    </div>
    <div v-if="row.membership_discount != null" class="flex items-center justify-between gap-6">
      <span class="text-gray-400">{{ locale.startsWith('zh') ? '会员折扣（已含在倍率内）' : 'Membership discount (included)' }}</span>
      <span class="font-semibold text-cyan-300">×{{ row.membership_discount.toFixed(2) }}</span>
    </div>
    <div class="flex items-center justify-between gap-6">
      <span class="text-gray-400">{{ t('usage.tierSubtotal') }}</span>
      <span class="font-medium text-white">{{ money(row.total_cost, 8) }}</span>
    </div>
    <div class="flex items-center justify-between gap-6">
      <span class="text-gray-400">{{ t('usage.userBilled') }}</span>
      <span class="usage-charge-amount">{{ money(row.actual_cost, 8) }}</span>
    </div>
    <div v-if="showAccountBilling" class="space-y-1 border-t border-gray-700 pt-1.5">
      <div v-if="row.account_stats_cost != null && row.account_stats_cost !== row.total_cost" class="flex items-center justify-between gap-6">
        <span class="text-gray-400">{{ t('usage.accountCostBase') }}</span>
        <span class="font-medium text-white">{{ money(row.account_stats_cost, 8) }}</span>
      </div>
      <div class="flex items-center justify-between gap-6">
        <span class="text-gray-400">{{ t('usage.accountMultiplier') }}</span>
        <span class="font-semibold text-blue-400">{{ formatMultiplier(row.account_rate_multiplier ?? 1) }}x</span>
      </div>
      <div class="flex items-center justify-between gap-6">
        <span class="text-gray-400">{{ t('usage.accountBilled') }}</span>
        <span class="font-semibold text-white">
          ${{ accountCost(row).toFixed(8) }}
        </span>
      </div>
    </div>
  </div>
    </UsageMetricPopover>
    <div v-if="showAccountBilling && row.account_rate_multiplier != null" class="usage-account-cost">{{ t('usage.accountBilled') }} ${{ accountCost(row).toFixed(6) }}</div>
  </div>
</template>

<style scoped>
.usage-charge-amount{color:var(--text);font-weight:600;font-variant-numeric:tabular-nums}
.usage-account-cost{margin-top:2px;color:var(--muted);font-size:11px;font-variant-numeric:tabular-nums}
</style>
