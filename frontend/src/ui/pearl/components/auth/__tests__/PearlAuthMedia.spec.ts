import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import PearlAuthMedia from '../PearlAuthMedia.vue'

const compact = ref(false)
const reduced = ref(false)
vi.mock('@vueuse/core', () => ({
  useMediaQuery: (query: string) => query.includes('max-width') ? compact : reduced,
}))

const mounted: ReturnType<typeof mount>[] = []
const originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection')
let reducedMedia: EventTarget & { matches: boolean }
let connection: EventTarget & { saveData: boolean; effectiveType: string }

beforeEach(() => {
  compact.value = false
  reduced.value = false
  reducedMedia = Object.assign(new EventTarget(), { matches: false })
  connection = Object.assign(new EventTarget(), { saveData: false, effectiveType: '4g' })
  vi.spyOn(window, 'matchMedia').mockReturnValue(reducedMedia as MediaQueryList)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
})

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.restoreAllMocks()
  delete (window as { __APP_CONFIG__?: unknown }).__APP_CONFIG__
  if (originalConnection) Object.defineProperty(navigator, 'connection', originalConnection)
  else Reflect.deleteProperty(navigator, 'connection')
})

async function setup() {
  const wrapper = mount(PearlAuthMedia)
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('Pearl authentication media', () => {
  it('automatically plays only the muted relay film without visible controls', async () => {
    const wrapper = await setup()
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    expect(wrapper.get('.login-scene-poster').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(wrapper.findAll('img')).toHaveLength(1)
    expect(wrapper.findAll('button')).toHaveLength(0)
    const video = wrapper.get('video').element as HTMLVideoElement
    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.playsInline).toBe(true)
    expect(video.controls).toBe(false)
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
  })

  it('keeps the poster after autoplay is blocked without a retry control or automatic retry', async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new DOMException('Gesture required', 'NotAllowedError'))
    const wrapper = await setup()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.get('.login-scene-poster').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(wrapper.find('button').exists()).toBe(false)
    compact.value = true
    await flushPromises()
    compact.value = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
    expect(wrapper.find('video').exists()).toBe(false)
    const fresh = await setup()
    await flushPromises()
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2)
    expect(fresh.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
  })

  it('uses only posters on a compact viewport and releases video when it narrows', async () => {
    compact.value = true
    const wrapper = await setup()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('.login-scene-poster').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
    compact.value = false
    await flushPromises()
    const video = wrapper.get('video').element
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    compact.value = true
    await flushPromises()
    expect(video.hasAttribute('src')).toBe(false)
    expect(wrapper.find('video').exists()).toBe(false)
  })

  it('keeps reduced motion on the poster without loading a film', async () => {
    reduced.value = true
    reducedMedia.matches = true
    const wrapper = await setup()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('.login-scene-poster').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
  })

  it('preserves the existing SaveData lifecycle and recovers without remounting the layout', async () => {
    connection.saveData = true
    const wrapper = await setup()
    expect(wrapper.find('video').exists()).toBe(false)
    connection.saveData = false
    connection.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1)
  })

  it('pauses in a hidden tab and resumes the same film when the tab returns', async () => {
    let hidden = false
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    const wrapper = await setup()
    const video = wrapper.get('video').element
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled()
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(wrapper.get('video').element).toBe(video)
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2)
  })

  it('uses watermark-free subsite default image instead of main-site video on subsites', async () => {
    const win = window as { __APP_CONFIG__?: Record<string, unknown> }
    win.__APP_CONFIG__ = { is_subsite: true }
    const wrapper = await setup()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.get('.login-scene-poster').attributes('src')).toContain('subsite-default.webp')
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled()
  })

  it('renders custom subsite image or video and blocks svg urls', async () => {
    const win = window as { __APP_CONFIG__?: Record<string, unknown> }
    win.__APP_CONFIG__ = {
      is_subsite: true,
      subsite_login_media_url: 'https://cdn.example.com/custom-bg.png',
      subsite_login_media_type: 'image',
    }
    const imgWrapper = await setup()
    expect(imgWrapper.find('video').exists()).toBe(false)
    expect(imgWrapper.get('.login-scene-poster').attributes('src')).toBe('https://cdn.example.com/custom-bg.png')

    ;(window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__ = {
      is_subsite: true,
      subsite_login_media_url: 'https://cdn.example.com/intro.mp4',
      subsite_login_media_type: 'video',
    }
    const videoWrapper = await setup()
    expect(videoWrapper.get('video').attributes('src')).toBe('https://cdn.example.com/intro.mp4')

    ;(window as { __APP_CONFIG__?: Record<string, unknown> }).__APP_CONFIG__ = {
      is_subsite: true,
      subsite_login_media_url: 'https://cdn.example.com/bad.svg',
      subsite_login_media_type: 'image',
    }
    const svgFallbackWrapper = await setup()
    expect(svgFallbackWrapper.get('.login-scene-poster').attributes('src')).toContain('subsite-default.webp')
  })
})
