<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { PanelLeftOpen, PanelLeftClose, ChevronRight, Search } from '@lucide/vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import PearlAppearance from './PearlAppearance.vue'
import PearlAnnouncementCenter from './header/PearlAnnouncementCenter.vue'
import PearlAccountOverview from './header/PearlAccountOverview.vue'
import PearlTooltip from './primitives/PearlTooltip.vue'
const emit = defineEmits<{ openCommand: [] }>()
const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const title = computed(() => route.meta.titleKey ? t(String(route.meta.titleKey)) : String(route.meta.title || ''))
const sectionLabel = computed(() => {
  if (route.path.startsWith('/admin/')) return isZh.value ? '运营管理' : 'Operations'
  return isZh.value ? '工作空间' : 'Workspace'
})
</script>

<template>
  <header class="pearl-header">
    <div class="pearl-header-context">
      <PearlTooltip :text="app.sidebarCollapsed ? (isZh ? '展开导航' : 'Expand sidebar') : (isZh ? '收起导航' : 'Collapse sidebar')" side="bottom">
        <button class="pearl-icon-button pearl-desktop-toggle" :aria-label="app.sidebarCollapsed ? (isZh ? '展开导航' : 'Expand sidebar') : (isZh ? '收起导航' : 'Collapse sidebar')" @click="app.toggleSidebar()"><PanelLeftOpen v-if="app.sidebarCollapsed" :size="18" /><PanelLeftClose v-else :size="18" /></button>
      </PearlTooltip>
      <button class="pearl-icon-button pearl-mobile-toggle" :aria-label="isZh ? '打开导航' : 'Open navigation'" aria-controls="pearl-mobile-navigation" :aria-expanded="app.mobileOpen" @click="app.setMobileOpen(true)"><PanelLeftOpen :size="19" /></button>
      <div class="pearl-breadcrumb"><span>{{ sectionLabel }}</span><ChevronRight :size="12" /><span>{{ title }}</span></div>
    </div>
    <div class="pearl-header-tools">
      <button v-if="auth.user" type="button" class="pearl-cmd-trigger" :aria-label="isZh ? '快捷命令与页面跳转 (Ctrl+K)' : 'Quick command palette (Ctrl+K)'" @click="emit('openCommand')">
        <Search :size="13" aria-hidden="true" />
        <span class="hidden sm:inline">{{ isZh ? '快捷跳转' : 'Jump to…' }}</span>
        <kbd class="hidden md:inline">⌘K</kbd>
      </button>
      <PearlAnnouncementCenter v-if="auth.user" class="pearl-header-announcements" />
      <PearlAccountOverview v-if="auth.user" />
    </div>
    <PearlAppearance class="pearl-header-appearance" />
  </header>
</template>
