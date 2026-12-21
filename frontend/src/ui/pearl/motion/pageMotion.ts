import { nextTick } from 'vue'
import type { Router, RouteLocationNormalized } from 'vue-router'
import { cancelPearlAppearanceMotion } from '../appearance-motion'

interface NavigationLoading {
  startNavigation: () => void
  endNavigation: () => void
}

// Keep route transition subtle and glare-free (no bright white sheen wash over cards).
const prismSheen = 'linear-gradient(112deg, transparent 44%, color-mix(in srgb, var(--accent) 8%, transparent) 50%, transparent 56%)'

/** The existing delayed loading state belongs to navigation, never page API requests. */
export function installPearlNavigationFeedback(router: Router, loading: NavigationLoading) {
  let pending: RouteLocationNormalized | null = null
  const removeStart = router.beforeEach((to, from) => {
    pending = to
    if (to.path === from.path || to.name === 'Home') loading.endNavigation()
    else loading.startNavigation()
  })
  const settle = (to: RouteLocationNormalized) => {
    // An aborted older route must not dismiss the newer route's loading indicator.
    if (pending !== to) return
    pending = null
    loading.endNavigation()
  }
  const removeEnd = router.afterEach(to => settle(to))
  const removeError = router.onError((_error, to) => settle(to))
  return () => {
    removeStart()
    removeEnd()
    removeError()
    pending = null
    loading.endNavigation()
  }
}

/** Reveal only the new reading surface; keep navigation, header and page geometry still. */
export function installPearlPageMotion(router: Router) {
  let animation: Animation | null = null
  let bloomAnimation: Animation | null = null
  let bloom: HTMLElement | null = null
  let ribbon: HTMLElement | null = null
  let ribbonTimer: number | null = null
  let surfaceObserver: IntersectionObserver | null = null
  let generation = 0
  let disposed = false
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  function cancel() {
    cancelPearlAppearanceMotion()
    generation += 1
    surfaceObserver?.disconnect()
    surfaceObserver = null
    animation?.cancel()
    bloomAnimation?.cancel()
    if (ribbonTimer !== null) {
      window.clearTimeout(ribbonTimer)
      ribbonTimer = null
    }
    bloom?.remove()
    ribbon?.remove()
    animation = null
    bloomAnimation = null
    bloom = null
    ribbon = null
  }

  async function reveal() {
    const current = generation
    await nextTick()
    if (disposed || current !== generation || reducedMotion.matches || document.hidden || router.currentRoute.value.name === 'Home') return
    // Authentication owns its bounded field entrance; do not fade the whole
    // panel again or paint a navigation bloom over the video/form split.
    if (document.querySelector('.pearl-auth-shell')) return
    const surface = document.querySelector<HTMLElement>('.pearl-main')
      ?? document.querySelector<HTMLElement>('#app main, #app [role="main"]')
    if (!surface || typeof surface.animate !== 'function') return
    // Only opacity touches real content; fixed controls keep their coordinate
    // system. The non-interactive bloom uses compositor transforms and opacity.
    // Use the browser's completed layout instead of forcing it during Vue's
    // route commit. The ink must never hold up the incoming content.
    surfaceObserver = new IntersectionObserver(([entry]) => {
      if (current !== generation) return
      surfaceObserver?.disconnect()
      surfaceObserver = null
      const bounds = entry.boundingClientRect
      const width = bounds.width || window.innerWidth
      const visibleHeight = Math.max(1, Math.min(bounds.height || window.innerHeight, window.innerHeight - Math.max(0, bounds.top)))
      const size = Math.min(420, width, visibleHeight)
      bloom = document.createElement('div')
      bloom.className = 'pearl-navigation-ink'
      bloom.setAttribute('aria-hidden', 'true')
      Object.assign(bloom.style, {
        position: 'fixed', pointerEvents: 'none', zIndex: '30',
        width: `${size}px`, height: `${size}px`,
        left: `${bounds.left + width / 2 - size / 2}px`,
        top: `${Math.max(0, bounds.top) + visibleHeight * .42 - size / 2}px`,
        background: prismSheen,
        contain: 'strict', willChange: 'transform, opacity',
      })
      document.body.appendChild(bloom)
      ribbon = document.createElement('div')
      ribbon.className = 'pearl-route-ribbon'
      ribbon.setAttribute('aria-hidden', 'true')
      document.body.appendChild(ribbon)
      const currentRibbon = ribbon
      ribbonTimer = window.setTimeout(() => {
        if (ribbon === currentRibbon) {
          ribbon.remove()
          ribbon = null
          ribbonTimer = null
        }
      }, 360)
      animation = surface.animate([
        { opacity: 0.88 },
        { opacity: 1 },
      ], {
        duration: 130,
        easing: 'cubic-bezier(.22,1,.36,1)',
      })
      bloomAnimation = bloom.animate([
        { transform: 'translateX(-10%) scaleX(0.97)', opacity: .016 },
        { transform: 'translateX(10%) scaleX(1.03)', opacity: 0 },
      ], { duration: 190, easing: 'cubic-bezier(.22,1,.36,1)' })
      const currentAnimation = animation
      void currentAnimation.finished.catch(() => {}).then(() => {
        if (animation !== currentAnimation) return
        animation = null
      })
      const currentBloom = bloomAnimation
      void currentBloom.finished.catch(() => {}).then(() => {
        if (bloomAnimation !== currentBloom) return
        bloomAnimation = null
        bloom?.remove()
        bloom = null
      })
    })
    surfaceObserver.observe(surface)
  }

  const removeStart = router.beforeEach(() => { cancel() })
  const removeEnd = router.afterEach((to, from, failure) => {
    if (failure || to.path === from.path || to.name === 'Home') return
    void reveal()
  })
  const removeError = router.onError(() => { cancel() })
  const onReducedMotion = () => { if (reducedMotion.matches) cancel() }
  // Reading/interaction wins over decoration; never leave a focused field masked.
  const onInteraction = () => { if (animation || bloomAnimation || surfaceObserver) cancel() }
  const onVisibility = () => { if (document.hidden) cancel() }
  reducedMotion.addEventListener('change', onReducedMotion)
  document.addEventListener('pointerdown', onInteraction, { passive: true })
  document.addEventListener('keydown', onInteraction)
  document.addEventListener('visibilitychange', onVisibility)

  return {
    reveal,
    dispose() {
      disposed = true
      cancel()
      removeStart()
      removeEnd()
      removeError()
      reducedMotion.removeEventListener('change', onReducedMotion)
      document.removeEventListener('pointerdown', onInteraction)
      document.removeEventListener('keydown', onInteraction)
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
