/**
 * PearlWorkspaceShell — 1:1 visual & navigation parity with Vue
 * PearlWorkspaceShell.vue + PearlNavigation.vue + PearlHeader.vue + PearlAccountOverview.vue.
 * Reused across authenticated /model-plaza and all upcoming Batch 2–5 user workspace pages.
 */
import {
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  AppWindow,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Crown,
  Gamepad2,
  Gem,
  Globe,
  Image,
  KeyRound,
  Languages,
  LogOut,
  Medal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Plug,
  RefreshCw,
  Search,
  Server,
  Shield,
  Sparkles,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import {
  UiBottomNav,
  UiCommand,
  UiDialog,
  UiLocaleSwitcher,
  UiPopover,
  useToast,
  useUiPortalThemeProps,
  type BottomNavItem,
  type BottomNavVariant,
  type LocaleOption,
  type UiLocale,
} from '@ai-design-system/react/primitives'
import { UiIcon, type UiIconName } from '@ai-design-system/react/kinetic'
import { UiSlotCounter } from '@ai-design-system/react/effects'
import { PearlAppearance } from '@/components/PearlAppearance'
import { PearlHairlineScroll, PearlViewportHairline } from '@/components/PearlHairlineScroll'
import { PearlLiquidBackdrop } from '@/components/PearlLiquidBackdrop'
import { PearlLiquidLens } from '@/components/PearlLiquidLens'
import { PearlSelect } from '@/components/PearlSelect'
import { PearlWeatherBadge } from '@/components/PearlWeatherBadge'
import { AI_TROUPE_PERSONAS, type AITroupeMemberId } from '@/constants/aiTroupePersonas'
import { setLocale } from '@/i18n'
import { useLocale } from './useLocale'
import { PlaneLink } from './PlaneLink'
import { isTargetOnReactPlane } from './plane'
import { useAITroupeStore } from '@/stores/aiTroupe'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAppearanceStore } from '@/stores/appearance'
import { usePearlCraftEffects } from '@/hooks/usePearlCraftEffects'
import { sanitizeUrl } from '@/lib/url'
import { readStorageJson, writeStorageJson } from '@/lib/persistence'
import { resolveSidebarCustomMenuItems } from '@/lib/workspaceNav'
import { dashboardDomain } from '@/api/domains/dashboard'
import { keysDomain } from '@/api/domains/keys'
import { membershipDomain } from '@/api/domains/membership'
import { subsiteApplyDomain } from '@/api/domains/subsiteApply'
import { RouteProgressFallback } from '@/components/StateViews'
import {
  InsideWorkspaceShellContext,
  WorkspaceHeaderContext,
  type WorkspaceHeaderContextValue,
} from './workspaceShellContext'

const CMD_RECENT_STORAGE_KEY = 'ohlao:cmd:recent'
const CMD_RECENT_MAX = 5

function isStringArray(raw: unknown): raw is string[] {
  return Array.isArray(raw) && raw.every((item) => typeof item === 'string' && item.startsWith('/'))
}

function isEditableShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(target.closest('[contenteditable="true"], [role="textbox"], [role="combobox"]'))
}

export function useWorkspaceHeader(title: string, actions?: ReactNode) {
  const ctx = useContext(WorkspaceHeaderContext)
  useEffect(() => {
    if (!ctx) return
    ctx.setHeaderTitle(title)
    ctx.setHeaderActions(actions ?? null)
    return () => {
      ctx.setHeaderTitle('')
      ctx.setHeaderActions(null)
    }
  }, [ctx, title, actions])
}

interface NavEntry {
  path: string
  label: string
  icon: UiIconName
  customIcon?: 'gamepad' | 'globe' | 'server' | 'users' | 'image' | 'plug' | 'app'
}

interface NavGroup {
  id: string
  label?: string
  icon?: UiIconName
  items: NavEntry[]
}

const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中文', shortLabel: '中', dir: 'ltr' },
  { code: 'en-US', label: 'English', nativeLabel: 'English', shortLabel: 'EN', dir: 'ltr' },
]

function formatMoney(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function resolveMobileVariant(palette: string): BottomNavVariant {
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
      return 'elastic-line'
    default:
      return 'elastic-line'
  }
}

export function PearlWorkspaceShell({
  defaultTitle,
  children,
}: {
  defaultTitle?: string
  children: ReactNode
}) {
  const insideShell = useContext(InsideWorkspaceShellContext)
  const headerCtx = useContext(WorkspaceHeaderContext)

  useEffect(() => {
    if (!insideShell || !headerCtx || !defaultTitle) return
    headerCtx.setHeaderTitle(defaultTitle)
    return () => {
      headerCtx.setHeaderTitle('')
    }
  }, [insideShell, headerCtx, defaultTitle])

  if (insideShell) {
    return <>{children}</>
  }

  return <PearlWorkspaceShellChrome defaultTitle={defaultTitle}>{children}</PearlWorkspaceShellChrome>
}

/**
 * Persistent parent route shell so sidebar, header, and mobile <UiBottomNav>
 * stay mounted across workspace navigation (keeps frosted-lens liquid glide intact).
 */
export function ConditionalWorkspaceRouteShell() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  if (!isAuthenticated) {
    return (
      <Suspense fallback={<RouteProgressFallback />}>
        <Outlet />
      </Suspense>
    )
  }
  return (
    <PearlWorkspaceShellChrome>
      <InsideWorkspaceShellContext.Provider value={true}>
        <Suspense fallback={<RouteProgressFallback />}>
          <Outlet />
        </Suspense>
      </InsideWorkspaceShellContext.Provider>
    </PearlWorkspaceShellChrome>
  )
}

function PearlWorkspaceShellChrome({
  defaultTitle,
  children,
}: {
  defaultTitle?: string
  children: ReactNode
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const uiLocale: UiLocale = isZh ? 'zh-CN' : 'en-US'
  const toast = useToast()
  const portalProps = useUiPortalThemeProps()
  const location = useLocation()
  const navigate = useNavigate()
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 768px)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 768px)')
    const onChange = () => setIsMobileViewport(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const docUrl = useAppStore((s) => s.docUrl)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const subscriptionEnabled = useAppStore((s) => s.subscriptionEnabled)
  const paymentEnabled = useAppStore((s) => s.paymentEnabled)
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed)
  const mobileOpen = useAppStore((s) => s.mobileOpen)
  const toggleSidebar = useAppStore((s) => s.toggleSidebar)
  const setMobileOpen = useAppStore((s) => s.setMobileOpen)

  useEffect(() => {
    if (!mobileOpen || typeof document === 'undefined') return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setMobileOpen(false)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.body.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey, true)
    }
  }, [mobileOpen, setMobileOpen])

  const user = useAuthStore((s) => s.user)
  const isAdmin = useAuthStore((s) => s.isAdmin)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const refreshUserIfStale = useAuthStore((s) => s.refreshUserIfStale)
  const logout = useAuthStore((s) => s.logout)

  // Keep sidebar & page wallet balance fresh across route switches and when returning from external payment tabs.
  useEffect(() => {
    if (!user?.id) return
    void refreshUserIfStale(15_000).catch(() => null)
  }, [location.pathname, refreshUserIfStale, user?.id])

  useEffect(() => {
    if (!user?.id || typeof document === 'undefined' || typeof window === 'undefined') return
    const syncOnReturn = () => {
      if (document.visibilityState === 'visible') {
        void refreshUserIfStale(10_000).catch(() => null)
      }
    }
    document.addEventListener('visibilitychange', syncOnReturn)
    window.addEventListener('focus', syncOnReturn)
    return () => {
      document.removeEventListener('visibilitychange', syncOnReturn)
      window.removeEventListener('focus', syncOnReturn)
    }
  }, [refreshUserIfStale, user?.id])

  const sidebarStatsQuery = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: ({ signal }) => dashboardDomain.getStats(signal),
    enabled: Boolean(user),
    staleTime: 60_000,
    retry: false,
  })

  const membershipQuery = useQuery({
    queryKey: ['user', 'membership', user?.id ?? 0],
    queryFn: ({ signal }) => membershipDomain.getMembership(signal),
    enabled: Boolean(user?.id && user.id > 0),
    staleTime: 60_000,
    retry: false,
  })

  const batchImageKeysQuery = useQuery({
    queryKey: ['shell', 'batch-image-access', user?.id ?? 0],
    queryFn: ({ signal }) => keysDomain.list(1, 100, { status: 'active' }, signal),
    enabled: Boolean(user?.id && user.id > 0),
    staleTime: 120_000,
    retry: false,
  })
  const canUseBatchImage = useMemo(
    () =>
      (batchImageKeysQuery.data?.items ?? []).some(
        (k) =>
          k.status === 'active' &&
          k.group?.platform === 'gemini' &&
          (k.group as { allow_batch_image_generation?: boolean } | undefined)
            ?.allow_batch_image_generation === true,
      ),
    [batchImageKeysQuery.data?.items],
  )

  const subsiteAccessQuery = useQuery({
    queryKey: ['subsite-application-status'],
    queryFn: ({ signal }) => subsiteApplyDomain.getStatus(signal),
    enabled: Boolean(user?.id && !isSubsite && publicSettings?.subsite_enabled !== false),
    staleTime: 60_000,
    retry: false,
  })

  const subsiteEnabled = Boolean(
    publicSettings?.subsite_enabled === true || subsiteAccessQuery.data?.config?.enabled,
  )
  const subsiteSelfApplyEnabled = Boolean(
    publicSettings?.subsite_self_apply_enabled === true || subsiteAccessQuery.data?.config?.enabled,
  )
  const teamEnabled = publicSettings?.team_enabled !== false
  const ownsSubsite = Boolean(
    !isSubsite &&
      subsiteAccessQuery.data?.owned_subsite &&
      subsiteAccessQuery.data.owned_subsite.status !== 'closed',
  )
  const hasSubsiteTeamConflict =
    subsiteAccessQuery.data?.ineligible_reason === 'team_conflict'
  const canShowSubsiteApply = Boolean(
    subsiteEnabled &&
      !isSubsite &&
      subsiteSelfApplyEnabled &&
      !ownsSubsite &&
      !hasSubsiteTeamConflict,
  )
  const canShowTeam = Boolean(teamEnabled && !isSubsite && !ownsSubsite)

  const memberBadge = useMemo(() => {
    const TIER_ICONS = [Award, Medal, Shield, Crown, Gem, Sparkles] as const
    const TIER_TONES = ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'] as const
    const m = membershipQuery.data
    if (m?.tier) {
      const tier = m.tier
      const isDedicated = (m.tiers?.length ?? 0) === 1
      if (isDedicated) {
        if (tier.name.includes('站长')) {
          return { label: tier.name, code: 'PRO', tone: 'owner', icon: Crown }
        }
        if (tier.name.includes('团队')) {
          return { label: tier.name, code: 'TEAM', tone: 'team', icon: Gem }
        }
        return { label: isZh ? tier.name : 'Standard', code: 'STD', tone: 'v1', icon: UserRound }
      }
      const idx = Math.max(0, Math.min(TIER_ICONS.length - 1, tier.level ?? 0))
      return {
        label: tier.name,
        code: `V${(tier.level ?? 0) + 1}`,
        tone: TIER_TONES[idx],
        icon: TIER_ICONS[idx],
      }
    }
    if (isAdmin) {
      return { label: isZh ? '管理员' : 'Admin', code: 'ADMIN', tone: 'v5', icon: Crown }
    }
    return { label: isZh ? '普通会员' : 'Member', code: 'V1', tone: 'v1', icon: Award }
  }, [isAdmin, isZh, membershipQuery.data])

  const palette = useAppearanceStore((s) => s.palette)
  const pack = useAppearanceStore((s) => s.pack)
  const mode = useAppearanceStore((s) => s.mode)
  const sidebarVariant = useAppearanceStore((s) => s.sidebarVariant)
  const ambientBreath = useAppearanceStore((s) => s.ambientBreath)

  const mascotEnabled = useAITroupeStore((s) => s.mascotEnabled)
  const pinnedMemberId = useAITroupeStore((s) => s.pinnedMemberId)
  const setMascotEnabled = useAITroupeStore((s) => s.setEnabled)
  const setMascotPinned = useAITroupeStore((s) => s.setPinnedMember)

  const [headerTitle, setHeaderTitle] = useState('')
  const [headerActions, setHeaderActions] = useState<ReactNode>(null)
  const [commandOpen, setCommandOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [recentPaths, setRecentPaths] = useState<string[]>(() =>
    readStorageJson('local', CMD_RECENT_STORAGE_KEY, [], isStringArray),
  )

  useEffect(() => {
    const cleanPath = location.pathname.replace(/\/+$/, '') || '/'
    if (!cleanPath.startsWith('/') || cleanPath === '/' || cleanPath === '/login') return
    setRecentPaths((prev) => {
      if (prev[0] === cleanPath) return prev
      const next = [cleanPath, ...prev.filter((p) => p !== cleanPath)].slice(0, CMD_RECENT_MAX)
      writeStorageJson('local', CMD_RECENT_STORAGE_KEY, next)
      return next
    })
  }, [location.pathname])
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'models-menu': true,
    'billing-menu': false,
    'tools-menu': false,
  })
  const [ecoExpanded, setEcoExpanded] = useState(false)
  const [magneticPinned, setMagneticPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ohlao:pearl:magnetic-pinned') === '1'
    } catch {
      return false
    }
  })
  const [balanceRefreshing, setBalanceRefreshing] = useState(false)
  const headerRef = useRef<HTMLElement | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mainEl = mainRef.current
    let lastScrolled = false
    const syncScroll = () => {
      const mainTop = mainEl ? mainEl.scrollTop : 0
      const next = mainTop > 8 || window.scrollY > 8
      if (next === lastScrolled) return
      lastScrolled = next
      if (headerRef.current) {
        if (next) headerRef.current.setAttribute('data-scrolled', 'true')
        else headerRef.current.removeAttribute('data-scrolled')
      }
    }
    syncScroll()
    window.addEventListener('scroll', syncScroll, { passive: true })
    mainEl?.addEventListener('scroll', syncScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', syncScroll)
      mainEl?.removeEventListener('scroll', syncScroll)
    }
  }, [])

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0
    }
    headerRef.current?.removeAttribute('data-scrolled')
  }, [location.pathname])

  const toggleMagneticPin = useCallback(() => {
    setMagneticPinned((prev) => {
      const next = !prev
      try {
        localStorage.setItem('ohlao:pearl:magnetic-pinned', next ? '1' : '0')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }, [])

  const logoSrc = sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })
  const isApple =
    typeof navigator !== 'undefined' &&
    /(Mac|iPhone|iPad|iPod)/i.test(navigator.platform || navigator.userAgent || '')
  const cmdShortcut = isApple ? '⌘K' : 'Ctrl+K'

  const shellRef = useRef<HTMLDivElement | null>(null)
  const ambientVeilRef = useRef<HTMLCanvasElement | null>(null)
  const ambientPaintSigRef = useRef<string>('')
  usePearlCraftEffects(shellRef)

  // Paint a tiny 256x256 GPU TextureLayer (<canvas>) once per theme signature and animate it
  // purely on Chromium's compositor thread after route mount settles — zero SkPicture tile
  // rasterization, zero scale re-raster hitches, zero main-thread draw on route switch.
  useEffect(() => {
    if (ambientBreath !== 'soft') return
    if (typeof window === 'undefined' || import.meta.env.VITEST) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let anim: Animation | undefined
    const themeSig = `${pack}|${palette}|${mode}`

    const paintCanvas = (canvas: HTMLCanvasElement) => {
      if (ambientPaintSigRef.current === themeSig) return
      let ctx: CanvasRenderingContext2D | null = null
      try {
        ctx = canvas.getContext('2d')
      } catch {
        return
      }
      if (!ctx) return
      const w = canvas.width
      const h = canvas.height
      const rootStyle = getComputedStyle(document.documentElement)
      const resolvedColor = getComputedStyle(canvas).color || '#8cc4ff'
      const rawPeak = parseFloat(rootStyle.getPropertyValue('--ambient-bloom-peak').trim() || '24')
      const peak = Number.isFinite(rawPeak) ? Math.min(0.65, Math.max(0.06, rawPeak / 100)) : 0.24

      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = '#8cc4ff'
      ctx.fillStyle = resolvedColor
      ctx.fillRect(0, 0, 1, 1)
      let r = 140
      let g = 196
      let b = 255
      try {
        const px = ctx.getImageData(0, 0, 1, 1).data
        if (px[3] > 0) {
          r = px[0]
          g = px[1]
          b = px[2]
        }
      } catch {
        // jsdom / fallback
      }
      ctx.clearRect(0, 0, w, h)
      const rgba = (weight: number) => `rgba(${r}, ${g}, ${b}, ${(peak * weight).toFixed(4)})`
      const half = w / 2
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      grad.addColorStop(0.0, rgba(0))
      grad.addColorStop(0.16, rgba(0))
      grad.addColorStop(0.28, rgba(0.26))
      grad.addColorStop(0.44, rgba(0.84))
      grad.addColorStop(0.54, rgba(1.0))
      grad.addColorStop(0.68, rgba(0.42))
      grad.addColorStop(0.82, rgba(0.1))
      grad.addColorStop(1.0, rgba(0))
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      ambientPaintSigRef.current = themeSig
    }

    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(() => {
        const el = ambientVeilRef.current
        if (!el) return
        paintCanvas(el)
        if (typeof el.animate !== 'function') return
        const maxDim = Math.max(window.innerWidth || 1440, window.innerHeight || 900)
        const endScale = Math.max(4.6, (maxDim * 1.95) / 256)
        const startScale = endScale * 0.28
        const span = endScale - startScale
        el.style.visibility = 'visible'
        anim = el.animate(
          [
            { transform: `translate3d(-50%, -50%, 0) scale(${startScale.toFixed(3)})`, opacity: 0 },
            {
              transform: `translate3d(-50%, -50%, 0) scale(${(startScale + span * 0.34).toFixed(3)})`,
              opacity: 0.92,
              offset: 0.2,
            },
            {
              transform: `translate3d(-50%, -50%, 0) scale(${(startScale + span * 0.72).toFixed(3)})`,
              opacity: 0.54,
              offset: 0.56,
            },
            {
              transform: `translate3d(-50%, -50%, 0) scale(${(startScale + span * 0.91).toFixed(3)})`,
              opacity: 0.16,
              offset: 0.82,
            },
            { transform: `translate3d(-50%, -50%, 0) scale(${endScale.toFixed(3)})`, opacity: 0 },
          ],
          {
            duration: 1850,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'none',
          },
        )
        const hideAfter = () => {
          el.style.visibility = 'hidden'
        }
        anim.onfinish = hideAfter
        anim.oncancel = hideAfter
      })
    }, 160)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(raf)
      anim?.cancel()
      if (ambientVeilRef.current) ambientVeilRef.current.style.visibility = 'hidden'
    }
  }, [location.pathname, pack, palette, mode, sidebarVariant, ambientBreath])

  const goToPath = useCallback(
    (path: string) => {
      setMobileOpen(false)
      if (path.startsWith('/')) {
        setRecentPaths((prev) => {
          const next = [path, ...prev.filter((p) => p !== path)].slice(0, CMD_RECENT_MAX)
          writeStorageJson('local', CMD_RECENT_STORAGE_KEY, next)
          return next
        })
      }
      if (isTargetOnReactPlane(path)) {
        void navigate(path)
      } else {
        window.location.assign(path)
      }
    },
    [navigate, setMobileOpen],
  )

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setShortcutsOpen(false)
        setCommandOpen((v) => !v)
        return
      }
      if (
        e.key === '?' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isEditableShortcutTarget(e.target) &&
        !document.querySelector('.ui-dialog[data-open="true"], .ui-dialog')
      ) {
        e.preventDefault()
        setShortcutsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // 1:1 mirror of Vue user sidebar navigation order (workspace-navigation.ts + AppSidebar.vue)
  const navGroups = useMemo<NavGroup[]>(() => {
    const list: NavGroup[] = []
    const modelPlazaEnabled = publicSettings?.model_plaza_enabled !== false
    const availableChannelsEnabled = publicSettings?.available_channels_enabled !== false
    const channelMonitorEnabled = publicSettings?.channel_monitor_enabled !== false
    const studioEnabled =
      publicSettings?.studio_enabled !== false && (!isSubsite || publicSettings?.studio_enabled === true)
    const gameEnabled =
      publicSettings?.game_enabled !== false && (!isSubsite || publicSettings?.game_enabled === true)
    const pointsActivityEnabled = !isSubsite || gameEnabled
    const ticketEnabled = publicSettings?.ticket_enabled !== false
    const mcpEnabled = publicSettings?.mcp_enabled === true

    if (paymentEnabled) {
      list.push({
        id: 'purchase',
        items: [{ path: '/purchase', label: t('nav.buySubscription'), icon: 'wallet' }],
      })
    }
    list.push(
      { id: 'overview', items: [{ path: '/dashboard', label: t('nav.dashboard'), icon: 'grid' }] },
      { id: 'keys', items: [{ path: '/keys', label: t('nav.apiKeys'), icon: 'key' }] },
      { id: 'usage', items: [{ path: '/usage', label: t('nav.usage'), icon: 'chart' }] },
    )
    const modelChannelItems: NavEntry[] = []
    if (modelPlazaEnabled) {
      modelChannelItems.push({ path: '/model-plaza', label: t('nav.modelPlaza'), icon: 'grid' })
    }
    if (availableChannelsEnabled) {
      modelChannelItems.push({ path: '/available-channels', label: t('availableChannels.title'), icon: 'layers' })
    }
    if (channelMonitorEnabled) {
      modelChannelItems.push({ path: '/monitor', label: t('nav.channelStatus'), icon: 'activity' })
    }
    if (modelChannelItems.length >= 2) {
      list.push({
        id: 'model-hub',
        items: [
          {
            path: modelChannelItems[0].path,
            label: isZh ? '模型中心' : 'Model Hub',
            icon: 'layers',
          },
        ],
      })
    } else if (modelChannelItems.length === 1) {
      list.push({ id: 'models-single', items: modelChannelItems })
    }

    const creationItems: NavEntry[] = []
    if (canUseBatchImage) {
      creationItems.push({
        path: '/batch-image',
        label: t('nav.batchImage'),
        icon: 'sparkles',
        customIcon: 'image',
      })
    }
    if (studioEnabled) {
      creationItems.push({ path: '/studio', label: t('nav.creativeStudio'), icon: 'sparkles' })
    }
    if (creationItems.length > 0) {
      list.push({ id: 'creation', items: creationItems })
    }
    if (pointsActivityEnabled) {
      list.push({
        id: 'activities',
        items: [{ path: '/activities', label: t('nav.activityCenter'), icon: 'calendar' }],
      })
    }
    if (gameEnabled) {
      list.push({
        id: 'game-center',
        items: [{ path: '/activities/game', label: t('nav.haolema'), icon: 'sparkles', customIcon: 'gamepad' }],
      })
    }

    const billingItems: NavEntry[] = []
    if (paymentEnabled) {
      billingItems.push({ path: '/orders', label: t('nav.myOrders'), icon: 'receipt' })
    }
    if (subscriptionEnabled && !isSubsite) {
      billingItems.push({ path: '/subscriptions', label: t('userSubscriptions.title'), icon: 'credit-card' })
    }
    if (billingItems.length >= 2) {
      list.push({
        id: 'billing-hub',
        items: [
          {
            path: billingItems[0].path,
            label: isZh ? '账单清单' : 'Billing',
            icon: 'receipt',
          },
        ],
      })
    } else if (billingItems.length === 1) {
      list.push({ id: 'billing', items: billingItems })
    }
    if (ticketEnabled) {
      list.push({ id: 'tickets', items: [{ path: '/tickets', label: t('nav.tickets'), icon: 'message' }] })
    }
    if (ownsSubsite) {
      list.push({
        id: 'subsite-workspace',
        items: [
          {
            path: '/subsite-admin/overview',
            label: t('subsite.nav.subsiteWorkspace'),
            icon: 'layers',
            customIcon: 'globe',
          },
        ],
      })
    } else if (canShowSubsiteApply) {
      list.push({
        id: 'subsite-apply',
        items: [
          {
            path: '/subsite-apply',
            label: t('nav.subsiteApply'),
            icon: 'layers',
            customIcon: 'server',
          },
        ],
      })
    }
    if (canShowTeam) {
      list.push({
        id: 'team',
        items: [
          {
            path: '/team',
            label: t('nav.team'),
            icon: 'layers',
            customIcon: 'users',
          },
        ],
      })
    }
    if (mcpEnabled) {
      list.push({
        id: 'mcp',
        items: [{ path: '/settings/mcp', label: t('mcp.title'), icon: 'layers', customIcon: 'plug' }],
      })
    }
    const sidebarCustomItems = resolveSidebarCustomMenuItems(publicSettings, paymentEnabled, gameEnabled)
    if (sidebarCustomItems.length > 0) {
      list.push({
        id: 'applications',
        items: sidebarCustomItems.map((cm) => ({
          path: `/custom/${cm.id}`,
          label: cm.label,
          icon: 'grid' as UiIconName,
          customIcon: 'app' as const,
        })),
      })
    }
    if (isAdmin) {
      list.push({
        id: 'admin-jump',
        items: [{ path: '/admin/dashboard', label: isZh ? '管理后台' : 'Admin Console', icon: 'shield' }],
      })
    }
    return list
  }, [
    canShowSubsiteApply,
    canShowTeam,
    canUseBatchImage,
    isAdmin,
    isSubsite,
    isZh,
    ownsSubsite,
    paymentEnabled,
    publicSettings,
    subscriptionEnabled,
    t,
  ])

  const allNavItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups])

  useEffect(() => {
    setOpenGroups((prev) => {
      let changed = false
      const next = { ...prev }
      for (const group of navGroups) {
        if (!group.label) continue
        const hasActive = group.items.some(
          (item) =>
            location.pathname === item.path || location.pathname.startsWith(`${item.path}/`),
        )
        if (hasActive && !next[group.id]) {
          next[group.id] = true
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [location.pathname, navGroups])

  const commandItems = useMemo(() => {
    const seen = new Set<string>()
    const entries: Array<{ path: string; label: string }> = []
    const pushUnique = (path: string, label: string) => {
      if (seen.has(path)) return
      seen.add(path)
      entries.push({ path, label })
    }
    for (const item of allNavItems) pushUnique(item.path, item.label)
    // Keep all consolidated hub sub-views directly searchable in Cmd+K
    if (publicSettings?.model_plaza_enabled !== false) {
      pushUnique('/model-plaza', t('nav.modelPlaza'))
    }
    if (publicSettings?.available_channels_enabled !== false) {
      pushUnique('/available-channels', t('availableChannels.title'))
    }
    if (publicSettings?.channel_monitor_enabled !== false) {
      pushUnique('/monitor', t('nav.channelStatus'))
    }
    if (paymentEnabled) {
      pushUnique('/orders', t('nav.myOrders'))
    }
    if (subscriptionEnabled && !isSubsite) {
      pushUnique('/subscriptions', t('userSubscriptions.title'))
    }
    const labelByPath = new Map(entries.map((item) => [item.path, item.label] as const))
    const recentEntries = recentPaths
      .filter((p) => p !== location.pathname && labelByPath.has(p))
      .slice(0, CMD_RECENT_MAX)
      .map((p) => ({
        id: `recent:${p}`,
        label: labelByPath.get(p)!,
        hint: p,
        group: isZh ? '最近访问' : 'Recent',
        onSelect: () => {
          setCommandOpen(false)
          goToPath(p)
        },
      }))
    const navCommandEntries = entries.map((item) => ({
      id: item.path,
      label: item.label,
      hint: item.path,
      group: isZh ? '导航' : 'Navigation',
      onSelect: () => {
        setCommandOpen(false)
        goToPath(item.path)
      },
    }))
    const utilityEntries = [
      {
        id: '__shortcuts__',
        label: isZh ? '查看键盘快捷键 (?)' : 'Keyboard shortcuts (?)',
        hint: '?',
        group: isZh ? '快捷操作' : 'Actions',
        onSelect: () => {
          setCommandOpen(false)
          setShortcutsOpen(true)
        },
      },
    ]
    return [...recentEntries, ...navCommandEntries, ...utilityEntries]
  }, [allNavItems, goToPath, isSubsite, isZh, location.pathname, paymentEnabled, publicSettings, recentPaths, subscriptionEnabled, t])

  const mobileNavItems: ReadonlyArray<BottomNavItem> = useMemo(
    () => [
      { id: '/dashboard', label: isZh ? '工作台' : 'Home', icon: 'home' },
      { id: '/keys', label: isZh ? '密钥' : 'Keys', icon: 'key' },
      { id: '/usage', label: isZh ? '用量' : 'Usage', icon: 'chart' },
      { id: '/model-plaza', label: isZh ? '广场' : 'Models', icon: 'sparkles' },
      { id: '__more__', label: isZh ? '更多' : 'More', icon: 'grid' },
    ],
    [isZh],
  )

  const mobileActiveId = useMemo(() => {
    if (mobileOpen) return '__more__'
    const matched = mobileNavItems.find(
      (item) => item.id !== '__more__' && (location.pathname === item.id || location.pathname.startsWith(`${item.id}/`)),
    )
    return matched?.id ?? '__more__'
  }, [location.pathname, mobileNavItems, mobileOpen])

  const balance = typeof user?.balance === 'number' ? user.balance : null
  const frozen = typeof user?.frozen_balance === 'number' ? user.frozen_balance : null
  const totalBalance = balance !== null && frozen !== null ? balance + frozen : balance
  const profileName = user?.username || user?.email?.split('@')[0] || (isZh ? '用户' : 'User')
  const avatarInitial = profileName.slice(0, 1).toUpperCase()
  const activeTitle = headerTitle || defaultTitle || ''

  const ctxValue = useMemo<WorkspaceHeaderContextValue>(
    () => ({ setHeaderTitle, setHeaderActions }),
    [],
  )

  const isNavActive = useCallback(
    (path: string): boolean => {
      const isGamePath =
        location.pathname === '/activities/game' || location.pathname === '/activities/haolema'
      if (path === '/activities') {
        return (
          ((location.pathname === '/activities' || location.pathname.startsWith('/activities/')) &&
            !isGamePath) ||
          location.pathname === '/affiliate' ||
          location.pathname.startsWith('/affiliate/')
        )
      }
      if (path === '/activities/game') return isGamePath
      if (path === '/model-plaza') {
        return (
          location.pathname === '/model-plaza' ||
          location.pathname.startsWith('/model-plaza/') ||
          location.pathname === '/catalog' ||
          location.pathname === '/available-channels' ||
          location.pathname.startsWith('/available-channels/') ||
          location.pathname === '/monitor' ||
          location.pathname.startsWith('/monitor/')
        )
      }
      if (path === '/orders') {
        return (
          location.pathname === '/orders' ||
          location.pathname.startsWith('/orders/') ||
          location.pathname === '/subscriptions' ||
          location.pathname.startsWith('/subscriptions/')
        )
      }
      if (path === '/subsite-admin/overview') {
        return location.pathname === '/subsite-admin' || location.pathname.startsWith('/subsite-admin/')
      }
      return location.pathname === path || location.pathname.startsWith(`${path}/`)
    },
    [location.pathname],
  )

  const renderEntryIcon = useCallback((item: NavEntry, size = 17) => {
    if (item.customIcon === 'gamepad') {
      return <Gamepad2 size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'globe') {
      return <Globe size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'server') {
      return <Server size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'users') {
      return <Users size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'image') {
      return <Image size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'plug') {
      return <Plug size={size} className="pearl-nav-icon" />
    }
    if (item.customIcon === 'app') {
      return <AppWindow size={size} className="pearl-nav-icon" />
    }
    return <UiIcon name={item.icon} size={size} className="pearl-nav-icon" />
  }, [])

  const renderEntryLink = useCallback(
    (
      item: NavEntry,
      opts?: {
        labelClassName?: string
        showChevron?: boolean
        iconOnly?: boolean
        className?: string
      },
    ) => {
      const active = isNavActive(item.path)
      const labelCls = opts?.labelClassName ?? 'pearl-sidebar-label'
      const cls = opts?.className ?? 'pearl-nav-item'
      const content = (
        <>
          {renderEntryIcon(item)}
          {opts?.iconOnly ? null : <span className={labelCls}>{item.label}</span>}
          {!opts?.iconOnly && opts?.showChevron && active ? (
            <ChevronRight size={13} className={`pearl-nav-end ${labelCls}`} />
          ) : null}
        </>
      )
      if (item.path === '/studio' || item.path === '/activities/game') {
        return (
          <Link
            key={item.path}
            to={item.path}
            className={cls}
            aria-current={active ? 'page' : undefined}
            title={item.label}
            onClick={() => setMobileOpen(false)}
          >
            {content}
          </Link>
        )
      }
      return (
        <PlaneLink
          key={item.path}
          to={item.path}
          className={cls}
          aria-current={active ? 'page' : undefined}
          title={item.label}
          onClick={() => setMobileOpen(false)}
        >
          {content}
        </PlaneLink>
      )
    },
    [isNavActive, renderEntryIcon, setMobileOpen],
  )

  const hasTopBalanceGlance = Boolean(user && !sidebarCollapsed && sidebarVariant !== 'spatial-capsule')

  // When top Balance Glance Card is visible on desktop, drop duplicate /purchase & /usage from
  // the primary nav tree so top quick buttons stay the single clean entry (keep full nav in
  // mobile drawer, spatial-capsule, collapsed sidebar, and Cmd+K command palette).
  const desktopNavGroups = useMemo<NavGroup[]>(() => {
    if (!hasTopBalanceGlance) return navGroups
    const dedupePaths = new Set(['/purchase', '/usage'])
    return navGroups
      .map((g) => ({ ...g, items: g.items.filter((it) => !dedupePaths.has(it.path)) }))
      .filter((g) => g.items.length > 0)
  }, [hasTopBalanceGlance, navGroups])

  const desktopAllNavItems = useMemo(
    () => desktopNavGroups.flatMap((g) => g.items),
    [desktopNavGroups],
  )

  // Floating-islands split: high-frequency core dock vs. expandable eco/channels micro-island
  const floatingCoreItems = useMemo<NavEntry[]>(() => {
    const order = hasTopBalanceGlance
      ? ['/dashboard', '/keys', '/model-plaza', '/studio']
      : ['/dashboard', '/keys', '/usage', '/model-plaza', '/studio', '/purchase']
    const corePaths = new Set(order)
    const picked = desktopAllNavItems.filter((it) => corePaths.has(it.path))
    return picked.sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path))
  }, [desktopAllNavItems, hasTopBalanceGlance])

  const floatingEcoItems = useMemo<NavEntry[]>(() => {
    const coreSet = new Set(floatingCoreItems.map((i) => i.path))
    const rest = desktopAllNavItems.filter((it) => !coreSet.has(it.path))
    rest.push({ path: docUrl || '/docs', label: t('nav.docs'), icon: 'book' })
    return rest
  }, [desktopAllNavItems, docUrl, floatingCoreItems, t])

  useEffect(() => {
    if (floatingEcoItems.some((it) => isNavActive(it.path))) {
      setEcoExpanded(true)
    }
  }, [floatingEcoItems, isNavActive])

  // Spatial-capsule domains (VisionOS floating vertical capsule + top inline sub-pills)
  const spatialDomains = useMemo(() => {
    const domains: Array<{ id: string; label: string; icon: UiIconName; items: NavEntry[] }> = [
      {
        id: 'work',
        label: isZh ? '工作台' : 'Workspace',
        icon: 'grid',
        items: allNavItems.filter((i) => ['/dashboard', '/keys', '/usage'].includes(i.path)),
      },
      {
        id: 'models',
        label: isZh ? '模型中心' : 'Models',
        icon: 'layers',
        items: allNavItems.filter((i) =>
          ['/model-plaza', '/available-channels', '/monitor'].includes(i.path),
        ),
      },
    ]
    const eco = allNavItems.filter(
      (i) =>
        ['/studio', '/batch-image', '/activities/game', '/activities'].includes(i.path) ||
        i.path.startsWith('/custom/'),
    )
    if (eco.length > 0) {
      domains.push({
        id: 'eco',
        label: isZh ? '创作与生态' : 'Studio',
        icon: 'sparkles',
        items: eco,
      })
    }
    const billing = allNavItems.filter((i) =>
      ['/purchase', '/subscriptions', '/orders', '/tickets', '/subsite-apply', '/team', '/settings/mcp'].includes(
        i.path,
      ),
    )
    if (billing.length > 0) {
      domains.push({
        id: 'billing',
        label: isZh ? '账务与支持' : 'Billing',
        icon: 'wallet',
        items: billing,
      })
    }
    const subsiteItems = allNavItems.filter((i) => i.path.startsWith('/subsite-admin'))
    if (subsiteItems.length > 0) {
      domains.push({
        id: 'subsite',
        label: t('subsite.nav.subsiteWorkspace'),
        icon: 'layers',
        items: subsiteItems,
      })
    }
    if (isAdmin) {
      const adminItems = allNavItems.filter((i) => i.path.startsWith('/admin'))
      if (adminItems.length > 0) {
        domains.push({
          id: 'admin',
          label: isZh ? '管理后台' : 'Admin',
          icon: 'shield',
          items: adminItems,
        })
      }
    }
    return domains.filter((d) => d.items.length > 0)
  }, [allNavItems, isAdmin, isZh, t])

  const activeSpatialDomain = useMemo(() => {
    const matched = spatialDomains.find((d) => d.items.some((it) => isNavActive(it.path)))
    return matched ?? spatialDomains[0]
  }, [isNavActive, spatialDomains])

  // Persistent GPU sliding indicator (never recreated on route change => silky spring glide)
  const glideListRef = useRef<HTMLDivElement | null>(null)
  const [glideMetrics, setGlideMetrics] = useState<{ y: number; h: number; ready: boolean }>({
    y: 0,
    h: 0,
    ready: false,
  })

  useLayoutEffect(() => {
    const container = glideListRef.current
    if (!container) return
    const measure = () => {
      const activeEl = container.querySelector<HTMLElement>("[aria-current='page']")
      if (!activeEl) {
        setGlideMetrics((prev) => (prev.ready ? { ...prev, ready: false } : prev))
        return
      }
      const cRect = container.getBoundingClientRect()
      const aRect = activeEl.getBoundingClientRect()
      const y = Math.round(aRect.top - cRect.top + container.scrollTop)
      const h = Math.round(aRect.height)
      setGlideMetrics((prev) =>
        prev.ready && prev.y === y && prev.h === h ? prev : { y, h, ready: h > 0 },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(container)
    return () => ro.disconnect()
  }, [location.pathname, sidebarVariant, sidebarCollapsed, ecoExpanded, openGroups, allNavItems.length])

  const renderProfileMenu = (compactTrigger = false, labelCls = 'pearl-sidebar-label') =>
    user ? (
      <UiPopover
        label={isZh ? '账户菜单' : 'Account menu'}
        side="top"
        align="start"
        className="pearl-sidebar-account-popover pearl-profile-menu"
        trigger={
          compactTrigger ? (
            <button
              type="button"
              className="pearl-spatial-orb"
              aria-label={profileName}
              title={`${profileName} · ${formatMoney(balance)}`}
            >
              <span className="pearl-avatar pearl-avatar-sm">
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={profileName} />
                ) : (
                  <span>{avatarInitial}</span>
                )}
              </span>
            </button>
          ) : (
            <button type="button" className="pearl-profile" aria-label={profileName}>
              <span className="pearl-avatar">
                {user.avatar_url ? (
                  <img src={user.avatar_url} alt={profileName} />
                ) : (
                  <span>{avatarInitial}</span>
                )}
              </span>
              <span className={`${labelCls} pearl-profile-meta`}>
                <strong>{profileName}</strong>
                <span className="pearl-member-pill" data-tier={memberBadge.tone}>
                  <memberBadge.icon size={11} aria-hidden="true" />
                  <span>{memberBadge.label}</span>
                  {memberBadge.code ? <em>{memberBadge.code}</em> : null}
                </span>
              </span>
              <ChevronDown size={13} className={`pearl-profile-chevron ${labelCls}`} />
            </button>
          )
        }
      >
        <div className="pearl-profile-menu-inner">
          <div className="pearl-profile-identity" title={user.email || undefined}>
            {user.email || profileName}
          </div>
          <PlaneLink className="pearl-menu-item" to="/profile">
            <UserRound size={15} aria-hidden="true" />
            <span>{t('nav.profile')}</span>
          </PlaneLink>
          <PlaneLink className="pearl-menu-item" to="/keys">
            <KeyRound size={15} aria-hidden="true" />
            <span>{t('nav.apiKeys')}</span>
          </PlaneLink>
          <div className="pearl-profile-locale">
            <Languages size={15} aria-hidden="true" />
            <span className="pearl-profile-locale-label">{isZh ? '语言' : 'Language'}</span>
            <UiLocaleSwitcher
              value={uiLocale}
              locales={LOCALE_OPTIONS}
              variant="pill"
              onValueChange={(next) => setLocale(next === 'zh-CN' ? 'zh' : 'en')}
            />
          </div>
          {!isSubsite ? (
            <>
              <div className="pearl-profile-locale" data-testid="profile-mascot-toggle-row">
                <Sparkles size={15} aria-hidden="true" />
                <span className="pearl-profile-locale-label">{isZh ? '看板娘' : 'Mascot'}</span>
                <div
                  className="pearl-mascot-segment"
                  role="group"
                  aria-label={isZh ? '看板娘显示开关' : 'Mascot visibility'}
                >
                  <button
                    type="button"
                    aria-pressed={mascotEnabled}
                    className={`pearl-mascot-chip${mascotEnabled ? ' is-active' : ''}`}
                    onClick={() => setMascotEnabled(true)}
                  >
                    {isZh ? '显示' : 'Show'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!mascotEnabled}
                    className={`pearl-mascot-chip${!mascotEnabled ? ' is-active' : ''}`}
                    onClick={() => setMascotEnabled(false)}
                  >
                    {isZh ? '隐藏' : 'Hide'}
                  </button>
                </div>
              </div>
              {mascotEnabled ? (
                <div className="pearl-profile-locale" data-testid="profile-mascot-pin-row">
                  <Pin size={15} aria-hidden="true" />
                  <span className="pearl-profile-locale-label">{isZh ? '固定角色' : 'Pin'}</span>
                  <PearlSelect
                    size="sm"
                    align="end"
                    className="pearl-mascot-select"
                    ariaLabel={isZh ? '固定看板娘角色' : 'Pin mascot character'}
                    value={pinnedMemberId}
                    onChange={(val) => setMascotPinned(val as AITroupeMemberId | '')}
                    options={[
                      { value: '', label: isZh ? '随心切换' : 'Auto' },
                      ...AI_TROUPE_PERSONAS.map((p) => ({ value: p.id, label: p.name })),
                    ]}
                    style={{ width: 118, minWidth: 108 }}
                  />
                </div>
              ) : null}
            </>
          ) : null}
          <div className="pearl-profile-separator" role="separator" />
          <button
            type="button"
            className="pearl-menu-item pearl-profile-logout"
            onClick={() => {
              void logout().then(() => window.location.assign('/login'))
            }}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>{t('nav.logout')}</span>
          </button>
        </div>
      </UiPopover>
    ) : null

  const renderNavTree = (
    withGlide = false,
    labelCls = 'pearl-sidebar-label',
    groupsToRender: readonly NavGroup[] = navGroups,
  ) => (
    <PearlHairlineScroll
      as="nav"
      className="pearl-nav-scroll"
      shellProps={{ 'aria-label': isZh ? '主导航' : 'Primary navigation' }}
    >
      <section className="pearl-nav-section">
        <span className={`pearl-nav-caption ${labelCls}`}>{isZh ? '工作台' : 'Workspace'}</span>
        <div
          ref={withGlide ? glideListRef : undefined}
          className={withGlide ? 'pearl-sb-glide-list' : undefined}
        >
          {withGlide ? (
            <div
              className="pearl-sb-glide-pill"
              data-ready={glideMetrics.ready ? 'true' : undefined}
              aria-hidden="true"
              style={{
                height: `${glideMetrics.h}px`,
                transform: `translate3d(0, ${glideMetrics.y}px, 0)`,
              }}
            />
          ) : null}
          {groupsToRender.map((group) => {
            if (!group.label) {
              return (
                <div key={group.id} className="pearl-nav-group">
                  {group.items.map((item) =>
                    renderEntryLink(item, { labelClassName: labelCls, showChevron: !withGlide }),
                  )}
                </div>
              )
            }
            const isOpen = openGroups[group.id] ?? true
            return (
              <div key={group.id} className="pearl-nav-group">
                <button
                  type="button"
                  className="pearl-nav-item pearl-nav-group-trigger"
                  aria-expanded={isOpen}
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !isOpen }))}
                >
                  <UiIcon name={group.icon || 'layers'} size={17} className="pearl-nav-icon" />
                  <span className={labelCls}>{group.label}</span>
                  <ChevronDown size={14} className={`pearl-nav-group-chevron ${labelCls}`} />
                </button>
                {isOpen ? (
                  <div className="pearl-nav-children">
                    {group.items.map((item) =>
                      renderEntryLink(item, { labelClassName: labelCls, showChevron: !withGlide }),
                    )}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      </section>
    </PearlHairlineScroll>
  )

  const renderBalanceGlanceCard = (variantClass = '') => {
    if (!user || sidebarCollapsed) return null
    const balanceNum = Number(user.balance ?? 0)
    const balanceText = `$${balanceNum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    const todayRaw = sidebarStatsQuery.data?.today_actual_cost
    const todayText =
      todayRaw == null
        ? '—'
        : todayRaw === 0
          ? '$0.00'
          : todayRaw < 0.01
            ? `$${todayRaw.toFixed(4)}`
            : `$${todayRaw.toFixed(2)}`
    const topupPath = paymentEnabled ? '/purchase' : '/redeem'
    const topupActive = location.pathname === '/purchase' || location.pathname === '/redeem'
    const usageActive = location.pathname === '/usage'

    return (
      <div className={`pearl-sb-glance${variantClass ? ` ${variantClass}` : ''}`}>
        {variantClass.includes('pearl-sb-island') ||
        (variantClass.includes('pearl-sb-glance--inline') && sidebarVariant === 'frameless') ? (
          <PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />
        ) : null}
        <div className="pearl-sb-glance-metrics">
          <div className="pearl-sb-glance-row">
            <span className="pearl-sb-glance-k">{isZh ? '余额' : 'Balance'}</span>
            <strong className="pearl-sb-glance-v">{balanceText}</strong>
          </div>
          <div className="pearl-sb-glance-row">
            <span className="pearl-sb-glance-k">{isZh ? '今日已用' : 'Today'}</span>
            <span className="pearl-sb-glance-v is-muted">{todayText}</span>
          </div>
        </div>
        <div className="pearl-sb-glance-actions">
          <PlaneLink
            to={topupPath}
            className={`pearl-sb-glance-btn is-primary${topupActive ? ' is-active' : ''}`}
          >
            <Wallet size={13} aria-hidden="true" />
            <span>{isZh ? '充值' : 'Top Up'}</span>
          </PlaneLink>
          <PlaneLink
            to="/usage"
            className={`pearl-sb-glance-btn${usageActive ? ' is-active' : ''}`}
          >
            <BarChart3 size={13} aria-hidden="true" />
            <span>{isZh ? '用量' : 'Usage'}</span>
          </PlaneLink>
        </div>
      </div>
    )
  }

  const renderDesktopSidebar = () => {
    if (sidebarVariant === 'floating-islands') {
      return (
        <div className="pearl-sidebar-sticky">
          {/* Island 1: Brand + Quick Jump Orb */}
          <div className="pearl-sb-island pearl-sb-island--brand">
            <PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />
            <PlaneLink className="pearl-brand" to="/dashboard" aria-label={siteName}>
              {logoSrc ? (
                <img src={logoSrc} alt={siteName} />
              ) : (
                <span className="pearl-brand-emblem">{(siteName || 'O').slice(0, 1).toUpperCase()}</span>
              )}
              <span className="pearl-sidebar-label">{siteName}</span>
            </PlaneLink>
            {user && !sidebarCollapsed ? (
              <button
                type="button"
                className="pearl-sb-search-orb"
                aria-label={isZh ? `快捷跳转 (${cmdShortcut})` : `Quick jump (${cmdShortcut})`}
                title={`${isZh ? '快捷跳转' : 'Jump to…'} (${cmdShortcut})`}
                onClick={() => setCommandOpen(true)}
              >
                <Search size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {/* Island 1.5: High-Frequency Balance + Today Spend + Quick Top-Up / Usage */}
          {renderBalanceGlanceCard('pearl-sb-island pearl-sb-island--glance')}

          {/* Island 2: Core High-Frequency Dock with Borderless Sliding Pill */}
          <PearlHairlineScroll
            as="nav"
            className="pearl-sb-island pearl-sb-island--core"
            backdrop={<PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />}
            shellProps={{ 'aria-label': isZh ? '核心工作台' : 'Core workspace' }}
          >
            {!sidebarCollapsed ? (
              <div className="pearl-sb-island-head">
                <span>{isZh ? '工作台' : 'Workspace'}</span>
                <span className="pearl-sb-status-pill">
                  <span className="pearl-live-dot" aria-hidden="true" />
                  <span>{isZh ? '在线' : 'Live'}</span>
                </span>
              </div>
            ) : null}
            <div ref={glideListRef} className="pearl-sb-glide-list">
              <div
                className="pearl-sb-glide-pill"
                data-ready={glideMetrics.ready ? 'true' : undefined}
                aria-hidden="true"
                style={{
                  height: `${glideMetrics.h}px`,
                  transform: `translate3d(0, ${glideMetrics.y}px, 0)`,
                }}
              />
              {floatingCoreItems.map((item) => renderEntryLink(item, { showChevron: false }))}
            </div>
          </PearlHairlineScroll>

          {/* Island 3: Expandable Channels & Ecosystem Micro-Island */}
          <PearlHairlineScroll
            className="pearl-sb-island pearl-sb-island--eco"
            backdrop={<PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />}
          >
            {!sidebarCollapsed ? (
              <button
                type="button"
                className="pearl-sb-eco-toggle"
                aria-expanded={ecoExpanded}
                onClick={() => setEcoExpanded((v) => !v)}
              >
                <span>{isZh ? '渠道与生态' : 'Channels & Eco'}</span>
                <ChevronDown size={13} className="pearl-sb-eco-chevron" aria-hidden="true" />
              </button>
            ) : null}
            {ecoExpanded && !sidebarCollapsed ? (
              <div className="pearl-sb-eco-list">
                {floatingEcoItems.map((item) => renderEntryLink(item, { showChevron: false }))}
              </div>
            ) : (
              <div className="pearl-sb-eco-icons">
                {floatingEcoItems.slice(0, sidebarCollapsed ? 4 : 5).map((item) =>
                  renderEntryLink(item, {
                    iconOnly: true,
                    className: 'pearl-sb-eco-icon-btn',
                  }),
                )}
              </div>
            )}
          </PearlHairlineScroll>

          {/* Island 4: Account Profile Island + Symmetrical Quick Action Orbs */}
          <div className="pearl-sb-island pearl-sb-island--footer">
            <PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />
            {renderProfileMenu(false)}
            {user && !sidebarCollapsed ? (
              <div className="pearl-sb-footer-orbs">
                <PlaneLink
                  to={docUrl || '/docs'}
                  className="pearl-sb-footer-orb"
                  aria-label={t('nav.docs')}
                  title={t('nav.docs')}
                >
                  <BookOpen size={13} aria-hidden="true" />
                </PlaneLink>
                <button
                  type="button"
                  className="pearl-sb-footer-orb pearl-sb-footer-orb--lang"
                  aria-label={isZh ? '切换为英文' : 'Switch to Chinese'}
                  title={isZh ? '切换为英文 (EN)' : 'Switch to Chinese (中文)'}
                  onClick={() => setLocale(isZh ? 'en' : 'zh')}
                >
                  <span>{isZh ? '中' : 'EN'}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )
    }

    if (sidebarVariant === 'magnetic-rail') {
      return (
        <div className="pearl-magnetic-drawer">
          <PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />
          <div className="pearl-magnetic-head">
            <PlaneLink className="pearl-brand" to="/dashboard" aria-label={siteName}>
              {logoSrc ? (
                <img src={logoSrc} alt={siteName} />
              ) : (
                <span className="pearl-brand-emblem">{(siteName || 'O').slice(0, 1).toUpperCase()}</span>
              )}
              <span className="pearl-magnetic-label">{siteName}</span>
            </PlaneLink>
            <button
              type="button"
              className="pearl-magnetic-pin pearl-magnetic-label"
              aria-pressed={magneticPinned}
              aria-label={magneticPinned ? (isZh ? '取消固定展开' : 'Unpin sidebar') : isZh ? '固定展开侧栏' : 'Pin sidebar open'}
              title={magneticPinned ? (isZh ? '取消固定（恢复悬停呼出）' : 'Unpin (auto hover)') : isZh ? '固定展开' : 'Pin open'}
              onClick={toggleMagneticPin}
            >
              {magneticPinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
            </button>
          </div>
          {user ? (
            <div className="pearl-sidebar-quick">
              <button
                type="button"
                className="pearl-sidebar-cmd"
                aria-label={isZh ? `快捷命令与页面跳转 (${cmdShortcut})` : `Quick command palette (${cmdShortcut})`}
                onClick={() => setCommandOpen(true)}
              >
                <Search size={14} aria-hidden="true" />
                <span className="pearl-magnetic-label pearl-sidebar-cmd-text">
                  {isZh ? '快捷跳转' : 'Jump to…'}
                </span>
                <kbd className="pearl-magnetic-label pearl-sidebar-cmd-kbd">{cmdShortcut}</kbd>
              </button>
            </div>
          ) : null}
          {renderBalanceGlanceCard('pearl-sb-glance--magnetic')}
          {renderNavTree(true, 'pearl-magnetic-label', desktopNavGroups)}
          <div className="pearl-sidebar-bottom">
            <PlaneLink className="pearl-nav-item" to={docUrl || '/docs'} title={t('nav.docs')}>
              <UiIcon name="book" size={17} className="pearl-nav-icon" />
              <span className="pearl-magnetic-label">{t('nav.docs')}</span>
            </PlaneLink>
            {renderProfileMenu(false, 'pearl-magnetic-label')}
          </div>
        </div>
      )
    }

    if (sidebarVariant === 'spatial-capsule') {
      return (
        <div className="pearl-spatial-rail">
          <PlaneLink className="pearl-spatial-orb" to="/dashboard" aria-label={siteName} title={siteName}>
            {logoSrc ? (
              <img src={logoSrc} alt={siteName} style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'contain' }} />
            ) : (
              <span className="pearl-brand-emblem" style={{ width: 30, height: 30, borderRadius: 999 }}>
                {(siteName || 'O').slice(0, 1).toUpperCase()}
              </span>
            )}
          </PlaneLink>

          <nav className="pearl-spatial-dock" aria-label={isZh ? '主导航域' : 'Primary domains'}>
            <PearlLiquidLens depth={0.38} bend={0.84} zoom={1.14} />
            {user ? (
              <button
                type="button"
                className="pearl-spatial-orb-btn"
                aria-label={isZh ? `快捷跳转 (${cmdShortcut})` : `Quick jump (${cmdShortcut})`}
                title={`${isZh ? '快捷跳转' : 'Jump to…'} (${cmdShortcut})`}
                onClick={() => setCommandOpen(true)}
              >
                <Search size={17} aria-hidden="true" />
              </button>
            ) : null}
            {spatialDomains.map((dom) => {
              const active = activeSpatialDomain?.id === dom.id
              const firstPath = dom.items[0]?.path || '/dashboard'
              return (
                <button
                  key={dom.id}
                  type="button"
                  className="pearl-spatial-orb-btn"
                  data-active={active ? 'true' : undefined}
                  aria-current={active ? 'true' : undefined}
                  aria-label={dom.label}
                  title={dom.label}
                  onClick={() => goToPath(firstPath)}
                >
                  <UiIcon name={dom.icon} size={18} />
                </button>
              )
            })}
            <PlaneLink
              className="pearl-spatial-orb-btn"
              to={docUrl || '/docs'}
              aria-label={t('nav.docs')}
              title={t('nav.docs')}
            >
              <UiIcon name="book" size={18} />
            </PlaneLink>
          </nav>

          <div>{renderProfileMenu(true)}</div>
        </div>
      )
    }

    if (sidebarVariant === 'fluid-ribbon') {
      const dropH = Math.max(18, glideMetrics.h - 14)
      const dropY = glideMetrics.y + Math.round((glideMetrics.h - dropH) / 2)
      return (
        <div className="pearl-sidebar-sticky">
          <div className="pearl-brand-area">
            <PlaneLink className="pearl-brand" to="/dashboard" aria-label={siteName}>
              {logoSrc ? (
                <img src={logoSrc} alt={siteName} />
              ) : (
                <span className="pearl-brand-emblem">{(siteName || 'O').slice(0, 1).toUpperCase()}</span>
              )}
              <span className="pearl-sidebar-label">{siteName}</span>
            </PlaneLink>
          </div>

          {user ? (
            <div className="pearl-sidebar-quick">
              <button
                type="button"
                className="pearl-sidebar-cmd"
                aria-label={isZh ? `快捷命令与页面跳转 (${cmdShortcut})` : `Quick command palette (${cmdShortcut})`}
                onClick={() => setCommandOpen(true)}
              >
                <Search size={14} aria-hidden="true" />
                <span className="pearl-sidebar-label pearl-sidebar-cmd-text">
                  {isZh ? '快捷跳转' : 'Jump to…'}
                </span>
                <kbd className="pearl-sidebar-label pearl-sidebar-cmd-kbd">{cmdShortcut}</kbd>
              </button>
            </div>
          ) : null}

          {renderBalanceGlanceCard('pearl-sb-glance--inline')}

          <PearlHairlineScroll
            as="nav"
            className="pearl-nav-scroll"
            shellProps={{ 'aria-label': isZh ? '主导航' : 'Primary navigation' }}
          >
            <div ref={glideListRef} className="pearl-ribbon-track">
              <div
                className="pearl-ribbon-drop"
                data-ready={glideMetrics.ready ? 'true' : undefined}
                aria-hidden="true"
                style={{
                  height: `${dropH}px`,
                  transform: `translate3d(0, ${dropY}px, 0)`,
                }}
              />
              {desktopAllNavItems.map((item) => renderEntryLink(item, { showChevron: false }))}
            </div>
          </PearlHairlineScroll>

          <div className="pearl-sidebar-bottom">
            <PlaneLink className="pearl-nav-item" to={docUrl || '/docs'} title={t('nav.docs')}>
              <UiIcon name="book" size={17} className="pearl-nav-icon" />
              <span className="pearl-sidebar-label">{t('nav.docs')}</span>
            </PlaneLink>
            {renderProfileMenu(false)}
          </div>
        </div>
      )
    }

    // frameless (default clean grouped nav tree with persistent gliding floating pill)
    return (
      <div className="pearl-sidebar-sticky">
        <div className="pearl-brand-area">
          <PlaneLink className="pearl-brand" to="/dashboard" aria-label={siteName}>
            {logoSrc ? (
              <img src={logoSrc} alt={siteName} />
            ) : (
              <span className="pearl-brand-emblem">{(siteName || 'O').slice(0, 1).toUpperCase()}</span>
            )}
            <span className="pearl-sidebar-label">{siteName}</span>
          </PlaneLink>
        </div>

        {user ? (
          <div className="pearl-sidebar-quick">
            <button
              type="button"
              className="pearl-sidebar-cmd"
              aria-label={isZh ? `快捷命令与页面跳转 (${cmdShortcut})` : `Quick command palette (${cmdShortcut})`}
              onClick={() => setCommandOpen(true)}
            >
              <Search size={14} aria-hidden="true" />
              <span className="pearl-sidebar-label pearl-sidebar-cmd-text">
                {isZh ? '快捷跳转' : 'Jump to…'}
              </span>
              <kbd className="pearl-sidebar-label pearl-sidebar-cmd-kbd">{cmdShortcut}</kbd>
            </button>
          </div>
        ) : null}

        {renderBalanceGlanceCard('pearl-sb-glance--inline')}

        {renderNavTree(true, 'pearl-sidebar-label', desktopNavGroups)}

        <div className="pearl-sidebar-bottom">
          <PlaneLink className="pearl-nav-item" to={docUrl || '/docs'}>
            <UiIcon name="book" size={17} className="pearl-nav-icon" />
            <span className="pearl-sidebar-label">{t('nav.docs')}</span>
          </PlaneLink>
          {renderProfileMenu(false)}
        </div>
      </div>
    )
  }

  const surfaceKind =
    location.pathname === '/studio'
      ? 'studio'
      : location.pathname === '/activities/game' || location.pathname === '/activities/haolema'
        ? 'game'
        : undefined

  return (
    <WorkspaceHeaderContext.Provider value={ctxValue}>
      <div
        ref={shellRef}
        className={`pearl-shell${sidebarCollapsed ? ' pearl-nav-collapsed' : ''}`}
        data-ui-theme="pearl"
        data-ui-sidebar={sidebarVariant}
        data-ui-ambient={ambientBreath}
        data-magnetic-pinned={sidebarVariant === 'magnetic-rail' && magneticPinned ? 'true' : undefined}
        data-pearl-surface={surfaceKind}
      >
        <PearlLiquidBackdrop />
        {!surfaceKind && ambientBreath === 'soft' ? (
          <div className="pearl-ambient-field" aria-hidden="true">
            <canvas
              ref={ambientVeilRef}
              className="pearl-ambient-veil pearl-ambient-veil--1"
              width={256}
              height={256}
            />
          </div>
        ) : null}

        <a href="#main-content" className="pearl-skip-link">
          {isZh
            ? siteName
              ? `跳至 ${siteName} 正文`
              : '跳至主内容'
            : siteName
              ? `Skip to ${siteName} content`
              : 'Skip to main content'}
        </a>

        <PearlViewportHairline targetRef={mainRef} />

        <aside className="pearl-sidebar" aria-label={isZh ? '主导航' : 'Sidebar'}>
          {sidebarVariant === 'fluid-ribbon' ? (
            <PearlLiquidLens depth={0.44} bend={1.08} zoom={1.36} />
          ) : null}
          {renderDesktopSidebar()}
        </aside>

        <div className="pearl-content">
          <header ref={headerRef} className="pearl-header">
            {sidebarVariant !== 'frameless' ? (
              <PearlLiquidLens depth={0.38} bend={0.94} zoom={1.28} />
            ) : null}
            <div className="pearl-header-context">
              <button
                type="button"
                className="pearl-icon-button pearl-desktop-toggle"
                aria-label={sidebarCollapsed ? (isZh ? '展开导航' : 'Expand sidebar') : isZh ? '收起导航' : 'Collapse sidebar'}
                onClick={sidebarVariant === 'magnetic-rail' ? toggleMagneticPin : toggleSidebar}
              >
                {(sidebarVariant === 'magnetic-rail' ? !magneticPinned : sidebarCollapsed) ? (
                  <PanelLeftOpen size={18} />
                ) : (
                  <PanelLeftClose size={18} />
                )}
              </button>
              <button
                type="button"
                className="pearl-icon-button pearl-mobile-toggle"
                aria-label={isZh ? '打开导航' : 'Open navigation'}
                onClick={() => setMobileOpen(true)}
              >
                <PanelLeftOpen size={19} />
              </button>
              {activeTitle ? (
                <nav className="pearl-breadcrumb" aria-label={isZh ? '当前位置' : 'Breadcrumb'}>
                  <h1 className="pearl-breadcrumb-title">{activeTitle}</h1>
                </nav>
              ) : null}
              <PearlWeatherBadge compact={Boolean(headerActions)} />
              {sidebarVariant === 'spatial-capsule' && activeSpatialDomain && activeSpatialDomain.items.length > 1 ? (
                <nav
                  className="pearl-spatial-subnav"
                  aria-label={activeSpatialDomain.label}
                >
                  {activeSpatialDomain.items.map((sub) =>
                    renderEntryLink(sub, {
                      className: 'pearl-spatial-subpill',
                      labelClassName: 'pearl-spatial-sublabel',
                      iconOnly: false,
                    }),
                  )}
                </nav>
              ) : null}
            </div>

            {!isMobileViewport ? (
              <div className="pearl-header-page-actions">{headerActions}</div>
            ) : null}

            <div className="pearl-header-tools">
              <button
                type="button"
                className="pearl-header-cmd-capsule"
                aria-label={isZh ? `打开快捷命令面板 (${cmdShortcut})` : `Open command palette (${cmdShortcut})`}
                onClick={() => setCommandOpen(true)}
              >
                <Search size={13} aria-hidden="true" />
                <span className="pearl-header-cmd-label">{isZh ? '快捷命令' : 'Commands'}</span>
                <kbd>{cmdShortcut}</kbd>
              </button>

              <div className="pearl-header-appearance">
                <PearlAppearance />
              </div>

              {user ? (
                <div className="pearl-header-balance">
                  <UiPopover
                    label={isZh ? '账户概览' : 'Account overview'}
                    align="end"
                    trigger={
                      <button type="button" className="pearl-account-trigger">
                        <Wallet size={13} aria-hidden="true" />
                        <span>{formatMoney(balance)}</span>
                      </button>
                    }
                  >
                    <div className="pearl-account-popover-body">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 'var(--fs-body)' }}>{isZh ? '账户概览' : 'Account overview'}</strong>
                        <button
                          type="button"
                          className="pearl-icon-button"
                          disabled={balanceRefreshing}
                          aria-label={isZh ? '刷新账户概览' : 'Refresh'}
                          onClick={() => {
                            setBalanceRefreshing(true)
                            void refreshUser()
                              .then(() => {
                                toast.notify({ title: isZh ? '余额已刷新' : 'Balance refreshed', tone: 'success' })
                              })
                              .catch(() => {
                                toast.notify({ title: isZh ? '刷新失败，请稍后重试' : 'Refresh failed', tone: 'danger' })
                              })
                              .finally(() => setBalanceRefreshing(false))
                          }}
                        >
                          <RefreshCw
                            size={14}
                            className={balanceRefreshing ? 'animate-spin' : undefined}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                      <div className="pearl-account-wallet-detail">
                        <span>{isZh ? '可用余额' : 'Available balance'}</span>
                        <strong>
                          {balance !== null ? (
                            <UiSlotCounter value={balance} decimals={2} prefix="$" />
                          ) : (
                            '—'
                          )}
                        </strong>
                        <dl>
                          <div>
                            <dt>{isZh ? '冻结金额' : 'Frozen'}</dt>
                            <dd>{formatMoney(frozen)}</dd>
                          </div>
                          <div>
                            <dt>{isZh ? '总余额' : 'Total'}</dt>
                            <dd>{formatMoney(totalBalance)}</dd>
                          </div>
                        </dl>
                      </div>
                      <div className="pearl-account-actions">
                        <PlaneLink className="pearl-account-action" to="/usage">
                          <span>{isZh ? '消耗明细' : 'Usage'}</span>
                          <ArrowUpRight size={13} />
                        </PlaneLink>
                        {paymentEnabled ? (
                          <PlaneLink className="pearl-account-action pearl-account-action-primary" to="/purchase">
                            <span>{isZh ? '充值' : 'Top up'}</span>
                            <ArrowUpRight size={13} />
                          </PlaneLink>
                        ) : null}
                      </div>
                    </div>
                  </UiPopover>
                </div>
              ) : null}
            </div>
          </header>

          <main id="main-content" ref={mainRef} className="pearl-main">
            {isMobileViewport && headerActions ? (
              <div className="pearl-page-command-bar">{headerActions}</div>
            ) : null}
            {children}
          </main>
        </div>

        <UiCommand
          open={commandOpen}
          onOpenChange={setCommandOpen}
          items={commandItems}
          placeholder={isZh ? '输入页面名称或快捷指令…' : 'Jump to a page or command…'}
        />

        <UiDialog
          open={shortcutsOpen}
          onOpenChange={setShortcutsOpen}
          title={isZh ? '键盘快捷键' : 'Keyboard Shortcuts'}
          className="pearl-dialog-top"
        >
          <div className="pearl-shortcuts-list">
            <div className="pearl-shortcut-row">
              <span>{isZh ? '打开全局快捷命令 / 跳转页面' : 'Open command palette'}</span>
              <span className="pearl-shortcut-keys">
                <kbd>{cmdShortcut}</kbd>
              </span>
            </div>
            <div className="pearl-shortcut-row">
              <span>{isZh ? '聚焦当前页搜索框（广场 / 渠道 / 文档）' : 'Focus search input (Plaza / Channels / Docs)'}</span>
              <span className="pearl-shortcut-keys">
                <kbd>/</kbd>
              </span>
            </div>
            <div className="pearl-shortcut-row">
              <span>{isZh ? '逐层关闭顶部弹层 / 抽屉 / 下拉菜单' : 'Dismiss topmost dialog, drawer, or popover'}</span>
              <span className="pearl-shortcut-keys">
                <kbd>Esc</kbd>
              </span>
            </div>
            <div className="pearl-shortcut-row">
              <span>{isZh ? '打开或关闭本快捷键速查' : 'Toggle this shortcuts guide'}</span>
              <span className="pearl-shortcut-keys">
                <kbd>?</kbd>
              </span>
            </div>
          </div>
        </UiDialog>

        {mobileOpen && typeof document !== 'undefined'
          ? createPortal(
              <div {...portalProps}>
                <div className="pearl-mobile-drawer-overlay" onClick={() => setMobileOpen(false)} />
                <div className="pearl-mobile-drawer" role="dialog" aria-modal="true" aria-label={siteName}>
                  <div className="pearl-mobile-drawer-title">
                    <span>{siteName}</span>
                    <button
                      type="button"
                      className="pearl-icon-button"
                      aria-label={isZh ? '关闭导航' : 'Close navigation'}
                      onClick={() => setMobileOpen(false)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  {renderNavTree()}
                  <div className="pearl-mobile-drawer-footer">
                    {user ? (
                      <PlaneLink
                        to="/profile"
                        className="pearl-mobile-drawer-user"
                        onClick={() => setMobileOpen(false)}
                      >
                        <span className="pearl-avatar pearl-avatar-sm">
                          {user.avatar_url ? (
                            <img src={user.avatar_url} alt={profileName} />
                          ) : (
                            <span>{avatarInitial}</span>
                          )}
                        </span>
                        <span className="pearl-mobile-drawer-user-meta">
                          <strong>{profileName}</strong>
                          <span>
                            {memberBadge.label} · {formatMoney(balance)}
                          </span>
                        </span>
                        <ChevronRight size={14} aria-hidden="true" />
                      </PlaneLink>
                    ) : null}
                    <div className="pearl-mobile-drawer-quickrow">
                      <PlaneLink
                        to={docUrl || '/docs'}
                        className="pearl-mobile-drawer-quickbtn"
                        onClick={() => setMobileOpen(false)}
                      >
                        <BookOpen size={13} aria-hidden="true" />
                        <span>{t('nav.docs')}</span>
                      </PlaneLink>
                      <button
                        type="button"
                        className="pearl-mobile-drawer-quickbtn"
                        onClick={() => setLocale(isZh ? 'en' : 'zh')}
                      >
                        <Languages size={13} aria-hidden="true" />
                        <span>{isZh ? 'EN' : '中文'}</span>
                      </button>
                    </div>
                    {!isSubsite ? (
                      <button
                        type="button"
                        className="pearl-mobile-drawer-quickbtn"
                        onClick={() => setMascotEnabled(!mascotEnabled)}
                      >
                        <Sparkles size={13} aria-hidden="true" />
                        <span>
                          {mascotEnabled
                            ? isZh
                              ? '隐藏看板娘'
                              : 'Hide Mascot'
                            : isZh
                              ? '显示看板娘'
                              : 'Show Mascot'}
                        </span>
                      </button>
                    ) : null}
                    {user ? (
                      <button
                        type="button"
                        className="pearl-mobile-drawer-quickbtn is-danger"
                        onClick={() => {
                          setMobileOpen(false)
                          void logout().then(() => window.location.assign('/login'))
                        }}
                      >
                        <LogOut size={13} aria-hidden="true" />
                        <span>{t('nav.logout')}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>,
              document.body,
            )
          : null}

        <div className="pearl-mobile-dock">
          <div className="ui-bottom-nav-scrim" aria-hidden="true" />
          <UiBottomNav
            value={mobileActiveId}
            items={mobileNavItems}
            variant={resolveMobileVariant(palette)}
            label={isZh ? '移动端快捷导航' : 'Mobile navigation'}
            onValueChange={(next) => {
              if (next === '__more__') {
                setMobileOpen(true)
              } else {
                goToPath(next)
              }
            }}
          />
        </div>
      </div>
    </WorkspaceHeaderContext.Provider>
  )
}
