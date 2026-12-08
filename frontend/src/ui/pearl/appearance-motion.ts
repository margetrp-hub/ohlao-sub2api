const APPEARANCE_DURATION_MS = 240
let veil: HTMLElement | null = null
let animation: Animation | null = null
let cleanupTimer: ReturnType<typeof setTimeout> | undefined
let removeListeners: (() => void) | undefined

export function cancelPearlAppearanceMotion() {
  clearTimeout(cleanupTimer)
  cleanupTimer = undefined
  removeListeners?.()
  removeListeners = undefined
  animation?.cancel()
  animation = null
  veil?.remove()
  veil = null
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.pearlTransitioning
  }
}

/** Commit colors once; a non-interactive composited wash supplies the soft reveal.
 * Interpolating inherited palette tokens restyles every table cell on every frame.
 * Document snapshots suppress hit-testing, so the real form stays in place.
 */
export function transitionPearlAppearance(commit: () => void, event?: MouseEvent) {
  cancelPearlAppearanceMotion()
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (!event || reduced?.matches || document.visibilityState === 'hidden' || typeof HTMLElement.prototype.animate !== 'function') {
    commit()
    return
  }

  const previousCanvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()
  const layer = document.createElement('div')
  layer.className = 'pearl-appearance-veil'
  layer.setAttribute('aria-hidden', 'true')
  layer.setAttribute('inert', '')
  layer.style.background = previousCanvas || 'transparent'
  document.body.appendChild(layer)
  veil = layer
  let committed = false
  try {
    document.documentElement.dataset.pearlTransitioning = 'true'
    commit()
    committed = true
    // Palette colors commit once. The permanent motion policy keeps hover
    // transforms/opacity without restyling the whole page again at cleanup.
    const current = layer.animate([{ opacity: .48 }, { opacity: 0 }], {
      duration: APPEARANCE_DURATION_MS,
      easing: 'cubic-bezier(.25,.5,.25,1)',
      fill: 'both',
    })
    animation = current
    const finish = () => { if (animation === current) cancelPearlAppearanceMotion() }
    void current.finished.then(finish, finish)
    cleanupTimer = setTimeout(finish, APPEARANCE_DURATION_MS + 180)
    const onHidden = () => { if (document.hidden) finish() }
    const onReduced = () => { if (reduced?.matches) finish() }
    document.addEventListener('visibilitychange', onHidden)
    reduced?.addEventListener?.('change', onReduced)
    removeListeners = () => {
      document.removeEventListener('visibilitychange', onHidden)
      reduced?.removeEventListener?.('change', onReduced)
    }
  } catch (error) {
    cancelPearlAppearanceMotion()
    if (!committed) throw error
  }
}
