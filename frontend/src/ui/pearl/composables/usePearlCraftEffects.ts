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
].join(', ')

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
    if (attachedSegments.has(el)) return
    const stop = trackDualSpringIndicator(el, {
      selector: "[aria-pressed='true'], [data-active='true'], .tab-active",
      leadingStiffness: 380,
      leadingDamping: 29,
      trailingStiffness: 195,
      trailingDamping: 22,
    })
    attachedSegments.set(el, stop)
  }

  const scanSegments = () => {
    const root = shellRef.value
    if (!root) return
    root.querySelectorAll<HTMLElement>(SEGMENT_SELECTOR).forEach(bindSegment)
    for (const [el, stop] of attachedSegments.entries()) {
      if (!el.isConnected) {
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
      observer = new MutationObserver(() => {
        scanSegments()
      })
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
