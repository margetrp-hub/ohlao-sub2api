/**
 * PearlAuthLayout — 1:1 mirror of Vue PearlAuthLayout.vue + PearlAuthMedia.vue + PearlAuthPlatforms.vue.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Outlet, useLocation } from 'react-router'
import { ArrowUpRight } from 'lucide-react'
import { UiLocaleSwitcher, type LocaleOption, type UiLocale } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { PearlAppearance } from '@/components/PearlAppearance'
import { PlatformIcon } from '@/components/PlatformIcon'
import { catalogDomain } from '@/api/domains/catalog'
import { setLocale } from '@/i18n'
import { useAppStore } from '@/stores/app'
import { sanitizeUrl } from '@/lib/url'

const AUTH_VIDEO = '/assets/theme/login-videos/space-relay-stream-r77.mp4'
const AUTH_POSTER = '/assets/theme/login-videos/space-relay-stream-r77.webp'
const SUBSITE_DEFAULT_POSTER = '/assets/theme/login-videos/subsite-default.webp'

const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中', shortLabel: '中', dir: 'ltr' },
  { code: 'en-US', label: 'English', nativeLabel: 'EN', shortLabel: 'EN', dir: 'ltr' },
]

const DEFAULT_PLATFORMS = [
  { id: 'openai', name: 'OpenAI', model: 'GPT-6.2 · Codex', glow: '#34d399' },
  { id: 'anthropic', name: 'Anthropic', model: 'Claude 4.8 / Fable 5.2', glow: '#f59e0b' },
  { id: 'gemini', name: 'Google', model: 'Gemini 4 · Flash', glow: '#60a5fa' },
  { id: 'grok', name: 'xAI', model: 'Grok 4.7 · Video 1.5', glow: '#e2e8f0' },
  { id: 'deepseek', name: 'DeepSeek', model: 'DeepSeek V4.1', glow: '#38bdf8' },
  { id: 'zhipu', name: 'Zhipu AI', model: 'GLM-5.3 · Prime', glow: '#818cf8' },
  { id: 'kimi', name: 'Moonshot', model: 'Kimi K3.1 Pro', glow: '#c084fc' },
]

const EXCLUDE_RE =
  /(compact|preview|ocr|tts|asr|search|fetch|auto-review|embedding|whisper|moderation|image|video|nano-banana|tiered|thinking|build-0\.|-low$|-medium$|-high$|-1017$|-0813$|-0309$|202\d{5})/i

function scoreModel(id: string): number {
  const s = id.toLowerCase()
  const m = s.match(/(?:gpt-|opus-|sonnet-|fable-|haiku-|gemini-|grok-|deepseek-v|kimi-k|glm-)(\d+)(?:[.-](\d+))?/)
  const major = m ? parseInt(m[1], 10) : 0
  const minor = m && m[2] ? parseInt(m[2], 10) : 0
  const bonus = /(opus|pro|prime|astra|sol|argon)/i.test(s) ? 8 : /(fable|sonnet)/i.test(s) ? 6 : /flash/i.test(s) ? 4 : 2
  return major * 10000 + minor * 100 + bonus
}

function formatLiveLabel(pid: string, raw: string, fallback: string): string {
  const s = raw.toLowerCase()
  if (pid === 'openai') { const m = s.match(/gpt-(\d+(?:\.\d+)?)/); return m ? `GPT-${m[1]} · Codex` : fallback }
  if (pid === 'anthropic') { const m = s.match(/claude-(opus|fable|sonnet)-(\d+)[.-](\d+)/); return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : fallback }
  if (pid === 'gemini') { const m = s.match(/gemini-(\d+(?:\.\d+)?)/); return m ? `Gemini ${m[1]} · Flash` : fallback }
  if (pid === 'grok') { const m = s.match(/grok-(\d+(?:\.\d+)?)/); return m ? `Grok ${m[1]} · Video` : fallback }
  if (pid === 'deepseek') { const m = s.match(/deepseek-v(\d+(?:\.\d+)?)/); return m ? `DeepSeek V${m[1]}` : fallback }
  if (pid === 'zhipu') { const m = s.match(/glm-(\d+(?:\.\d+)?)/); return m ? `GLM-${m[1]} · Prime` : fallback }
  if (pid === 'kimi') { const m = s.match(/kimi-k(\d+(?:\.\d+)?)/); return m ? `Kimi K${m[1]} Pro` : fallback }
  return fallback
}

function PearlBrandMark() {
  return (
    <svg className="pearl-brand-mark" viewBox="0 0 68 68" fill="none" aria-hidden="true" focusable="false">
      <path className="pearl-brand-orbit" d="M9 39a25 25 0 0 0 42 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx="23" cy="33" rx="11.5" ry="14" stroke="currentColor" strokeWidth="5.2" />
      <path d="M41 20v26M56 20v26M41 33h15" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" />
      <circle className="pearl-brand-signal" cx="56" cy="10" r="3.5" fill="currentColor" />
      <circle className="pearl-brand-orbit" cx="14" cy="54" r="2.2" fill="currentColor" />
    </svg>
  )
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduced(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  return reduced
}

function PearlTypewriter({
  text,
  speed = 52,
  delay = 80,
  reducedMotion = false,
}: {
  text: string
  speed?: number
  delay?: number
  reducedMotion?: boolean
}) {
  const chars = Array.from(text)
  const [count, setCount] = useState(() => (reducedMotion ? chars.length : 0))
  const [caretDone, setCaretDone] = useState(() => reducedMotion)

  useEffect(() => {
    if (reducedMotion) {
      setCount(chars.length)
      setCaretDone(true)
      return
    }
    setCount(0)
    setCaretDone(false)
    let cancelled = false
    let timer: number | undefined
    let current = 0
    const step = () => {
      if (cancelled) return
      if (current < chars.length) {
        current += 1
        setCount(current)
        timer = window.setTimeout(step, Math.max(20, speed))
      } else {
        timer = window.setTimeout(() => {
          if (!cancelled) setCaretDone(true)
        }, 420)
      }
    }
    timer = window.setTimeout(step, delay)
    return () => {
      cancelled = true
      if (timer !== undefined) window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, speed, delay, reducedMotion])

  const visibleText = reducedMotion ? text : chars.slice(0, count).join('')
  return (
    <span className="pearl-typewriter">
      <span className="pearl-typewriter-accessible">{text}</span>
      <span className="pearl-typewriter-reserve" aria-hidden="true">
        {text}
        <i />
      </span>
      <span className="pearl-typewriter-letters" aria-hidden="true">
        {visibleText}
        {!caretDone && !reducedMotion && <i className="pearl-typewriter-caret" />}
      </span>
    </span>
  )
}

function PearlPointerTrail() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const element = canvasRef.current
    const host = element?.parentElement
    if (!element || !host || typeof ResizeObserver === 'undefined') return
    const context = element.getContext('2d')
    if (!context) return
    const preference = window.matchMedia('(pointer: coarse)')
    const motionPref = window.matchMedia('(prefers-reduced-motion: reduce)')
    const points: Array<{ x: number; y: number; time: number }> = []
    let frame = 0
    let width = 0
    let height = 0
    let left = 0
    let top = 0
    let color = ''

    const measure = () => {
      const bounds = host.getBoundingClientRect()
      left = bounds.left
      top = bounds.top
      width = bounds.width
      height = bounds.height
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      element.width = Math.round(width * ratio)
      element.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      color = getComputedStyle(host).getPropertyValue('--accent').trim() || '#d9b96d'
    }

    const clear = () => {
      cancelAnimationFrame(frame)
      frame = 0
      points.length = 0
      context.clearRect(0, 0, width, height)
    }

    const paint = (now: number) => {
      frame = 0
      while (points.length && now - points[0].time > 650) points.shift()
      context.clearRect(0, 0, width, height)
      if (preference.matches || motionPref.matches || document.hidden) {
        points.length = 0
        return
      }
      if (points.length < 2) return
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.strokeStyle = color
      for (const [lineWidth, strength] of [
        [8, 0.12],
        [2, 0.72],
      ] as const) {
        context.lineWidth = lineWidth
        for (let i = 1; i < points.length; i++) {
          context.globalAlpha =
            (strength * Math.max(0, 1 - (now - points[i - 1].time) / 520) * i) / points.length
          context.beginPath()
          context.moveTo(points[i - 1].x, points[i - 1].y)
          context.lineTo(points[i].x, points[i].y)
          context.stroke()
        }
      }
      frame = requestAnimationFrame(paint)
    }

    const move = (event: PointerEvent) => {
      if (preference.matches || motionPref.matches || document.hidden || event.pointerType !== 'mouse') return
      const point = { x: event.clientX - left, y: event.clientY - top, time: performance.now() }
      const last = points[points.length - 1]
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 5) return
      points.push(point)
      if (points.length > 14) points.shift()
      if (!frame) frame = requestAnimationFrame(paint)
    }

    const resize = new ResizeObserver(measure)
    const theme = new MutationObserver(measure)
    resize.observe(host)
    theme.observe(document.documentElement, { attributes: true })
    host.addEventListener('pointerenter', measure)
    host.addEventListener('pointermove', move, { passive: true })
    document.addEventListener('visibilitychange', clear)
    preference.addEventListener?.('change', clear)
    motionPref.addEventListener?.('change', clear)
    measure()

    return () => {
      clear()
      resize.disconnect()
      theme.disconnect()
      host.removeEventListener('pointerenter', measure)
      host.removeEventListener('pointermove', move)
      document.removeEventListener('visibilitychange', clear)
      preference.removeEventListener?.('change', clear)
      motionPref.removeEventListener?.('change', clear)
    }
  }, [])

  return <canvas ref={canvasRef} className="pearl-pointer-trail" aria-hidden="true" />
}

function PearlAuthPlatforms({ isZh, reducedMotion }: { isZh: boolean; reducedMotion: boolean }) {
  const [platforms, setPlatforms] = useState(DEFAULT_PLATFORMS)
  const label = isZh ? '模型平台' : 'Model platforms'

  useEffect(() => {
    const controller = new AbortController()
    catalogDomain
      .getModelPlaza({ signal: controller.signal })
      .then((plaza) => {
        if (controller.signal.aborted || !Array.isArray(plaza?.groups) || !plaza.groups.length) return
        const byPid = new Map<string, string[]>()
        for (const g of plaza.groups) {
          const pid = String(g?.platform || '').toLowerCase().trim()
          if (!pid) continue
          const list = byPid.get(pid) || []
          for (const m of g?.models || []) {
            const id = typeof m === 'string' ? m : m?.name || ''
            if (id) list.push(id)
          }
          byPid.set(pid, list)
        }
        setPlatforms((prev) =>
          prev.map((p) => {
            const raw = byPid.get(p.id)
            if (!raw?.length) return p
            const filtered = raw.filter((id) => !EXCLUDE_RE.test(id))
            const pool = filtered.length ? filtered : raw
            pool.sort((a, b) => scoreModel(b) - scoreModel(a))
            return { ...p, model: formatLiveLabel(p.id, pool[0], p.model) }
          }),
        )
      })
      .catch(() => {
        // silent fallback to built-in defaults
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="pearl-auth-platforms" data-reduced={String(reducedMotion)}>
      <div className="pearl-auth-platforms-heading">
        <span>{label}</span>
      </div>
      <div
        className="pearl-auth-platforms-window"
        tabIndex={reducedMotion ? 0 : undefined}
        aria-label={reducedMotion ? label : undefined}
        role={reducedMotion ? 'region' : undefined}
      >
        <div className="pearl-auth-platforms-track">
          {(reducedMotion ? [1] : [1, 2]).map((copy) => (
            <ul
              key={copy}
              aria-label={copy === 1 ? label : undefined}
              aria-hidden={copy === 2 ? true : undefined}
              className="pearl-auth-platforms-group"
            >
              {platforms.map((platform) => (
                <li
                  key={platform.id}
                  className="pearl-auth-platform-card"
                  style={{ '--card-glow': platform.glow } as React.CSSProperties}
                >
                  <span className="pearl-auth-platform-icon">
                    <PlatformIcon platform={platform.id} size="lg" />
                  </span>
                  <span className="pearl-auth-platform-text">
                    <strong>{platform.name}</strong>
                    <small>{platform.model}</small>
                  </span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  )
}

const InsideAuthShellContext = createContext(false)

const IDENTITY_ENTRANCE_SELECTOR =
  '.pearl-auth-identity-copy > *, .pearl-auth-platforms-heading, .pearl-auth-platforms-window'
const FORM_ENTRANCE_SELECTOR =
  '.pearl-auth-heading, .pearl-auth-form > :not(.pearl-auth-notice):not(.pearl-auth-captcha), .pearl-auth-alternatives > *, .pearl-auth-footer'

function PearlAuthShellChrome({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const isZh = locale === 'zh'
  const uiLocale: UiLocale = isZh ? 'zh-CN' : 'en-US'
  const location = useLocation()

  const siteName = useAppStore((s) => s.siteName)
  const siteLogo = useAppStore((s) => s.siteLogo)
  const isSubsite = useAppStore((s) => s.isSubsite)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const [logoFailed, setLogoFailed] = useState(false)

  const shellRef = useRef<HTMLDivElement | null>(null)
  const formSurfaceRef = useRef<HTMLDivElement | null>(null)
  const animationsRef = useRef<Animation[]>([])
  const revealedRef = useRef<WeakSet<HTMLElement>>(new WeakSet())
  const identityStartedRef = useRef(0)
  const formStartedRef = useRef(0)
  const interruptedRef = useRef(false)
  const pointerReleaseFrameRef = useRef<number | undefined>(undefined)
  const prevPathRef = useRef<string | null>(null)
  const prevTopRef = useRef<number | null>(null)

  const logoSrc = sanitizeUrl(siteLogo || '', { allowRelative: true, allowDataUrl: true })
  const subtitle = String(publicSettings?.site_subtitle || '').trim()
  const websiteLabel = isZh ? '返回官网' : 'Visit website'
  const reducedMotion = usePrefersReducedMotion()

  const customMediaUrl = sanitizeUrl(
    String(publicSettings?.subsite_login_media_url || '').trim(),
    { allowRelative: true },
  )
  const isCustomVideo = Boolean(
    isSubsite &&
      customMediaUrl &&
      (String(publicSettings?.subsite_login_media_type || '').toLowerCase() === 'video' ||
        /\.(mp4|webm)(\?|$)/i.test(customMediaUrl)),
  )

  const finishEntrance = useCallback(() => {
    if (pointerReleaseFrameRef.current !== undefined) {
      cancelAnimationFrame(pointerReleaseFrameRef.current)
      pointerReleaseFrameRef.current = undefined
    }
    interruptedRef.current = true
    const active = animationsRef.current.splice(0)
    active.forEach((anim) => {
      try {
        anim.cancel()
      } catch {
        // ignore
      }
    })
  }, [])

  const pauseEntrance = useCallback(() => {
    if (!animationsRef.current.length) return
    animationsRef.current.forEach((anim) => {
      try {
        anim.pause()
      } catch {
        // ignore
      }
    })
    const onRelease = () => {
      pointerReleaseFrameRef.current = requestAnimationFrame(finishEntrance)
    }
    window.addEventListener('pointerup', onRelease, { once: true })
    window.addEventListener('pointercancel', finishEntrance, { once: true })
  }, [finishEntrance])

  const revealNewItems = useCallback(() => {
    const shell = shellRef.current
    if (
      interruptedRef.current ||
      reducedMotion ||
      !shell ||
      typeof Element === 'undefined' ||
      typeof Element.prototype.animate !== 'function'
    ) {
      return
    }
    const sequences = [IDENTITY_ENTRANCE_SELECTOR, FORM_ENTRANCE_SELECTOR]
    sequences.forEach((selector, seqIndex) => {
      const matched = Array.from(shell.querySelectorAll<HTMLElement>(selector))
      if (!matched.length) return
      const now = performance.now()
      if (seqIndex === 0 && identityStartedRef.current === 0) identityStartedRef.current = now
      if (seqIndex === 1 && formStartedRef.current === 0) formStartedRef.current = now
      const seqElapsed = now - (seqIndex === 0 ? identityStartedRef.current : formStartedRef.current)
      matched.forEach((element, index) => {
        if (revealedRef.current.has(element)) return
        revealedRef.current.add(element)
        const step = Number(element.dataset.authEntranceStep ?? index)
        const animation = element.animate(
          [
            { opacity: 0, transform: 'translateY(24px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: 520,
            delay: Math.max(0, Math.min(step * 110, 770) - seqElapsed),
            easing: 'cubic-bezier(.16,1,.3,1)',
            fill: 'backwards',
          },
        )
        animation.onfinish = () => {
          try {
            animation.cancel()
          } catch {
            // ignore
          }
          const idx = animationsRef.current.indexOf(animation)
          if (idx !== -1) animationsRef.current.splice(idx, 1)
        }
        animationsRef.current.push(animation)
      })
    })
  }, [reducedMotion])

  // Initial stagger + observe lazy/async child elements arriving in form region
  useEffect(() => {
    if (reducedMotion) {
      finishEntrance()
      return
    }
    revealNewItems()
    const formSurface = formSurfaceRef.current
    if (!formSurface || typeof MutationObserver === 'undefined') return finishEntrance
    const observer = new MutationObserver(() => revealNewItems())
    observer.observe(formSurface, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      finishEntrance()
    }
  }, [finishEntrance, reducedMotion, revealNewItems])

  // Route switch (/login <-> /register <-> /forgot-password): 1:1 Vue per-item upward cascade + vertical glide
  useLayoutEffect(() => {
    const surface = formSurfaceRef.current
    const currentPath = location.pathname
    if (prevPathRef.current === null) {
      prevPathRef.current = currentPath
      prevTopRef.current = surface ? surface.getBoundingClientRect().top : null
      return
    }
    if (prevPathRef.current === currentPath) return
    const previousTop = prevTopRef.current
    prevPathRef.current = currentPath

    finishEntrance()
    if (
      !surface ||
      reducedMotion ||
      typeof Element === 'undefined' ||
      typeof Element.prototype.animate !== 'function'
    ) {
      prevTopRef.current = surface ? surface.getBoundingClientRect().top : null
      return
    }

    // Re-enable entrance for the newly mounted route's items
    interruptedRef.current = false
    const items = Array.from(surface.querySelectorAll<HTMLElement>(FORM_ENTRANCE_SELECTOR))
    items.forEach((element, index) => {
      revealedRef.current.add(element)
      const itemAnim = element.animate(
        [
          { opacity: 0, transform: 'translateY(24px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        {
          duration: 640,
          delay: Math.min(index * 115, 805),
          easing: 'cubic-bezier(.16,1,.3,1)',
          fill: 'backwards',
        },
      )
      itemAnim.onfinish = () => {
        try {
          itemAnim.cancel()
        } catch {
          // ignore
        }
        const idx = animationsRef.current.indexOf(itemAnim)
        if (idx !== -1) animationsRef.current.splice(idx, 1)
      }
      animationsRef.current.push(itemAnim)
    })

    const nextTop = surface.getBoundingClientRect().top
    if (previousTop !== null && Math.abs(previousTop - nextTop) > 1) {
      const glide = surface.animate(
        [
          { opacity: 1, transform: `translateY(${previousTop - nextTop}px)` },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' },
      )
      glide.onfinish = () => {
        try {
          glide.cancel()
        } catch {
          // ignore
        }
        const idx = animationsRef.current.indexOf(glide)
        if (idx !== -1) animationsRef.current.splice(idx, 1)
      }
      animationsRef.current.push(glide)
    }
    prevTopRef.current = nextTop
  }, [finishEntrance, location.pathname, reducedMotion])

  return (
    <div
      ref={shellRef}
      className="pearl-ui pearl-auth-shell"
      onPointerDownCapture={pauseEntrance}
      onClickCapture={finishEntrance}
      onKeyDownCapture={finishEntrance}
    >
      <header className="pearl-auth-toolbar">
        <PlaneLink className="pearl-auth-wordmark" to="/" title={siteName}>
          {logoSrc && !logoFailed ? (
            <img src={logoSrc} alt="" width={32} height={32} onError={() => setLogoFailed(true)} />
          ) : isSubsite ? (
            <span className="pearl-auth-subsite-mark" aria-hidden="true">
              {(siteName || 'A').slice(0, 1).toUpperCase()}
            </span>
          ) : (
            <span className="pearl-auth-logo-fallback" aria-hidden="true">
              <PearlBrandMark />
            </span>
          )}
          <span>{siteName}</span>
        </PlaneLink>
        <div className="pearl-auth-preferences">
          <PlaneLink to="/" className="pearl-auth-website" aria-label={websiteLabel} title={websiteLabel}>
            <span>{websiteLabel}</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </PlaneLink>
          <PearlAppearance compact />
          <UiLocaleSwitcher
            value={uiLocale}
            locales={LOCALE_OPTIONS}
            variant="segmented"
            onValueChange={(next) => setLocale(next === 'zh-CN' ? 'zh' : 'en')}
          />
        </div>
      </header>

      <main className="pearl-auth-frame">
        <aside className="pearl-auth-identity" aria-label={siteName}>
          <div className="pearl-auth-media" aria-hidden="true">
            <img
              className="login-scene-poster"
              src={isSubsite ? (customMediaUrl && !isCustomVideo ? customMediaUrl : SUBSITE_DEFAULT_POSTER) : AUTH_POSTER}
              alt=""
              width={1280}
              height={720}
            />
            {!reducedMotion && (!isSubsite || isCustomVideo) && (
              <video
                className="login-scene-video"
                src={isSubsite ? customMediaUrl : AUTH_VIDEO}
                poster={isSubsite ? SUBSITE_DEFAULT_POSTER : AUTH_POSTER}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
              />
            )}
          </div>
          <div className="pearl-auth-identity-copy">
            <span className="pearl-auth-identity-rule" aria-hidden="true" />
            <h1>
              <PearlTypewriter text={siteName} reducedMotion={reducedMotion} />
            </h1>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <PearlAuthPlatforms isZh={isZh} reducedMotion={reducedMotion} />
          {!reducedMotion && <PearlPointerTrail />}
        </aside>

        <div className="pearl-auth-form-region">
          <div ref={formSurfaceRef} className="pearl-auth-switch">
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}

/**
 * Persistent route shell for /login, /register, /forgot-password, /reset-password, /email-verify,
 * and OAuth callbacks — keeps the left video & platform marquee continuously alive across switches
 * (1:1 parity with Vue's persistent PearlAuthLayout parent route).
 */
export function PearlAuthRouteShell() {
  return (
    <InsideAuthShellContext.Provider value={true}>
      <PearlAuthShellChrome>
        <Outlet />
      </PearlAuthShellChrome>
    </InsideAuthShellContext.Provider>
  )
}

export function PearlAuthLayout({
  title,
  footer,
  footerStep,
  children,
}: {
  title: string
  footer?: ReactNode
  footerStep?: number
  children: ReactNode
}) {
  const insideShell = useContext(InsideAuthShellContext)
  const content = (
    <section className="pearl-auth-content" aria-label={title}>
      <div className="pearl-auth-body">{children}</div>
      {footer && (
        <footer className="pearl-auth-footer" data-auth-entrance-step={footerStep}>
          {footer}
        </footer>
      )}
    </section>
  )

  if (insideShell) return content
  return <PearlAuthShellChrome>{content}</PearlAuthShellChrome>
}
