/**
 * AITroupeMascotDock — 1:1 React 19 port of Vue
 * `frontend/src/components/common/AITroupeMascotDock.vue`.
 * Main-site floating AI Troupe mascot with draggable orb, comic cloud bubble,
 * 8-member picker + pin toggle, 20-click silent secret 1080p archive theater,
 * and live telemetry mood videos (`/ohlao-mascot/*`).
 * Strictly zero-render on subsite domains or when user disables mascot.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { monitorDomain } from '@/api/domains/monitor'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { useAITroupeStore } from '@/stores/aiTroupe'
import {
  AI_TROUPE_PERSONAS,
  AI_TROUPE_SECRET_CLICKS_REQUIRED,
  AI_TROUPE_SECRET_WINDOW_MS,
  AI_TROUPE_TOPUP_EVENT,
  buildLoginWelcomeTip,
  buildLowBalanceTip,
  buildRouteSceneTip,
  buildTopUpCelebrationTip,
  findAITroupePersona,
  getMascotAssetUrl,
  mascotAvatarFile,
  mascotSecretVideoFile,
  mascotStateVideoFile,
  type AITroupeBubbleAction,
  type AITroupeHealthMood,
  type AITroupeMemberId,
  type AITroupePersona,
  type AITroupeTopUpDetail,
} from '@/constants/aiTroupePersonas'

const STORAGE_COLLAPSED_KEY = 'ohlao_ai_troupe_collapsed_v1'
const STORAGE_POS_KEY = 'ohlao_ai_troupe_pos_v1'
const STORAGE_UNLOCKED_KEY = 'ohlao_ai_troupe_unlocked_v1'
const SESSION_WELCOMED_PREFIX = 'ohlao_ai_troupe_welcomed_v1:'
const SESSION_LOW_BAL_PREFIX = 'ohlao_ai_troupe_lowbal_v1:'

const DRAG_THRESHOLD_PX = 5
const EDGE_MARGIN_PX = 16
const ROUTE_TIP_COOLDOWN_MS = 28_000

const isAuthPage = (path: string) =>
  /^\/(?:login|register|forgot-password|reset-password|email-verify)\/?$/.test(path)
const isCompactPage = (path: string) =>
  /^\/(?:admin(?:\/.*)?|subsite-admin(?:\/.*)?|dashboard|usage|keys(?:\/.*)?|purchase|orders|subscriptions|redeem|affiliate|profile|tickets|team|subsite-apply|monitor(?:\/.*)?|available-channels)\/?$/.test(
    path,
  )
const isPublicReadingPage = (path: string) =>
  isCompactPage(path) ||
  isAuthPage(path) ||
  /^\/(?:home|docs|catalog|model-plaza|image|video)?\/?$/.test(path)
const isStudioOrGamePage = (path: string) =>
  path === '/studio' ||
  path === '/activities/game' ||
  path === '/activities/haolema' ||
  path.startsWith('/payment/') ||
  path === '/payment' ||
  path.startsWith('/oauth/mcp/authorize')

function loadSavedCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function loadSavedPosition(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(STORAGE_POS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown }
    if (
      typeof parsed.x === 'number' &&
      typeof parsed.y === 'number' &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y }
    }
  } catch {
    // ignore
  }
  return null
}

function loadSavedUnlocked(): Set<AITroupeMemberId> {
  const set = new Set<AITroupeMemberId>()
  try {
    const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY)
    if (!raw) return set
    const arr = JSON.parse(raw)
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (typeof item === 'string' && AI_TROUPE_PERSONAS.some((p) => p.id === item)) {
          set.add(item as AITroupeMemberId)
        }
      }
    }
  } catch {
    // ignore
  }
  return set
}

function sanitizeDockPosition(
  raw: { x: number; y: number },
  width: number,
  height: number,
): { x: number; y: number } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const desktop = vw >= 1024
  const minY = desktop ? 76 : EDGE_MARGIN_PX
  const maxX = Math.max(EDGE_MARGIN_PX, vw - width - EDGE_MARGIN_PX)
  const maxY = Math.max(minY, vh - height - EDGE_MARGIN_PX)
  let x = Math.min(Math.max(EDGE_MARGIN_PX, raw.x), maxX)
  let y = Math.min(Math.max(minY, raw.y), maxY)
  if (desktop && raw.y < 72) {
    if (raw.x < 260) {
      x = maxX
      y = maxY
    } else {
      y = minY
    }
  } else if (desktop && x < 248 && y < 140) {
    y = Math.min(148, maxY)
  }
  return { x: Math.round(x), y: Math.round(y) }
}

export function AITroupeMascotDock() {
  const location = useLocation()
  const navigate = useNavigate()
  const isSubsite = useAppStore((s) => s.isSubsite)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const user = useAuthStore((s) => s.user)

  const mascotEnabled = useAITroupeStore((s) => s.mascotEnabled)
  const pinnedMemberId = useAITroupeStore((s) => s.pinnedMemberId)
  const selectedId = useAITroupeStore((s) => s.selectedMemberId)
  const setPinnedMember = useAITroupeStore((s) => s.setPinnedMember)
  const setSelectedMember = useAITroupeStore((s) => s.setSelectedMember)

  const injectedSubsite =
    typeof window !== 'undefined' && Boolean(window.__APP_CONFIG__?.is_subsite)
  const shouldMount =
    !import.meta.env.VITEST &&
    mascotEnabled &&
    !isSubsite &&
    !publicSettings?.is_subsite &&
    !injectedSubsite &&
    !isStudioOrGamePage(location.pathname)

  const telemetryQuery = useQuery({
    queryKey: ['public-telemetry-overview'],
    queryFn: ({ signal }) => monitorDomain.getTelemetryOverview(signal),
    enabled: shouldMount,
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  })

  const healthState: AITroupeHealthMood = useMemo(() => {
    const raw = telemetryQuery.data?.health_state
    if (raw === 'outage' || raw === 'degraded') return raw
    return 'healthy'
  }, [telemetryQuery.data?.health_state])

  const [mobileViewport, setMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 640,
  )
  const [collapsed, setCollapsed] = useState<boolean>(
    () => isPublicReadingPage(location.pathname) || mobileViewport || loadSavedCollapsed(),
  )
  const [position, setPosition] = useState<{ x: number; y: number } | null>(() => loadSavedPosition())
  const [unlockedSecretIds, setUnlockedSecretIds] = useState<Set<AITroupeMemberId>>(() =>
    loadSavedUnlocked(),
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [controlsVisible, setControlsVisible] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [videoReady, setVideoReady] = useState(false)
  const [authVideoDelayPassed, setAuthVideoDelayPassed] = useState(false)
  const [clickBounce, setClickBounce] = useState(false)
  const [bubblePopping, setBubblePopping] = useState(false)
  const [lineIndex, setLineIndex] = useState(0)
  const [customBubble, setCustomBubble] = useState<{
    text: string
    action: AITroupeBubbleAction | null
  } | null>(null)
  const [overclockMemberId, setOverclockMemberId] = useState<AITroupeMemberId | null>(null)
  const [theaterMember, setTheaterMember] = useState<AITroupePersona | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const dockRef = useRef<HTMLDivElement | null>(null)
  const theaterVideoRef = useRef<HTMLVideoElement | null>(null)
  const prevPathRef = useRef(location.pathname)
  const lastRouteTipAtRef = useRef(0)
  const lastObservedBalanceRef = useRef<number | null>(null)
  const pokeRef = useRef({ count: 0, lastAt: 0 })
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    originLeft: 0,
    originTop: 0,
  })
  const timersRef = useRef<{
    hoverLeave?: number
    bounce?: number
    pop?: number
    customReset?: number
  }>({})

  const currentPersona = useMemo(() => findAITroupePersona(selectedId), [selectedId])
  const isCurrentOverclock = overclockMemberId === selectedId
  const isCompactDock =
    isCompactPage(location.pathname) || isAuthPage(location.pathname) || mobileViewport
  const avatarUrl = getMascotAssetUrl(mascotAvatarFile(selectedId))
  const activeVideoUrl = getMascotAssetUrl(mascotStateVideoFile(selectedId, healthState))
  const theaterVideoUrl = theaterMember
    ? getMascotAssetUrl(mascotSecretVideoFile(theaterMember.id))
    : ''
  const videoAllowed = !isAuthPage(location.pathname) || authVideoDelayPassed

  const triggerBubblePop = useCallback(() => {
    setBubblePopping(true)
    if (timersRef.current.pop) window.clearTimeout(timersRef.current.pop)
    timersRef.current.pop = window.setTimeout(() => setBubblePopping(false), 260)
  }, [])

  const showContextualTip = useCallback(
    (text: string, action?: AITroupeBubbleAction | null, durationMs = 15_000) => {
      setCustomBubble({ text, action: action ?? null })
      triggerBubblePop()
      if (timersRef.current.customReset) window.clearTimeout(timersRef.current.customReset)
      if (durationMs > 0) {
        timersRef.current.customReset = window.setTimeout(() => setCustomBubble(null), durationMs)
      }
    },
    [triggerBubblePop],
  )

  const clampPosition = useCallback(() => {
    if (typeof window === 'undefined') return
    setPosition((prev) => {
      if (!prev) return prev
      const el = dockRef.current
      const width = el?.offsetWidth || (collapsed ? 136 : 230)
      const height = el?.offsetHeight || (collapsed ? 46 : 230)
      const next = sanitizeDockPosition(prev, width, height)
      if (next.x === prev.x && next.y === prev.y) return prev
      try {
        localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [collapsed])

  // Reset per-character transient states on character change
  useEffect(() => {
    setAvatarFailed(false)
    setVideoFailed(false)
    setVideoReady(false)
    pokeRef.current = { count: 0, lastAt: 0 }
    setOverclockMemberId(null)
    setCustomBubble(null)
    setLineIndex(0)
  }, [selectedId])

  useEffect(() => {
    setVideoFailed(false)
  }, [activeVideoUrl])

  // Auth page delay for looping video so login hero video decodes first
  useEffect(() => {
    if (!shouldMount) return
    if (!isAuthPage(location.pathname)) {
      setAuthVideoDelayPassed(true)
      return
    }
    setAuthVideoDelayPassed(false)
    const id = window.setTimeout(() => setAuthVideoDelayPassed(true), 1200)
    return () => window.clearTimeout(id)
  }, [location.pathname, shouldMount])

  // Auto-collapse on dense workspace / reading / mobile pages + route scene tips
  useEffect(() => {
    if (!shouldMount) return
    const prev = prevPathRef.current
    const curr = location.pathname
    prevPathRef.current = curr
    if (curr === prev) return
    if (isPublicReadingPage(curr) || mobileViewport) {
      setCollapsed(true)
    } else if (isPublicReadingPage(prev)) {
      setCollapsed(loadSavedCollapsed())
    }
    if (!collapsed && !customBubble && Date.now() - lastRouteTipAtRef.current >= ROUTE_TIP_COOLDOWN_MS) {
      const tip = buildRouteSceneTip(currentPersona, curr, isAuthenticated)
      if (tip) {
        lastRouteTipAtRef.current = Date.now()
        showContextualTip(tip.text, tip.action, 14_000)
      }
    }
  }, [
    collapsed,
    currentPersona,
    customBubble,
    isAuthenticated,
    location.pathname,
    mobileViewport,
    shouldMount,
    showContextualTip,
  ])

  // Periodic line rotation when expanded
  useEffect(() => {
    if (!shouldMount || collapsed) return
    const id = window.setInterval(() => {
      setLineIndex((n) => n + 1)
    }, 18_000)
    return () => window.clearInterval(id)
  }, [collapsed, shouldMount])

  // Contextual user greetings (balance top-up, low balance, welcome)
  useEffect(() => {
    if (!shouldMount) return
    if (!isAuthenticated || !user) {
      lastObservedBalanceRef.current = null
      return
    }
    const uid = String(user.id)
    const balance = Number(user.balance ?? 0)
    const displayName = (user.username || user.email?.split('@')[0] || '').trim()

    if (
      lastObservedBalanceRef.current !== null &&
      Number.isFinite(balance) &&
      balance - lastObservedBalanceRef.current >= 0.01
    ) {
      lastObservedBalanceRef.current = balance
      const tip = buildTopUpCelebrationTip(currentPersona, null, balance)
      showContextualTip(tip.text, tip.action, 18_000)
      return
    }
    lastObservedBalanceRef.current = Number.isFinite(balance) ? balance : 0

    if (Number.isFinite(balance) && balance < 5) {
      try {
        const lowKey = `${SESSION_LOW_BAL_PREFIX}${uid}`
        if (sessionStorage.getItem(lowKey) !== '1') {
          sessionStorage.setItem(lowKey, '1')
          const tip = buildLowBalanceTip(currentPersona, balance)
          showContextualTip(tip.text, tip.action, 20_000)
          return
        }
      } catch {
        // ignore
      }
    }

    try {
      const welcomeKey = `${SESSION_WELCOMED_PREFIX}${uid}`
      if (sessionStorage.getItem(welcomeKey) !== '1') {
        sessionStorage.setItem(welcomeKey, '1')
        const tip = buildLoginWelcomeTip(currentPersona, displayName, balance, false)
        showContextualTip(tip.text, tip.action, 16_000)
      }
    } catch {
      // ignore
    }
  }, [currentPersona, isAuthenticated, shouldMount, showContextualTip, user])

  // Global drag, click-outside, escape, resize & explicit top-up event listeners
  useEffect(() => {
    if (!shouldMount) return
    const onPointerMove = (event: PointerEvent) => {
      const d = dragRef.current
      if (!d.active) return
      const dx = event.clientX - d.startX
      const dy = event.clientY - d.startY
      if (!d.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        d.moved = true
        setIsDragging(true)
        setPickerOpen(false)
      }
      if (!d.moved) return
      const el = dockRef.current
      const width = el?.offsetWidth || 160
      const height = el?.offsetHeight || 160
      const maxX = Math.max(EDGE_MARGIN_PX, window.innerWidth - width - EDGE_MARGIN_PX)
      const maxY = Math.max(EDGE_MARGIN_PX, window.innerHeight - height - EDGE_MARGIN_PX)
      setPosition({
        x: Math.round(Math.min(Math.max(EDGE_MARGIN_PX, d.originLeft + dx), maxX)),
        y: Math.round(Math.min(Math.max(EDGE_MARGIN_PX, d.originTop + dy), maxY)),
      })
    }
    const onPointerUp = () => {
      const d = dragRef.current
      if (!d.active) return
      d.active = false
      if (d.moved) {
        setIsDragging(false)
        clampPosition()
        window.setTimeout(() => {
          d.moved = false
        }, 60)
      }
    }
    const onDocClick = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (dockRef.current && target && !dockRef.current.contains(target)) {
        setPickerOpen(false)
        setControlsVisible(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setTheaterMember(null)
      setPickerOpen(false)
    }
    const onResize = () => {
      const nextMob = window.innerWidth <= 640
      setMobileViewport((was) => {
        if (!was && nextMob) setCollapsed(true)
        return nextMob
      })
      clampPosition()
    }
    const onTopUp = (event: Event) => {
      const detail = (event as CustomEvent<AITroupeTopUpDetail>).detail
      if (!detail || !Number.isFinite(detail.amount) || detail.amount < 0.01) return
      const bal = Number(detail.newBalance ?? user?.balance ?? 0)
      const tip = buildTopUpCelebrationTip(currentPersona, detail.amount, bal)
      showContextualTip(tip.text, tip.action, 18_000)
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    window.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onResize, { passive: true })
    window.addEventListener(AI_TROUPE_TOPUP_EVENT, onTopUp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onResize)
      window.removeEventListener(AI_TROUPE_TOPUP_EVENT, onTopUp)
    }
  }, [clampPosition, currentPersona, shouldMount, showContextualTip, user?.balance])

  const startDrag = (event: React.PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    const el = dockRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    dragRef.current = {
      active: true,
      moved: false,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
    }
  }

  const handleCharacterClick = () => {
    if (dragRef.current.moved) return
    setControlsVisible(true)
    setClickBounce(true)
    if (timersRef.current.bounce) window.clearTimeout(timersRef.current.bounce)
    timersRef.current.bounce = window.setTimeout(() => setClickBounce(false), 240)

    const now = Date.now()
    if (now - pokeRef.current.lastAt <= AI_TROUPE_SECRET_WINDOW_MS) {
      pokeRef.current.count += 1
    } else {
      pokeRef.current.count = 1
    }
    pokeRef.current.lastAt = now

    if (pokeRef.current.count >= AI_TROUPE_SECRET_CLICKS_REQUIRED) {
      pokeRef.current = { count: 0, lastAt: 0 }
      const nextSet = new Set(unlockedSecretIds)
      nextSet.add(selectedId)
      setUnlockedSecretIds(nextSet)
      try {
        localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(Array.from(nextSet)))
      } catch {
        // ignore
      }
      setOverclockMemberId(selectedId)
      setCustomBubble({ text: currentPersona.lines.secretUnlocked, action: null })
      triggerBubblePop()
      setPickerOpen(false)
      setTheaterMember(currentPersona)
      return
    }

    if (pokeRef.current.count % 3 === 1) {
      setCustomBubble(null)
      setLineIndex((n) => n + 1)
      triggerBubblePop()
    }
  }

  const currentBubblePayload = useMemo<{ text: string; action: AITroupeBubbleAction | null }>(() => {
    if (customBubble) return customBubble
    const basePool = currentPersona.lines[healthState] || []
    const promoPool = currentPersona.lines.promoGroups || []
    if (healthState === 'healthy' && promoPool.length > 0 && lineIndex % 3 === 2) {
      return {
        text: promoPool[Math.floor(lineIndex / 3) % promoPool.length],
        action: { label: '去看看 →', to: '/catalog' },
      }
    }
    return {
      text: basePool.length > 0 ? basePool[lineIndex % basePool.length] : '',
      action: null,
    }
  }, [currentPersona, customBubble, healthState, lineIndex])

  const cloudWrapStyle = useMemo<React.CSSProperties>(() => {
    const text = currentBubblePayload.text || ''
    let weighted = 0
    for (const ch of text) weighted += ch.charCodeAt(0) > 127 ? 1 : 0.58
    let targetWidth = 240
    if (weighted > 30) targetWidth = 332
    else if (weighted > 22) targetWidth = 304
    else if (weighted > 14) targetWidth = 272
    return { width: `${targetWidth}px` }
  }, [currentBubblePayload.text])

  const dockStyle = useMemo<React.CSSProperties>(() => {
    if (!position) {
      if (mobileViewport && isAuthPage(location.pathname)) {
        return { right: '12px', bottom: 'max(12px, env(safe-area-inset-bottom))' }
      }
      if (isCompactDock && collapsed) {
        return { right: '12px', bottom: mobileViewport ? '94px' : '14px' }
      }
      return { right: `${EDGE_MARGIN_PX + 6}px`, bottom: mobileViewport ? '94px' : `${EDGE_MARGIN_PX + 6}px` }
    }
    return { left: `${position.x}px`, top: `${position.y}px`, right: 'auto', bottom: 'auto' }
  }, [collapsed, isCompactDock, location.pathname, mobileViewport, position])

  const pickerPlacementClass = useMemo(() => {
    if (typeof window === 'undefined') return 'place-left place-top'
    const rect = dockRef.current?.getBoundingClientRect()
    const leftSide = rect ? rect.left < window.innerWidth * 0.42 : false
    const topSide = rect ? rect.top < 280 : false
    return `${leftSide ? 'place-right' : 'place-left'} ${topSide ? 'place-bottom' : 'place-top'}`
  }, [pickerOpen, position])

  const moodLabel = isCurrentOverclock
    ? '超频觉醒 ✦'
    : healthState === 'outage'
      ? '备池抢修中'
      : healthState === 'degraded'
        ? '调度护航中'
        : '全绿值班中'

  if (!shouldMount || typeof document === 'undefined') return null

  return createPortal(
    <>
      <div
        ref={dockRef}
        data-testid="ai-troupe-mascot-dock"
        className={`ai-troupe-dock${collapsed ? ' is-collapsed' : ''}${isDragging ? ' is-dragging' : ''}${isCurrentOverclock ? ' is-overclock' : ''}${controlsVisible || pickerOpen ? ' is-controls-open' : ''}`}
        style={dockStyle}
        onPointerEnter={() => {
          if (timersRef.current.hoverLeave) window.clearTimeout(timersRef.current.hoverLeave)
          setControlsVisible(true)
        }}
        onPointerLeave={() => {
          if (pickerOpen) return
          timersRef.current.hoverLeave = window.setTimeout(() => setControlsVisible(false), 220)
        }}
      >
        {collapsed ? (
          <button
            type="button"
            className={`ai-troupe-collapsed-pill${isCompactDock ? ' is-compact' : ''}`}
            aria-label={`呼出 ${currentPersona.name}`}
            title={`呼出 ${currentPersona.name}（可拖动位置）`}
            onPointerDown={startDrag}
            onClick={() => {
              if (dragRef.current.moved) return
              setCollapsed(false)
              setControlsVisible(false)
              try {
                localStorage.setItem(STORAGE_COLLAPSED_KEY, '0')
              } catch {
                // ignore
              }
              requestAnimationFrame(() => clampPosition())
            }}
          >
            {!avatarFailed ? (
              <img
                src={avatarUrl}
                alt={currentPersona.name}
                className="ai-troupe-collapsed-avatar"
                draggable={false}
                onError={() => setAvatarFailed(true)}
              />
            ) : (
              <span
                className="ai-troupe-collapsed-avatar ai-troupe-avatar-fallback is-mini"
                style={{ '--persona-accent': currentPersona.accent } as React.CSSProperties}
                aria-hidden="true"
              >
                {currentPersona.name.slice(0, 1)}
              </span>
            )}
            <span className={`ai-troupe-status-dot mood-${healthState}`} aria-hidden="true" />
            <span className="ai-troupe-collapsed-text">呼出 {currentPersona.name}</span>
          </button>
        ) : (
          <div className="ai-troupe-expanded">
            <div
              className={`ai-troupe-cloud-wrap${bubblePopping ? ' is-popping' : ''}`}
              style={cloudWrapStyle}
              onPointerDown={startDrag}
            >
              <div
                className="ai-troupe-name-sticker"
                style={{ '--sticker-accent': currentPersona.accent } as React.CSSProperties}
              >
                <span className={`ai-troupe-status-dot mood-${healthState}`} aria-hidden="true" />
                <span className="ai-troupe-sticker-text">
                  {currentPersona.name} · {moodLabel}
                </span>
              </div>
              <span className="ai-troupe-sparkle sparkle-a" aria-hidden="true">✦</span>
              <span className="ai-troupe-sparkle sparkle-b" aria-hidden="true">✧</span>
              <div className="ai-troupe-cloud-body">
                <svg
                  className="ai-troupe-cloud-svg"
                  viewBox="0 0 320 160"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className="ai-troupe-cloud-path"
                    d="M52 134 C22 136 8 118 10 92 C11 72 20 56 35 47 C36 22 62 12 92 18 C103 20 112 24 119 28 C134 10 176 8 198 24 C204 28 208 29 213 27 C232 14 268 18 282 40 C285 45 288 47 292 49 C308 58 314 78 310 100 C306 122 288 136 262 134 C246 146 216 148 194 138 C174 148 144 148 124 138 C102 148 72 146 52 134 Z"
                  />
                </svg>
                <div className="ai-troupe-cloud-inner">
                  <p
                    className="ai-troupe-cloud-text"
                    role="button"
                    tabIndex={0}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (dragRef.current.moved) return
                      setCustomBubble(null)
                      setLineIndex((n) => n + 1)
                      triggerBubblePop()
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        e.stopPropagation()
                        setCustomBubble(null)
                        setLineIndex((n) => n + 1)
                        triggerBubblePop()
                      }
                    }}
                  >
                    {currentBubblePayload.text}
                  </p>
                  {currentBubblePayload.action ? (
                    <button
                      type="button"
                      className="ai-troupe-cloud-cta"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (dragRef.current.moved) return
                        void navigate(currentBubblePayload.action!.to)
                      }}
                    >
                      {currentBubblePayload.action.label}
                    </button>
                  ) : null}
                </div>
              </div>
              <span className="ai-troupe-tail tail-lg" aria-hidden="true" />
              <span className="ai-troupe-tail tail-sm" aria-hidden="true" />
            </div>

            <div
              className="ai-troupe-stage"
              role="button"
              tabIndex={0}
              aria-label={currentPersona.name}
              style={{ '--persona-accent': currentPersona.accent } as React.CSSProperties}
              onPointerDown={startDrag}
              onClick={handleCharacterClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleCharacterClick()
                }
              }}
            >
              {isCurrentOverclock ? <span className="ai-troupe-overclock-ring" aria-hidden="true" /> : null}
              <div className={`ai-troupe-avatar-orb${clickBounce ? ' is-bouncing' : ''}`}>
                {!avatarFailed ? (
                  <img
                    src={avatarUrl}
                    alt={currentPersona.name}
                    className="ai-troupe-video ai-troupe-avatar-base"
                    decoding="async"
                    draggable={false}
                    onError={() => setAvatarFailed(true)}
                  />
                ) : (
                  <div
                    className="ai-troupe-video ai-troupe-avatar-base ai-troupe-avatar-fallback"
                    style={{ '--persona-accent': currentPersona.accent } as React.CSSProperties}
                    role="img"
                    aria-label={currentPersona.name}
                  >
                    <span>{currentPersona.name.slice(0, 1)}</span>
                  </div>
                )}
                {videoAllowed && !videoFailed ? (
                  <video
                    key={activeVideoUrl}
                    className={`ai-troupe-video ai-troupe-video-overlay${videoReady ? ' is-ready' : ''}`}
                    src={activeVideoUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="metadata"
                    onLoadedData={() => setVideoReady(true)}
                    onCanPlay={() => setVideoReady(true)}
                    onError={() => setVideoFailed(true)}
                  />
                ) : null}
              </div>

              <div
                className="ai-troupe-hover-pill"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="ai-troupe-pill-btn"
                  title="切换 AI 天团成员"
                  onClick={() => {
                    setPickerOpen((v) => !v)
                    setControlsVisible(true)
                  }}
                >
                  <span className="ai-troupe-pill-spark" aria-hidden="true">✦</span>
                  <span>AI 天团</span>
                </button>
                <span className="ai-troupe-pill-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="ai-troupe-pill-collapse"
                  title="收起看板娘"
                  aria-label="收起看板娘"
                  onClick={() => {
                    setPickerOpen(false)
                    setControlsVisible(false)
                    setCollapsed(true)
                    try {
                      localStorage.setItem(STORAGE_COLLAPSED_KEY, '1')
                    } catch {
                      // ignore
                    }
                    requestAnimationFrame(() => clampPosition())
                  }}
                >
                  —
                </button>
              </div>
            </div>

            {pickerOpen ? (
              <div
                className={`ai-troupe-picker ${pickerPlacementClass}`}
                role="dialog"
                aria-label="选择 AI 天团值班角色"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <header className="ai-troupe-picker-head">
                  <div>
                    <p className="ai-troupe-picker-title">AI 天团</p>
                    <p className="ai-troupe-picker-sub">
                      {pinnedMemberId ? `已固定：${currentPersona.name}` : '8 位成员全站陪伴值班'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className={`ai-troupe-pin-btn${pinnedMemberId ? ' is-pinned' : ''}`}
                      aria-pressed={Boolean(pinnedMemberId)}
                      onClick={() => setPinnedMember(pinnedMemberId ? '' : selectedId)}
                    >
                      {pinnedMemberId ? '已固定' : '固定角色'}
                    </button>
                    <button
                      type="button"
                      className="ai-troupe-picker-close"
                      aria-label="关闭选人面板"
                      onClick={() => setPickerOpen(false)}
                    >
                      ✕
                    </button>
                  </div>
                </header>

                <div className="ai-troupe-picker-grid">
                  {AI_TROUPE_PERSONAS.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className={`ai-troupe-member-card${member.id === selectedId ? ' is-active' : ''}`}
                      style={{ '--member-accent': member.accent } as React.CSSProperties}
                      onClick={() => {
                        setSelectedMember(member.id)
                        setPickerOpen(false)
                      }}
                    >
                      {unlockedSecretIds.has(member.id) ? (
                        <span className="ai-troupe-member-star" title="已解锁专属彩蛋映像">✦</span>
                      ) : null}
                      <img
                        src={getMascotAssetUrl(mascotAvatarFile(member.id))}
                        alt={member.name}
                        className="ai-troupe-member-avatar"
                        loading="lazy"
                        draggable={false}
                      />
                      <span className="ai-troupe-member-name">{member.name}</span>
                    </button>
                  ))}
                </div>

                <footer className="ai-troupe-picker-foot">
                  <div>
                    <p className="ai-troupe-picker-role">{currentPersona.roleTitle}</p>
                    <p className="ai-troupe-picker-tagline">{currentPersona.tagline}</p>
                  </div>
                  {unlockedSecretIds.has(selectedId) ? (
                    <button
                      type="button"
                      className="ai-troupe-rewatch-btn"
                      onClick={() => {
                        setPickerOpen(false)
                        setTheaterMember(currentPersona)
                      }}
                    >
                      ✦ 重温隐藏映像
                    </button>
                  ) : null}
                </footer>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {theaterMember ? (
        <div
          className="ai-troupe-theater-backdrop"
          style={{ zIndex: 2225 }}
          role="dialog"
          aria-modal="true"
          aria-label={theaterMember.secretTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) setTheaterMember(null)
          }}
        >
          <div className="ai-troupe-theater-modal">
            <header className="ai-troupe-theater-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <img
                  src={getMascotAssetUrl(mascotAvatarFile(theaterMember.id))}
                  alt={theaterMember.name}
                  style={{ width: 36, height: 36, borderRadius: 999, objectFit: 'cover' }}
                />
                <div style={{ minWidth: 0 }}>
                  <p className="ai-troupe-theater-eyebrow">✦ SECRET ARCHIVE UNLOCKED</p>
                  <h3 className="ai-troupe-theater-title">{theaterMember.secretTitle}</h3>
                </div>
              </div>
              <button
                type="button"
                className="ai-troupe-theater-close"
                aria-label="关闭放映厅"
                onClick={() => setTheaterMember(null)}
              >
                ✕
              </button>
            </header>

            <div className="ai-troupe-theater-video-shell">
              <video
                key={theaterVideoUrl}
                ref={theaterVideoRef}
                className="ai-troupe-theater-video"
                src={theaterVideoUrl}
                poster={getMascotAssetUrl(mascotAvatarFile(theaterMember.id))}
                controls
                autoPlay
                playsInline
              />
            </div>

            <footer className="ai-troupe-theater-foot">
              <p style={{ margin: 0, fontSize: 12, opacity: 0.8 }}>{theaterMember.secretSubtitle}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  className="ai-troupe-theater-action"
                  onClick={() => {
                    const el = theaterVideoRef.current
                    if (!el) return
                    el.currentTime = 0
                    void el.play().catch(() => {})
                  }}
                >
                  重播
                </button>
                <button
                  type="button"
                  className="ai-troupe-theater-action is-primary"
                  onClick={() => setTheaterMember(null)}
                >
                  收起珍藏
                </button>
              </div>
            </footer>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  )
}
