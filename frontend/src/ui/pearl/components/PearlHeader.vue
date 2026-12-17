<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { PanelLeftOpen, PanelLeftClose } from '@lucide/vue'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { resolveRouteMetaKeys } from '@/router/title'
import { resolveSiteBillingMode } from '@/utils/siteBillingMode'
import { workspaceHeaderKey } from '../workspaceHeader'
import PearlAppearance from './PearlAppearance.vue'
import PearlAnnouncementCenter from './header/PearlAnnouncementCenter.vue'
import PearlAccountOverview from './header/PearlAccountOverview.vue'
import PearlWeatherBadge from './header/PearlWeatherBadge.vue'
import PearlTooltip from './primitives/PearlTooltip.vue'

const app = useAppStore()
const auth = useAuthStore()
const adminSettings = useAdminSettingsStore()
const route = useRoute()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

const workspaceHeader = inject(workspaceHeaderKey, null)
const actionsEl = ref<HTMLElement | null>(null)
watch(actionsEl, (el) => {
  workspaceHeader?.setActionsTarget(el)
}, { immediate: true })
onBeforeUnmount(() => {
  workspaceHeader?.setActionsTarget(null)
})

const pageMeta = computed(() => workspaceHeader?.pageMeta.value ?? null)
const isPageDocked = computed(() => Boolean(pageMeta.value))
const hasPageActions = computed(() => Boolean(pageMeta.value?.hasActions))

const routeTitle = computed(() => {
  if (route.name === 'CustomPage' && typeof route.params.id === 'string') {
    const customItems = [
      ...(app.cachedPublicSettings?.custom_menu_items ?? []),
      ...(auth.isAdmin ? adminSettings.customMenuItems : []),
    ]
    const matched = customItems.find(item => item.id === route.params.id)
    if (matched?.label?.trim()) return matched.label.trim()
  }
  const { titleKey } = resolveRouteMetaKeys(route, {
    billingMode: resolveSiteBillingMode(app.cachedPublicSettings),
  })
  if (titleKey) {
    const translated = t(titleKey)
    if (translated && translated !== titleKey) return translated
  }
  return typeof route.meta.title === 'string' ? route.meta.title : ''
})

const breadcrumbTitle = computed(() => {
  const explicit = pageMeta.value?.title?.trim()
  return explicit || routeTitle.value
})

const breadcrumbCount = computed<string | null>(() => {
  const raw = pageMeta.value?.count
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw.toLocaleString() : null
  return String(raw)
})
</script>

<template>
  <header class="pearl-header" :class="{ 'has-page-actions': hasPageActions }">
    <div class="pearl-header-context">
      <PearlTooltip :text="app.sidebarCollapsed ? (isZh ? '展开导航' : 'Expand sidebar') : (isZh ? '收起导航' : 'Collapse sidebar')" side="bottom">
        <button class="pearl-icon-button pearl-desktop-toggle" :aria-label="app.sidebarCollapsed ? (isZh ? '展开导航' : 'Expand sidebar') : (isZh ? '收起导航' : 'Collapse sidebar')" @click="app.toggleSidebar()">
          <PanelLeftOpen v-if="app.sidebarCollapsed" :size="18" />
          <PanelLeftClose v-else :size="18" />
        </button>
      </PearlTooltip>
      <button class="pearl-icon-button pearl-mobile-toggle" :aria-label="isZh ? '打开导航' : 'Open navigation'" aria-controls="pearl-mobile-navigation" :aria-expanded="app.mobileOpen" @click="app.setMobileOpen(true)">
        <PanelLeftOpen :size="19" />
      </button>
      <nav v-if="breadcrumbTitle" class="pearl-breadcrumb" :aria-label="isZh ? '当前位置' : 'Breadcrumb'">
        <component :is="isPageDocked ? 'h1' : 'span'" class="pearl-breadcrumb-title">{{ breadcrumbTitle }}</component>
        <span v-if="breadcrumbCount !== null" class="pearl-breadcrumb-count">{{ breadcrumbCount }}</span>
      </nav>
      <PearlWeatherBadge :compact="hasPageActions" />
    </div>
    <div ref="actionsEl" class="pearl-header-page-actions" />
    <div class="pearl-header-tools">
      <PearlAnnouncementCenter v-if="auth.user" class="pearl-header-announcements" />
      <PearlAppearance class="pearl-header-appearance" />
      <PearlAccountOverview v-if="auth.user" class="pearl-header-balance" />
    </div>
  </header>
</template>
