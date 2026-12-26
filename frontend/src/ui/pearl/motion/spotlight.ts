import { mountOpticalPointerGlow } from '@ai-design-system/effects'

/**
 * Damped optical pointer spotlight tracker for Pearl workspace cards.
 * Powered by @ai-design-system/effects mountOpticalPointerGlow (frame-rate independent
 * exponential inertia, first-entry snap, 0.1px precision, zero idle CPU).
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
  '.overview-grid section',
  '.inventory-item',
  '.account-card',
].join(', ')

export function installPearlSpotlight(root: HTMLElement | Document = document): () => void {
  const ensureOpticalSurface = (event: Event) => {
    const target = event.target as Element | null
    const card = target?.closest?.(SPOTLIGHT_SELECTOR) as HTMLElement | null
    if (card && !card.hasAttribute('data-ui-spotlight')) {
      card.setAttribute('data-ui-spotlight', 'soft')
    }
  }
  root.addEventListener('pointermove', ensureOpticalSurface, { passive: true })
  const stopEngine = mountOpticalPointerGlow({
    selector: SPOTLIGHT_SELECTOR,
    target: root,
  })
  return () => {
    root.removeEventListener('pointermove', ensureOpticalSurface)
    stopEngine()
  }
}
