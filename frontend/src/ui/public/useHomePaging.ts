import { onBeforeUnmount, onMounted, type Ref } from 'vue'

// A tall chapter needs its own reading stops before we can turn to the next one.
export function chapterStops(tops: number[], viewport: number, end: number) {
  const stops: number[] = [0]
  for (const top of [...tops, end]) {
    const y = Math.min(end, Math.max(0, top))
    let last = stops[stops.length - 1]
    // Allow the whitespace at a chapter boundary to clear the sticky header.
    while (viewport > 0 && y - last > viewport + 96) {
      last += Math.min(viewport * 0.85, y - last - viewport)
      stops.push(last)
    }
    if (y > last + 4) stops.push(y)
  }
  if (stops.length > 2 && end - stops[stops.length - 2] < 48) stops.splice(-2, 1)
  return stops
}

// Smooth quartic-like ease-out: instant response on frame 1 with a cushioned deceleration.
function easeOutSilk(t: number) {
  return 1 - Math.pow(1 - t, 3.2)
}

export function useHomePaging(landing: Ref<HTMLElement | undefined>) {
  let frame = 0
  let lastWheel = 0
  let lastAbsDelta = 0
  let distance = 0
  let direction = 0
  let lastTurn = -Infinity
  let lastTurnDuration = 0
  let lastDirection = 0
  let fading: HTMLElement[] = []

  function cancel() {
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

  function turn(dir: number, direct = false) {
    const root = landing.value
    if (!root || !root.children.length) return
    const header = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 0
    const viewport = window.innerHeight - header
    const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const start = window.scrollY
    const chapters = Array.from(root.children, el => {
      const rect = el.getBoundingClientRect()
      return { el: el as HTMLElement, top: start + rect.top - header, height: rect.height }
    })
    const points = chapterStops(chapters.map(c => c.top), viewport, end)
    const next = direct ? Math.min(end, chapters[1]?.top ?? end)
      : (dir > 0 ? points : points.reverse()).find(y => (y - start) * dir > 4)
    if (next == null) return
    // Preserve intermediate alpha on a reversal instead of snapping opacity.
    const interrupted = new Map(
      fading
        .map(el => [el, Number(el.style.opacity)] as const)
        .filter(([, alpha]) => Number.isFinite(alpha) && alpha > 0),
    )
    cancel()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.scrollTo({ top: next, behavior: 'instant' })
      return
    }
    // Gentle editorial crossfade only for chapters crossing the viewport boundary.
    const visible = (top: number, height: number, y: number) => Math.min(top + height, y + viewport) - Math.max(top, y)
    const transitions = chapters.flatMap(({ el, top, height }) => {
      const from = visible(top, height, start)
      const to = visible(top, height, next)
      if (Math.max(from, to) < 8 || (Math.min(from, to) > 8 && !interrupted.has(el))) return []
      const initial = interrupted.get(el) ?? (from > 8 ? 1 : 0.38)
      return [{ el, initial, final: to > 8 ? 1 : 0.52 }]
    })
    fading = transitions.map(({ el }) => el)
    direction = dir
    const delta = next - start
    const duration = Math.min(540, Math.max(320, 260 + Math.abs(delta) * 0.32))
    lastTurnDuration = duration
    for (const { el, initial } of transitions) {
      el.style.willChange = 'opacity'
      el.style.opacity = String(initial)
    }
    const began = performance.now()
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - began) / duration))
      const progress = easeOutSilk(t)
      window.scrollTo({ top: start + delta * progress, behavior: 'instant' })
      for (const { el, initial, final } of transitions) {
        el.style.opacity = (initial + (final - initial) * progress).toFixed(3)
      }
      if (t < 1) frame = requestAnimationFrame(tick)
      else cancel()
    }
    frame = requestAnimationFrame(tick)
  }

  function wheel(event: WheelEvent) {
    if (!landing.value || event.defaultPrevented || !event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey ||
      Math.abs(event.deltaY) <= Math.abs(event.deltaX) || !(event.target instanceof Element) ||
      event.target.closest('input, textarea, select, [contenteditable], video[controls], .ai-troupe-dock, nav.is-open') ||
      document.querySelector('dialog[open], [aria-modal="true"]') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const dir = Math.sign(event.deltaY)
    const now = performance.now()
    const rawDelta = event.deltaY * (event.deltaMode === 0 ? 1 : 32)
    const absDelta = Math.abs(rawDelta)
    const idle = now - lastWheel > 120
    const prevAbsDelta = lastAbsDelta
    lastWheel = now
    lastAbsDelta = absDelta

    const nested = event.target.closest('.demo-code, .demo-chat')
    if (nested && (dir > 0 ? nested.scrollTop + nested.clientHeight < nested.scrollHeight - 1 : nested.scrollTop > 1)) return

    // While a same-direction turn is still animating, absorb extra wheel ticks cleanly.
    if (frame && dir === direction) {
      event.preventDefault()
      return
    }
    // After the animation finishes, only swallow decaying trackpad inertia tails;
    // a deliberate mouse-wheel notch or fresh swipe spike responds immediately.
    const withinTail = !idle && dir === lastDirection && now - lastTurn < lastTurnDuration + 260
    const looksLikeInertiaTail = withinTail && absDelta < 48 && absDelta <= prevAbsDelta * 1.25
    if (looksLikeInertiaTail) {
      event.preventDefault()
      return
    }

    event.preventDefault()
    if (idle || Math.sign(distance) !== dir) distance = 0
    distance += rawDelta
    if (Math.abs(distance) < 18) return
    distance = 0
    lastTurn = now
    lastDirection = dir
    turn(dir)
  }

  onMounted(() => {
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointerdown', cancel, true)
    window.addEventListener('keydown', cancel)
    window.addEventListener('resize', cancel)
  })
  onBeforeUnmount(() => {
    cancel()
    window.removeEventListener('wheel', wheel)
    window.removeEventListener('pointerdown', cancel, true)
    window.removeEventListener('keydown', cancel)
    window.removeEventListener('resize', cancel)
  })
  return () => turn(1, true)
}
