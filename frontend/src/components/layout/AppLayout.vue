<script setup lang="ts">
import { inject, ref } from 'vue'
import PearlWorkspaceShell from './PearlWorkspaceShell.vue'
import { workspaceShellKey } from './workspaceShell'

// Upstream pages keep their layout entry point. The route outlet owns the shared
// shell so page replacement cannot reset navigation, header state or focus.
const parent = inject(workspaceShellKey, null)
const shell = ref<InstanceType<typeof PearlWorkspaceShell>>()
defineExpose({ replayTour: () => (parent ?? shell.value)?.replayTour() })
</script>

<template>
  <slot v-if="parent" />
  <PearlWorkspaceShell v-else ref="shell"><slot /></PearlWorkspaceShell>
</template>
