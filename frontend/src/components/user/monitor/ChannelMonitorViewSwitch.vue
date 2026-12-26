<template>
  <UiSegmentedControl
    :model-value="current"
    :options="viewOptions"
    :label="t('channelMonitorV2.viewMode')"
    size="sm"
    @update:model-value="switchView"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { UiSegmentedControl } from '@ai-design-system/ui/primitives'

const props = defineProps<{ current: 'cards' | 'matrix' }>()
const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const viewOptions = computed(() => [
  { value: 'cards', label: t('channelMonitorV2.cardView') },
  { value: 'matrix', label: t('channelMonitorV2.matrixView') },
])
function switchView(next: string | number) {
  const value = next === 'matrix' ? 'matrix' : 'cards'
  if (value === props.current) return
  void router.push({ path: '/monitor', query: { ...route.query, view: value } })
}
</script>
