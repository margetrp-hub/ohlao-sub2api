import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import {
  enableAutoHideScrollbars,
  trackDualSpringIndicator,
} from '@ai-design-system/effects'

const SEGMENT_SELECTOR = [
  '.pearl-segment-switch',
  '.instrument-segmented-control',
  '.period-switch',
  '.pearl-finance-periods',
  '.pearl-payment-tabs',
  '.pearl-checkout-tabs',
  '.chart-modes',
  '.distribution-source',
  '.usage-detail-tabs',
  '.pearl-header-tabs',
].join(', ')

const SELECTED_SEGMENT = ':scope > :is([aria-pressed="true"], [aria-selected="true"], [data-active="true"], .tab-active)'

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
].join(', ')

/**
 * 在 PearlWorkspaceShell 全站注入 @ai-design-system/effects 的运行时动效原语：
 * 1. 自动隐身细滚动条（enableAutoHideScrollbars）
 * 2. 所有分段切换器的双弹簧拉伸指示器（trackDualSpringIndicator）
 * 3. 真实指针坐标光学聚光高光（--pearl-spot-x / --pearl-spot-y）
 */
export function usePearlCraftEffects(shellRef: Ref<HTMLElement | null>) {
  let stopScrollbars = () => {}
  let observer: MutationObserver | null = null
  const attachedSegments = new Map<HTMLElement, () => void>()
  let rafId = 0
  let activeCard: HTMLElement | null = null
  let nextSpotX = 0
  let nextSpotY = 0

  const bindSegment = (el: HTMLElement) => {
    if (attachedSegments.has(el) || el.hasAttribute('data-state')) return
    if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return
    // The design system observes data-state and aria-selected, while existing
    // Pearl controls use aria-pressed. Keep its observer local to this group.
    let state: string | undefined
    const syncSelection = () => {
      if (el.dataset.state !== state) return
      const selected = el.querySelector(SELECTED_SEGMENT)
      const index = selected ? Array.prototype.indexOf.call(el.children, selected) : -1
      state = `segment-${index}`
      if (el.dataset.state !== state) el.dataset.state = state
    }
    const selection = new MutationObserver(syncSelection)
    selection.observe(el, { childList: true, subtree: true, attributeFilter: ['aria-pressed', 'data-active', 'class'] })
    syncSelection()
    el.dataset.pearlSegment = ''
    // A horizontal spring cannot follow a second line. Keep native selection
    // styles in that case, including when the checkout gains an external link.
    let wrapObserver: ResizeObserver | undefined
    if (el.matches('.pearl-checkout-tabs, .flex-wrap')) {
      const checkRows = () => {
        const first = el.firstElementChild as HTMLElement | null
        const last = el.lastElementChild as HTMLElement | null
        el.toggleAttribute('data-multiline', !!first && !!last && last.offsetTop >= first.offsetTop + first.offsetHeight)
      }
      wrapObserver = new ResizeObserver(checkRows)
      wrapObserver.observe(el)
      checkRows()
    }
    const stop = trackDualSpringIndicator(el, {
      selector: SELECTED_SEGMENT,
      leadingStiffness: 380,
      leadingDamping: 29,
      trailingStiffness: 195,
      trailingDamping: 22,
    })
    attachedSegments.set(el, () => {
      stop()
      selection.disconnect()
      wrapObserver?.disconnect()
      if (el.dataset.state === state) delete el.dataset.state
      delete el.dataset.pearlSegment
      delete el.dataset.multiline
    })
  }

  const scanSegments = (records?: MutationRecord[]) => {
    const root = shellRef.value
    if (!root) return
    if (!records) root.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
    // A counter tick or a virtual row update should not rescan the entire shell.
    for (const record of records ?? []) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement) || !root.contains(node)) continue
        if (node.matches(SEGMENT_SELECTOR)) bindSegment(node)
        node.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
      }
    }
    for (const [el, stop] of attachedSegments.entries()) {
      if (!root.contains(el)) {
        stop()
        attachedSegments.delete(el)
      }
    }
  }

  const flushSpot = () => {
    rafId = 0
    if (!activeCard) return
    const rect = activeCard.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const px = Math.max(0, Math.min(rect.width, nextSpotX - rect.left))
    const py = Math.max(0, Math.min(rect.height, nextSpotY - rect.top))
    activeCard.style.setProperty('--pearl-spot-x', `${px.toFixed(0)}px`)
    activeCard.style.setProperty('--pearl-spot-y', `${py.toFixed(0)}px`)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(SPOTLIGHT_SELECTOR)
    if (!target) {
      activeCard = null
      return
    }
    activeCard = target
    nextSpotX = event.clientX
    nextSpotY = event.clientY
    if (!rafId) {
      rafId = requestAnimationFrame(flushSpot)
    }
  }

  onMounted(() => {
    stopScrollbars = enableAutoHideScrollbars()
    const root = shellRef.value
    if (!root) return
    scanSegments()
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(scanSegments)
      observer.observe(root, { childList: true, subtree: true })
    }
    root.addEventListener('pointermove', onPointerMove, { passive: true })
  })

  onBeforeUnmount(() => {
    stopScrollbars()
    observer?.disconnect()
    observer = null
    for (const stop of attachedSegments.values()) stop()
    attachedSegments.clear()
    if (rafId) cancelAnimationFrame(rafId)
    shellRef.value?.removeEventListener('pointermove', onPointerMove)
  })
}
