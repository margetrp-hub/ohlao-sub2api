<script lang="ts">
const prefetchedPaths = new Set<string>()
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Award, ChevronDown, ChevronRight, Crown, Gem, Medal, Shield, Sparkles, UserRound, KeyRound, LogOut, X, Languages, Gift, Globe, Pin } from '@lucide/vue'
import { UiIcon, type UiIconName } from '@ai-design-system/ui/kinetic'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogClose, DropdownMenuRoot, DropdownMenuTrigger, DropdownMenuPortal, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { getMembership, type UserMembership } from '@/api/membership'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import VersionBadge from '@/components/common/VersionBadge.vue'
import PearlBrandMark from '@/ui/pearl/components/brand/PearlBrandMark.vue'
import PearlTooltip from '@/ui/pearl/components/primitives/PearlTooltip.vue'
import { AI_TROUPE_PERSONAS, type AITroupeMemberId } from '@/constants/aiTroupePersonas'
import { useAITroupePreferences } from '@/composables/useAITroupePreferences'
import { pearlPalette } from '../appearance'
import { pearlNavigationGroups, activeWorkspaceItem, workspaceAudience, resolveNavUiIcon, resolveNavIconMotion, type WorkspaceNavItem, type PearlNavigationGroup } from '@/theme/workspace-navigation'
import { sanitizeSvg } from '@/utils/sanitize'
import { sanitizeUrl } from '@/utils/url'
const props = defineProps<{ items: WorkspaceNavItem[]; admin: boolean; homePath: string }>()
const emit = defineEmits<{ navigate: [path: string]; openCommand: [] }>()
const app = useAppStore()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const isApplePlatform = typeof navigator !== 'undefined' && /(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent || '')
const cmdShortcutLabel = isApplePlatform ? '⌘K' : 'Ctrl+K'
const isCollapsed = computed(() => Boolean(app.sidebarCollapsed))
const tooltipSide = computed<'left' | 'right'>(() => (pearlPalette.value === 'wasteland-industrial' ? 'left' : 'right'))
const logoFailed = ref(false)
watch(() => app.siteLogo, () => { logoFailed.value = false })
const logo = computed(() => sanitizeUrl(app.siteLogo || '', { allowRelative: true, allowDataUrl: true }))
const profile = computed(() => auth.user?.username || auth.user?.email || t('nav.profile'))
const avatarFailed = ref(false)
watch(() => auth.user?.avatar_url, () => { avatarFailed.value = false })
const avatarUrl = computed(() => sanitizeUrl(auth.user?.avatar_url?.trim() || '', { allowRelative: true, allowDataUrl: true }))
const avatarInitial = computed(() => (profile.value.trim().charAt(0) || 'U').toUpperCase())
const profileOpen = ref(false)
watch(() => route.fullPath, () => {
  profileOpen.value = false
  app.setMobileOpen(false)
})
const hasKeysAccess = computed(() => props.items.some(item => item.path === '/keys'))
const { mascotEnabled, pinnedMemberId, setEnabled: setMascotEnabled, setPinnedMember } = useAITroupePreferences()
const canConfigureMascot = computed(() => {
  const injected = typeof window !== 'undefined'
    ? (window as unknown as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__
    : undefined
  return !((app as { isSubsite?: boolean }).isSubsite || app.cachedPublicSettings?.is_subsite || injected?.is_subsite)
})
function handlePinnedPersonaChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value as AITroupeMemberId | ''
  setPinnedMember(value)
}
const sections = computed(() => [
  ...(props.admin ? [{ id: 'admin', label: isZh.value ? '运营管理' : 'Operations', groups: pearlNavigationGroups(props.items.filter(i => workspaceAudience(i) === 'admin'), true, isZh.value) }] : []),
  { id: 'user', label: isZh.value ? '工作空间' : 'Workspace', groups: pearlNavigationGroups(props.items.filter(i => workspaceAudience(i) === 'user' && i.path !== '/profile'), false, isZh.value) }
])
const visibleNavItems = computed(() => sections.value.flatMap(section => section.groups.flatMap(group => group.items)))
const activeItem = computed(() => activeWorkspaceItem(visibleNavItems.value, route.path, route.query.view))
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
function groupUiIcon(group: PearlNavigationGroup): UiIconName | null {
  if (group.id === 'system-menu') return 'shield'
  if (group.id === 'resources-menu' || group.id === 'models-menu' || group.id === 'workspace-tools-menu') return 'layers'
  if (group.id === 'affiliate-menu' || group.id === 'activities-menu' || group.id === 'subsite-menu') return null
  return 'credit-card'
}
function groupFallbackIcon(group: PearlNavigationGroup) {
  if (group.id === 'subsite-menu') return Globe
  return Gift
}
function groupFallbackMotion(group: PearlNavigationGroup) {
  return group.id === 'subsite-menu' ? 'rise' : 'wiggle'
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
const docs = computed(() => {
  const raw = sanitizeUrl(app.cachedPublicSettings?.doc_url || '')
  if (!raw) return '/docs'
  if (/^https?:\/\/(?:www\.)?ohlao\.cfd\/docs\/?(?:[?#].*)?$/i.test(raw)) {
    return raw.replace(/^https?:\/\/(?:www\.)?ohlao\.cfd/i, '')
  }
  return raw
})

const membership = ref<UserMembership | null>(null)
let membershipAbort: AbortController | null = null
async function loadMembershipBadge(userId?: number) {
  membershipAbort?.abort()
  membershipAbort = null
  if (!userId || userId <= 0) {
    membership.value = null
    return
  }
  const ctrl = new AbortController()
  membershipAbort = ctrl
  try {
    const res = await getMembership(ctrl.signal)
    if (!ctrl.signal.aborted) membership.value = res
  } catch {
    // Graceful fallback to default tier badge when offline or in isolated tests
  }
}
watch(() => auth.user?.id, (uid) => { void loadMembershipBadge(uid) }, { immediate: true })

const TIER_ICONS = [Award, Medal, Shield, Crown, Gem, Sparkles] as const
const TIER_TONES = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'] as const
const memberBadge = computed(() => {
  const m = membership.value
  if (m?.tier) {
    const tier = m.tier
    const isDedicated = (m.tiers?.length ?? 0) === 1
    if (isDedicated) {
      if (tier.name.includes('站长')) {
        return {
          label: tier.name,
          code: 'PRO',
          tone: 'owner',
          icon: Crown,
        }
      }
      if (tier.name.includes('团队')) {
        return {
          label: tier.name,
          code: 'TEAM',
          tone: 'team',
          icon: Gem,
        }
      }
      return {
        label: isZh.value ? tier.name : 'Standard',
        code: 'STD',
        tone: 'v1',
        icon: UserRound,
      }
    }
    const idx = Math.max(0, Math.min(TIER_ICONS.length - 1, tier.level ?? 0))
    return {
      label: tier.name,
      code: `V${(tier.level ?? 0) + 1}`,
      tone: TIER_TONES[idx],
      icon: TIER_ICONS[idx],
    }
  }
  if (props.admin) {
    return {
      label: isZh.value ? '管理员' : 'Admin',
      code: 'ADMIN',
      tone: 'v5',
      icon: Crown,
    }
  }
  return {
    label: isZh.value ? '普通会员' : 'Member',
    code: 'V1',
    tone: 'v1',
    icon: Award,
  }
})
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
  membershipAbort?.abort()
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
    <div v-if="auth.user" class="pearl-sidebar-quick">
      <PearlTooltip :text="isZh ? `快捷命令与页面跳转 (${cmdShortcutLabel})` : `Quick command palette (${cmdShortcutLabel})`" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
        <button
          type="button"
          class="pearl-sidebar-cmd"
          :aria-label="isZh ? `快捷命令与页面跳转 (${cmdShortcutLabel})` : `Quick command palette (${cmdShortcutLabel})`"
          @click="emit('openCommand')"
        >
          <UiIcon name="search" :size="14" class="pearl-sidebar-cmd-icon" />
          <span class="pearl-sidebar-label pearl-sidebar-cmd-text">{{ isZh ? '快捷跳转' : 'Jump to…' }}</span>
          <kbd class="pearl-sidebar-label pearl-sidebar-cmd-kbd">{{ cmdShortcutLabel }}</kbd>
        </button>
      </PearlTooltip>
    </div>
    <nav ref="desktopNav" class="pearl-nav-scroll" @scroll.passive="rememberScroll" @transitionend="afterNavigationExpansion">
      <section v-for="section in sections" :key="section.id" class="pearl-nav-section">
        <button
          v-if="admin && sections.length > 1"
          type="button"
          class="pearl-nav-caption pearl-nav-caption-btn pearl-sidebar-label"
          :aria-expanded="!isSectionCollapsed(section.id)"
          @click="toggleSection(section.id)"
        >
          <span>{{ section.label }}</span>
          <ChevronDown :size="12" class="pearl-nav-section-chevron" :class="isSectionCollapsed(section.id) ? 'is-collapsed' : ''" />
        </button>
        <span v-else class="pearl-nav-caption pearl-sidebar-label">{{ section.label }}</span>
        <div v-show="!isSectionCollapsed(section.id)" v-for="group in section.groups" :key="group.id" class="pearl-nav-group" :data-group="groupKey(section.id, group)">
          <PearlTooltip v-if="group.label" :text="group.label" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
            <button type="button" class="pearl-nav-item pearl-nav-group-trigger" :aria-label="isCollapsed ? group.label : undefined" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :aria-expanded="isGroupOpen(section.id, group)" :aria-controls="`${navigationId}-desktop-${groupKey(section.id, group)}`" :data-active="group.items.some(item => item.path === activeItem?.path) || undefined" @click="setGroupOpen(section.id, group, !isGroupOpen(section.id, group))">
              <UiIcon v-if="groupUiIcon(group)" :name="groupUiIcon(group)!" :size="17" class="pearl-nav-icon" /><span v-else class="pearl-nav-icon" :data-motion="groupFallbackMotion(group)"><component :is="groupFallbackIcon(group)" /></span><span class="pearl-sidebar-label">{{ group.label }}</span><ChevronDown class="pearl-nav-group-chevron pearl-sidebar-label" :size="14" />
            </button>
          </PearlTooltip>
          <div :id="`${navigationId}-desktop-${groupKey(section.id, group)}`" :class="{ 'pearl-nav-children': group.label }" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :inert="!isGroupOpen(section.id, group) || undefined"><div class="pearl-nav-links" :hidden="!isGroupOpen(section.id, group)">
            <PearlTooltip v-for="item in group.items" :key="item.path" :text="item.label" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
              <a v-if="isExternalNavPath(item.path)" :href="item.path" target="_blank" rel="noopener noreferrer" class="pearl-nav-item" :aria-label="isCollapsed ? item.label : undefined" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)" v-html="sanitizeSvg(item.iconSvg)" /><UiIcon v-else-if="resolveNavUiIcon(item)" :name="resolveNavUiIcon(item)!" :size="17" class="pearl-nav-icon" /><span v-else-if="item.icon" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)"><component :is="item.icon as Component" /></span><UiIcon v-else name="layers" :size="17" class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ item.label }}</span>
              </a>
              <RouterLink v-else :to="item.path" class="pearl-nav-item" :aria-current="activeItem?.path === item.path ? 'page' : undefined" :aria-label="isCollapsed ? item.label : undefined" :data-tour="item.path === '/keys' ? 'sidebar-my-keys' : undefined" @mouseenter="prefetchRoute(item.path)" @focus="prefetchRoute(item.path)" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)" v-html="sanitizeSvg(item.iconSvg)" /><UiIcon v-else-if="resolveNavUiIcon(item)" :name="resolveNavUiIcon(item)!" :size="17" class="pearl-nav-icon" /><span v-else-if="item.icon" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)"><component :is="item.icon as Component" /></span><UiIcon v-else name="layers" :size="17" class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ item.label }}</span><ChevronRight v-if="activeItem?.path === item.path" class="pearl-nav-end pearl-sidebar-label" :size="13" />
              </RouterLink>
            </PearlTooltip>
          </div></div>
        </div>
      </section>
    </nav>
    <div class="pearl-sidebar-bottom">
      <PearlTooltip v-if="docs" :text="t('nav.docs')" :side="tooltipSide" :delay="0" :disabled="!isCollapsed">
        <a class="pearl-nav-item" :href="docs" :aria-label="isCollapsed ? t('nav.docs') : undefined" target="_blank" rel="noopener noreferrer"><UiIcon name="book" :size="17" class="pearl-nav-icon" /><span class="pearl-sidebar-label">{{ t('nav.docs') }}</span></a>
      </PearlTooltip>
      <DropdownMenuRoot v-model:open="profileOpen">
        <PearlTooltip :text="`${profile} · ${memberBadge.label}`" :side="tooltipSide" :delay="0" :disabled="!isCollapsed || profileOpen">
          <DropdownMenuTrigger class="pearl-profile" :aria-label="`${profile}，${memberBadge.label}，个人菜单`">
            <span class="pearl-avatar" :class="{ 'has-image': Boolean(avatarUrl && !avatarFailed) }">
              <img v-if="avatarUrl && !avatarFailed" :src="avatarUrl" :alt="profile" @error="avatarFailed = true" />
              <span v-else>{{ avatarInitial }}</span>
            </span>
            <span class="pearl-sidebar-label pearl-profile-meta">
              <strong>{{ profile }}</strong>
              <span class="pearl-member-pill" :data-tier="memberBadge.tone">
                <component :is="memberBadge.icon" :size="11" aria-hidden="true" />
                <span>{{ memberBadge.label }}</span>
                <em v-if="memberBadge.code">{{ memberBadge.code }}</em>
              </span>
            </span>
            <ChevronDown class="pearl-profile-chevron pearl-sidebar-label" :size="13" />
          </DropdownMenuTrigger>
        </PearlTooltip>
        <DropdownMenuPortal>
          <DropdownMenuContent class="pearl-ui pearl-popover pearl-profile-menu" side="top" align="start" :side-offset="10" :collision-padding="12">
            <div class="pearl-profile-identity">{{ auth.user?.email }}</div>
            <DropdownMenuItem class="pearl-menu-item" @select="router.push('/profile')"><UserRound :size="16" />{{ t('nav.profile') }}</DropdownMenuItem>
            <DropdownMenuItem v-if="hasKeysAccess" class="pearl-menu-item" @select="router.push('/keys')"><KeyRound :size="16" />{{ t('nav.apiKeys') }}</DropdownMenuItem>
            <div class="pearl-profile-locale"><Languages :size="16" /><span class="pearl-profile-locale-label">{{ isZh ? '语言' : 'Language' }}</span><LocaleSwitcher inline /></div>
            <template v-if="canConfigureMascot">
              <div class="pearl-profile-locale" data-testid="profile-mascot-toggle-row" @pointerdown.stop @click.stop>
                <Sparkles :size="16" />
                <span class="pearl-profile-locale-label">{{ isZh ? '看板娘' : 'Mascot' }}</span>
                <div class="pearl-mascot-segment" role="group" :aria-label="isZh ? '看板娘显示开关' : 'Mascot visibility'">
                  <button
                    type="button"
                    data-testid="mascot-enable-btn"
                    :aria-pressed="mascotEnabled"
                    class="pearl-mascot-chip"
                    :class="{ 'is-active': mascotEnabled }"
                    @click.stop="setMascotEnabled(true)"
                  >
                    {{ isZh ? '显示' : 'On' }}
                  </button>
                  <button
                    type="button"
                    data-testid="mascot-disable-btn"
                    :aria-pressed="!mascotEnabled"
                    class="pearl-mascot-chip"
                    :class="{ 'is-active': !mascotEnabled }"
                    @click.stop="setMascotEnabled(false)"
                  >
                    {{ isZh ? '关闭' : 'Off' }}
                  </button>
                </div>
              </div>
              <div
                v-if="mascotEnabled"
                class="pearl-profile-locale"
                data-testid="profile-mascot-pin-row"
                @pointerdown.stop
                @click.stop
                @keydown.stop
              >
                <Pin :size="16" />
                <span class="pearl-profile-locale-label">{{ isZh ? '固定角色' : 'Pin Role' }}</span>
                <select
                  :value="pinnedMemberId"
                  data-testid="mascot-pinned-select"
                  class="pearl-mascot-select"
                  :aria-label="isZh ? '固定看板娘角色' : 'Pin mascot character'"
                  @change="handlePinnedPersonaChange"
                >
                  <option value="">{{ isZh ? '不固定' : 'Auto' }}</option>
                  <option v-for="member in AI_TROUPE_PERSONAS" :key="member.id" :value="member.id">
                    {{ member.name }}
                  </option>
                </select>
              </div>
            </template>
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
            <UiIcon v-if="groupUiIcon(group)" :name="groupUiIcon(group)!" :size="17" class="pearl-nav-icon" /><span v-else class="pearl-nav-icon" :data-motion="groupFallbackMotion(group)"><component :is="groupFallbackIcon(group)" /></span><span>{{ group.label }}</span><ChevronDown class="pearl-nav-group-chevron" :size="14" />
          </button>
          <div :id="`${navigationId}-mobile-${groupKey(section.id, group)}`" :class="{ 'pearl-nav-children': group.label }" :data-state="isGroupOpen(section.id, group) ? 'open' : 'closed'" :inert="!isGroupOpen(section.id, group) || undefined"><div class="pearl-nav-links" :hidden="!isGroupOpen(section.id, group)">
            <template v-for="item in group.items" :key="item.path">
              <a v-if="isExternalNavPath(item.path)" :href="item.path" target="_blank" rel="noopener noreferrer" class="pearl-nav-item" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)" v-html="sanitizeSvg(item.iconSvg)" /><UiIcon v-else-if="resolveNavUiIcon(item)" :name="resolveNavUiIcon(item)!" :size="17" class="pearl-nav-icon" /><span v-else-if="item.icon" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)"><component :is="item.icon as Component" /></span><UiIcon v-else name="layers" :size="17" class="pearl-nav-icon" /><span>{{ item.label }}</span>
              </a>
              <RouterLink v-else :to="item.path" class="pearl-nav-item" :aria-current="activeItem?.path === item.path ? 'page' : undefined" @click="navigate(item.path)">
                <span v-if="item.iconSvg" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)" v-html="sanitizeSvg(item.iconSvg)" /><UiIcon v-else-if="resolveNavUiIcon(item)" :name="resolveNavUiIcon(item)!" :size="17" class="pearl-nav-icon" /><span v-else-if="item.icon" class="pearl-nav-icon" :data-motion="resolveNavIconMotion(item)"><component :is="item.icon as Component" /></span><UiIcon v-else name="layers" :size="17" class="pearl-nav-icon" /><span>{{ item.label }}</span>
              </RouterLink>
            </template>
          </div></div>
        </div>
      </section>
    </nav>
    <div class="pearl-mobile-profile"><RouterLink to="/profile" class="pearl-nav-item" @click="navigate('/profile')"><span class="pearl-avatar pearl-avatar-sm" :class="{ 'has-image': Boolean(avatarUrl && !avatarFailed) }"><img v-if="avatarUrl && !avatarFailed" :src="avatarUrl" :alt="profile" @error="avatarFailed = true" /><span v-else>{{ avatarInitial }}</span></span><span class="truncate">{{ profile }}</span><span class="shrink-0 text-xs">{{ t('nav.profile') }}</span></RouterLink><button class="pearl-icon-button" aria-label="退出登录" @click="logout"><LogOut :size="18" /></button></div>
  </DialogContent></DialogPortal></DialogRoot>
</template>

<style>
.pearl-nav-caption-btn{cursor:pointer;background:transparent;border:0;text-align:left;transition:color .2s ease,background-color .2s ease}
.pearl-nav-caption-btn:hover{color:var(--text);background:color-mix(in srgb,var(--surface) 64%,transparent)}
.pearl-nav-section-chevron{flex:none;color:color-mix(in srgb,currentColor 68%,transparent);transition:transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1)),color .2s ease}
.pearl-nav-caption-btn:hover .pearl-nav-section-chevron{color:currentColor}
.pearl-nav-section-chevron.is-collapsed{transform:rotate(-90deg)}
.pearl-nav-group-trigger[data-active='true']{color:var(--accent);font-weight:560}
.pearl-nav-group-chevron{margin-left:auto;color:color-mix(in srgb,currentColor 68%,transparent);transition:transform .26s var(--craft-spring,cubic-bezier(.22,1.24,.36,1)),color .2s ease}
.pearl-nav-group-trigger:hover .pearl-nav-group-chevron,.pearl-nav-group-trigger[data-state='open'] .pearl-nav-group-chevron{color:currentColor}
.pearl-nav-group-trigger[data-state='open'] .pearl-nav-group-chevron{transform:rotate(180deg)}
.pearl-nav-children{display:grid;grid-template-rows:0fr;margin:2px 0 4px 17px;padding-left:10px;border-left:1.5px solid color-mix(in srgb,var(--border) 82%,transparent);transition:grid-template-rows .26s var(--craft-spring-soft,cubic-bezier(.22,1.12,.36,1)),opacity .22s ease;opacity:0}
html[data-ui-theme='pearl'] .pearl-nav-children{transition-property:grid-template-rows,opacity!important}
.pearl-nav-links{min-height:0;display:flex;flex-direction:column;gap:2px}
.pearl-nav-children > .pearl-nav-links{overflow:hidden;padding:2px 4px;margin:-2px -4px}
.pearl-nav-children[data-state='open']{grid-template-rows:1fr;opacity:1}
.pearl-nav-children .pearl-nav-item{font-size:12.5px;min-height:33px;padding:5px 10px;border-radius:8px}
.pearl-nav-children .pearl-nav-icon,.pearl-nav-children .pearl-nav-icon svg{width:15px;height:15px}
.pearl-nav-collapsed .pearl-nav-children{margin:0;padding-left:0;border-left:0}
.pearl-nav-collapsed .pearl-nav-children .pearl-nav-icon,.pearl-nav-collapsed .pearl-nav-children .pearl-nav-icon svg{width:18px;height:18px}
.pearl-nav-item .pearl-nav-icon{display:inline-grid;place-items:center}
.pearl-nav-item .ui-icon svg{stroke-width:1.72}
.pearl-nav-collapsed .pearl-sidebar .pearl-nav-item[aria-current='page']::after{display:none}
.pearl-nav-collapsed .pearl-sidebar .pearl-profile{border-radius:10px}
.pearl-sidebar .pearl-nav-item{transition:background-color .18s ease,border-color .18s ease,color .18s ease,box-shadow .18s ease,transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.pearl-sidebar .pearl-nav-item:active{transform:scale(.975);transition-duration:75ms}
.pearl-sidebar .pearl-nav-item .pearl-nav-icon{opacity:.82;transition:transform .24s var(--craft-spring,cubic-bezier(.22,1.24,.36,1)),color .2s ease,opacity .2s ease}
.pearl-sidebar .pearl-nav-item:hover .pearl-nav-icon,.pearl-sidebar .pearl-nav-item[aria-current='page'] .pearl-nav-icon{opacity:1}
@media(prefers-reduced-motion:reduce){.pearl-nav-children,.pearl-nav-group-chevron,.pearl-nav-section-chevron,.pearl-sidebar .pearl-nav-item,.pearl-sidebar .pearl-nav-item .pearl-nav-icon{transition-duration:0s}}
/* The profile content is teleported to body, outside the sidebar scope. */
.pearl-sidebar .pearl-profile{color:var(--text);transition:background-color .2s ease,border-color .2s ease,color .2s ease,box-shadow .2s ease}
.pearl-sidebar .pearl-profile:hover,.pearl-sidebar .pearl-profile[data-state='open']{background:var(--surface);border-color:color-mix(in srgb,var(--accent) 26%,var(--border));color:var(--text)}
.pearl-profile-menu.pearl-popover{width:258px;max-width:calc(100vw - 24px);background:var(--surface);color:var(--text);border-color:var(--border);box-shadow:inset 0 1px 0 var(--glass-highlight),0 14px 36px color-mix(in srgb,var(--text) 14%,transparent)}
.pearl-profile-menu .pearl-profile-identity{margin:0 1px 5px;padding:9px 8px 12px;color:var(--muted);border-color:var(--border)}
.pearl-profile-menu .pearl-menu-item{min-height:38px;color:var(--text)}
.pearl-profile-menu .pearl-menu-item>svg,.pearl-profile-menu .pearl-profile-locale>svg{color:var(--muted)}
.pearl-profile-menu .pearl-menu-item[data-highlighted]{background:var(--accent-soft);color:var(--accent)}
.pearl-profile-menu .pearl-menu-item[data-highlighted]>svg{color:currentColor}
.pearl-profile-menu .pearl-profile-locale{display:flex;align-items:center;gap:9px;min-height:38px;padding:4px 9px;color:var(--text)}
.pearl-profile-menu .pearl-profile-locale-label{font-size:12.5px;color:var(--text);margin-right:auto;white-space:nowrap}
.pearl-profile-menu .pearl-mascot-segment{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:8px;background:var(--surface-soft);border:1px solid var(--border)}
.pearl-profile-menu .pearl-mascot-chip{padding:3px 9px;border-radius:6px;border:1px solid transparent;font-size:11.5px;font-weight:500;color:var(--muted);background:transparent;cursor:pointer;transition:background-color .16s ease,color .16s ease,border-color .16s ease}
.pearl-profile-menu .pearl-mascot-chip.is-active{background:var(--surface);color:var(--text);font-weight:600;border-color:var(--border);box-shadow:0 1px 2px rgba(15,23,42,.06)}
.pearl-profile-menu .pearl-mascot-select{height:28px;max-width:112px;padding:0 8px;border-radius:7px;border:1px solid var(--border);background:var(--surface-soft);color:var(--text);font-size:12px;font-weight:500;cursor:pointer;outline:none}
.pearl-profile-menu .pearl-mascot-select:focus{border-color:var(--accent)}
.pearl-profile-menu .pearl-profile-separator{height:1px;margin:6px 1px;background:var(--border)}
.pearl-profile-menu .pearl-profile-logout[data-highlighted]{color:var(--danger);background:color-mix(in srgb,var(--danger) 12%,var(--surface))}
.pearl-member-pill{display:inline-flex;align-items:center;gap:4px;max-width:100%;margin-top:4px;padding:2px 6px 2px 5px;border-radius:min(var(--radius-control,6px),7px);border:1px solid color-mix(in srgb,var(--tier-color,var(--accent)) 28%,var(--border));background:color-mix(in srgb,var(--tier-color,var(--accent)) 6.5%,var(--surface));color:var(--text);box-shadow:inset 0 1px 0 var(--glass-highlight,rgba(255,255,255,.65));font-size:10.5px;font-weight:550;line-height:1.35;white-space:nowrap;overflow:hidden}
.pearl-member-pill>svg{flex:none;color:var(--tier-ink,var(--tier-color,var(--accent)))}
.pearl-member-pill>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text)}
.pearl-member-pill>em{font-style:normal;font-family:var(--font-mono);font-size:9.5px;font-weight:650;letter-spacing:.01em;padding-left:4px;margin-left:1px;border-left:1px solid color-mix(in srgb,var(--tier-color,var(--accent)) 28%,var(--border));border-radius:0;background:transparent;color:var(--tier-ink,var(--tier-color,var(--accent)));flex:none}
.pearl-member-pill[data-tier='v1']{--tier-color:#64748b;--tier-ink:#475569}
.pearl-member-pill[data-tier='v2']{--tier-color:#b46936;--tier-ink:#9a5222}
.pearl-member-pill[data-tier='v3']{--tier-color:#6b7d93;--tier-ink:#435368}
.pearl-member-pill[data-tier='v4']{--tier-color:#c48f1f;--tier-ink:#9c6e0e}
.pearl-member-pill[data-tier='v5']{--tier-color:#2563eb;--tier-ink:#1d4ed8}
.pearl-member-pill[data-tier='v6']{--tier-color:#7c3aed;--tier-ink:#6d28d9}
.pearl-member-pill[data-tier='owner']{--tier-color:#c89328;--tier-ink:#9b6c11}
.pearl-member-pill[data-tier='team']{--tier-color:#0f766e;--tier-ink:#0f766e}
html.dark .pearl-member-pill[data-tier='v1']{--tier-color:#94a3b8;--tier-ink:#cbd5e1}
html.dark .pearl-member-pill[data-tier='v2']{--tier-color:#d98b55;--tier-ink:#f2b487}
html.dark .pearl-member-pill[data-tier='v3']{--tier-color:#9bb0c9;--tier-ink:#d4e2f2}
html.dark .pearl-member-pill[data-tier='v4']{--tier-color:#e2b857;--tier-ink:#f4d483}
html.dark .pearl-member-pill[data-tier='v5']{--tier-color:#60a5fa;--tier-ink:#93c5fd}
html.dark .pearl-member-pill[data-tier='v6']{--tier-color:#a78bfa;--tier-ink:#ddd6fe}
html.dark .pearl-member-pill[data-tier='owner']{--tier-color:#e5be63;--tier-ink:#f6d990}
html.dark .pearl-member-pill[data-tier='team']{--tier-color:#2dd4bf;--tier-ink:#5eead4}
</style>
