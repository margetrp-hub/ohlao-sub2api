<template>
  <div class="tabs inline-flex" role="group" :aria-label="t('channelMonitorV2.viewMode')">
    <RouterLink
      v-for="view in views"
      :key="view.value"
      :to="{ path: '/monitor', query: { ...route.query, view: view.value } }"
      class="tab inline-flex min-h-10 items-center gap-1.5 !px-3 !py-2 text-xs"
      :class="current === view.value ? 'tab-active' : ''"
      :aria-current="current === view.value ? 'page' : undefined"
    >
      <Icon :name="view.icon" size="sm" />
      {{ t(view.label) }}
    </RouterLink>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ current: 'cards' | 'matrix' }>()
const route = useRoute()
const { t } = useI18n()
const views = [
  { value: 'cards', label: 'channelMonitorV2.cardView', icon: 'grid' },
  { value: 'matrix', label: 'channelMonitorV2.matrixView', icon: 'chart' },
] as const
</script>
