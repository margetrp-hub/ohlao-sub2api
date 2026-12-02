<template>
  <div ref="shellRef" class="pearl-shell" :class="{ 'pearl-nav-collapsed': appStore.sidebarCollapsed, 'pearl-shell-fullscreen': fullscreen }" data-ui-theme="pearl">
    <AppSidebar />
    <div class="pearl-content">
      <PearlHeader @open-command="openCommandPalette" />
      <main id="main-content" class="pearl-main" :data-workspace-page="route.name" :data-page-family="pageFamily"><slot /></main>
    </div>
    <PearlCommandPalette v-if="commandPaletteMounted" v-model:open="commandOpen" />
  </div>
</template>
<script setup lang="ts">
import '@/styles/onboarding.css'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingTour } from '@/composables/useOnboardingTour'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiTheme } from '@/theme/ui-theme-registry'
import { pageFamilyFor } from '@/theme/page-composition'
import AppSidebar from './AppSidebar.vue'
import PearlHeader from '@/ui/pearl/components/PearlHeader.vue'
import { installPearlSpotlight } from '@/ui/pearl/motion/spotlight'
import { workspaceShellKey } from './workspaceShell'
const PearlCommandPalette = defineAsyncComponent(() => import('@/ui/pearl/components/PearlCommandPalette.vue'))
const appStore = useAppStore()
const route = useRoute()
const shellRef = ref<HTMLElement | null>(null)
const commandPaletteMounted = ref(false)
const commandOpen = ref(false)
let stopSpotlight: (() => void) | null = null
const fullscreen = computed(() => route.name === 'AdminOps' && ['1', 'true'].includes(String(route.query.fullscreen)))
const authStore = useAuthStore()
useUiTheme()
const pageFamily = computed(() => pageFamilyFor(String(route.name || '')))
const { replayTour } = useOnboardingTour({ storageKey: authStore.isAdmin ? 'admin_guide' : 'user_guide', autoStart: true })
provide(workspaceShellKey, { replayTour })
const onboardingStore = useOnboardingStore()
function openCommandPalette() {
  commandPaletteMounted.value = true
  commandOpen.value = true
}
function onShellGlobalKeydown(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    if (!commandPaletteMounted.value) {
      commandPaletteMounted.value = true
      commandOpen.value = true
    }
  }
}
onMounted(() => {
  onboardingStore.setReplayCallback(replayTour)
  if (shellRef.value) stopSpotlight = installPearlSpotlight(shellRef.value)
  window.addEventListener('keydown', onShellGlobalKeydown)
})
onBeforeUnmount(() => {
  onboardingStore.setReplayCallback(null)
  stopSpotlight?.()
  stopSpotlight = null
  window.removeEventListener('keydown', onShellGlobalKeydown)
})
defineExpose({ replayTour })
</script>

<style>
.pearl-shell.pearl-shell-fullscreen { grid-template-columns: minmax(0, 1fr); }
.pearl-shell-fullscreen > .pearl-sidebar,
.pearl-shell-fullscreen > .pearl-content > .pearl-header { display: none; }
.pearl-shell-fullscreen > .pearl-content > .pearl-main { padding: 0; }
</style>
