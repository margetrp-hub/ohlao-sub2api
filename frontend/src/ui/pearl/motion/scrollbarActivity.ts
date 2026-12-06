const SCROLL_IDLE_MS = 900
const EDGE_ENTER_PX = 28
const EDGE_LEAVE_PX = 38
const EDGE_BOTTOM_ENTER_PX = 20
const EDGE_BOTTOM_LEAVE_PX = 30
const INNER_EDGE_PX = 20
const EDGE_LEAVE_MS = 350

function isScrollableOverflow(value: string): boolean {
  return value === 'auto' || value === 'scroll' || value === 'overlay'
}

/**
 * Find the closest inner scroll container whose scrollbar edge the pointer is
 * approaching. Only runs `getComputedStyle` when the pointer is within the
 * edge strip of an actually overflowing box, avoiding layout/style churn while
 * moving inside normal content.
 */
function findNearScrollableContainer(
  target: EventTarget | null,
  clientX: number,
  clientY: number,
  root: HTMLElement,
): HTMLElement | null {
  let node: HTMLElement | null = target instanceof HTMLElement ? target : null
  while (node && node !== document.body && node !== root) {
    if (node.classList.contains('pearl-nav-scroll') && node.closest('.pearl-nav-collapsed')) {
      node = node.parentElement
      continue
    }
    const canScrollY = node.scrollHeight > node.clientHeight + 2
    const canScrollX = node.scrollWidth > node.clientWidth + 2
    if (canScrollY || canScrollX) {
      const rect = node.getBoundingClientRect()
      const nearRight =
        canScrollY && rect.right - clientX >= -4 && rect.right - clientX <= INNER_EDGE_PX
      const nearBottom =
        canScrollX && rect.bottom - clientY >= -4 && rect.bottom - clientY <= INNER_EDGE_PX
      if (nearRight || nearBottom) {
        const style = window.getComputedStyle(node)
        if (
          (nearRight && isScrollableOverflow(style.overflowY)) ||
          (nearBottom && isScrollableOverflow(style.overflowX))
        ) {
          return node
        }
      }
    }
    node = node.parentElement
  }
  return null
}

/**
 * Tracks root scrolling, pointer proximity near viewport and inner-container
 * scrollbar edges, and inner scroll-container activity so Pearl scrollbars
 * remain invisible at rest and emerge cleanly when scrolled or approached.
 */
export function installPearlScrollbarActivity(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {}
  }

  const root = document.documentElement
  let scrollIdleTimer: ReturnType<typeof setTimeout> | undefined
  let edgeLeaveTimer: ReturnType<typeof setTimeout> | undefined
  let currentNearEl: HTMLElement | null = null
  const containerTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
  const activeContainers = new Set<HTMLElement>()
  const nearLeaveTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>()
  const nearContainers = new Set<HTMLElement>()

  const clearScrollIdle = () => {
    clearTimeout(scrollIdleTimer)
    scrollIdleTimer = undefined
  }

  const clearEdgeLeave = () => {
    clearTimeout(edgeLeaveTimer)
    edgeLeaveTimer = undefined
  }

  const cancelNearLeave = (el: HTMLElement) => {
    const timer = nearLeaveTimers.get(el)
    if (timer) {
      clearTimeout(timer)
      nearLeaveTimers.delete(el)
    }
  }

  const scheduleNearLeave = (el: HTMLElement) => {
    if (nearLeaveTimers.has(el)) return
    const timer = setTimeout(() => {
      nearLeaveTimers.delete(el)
      nearContainers.delete(el)
      delete el.dataset.scrollbarNear
    }, EDGE_LEAVE_MS)
    nearLeaveTimers.set(el, timer)
  }

  const updateNearContainer = (nextEl: HTMLElement | null) => {
    if (currentNearEl && currentNearEl !== nextEl) {
      scheduleNearLeave(currentNearEl)
    }
    if (nextEl) {
      cancelNearLeave(nextEl)
      nextEl.dataset.scrollbarNear = 'true'
      nearContainers.add(nextEl)
    }
    currentNearEl = nextEl
  }

  const onWindowScroll = () => {
    root.dataset.scrollbarActive = 'true'
    clearScrollIdle()
    scrollIdleTimer = setTimeout(() => {
      delete root.dataset.scrollbarActive
      scrollIdleTimer = undefined
    }, SCROLL_IDLE_MS)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    const distRight = window.innerWidth - event.clientX
    const distBottom = window.innerHeight - event.clientY
    const nearEdge = distRight <= EDGE_ENTER_PX || distBottom <= EDGE_BOTTOM_ENTER_PX

    if (nearEdge) {
      clearEdgeLeave()
      root.dataset.scrollbarEdge = 'true'
    } else if (
      root.dataset.scrollbarEdge === 'true' &&
      distRight > EDGE_LEAVE_PX &&
      distBottom > EDGE_BOTTOM_LEAVE_PX &&
      !edgeLeaveTimer
    ) {
      edgeLeaveTimer = setTimeout(() => {
        delete root.dataset.scrollbarEdge
        edgeLeaveTimer = undefined
      }, EDGE_LEAVE_MS)
    }

    const nearInner = findNearScrollableContainer(event.target, event.clientX, event.clientY, root)
    updateNearContainer(nearInner)
  }

  const clearEdgeNow = () => {
    clearEdgeLeave()
    delete root.dataset.scrollbarEdge
    currentNearEl = null
    for (const el of nearContainers) {
      cancelNearLeave(el)
      delete el.dataset.scrollbarNear
    }
    nearContainers.clear()
  }

  const onDocumentScrollCapture = (event: Event) => {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    if (target === root || target === document.body) return
    if (target.classList.contains('pearl-nav-scroll') && target.closest('.pearl-nav-collapsed')) return

    target.dataset.scrolling = 'true'
    activeContainers.add(target)
    const prevTimer = containerTimers.get(target)
    if (prevTimer) clearTimeout(prevTimer)

    const timer = setTimeout(() => {
      delete target.dataset.scrolling
      containerTimers.delete(target)
      activeContainers.delete(target)
    }, SCROLL_IDLE_MS)
    containerTimers.set(target, timer)
  }

  window.addEventListener('scroll', onWindowScroll, { passive: true })
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('blur', clearEdgeNow)
  document.addEventListener('pointerleave', clearEdgeNow)
  document.addEventListener('scroll', onDocumentScrollCapture, { capture: true, passive: true })

  return () => {
    clearScrollIdle()
    clearEdgeLeave()
    clearEdgeNow()
    delete root.dataset.scrollbarActive

    for (const el of activeContainers) {
      const timer = containerTimers.get(el)
      if (timer) clearTimeout(timer)
      containerTimers.delete(el)
      delete el.dataset.scrolling
    }
    activeContainers.clear()

    window.removeEventListener('scroll', onWindowScroll)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('blur', clearEdgeNow)
    document.removeEventListener('pointerleave', clearEdgeNow)
    document.removeEventListener('scroll', onDocumentScrollCapture, { capture: true })
  }
}
