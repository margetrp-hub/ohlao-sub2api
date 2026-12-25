<script setup lang="ts">
import { useRouter, useRoute } from 'vue-router'
import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ConfigProvider } from 'reka-ui'
import Toast from '@/components/common/Toast.vue'
import BackToTopButton from '@/components/common/BackToTopButton.vue'
import NavigationProgress from '@/ui/pearl/motion/PearlNavigationProgress.vue'
import PearlRouteOutlet from '@/components/layout/PearlRouteOutlet.vue'
import { useUserDashboardStore } from '@/stores/userDashboard'
import { installPearlPageMotion } from '@/ui/pearl/motion/pageMotion'
import { resolveRekaScrollBody } from '@/ui/pearl/rekaConfig'
import { resolveRouteDocumentTitle } from '@/router/title'
import { resolveUiThemeBrandName, useUiTheme } from '@/theme/ui-theme-registry'
import { observeScrollPause } from '@ai-design-system/effects'
import { pageFamilyFor } from '@/theme/page-composition'
import { useAppStore, useAuthStore, usePaymentStore, useSubscriptionStore, useAnnouncementStore, useAdminComplianceStore, useAdminSettingsStore } from '@/stores'
import { getSetupStatus } from '@/api/setup'
import { updateFavicon } from '@/utils/branding'
import { FeatureFlags, isFeatureFlagEnabled } from '@/utils/featureFlags'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { activePublicDocSeo, resolvePublicRouteSeo, syncDocumentSeoHead } from '@/utils/seoHead'
import { useAITroupePreferences } from '@/composables/useAITroupePreferences'

const AdminComplianceDialog = defineAsyncComponent(() => import('@/components/admin/AdminComplianceDialog.vue'))
const AnnouncementPopup = defineAsyncComponent(() => import('@/components/common/AnnouncementPopup.vue'))
const AITroupeMascotDock = defineAsyncComponent(() => import('@/components/common/AITroupeMascotDock.vue'))

const router = useRouter()
const pageMotion = installPearlPageMotion(router)
const rekaScrollBody = resolveRekaScrollBody()
const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
const paymentStore = usePaymentStore()
const subscriptionStore = useSubscriptionStore()
const announcementStore = useAnnouncementStore()
announcementStore.setModalHostAvailable(true)
const adminComplianceStore = useAdminComplianceStore()
const adminSettingsStore = useAdminSettingsStore()
const userDashboardStore = useUserDashboardStore()
const { locale } = useI18n()
const { activeThemeId } = useUiTheme()
const { mascotEnabled } = useAITroupePreferences()

// 全站主站挂载「AI 天团」看板娘；分站域名或用户主动关闭时严格零挂载、零加载。
const shouldMountAITroupe = computed(() => {
  if (!mascotEnabled.value) {
    return false
  }
  const injected =
    typeof window !== 'undefined'
      ? (window as unknown as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__
      : undefined
  if (appStore.isSubsite || appStore.cachedPublicSettings?.is_subsite || injected?.is_subsite) {
    return false
  }
  if (!appStore.publicSettingsLoaded && !injected) {
    return false
  }
  if (route.path === '/setup') {
    return false
  }
  return true
})
watch(() => route.name, name => {
  document.documentElement.dataset.pageFamily = pageFamilyFor(String(name || ''))
}, { immediate: true })

function updateDocumentTitle() {
  const customMenuItems = [
    ...(appStore.cachedPublicSettings?.custom_menu_items ?? []),
    ...(authStore.isAdmin ? adminSettingsStore.customMenuItems : []),
  ]
  const documentBrandName = resolveUiThemeBrandName(activeThemeId.value, appStore.siteName)
  const isSubsite = Boolean(appStore.isSubsite || appStore.cachedPublicSettings?.is_subsite)
  const publicSeo = resolvePublicRouteSeo(route, documentBrandName, isSubsite)
  document.title =
    publicSeo.robots === 'index, follow' && publicSeo.title
      ? publicSeo.title
      : resolveRouteDocumentTitle(route, documentBrandName, customMenuItems, {
          billingMode: resolveSiteBillingMode(appStore.cachedPublicSettings),
        })
  syncDocumentSeoHead({
    ...publicSeo,
    title: document.title,
  })
}

// Watch for site settings changes and update favicon/title
watch(
  () => appStore.siteLogo,
  (newLogo) => {
    if (newLogo) {
      updateFavicon(newLogo)
    }
  },
  { immediate: true }
)

watch(
  [
    () => route.fullPath,
    () => route.meta.title,
    () => route.meta.titleKey,
    () => appStore.siteName,
    () => appStore.cachedPublicSettings?.custom_menu_items,
    () => appStore.cachedPublicSettings?.custom_menu_items?.length,
    () => appStore.cachedPublicSettings?.subscription_enabled,
    () => appStore.cachedPublicSettings?.payment_balance_disabled,
    () => authStore.isAdmin,
    () => adminSettingsStore.customMenuItems,
    () => adminSettingsStore.customMenuItems.length,
    () => locale.value,
    () => activeThemeId.value,
    () => activePublicDocSeo.value,
  ],
  updateDocumentTitle,
  { immediate: true }
)

// Watch for authentication state and manage subscription data + announcements
function onVisibilityChange() {
  if (document.visibilityState === 'visible' && authStore.isAuthenticated) {
    announcementStore.fetchAnnouncements()
  }
}

function onAdminComplianceRequired(event: Event) {
  const detail = (event as CustomEvent<Record<string, string>>).detail || {}
  adminComplianceStore.requireAcknowledgement(detail)
}

// 订阅功能开关（opt-out）。关闭后不再预加载/轮询订阅接口；开关在登录后才到达时补启动，反向则清空。
const subscriptionFeatureEnabled = computed(() => isFeatureFlagEnabled(FeatureFlags.subscription))

function startSubscriptionSync() {
  subscriptionStore.fetchActiveSubscriptions().catch((error) => {
    console.error('Failed to preload subscriptions:', error)
  })
  subscriptionStore.startPolling()
}

watch(subscriptionFeatureEnabled, (enabled) => {
  if (!authStore.isAuthenticated) return
  if (enabled) {
    startSubscriptionSync()
  } else {
    subscriptionStore.clear()
  }
})

const sessionIdentity = computed(() => authStore.isAuthenticated ? `${authStore.user?.id}:${authStore.user?.role}` : null)
let announcementLoginTimer: ReturnType<typeof setTimeout> | undefined
watch(
  sessionIdentity,
  (session, previous) => {
    clearTimeout(announcementLoginTimer)
    if (previous || !session) {
      userDashboardStore.reset()
      paymentStore.reset()
      subscriptionStore.clear()
      announcementStore.reset()
      adminComplianceStore.reset()
      adminSettingsStore.reset()
      appStore.sidebarScrollTop = 0
      appStore.setMobileOpen(false)
    }
    if (session) {
      if (authStore.isAdmin) {
        adminComplianceStore.fetchStatus().catch((error) => {
          console.error('Failed to fetch admin compliance status:', error)
        })
      }

      // User logged in: preload subscriptions and start polling (skipped when the
      // subscription feature is switched off; see the flag watcher below)
      if (subscriptionFeatureEnabled.value) {
        startSubscriptionSync()
      }

      // Announcements: new login vs page refresh restore
      if (previous === null) {
        // New login: delay 3s then force fetch
        announcementLoginTimer = setTimeout(() => {
          if (sessionIdentity.value === session) void announcementStore.fetchAnnouncements(true)
        }, 3000)
      } else {
        // Page refresh restore (oldValue was undefined)
        announcementStore.fetchAnnouncements()
      }

      // Register visibility change listener
      document.addEventListener('visibilitychange', onVisibilityChange)
    } else {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  },
  { immediate: true }
)

// Route change trigger (throttled by store)
const removeAnnouncementRouteHook = router.afterEach((to, from, failure) => {
  if (!failure && to.path !== from.path) {
    announcementStore.closeAnnouncement()
  }
  if (!failure && authStore.isAuthenticated) {
    announcementStore.fetchAnnouncements()
  }
})

let stopWindowScrollPause: (() => void) | null = null

onBeforeUnmount(() => {
  stopWindowScrollPause?.()
  stopWindowScrollPause = null
  announcementStore.setModalHostAvailable(false)
  subscriptionStore.stopPolling()
  pageMotion.dispose()
  clearTimeout(announcementLoginTimer)
  removeAnnouncementRouteHook()
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('admin-compliance-required', onAdminComplianceRequired)
})

onMounted(async () => {
  stopWindowScrollPause = observeScrollPause(window)
  void pageMotion.reveal()
  window.addEventListener('admin-compliance-required', onAdminComplianceRequired)

  // Check if setup is needed
  try {
    const status = await getSetupStatus()
    if (status.needs_setup && route.path !== '/setup') {
      router.replace('/setup')
      return
    }
  } catch {
    // If setup endpoint fails, assume normal mode and continue
  }

  // Load public settings into appStore (will be cached for other components)
  await appStore.fetchPublicSettings()

  // Re-resolve document title now that site settings are available
  updateDocumentTitle()
})
</script>

<template>
  <ConfigProvider :scroll-body="rekaScrollBody">
    <NavigationProgress />
    <PearlRouteOutlet />
    <Toast />
    <BackToTopButton />
    <AnnouncementPopup v-if="announcementStore.currentPopup || announcementStore.activeAnnouncement" />
    <AdminComplianceDialog v-if="adminComplianceStore.shouldShow" />
    <AITroupeMascotDock v-if="shouldMountAITroupe" />
  </ConfigProvider>
</template>
