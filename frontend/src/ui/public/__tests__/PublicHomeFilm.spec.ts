import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PublicHomeFilm from '../PublicHomeFilm.vue'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function setup(reduced = false) {
  const motion = Object.assign(new EventTarget(), { matches: reduced })
  vi.stubGlobal('matchMedia', () => motion)
  let notify: (entries: Partial<IntersectionObserverEntry>[]) => void
  const disconnect = vi.fn()
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof notify) { notify = callback }
    observe = vi.fn()
    disconnect = disconnect
  })
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  const wrapper = mount(PublicHomeFilm, { props: { src: '/film.mp4', poster: '/still.webp' } })
  const visible = (ratio: number) => notify([{ isIntersecting: ratio > 0, intersectionRatio: ratio }])
  return { wrapper, visible, motion, hidden, play, pause, disconnect }
}

describe('homepage chapter films', () => {
  it('loads in view, pauses offscreen or when hidden and releases on route change', () => {
    const { wrapper, visible, play, pause, hidden, disconnect } = setup()
    const film = wrapper.get('video').element
    expect(film.getAttribute('src')).toBeNull()
    visible(0.9)
    expect(film.getAttribute('src')).toBe('/film.mp4')
    expect(play).toHaveBeenCalledOnce()
    visible(0)
    expect(pause).toHaveBeenCalledOnce()
    hidden.mockReturnValue(true)
    visible(1)
    expect(play).toHaveBeenCalledOnce()
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(play).toHaveBeenCalledTimes(2)
    wrapper.unmount()
    expect(disconnect).toHaveBeenCalledOnce()
    expect(film.getAttribute('src')).toBeNull()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('keeps only the poster while reduced motion is enabled, including live changes', () => {
    const { wrapper, visible, motion, play } = setup(true)
    visible(1)
    expect(play).not.toHaveBeenCalled()
    expect(wrapper.get('video').attributes('poster')).toBe('/still.webp')
    motion.matches = false
    motion.dispatchEvent(new Event('change'))
    expect(play).toHaveBeenCalledOnce()
    motion.matches = true
    motion.dispatchEvent(new Event('change'))
    expect(wrapper.get('video').attributes('src')).toBeUndefined()
    wrapper.unmount()
  })
})
