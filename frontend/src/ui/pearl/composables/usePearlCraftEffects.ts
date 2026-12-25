import { onBeforeUnmount, onMounted, type Ref } from 'vue'
import {
  trackDualSpringIndicator,
} from '@ai-design-system/effects'
import { installPearlSpotlight } from '../motion/spotlight'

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
].join(', ')

const SELECTED_SEGMENT = ':scope > :is([aria-pressed="true"], [aria-selected="true"], [data-active="true"], .tab-active)'

/**
 * 在 PearlWorkspaceShell 全站注入 @ai-design-system/effects 的运行时动效原语：
 * 1. 所有分段切换器的双弹簧拉伸指示器（trackDualSpringIndicator）
 * 2. 真实指针坐标光学聚光高光（--spot-x / --spot-y）
 * 注：Pearl 已在 surfaces.css 中使用纯 CSS 静默常驻细滚动条，不再启用
 * enableAutoHideScrollbars() 以避免滚动起止时改写 <html> 属性触发全树样式重算。
 */
export function usePearlCraftEffects(shellRef: Ref<HTMLElement | null>) {
  let observer: MutationObserver | null = null
  const attachedSegments = new Map<HTMLElement, () => void>()
  const NOISE_ANCESTOR_SELECTOR = 'svg, tbody, code, pre, .ui-rolling-num, .pearl-table-body, .pearl-select-panel, .pearl-usage-table, .pearl-mobile-rows, .pearl-popover, .pearl-usage-popover'
  let stopSpotlight = () => {}
  let scanFrame = 0
  let pendingRemovalCheck = false
  const pendingAddedNodes = new Set<HTMLElement>()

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
    const root = shellRef.value
    if (!root) {
      pendingAddedNodes.clear()
      pendingRemovalCheck = false
      return
    }
    if (pendingAddedNodes.size > 0) {
      for (const node of pendingAddedNodes) {
        if (!node.isConnected) continue
        if (node.matches(SEGMENT_SELECTOR)) {
          bindSegment(node)
          continue
        }
        if (node.childElementCount === 0) continue
        if (node.closest(NOISE_ANCESTOR_SELECTOR)) continue
        node.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
      }
      pendingAddedNodes.clear()
    }
    if (pendingRemovalCheck) {
      pendingRemovalCheck = false
      if (attachedSegments.size > 0) {
        for (const [el, stop] of attachedSegments.entries()) {
          if (!root.contains(el)) {
            stop()
            attachedSegments.delete(el)
          }
        }
      }
    }
  }

  const scanSegments = (records?: MutationRecord[]) => {
    const root = shellRef.value
    if (!root) return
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
    if (typeof requestAnimationFrame === 'function') {
      if (!scanFrame) scanFrame = requestAnimationFrame(flushPendingScans)
    } else {
      flushPendingScans()
    }
  }

  onMounted(() => {
    const root = shellRef.value
    if (!root) return
    scanSegments()
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(scanSegments)
      observer.observe(root, { childList: true, subtree: true })
    }
    stopSpotlight = installPearlSpotlight(root)
  })

  onBeforeUnmount(() => {
    if (scanFrame) {
      cancelAnimationFrame(scanFrame)
      scanFrame = 0
    }
    pendingAddedNodes.clear()
    pendingRemovalCheck = false
    observer?.disconnect()
    observer = null
    for (const stop of attachedSegments.values()) stop()
    attachedSegments.clear()
    stopSpotlight()
  })
}
