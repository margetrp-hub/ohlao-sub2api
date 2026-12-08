<script lang="ts">
const prefetchedPaths = new Set<string>()
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Layers3, ChevronDown, ChevronRight, UserRound, KeyRound, LogOut, X, BookOpen, Languages, ShieldCheck, CreditCard, Network, Gift, Globe } from '@lucide/vue'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose, DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import VersionBadge from '@/components/common/VersionBadge.vue'
import PearlBrandMark from '@/ui/pearl/components/brand/PearlBrandMark.vue'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import { pearlPalette } from '../appearance'
import { pearlNavigationGroups, activeWorkspaceItem, workspaceAudience, type WorkspaceNavItem, type PearlNavigationGroup } from '@/theme/workspace-navigation'
import { sanitizeSvg } from '@/utils/sanitize'
import { sanitizeUrl } from '@/utils/url'
const props = defineProps<{ items: WorkspaceNavItem[]; admin: boolean; homePath: string }>()
const emit = defineEmits<{ navigate: [path: string] }>()
const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const isCollapsed = computed(() => Boolean(app.sidebarCollapsed))
const tooltipSide = computed<'left' | 'right'>(() => (pearlPalette.value === 'wasteland-industrial' ? 'left' : 'right'))
const logoFailed = ref(false)
watch(() => app.siteLogo, () => { logoFailed.value = false })
const logo = computed(() => sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }))
const profile = computed(() => auth.user?.username || auth.user?.email || t('nav.profile'))
const profileOpen = ref(false)
watch(() => route.fullPath, () => {
  profileOpen.value = false
  app.setMobileOpen(false)
})
const hasKeysAccess = computed(() => props.items.some(item => item.path === '/keys'))
const activeItem = computed(() => activeWorkspaceItem(props.items, route.path, route.query.view))
const sections = computed(() => [
  ...(props.admin ? [{ id: 'admin', label: isZh.value ? '运营管理' : 'Operations', groups: pearlNavigationGroups(props.items.filter(i => workspaceAudience(i) === 'admin'), true, isZh.value) }] : []),
  { id: 'user', label: isZh.value ? '工作空间' : 'Workspace', groups: pearlNavigationGroups(props.items.filter(i => workspaceAudience(i) === 'user' && i.path !== '/profile'), false, isZh.value) }
])
const expandedGroups = ref<Record<string, boolean>>({})
const collapsedSections = ref<Record<string, boolean>>({})
const SECTION_COLLAPSE_STORAGE_KEY = 'pearl-nav-collapsed-sections'
try {
  const saved = localStorage.getItem(SECTION_COLLAPSE_STORAGE_KEY)
  if (saved) collapsedSections.value = JSON.parse(saved)
} catch { /* ignore storage errors */ }
const isSectionCollapsed = (sectionId: string) => props.admin && !isCollapsed.value && Boolean(collapsedSections.value[sectionId])
function toggleSection(sectionId: string) {
  if (!props.admin) return
  collapsedSections.value = { ...collapsedSections.value, [sectionId]: !collapsedSections.value[sectionId] }
  try { localStorage.setItem(SECTION_COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedSections.value)) } catch { /* ignore */ }
}
const navigationId = useId()
const groupKey = (section: string, group: PearlNavigationGroup) => `${section}:${group.id}`
const isGroupOpen = (section: string, group: PearlNavigationGroup) => !group.label || Boolean(expandedGroups.value[groupKey(section, group)])
function setGroupOpen(section: string, group: PearlNavigationGroup, open: boolean) { expandedGroups.value[groupKey(section, group)] = open }
function groupIcon(group: PearlNavigationGroup) {
  if (group.id === 'system-menu') return ShieldCheck
  if (group.id === 'resources-menu' || group.id === 'models-menu') return Network
  if (group.id === 'affiliate-menu' || group.id === 'activities-menu') return Gift
  if (group.id === 'workspace-tools-menu') return Layers3
  if (group.id === 'subsite-menu') return Globe
  return CreditCard
}
watch([activeItem, sections], ([active, currentSections]) => {
  if (!active) return
  for (const section of currentSections) {
    let sectionContainsActive = false
    for (const group of section.groups) {
      if (group.items.some(item => item.path === active.path)) {
        sectionContainsActive = true
        if (group.label) setGroupOpen(section.id, group, true)
      }
    }
    if (sectionContainsActive && collapsedSections.value[section.id]) {
      collapsedSections.value = { ...collapsedSections.value, [section.id]: false }
    }
  }
}, { immediate: true })
const docs = computed(() => sanitizeUrl(app.cachedPublicSettings?.doc_url || '') || '/docs')
const desktopNav = ref<HTMLElement | null>(null)
const mobileNav = ref<HTMLElement | null>(null)
function rememberScroll(event: Event) {
  const nav = event.currentTarget as HTMLElement
  if (nav.clientHeight > 0) app.sidebarScrollTop = nav.scrollTop
}
watch([desktopNav, mobileNav], async (navs, previous) => {
  await nextTick()
  navs.forEach((nav, index) => {
    if (nav && nav !== previous?.[index] && app.sidebarScrollTop > 0) nav.scrollTop = app.sidebarScrollTop
  })
}, { flush: 'post' })
let revealUntil = 0
let revealSequence = 0
let revealObservers: IntersectionObserver[] = []
function revealActiveLink() {
  revealObservers.forEach(observer => observer.disconnect())
  revealObservers = []
  for (const nav of [desktopNav.value, mobileNav.value]) {
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!nav || !link) continue
    // Observe the completed layout once per navigation. A synchronous geometry
    // read during shell mount forces the entire incoming page to lay out too.
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(([entry]) => {
        observer.disconnect()
        if (!entry?.rootBounds || entry.rootBounds.height === 0) return
        const bounds = entry.rootBounds, activeBounds = entry.boundingClientRect
        if (activeBounds.top < bounds.top + 8) nav.scrollTop += activeBounds.top - bounds.top - 8
        else if (activeBounds.bottom > bounds.bottom - 8) nav.scrollTop += activeBounds.bottom - bounds.bottom + 8
      }, { root: nav, threshold: 1 })
      revealObservers.push(observer)
      observer.observe(link)
      continue
    }
    if (nav.clientHeight === 0) continue
    const bounds = nav.getBoundingClientRect()
    const activeBounds = link.getBoundingClientRect()
    // Adjust this scroll owner only. scrollIntoView can also move the page.
    if (activeBounds.top < bounds.top + 8) nav.scrollTop += activeBounds.top - bounds.top - 8
    else if (activeBounds.bottom > bounds.bottom - 8) nav.scrollTop += activeBounds.bottom - bounds.bottom + 8
  }
}
watch([activeItem, () => app.mobileOpen, desktopNav, mobileNav], async () => {
  const sequence = ++revealSequence
  revealUntil = performance.now() + 400
  await nextTick()
  if (sequence === revealSequence) revealActiveLink()
}, { flush: 'post', immediate: true })
function afterNavigationExpansion() { if (performance.now() <= revealUntil) revealActiveLink() }
let adminWarmTimer: number | null = null
let adminWarmIdleId: number | null = null
function prefetchRoute(rawPath?: string) {
  if (!rawPath || !rawPath.startsWith('/') || rawPath === route.path) return
  const targetPath = rawPath.split('#')[0]
  if (prefetchedPaths.has(targetPath)) return
  const conn = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    : undefined
  if (conn?.saveData) return
  prefetchedPaths.add(targetPath)
  try {
    const resolved = router.resolve(targetPath)
    for (const record of resolved.matched) {
      const comp = record.components?.default
      if (typeof comp === 'function') {
        void Promise.resolve((comp as () => unknown)()).catch(() => {})
      }
    }
  } catch {
    // Ignore unresolved routes in isolated test environments.
  }
}
onMounted(() => {
  if (!props.admin) return
  const conn = typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    : undefined
  if (conn?.saveData) return
  const warmAdminRoutes = () => {
    for (const path of ['/admin/accounts', '/admin/users', '/admin/groups', '/admin/usage']) {
      prefetchRoute(path)
    }
  }
  adminWarmTimer = window.setTimeout(() => {
    adminWarmTimer = null
    if (typeof (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback === 'function') {
      adminWarmIdleId = (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(warmAdminRoutes, { timeout: 2500 })
    } else {
      warmAdminRoutes()
    }
  }, 1500)
})
onBeforeUnmount(() => {
  revealSequence++; revealObservers.forEach(observer => observer.disconnect())
  if (adminWarmTimer !== null) { window.clearTimeout(adminWarmTimer); adminWarmTimer = null }
  if (adminWarmIdleId !== null && typeof (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback === 'function') {
    (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(adminWarmIdleId)
    adminWarmIdleId = null
  }
})
function isExternalNavPath(path?: string): boolean {
  return Boolean(path && /^https?:\/\//i.test(path))
}
function navigate(path: string) { app.setMobileOpen(false); emit('navigate', path) }
async function logout() { await auth.logout(); await router.push('/login') }
</script>

<template>
  <aside class="pearl-sidebar" aria-label="主导航">
    <div class="pearl-sidebar-sticky">
    <div class="pearl-brand-area">
      <PearlTooltip :text="app.siteName" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
        <RouterLink class="pearl-brand" :to="homePath" :aria-label="app.siteName" @mouseenter="prefetchRoute(homePath)" @focus="prefetchRoute(homePath)" @click="navigate(homePath)"><img v-if="logo && !logoFailed" :src="logo" :alt="app.siteName" @error="logoFailed = true" /><span v-else class="pearl-brand-emblem"><PearlBrandMark /></span><span class="pearl-sidebar-label">{{ app.siteName }}</span></RouterLink>
      </PearlTooltip>
      <VersionBadge v-if="admin" :version="app.siteVersion" class="pearl-brand-version pearl-sidebar-label" />
    </div>
    <nav ref="desktopNav" class="pearl-nav-scroll" @scroll.passive="rememberScroll" @transitionend="afterNavigationExpansion">
      <section v-for="section in sections" :key="section.id" class="pearl-nav-section">
        <button
          v-if="admin && sections.length > 1"
          type="button"
          class="pearl-nav-caption pearl-sidebar-label flex w-full items-center justify-between text-left transition hover:text-[var(--text)]"
          :aria-expanded="!isSectionCollapsed(section.id)"
          @click="toggleSection(section.id)"
        >
          <span>{{ section.label }}</span>
          <ChevronDown :size="12" class="transition-transform duration-150" :class="isSectionCollapsed(section.id) ? '-rotate-90 opacity-60' : 'opacity-60'" />
        </button>
        <span v-else class="pearl-nav-caption pearl-sidebar-label">{{ section.label }}</span>
        <div v-show="!isSectionCollapsed(section.id)" v-for="group in section.groups" :key="group.id" class="pearl-nav-group" :data-group="groupKey(section.id, group)">
          <PearlTooltip v-if="group.label" :text="group.label" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
            <button type="button" class="pearl-nav-item pearl-nav-group-trigger" :aria-label="isCollapsed ? group.label : undefined" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :aria-expanded="isGroupOpen(section.id, group)" :aria-controls="`${navigationId}-desktop-${groupKey(section.id, group)}`" :data-active="group.items.some(item => item.path === activeItem?.path) || undefined" @click="setGroupOpen(section.id, group, !isGroupOpen(section.id, group))">
              <component :is="groupIcon(group)" class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ group.label }}</span><ChevronDown class="pearl-nav-group-chevron pearl-sidebar-label" :size="14" />
            </button>
          </PearlTooltip>
          <div :id="`${navigationId}-desktop-${groupKey(section.id, group)}`" :class="{ 'pearl-nav-children': group.label }" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :inert="!isGroupOpen(section.id, group) || undefined"><div class="pearl-nav-links" :hidden="!isGroupOpen(section.id, group)">
            <PearlTooltip v-for="item in group.items" :key="item.path" :text="item.label" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
              <a v-if="isExternalNavPath(item.path)" :href="item.path" target="_blank" rel="noopener noreferrer" class="pearl-nav-item" :aria-label="isCollapsed ? item.label : undefined" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" v-html="sanitizeSvg(item.iconSvg)" /><component :is="item.icon as Component" v-else-if="item.icon" class="pearl-nav-icon" /><Layers3 v-else class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ item.label }}</span>
              </a>
              <RouterLink v-else :to="item.path" class="pearl-nav-item" :aria-current="activeItem?.path === item.path ? 'page' : undefined" :aria-label="isCollapsed ? item.label : undefined" :data-tour="item.path === '/keys' ? 'sidebar-my-keys' : undefined" @mouseenter="prefetchRoute(item.path)" @focus="prefetchRoute(item.path)" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" v-html="sanitizeSvg(item.iconSvg)" /><component :is="item.icon as Component" v-else-if="item.icon" class="pearl-nav-icon" /><Layers3 v-else class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ item.label }}</span><ChevronRight v-if="activeItem?.path === item.path" class="pearl-nav-end pearl-sidebar-label" :size="13" />
              </RouterLink>
            </PearlTooltip>
          </div></div>
        </div>
      </section>
    </nav>
    <div class="pearl-sidebar-bottom">
      <PearlTooltip v-if="docs" :text="t('nav.docs')" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
        <a class="pearl-nav-item" :href="docs" :aria-label="isCollapsed ? t('nav.docs') : undefined" target="_blank" rel="noopener noreferrer"><BookOpen :size="17" /><span class="pearl-sidebar-label">{{ t('nav.docs') }}</span></a>
      </PearlTooltip>
      <DropdownMenuRoot v-model:open="profileOpen">
        <PearlTooltip :text="profile" :side="tooltipSide" :delay="0" :disabled="!isCollapsed || profileOpen">
          <DropdownMenuTrigger class="pearl-profile" :aria-label="`${profile}，个人菜单`"><span class="pearl-avatar"><UserRound :size="18" /></span><span class="pearl-sidebar-label"><strong>{{ profile }}</strong><small>{{ t('nav.profile') }}</small></span><ChevronDown class="pearl-sidebar-label" :size="14" /></DropdownMenuTrigger>
        </PearlTooltip>
        <DropdownMenuPortal>
          <DropdownMenuContent class="pearl-ui pearl-popover pearl-profile-menu" side="top" align="start" :side-offset="10" :collision-padding="12">
            <div class="pearl-profile-identity">{{ auth.user?.email }}</div>
            <DropdownMenuItem class="pearl-menu-item" @select="router.push('/profile')"><UserRound :size="16" />{{ t('nav.profile') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="hasKeysAccess" class="pearl-menu-item" @select="router.push('/keys')"><KeyRound :size="16" />{{ t('nav.apiKeys') }}</DropdownMenuItem>
            <div class="pearl-profile-locale"><Languages :size="16" /><span class="pearl-profile-locale-label">{{ isZh ? '语言' : 'Language' }}</span><LocaleSwitcher inline /></div>
            <DropdownMenuSeparator class="pearl-profile-separator" />
            <DropdownMenuItem class="pearl-menu-item pearl-profile-logout" @select="logout"><LogOut :size="16" />{{ t('nav.logout') }}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
    </div>
  </aside>
  <DialogRoot :open="app.mobileOpen" @update:open="app.setMobileOpen"><DialogPortal><DialogOverlay class="pearl-mobile-overlay" /><DialogContent id="pearl-mobile-navigation" class="pearl-ui pearl-mobile-navigation" :aria-describedby="undefined"><div class="pearl-mobile-title"><DialogTitle>{{ app.siteName }}</DialogTitle><DialogClose class="pearl-icon-button" aria-label="关闭导航"><X :size="18" /></DialogClose></div>
    <nav ref="mobileNav" class="pearl-nav-scroll" @scroll.passive="rememberScroll" @transitionend="afterNavigationExpansion">
      <section v-for="section in sections" :key="section.id" class="pearl-nav-section">
        <span class="pearl-nav-caption">{{ section.label }}</span>
        <div v-for="group in section.groups" :key="group.id" class="pearl-nav-group" :data-group="groupKey(section.id, group)">
          <button v-if="group.label" type="button" class="pearl-nav-item pearl-nav-group-trigger" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :aria-expanded="isGroupOpen(section.id, group)" :aria-controls="`${navigationId}-mobile-${groupKey(section.id, group)}`" :data-active="group.items.some(item => item.path === activeItem?.path) || undefined" @click="setGroupOpen(section.id, group, !isGroupOpen(section.id, group))">
            <component :is="groupIcon(group)" class="pearl-nav-icon" /><span>{{ group.label }}</span><ChevronDown class="pearl-nav-group-chevron" :size="14" />
          </button>
          <div :id="`${navigationId}-mobile-${groupKey(section.id, group)}`" :class="{ 'pearl-nav-children': group.label }" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :inert="!isGroupOpen(section.id, group) || undefined"><div class="pearl-nav-links" :hidden="!isGroupOpen(section.id, group)">
            <template v-for="item in group.items" :key="item.path">
              <a v-if="isExternalNavPath(item.path)" :href="item.path" target="_blank" rel="noopener noreferrer" class="pearl-nav-item" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" v-html="sanitizeSvg(item.iconSvg)" /><component :is="item.icon as Component" v-else-if="item.icon" class="pearl-nav-icon" /><Layers3 v-else class="pearl-nav-icon" /><span>{{ item.label }}</span>
              </a>
              <RouterLink v-else :to="item.path" class="pearl-nav-item" :aria-current="activeItem?.path === item.path ? 'page' : undefined" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" v-html="sanitizeSvg(item.iconSvg)" /><component :is="item.icon as Component" v-else-if="item.icon" class="pearl-nav-icon" /><Layers3 v-else class="pearl-nav-icon" /><span>{{ item.label }}</span>
              </RouterLink>
            </template>
          </div></div>
        </div>
      </section>
    </nav>
    <div class="pearl-mobile-profile"><RouterLink to="/profile" class="pearl-nav-item" @click="navigate('/profile')"><UserRound :size="18" /><span>{{ profile }}</span></RouterLink><button class="pearl-icon-button" aria-label="退出登录" @click="logout"><LogOut :size="18" /></button></div>
  </DialogContent></DialogPortal></DialogRoot>
</template>

<style>
.pearl-nav-group-trigger[data-active='true']{color:var(--accent)}
.pearl-nav-group-chevron{margin-left:auto;transition:transform .28s cubic-bezier(.22,1,.36,1)}
.pearl-nav-group-trigger[data-state='open'] .pearl-nav-group-chevron{transform:rotate(180deg)}
.pearl-nav-children{display:grid;grid-template-rows:0fr;margin-left:18px;padding-left:8px;border-left:1px solid var(--border);transition:grid-template-rows .32s cubic-bezier(.22,1,.36,1),opacity .3s ease;opacity:0}
html[data-ui-theme='pearl'] .pearl-nav-children{transition-property:grid-template-rows,opacity!important}
.pearl-nav-links{min-height:0;overflow:hidden}
.pearl-nav-children[data-state='open']{grid-template-rows:1fr;opacity:1}
.pearl-nav-children .pearl-nav-item{font-size:12px;min-height:36px;padding-inline:9px}
.pearl-nav-children .pearl-nav-icon{width:16px;height:16px}
.pearl-nav-collapsed .pearl-nav-children{margin-left:0;padding-left:0;border-left:0}
.pearl-nav-collapsed .pearl-nav-children .pearl-nav-icon{width:18px;height:18px}
.pearl-nav-collapsed .pearl-sidebar .pearl-nav-item:hover:not([aria-current='page']){transform:none}
.pearl-nav-collapsed .pearl-sidebar .pearl-profile{border-radius:10px}
.pearl-sidebar .pearl-nav-item{transition:background-color .26s ease,color .26s ease,transform .28s cubic-bezier(.22,1,.36,1)}
.pearl-sidebar .pearl-nav-item:hover:not([aria-current='page']){transform:translateX(2px)}
.pearl-sidebar .pearl-nav-item .pearl-nav-icon{transition:transform .28s cubic-bezier(.22,1,.36,1),color .26s ease}
.pearl-sidebar .pearl-nav-item:hover .pearl-nav-icon{transform:scale(1.07)}
@media(prefers-reduced-motion:reduce){.pearl-nav-children,.pearl-nav-group-chevron,.pearl-sidebar .pearl-nav-item,.pearl-sidebar .pearl-nav-item .pearl-nav-icon{transition-duration:0s}.pearl-sidebar .pearl-nav-item:hover:not([aria-current='page']),.pearl-sidebar .pearl-nav-item:hover .pearl-nav-icon{transform:none}}
/* The profile content is teleported to body, outside the sidebar scope. */
.pearl-sidebar .pearl-profile{color:var(--text);border-radius:0 0 8px 8px;transition:background-color .26s ease,color .26s ease}
.pearl-sidebar .pearl-profile:hover,.pearl-sidebar .pearl-profile[data-state='open']{background:var(--surface);color:var(--text)}
.pearl-profile-menu.pearl-popover{width:238px;max-width:calc(100vw - 24px);background:var(--surface);color:var(--text);border-color:var(--border);box-shadow:inset 0 1px 0 var(--glass-highlight),0 14px 36px color-mix(in srgb,var(--text) 14%,transparent)}
.pearl-profile-menu .pearl-profile-identity{margin:0 1px 5px;padding:9px 8px 12px;color:var(--muted);border-color:var(--border)}
.pearl-profile-menu .pearl-menu-item{min-height:38px;color:var(--text)}
.pearl-profile-menu .pearl-menu-item>svg,.pearl-profile-menu .pearl-profile-locale>svg{color:var(--muted)}
.pearl-profile-menu .pearl-menu-item[data-highlighted]{background:var(--accent-soft);color:var(--accent)}
.pearl-profile-menu .pearl-menu-item[data-highlighted]>svg{color:currentColor}
.pearl-profile-menu .pearl-profile-locale{display:flex;align-items:center;gap:9px;min-height:38px;padding:4px 9px;color:var(--text)}
.pearl-profile-menu .pearl-profile-locale-label{font-size:12.5px;color:var(--text);margin-right:auto}
.pearl-profile-menu .pearl-profile-separator{height:1px;margin:6px 1px;background:var(--border)}
.pearl-profile-menu .pearl-profile-logout[data-highlighted]{color:var(--danger);background:color-mix(in srgb,var(--danger) 12%,var(--surface))}
</style>
