/**
 * usePearlCraftEffects — 1:1 React port of Vue
 * `frontend/src/ui/pearl/composables/usePearlCraftEffects.ts` + `motion/spotlight.ts`.
 *
 * Mounts CraftUI `@ai-design-system/effects` runtime micro-interactions:
 * 1. Dual-spring elastic sliding indicator (`trackDualSpringIndicator`) on segmented controls
 * 2. Damped optical pointer spotlight glow (`mountOpticalPointerGlow`) across workspace/public cards
 * 3. Scroll-pause animation optimization (`observeScrollPause`)
 */
import { useEffect, type RefObject } from 'react'
import {
  mountOpticalPointerGlow,
  observeScrollPause,
  trackDualSpringIndicator,
} from '@ai-design-system/effects'

const SEGMENT_SELECTOR = [
  '.pearl-segment-switch',
  '.instrument-segmented-control',
  '.period-switch',
  '.pearl-finance-periods',
  '.pearl-checkout-tabs',
  '.chart-modes',
  '.distribution-source',
  '.usage-detail-tabs',
  '.pearl-header-tabs',
  '.pearl-profile-quicknav',
  '.monitor-range-tabs',
  '.b3-tabs',
].join(', ')

const SELECTED_SEGMENT =
  ':scope > :is([aria-pressed="true"], [aria-selected="true"], [data-active="true"], .tab-active, .is-active)'

const SPOTLIGHT_SELECTOR = [
  '[data-pearl-spotlight]',
  '.platform-card',
  '.session-card',
  '.wallet-card',
  '.channel-card',
  '.pearl-subscription-card',
  '.monitor-overview-ribbon',
  '.stat-card',
  '.workspace-metrics > div',
  '.overview-grid section',
  '.inventory-item',
  '.account-card',
  '.pearl-checkout-amount-option',
  '.pearl-checkout-method',
  '.pearl-checkout-account',
  '.pearl-redeem-balance',
  '.pearl-affiliate-summary',
  '.quick-match-card',
  '.plaza-model-card',
  '.points-panel',
  '.points-redeem-item',
  '.subsite-theme-card',
  '.ku-card',
  '.connection-route',
  '.connection-section',
].join(', ')

const NOISE_ANCESTOR_SELECTOR =
  'svg, tbody, code, pre, .ui-rolling-num, .pearl-table-body, .pearl-select-panel, .pearl-usage-table, .pearl-mobile-rows, .pearl-popover, .pearl-usage-popover'

export function usePearlCraftEffects(rootRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current
    if (!root || typeof window === 'undefined') return
    if (/jsdom/i.test(navigator.userAgent || '')) return

    const attachedSegments = new Map<HTMLElement, () => void>()
    let scanFrame = 0
    let pendingRemovalCheck = false
    const pendingAddedNodes = new Set<HTMLElement>()

    const bindSegment = (el: HTMLElement) => {
      if (attachedSegments.has(el) || el.hasAttribute('data-state')) return
      if (typeof ResizeObserver !== 'function' || typeof MutationObserver !== 'function') return
      let state: string | undefined
      const syncSelection = () => {
        if (el.dataset.state !== state) return
        const selected = el.querySelector(SELECTED_SEGMENT)
        const index = selected ? Array.prototype.indexOf.call(el.children, selected) : -1
        state = `segment-${index}`
        if (el.dataset.state !== state) el.dataset.state = state
      }
      const selection = new MutationObserver(syncSelection)
      selection.observe(el, {
        childList: true,
        subtree: true,
        attributeFilter: ['aria-pressed', 'aria-selected', 'data-active', 'class'],
      })
      syncSelection()
      el.dataset.pearlSegment = ''

      let wrapObserver: ResizeObserver | undefined
      if (el.matches('.pearl-checkout-tabs, .flex-wrap, .b3-tabs')) {
        const checkRows = () => {
          const first = el.firstElementChild as HTMLElement | null
          const last = el.lastElementChild as HTMLElement | null
          el.toggleAttribute(
            'data-multiline',
            Boolean(first && last && last.offsetTop >= first.offsetTop + first.offsetHeight),
          )
        }
        wrapObserver = new ResizeObserver(checkRows)
        wrapObserver.observe(el)
        checkRows()
      }

      const stop = trackDualSpringIndicator(el, {
        selector: SELECTED_SEGMENT,
        leadingStiffness: 420,
        leadingDamping: 26,
        trailingStiffness: 220,
        trailingDamping: 20,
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

    const flushPendingScans = () => {
      scanFrame = 0
      if (pendingAddedNodes.size > 0) {
        for (const node of pendingAddedNodes) {
          if (!node.isConnected) continue
          if (node.matches(SEGMENT_SELECTOR)) {
            bindSegment(node)
            continue
          }
          if (node.childElementCount === 0 || node.closest(NOISE_ANCESTOR_SELECTOR)) continue
          node.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
        }
        pendingAddedNodes.clear()
      }
      if (pendingRemovalCheck) {
        pendingRemovalCheck = false
        for (const [el, stop] of attachedSegments.entries()) {
          if (!root.contains(el)) {
            stop()
            attachedSegments.delete(el)
          }
        }
      }
    }

    const scanSegments = (records?: MutationRecord[]) => {
      if (!records) {
        root.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
        return
      }
      for (const record of records) {
        if (record.removedNodes.length > 0) pendingRemovalCheck = true
        if (record.addedNodes.length === 0) continue
        const target = record.target as Element | null
        if (target?.closest?.(NOISE_ANCESTOR_SELECTOR)) continue
        for (const node of record.addedNodes) {
          if (!(node instanceof HTMLElement)) continue
          if (node.closest(NOISE_ANCESTOR_SELECTOR)) continue
          pendingAddedNodes.add(node)
        }
      }
      if (pendingAddedNodes.size === 0 && !pendingRemovalCheck) return
      if (!scanFrame) scanFrame = requestAnimationFrame(flushPendingScans)
    }

    scanSegments()
    const observer =
      typeof MutationObserver === 'function' ? new MutationObserver(scanSegments) : null
    observer?.observe(root, { childList: true, subtree: true })

    const supportsFineHover =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
        : true

    const ensureOpticalSurface = (event: Event) => {
      const target = event.target as Element | null
      const card = target?.closest?.(SPOTLIGHT_SELECTOR) as HTMLElement | null
      if (card && !card.hasAttribute('data-ui-spotlight')) {
        card.setAttribute('data-ui-spotlight', 'soft')
      }
    }
    if (supportsFineHover) {
      root.addEventListener('pointermove', ensureOpticalSurface, { passive: true })
    }
    const stopSpotlight = supportsFineHover
      ? mountOpticalPointerGlow({ selector: SPOTLIGHT_SELECTOR, target: root })
      : () => {}
    const stopScrollPause = observeScrollPause()

    // Also catch internal scroll containers (.pearl-main / sidebar) AND mobile touch-drag
    // so scroll-pause fires immediately on mobile finger drag and desktop inner scroll.
    let innerScrollTimer: number | null = null
    const markScrolling = (holdMs = 160) => {
      document.documentElement.setAttribute('data-ui-scrolling', 'true')
      if (innerScrollTimer !== null) window.clearTimeout(innerScrollTimer)
      innerScrollTimer = window.setTimeout(() => {
        innerScrollTimer = null
        document.documentElement.removeAttribute('data-ui-scrolling')
      }, holdMs)
    }
    const onInnerScroll = () => markScrolling(160)
    const onTouchMove = () => markScrolling(220)
    root.addEventListener('scroll', onInnerScroll, { passive: true, capture: true })
    if (!supportsFineHover) {
      root.addEventListener('touchmove', onTouchMove, { passive: true })
    }

    // Pause CSS animations automatically when tab is hidden -> 0% background GPU
    const syncVisibilityPause = () => {
      if (document.visibilityState === 'hidden') {
        document.documentElement.setAttribute('data-pearl-motion-paused', 'true')
      } else {
        document.documentElement.removeAttribute('data-pearl-motion-paused')
      }
    }
    syncVisibilityPause()
    document.addEventListener('visibilitychange', syncVisibilityPause)

    return () => {
      if (scanFrame) cancelAnimationFrame(scanFrame)
      pendingAddedNodes.clear()
      observer?.disconnect()
      for (const stop of attachedSegments.values()) stop()
      attachedSegments.clear()
      if (supportsFineHover) {
        root.removeEventListener('pointermove', ensureOpticalSurface)
      } else {
        root.removeEventListener('touchmove', onTouchMove)
      }
      root.removeEventListener('scroll', onInnerScroll, true)
      if (innerScrollTimer !== null) window.clearTimeout(innerScrollTimer)
      document.documentElement.removeAttribute('data-ui-scrolling')
      document.removeEventListener('visibilitychange', syncVisibilityPause)
      document.documentElement.removeAttribute('data-pearl-motion-paused')
      stopSpotlight()
      stopScrollPause()
    }
  }, [rootRef])
}
