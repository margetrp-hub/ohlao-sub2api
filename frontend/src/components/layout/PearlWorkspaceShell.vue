<template>
  <div ref="shellRef" class="pearl-shell" :class="{ 'pearl-nav-collapsed': appStore.sidebarCollapsed, 'pearl-shell-fullscreen': fullscreen }" :data-pearl-surface="surfaceMode" data-ui-theme="pearl">
    <a href="#main-content" class="pearl-skip-link">{{ appStore.siteName ? `跳至 ${appStore.siteName} 正文` : '跳至主内容' }}</a>
    <AppSidebar @open-command="openCommandPalette" />
    <div ref="contentRef" class="pearl-content">
      <PearlHeader @open-command="openCommandPalette" />
      <PearlOfflineBanner />
      <main ref="mainRef" id="main-content" class="pearl-main" :data-workspace-page="route.name" :data-page-family="pageFamily"><slot /></main>
    </div>
    <PearlCommandPalette v-if="commandPaletteMounted" v-model:open="commandOpen" />
    <PearlShortcutsModal v-if="shortcutsMounted" v-model:open="shortcutsOpen" />
    <Transition name="pearl-chord">
      <div v-if="pendingChord" class="pearl-chord-pill" role="status" aria-live="polite">
        <kbd>{{ pendingChord.toUpperCase() }}</kbd>
        <span>D 工作台 · K 密钥 · U 用量 · M 广场 · P 充值 · O 订单</span>
      </div>
    </Transition>
  </div>
</template>
<script setup lang="ts">
import '@/styles/onboarding.css'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingTour } from '@/composables/useOnboardingTour'
import { useGlobalShortcuts } from '@/composables/useGlobalShortcuts'
import { useOnboardingStore } from '@/stores/onboarding'
import { useUiTheme } from '@/theme/ui-theme-registry'
import { pageFamilyFor } from '@/theme/page-composition'
import AppSidebar from './AppSidebar.vue'
import PearlHeader from '@/ui/pearl/components/PearlHeader.vue'
import PearlOfflineBanner from '@/ui/pearl/components/feedback/PearlOfflineBanner.vue'
import { observeScrollPause } from '@ai-design-system/effects'
import { usePearlCraftEffects } from '@/ui/pearl/composables/usePearlCraftEffects'
import { createWorkspaceHeaderController, workspaceHeaderKey } from '@/ui/pearl/workspaceHeader'
import { workspaceShellKey } from './workspaceShell'
const PearlCommandPalette = defineAsyncComponent(() => import('@/ui/pearl/components/PearlCommandPalette.vue'))
const PearlShortcutsModal = defineAsyncComponent(() => import('@/ui/pearl/components/PearlShortcutsModal.vue'))
const appStore = useAppStore()
const route = useRoute()
const router = useRouter()
const shellRef = ref<HTMLElement | null>(null)
const contentRef = ref<HTMLElement | null>(null)
const mainRef = ref<HTMLElement | null>(null)
const scrollPauseCleanups: Array<() => void> = []
const commandPaletteMounted = ref(false)
const commandOpen = ref(false)
const shortcutsMounted = ref(false)
const shortcutsOpen = ref(false)
const fullscreen = computed(() => route.name === 'AdminOps' && ['1', 'true'].includes(String(route.query.fullscreen)))
const surfaceMode = computed(() =>
  route.name === 'Game' ? 'game' : route.name === 'CreativeStudio' ? 'studio' : undefined
)
const authStore = useAuthStore()
useUiTheme()
usePearlCraftEffects(shellRef)
const pageFamily = computed(() => pageFamilyFor(String(route.name || '')))
const { replayTour } = useOnboardingTour({ storageKey: authStore.isAdmin ? 'admin_guide' : 'user_guide', autoStart: true })
provide(workspaceShellKey, { replayTour })
provide(workspaceHeaderKey, createWorkspaceHeaderController())
const onboardingStore = useOnboardingStore()
function openCommandPalette() {
  commandPaletteMounted.value = true
  commandOpen.value = true
}
function toggleCommandPalette() {
  if (!commandPaletteMounted.value) {
    commandPaletteMounted.value = true
    commandOpen.value = true
    return
  }
  commandOpen.value = !commandOpen.value
}
function toggleShortcutsHelp() {
  if (!shortcutsMounted.value) {
    shortcutsMounted.value = true
    shortcutsOpen.value = true
    return
  }
  shortcutsOpen.value = !shortcutsOpen.value
}
const { pendingChord } = useGlobalShortcuts({
  router,
  isAdmin: () => authStore.isAdmin,
  onToggleCommandPalette: toggleCommandPalette,
  onToggleShortcutsHelp: toggleShortcutsHelp,
  onUndoLatest: () => appStore.undoLatestToast(),
})
onMounted(() => {
  onboardingStore.setReplayCallback(replayTour)
  const scrollTargets = [
    contentRef.value,
    mainRef.value,
    shellRef.value?.querySelector<HTMLElement>('.pearl-nav-scroll') ?? null,
  ]
  for (const target of scrollTargets) {
    if (target) {
      scrollPauseCleanups.push(observeScrollPause(target))
    }
  }
})
onBeforeUnmount(() => {
  for (const stop of scrollPauseCleanups.splice(0)) {
    stop()
  }
  onboardingStore.setReplayCallback(null)
})
defineExpose({ replayTour })
</script>

<style>
.pearl-shell.pearl-shell-fullscreen { grid-template-columns: minmax(0, 1fr); }
.pearl-shell-fullscreen > .pearl-sidebar,
.pearl-shell-fullscreen > .pearl-content > .pearl-header { display: none; }
.pearl-shell-fullscreen > .pearl-content > .pearl-main { padding: 0; }
.pearl-chord-pill {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 210;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border));
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  box-shadow: 0 12px 32px -12px rgba(15, 23, 42, 0.35);
}
.pearl-chord-pill kbd {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--on-accent, #fff);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 600;
}
.pearl-chord-enter-active,
.pearl-chord-leave-active { transition: opacity 140ms ease, transform 140ms ease; }
.pearl-chord-enter-from,
.pearl-chord-leave-to { opacity: 0; transform: translateY(6px); }
</style>
