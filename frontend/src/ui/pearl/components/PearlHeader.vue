<script setup lang="ts">
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { MoreHorizontal, PanelLeftOpen, PanelLeftClose, Search } from '@lucide/vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { useAdminSettingsStore } from '@/stores/adminSettings'
import { useAnnouncementStore } from '@/stores/announcements'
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

const emit = defineEmits<{ 'open-command': [] }>()
const app = useAppStore()
const auth = useAuthStore()
const adminSettings = useAdminSettingsStore()
const announcementStore = useAnnouncementStore()
const route = useRoute()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const isApplePlatform = typeof navigator !== 'undefined' && /(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent || '')
const cmdShortcutLabel = isApplePlatform ? '⌘K' : 'Ctrl+K'
const moreOpen = ref(false)
watch(() => route.fullPath, () => { moreOpen.value = false })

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
const isUndockedActions = computed(() => Boolean(workspaceHeader?.isUndockedBar.value))
const isCompactHeader = computed(() => Boolean(workspaceHeader?.isCompactHeader.value))
const hasPageActions = computed(() => Boolean(pageMeta.value?.hasActions))
const hasInlinePageActions = computed(() => hasPageActions.value && !isUndockedActions.value)
const unreadAnnouncements = computed(() => announcementStore.unreadCount ?? 0)

watch(isCompactHeader, (compact) => {
  if (!compact) moreOpen.value = false
})

function onMoreInteractOutside(event: Event) {
  const detail = (event as CustomEvent<{ originalEvent?: Event }>).detail
  const target = (detail?.originalEvent?.target ?? event.target) as HTMLElement | null
  if (
    target?.closest(
      '.pearl-popover, .pearl-weather-popover, .pearl-ann-popover, .pearl-appearance-popover, .ui-ap-panel, [data-reka-popper-content-wrapper]',
    )
  ) {
    event.preventDefault()
  }
}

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
  <header
    class="pearl-header"
    :class="{ 'has-page-actions': hasInlinePageActions, 'is-compact-header': isCompactHeader }"
  >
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
      <PearlWeatherBadge v-if="!isCompactHeader" :compact="hasInlinePageActions" />
    </div>
    <div ref="actionsEl" class="pearl-header-page-actions" />
    <div class="pearl-header-tools">
      <button
        type="button"
        class="pearl-header-cmd-capsule"
        data-testid="pearl-header-command-trigger"
        :aria-label="isZh ? `打开快捷命令面板 (${cmdShortcutLabel})` : `Open command palette (${cmdShortcutLabel})`"
        @click="emit('open-command')"
      >
        <Search :size="13" aria-hidden="true" />
        <span class="pearl-header-cmd-label">{{ isZh ? '快捷命令' : 'Commands' }}</span>
        <kbd>{{ cmdShortcutLabel }}</kbd>
      </button>
      <template v-if="!isCompactHeader">
        <PearlAnnouncementCenter v-if="auth.user" class="pearl-header-announcements" />
        <PearlAppearance class="pearl-header-appearance" />
      </template>
      <PearlAccountOverview v-if="auth.user" class="pearl-header-balance" />
      <PopoverRoot v-if="isCompactHeader" v-model:open="moreOpen">
        <PopoverTrigger
          type="button"
          class="pearl-icon-button pearl-header-more-trigger"
          data-testid="pearl-header-more-trigger"
          :aria-label="isZh ? '更多顶栏工具' : 'More header tools'"
          :title="isZh ? '更多工具' : 'More tools'"
        >
          <MoreHorizontal :size="17" aria-hidden="true" />
          <span v-if="unreadAnnouncements > 0" class="pearl-header-more-dot" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            class="pearl-ui pearl-popover pearl-header-more-popover"
            align="end"
            :side-offset="8"
            :collision-padding="12"
            :aria-label="isZh ? '系统状态与外观工具' : 'Status and appearance tools'"
            @interact-outside="onMoreInteractOutside"
          >
            <div class="pearl-header-more-row">
              <span class="pearl-header-more-label">{{ isZh ? '系统状态' : 'Status' }}</span>
              <PearlWeatherBadge compact />
            </div>
            <div v-if="auth.user" class="pearl-header-more-row">
              <span class="pearl-header-more-label">{{ isZh ? '公告通知' : 'Notices' }}</span>
              <PearlAnnouncementCenter class="pearl-header-announcements" />
            </div>
            <div class="pearl-header-more-row">
              <span class="pearl-header-more-label">{{ isZh ? '外观主题' : 'Appearance' }}</span>
              <PearlAppearance compact />
            </div>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    </div>
  </header>
</template>

<style scoped>
.pearl-header-cmd-capsule {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--ui-btn-border, var(--border));
  border-radius: var(--radius-control, 8px);
  background: var(--ui-btn-bg, var(--surface));
  box-shadow: var(--ui-btn-shadow, none);
  color: var(--muted);
  font-size: 12px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
}
.pearl-header-cmd-capsule:hover {
  border-color: var(--ui-btn-border-hover, color-mix(in srgb, var(--accent) 45%, var(--border)));
  color: var(--text);
  background: var(--ui-btn-bg-hover, var(--surface));
  box-shadow: var(--ui-btn-shadow-hover, var(--ui-btn-shadow, none));
}
.pearl-header-cmd-capsule:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.pearl-header-cmd-capsule kbd {
  display: inline-flex;
  align-items: center;
  padding: 2px 5px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--surface);
  color: var(--text);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  font-weight: 550;
}
.pearl-header-more-trigger {
  position: relative;
  width: 32px;
  height: 32px;
  border: 1px solid var(--ui-btn-border, var(--border));
  border-radius: var(--radius-control, 8px);
  background: var(--ui-btn-bg, var(--surface));
  box-shadow: var(--ui-btn-shadow, none);
  color: var(--muted);
}
.pearl-header-more-trigger:hover,
.pearl-header-more-trigger[data-state='open'] {
  color: var(--text);
  border-color: color-mix(in srgb, var(--accent) 40%, var(--border));
  background: var(--surface);
}
.pearl-header-more-dot {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--accent);
}
@container pearl-content (max-width: 860px) {
  .pearl-header-cmd-capsule { height: 32px; min-width: 32px; width: 32px; padding: 0; justify-content: center; }
  .pearl-header-cmd-capsule kbd, .pearl-header-cmd-label { display: none; }
}
@media (max-width: 900px) {
  .pearl-header-cmd-label,
  .pearl-header-cmd-capsule kbd {
    display: none;
  }
}
</style>
