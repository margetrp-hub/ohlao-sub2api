<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  variant?: 'rect' | 'circle' | 'text'
  width?: string | number
  height?: string | number
}>(), { variant: 'rect', width: '100%' })
const size = (value: string | number | undefined) => typeof value === 'number' ? `${value}px` : value
const style = computed(() => ({
  width: size(props.width),
  height: size(props.height) || (props.variant === 'text' ? '1em' : undefined),
  borderRadius: props.variant === 'circle' ? '50%' : undefined,
}))
</script>

<template>
  <div class="ui-skeleton ui-skel-block pearl-loading-block" :class="variant === 'circle' ? 'rounded-full' : 'rounded-lg'" :style="style" aria-hidden="true" />
</template>
