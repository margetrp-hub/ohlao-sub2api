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
  return mountOpticalPointerGlow({
    selector: SPOTLIGHT_SELECTOR,
    xVar: '--spot-x',
    yVar: '--spot-y',
    target: root,
  })
}
