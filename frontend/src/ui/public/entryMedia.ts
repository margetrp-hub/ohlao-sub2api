// Discover the poster early and transfer the same video element to its page.
export const AUTH_VIDEO = '/assets/theme/login-videos/space-relay-stream-r77.mp4'
export const AUTH_POSTER = '/assets/theme/login-videos/space-relay-stream-r77.webp'
const entryId = 'sub2api-entry-video'
export function warmEntryMedia(path: string) {
  const isSubsite = typeof window !== 'undefined' && Boolean((window as { __APP_CONFIG__?: { is_subsite?: boolean } }).__APP_CONFIG__?.is_subsite)
  if (isSubsite) return
  const auth = /^\/(login|register|forgot-password|reset-password)$/.test(path)
  const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean; effectiveType?: string } }).connection
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (!auth || document.hidden || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || '') || reduced.matches || matchMedia('(max-width: 860px)').matches) return
  if (document.getElementById(entryId)) return
  const video = document.createElement('video')
  // Auth scripts and the active locale must arrive before the film competes for
  // bandwidth. LoginBackdrop starts this element when the form is mounted.
  video.id = entryId; video.hidden = true; video.preload = 'none'
  video.muted = true; video.playsInline = true; video.loop = true
  video.src = AUTH_VIDEO
  video.poster = AUTH_POSTER
  const poster = document.createElement('link')
  poster.rel = 'preload'; poster.setAttribute('as', 'image'); poster.href = video.poster
  document.head.append(poster)
  document.body.append(video)
  // An abandoned entry (failed app import, hidden tab or changed preference)
  // must not keep downloading. Claiming transfers all lifecycle ownership.
  const detach = () => {
    clearTimeout(expiry)
    document.removeEventListener('visibilitychange', preferenceChanged)
    reduced.removeEventListener?.('change', preferenceChanged)
    connection?.removeEventListener?.('change', preferenceChanged)
    video.removeEventListener('ohlao-media-claimed', detach)
    poster.remove()
  }
  const discard = () => {
    detach()
    video.removeAttribute('src'); video.load(); video.remove()
  }
  const preferenceChanged = () => {
    if (document.hidden || reduced.matches || connection?.saveData || /^(slow-)?2g$/.test(connection?.effectiveType || '')) discard()
  }
  const expiry = window.setTimeout(discard, 30_000)
  document.addEventListener('visibilitychange', preferenceChanged)
  reduced.addEventListener?.('change', preferenceChanged)
  connection?.addEventListener?.('change', preferenceChanged)
  video.addEventListener('ohlao-media-claimed', detach, { once: true })
}
export function claimEntryMedia(source: string) {
  const video = document.getElementById(entryId) as HTMLVideoElement | null
  if (!video || video.getAttribute('src') !== source) return undefined
  video.dispatchEvent(new Event('ohlao-media-claimed'))
  video.removeAttribute('id'); video.hidden = false
  return video
}
