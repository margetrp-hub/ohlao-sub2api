<script setup lang="ts">
import { useSlots } from 'vue'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import './account-pages.css'

const props = defineProps<{ title: string }>()
const slots = useSlots()
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: props.title,
  hasActions: Boolean(slots.actions),
}))
</script>
<template>
  <div class="pearl-account-page">
    <header v-show="!isDocked" class="pearl-account-page-heading">
      <h1 v-if="!isDocked">{{ title }}</h1>
      <div v-if="$slots.actions" class="pearl-account-page-actions">
        <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
          <slot name="actions" />
        </Teleport>
      </div>
    </header>
    <slot />
  </div>
</template>
