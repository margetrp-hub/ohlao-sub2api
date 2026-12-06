<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  TooltipArrow,
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui'

const props = withDefaults(
  defineProps<{
    text?: string
    side?: 'top' | 'right' | 'bottom' | 'left'
    align?: 'start' | 'center' | 'end'
    sideOffset?: number
    delay?: number
    disabled?: boolean
  }>(),
  {
    text: '',
    side: 'top',
    align: 'center',
    sideOffset: 8,
    delay: 120,
    disabled: false,
  },
)

const rawOpen = ref(false)
const active = computed(() => !props.disabled && Boolean(props.text?.trim()))

watch(active, (ok) => {
  if (!ok) rawOpen.value = false
})

function onUpdateOpen(value: boolean) {
  rawOpen.value = active.value ? value : false
}
</script>

<template>
  <TooltipProvider
    :delay-duration="delay"
    :skip-delay-duration="200"
    :disable-closing-trigger="true"
  >
    <TooltipRoot
      :open="active ? rawOpen : false"
      :disabled="!active"
      @update:open="onUpdateOpen"
    >
      <TooltipTrigger as-child>
        <slot />
      </TooltipTrigger>
      <TooltipPortal v-if="active">
        <TooltipContent
          class="pearl-ui pearl-tooltip"
          :side="side"
          :align="align"
          :side-offset="sideOffset"
          :collision-padding="10"
        >
          <span>{{ text }}</span>
          <TooltipArrow class="pearl-tooltip-arrow" :width="9" :height="5" />
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>
