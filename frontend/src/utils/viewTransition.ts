/**
 * Progressive-enhancement View Transition helper.
 * Falls back cleanly on unsupported browsers, jsdom, or prefers-reduced-motion.
 */
export function runViewTransition(update: () => void | Promise<void>): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    void update()
    return
  }
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const startVT = (
    document as Document & {
      startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void> }
    }
  ).startViewTransition

  if (prefersReduced || typeof startVT !== 'function') {
    void update()
    return
  }

  try {
    startVT.call(document, update)
  } catch {
    void update()
  }
}
