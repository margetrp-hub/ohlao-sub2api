<template>
  <div class="workspace-channel-groups">
    <div v-for="group in groups" :key="group.id">
      <Icon :name="group.is_exclusive ? 'shield' : 'globe'" size="xs" :title="t(group.is_exclusive ? 'availableChannels.exclusiveTooltip' : 'availableChannels.publicTooltip')" />
      <GroupBadge :name="group.name" :platform="group.platform as GroupPlatform" :subscription-type="group.subscription_type as SubscriptionType" :rate-multiplier="group.rate_multiplier" :user-rate-multiplier="rates[group.id] ?? null" always-show-rate />
      <span
        v-if="group.is_new"
        class="workspace-group-signal workspace-group-signal--new"
        :title="t('common.newGroupTooltip')"
      >
        {{ t('common.newGroupBadge') }}
      </span>
      <span
        v-if="group.recent_rate_change"
        class="workspace-group-signal tabular-nums"
        :class="group.recent_rate_change.direction === 'down' ? 'workspace-group-signal--down' : 'workspace-group-signal--up'"
        :title="t('common.rateChangeTooltip', { prev: formatGroupRateValue(group.recent_rate_change.previous_rate) })"
      >
        {{ formatGroupRateDelta(group.recent_rate_change) }}
      </span>
      <span
        v-if="group.is_self_operated"
        class="workspace-self-operated"
        :class="group.self_operated_funding_mode === 'bonus_only' ? 'is-bonus' : 'is-balance'"
      >
        {{ group.self_operated_funding_mode === 'bonus_only' ? t('availableChannels.selfOperatedBonus') : t('availableChannels.selfOperatedBalance') }}
      </span>
      <span v-if="hasPeakRate(group)" class="workspace-peak-rate" :title="t('common.peakRateTooltip', { window: peakWindow(group) }) + t('common.peakRateImageNote')"><Icon name="clock" size="xs" />{{ peakWindow(group) }}</span>
    </div>
    <span v-if="!groups.length">-</span>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import type { UserAvailableGroup } from '@/api/channels'
import type { GroupPlatform, SubscriptionType } from '@/types'
import { hasPeakRate, formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'
import { formatGroupRateDelta, formatGroupRateValue } from '@/utils/group-rate-signals'
import { useAppStore } from '@/stores/app'
defineProps<{ groups: UserAvailableGroup[]; rates: Record<number, number> }>()
const { t } = useI18n()
const appStore = useAppStore()
const peakWindow = (group: UserAvailableGroup) => formatPeakRateWindow(group, serverTimezoneLabel(appStore.cachedPublicSettings?.server_utc_offset))
</script>

<style scoped>
.workspace-channel-groups {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.workspace-channel-groups > div {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 8px 4px 7px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--border) 75%, transparent);
  background: var(--surface-soft);
  color: var(--muted);
}
.workspace-channel-groups > div > svg {
  flex: none;
}
.workspace-peak-rate {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 10.5px;
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
}
.workspace-self-operated {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 500;
  white-space: nowrap;
  background: var(--accent-soft);
  color: var(--accent);
}
.workspace-group-signal {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 600;
  font-family: var(--font-mono, monospace);
  white-space: nowrap;
}
.workspace-group-signal--new {
  background: var(--accent-soft);
  color: var(--accent);
}
.workspace-group-signal--up {
  background: color-mix(in srgb, var(--danger) 12%, transparent);
  color: var(--danger);
}
.workspace-group-signal--down {
  background: color-mix(in srgb, var(--success) 13%, transparent);
  color: var(--success);
}
</style>
