import type { Ref } from 'vue'

// A tall chapter needs its own reading stops before we can turn to the next one.
export function chapterStops(tops: number[], viewport: number, end: number) {
  const stops: number[] = [0]
  for (const top of [...tops, end]) {
    const y = Math.min(end, Math.max(0, top))
    let last = stops[stops.length - 1]
    // Allow the whitespace at a chapter boundary to clear the sticky header.
    while (viewport > 0 && y - last > viewport + 96) {
      last += Math.min(viewport * 0.85, y - last - viewport)
      stops.push(last)
    }
    if (y > last + 4) stops.push(y)
  }
  if (stops.length > 2 && end - stops[stops.length - 2] < 48) stops.splice(-2, 1)
  return stops
}

export function useHomePaging(landing: Ref<HTMLElement | undefined>) {
  // Let the browser's native compositor-threaded wheel/trackpad scrolling run
  // unobstructed without non-passive wheel hijacking or chapter opacity flashes.
  // Only the explicit "Scroll to explore" button jumps smoothly to section 2.
  return () => {
    const root = landing.value
    const target = root?.children[1] as HTMLElement | undefined
    if (!target) return
    const header = document.querySelector('.gateway-bar')?.getBoundingClientRect().height ?? 0
    const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    const top = Math.min(end, Math.max(0, window.scrollY + target.getBoundingClientRect().top - header))
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    window.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
  }
}
