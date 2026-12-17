<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ChevronRight, PanelLeftOpen, PanelLeftClose, Search } from '@lucide/vue'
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

const emit = defineEmits<{ openCommand: [] }>()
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

const routeSection = computed(() => {
  const path = route.path || ''
  if (path.startsWith('/admin/channels/')) return isZh.value ? '渠道管理' : 'Channels'
  if (path.startsWith('/admin/orders') || ['/admin/redeem', '/admin/promo-codes'].includes(path)) {
    return isZh.value ? '支付管理' : 'Billing'
  }
  if (['/admin/risk-control', '/admin/prompt-audit', '/admin/audit-logs'].includes(path)) {
    return isZh.value ? '审计管理' : 'Audit'
  }
  if (path.startsWith('/admin/affiliates/')) return isZh.value ? '邀请返现' : 'Affiliates'
  if (path.startsWith('/admin/')) return isZh.value ? '运营管理' : 'Operations'
  if (path.startsWith('/subsite-admin/')) return isZh.value ? '分站工作台' : 'Subsite'
  if (path.startsWith('/affiliate')) return isZh.value ? '邀请返现' : 'Affiliates'
  return isZh.value ? '工作空间' : 'Workspace'
})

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

const breadcrumbSection = computed(() => {
  const explicit = pageMeta.value?.section?.trim()
  return explicit || routeSection.value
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
        <span v-if="breadcrumbSection" class="pearl-breadcrumb-section">{{ breadcrumbSection }}</span>
        <ChevronRight v-if="breadcrumbSection" :size="13" class="pearl-breadcrumb-sep" aria-hidden="true" />
        <component :is="isPageDocked ? 'h1' : 'span'" class="pearl-breadcrumb-title">{{ breadcrumbTitle }}</component>
        <span v-if="breadcrumbCount !== null" class="pearl-breadcrumb-count">{{ breadcrumbCount }}</span>
      </nav>
      <PearlWeatherBadge :compact="hasPageActions" />
    </div>
    <div ref="actionsEl" class="pearl-header-page-actions" />
    <div class="pearl-header-tools">
      <PearlTooltip v-if="auth.user" :text="isZh ? '快捷命令与页面跳转 (Ctrl+K)' : 'Quick command palette (Ctrl+K)'" side="bottom">
        <button type="button" class="pearl-cmd-trigger" :class="{ 'is-compact': hasPageActions }" :aria-label="isZh ? '快捷命令与页面跳转 (Ctrl+K)' : 'Quick command palette (Ctrl+K)'" @click="emit('openCommand')">
          <Search :size="13" aria-hidden="true" />
          <span v-if="!hasPageActions" class="pearl-cmd-label hidden xl:inline">{{ isZh ? '快捷跳转' : 'Jump to…' }}</span>
          <kbd class="hidden sm:inline">⌘K</kbd>
        </button>
      </PearlTooltip>
      <PearlAnnouncementCenter v-if="auth.user" class="pearl-header-announcements" />
      <PearlAccountOverview v-if="auth.user" />
    </div>
    <PearlAppearance class="pearl-header-appearance" />
  </header>
</template>
