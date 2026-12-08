import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUTH_VIDEO, HOME_VIDEO, claimEntryMedia, warmEntryMedia } from '../entryMedia'

afterEach(() => {
  const pending = document.getElementById('ohlao-entry-video')
  if (pending) claimEntryMedia(pending.getAttribute('src')!)?.remove()
  document.querySelectorAll('link[rel="preload"]').forEach(e => e.remove())
  delete (window as { __APP_CONFIG__?: unknown }).__APP_CONFIG__
  vi.restoreAllMocks()
})
describe('first visible media', () => {
  it('discovers the auth poster without downloading the film before mount, then transfers the element once', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    warmEntryMedia('/login')
    const early = document.querySelector('video')
    expect(early?.src).toContain(AUTH_VIDEO)
    expect(early?.preload).toBe('none')
    expect(document.querySelector('link[rel="preload"]')?.getAttribute('as')).toBe('image')
    warmEntryMedia('/login')
    expect(document.querySelectorAll('video')).toHaveLength(1)
    const claimed = claimEntryMedia(AUTH_VIDEO)!
    expect(claimed).toBe(early)
    expect(claimed.hidden).toBe(false)
    expect(claimEntryMedia(AUTH_VIDEO)).toBeUndefined()
    claimed.remove()
  })
  it('does not warm media on internal routes or when reduced motion is requested', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    warmEntryMedia('/login'); warmEntryMedia('/'); warmEntryMedia('/admin/usage')
    expect(document.querySelector('video')).toBeNull()
    expect(claimEntryMedia(HOME_VIDEO)).toBeUndefined()
  })
  it('releases an unclaimed download when the entry is hidden, then can start again', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    warmEntryMedia('/login')
    const abandoned = document.querySelector('video')!
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(document.querySelector('video')).toBeNull()
    expect(abandoned.getAttribute('src')).toBeNull()
    expect(load).toHaveBeenCalledOnce()
    hidden.mockReturnValue(false)
    warmEntryMedia('/login')
    const claimed = claimEntryMedia(AUTH_VIDEO)!
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(claimed.getAttribute('src')).toBe(AUTH_VIDEO)
    claimed.remove()
  })
  it('skips main-site video warmup on subsite domains', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    ;(window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__ = { is_subsite: true }
    warmEntryMedia('/login')
    expect(document.querySelector('video')).toBeNull()
    expect(document.querySelector('link[rel="preload"]')).toBeNull()
  })
})
