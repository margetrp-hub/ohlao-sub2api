/**
 * / & /home — Main site "宣纸实体手卷 · Museum-Grade Physical Horizontal Handscroll" + 4 Subsite themes.
 * Uses real studio raster materials (Hetian jade + zitan rosewood rollers, Song silk brocade,
 * handmade Xuan paper, Song ink-wash panorama), zero-reflow GPU scroll physics, lazy offscreen-unloading
 * <HomeFilm>, interactive live <GatewayConstellation>, and dynamic site/API configuration.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Braces,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Layers3,
  Plus,
  ReceiptText,
  RotateCcw,
  Route,
  Rows3,
  ShieldCheck,
  SquareTerminal,
} from 'lucide-react'
import { UiDialog } from '@ai-design-system/react/primitives'
import { PublicSiteLayout } from '@/app/PublicSiteLayout'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { ModelIcon } from '@/components/ModelIcon'
import { PublicCopy } from '@/components/PublicCopy'
import { monitorDomain } from '@/api/domains/monitor'
import { resolveApiBase } from '@/api/domains/siteConfig'
import { resolveBrandName, resolveRuntimeOrigin } from '@/config/brand'
import { assistantDownloads } from '@/features/docs/content/docGuides'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { HomeProviderMarks } from './HomeProviderMarks'
import { PublicStreamDemo, type DemoId } from './PublicStreamDemo'
import { GatewayConstellation } from './GatewayConstellation'

import coilFinialTopImg from '@/assets/handscroll/coil-finial-top.webp'
import coilDrumTopImg from '@/assets/handscroll/coil-drum-top.webp'
import coilDrumBodyImg from '@/assets/handscroll/coil-drum-body.webp'
import coilDrumBottomImg from '@/assets/handscroll/coil-drum-bottom.webp'
import coilFinialBottomImg from '@/assets/handscroll/coil-finial-bottom.webp'
import brocadeSilkImg from '@/assets/handscroll/brocade-silk.webp'
import xuanPaperImg from '@/assets/handscroll/xuan-paper.webp'
import songLandscapeImg from '@/assets/handscroll/song-landscape.webp'

const CLIENTS = [
  { id: 'codex', name: 'Codex', icon: 'gpt', protocol: 'Responses', title: '在 Codex 里添加网关', hint: '用 ChatGPT 账号登录 Codex，在「设置 → 模型提供商」中添加网关。选择 API key 验证，环境变量栏只填变量名。', hintEn: 'In Settings → Model providers, add a gateway with API key authentication.', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'claude-code', name: 'Claude Code', icon: 'claude', protocol: 'Messages', title: '配置 Claude Code', hint: '将下方根地址设为 ANTHROPIC_BASE_URL，再用下面的环境变量保存密钥。重新打开终端，运行 claude。', hintEn: 'Set ANTHROPIC_BASE_URL and store your key in ANTHROPIC_AUTH_TOKEN.', env: 'ANTHROPIC_AUTH_TOKEN', versioned: false },
  { id: 'gemini-cli', name: 'Gemini CLI', icon: 'gemini', protocol: 'Gemini', title: '配置 Gemini CLI', hint: '将下方根地址设为 GOOGLE_GEMINI_BASE_URL，在本机设置密钥环境变量，然后运行 gemini。', hintEn: 'Set GOOGLE_GEMINI_BASE_URL and GEMINI_API_KEY, then run gemini.', env: 'GEMINI_API_KEY', versioned: false },
  { id: 'opencode', name: 'OpenCode', icon: '', protocol: 'OpenAI', title: '配置 OpenCode', hint: '选择 OpenAI 兼容协议，将下方地址填入 options.baseURL，使用 {env:SUB2API_API_KEY} 引用本机密钥。', hintEn: 'Select OpenAI-compatible provider and set options.baseURL.', env: 'SUB2API_API_KEY', versioned: true },
  { id: 'sdk-tools', name: 'SDK', icon: '', protocol: 'OpenAI', title: '连接 OpenAI SDK', hint: '将客户端的 baseURL（Python 中为 base_url）设为下方地址。在本机设置密钥，从环境变量读取并传给客户端。', hintEn: 'Set baseURL / base_url to the address below and pass your API key.', env: 'SUB2API_API_KEY', versioned: true },
] as const

const STORIES: Record<DemoId, { zh: [string, string, string, string]; en: [string, string, string, string] }> = {
  code: {
    zh: ['从第一行代码，', '到', '产品上线', '一把 API 密钥，连接 GPT、Claude 和 Gemini。在 Codex 里写代码，用熟悉的 SDK 把流式对话接进产品。'],
    en: ['One API.', 'Build ', 'with AI', 'Connect GPT, Claude and Gemini with one key. Write code in Codex and add streaming replies to your app with your existing SDK.'],
  },
  chat: {
    zh: ['把复杂的问题，', '聊个', '明白', '同一个问题，交给不同模型来回答。用流式对话边读边想，再追问一句，让它换个更贴近日常的例子。'],
    en: ['One API.', 'Clear ', 'answers', 'Ask different models the same question. Read along as the answer streams in, then ask for an everyday example.'],
  },
  image: {
    zh: ['把一座城，', '写进', '一张海报', '给出城市、地标和喜欢的年代。让模型把滨海湾的天际线画进字母，再用参考图调整构图和色彩。'],
    en: ['One API.', 'A city ', 'in type', 'Name a city, its landmarks and an era. Draw the skyline inside the letters, then refine the palette with a reference image.'],
  },
  video: {
    zh: ['给一帧夕阳，', '添一段', '运镜', '从一张图或一句话开始。让镜头缓缓穿过山门，给湖面添几道涟漪，再调一调光影和节奏。'],
    en: ['One API.', 'Set it ', 'in motion', 'Begin with an image or a line of text. Guide the camera through a stone arch and let ripples catch the last light.'],
  },
}

const SCROLL_CHAPTERS = [
  { id: 'cover', no: '01', seal: '壹', zh: '启程', en: 'Gateway' },
  { id: 'tools', no: '02', seal: '贰', zh: '接入', en: 'Workbench' },
  { id: 'media', no: '03', seal: '叁', zh: '造像', en: 'Media' },
  { id: 'features', no: '04', seal: '肆', zh: '洞见', en: 'Telemetry' },
  { id: 'about', no: '05', seal: '伍', zh: '星图', en: 'Orbit' },
  { id: 'philosophy', no: '06', seal: '陆', zh: '哲思', en: 'Freedom' },
] as const

const SCROLL_MODE_KEY = 'ohlao_home_layout_mode'

/**
 * Analytical critically-damped 2nd-order spring step (100% framerate-independent 60/120/240Hz).
 * Smooth continuous acceleration from frame 1 (zero lag/deadzone) with bounded velvet velocity
 * so the handscroll glides serenely like heavy silk over a museum table — never rushed, never jerky.
 */
function stepSilkSpring(
  x: number,
  v: number,
  target: number,
  omega: number,
  maxSpeed: number,
  dt: number,
): [number, number] {
  const disp = x - target
  const exp = Math.exp(-omega * dt)
  const rawNextX = target + (disp + (v + omega * disp) * dt) * exp
  let nextV = (v - (v + omega * disp) * omega * dt) * exp
  const maxStep = maxSpeed * dt
  let nextX = rawNextX
  if (Math.abs(rawNextX - x) > maxStep) {
    nextX = x + Math.sign(rawNextX - x) * maxStep
    nextV = Math.sign(rawNextX - x) * maxSpeed
  } else if (Math.abs(nextV) > maxSpeed) {
    nextV = Math.sign(nextV) * maxSpeed
  }
  return [nextX, nextV]
}

/**
 * Compute vertical reading stops across chapters (1:1 port of Vue useHomePaging.chapterStops).
 * Normal 1-screen chapters land cleanly on each chapter top; tall chapters get comfortable mid-stops.
 */
function computeVerticalStops(tops: number[], viewport: number, end: number): number[] {
  const stops: number[] = [0]
  for (const top of [...tops, end]) {
    const y = Math.min(end, Math.max(0, top))
    let last = stops[stops.length - 1]
    while (viewport > 0 && y - last > viewport + 96) {
      last += Math.min(viewport * 0.85, y - last - viewport)
      stops.push(last)
    }
    if (y > last + 4) stops.push(y)
  }
  if (stops.length > 2 && end - stops[stops.length - 2] < 48) stops.splice(-2, 1)
  return stops
}

/**
 * Serene, unhurried museum S-curve for vertical chapter turns (graceful launch, calm cruise, feather settle).
 */
function easeVerticalSilk(t: number): number {
  const sine = -(Math.cos(Math.PI * t) - 1) / 2
  const cubic = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
  return sine * 0.65 + cubic * 0.35
}

function canNestedCodeScroll(target: EventTarget | null, dir: number): boolean {
  if (!(target instanceof Element)) return false
  const nested = target.closest('.demo-code, .demo-chat')
  if (!nested) return false
  return dir > 0
    ? nested.scrollTop + nested.clientHeight < nested.scrollHeight - 2
    : nested.scrollTop > 2
}

/**
 * 1:1 performance port of Vue PublicHomeFilm.vue:
 * Only decodes & plays video when its chapter is active AND visible in viewport (after 240ms roll settle),
 * releasing the video src immediately when offscreen so 0 background MP4 decoders ever compete with scroll FPS.
 */
function HomeFilm({
  src,
  poster,
  active,
}: {
  src: string
  poster: string
  active: boolean
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const visibleRef = useRef(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let timer: number | undefined
    const reducedMq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null

    const clearTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer)
        timer = undefined
      }
    }
    const release = () => {
      clearTimer()
      if (!video.hasAttribute('src')) return
      try {
        video.pause?.()
      } catch {
        // Ignore non-media test DOMs
      }
      video.removeAttribute('src')
      try {
        video.load?.()
      } catch {
        // Ignore non-media test DOMs
      }
    }
    const sync = () => {
      if (!active || !visibleRef.current || document.hidden || reducedMq?.matches) {
        release()
        return
      }
      clearTimer()
      timer = window.setTimeout(() => {
        timer = undefined
        if (!active || !visibleRef.current || document.hidden || reducedMq?.matches) return
        if (!video.hasAttribute('src')) video.src = src
        try {
          const playPromise = video.play?.()
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              // Keep poster crisp if autoplay is blocked
            })
          }
        } catch {
          // Keep poster crisp in headless / test DOMs
        }
      }, 240)
    }

    let observer: IntersectionObserver | undefined
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        ([entry]) => {
          visibleRef.current = Boolean(entry?.isIntersecting && entry.intersectionRatio >= 0.15)
          sync()
        },
        { threshold: 0.15 },
      )
      observer.observe(video)
    } else {
      visibleRef.current = active
      sync()
    }

    document.addEventListener('visibilitychange', sync)
    reducedMq?.addEventListener?.('change', sync)
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reducedMq?.removeEventListener?.('change', sync)
      release()
    }
  }, [active, src])

  return (
    <video
      ref={videoRef}
      poster={poster}
      preload="none"
      muted
      loop
      playsInline
      aria-hidden="true"
    />
  )
}

export function HomePage() {
  const { locale } = useLocale()
  const zh = locale === 'zh'
  const isSubsite = useAppStore((s) => s.isSubsite)
  const siteName = useAppStore((s) => s.siteName)
  const apiBaseUrl = useAppStore((s) => s.apiBaseUrl)
  const subsiteHomeTheme = useAppStore((s) => s.subsiteHomeTheme)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  const brandName = useMemo(
    () => resolveBrandName(siteName, undefined, isSubsite),
    [isSubsite, siteName],
  )

  const [demo, setDemo] = useState<DemoId>('code')
  const [selectedClient, setSelectedClient] = useState(0)
  const [downloadOpen, setDownloadOpen] = useState(false)

  const [preferredMode, setPreferredMode] = useState<'scroll' | 'vertical'>(() => {
    try {
      const saved = localStorage.getItem(SCROLL_MODE_KEY)
      if (saved === 'vertical' || saved === 'scroll') return saved
    } catch {
      // ignore
    }
    return 'vertical'
  })
  const [isDesktopViewport, setIsDesktopViewport] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(min-width: 1024px)').matches
  })
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  const [isCoarsePointer, setIsCoarsePointer] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(pointer: coarse)').matches
  })
  const [activeChapter, setActiveChapter] = useState(0)
  const [isDragging, setIsDragging] = useState(false)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const railRef = useRef<HTMLDivElement | null>(null)
  const leftDrumRef = useRef<HTMLSpanElement | null>(null)
  const rightDrumRef = useRef<HTMLSpanElement | null>(null)
  const leftFinialTopRef = useRef<HTMLSpanElement | null>(null)
  const leftFinialBotRef = useRef<HTMLSpanElement | null>(null)
  const rightFinialTopRef = useRef<HTMLSpanElement | null>(null)
  const rightFinialBotRef = useRef<HTMLSpanElement | null>(null)
  const landscapeRef = useRef<HTMLImageElement | null>(null)
  const progressInkRef = useRef<HTMLSpanElement | null>(null)
  const plateRefs = useRef<Array<HTMLElement | null>>([])
  const activeChapterRef = useRef(0)

  const physicsRef = useRef({
    x: 0,
    v: 0,
    target: 0,
    omega: 2.8,
    maxSpeed: 880,
    lastTs: 0,
    raf: 0,
    settleTimer: 0,
  })
  const gestureRef = useRef({
    anchorChapter: 0,
    accumRaw: 0,
    lastWheelTs: 0,
    committedUntil: 0,
    committedDir: 0,
  })
  const dragRef = useRef({
    active: false,
    startX: 0,
    startTarget: 0,
    lastClientX: 0,
    lastTime: 0,
    releaseVelocity: 0,
    moved: false,
  })

  const scrollPaintingActive = !isSubsite && preferredMode === 'scroll' && isDesktopViewport

  const toggleLayoutMode = useCallback(() => {
    setPreferredMode((prev) => {
      const next = prev === 'scroll' ? 'vertical' : 'scroll'
      try {
        localStorage.setItem(SCROLL_MODE_KEY, next)
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(min-width: 1024px)')
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const pointerMq = window.matchMedia('(pointer: coarse)')
    const update = () => setIsDesktopViewport(mq.matches)
    const updateMotion = () => setPrefersReducedMotion(motionMq.matches)
    const updatePointer = () => setIsCoarsePointer(pointerMq.matches)
    update()
    updateMotion()
    updatePointer()
    mq.addEventListener?.('change', update)
    motionMq.addEventListener?.('change', updateMotion)
    pointerMq.addEventListener?.('change', updatePointer)
    return () => {
      mq.removeEventListener?.('change', update)
      motionMq.removeEventListener?.('change', updateMotion)
      pointerMq.removeEventListener?.('change', updatePointer)
    }
  }, [])

  const telemetryQuery = useQuery({
    queryKey: ['public-home-telemetry'],
    enabled: !isSubsite,
    queryFn: ({ signal }) => monitorDomain.getTelemetryOverview(signal).catch(() => null),
    staleTime: 60_000,
  })

  useEffect(() => {
    if (isSubsite && subsiteHomeTheme === 'custom') {
      const raw = String(publicSettings?.subsite_home_custom_url || '').trim()
      if (raw && typeof window !== 'undefined') {
        try {
          const parsed = new URL(raw)
          if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() !== window.location.hostname.toLowerCase()) {
            window.location.replace(parsed.toString())
          }
        } catch {
          // stay on safe fallback
        }
      }
    }
  }, [isSubsite, publicSettings?.subsite_home_custom_url, subsiteHomeTheme])

  // Direct leaf-node GPU-compositor updates (ZERO CSS custom-property writes on ancestor -> 0 subtree Style Recalc!)
  const applyFrameToDom = useCallback((posX: number, maxScroll: number, pageW: number) => {
    if (railRef.current) {
      railRef.current.style.transform = `translate3d(${(-posX).toFixed(3)}px, 0, 0)`
    }
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, posX / maxScroll)) : 0
    const leftScale = 0.56 + progress * 0.44
    const rightScale = 1.0 - progress * 0.44

    if (leftDrumRef.current) {
      leftDrumRef.current.style.transform = `scaleX(${leftScale.toFixed(4)})`
    }
    if (rightDrumRef.current) {
      rightDrumRef.current.style.transform = `scaleX(${rightScale.toFixed(4)})`
    }
    const leftFinialTx = `translate3d(${((1 - leftScale) * 35).toFixed(2)}px, 0, 0)`
    if (leftFinialTopRef.current) leftFinialTopRef.current.style.transform = leftFinialTx
    if (leftFinialBotRef.current) leftFinialBotRef.current.style.transform = leftFinialTx

    const rightFinialTx = `translate3d(${((rightScale - 1) * 35).toFixed(2)}px, 0, 0)`
    if (rightFinialTopRef.current) rightFinialTopRef.current.style.transform = rightFinialTx
    if (rightFinialBotRef.current) rightFinialBotRef.current.style.transform = rightFinialTx

    if (landscapeRef.current) {
      landscapeRef.current.style.transform = `translate3d(${(-progress * 24).toFixed(3)}%, 0, 0)`
    }
    if (progressInkRef.current) {
      progressInkRef.current.style.transform = `scaleX(${Math.max(0.03, progress).toFixed(4)})`
    }

    if (pageW > 0) {
      // Continuous scroll-coupled calligraphic reveal via direct DOM attribute (0 React re-renders!)
      // Trigger once the chapter enters the central 48% reading focal zone so text visibly unfurls in front of the eye!
      for (let i = 0; i < SCROLL_CHAPTERS.length; i++) {
        const plate = plateRefs.current[i]
        if (!plate) continue
        if (prefersReducedMotion) {
          plate.dataset.reveal = 'in'
          continue
        }
        const dist = Math.abs(i * pageW - posX)
        const cur = plate.dataset.reveal
        if (!cur) {
          plate.dataset.reveal = dist < pageW * 0.48 ? 'in' : 'out'
        } else if (cur !== 'in' && dist < pageW * 0.48) {
          plate.dataset.reveal = 'in'
        } else if (cur === 'in' && dist > pageW * 0.96) {
          plate.dataset.reveal = 'out'
        }
      }

      const idx = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, Math.round(posX / pageW)))
      if (activeChapterRef.current !== idx) {
        activeChapterRef.current = idx
        setActiveChapter(idx)
      }
    }
  }, [prefersReducedMotion])

  const clearSettleTimer = useCallback(() => {
    const p = physicsRef.current
    if (p.settleTimer) {
      window.clearTimeout(p.settleTimer)
      p.settleTimer = 0
    }
  }, [])

  const stopPhysicsLoop = useCallback(() => {
    const p = physicsRef.current
    if (p.raf) {
      cancelAnimationFrame(p.raf)
      p.raf = 0
    }
    p.lastTs = 0
    clearSettleTimer()
  }, [clearSettleTimer])

  const ensurePhysicsLoop = useCallback(() => {
    const p = physicsRef.current
    if (p.raf) return

    const step = (now: number) => {
      const track = trackRef.current
      if (!track) {
        p.raf = 0
        p.lastTs = 0
        return
      }
      const pageW = Math.max(1, track.clientWidth)
      const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
      p.target = Math.min(maxScroll, Math.max(0, p.target))

      const dt = p.lastTs ? Math.min(0.033, Math.max(0.001, (now - p.lastTs) / 1000)) : 1 / 60
      p.lastTs = now

      const [nextX, nextV] = stepSilkSpring(p.x, p.v, p.target, p.omega, p.maxSpeed, dt)
      p.x = Math.min(maxScroll, Math.max(0, nextX))
      p.v = nextV

      const settled = Math.abs(p.x - p.target) < 0.35 && Math.abs(p.v) < 2.2
      if (settled) {
        p.x = p.target
        p.v = 0
        p.raf = 0
        p.lastTs = 0
        applyFrameToDom(p.x, maxScroll, pageW)
        return
      }

      applyFrameToDom(p.x, maxScroll, pageW)
      p.raf = requestAnimationFrame(step)
    }

    p.lastTs = performance.now()
    p.raf = requestAnimationFrame(step)
  }, [applyFrameToDom])

  const rollToChapter = useCallback(
    (targetIdx: number, customOmega?: number) => {
      const clamped = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, targetIdx))
      if (!scrollPaintingActive) {
        const plate = plateRefs.current[clamped]
        if (plate && typeof window !== 'undefined') {
          const headerH = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 0
          const targetTop = Math.max(0, window.scrollY + plate.getBoundingClientRect().top - headerH)
          const startY = window.scrollY
          const deltaY = targetTop - startY
          if (prefersReducedMotion || Math.abs(deltaY) < 2) {
            window.scrollTo({ top: targetTop, behavior: 'instant' })
          } else {
            const dur = Math.min(1480, Math.max(1150, 1080 + Math.abs(deltaY) * 0.24))
            const began = performance.now()
            const step = (now: number) => {
              const t = Math.min(1, Math.max(0, (now - began) / dur))
              window.scrollTo({ top: startY + deltaY * easeVerticalSilk(t), behavior: 'instant' })
              if (t < 1) requestAnimationFrame(step)
            }
            requestAnimationFrame(step)
          }
        }
        activeChapterRef.current = clamped
        setActiveChapter(clamped)
        return
      }

      const track = trackRef.current
      if (!track) return
      const pageW = Math.max(1, track.clientWidth)
      const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
      const p = physicsRef.current

      clearSettleTimer()
      const g = gestureRef.current
      g.anchorChapter = clamped
      g.accumRaw = 0
      g.committedDir = Math.sign(clamped * pageW - p.x)
      g.committedUntil = performance.now() + 920

      p.target = Math.min(maxScroll, clamped * pageW)
      if (prefersReducedMotion) {
        stopPhysicsLoop()
        p.x = p.target
        p.v = 0
        applyFrameToDom(p.x, maxScroll, pageW)
        return
      }
      // Calm, unhurried museum handscroll glide (never frantic!)
      p.omega = customOmega ?? 2.05
      p.maxSpeed = 860
      ensurePhysicsLoop()
    },
    [applyFrameToDom, clearSettleTimer, ensurePhysicsLoop, prefersReducedMotion, scrollPaintingActive, stopPhysicsLoop],
  )

  useEffect(() => {
    const track = trackRef.current
    if (!scrollPaintingActive || !track) return

    const snapToCurrent = () => {
      const pageW = Math.max(1, track.clientWidth)
      const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
      const x = Math.min(maxScroll, activeChapterRef.current * pageW)
      const p = physicsRef.current
      p.x = x
      p.target = x
      p.v = 0
      gestureRef.current.anchorChapter = activeChapterRef.current
      applyFrameToDom(x, maxScroll, pageW)
    }

    const scheduleCleanSpreadSettle = (lastDir: number) => {
      clearSettleTimer()
      physicsRef.current.settleTimer = window.setTimeout(() => {
        physicsRef.current.settleTimer = 0
        if (dragRef.current.active || !trackRef.current) return
        const pageW = Math.max(1, trackRef.current.clientWidth)
        const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
        const p = physicsRef.current
        const g = gestureRef.current
        const anchorX = g.anchorChapter * pageW
        const travel = (p.target - anchorX) * lastDir

        // Always resolve cleanly to an exact full spread (NEVER stop cut halfway between two chapters!)
        let destIdx = g.anchorChapter
        if (travel >= pageW * 0.2) {
          destIdx = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, g.anchorChapter + lastDir))
        } else {
          destIdx = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, Math.round(p.target / pageW)))
        }
        g.anchorChapter = destIdx
        g.accumRaw = 0
        const aligned = Math.min(maxScroll, destIdx * pageW)
        if (Math.abs(p.x - aligned) > 1 || Math.abs(p.target - aligned) > 1) {
          p.target = aligned
          p.omega = 2.0
          p.maxSpeed = 760
          ensurePhysicsLoop()
        }
      }, 420)
    }

    const onWheel = (event: WheelEvent) => {
      if (
        downloadOpen ||
        event.defaultPrevented ||
        !event.cancelable ||
        event.ctrlKey ||
        event.metaKey ||
        !(event.target instanceof Element) ||
        event.target.closest('input, textarea, select, [contenteditable], [role="dialog"], [aria-modal="true"], nav.is-open')
      ) {
        return
      }

      const raw =
        Math.abs(event.deltaX) > Math.abs(event.deltaY)
          ? event.deltaX
          : event.deltaY * (event.deltaMode === 0 ? 1 : 32)
      if (Math.abs(raw) < 0.5) return
      const dir = Math.sign(raw)

      if (Math.abs(event.deltaY) >= Math.abs(event.deltaX) && canNestedCodeScroll(event.target, dir)) {
        return
      }

      event.preventDefault()

      const pageW = Math.max(1, track.clientWidth)
      const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
      const p = physicsRef.current
      const g = gestureRef.current
      const now = performance.now()

      // Ignore trailing inertia ticks right after we already committed to the next spread in the same direction
      if (now < g.committedUntil && dir === g.committedDir) {
        return
      }

      const idle = now - g.lastWheelTs > 360
      if (idle || (g.accumRaw !== 0 && Math.sign(g.accumRaw) !== dir)) {
        g.anchorChapter = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, Math.round(p.x / pageW)))
        g.accumRaw = 0
      }
      g.lastWheelTs = now
      g.accumRaw += raw

      const clampedDelta = Math.sign(raw) * Math.min(180, Math.abs(raw))
      const nudge = clampedDelta * 2.4

      if ((p.target - p.x) * nudge < 0) {
        p.target = p.x
      }
      p.target = Math.min(maxScroll, Math.max(0, p.target + nudge))

      const anchorX = g.anchorChapter * pageW
      const travelFromAnchor = (p.target - anchorX) * dir
      const reachedStage = travelFromAnchor >= pageW * 0.22
      const reachedForce = Math.abs(g.accumRaw) >= 165

      if (reachedStage || reachedForce) {
        const nextIdx = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, g.anchorChapter + dir))
        clearSettleTimer()
        g.anchorChapter = nextIdx
        g.accumRaw = 0
        g.committedDir = dir
        g.committedUntil = now + 960
        // Seamless serene museum glide to the full next spread (capped calm speed!)
        p.target = Math.min(maxScroll, nextIdx * pageW)
        p.omega = 2.05
        p.maxSpeed = 860
        ensurePhysicsLoop()
        return
      }

      p.omega = 2.8
      p.maxSpeed = 880
      ensurePhysicsLoop()
      scheduleCleanSpreadSettle(dir)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (downloadOpen) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault()
        rollToChapter(activeChapterRef.current + 1)
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault()
        rollToChapter(activeChapterRef.current - 1)
      } else if (e.key === 'Home') {
        e.preventDefault()
        rollToChapter(0)
      } else if (e.key === 'End') {
        e.preventDefault()
        rollToChapter(SCROLL_CHAPTERS.length - 1)
      }
    }

    snapToCurrent()
    const skipWheelHijack = prefersReducedMotion || isCoarsePointer
    if (!skipWheelHijack) {
      window.addEventListener('wheel', onWheel, { passive: false })
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', snapToCurrent)

    return () => {
      stopPhysicsLoop()
      if (!skipWheelHijack) {
        window.removeEventListener('wheel', onWheel)
      }
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', snapToCurrent)
    }
  }, [applyFrameToDom, clearSettleTimer, downloadOpen, ensurePhysicsLoop, isCoarsePointer, prefersReducedMotion, rollToChapter, scrollPaintingActive, stopPhysicsLoop])

  // Vertical mode: smooth chapter-by-chapter wheel & keyboard paging (1:1 port of Vue useHomePaging, always active on Windows!)
  useEffect(() => {
    if (isSubsite || scrollPaintingActive || typeof window === 'undefined') return

    let frame = 0
    let lastWheel = 0
    let lastAbsDelta = 0
    let distance = 0
    let direction = 0
    let lastTurn = -Infinity
    let lastTurnDuration = 0
    let lastDirection = 0
    let fading: HTMLElement[] = []

    const syncVerticalReveals = (resetAll = false) => {
      const vh = window.innerHeight || 900
      let bestIdx = activeChapterRef.current
      let bestOverlap = -1
      for (let i = 0; i < SCROLL_CHAPTERS.length; i++) {
        const plate = plateRefs.current[i]
        if (!plate) continue
        const rect = plate.getBoundingClientRect()
        const cur = plate.dataset.reveal
        const inView = prefersReducedMotion || (rect.top < vh * 0.88 && rect.bottom > vh * 0.08)
        const farOut = !prefersReducedMotion && (rect.bottom < -20 || rect.top > vh + 24)
        if (resetAll || !cur) {
          plate.dataset.reveal = inView ? 'in' : 'out'
        } else if (cur !== 'in' && inView) {
          plate.dataset.reveal = 'in'
        } else if (cur === 'in' && farOut) {
          plate.dataset.reveal = 'out'
        }
        const overlap = Math.min(rect.bottom, vh) - Math.max(rect.top, 0)
        if (overlap > bestOverlap) {
          bestOverlap = overlap
          bestIdx = i
        }
      }
      if (activeChapterRef.current !== bestIdx) {
        activeChapterRef.current = bestIdx
        setActiveChapter(bestIdx)
      }
    }

    const cancel = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      direction = 0
      distance = 0
      for (const el of fading) {
        el.style.removeProperty('opacity')
        el.style.removeProperty('will-change')
      }
      fading = []
    }

    const turnVertical = (dir: number) => {
      const plates = plateRefs.current.filter((el): el is HTMLElement => Boolean(el))
      if (!plates.length) return
      const header = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 0
      const viewport = window.innerHeight - header
      const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      const start = window.scrollY
      const chapters = plates.map((el) => {
        const rect = el.getBoundingClientRect()
        return { el, top: start + rect.top - header, height: rect.height }
      })
      const points = computeVerticalStops(
        chapters.map((c) => c.top),
        viewport,
        end,
      )
      const next = (dir > 0 ? points : [...points].reverse()).find((y) => (y - start) * dir > 4)
      if (next == null) return

      const interrupted = new Map(
        fading
          .map((el) => [el, Number(el.style.opacity)] as const)
          .filter(([, alpha]) => Number.isFinite(alpha) && alpha > 0),
      )
      cancel()

      const visible = (top: number, height: number, y: number) =>
        Math.min(top + height, y + viewport) - Math.max(top, y)
      const transitions = chapters.flatMap(({ el, top, height }) => {
        const from = visible(top, height, start)
        const to = visible(top, height, next)
        if (Math.max(from, to) < 8 || (Math.min(from, to) > 8 && !interrupted.has(el))) return []
        const initial = interrupted.get(el) ?? (from > 8 ? 1 : 0.42)
        return [{ el, initial, final: to > 8 ? 1 : 0.56 }]
      })
      fading = transitions.map(({ el }) => el)
      direction = dir
      const delta = next - start
      // Serene museum vertical page-turn pace (~1.32s per full screen, ~1,150 px/s calm peak — never rushed!)
      const duration = Math.min(1480, Math.max(1150, 1080 + Math.abs(delta) * 0.24))
      lastTurnDuration = duration

      for (const { el, initial } of transitions) {
        el.style.willChange = 'opacity'
        el.style.opacity = String(initial)
      }
      const began = performance.now()
      const tick = (now: number) => {
        const t = Math.min(1, Math.max(0, (now - began) / duration))
        const progress = easeVerticalSilk(t)
        window.scrollTo({ top: start + delta * progress, behavior: 'instant' })
        for (const { el, initial, final } of transitions) {
          el.style.opacity = (initial + (final - initial) * progress).toFixed(3)
        }
        syncVerticalReveals(false)
        if (t < 1) {
          frame = requestAnimationFrame(tick)
        } else {
          cancel()
          syncVerticalReveals(false)
        }
      }
      frame = requestAnimationFrame(tick)
    }

    const onWheelVertical = (event: WheelEvent) => {
      if (
        downloadOpen ||
        event.defaultPrevented ||
        !event.cancelable ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX) ||
        !(event.target instanceof Element) ||
        event.target.closest('input, textarea, select, [contenteditable], video[controls], [role="dialog"], [aria-modal="true"], nav.is-open')
      ) {
        return
      }
      const dir = Math.sign(event.deltaY)
      if (canNestedCodeScroll(event.target, dir)) return

      const now = performance.now()
      const rawDelta = event.deltaY * (event.deltaMode === 0 ? 1 : 32)
      const absDelta = Math.abs(rawDelta)
      const idle = now - lastWheel > 120
      const prevAbsDelta = lastAbsDelta
      lastWheel = now
      lastAbsDelta = absDelta

      if (frame && dir === direction) {
        event.preventDefault()
        return
      }
      const withinTail = !idle && dir === lastDirection && now - lastTurn < lastTurnDuration + 240
      const looksLikeInertia = withinTail && absDelta < 48 && absDelta <= prevAbsDelta * 1.25
      if (looksLikeInertia) {
        event.preventDefault()
        return
      }

      event.preventDefault()
      if (idle || Math.sign(distance) !== dir) distance = 0
      distance += rawDelta
      if (Math.abs(distance) < 16) return
      distance = 0
      lastTurn = now
      lastDirection = dir
      turnVertical(dir)
    }

    const onKeyVertical = (e: KeyboardEvent) => {
      if (downloadOpen) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'PageDown' || e.key === 'ArrowDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault()
        turnVertical(1)
      } else if (e.key === 'PageUp' || e.key === 'ArrowUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault()
        turnVertical(-1)
      }
    }

    const onScrollVertical = () => syncVerticalReveals(false)
    syncVerticalReveals(true)

    const skipWheelHijack = prefersReducedMotion || isCoarsePointer
    window.addEventListener('scroll', onScrollVertical, { passive: true })
    if (!skipWheelHijack) {
      window.addEventListener('wheel', onWheelVertical, { passive: false })
      window.addEventListener('keydown', onKeyVertical)
      window.addEventListener('pointerdown', cancel, true)
      window.addEventListener('resize', cancel)
    }
    return () => {
      cancel()
      window.removeEventListener('scroll', onScrollVertical)
      if (!skipWheelHijack) {
        window.removeEventListener('wheel', onWheelVertical)
        window.removeEventListener('keydown', onKeyVertical)
        window.removeEventListener('pointerdown', cancel, true)
        window.removeEventListener('resize', cancel)
      }
    }
  }, [downloadOpen, isCoarsePointer, isSubsite, prefersReducedMotion, scrollPaintingActive])

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrollPaintingActive || e.button !== 0) return
    const target = e.target as HTMLElement | null
    if (
      target?.closest(
        'a, button, input, select, textarea, code, pre, details, summary, [role="dialog"], .stream-demo, .sh-bench, .gw-constellation',
      )
    ) {
      return
    }
    const track = trackRef.current
    if (!track) return
    clearSettleTimer()
    const p = physicsRef.current
    p.target = p.x
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startTarget: p.x,
      lastClientX: e.clientX,
      lastTime: performance.now(),
      releaseVelocity: 0,
      moved: false,
    }
    setIsDragging(true)
    track.setPointerCapture?.(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !trackRef.current) return
    const now = performance.now()
    const dt = Math.max(0.004, (now - dragRef.current.lastTime) / 1000)
    const stepDx = e.clientX - dragRef.current.lastClientX
    dragRef.current.releaseVelocity = dragRef.current.releaseVelocity * 0.45 + (-stepDx / dt) * 0.55
    dragRef.current.lastClientX = e.clientX
    dragRef.current.lastTime = now

    const dx = e.clientX - dragRef.current.startX
    if (Math.abs(dx) > 4) dragRef.current.moved = true

    const pageW = Math.max(1, trackRef.current.clientWidth)
    const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
    const p = physicsRef.current
    p.target = Math.min(maxScroll, Math.max(0, dragRef.current.startTarget - dx))
    p.omega = 16
    p.maxSpeed = 3600
    ensurePhysicsLoop()
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !trackRef.current) return
    const moved = dragRef.current.moved
    const throwV = dragRef.current.releaseVelocity
    dragRef.current.active = false
    setIsDragging(false)
    trackRef.current.releasePointerCapture?.(e.pointerId)
    if (!moved) return

    const pageW = Math.max(1, trackRef.current.clientWidth)
    const maxScroll = Math.max(0, (SCROLL_CHAPTERS.length - 1) * pageW)
    const p = physicsRef.current
    const startIdx = Math.max(0, Math.min(SCROLL_CHAPTERS.length - 1, Math.round(dragRef.current.startTarget / pageW)))
    const dragDist = p.x - startIdx * pageW
    let destIdx = startIdx
    if (dragDist > pageW * 0.14 || throwV > 360) {
      destIdx = Math.min(SCROLL_CHAPTERS.length - 1, startIdx + 1)
    } else if (dragDist < -pageW * 0.14 || throwV < -360) {
      destIdx = Math.max(0, startIdx - 1)
    }
    gestureRef.current.anchorChapter = destIdx
    p.target = Math.min(maxScroll, destIdx * pageW)
    p.omega = 2.05
    p.maxSpeed = 860
    ensurePhysicsLoop()
  }

  const apiBase = useMemo(
    () => resolveApiBase(apiBaseUrl, resolveRuntimeOrigin()),
    [apiBaseUrl],
  )

  const client = CLIENTS[selectedClient]
  const story = STORIES[demo][zh ? 'zh' : 'en']
  const brandSubtitle =
    String(publicSettings?.site_subtitle || '').trim() ||
    (zh
      ? '从模型广场选好模型，接到每天都在用的开发工具里。每次调用的用量和费用，都能在控制台核对。'
      : 'Choose a model for the tools you already use. Track usage and cost per request in your console.')

  const ov = telemetryQuery.data
  const verification = ov?.verification?.overall
  const gatewayMetrics = [
    [zh ? '请求成功率' : 'Success rate', ov?.success_rate != null ? `${ov.success_rate.toFixed(1)}%` : '—'],
    [zh ? '平均首字延迟' : 'First token', verification?.avg_ttft_ms ? `${(verification.avg_ttft_ms / 1000).toFixed(2)}s` : '—'],
    [zh ? '模型匹配率' : 'Model match rate', verification?.model_match_rate != null ? `${verification.model_match_rate.toFixed(1)}%` : '—'],
    [zh ? '平均生成速度' : 'Generation speed', verification?.avg_tps ? `${verification.avg_tps.toFixed(1)} t/s` : '—'],
  ] as const

  const steps = zh
    ? [
        ['/catalog', '查看模型和价格', '比较可用分组和计费方式，记下要调用的模型 ID。'],
        ['/keys', '创建 API 密钥', '为密钥选择包含该模型的分组，将密钥保存在本机。'],
        ['/docs/quick-start', '发送第一条请求', '用快速开始里的示例验证连接，再到使用记录里核对这次调用的费用。'],
      ]
    : [
        ['/catalog', 'Compare models and prices', 'Choose a group and note the exact model ID.'],
        ['/keys', 'Create an API key', 'Select that group for your key and store the key locally.'],
        ['/docs/quick-start', 'Send your first request', 'Use your model ID in the example and check the response.'],
      ]

  const faq = zh
    ? [
        ['服务地址要不要加 /v1？', `Codex 使用 ${apiBase}/v1。Claude Code 和 Gemini CLI 使用 ${apiBase}。切换上方客户端即可复制对应地址。`],
        ['为什么找不到刚选的模型？', '检查模型 ID 是否与模型广场完全一致，再确认密钥绑定的分组包含该模型。'],
        ['如何确认一次调用的费用？', '在模型广场查看分组价格，调用完成后在控制台的使用记录里核对实际扣费。'],
      ]
    : [
        ['Should I include /v1?', `Use ${apiBase}/v1 for Codex and ${apiBase} for Claude Code and Gemini CLI.`],
        ['Why is the model unavailable?', 'Check the exact model ID and whether the group assigned to your key includes it.'],
        ['Where can I see the cost?', 'Compare prices in Models and check actual charges in the usage history of your console.'],
      ]

  const plateState = (idx: number) =>
    !scrollPaintingActive ? undefined : activeChapter === idx ? 'active' : idx < activeChapter ? 'past' : 'future'

  const nextChapterMeta = SCROLL_CHAPTERS[activeChapter + 1]
  const prevChapterMeta = SCROLL_CHAPTERS[activeChapter - 1]

  const handscrollTexVars = useMemo(
    () =>
      ({
        '--tex-brocade': `url("${brocadeSilkImg}")`,
        '--tex-paper': `url("${xuanPaperImg}")`,
        '--tex-coil-body': `url("${coilDrumBodyImg}")`,
      }) as React.CSSProperties,
    [],
  )

  return (
    <PublicSiteLayout>
      <div
        ref={stageRef}
        className={`sh-landing${!isSubsite ? ' main-landing' : ''}${scrollPaintingActive ? ' is-scroll-painting' : ''}${isDragging ? ' is-dragging' : ''}`}
        data-home-theme={isSubsite ? subsiteHomeTheme : 'main'}
        data-scroll-mode={scrollPaintingActive ? 'horizontal' : 'vertical'}
        data-active-chapter={activeChapter}
        style={scrollPaintingActive ? handscrollTexVars : undefined}
      >
        <div className={scrollPaintingActive ? 'handscroll-vessel' : 'handscroll-vertical-vessel'}>
          {/* 3D Photorealistic Left Coiled Scroll Cylinder (多层宣纸螺旋卷筒 + 宋锦包边 + 和田白玉轴头) */}
          {scrollPaintingActive && (
            <button
              type="button"
              className="scroll-roller scroll-roller-left"
              disabled={activeChapter === 0}
              aria-label={
                prevChapterMeta
                  ? zh
                    ? `回卷至 ${prevChapterMeta.no} ${prevChapterMeta.zh}`
                    : `Roll back to ${prevChapterMeta.no} ${prevChapterMeta.en}`
                  : zh
                    ? '已在卷首'
                    : 'At beginning'
              }
              title={
                prevChapterMeta
                  ? zh
                    ? `点击缓卷 · ${prevChapterMeta.seal} ${prevChapterMeta.zh}`
                    : `Back to ${prevChapterMeta.en}`
                  : zh
                    ? '卷首'
                    : 'Start of scroll'
              }
              onClick={() => rollToChapter(activeChapter - 1)}
            >
              <span ref={leftFinialTopRef} className="coil-finial-track coil-finial-top coil-finial-left" aria-hidden="true">
                <img src={coilFinialTopImg} alt="" className="coil-finial-img" draggable={false} />
              </span>
              <span ref={leftDrumRef} className="coil-drum coil-drum-left" aria-hidden="true">
                <span className="coil-drum-inner">
                  <img src={coilDrumTopImg} alt="" className="coil-drum-cap coil-drum-cap-top" draggable={false} />
                  <span className="coil-drum-body" />
                  <img src={coilDrumBottomImg} alt="" className="coil-drum-cap coil-drum-cap-bot" draggable={false} />
                  <span className="coil-drum-revolve" />
                </span>
              </span>
              <span ref={leftFinialBotRef} className="coil-finial-track coil-finial-bot coil-finial-left" aria-hidden="true">
                <img src={coilFinialBottomImg} alt="" className="coil-finial-img" draggable={false} />
              </span>
              {prevChapterMeta && (
                <span className="roller-whisper roller-whisper-left" aria-hidden="true">
                  {zh ? '回卷' : 'Prev'}
                </span>
              )}
            </button>
          )}

          {/* Mounted Song-Dynasty Silk Brocade Painting Frame (天头 + 宣纸画心 + 地脚题签 · 两端曲面卷入双轴) */}
          <div className={scrollPaintingActive ? 'handscroll-canvas-frame' : 'handscroll-vertical-canvas'}>
            {scrollPaintingActive && (
              <>
                <div className="scroll-fold-shadow scroll-fold-shadow-left" aria-hidden="true" />
                <div className="scroll-fold-shadow scroll-fold-shadow-right" aria-hidden="true" />
                <div className="brocade-edge brocade-edge-top" aria-hidden="true" />
              </>
            )}

            <div className={scrollPaintingActive ? 'handscroll-paper-stage' : 'handscroll-vertical-paper'}>
              {scrollPaintingActive && (
                /* Real Painted Song-Dynasty Ink-Wash Parallax Panorama (Zero SVG!) */
                <div className="scroll-ink-backdrop" aria-hidden="true">
                  <img
                    ref={landscapeRef}
                    src={songLandscapeImg}
                    alt=""
                    className="scroll-landscape-img"
                    draggable={false}
                    decoding="async"
                  />
                </div>
              )}

              <div
                ref={trackRef}
                className={scrollPaintingActive ? 'scroll-painting-track' : 'scroll-vertical-flow'}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              >
                <div
                  ref={railRef}
                  className={scrollPaintingActive ? 'scroll-painting-rail' : 'scroll-vertical-rail'}
                >
                {/* Chapter 01: Flagship Cover */}
                {!isSubsite && (
                  <section
                    ref={(el) => {
                      plateRefs.current[0] = el
                    }}
                    className="home-cover scroll-plate"
                    data-plate="01"
                    data-plate-state={plateState(0)}
                  >
                    <div className="scroll-plate-inner">
                      <div className="home-pitch">
                        <div className="home-lead">
                          <p className="sh-kicker">
                            <span className="chapter-no" aria-hidden="true">01</span>
                            {zh ? '多模型 API 网关' : 'Multi-model API gateway'}
                          </p>
                          <div key={demo} className="home-lead-story">
                            <h1 className={!zh ? 'home-en' : ''}>
                              <span>{story[0]}</span>
                              <span>
                                {story[1]}
                                <span className="home-ink">
                                  {story[2]}
                                  <svg aria-hidden="true" viewBox="0 0 256 14" preserveAspectRatio="none">
                                    <path d="M2 11Q84 0 169 4T254 9Q148 3 2 13Z" />
                                  </svg>
                                </span>
                                <em>{zh ? '。' : '.'}</em>
                              </span>
                            </h1>
                            <p className="sh-lead">{story[3]}</p>
                          </div>
                          <div className="sh-cta-row">
                            <PlaneLink className="oh-site-button" to="/keys">
                              {zh ? (isAuthenticated ? '管理 API 密钥' : '创建 API 密钥') : 'API keys'}
                              <ArrowRight size={17} />
                            </PlaneLink>
                            <PlaneLink to="/catalog">
                              {zh ? '模型与价格' : 'Models & pricing'}
                              <ArrowUpRight size={16} />
                            </PlaneLink>
                          </div>
                          <div className="home-endpoint">
                            <code>{apiBase}/v1</code>
                            <PublicCopy compact label="Base URL" value={`${apiBase}/v1`} />
                          </div>
                        </div>
                        <PublicStreamDemo zh={zh} apiBase={apiBase} brandName={brandName} onSelect={setDemo} />
                      </div>

                      <div className="home-providers">
                        <PlaneLink className="provider-track" to="/catalog" aria-label={zh ? '浏览全部模型' : 'View all models'}>
                          {[1, 2].map((copy) => (
                            <div
                              key={copy}
                              className="provider-group"
                              aria-hidden={copy === 2}
                            >
                              <HomeProviderMarks copy={copy} />
                            </div>
                          ))}
                        </PlaneLink>
                      </div>

                      {!scrollPaintingActive && (
                        <button
                          type="button"
                          className="home-next"
                          onClick={() => rollToChapter(1)}
                        >
                          {zh ? '向下滚动' : 'Scroll to explore'} <ArrowDown size={14} />
                        </button>
                      )}
                    </div>
                  </section>
                )}

                {/* Chapter 02 / Subsite Hero + Interactive Client Setup Workbench */}
                <div
                  id="tools"
                  ref={(el) => {
                    plateRefs.current[1] = el
                  }}
                  className={`sh-stage${!isSubsite ? ' scroll-plate' : ''}`}
                  data-plate={!isSubsite ? '02' : undefined}
                  data-plate-state={plateState(1)}
                >
                  <div className={!isSubsite ? 'scroll-plate-inner scroll-plate-two-col' : 'subsite-stage-contents'}>
                    {isSubsite ? (
                      <section className="sh-intro">
                        <p className="sh-kicker">
                          {siteName} · {zh ? '多模型 API' : 'Multi-model API'}
                        </p>
                        <h1>
                          {zh ? (
                            <>
                              用 {client.name}，<br />
                              <em>快速接入全系主流模型。</em>
                            </>
                          ) : (
                            <>
                              Build faster<br />
                              <em>with {client.name}.</em>
                            </>
                          )}
                        </h1>
                        <p className="sh-lead">{brandSubtitle}</p>
                        <div className="sh-cta-row">
                          <PlaneLink className="btn btn-primary" to="/keys">
                            {zh ? (isAuthenticated ? '管理 API 密钥' : '创建 API 密钥') : 'API keys'}
                            <ArrowRight size={16} />
                          </PlaneLink>
                          <PlaneLink className="btn btn-secondary" to="/docs">
                            <BookOpen size={15} />
                            {zh ? '接入文档' : 'Docs'}
                          </PlaneLink>
                        </div>
                        <PlaneLink className="sh-browse" to="/catalog">
                          {['gpt', 'claude', 'gemini', 'deepseek', 'grok'].map((id) => (
                            <ModelIcon key={id} model={id} size="20px" />
                          ))}
                          <span>{zh ? '浏览模型与价格' : 'Models and pricing'}</span>
                          <ArrowUpRight size={14} />
                        </PlaneLink>
                      </section>
                    ) : (
                      <section className="home-assistant plate-anim-item">
                        <p className="sh-kicker">
                          <span className="chapter-no" aria-hidden="true">02</span>
                          {zh ? '桌面助手' : 'Desktop app'}
                        </p>
                        <h2 className="ink-display-lines">
                          <span>{zh ? '换个模型，' : 'Switch models.'}</span>
                          <span>{zh ? '保留你的工作流。' : 'Keep your tools.'}</span>
                        </h2>
                        <p className="sh-lead">
                          {zh
                            ? '从 Codex 到 Claude Code，桌面助手会为选中的客户端写入服务地址和密钥。原有配置先在本机备份，想切回去时随时还原。'
                            : 'Pick your clients to configure their endpoints and keys. Restore the original settings from a local backup at any time.'}
                        </p>
                        <div className="sh-cta-row">
                          <button type="button" className="oh-site-button" onClick={() => setDownloadOpen(true)}>
                            <Download size={16} />
                            {zh ? '下载桌面助手' : 'Download app'}
                          </button>
                          <PlaneLink to="/docs/ohlao-assistant">
                            {zh ? '安装指南' : 'Install guide'}
                            <ArrowUpRight size={16} />
                          </PlaneLink>
                        </div>
                      </section>
                    )}

                    <section className="sh-bench plate-anim-item plate-anim-delay" aria-label={zh ? '接入工作台' : 'Client setup'}>
                      <header>
                        <h2>{zh ? '接入工作台' : 'Client setup'}</h2>
                        <PlaneLink to="/docs/client-tools">
                          <BookOpen size={15} />
                          {zh ? '完整教程' : 'All guides'}
                          <ArrowUpRight size={14} />
                        </PlaneLink>
                      </header>
                      <div className="sh-client-tabs" role="group" aria-label={zh ? '选择客户端' : 'Choose a client'}>
                        {CLIENTS.map((option, i) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={selectedClient === i}
                            onClick={() => setSelectedClient(i)}
                          >
                            {option.icon ? (
                              <ModelIcon model={option.icon} size="17px" />
                            ) : option.id === 'opencode' ? (
                              <SquareTerminal size={16} />
                            ) : (
                              <Braces size={16} />
                            )}
                            {option.name}
                          </button>
                        ))}
                      </div>
                      <div key={client.id} className="sh-settings sh-settings-swap">
                        <h3>
                          {zh ? client.title : client.name} <small>{client.protocol}</small>
                        </h3>
                        <p style={{ fontSize: 14, color: 'var(--sh-muted,var(--site-muted))', lineHeight: 1.8 }}>
                          {zh ? client.hint : client.hintEn}
                        </p>
                        <div className="sh-field">
                          <strong>{zh ? '服务地址' : 'Base URL'}</strong>
                          <div>
                            <code>{apiBase + (client.versioned ? '/v1' : '')}</code>
                            <PublicCopy value={apiBase + (client.versioned ? '/v1' : '')} label="Base URL" />
                          </div>
                        </div>
                        <div className="sh-field">
                          <strong>{zh ? '密钥环境变量' : 'Environment variable'}</strong>
                          <div>
                            <code>{client.env}</code>
                            <PublicCopy value={client.env} label="Env var" />
                          </div>
                        </div>
                      </div>
                      <footer>
                        <span>
                          <ShieldCheck size={16} />
                          {zh ? '请将密钥保存在本机。' : 'Store your key locally.'}
                        </span>
                        <PlaneLink to={`/docs/${client.id}`}>
                          {client.name} {zh ? '接入指南' : 'guide'}
                          <ArrowRight size={15} />
                        </PlaneLink>
                      </footer>
                    </section>
                  </div>
                </div>

                {/* Main site Chapters 03–06 */}
                {!isSubsite ? (
                  <>
                    <section
                      id="media"
                      ref={(el) => {
                        plateRefs.current[2] = el
                      }}
                      className="home-chapter home-routes scroll-plate"
                      data-plate="03"
                      data-plate-state={plateState(2)}
                    >
                      <div className="scroll-plate-inner scroll-plate-stack">
                        <header className="chapter-head-row plate-anim-item">
                          <div>
                            <p className="chapter-label">
                              <span className="chapter-no" aria-hidden="true">03</span>
                              {zh ? '生成影像' : 'Generative media'}
                            </p>
                            <h2 className="ink-display-lines ink-display-inline">
                              <span>{zh ? '写下画面，' : 'Write the scene. '}</span>
                              <span><em>{zh ? '再让它动起来。' : 'Set it in motion.'}</em></span>
                            </h2>
                          </div>
                          <p className="chapter-head-copy">
                            {zh
                              ? '用一张海报定下城市的色调，或用一段短片讲完湖边的黄昏。先看样片，再去创作。'
                              : 'Find a palette for a city poster or direct a sunset by the lake.'}
                          </p>
                        </header>
                        <div className="chapter-pair plate-anim-item plate-anim-delay">
                          <PlaneLink to="/image">
                            <div className="chapter-frame">
                              <img src="/media/ohlao-image-generation-sample-20260817.jpg" loading="lazy" alt="Image sample" />
                            </div>
                            <h3>
                              {zh ? '图像生成' : 'Image generation'}
                              <ArrowUpRight size={18} />
                            </h3>
                            <p>{zh ? '描述构图，上传参考图，再对原图做局部调整。' : 'Start with a prompt, use a reference or edit an existing image.'}</p>
                          </PlaneLink>
                          <PlaneLink to="/video">
                            <div className="chapter-frame">
                              <HomeFilm
                                poster="/media/ohlao-generative-media-grok-poster-20260824.jpg"
                                src="/media/ohlao-generative-media-grok-20260817.mp4"
                                active={!scrollPaintingActive || activeChapter === 2}
                              />
                            </div>
                            <h3>
                              {zh ? '视频生成' : 'Video generation'}
                              <ArrowUpRight size={18} />
                            </h3>
                            <p>{zh ? '设定镜头的方向与节奏，提交后随时查看生成进度。' : 'Add movement and camera direction to a still, then track the render.'}</p>
                          </PlaneLink>
                        </div>
                      </div>
                    </section>

                    <section
                      id="features"
                      ref={(el) => {
                        plateRefs.current[3] = el
                      }}
                      className="gateway-overview scroll-plate"
                      data-plate="04"
                      data-plate-state={plateState(3)}
                    >
                      <div className="scroll-plate-inner scroll-plate-gateway">
                        <div className="plate-anim-item">
                          <p className="sh-kicker">
                            <span className="chapter-no" aria-hidden="true">04</span>
                            {zh ? '网关运行与用量' : 'Gateway'}
                          </p>
                          <h2 className="ink-display-lines">
                            <span>{zh ? '回复有多快？' : 'How fast?'}</span>
                            <span>{zh ? '一次花多少？' : 'At what cost?'}</span>
                          </h2>
                        </div>
                        <div className="gateway-links plate-anim-item plate-anim-delay">
                          <PlaneLink to="/catalog">
                            <Layers3 size={24} />
                            <div>
                              <h3>{zh ? '调用前，看模型报价' : 'Compare prices'}</h3>
                              <p>{zh ? '同一个模型，按分组对比输入、输出和缓存价格。' : 'Compare models, groups and prices for your project.'}</p>
                            </div>
                            <ArrowUpRight size={18} />
                          </PlaneLink>
                          <PlaneLink to="/monitor">
                            <Route size={24} />
                            <div>
                              <h3>{zh ? '等待时，看通道状态' : 'Check channel health'}</h3>
                              <p>{zh ? '从首字延迟到输出速度，看看时间花在哪里。' : 'Inspect channel health, first-token latency and output speed.'}</p>
                            </div>
                            <ArrowUpRight size={18} />
                          </PlaneLink>
                          <PlaneLink to="/usage">
                            <ReceiptText size={24} />
                            <div>
                              <h3>{zh ? '收到回复，核对账单' : 'Review each charge'}</h3>
                              <p>{zh ? '按请求核对输入、输出、缓存用量和实际扣费。' : 'Review input, output, cache usage and charges per request.'}</p>
                            </div>
                            <ArrowUpRight size={18} />
                          </PlaneLink>
                        </div>
                        <PlaneLink className="gateway-counts plate-anim-item plate-anim-delay-2" to="/monitor">
                          {gatewayMetrics.map(([label, val]) => (
                            <span key={label}>
                              <strong>{val}</strong>
                              {label}
                            </span>
                          ))}
                        </PlaneLink>
                      </div>
                    </section>

                    <section
                      id="about"
                      ref={(el) => {
                        plateRefs.current[4] = el
                      }}
                      className="home-chapter home-about scroll-plate"
                      data-plate="05"
                      data-plate-state={plateState(4)}
                    >
                      <div className="scroll-plate-inner scroll-plate-about">
                        <div className="about-story plate-anim-item">
                          <div>
                            <p className="chapter-label">
                              <span className="chapter-no" aria-hidden="true">05</span>
                              {zh ? `关于 ${brandName}` : `About ${brandName}`}
                            </p>
                            <h2 className="ink-display-lines">
                              <span>{zh ? '一个人做产品，' : 'Build solo.'}</span>
                              <span>
                                {zh ? '也该有' : 'Keep your '}
                                <em>{zh ? '选择权。' : 'options open.'}</em>
                              </span>
                            </h2>
                            <p>
                              {zh
                                ? `做原型时，你想知道哪款模型更懂需求。第一批用户来了，你开始关心回复有多快、一次对话要花多少钱。这些问题，正是我们做 ${brandName} 的起点。`
                                : `We built ${brandName} around speed, transparency, and real model choice.`}
                            </p>
                          </div>
                          <div className="chapter-pair">
                            <PlaneLink to="/catalog">
                              <div className="chapter-frame">
                                <img src="/media/ohlao-unified-stream-r69.webp?v=20261217" loading="lazy" alt="" />
                              </div>
                              <h3>
                                {zh ? '原型阶段 · 比模型' : 'Prototype · Compare'}
                                <ArrowUpRight size={17} />
                              </h3>
                              <p>{zh ? '挑一段真实需求，比较不同模型给出的方案和报价。' : 'Compare model responses and pricing.'}</p>
                            </PlaneLink>
                            <PlaneLink to="/docs/quick-start">
                              <div className="chapter-frame">
                                <img src="/media/ohlao-unlimited-stream-r69.webp?v=20261217" loading="lazy" alt="" />
                              </div>
                              <h3>
                                {zh ? '准备上线 · 验证接入' : 'Launch · Integrate'}
                                <ArrowUpRight size={17} />
                              </h3>
                              <p>{zh ? '用项目里的 SDK 跑通第一条请求，确认返回格式和用量。' : 'Send a first request and verify usage.'}</p>
                            </PlaneLink>
                          </div>
                        </div>

                        {/* Refactored Chapter 05: Live Interactive Circular Multi-Model Routing Astrolabe */}
                        <div className="plate-anim-item plate-anim-delay">
                          <GatewayConstellation brandName={brandName} zh={zh} />
                        </div>
                      </div>
                    </section>

                    <section
                      id="philosophy"
                      ref={(el) => {
                        plateRefs.current[5] = el
                      }}
                      className="home-chapter home-freedom scroll-plate"
                      data-plate="06"
                      data-plate-state={plateState(5)}
                    >
                      <div className="scroll-plate-inner scroll-plate-stack">
                        <header className="chapter-head-row plate-anim-item">
                          <h2 className="ink-display-lines ink-display-inline">
                            <span>{zh ? '模型' : 'Models'}</span>{' '}
                            <span><em>×</em></span>{' '}
                            <span>{zh ? '自由' : 'Freedom'}</span>
                          </h2>
                          <p className="chapter-label">
                            <span className="chapter-no" aria-hidden="true">06</span>
                            {zh ? '我们的哲学' : 'Our philosophy'}
                          </p>
                        </header>
                        <div className="chapter-pair plate-anim-item plate-anim-delay">
                          <div className="chapter-frame">
                            <HomeFilm
                              poster="/media/ohlao-philosophy-stream-r69.webp?v=20261217"
                              src="/media/ohlao-philosophy-stream-r69.mp4?v=20261217"
                              active={!scrollPaintingActive || activeChapter === 5}
                            />
                            <span>Models × Freedom</span>
                            <p>{zh ? '在熟悉的工具里，选择适合任务的模型' : 'Choose a model for the task in your own tools'}</p>
                          </div>
                          <PlaneLink to="/catalog" className="chapter-frame">
                            <HomeFilm
                              poster="/media/ohlao-featured-stream-r69.webp"
                              src="/media/ohlao-featured-stream-r69.mp4"
                              active={!scrollPaintingActive || activeChapter === 5}
                            />
                            <span>Open Access</span>
                            <p>
                              {zh ? '探索模型与价格' : 'Explore models and pricing'}
                              <ArrowUpRight size={19} />
                            </p>
                          </PlaneLink>
                        </div>
                        <div className="freedom-copy plate-anim-item plate-anim-delay-2">
                          <div>
                            <h3>{zh ? '按任务选模型' : 'Choose by task'}</h3>
                            <p>{zh ? '今天要改一段代码，明天要读一份长文档。用自己的任务试一遍，再决定把它交给哪个模型。' : 'Try each model on your own work before choosing.'}</p>
                          </div>
                          <div>
                            <h3>{zh ? '按项目管用量' : 'Budget by project'}</h3>
                            <p>{zh ? '给原型和正式服务分配不同的密钥。用量有变化时，按密钥查到具体是哪条请求。' : 'Separate keys for prototypes and production.'}</p>
                          </div>
                          <div>
                            <h3>{zh ? '给下一个想法留余地' : 'Room to experiment'}</h3>
                            <p>{zh ? '我们希望，哪怕只有一个周末、一个人，你也能把脑海里的想法做出来，交到第一个用户手里。' : 'Ship your next idea to its first user in a weekend.'}</p>
                            <PlaneLink to={isAuthenticated ? '/keys' : '/register'}>
                              {zh ? (isAuthenticated ? '管理 API 密钥' : '开通 API 密钥') : 'Create an API key'}
                              <ArrowUpRight size={15} />
                            </PlaneLink>
                          </div>
                        </div>
                        {scrollPaintingActive && (
                          <footer className="scroll-colophon-bar">
                            <span className="scroll-seal-stamp" aria-hidden="true">{zh ? '落款' : 'FIN'}</span>
                            <span className="scroll-colophon-motto">
                              {brandName} · {zh ? '一卷通联，万象模型' : 'One Gateway, All Models'}
                            </span>
                            <div className="scroll-colophon-inline-links">
                              <PlaneLink to="/catalog">{zh ? '模型广场' : 'Models'}</PlaneLink>
                              <PlaneLink to="/monitor">{zh ? '通道状态' : 'Status'}</PlaneLink>
                              <PlaneLink to="/docs">{zh ? '开发文档' : 'Docs'}</PlaneLink>
                            </div>
                            <button
                              type="button"
                              className="scroll-colophon-rewind"
                              onClick={() => rollToChapter(0)}
                            >
                              <RotateCcw size={13} />
                              <span>{zh ? '重归卷首' : 'Back to start'}</span>
                            </button>
                          </footer>
                        )}
                      </div>
                    </section>
                  </>
                ) : (
                  /* Subsite Steps & FAQ */
                  <>
                    <section className="sh-steps">
                      <div>
                        <p className="sh-kicker">{zh ? '第一次调用' : 'Your first request'}</p>
                        <h2>{zh ? '在终端里，收到第一条回复。' : 'See the first reply in your terminal.'}</h2>
                      </div>
                      <div className="sh-path">
                        {steps.map(([path, title, hint], idx) => (
                          <PlaneLink key={path} to={path}>
                            <small>0{idx + 1}</small>
                            <div>
                              <h3>{title}</h3>
                              <p>{hint}</p>
                            </div>
                            <ArrowUpRight size={20} />
                          </PlaneLink>
                        ))}
                      </div>
                    </section>
                    <section id="answers" className="sh-steps sh-answers">
                      <h2>{zh ? '接入问答' : 'Connection FAQ'}</h2>
                      <div>
                        {faq.map(([q, a]) => (
                          <details key={q}>
                            <summary>
                              {q}
                              <Plus size={18} />
                            </summary>
                            <p>{a}</p>
                          </details>
                        ))}
                      </div>
                    </section>
                  </>
                )}
                </div>
              </div>
            </div>

            {/* Integrated Lower Song-Dynasty Brocade Mount + Flush Calligraphic Index (Zero floating white pill!) */}
            {scrollPaintingActive && (
              <nav className="brocade-footer-mount" aria-label={zh ? '画卷章节题签' : 'Scroll chapters'}>
                <div className="brocade-progress-hairline" aria-hidden="true">
                  <span ref={progressInkRef} className="brocade-progress-ink" />
                </div>

                <div className="brocade-mount-left">
                  <span className="brocade-plate-counter">
                    {SCROLL_CHAPTERS[activeChapter]?.no} / 0{SCROLL_CHAPTERS.length}
                  </span>
                </div>

                <div className="brocade-chapters">
                  <button
                    type="button"
                    className="brocade-step-btn"
                    disabled={activeChapter === 0}
                    aria-label={zh ? '上一卷' : 'Previous chapter'}
                    onClick={() => rollToChapter(activeChapter - 1)}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  {SCROLL_CHAPTERS.map((ch, idx) => (
                    <button
                      key={ch.id}
                      type="button"
                      className={`brocade-chapter-btn${activeChapter === idx ? ' is-active' : ''}`}
                      aria-current={activeChapter === idx ? 'step' : undefined}
                      onClick={() => rollToChapter(idx)}
                    >
                      <i className="brocade-seal">{zh ? ch.seal : ch.no}</i>
                      <span>{zh ? ch.zh : ch.en}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="brocade-step-btn"
                    disabled={activeChapter === SCROLL_CHAPTERS.length - 1}
                    aria-label={zh ? '下一卷' : 'Next chapter'}
                    onClick={() => rollToChapter(activeChapter + 1)}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>

                <div className="brocade-mount-right">
                  <button
                    type="button"
                    className="brocade-mode-link"
                    onClick={toggleLayoutMode}
                  >
                    <Rows3 size={13} />
                    <span>{zh ? '竖排浏览' : 'Vertical'}</span>
                  </button>
                </div>
              </nav>
            )}
          </div>

          {/* 3D Photorealistic Right Coiled Scroll Cylinder (多层宣纸螺旋卷筒 + 宋锦包边 + 和田白玉轴头) */}
          {scrollPaintingActive && (
            <button
              type="button"
              className="scroll-roller scroll-roller-right"
              aria-label={
                nextChapterMeta
                  ? zh
                    ? `展卷至 ${nextChapterMeta.no} ${nextChapterMeta.zh}`
                    : `Unroll to ${nextChapterMeta.no} ${nextChapterMeta.en}`
                  : zh
                    ? '重归卷首'
                    : 'Rewind to start'
              }
              title={
                nextChapterMeta
                  ? zh
                    ? `点击缓卷 · ${nextChapterMeta.seal} ${nextChapterMeta.zh}`
                    : `Unroll to ${nextChapterMeta.en}`
                  : zh
                    ? '点击重归卷首'
                    : 'Back to start'
              }
              onClick={() =>
                rollToChapter(activeChapter < SCROLL_CHAPTERS.length - 1 ? activeChapter + 1 : 0)
              }
            >
              <span ref={rightFinialTopRef} className="coil-finial-track coil-finial-top coil-finial-right" aria-hidden="true">
                <img src={coilFinialTopImg} alt="" className="coil-finial-img" draggable={false} />
              </span>
              <span ref={rightDrumRef} className="coil-drum coil-drum-right" aria-hidden="true">
                <span className="coil-drum-inner coil-drum-mirror">
                  <img src={coilDrumTopImg} alt="" className="coil-drum-cap coil-drum-cap-top" draggable={false} />
                  <span className="coil-drum-body" />
                  <img src={coilDrumBottomImg} alt="" className="coil-drum-cap coil-drum-cap-bot" draggable={false} />
                  <span className="coil-drum-revolve" />
                </span>
              </span>
              <span ref={rightFinialBotRef} className="coil-finial-track coil-finial-bot coil-finial-right" aria-hidden="true">
                <img src={coilFinialBottomImg} alt="" className="coil-finial-img" draggable={false} />
              </span>
              <span className="roller-whisper roller-whisper-right" aria-hidden="true">
                {nextChapterMeta ? (zh ? '展卷' : 'Next') : zh ? '卷首' : 'Start'}
              </span>
            </button>
          )}
        </div>

        {/* Quiet Corner Link to Re-Enter Handscroll when in Vertical Mode */}
        {!isSubsite && isDesktopViewport && !scrollPaintingActive && (
          <button
            type="button"
            className="scroll-reenter-btn"
            onClick={toggleLayoutMode}
          >
            <Columns3 size={14} />
            <span>{zh ? '宣纸手卷' : 'Handscroll'}</span>
          </button>
        )}
      </div>

      <UiDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        title={zh ? '选择系统版本' : 'Choose your platform'}
        className="pearl-dialog-top home-download-dialog"
      >
        <div className="b3-stack home-download-list">
          {assistantDownloads
            .filter((item) => item.filename.endsWith('.zip'))
            .map((dl) => (
              <a
                key={dl.href}
                href={dl.href}
                download={dl.filename}
                className="b3-between b3-soft-box home-download-item"
              >
                <span>
                  <strong>{dl.label}</strong>
                  <small className="home-download-meta">{dl.meta}</small>
                </span>
                <Download size={16} aria-hidden="true" />
              </a>
            ))}
        </div>
      </UiDialog>
    </PublicSiteLayout>
  )
}
