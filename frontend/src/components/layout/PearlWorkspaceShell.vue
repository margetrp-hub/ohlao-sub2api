<template>
  <div ref="shellRef" class="pearl-shell" :class="{ 'pearl-nav-collapsed': appStore.sidebarCollapsed, 'pearl-shell-fullscreen': fullscreen }" :data-pearl-surface="surfaceMode" data-ui-theme="pearl">
    <a href="#main-content" class="pearl-skip-link">{{ appStore.siteName ? `跳至 ${appStore.siteName} 正文` : '跳至主内容' }}</a>
    <AppSidebar @open-command="openCommandPalette" />
    <div ref="contentRef" class="pearl-content">
      <PearlHeader @open-command="openCommandPalette" />
      <PearlOfflineBanner />
      <main ref="mainRef" id="main-content" class="pearl-main" :data-workspace-page="route.name" :data-page-family="pageFamily"><div ref="subbarActionsEl" class="pearl-header-page-actions pearl-page-command-bar ui-page-command-bar" /><slot /></main>
    </div>
    <PearlCommandPalette v-if="commandPaletteMounted" v-model:open="commandOpen" />
    <PearlShortcutsModal v-if="shortcutsMounted" v-model:open="shortcutsOpen" />
    <Transition name="pearl-chord">
      <div v-if="pendingChord" class="pearl-chord-pill" role="status" aria-live="polite">
        <kbd>{{ pendingChord.toUpperCase() }}</kbd>
        <span>D 工作台 · K 密钥 · U 用量 · M 广场 · P 充值 · O 订单</span>
      </div>
    </Transition>
    <div
      v-if="showMobileBottomNav"
      class="pearl-mobile-dock"
      @click="handleMobileDockClick"
    >
      <div class="ui-bottom-nav-scrim" aria-hidden="true" />
      <UiBottomNav
        :model-value="mobileNavActiveId"
        :items="mobileNavItems"
        :variant="mobileNavVariant"
        label="移动端快捷导航"
        @update:model-value="handleMobileNavSelect"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
import '@/styles/onboarding.css'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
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
import { UiBottomNav, type BottomNavItem, type BottomNavVariant } from '@ai-design-system/ui/primitives'
import { pearlDesign, pearlPalette } from '@/ui/pearl/appearance'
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
const subbarActionsEl = ref<HTMLElement | null>(null)
const scrollPauseCleanups: Array<() => void> = []
let contentResizeObserver: ResizeObserver | null = null
const commandPaletteMounted = ref(false)
const commandOpen = ref(false)
const shortcutsMounted = ref(false)
const shortcutsOpen = ref(false)
const fullscreen = computed(() => route.name === 'AdminOps' && ['1', 'true'].includes(String(route.query.fullscreen)))
const surfaceMode = computed(() =>
  route.name === 'Game' ? 'game' : route.name === 'CreativeStudio' ? 'studio' : undefined
)
const authStore = useAuthStore()
const MOBILE_NAV_MORE_ID = '__more__'
const ADMIN_MOBILE_NAV_ITEMS: ReadonlyArray<BottomNavItem> = [
  { id: '/admin/dashboard', label: '仪表盘', icon: 'grid' },
  { id: '/admin/ops', label: '运维', icon: 'activity' },
  { id: '/admin/accounts', label: '账号', icon: 'layers' },
  { id: '/admin/users', label: '用户', icon: 'users' },
  { id: MOBILE_NAV_MORE_ID, label: '更多', icon: 'settings' },
]
const USER_MOBILE_NAV_ITEMS: ReadonlyArray<BottomNavItem> = [
  { id: '/dashboard', label: '工作台', icon: 'home' },
  { id: '/keys', label: '密钥', icon: 'key' },
  { id: '/usage', label: '用量', icon: 'chart' },
  { id: '/model-plaza', label: '广场', icon: 'sparkles' },
  { id: MOBILE_NAV_MORE_ID, label: '更多', icon: 'grid' },
]
const showMobileBottomNav = computed(() => !fullscreen.value && surfaceMode.value !== 'game')
const mobileNavItems = computed<ReadonlyArray<BottomNavItem>>(() =>
  authStore.isAdmin ? ADMIN_MOBILE_NAV_ITEMS : USER_MOBILE_NAV_ITEMS
)
const mobileNavVariant = computed<BottomNavVariant>(() => {
  const palette = String(pearlPalette.value || '')
  switch (palette) {
    case 'liquid-glass':
    case 'ios':
    case 'glacier':
      return 'frosted-lens'
    case 'black-gold':
      return 'spotlight'
    case 'obsidian':
    case 'obsidian-aurora':
      return 'notch-island'
    case 'vermilion':
    case 'warm-paper':
    case 'soft-gallery':
    case 'mineral':
    case 'iris':
      return pearlDesign.value === 'base' ? 'elastic-line' : 'drawer-bookmark'
    case 'bento':
    case 'bento-soft':
    case 'google':
    case 'jade':
    case 'dream-pink':
    case 'powder-blue':
      return 'expand-pill'
    default:
      return 'elastic-line'
  }
})
const mobileNavActiveId = computed<string>(() => {
  if (appStore.mobileOpen) return MOBILE_NAV_MORE_ID
  const path = route.path
  const matched = mobileNavItems.value.find(
    (item) => item.id !== MOBILE_NAV_MORE_ID && (path === item.id || path.startsWith(`${item.id}/`))
  )
  return matched?.id ?? MOBILE_NAV_MORE_ID
})
let mobileMoreHandled = false
function openMobileDrawer() {
  appStore.setMobileOpen?.(true)
}
function handleMobileNavSelect(nextId: string) {
  if (!nextId) return
  if (nextId === MOBILE_NAV_MORE_ID) {
    mobileMoreHandled = true
    queueMicrotask(() => {
      mobileMoreHandled = false
    })
    openMobileDrawer()
    return
  }
  if (nextId !== route.path) {
    void router.push(nextId)
  }
}
function handleMobileDockClick(event: MouseEvent) {
  if (mobileMoreHandled || mobileNavActiveId.value !== MOBILE_NAV_MORE_ID) return
  const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.ui-bottom-nav-item')
  if (button?.getAttribute('aria-current') === 'page') {
    openMobileDrawer()
  }
}
useUiTheme()
usePearlCraftEffects(shellRef)
const pageFamily = computed(() => pageFamilyFor(String(route.name || '')))
const { replayTour } = useOnboardingTour({ storageKey: authStore.isAdmin ? 'admin_guide' : 'user_guide', autoStart: true })
const workspaceHeaderController = createWorkspaceHeaderController()
provide(workspaceShellKey, { replayTour })
provide(workspaceHeaderKey, workspaceHeaderController)
watch(subbarActionsEl, (el) => {
  workspaceHeaderController.setSubbarTarget(el)
}, { immediate: true })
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
  if (contentRef.value) {
    const syncContentWidth = () => {
      const rectWidth = contentRef.value?.getBoundingClientRect().width ?? 0
      const fallbackWidth = typeof window !== 'undefined' ? window.innerWidth : 0
      workspaceHeaderController.setContentWidth(rectWidth > 0 ? rectWidth : fallbackWidth)
    }
    syncContentWidth()
    if (typeof ResizeObserver === 'function') {
      contentResizeObserver = new ResizeObserver((entries) => {
        const entryWidth = entries[0]?.contentRect?.width ?? 0
        if (entryWidth > 0) {
          workspaceHeaderController.setContentWidth(entryWidth)
        } else {
          syncContentWidth()
        }
      })
      contentResizeObserver.observe(contentRef.value)
    }
  }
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
  contentResizeObserver?.disconnect()
  contentResizeObserver = null
  workspaceHeaderController.setSubbarTarget(null)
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
.pearl-mobile-dock {
  display: none;
}
@media (max-width: 767px) {
  .pearl-mobile-dock {
    position: fixed;
    inset-inline: 0;
    bottom: 0;
    z-index: var(--ui-z-header, 60);
    display: flex;
    justify-content: center;
    padding: 22px 12px calc(10px + env(safe-area-inset-bottom, 0px));
    pointer-events: none;
    overflow: visible;
  }
  .pearl-mobile-dock > .ui-bottom-nav {
    position: relative;
    z-index: 1;
    width: min(100%, 440px);
    margin-top: 0;
    pointer-events: auto;
  }
  .pearl-shell:not(.pearl-shell-fullscreen):not([data-pearl-surface='game']) > .pearl-content > .pearl-main {
    padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px));
  }
  .pearl-chord-pill {
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  }
}
</style>
