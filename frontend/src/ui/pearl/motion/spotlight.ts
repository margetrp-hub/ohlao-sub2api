/**
 * Single-card rAF pointer spotlight tracker for Pearl workspace cards.
 * Computes bounding rect for at most ONE hovered card per frame to avoid layout thrashing.
 */
const SPOTLIGHT_SELECTOR = [
  '[data-pearl-spotlight]',
  '.platform-card',
  '.session-card',
  '.wallet-card',
  '.channel-card',
  '.pearl-monitor-card',
  '.pearl-subscription-card',
  '.monitor-overview-ribbon',
  '.stat-card',
  '.workspace-metrics > div',
  '.overview-grid > section',
  '.inventory-item',
  '.account-card',
].join(', ')

export function installPearlSpotlight(root: HTMLElement | Document = document): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)')
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let rafId = 0
  let activeCard: HTMLElement | null = null
  let activeRect: DOMRect | null = null
  let lastCard: HTMLElement | null = null
  let lastX = -1
  let lastY = -1
  let scrollMuteUntil = 0
  let pointerX = 0
  let pointerY = 0

  function invalidateRect() {
    activeRect = null
    lastCard = null
  }

  function onScroll() {
    invalidateRect()
    scrollMuteUntil = performance.now() + 120
  }

  function flush() {
    rafId = 0
    if (!activeCard || !activeCard.isConnected || document.hidden || reducedMotion.matches) return
    if (performance.now() < scrollMuteUntil) return
    if (activeCard === lastCard && Math.abs(pointerX - lastX) + Math.abs(pointerY - lastY) < 6) return
    const rect = activeRect ?? (activeRect = activeCard.getBoundingClientRect())
    lastCard = activeCard
    lastX = pointerX
    lastY = pointerY
    activeCard.style.setProperty('--spot-x', `${Math.round(pointerX - rect.left)}px`)
    activeCard.style.setProperty('--spot-y', `${Math.round(pointerY - rect.top)}px`)
  }

  function onPointerMove(event: Event) {
    if (!finePointer.matches || reducedMotion.matches || document.hidden) return
    if (performance.now() < scrollMuteUntil) return
    const e = event as PointerEvent
    if (e.pointerType === 'touch') return
    const target = e.target as Element | null
    const card = target?.closest?.<HTMLElement>(SPOTLIGHT_SELECTOR) ?? null
    if (!card) {
      activeCard = null
      activeRect = null
      return
    }
    if (card !== activeCard) {
      activeCard = card
      activeRect = null
    }
    pointerX = e.clientX
    pointerY = e.clientY
    if (!rafId) {
      rafId = window.requestAnimationFrame(flush)
    }
  }

  function onPointerLeave() {
    activeCard = null
    activeRect = null
    lastCard = null
  }

  root.addEventListener('pointermove', onPointerMove, { passive: true })
  root.addEventListener('pointerleave', onPointerLeave, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  window.addEventListener('resize', invalidateRect, { passive: true })
  return () => {
    root.removeEventListener('pointermove', onPointerMove)
    root.removeEventListener('pointerleave', onPointerLeave)
    window.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', invalidateRect)
    if (rafId) {
      window.cancelAnimationFrame(rafId)
      rafId = 0
    }
    activeCard = null
    activeRect = null
    lastCard = null
  }
}
