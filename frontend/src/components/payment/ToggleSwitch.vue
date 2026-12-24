<template>
  <label class="flex flex-col items-center gap-1 cursor-pointer">
    <span class="text-xs text-ui-muted whitespace-nowrap">{{ label }}</span>
    <Toggle :model-value="checked" size="sm" @update:model-value="emit('toggle')" />
  </label>
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'

defineProps<{ label: string; checked: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
</script>
