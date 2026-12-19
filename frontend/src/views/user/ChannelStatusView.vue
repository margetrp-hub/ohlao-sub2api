<template>
  <!-- OHLAO_CHANNEL_MONITOR_MERGED_VIEW -->
  <ChannelStatusCardsView v-if="isCardView" />
  <ChannelStatusV1View v-else-if="isV1" />
  <ChannelStatusV2View v-else />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { isChannelMonitorV1Mode } from '@/utils/featureFlags'
const ChannelStatusCardsView = defineAsyncComponent(() => import('./ChannelStatusCardsView.vue').then(module => module.default))
const ChannelStatusV1View = defineAsyncComponent(() => import('./ChannelStatusV1View.vue').then(module => module.default))
const ChannelStatusV2View = defineAsyncComponent(() => import('./ChannelStatusV2View.vue').then(module => module.default))

import { monitorDataKey, useMonitorData } from '@/features/channel-monitor-v2/useMonitorData'

const route = useRoute()
const isV1 = computed(() => isChannelMonitorV1Mode())
const preferenceKey = 'channel-monitor-view'
const preferredView = ref<'cards' | 'matrix'>('cards')
try {
  if (localStorage.getItem(preferenceKey) === 'matrix') preferredView.value = 'matrix'
} catch { /* The default also works when browser storage is unavailable. */ }
watch(() => route.query.view, value => {
  if (value !== 'cards' && value !== 'matrix') return
  preferredView.value = value
  try { localStorage.setItem(preferenceKey, value) } catch { /* Keep the current session usable. */ }
}, { immediate: true })
provide(monitorDataKey, useMonitorData(computed(() => !isV1.value), preferredView))
const isCardView = computed(() => !isV1.value && preferredView.value === 'cards')
</script>
