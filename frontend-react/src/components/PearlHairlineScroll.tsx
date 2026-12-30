/**
 * PearlHairlineScroll & PearlViewportHairline — Combo 3 (Dynamic Edge Mask-Fade
 * + Adaptive 3px Hover/Scroll Hairline Overlay with Silky Damped Physics).
 * - Hides native Windows/Chromium gray scrollbars completely (0px layout reservation).
 * - Thumb length adapts continuously to viewport/content ratio via a monotonic
 *   rational curve (ratio / (1 + ratio)) — zero hardcoded max-pixel clamps.
 * - Critically-damped rAF wheel momentum for notched mouse wheels on sidebars
 *   (precision trackpads stay 100% native), sub-pixel spring thumb tracking,
 *   pointer-captured drag scrubbing, and smooth track-click jump.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ElementType,
  type ReactNode,
} from 'react'

function computeAdaptiveThumbHeight(clientH: number, scrollH: number, trackH: number): number {
  const ratio = Math.min(1, Math.max(0, clientH / Math.max(1, scrollH)))
  const adapted = trackH * (ratio / (1 + ratio))
  const minHit = Math.min(trackH * 0.5, 28)
  return Math.min(trackH, Math.max(minHit, adapted))
}

function normalizeWheelDeltaY(e: WheelEvent, pageH: number): number {
  if (e.deltaMode === 1) return e.deltaY * 32
  if (e.deltaMode === 2) return e.deltaY * pageH * 0.85
  return e.deltaY
}

export interface PearlHairlineScrollProps<T extends ElementType = 'div'> {
  as?: T
  className?: string
  viewportClassName?: string
  children: ReactNode
  /** Optional background backdrop layer (e.g. PearlLiquidLens) positioned behind the scrollable viewport. */
  backdrop?: ReactNode
  fadeTopPx?: number
  fadeBottomPx?: number
  /** Extra props forwarded to the outer shell (e.g. aria-label on <nav>). */
  shellProps?: Omit<ComponentPropsWithoutRef<T>, 'className' | 'children'>
}

export function PearlHairlineScroll<T extends ElementType = 'div'>({
  as,
  className,
  viewportClassName,
  children,
  backdrop,
  fadeTopPx = 20,
  fadeBottomPx = 26,
  shellProps,
}: PearlHairlineScrollProps<T>) {
  const Shell = (as ?? 'div') as ElementType
  const shellRef = useRef<HTMLElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const thumbRef = useRef<HTMLDivElement | null>(null)
  const hideTimerRef = useRef<number | null>(null)

  const dragRef = useRef<{
    pointerId: number
    startY: number
    startTop: number
    maxScroll: number
    trackTravel: number
    targetTop: number
    rafId: number
    lastTs: number
  } | null>(null)

  const wheelAnimRef = useRef<{
    target: number
    rafId: number
    lastTs: number
  }>({ target: 0, rafId: 0, lastTs: 0 })

  const thumbSpringRef = useRef<{
    currentY: number
    targetY: number
    initialized: boolean
    rafId: number
    lastTs: number
  }>({ currentY: 0, targetY: 0, initialized: false, rafId: 0, lastTs: 0 })

  const [hasOverflow, setHasOverflow] = useState(false)
  const [scrolling, setScrolling] = useState(false)
  const [dragging, setDragging] = useState(false)

  const revealTemporarily = useCallback(() => {
    setScrolling(true)
    if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => {
      setScrolling(false)
    }, 900)
  }, [])

  const applyThumbTransform = useCallback((y: number) => {
    const thumb = thumbRef.current
    if (!thumb) return
    thumb.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`
  }, [])

  const stepThumbSpring = useCallback(
    (now: number) => {
      const s = thumbSpringRef.current
      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTs) / 1000))
      s.lastTs = now
      const alpha = 1 - Math.exp(-26 * dt)
      s.currentY += (s.targetY - s.currentY) * alpha
      if (Math.abs(s.targetY - s.currentY) < 0.15) {
        s.currentY = s.targetY
        applyThumbTransform(s.currentY)
        s.rafId = 0
        return
      }
      applyThumbTransform(s.currentY)
      s.rafId = requestAnimationFrame(stepThumbSpring)
    },
    [applyThumbTransform],
  )

  const syncVisual = useCallback(
    (immediate = false) => {
      const vp = viewportRef.current
      const thumb = thumbRef.current
      if (!vp) return

      const clientH = vp.clientHeight
      const scrollH = vp.scrollHeight
      const maxScroll = Math.max(0, scrollH - clientH)
      const overflow = maxScroll > 2

      setHasOverflow((prev) => (prev === overflow ? prev : overflow))

      if (!overflow) {
        vp.style.webkitMaskImage = ''
        vp.style.maskImage = ''
        if (thumb) {
          thumb.style.height = '0px'
          thumb.style.transform = 'translate3d(0, 0, 0)'
        }
        thumbSpringRef.current.initialized = false
        thumbSpringRef.current.currentY = 0
        thumbSpringRef.current.targetY = 0
        return
      }

      const scrollTop = vp.scrollTop
      const ratio = Math.min(1, Math.max(0, scrollTop / maxScroll))
      const hasTop = scrollTop > 4
      const hasBottom = scrollTop < maxScroll - 4

      if (hasTop || hasBottom) {
        const topStop = hasTop ? `transparent 0%, #000 ${fadeTopPx}px` : '#000 0%, #000 0%'
        const botStop = hasBottom
          ? `#000 calc(100% - ${fadeBottomPx}px), transparent 100%`
          : '#000 100%, #000 100%'
        const mask = `linear-gradient(to bottom, ${topStop}, ${botStop})`
        vp.style.webkitMaskImage = mask
        vp.style.maskImage = mask
      } else {
        vp.style.webkitMaskImage = ''
        vp.style.maskImage = ''
      }

      if (thumb) {
        const trackH = trackRef.current?.clientHeight || Math.max(24, clientH - 14)
        const thumbH = computeAdaptiveThumbHeight(clientH, scrollH, trackH)
        const travel = Math.max(0, trackH - thumbH)
        const targetY = ratio * travel
        thumb.style.height = `${thumbH.toFixed(1)}px`

        const s = thumbSpringRef.current
        s.targetY = targetY
        if (immediate || !s.initialized || dragRef.current) {
          if (s.rafId) {
            cancelAnimationFrame(s.rafId)
            s.rafId = 0
          }
          s.currentY = targetY
          s.initialized = true
          applyThumbTransform(targetY)
        } else if (!s.rafId) {
          s.lastTs = performance.now()
          s.rafId = requestAnimationFrame(stepThumbSpring)
        }
      }
    },
    [applyThumbTransform, fadeBottomPx, fadeTopPx, stepThumbSpring],
  )

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return

    const stopWheelAnim = () => {
      const w = wheelAnimRef.current
      if (w.rafId) {
        cancelAnimationFrame(w.rafId)
        w.rafId = 0
      }
    }

    const onScroll = () => {
      syncVisual(false)
      revealTemporarily()
    }

    // Critically-damped smooth momentum for discrete mouse wheel ticks (precision trackpads pass through natively)
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || dragRef.current) return
      const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight)
      if (maxScroll <= 2) return
      const rawDy = normalizeWheelDeltaY(e, vp.clientHeight)
      if (Math.abs(rawDy) < 0.5) return
      const isDiscreteWheel = e.deltaMode !== 0 || Math.abs(rawDy) >= 28
      if (!isDiscreteWheel) return

      const atTop = vp.scrollTop <= 0.5 && rawDy < 0
      const atBottom = vp.scrollTop >= maxScroll - 0.5 && rawDy > 0
      if (atTop || atBottom) {
        stopWheelAnim()
        return
      }

      e.preventDefault()
      revealTemporarily()

      const w = wheelAnimRef.current
      const base = w.rafId ? w.target : vp.scrollTop
      const dampedStep = rawDy * 0.86
      w.target = Math.min(maxScroll, Math.max(0, base + dampedStep))

      if (!w.rafId) {
        w.lastTs = performance.now()
        const tick = (now: number) => {
          const dt = Math.min(0.05, Math.max(0.001, (now - w.lastTs) / 1000))
          w.lastTs = now
          const cur = vp.scrollTop
          const diff = w.target - cur
          if (Math.abs(diff) < 0.35) {
            vp.scrollTop = w.target
            w.rafId = 0
            return
          }
          const alpha = 1 - Math.exp(-11 * dt)
          vp.scrollTop = cur + diff * alpha
          w.rafId = requestAnimationFrame(tick)
        }
        w.rafId = requestAnimationFrame(tick)
      }
    }

    let syncRaf = 0
    const scheduleSync = () => {
      if (syncRaf) return
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0
        syncVisual(true)
      })
    }

    vp.addEventListener('scroll', onScroll, { passive: true })
    vp.addEventListener('wheel', onWheel, { passive: false })
    vp.addEventListener('pointerdown', stopWheelAnim, { passive: true })
    syncVisual(true)

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleSync)
      ro.observe(vp)
      if (vp.firstElementChild) ro.observe(vp.firstElementChild)
    }

    let mo: MutationObserver | null = null
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => {
        scheduleSync()
        if (ro && vp.firstElementChild) ro.observe(vp.firstElementChild)
      })
      mo.observe(vp, { childList: true })
    }

    return () => {
      if (syncRaf) cancelAnimationFrame(syncRaf)
      vp.removeEventListener('scroll', onScroll)
      vp.removeEventListener('wheel', onWheel)
      vp.removeEventListener('pointerdown', stopWheelAnim)
      stopWheelAnim()
      if (thumbSpringRef.current.rafId) {
        cancelAnimationFrame(thumbSpringRef.current.rafId)
        thumbSpringRef.current.rafId = 0
      }
      ro?.disconnect()
      mo?.disconnect()
      if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    }
  }, [revealTemporarily, syncVisual])

  const onTrackPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const vp = viewportRef.current
    const track = trackRef.current
    const thumb = thumbRef.current
    if (!vp || !track || !thumb || e.target === thumb) return
    const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight)
    if (maxScroll <= 2) return
    e.preventDefault()
    const rect = track.getBoundingClientRect()
    const thumbH = thumb.getBoundingClientRect().height || 28
    const travel = Math.max(1, rect.height - thumbH)
    const clickRatio = Math.min(1, Math.max(0, (e.clientY - rect.top - thumbH / 2) / travel))
    vp.scrollTo({ top: clickRatio * maxScroll, behavior: 'smooth' })
    revealTemporarily()
  }, [revealTemporarily])

  const onThumbPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const vp = viewportRef.current
      const thumb = thumbRef.current
      if (!vp || !thumb) return
      const maxScroll = Math.max(0, vp.scrollHeight - vp.clientHeight)
      if (maxScroll <= 2) return
      e.preventDefault()
      e.stopPropagation()

      if (wheelAnimRef.current.rafId) {
        cancelAnimationFrame(wheelAnimRef.current.rafId)
        wheelAnimRef.current.rafId = 0
      }

      try {
        thumb.setPointerCapture(e.pointerId)
      } catch {
        // synthetic pointer events may not support capture
      }

      const trackH = trackRef.current?.clientHeight || Math.max(24, vp.clientHeight - 14)
      const thumbH = thumb.getBoundingClientRect().height || 28
      const trackTravel = Math.max(1, trackH - thumbH)

      const dragState = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startTop: vp.scrollTop,
        maxScroll,
        trackTravel,
        targetTop: vp.scrollTop,
        rafId: 0,
        lastTs: performance.now(),
      }
      dragRef.current = dragState
      setDragging(true)
      setScrolling(true)
      const prevSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'

      const stepDrag = (now: number) => {
        const d = dragRef.current
        if (!d || !viewportRef.current) return
        const dt = Math.min(0.05, Math.max(0.001, (now - d.lastTs) / 1000))
        d.lastTs = now
        const cur = viewportRef.current.scrollTop
        const diff = d.targetTop - cur
        if (Math.abs(diff) < 0.25) {
          viewportRef.current.scrollTop = d.targetTop
          d.rafId = 0
          return
        }
        const alpha = 1 - Math.exp(-34 * dt)
        viewportRef.current.scrollTop = cur + diff * alpha
        d.rafId = requestAnimationFrame(stepDrag)
      }

      const onMove = (ev: PointerEvent) => {
        const d = dragRef.current
        if (!d) return
        const dy = ev.clientY - d.startY
        d.targetTop = Math.min(d.maxScroll, Math.max(0, d.startTop + (dy / d.trackTravel) * d.maxScroll))
        if (!d.rafId) {
          d.lastTs = performance.now()
          d.rafId = requestAnimationFrame(stepDrag)
        }
      }
      const onUp = () => {
        const d = dragRef.current
        if (d?.rafId) cancelAnimationFrame(d.rafId)
        try {
          if (thumb.hasPointerCapture(dragState.pointerId)) {
            thumb.releasePointerCapture(dragState.pointerId)
          }
        } catch {
          // ignore
        }
        document.body.style.userSelect = prevSelect
        dragRef.current = null
        setDragging(false)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        revealTemporarily()
      }
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [revealTemporarily],
  )

  return (
    <Shell
      {...(shellProps ?? {})}
      ref={shellRef}
      className={`pearl-hs-shell${className ? ` ${className}` : ''}`}
      data-overflow={hasOverflow ? 'true' : undefined}
      data-scrolling={scrolling || dragging ? 'true' : undefined}
      data-dragging={dragging ? 'true' : undefined}
    >
      {backdrop}
      <div
        ref={viewportRef}
        className={`pearl-hs-viewport scrollbar-hide${viewportClassName ? ` ${viewportClassName}` : ''}`}
      >
        {children}
      </div>
      <div
        ref={trackRef}
        className="pearl-hs-track"
        aria-hidden="true"
        onPointerDown={onTrackPointerDown}
      >
        <div
          ref={thumbRef}
          className="pearl-hs-thumb"
          onPointerDown={onThumbPointerDown}
        />
      </div>
    </Shell>
  )
}

/**
 * PearlViewportHairline — Right-edge window-viewport counterpart of PearlHairlineScroll.
 * Replaces the native right-side browser scrollbar with an adaptive floating themed hairline
 * capsule (ratio / (1 + ratio)) with sub-pixel spring glide, pointer-captured drag, and smooth
 * track-click jump. Native window wheel scrolling stays untouched for zero interference.
 */
export function PearlViewportHairline({
  targetRef,
}: {
  targetRef?: React.RefObject<HTMLElement | null>
} = {}) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const thumbRef = useRef<HTMLDivElement | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startY: number
    startTop: number
    maxScroll: number
    trackTravel: number
    targetTop: number
    rafId: number
    lastTs: number
  } | null>(null)

  const getScrollMetrics = useCallback(() => {
    const el = targetRef?.current
    if (el && typeof window !== 'undefined') {
      const ovY = getComputedStyle(el).overflowY
      if ((ovY === 'auto' || ovY === 'scroll') && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 6) {
        return {
          el,
          clientH: el.clientHeight,
          scrollH: el.scrollHeight,
          scrollTop: el.scrollTop,
          maxScroll: Math.max(0, el.scrollHeight - el.clientHeight),
        }
      }
    }
    const doc = document.documentElement
    const clientH = window.innerHeight || doc.clientHeight
    const scrollH = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0)
    return {
      el: null as HTMLElement | null,
      clientH,
      scrollH,
      scrollTop: window.scrollY,
      maxScroll: Math.max(0, scrollH - clientH),
    }
  }, [targetRef])

  const thumbSpringRef = useRef<{
    currentY: number
    targetY: number
    initialized: boolean
    rafId: number
    lastTs: number
  }>({ currentY: 0, targetY: 0, initialized: false, rafId: 0, lastTs: 0 })

  const [hasOverflow, setHasOverflow] = useState(false)
  const [scrolling, setScrolling] = useState(false)
  const [dragging, setDragging] = useState(false)

  const revealTemporarily = useCallback(() => {
    setScrolling(true)
    if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => setScrolling(false), 900)
  }, [])

  const applyThumbTransform = useCallback((y: number) => {
    const thumb = thumbRef.current
    if (!thumb) return
    thumb.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`
  }, [])

  const stepThumbSpring = useCallback(
    (now: number) => {
      const s = thumbSpringRef.current
      const dt = Math.min(0.05, Math.max(0.001, (now - s.lastTs) / 1000))
      s.lastTs = now
      const alpha = 1 - Math.exp(-28 * dt)
      s.currentY += (s.targetY - s.currentY) * alpha
      if (Math.abs(s.targetY - s.currentY) < 0.15) {
        s.currentY = s.targetY
        applyThumbTransform(s.currentY)
        s.rafId = 0
        return
      }
      applyThumbTransform(s.currentY)
      s.rafId = requestAnimationFrame(stepThumbSpring)
    },
    [applyThumbTransform],
  )

  const syncViewport = useCallback(
    (immediate = false) => {
      if (typeof window === 'undefined' || typeof document === 'undefined') return
      const { clientH, scrollH, scrollTop, maxScroll } = getScrollMetrics()
      const overflow = maxScroll > 6
      setHasOverflow((prev) => (prev === overflow ? prev : overflow))

      const thumb = thumbRef.current
      if (!thumb) return
      if (!overflow) {
        thumb.style.height = '0px'
        thumb.style.transform = 'translate3d(0, 0, 0)'
        thumbSpringRef.current.initialized = false
        return
      }
      const trackH = trackRef.current?.clientHeight || Math.max(40, clientH - 16)
      const thumbH = computeAdaptiveThumbHeight(clientH, scrollH, trackH)
      const travel = Math.max(0, trackH - thumbH)
      const ratio = Math.min(1, Math.max(0, scrollTop / maxScroll))
      const targetY = ratio * travel
      thumb.style.height = `${thumbH.toFixed(1)}px`

      const s = thumbSpringRef.current
      s.targetY = targetY
      if (immediate || !s.initialized || dragRef.current) {
        if (s.rafId) {
          cancelAnimationFrame(s.rafId)
          s.rafId = 0
        }
        s.currentY = targetY
        s.initialized = true
        applyThumbTransform(targetY)
      } else if (!s.rafId) {
        s.lastTs = performance.now()
        s.rafId = requestAnimationFrame(stepThumbSpring)
      }
    },
    [applyThumbTransform, getScrollMetrics, stepThumbSpring],
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(max-width: 767px), (pointer: coarse)').matches) return
    const targetEl = targetRef?.current ?? null
    let syncRaf = 0
    const scheduleSync = () => {
      if (syncRaf) return
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0
        syncViewport(true)
      })
    }
    const onScroll = () => {
      syncViewport(false)
      revealTemporarily()
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', scheduleSync, { passive: true })
    targetEl?.addEventListener('scroll', onScroll, { passive: true })
    syncViewport(true)

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleSync)
      ro.observe(document.documentElement)
      if (document.body) ro.observe(document.body)
      const rootEl = document.getElementById('root')
      if (rootEl) ro.observe(rootEl)
      if (targetEl) {
        ro.observe(targetEl)
        if (targetEl.firstElementChild) ro.observe(targetEl.firstElementChild)
      }
    }

    return () => {
      if (syncRaf) cancelAnimationFrame(syncRaf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', scheduleSync)
      targetEl?.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      if (thumbSpringRef.current.rafId) {
        cancelAnimationFrame(thumbSpringRef.current.rafId)
        thumbSpringRef.current.rafId = 0
      }
      if (hideTimerRef.current != null) window.clearTimeout(hideTimerRef.current)
    }
  }, [revealTemporarily, syncViewport, targetRef])

  useEffect(() => {
    if (hasOverflow) syncViewport(true)
  }, [hasOverflow, syncViewport])

  const onTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const track = trackRef.current
      const thumb = thumbRef.current
      if (!track || !thumb || e.target === thumb || typeof window === 'undefined') return
      const { el, maxScroll } = getScrollMetrics()
      if (maxScroll <= 6) return
      e.preventDefault()
      const rect = track.getBoundingClientRect()
      const thumbH = thumb.getBoundingClientRect().height || 36
      const travel = Math.max(1, rect.height - thumbH)
      const clickRatio = Math.min(1, Math.max(0, (e.clientY - rect.top - thumbH / 2) / travel))
      if (el) {
        el.scrollTo({ top: clickRatio * maxScroll, behavior: 'smooth' })
      } else {
        window.scrollTo({ top: clickRatio * maxScroll, behavior: 'smooth' })
      }
      revealTemporarily()
    },
    [getScrollMetrics, revealTemporarily],
  )

  const onThumbPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const thumb = thumbRef.current
      if (!thumb || typeof window === 'undefined') return
      const { el, clientH, scrollTop, maxScroll } = getScrollMetrics()
      if (maxScroll <= 6) return
      e.preventDefault()
      e.stopPropagation()

      try {
        thumb.setPointerCapture(e.pointerId)
      } catch {
        // ignore
      }

      const trackH = trackRef.current?.clientHeight || Math.max(40, clientH - 16)
      const thumbH = thumb.getBoundingClientRect().height || 36
      const trackTravel = Math.max(1, trackH - thumbH)

      const dragState = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startTop: scrollTop,
        maxScroll,
        trackTravel,
        targetTop: scrollTop,
        rafId: 0,
        lastTs: performance.now(),
      }
      dragRef.current = dragState
      setDragging(true)
      setScrolling(true)
      const prevSelect = document.body.style.userSelect
      document.body.style.userSelect = 'none'

      const stepDrag = (now: number) => {
        const d = dragRef.current
        if (!d) return
        const dt = Math.min(0.05, Math.max(0.001, (now - d.lastTs) / 1000))
        d.lastTs = now
        const cur = el ? el.scrollTop : window.scrollY
        const diff = d.targetTop - cur
        if (Math.abs(diff) < 0.35) {
          if (el) el.scrollTop = d.targetTop
          else window.scrollTo({ top: d.targetTop, behavior: 'auto' })
          d.rafId = 0
          return
        }
        const alpha = 1 - Math.exp(-34 * dt)
        const nextTop = cur + diff * alpha
        if (el) el.scrollTop = nextTop
        else window.scrollTo({ top: nextTop, behavior: 'auto' })
        d.rafId = requestAnimationFrame(stepDrag)
      }

      const onMove = (ev: PointerEvent) => {
        const d = dragRef.current
        if (!d) return
        const dy = ev.clientY - d.startY
        d.targetTop = Math.min(d.maxScroll, Math.max(0, d.startTop + (dy / d.trackTravel) * d.maxScroll))
        if (!d.rafId) {
          d.lastTs = performance.now()
          d.rafId = requestAnimationFrame(stepDrag)
        }
      }
      const onUp = () => {
        const d = dragRef.current
        if (d?.rafId) cancelAnimationFrame(d.rafId)
        try {
          if (thumb.hasPointerCapture(dragState.pointerId)) {
            thumb.releasePointerCapture(dragState.pointerId)
          }
        } catch {
          // ignore
        }
        document.body.style.userSelect = prevSelect
        dragRef.current = null
        setDragging(false)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        revealTemporarily()
      }
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    },
    [revealTemporarily],
  )

  return (
    <div
      ref={trackRef}
      className="pearl-vp-hs-track"
      aria-hidden="true"
      data-overflow={hasOverflow ? 'true' : undefined}
      data-scrolling={scrolling || dragging ? 'true' : undefined}
      data-dragging={dragging ? 'true' : undefined}
      onPointerDown={onTrackPointerDown}
    >
      <div
        ref={thumbRef}
        className="pearl-hs-thumb"
        onPointerDown={onThumbPointerDown}
      />
    </div>
  )
}
