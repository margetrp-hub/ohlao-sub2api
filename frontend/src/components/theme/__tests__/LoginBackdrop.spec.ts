import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import LoginBackdrop from '../LoginBackdrop.vue'

const mounted: ReturnType<typeof mount>[] = []
const originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection')
let reducedMotion: EventTarget & { matches: boolean }
let connection: EventTarget & { saveData: boolean; effectiveType: string }

beforeEach(() => {
  reducedMotion = Object.assign(new EventTarget(), { matches: false })
  connection = Object.assign(new EventTarget(), { saveData: false, effectiveType: '4g' })
  vi.spyOn(window, 'matchMedia').mockReturnValue(reducedMotion as MediaQueryList)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
})

function setup(props: { motion?: boolean; defer?: boolean } = {}) {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const load = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  const wrapper = mount(LoginBackdrop, { props: { theme: 'space-relay', motion: true, entering: false, ...props } })
  mounted.push(wrapper)
  return { wrapper, play, pause, load }
}

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
  vi.restoreAllMocks()
  if (originalConnection) Object.defineProperty(navigator, 'connection', originalConnection)
  else Reflect.deleteProperty(navigator, 'connection')
})

describe('login background video', () => {
  it('reuses the relay media for liquid glass while keeping its theme identity', async () => {
    const { wrapper } = setup({ defer: true })
    await wrapper.setProps({ theme: 'liquid-glass' })
    expect(wrapper.get('img').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(wrapper.find('video').exists()).toBe(false)
    await wrapper.setProps({ defer: false })
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    expect(wrapper.attributes('data-theme')).toBe('liquid-glass')
  })

  it('shows the poster immediately and waits for the portal before assigning a video source', async () => {
    const { wrapper, play } = setup({ defer: true })
    await flushPromises()
    expect(wrapper.get('img').attributes('src')).toContain('space-relay-stream-r77.webp')
    expect(wrapper.get('img').attributes('fetchpriority')).toBe('high')
    expect(wrapper.find('video').exists()).toBe(false)
    expect(play).not.toHaveBeenCalled()

    await wrapper.setProps({ theme: 'cute-space' })
    expect(wrapper.get('img').attributes('src')).toContain('cute-space.webp')
    expect(wrapper.find('video').exists()).toBe(false)
    await wrapper.setProps({ defer: false })
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('cute-space.mp4')
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('loads without a portal by default and resumes a manually paused video in place', async () => {
    const { wrapper, play, pause } = setup()
    await flushPromises()
    const video = wrapper.get('video').element
    expect(play).toHaveBeenCalledTimes(1)
    expect(video.muted).toBe(true)
    expect(video.preload).toBe('auto')
    await wrapper.setProps({ motion: false })
    expect(pause).toHaveBeenCalled()
    expect(wrapper.get('video').element).toBe(video)
    await wrapper.setProps({ motion: true })
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(2)
    expect(wrapper.get('video').element).toBe(video)
  })

  it('does not download a video while motion is initially disabled', async () => {
    const { wrapper, play } = setup({ motion: false })
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(play).not.toHaveBeenCalled()
    expect(wrapper.attributes('data-media-state')).toBe('paused')
    await wrapper.setProps({ motion: true })
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    expect(play).toHaveBeenCalledTimes(1)
  })

  it.each([
    { saveData: true, effectiveType: '4g' },
    { saveData: false, effectiveType: '2g' },
    { saveData: false, effectiveType: 'slow-2g' },
  ])('keeps a poster under the network constraint %j and recovers after it clears', async network => {
    Object.assign(connection, network)
    const { wrapper, play } = setup()
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    await wrapper.setProps({ motion: false })
    await wrapper.setProps({ motion: true })
    expect(wrapper.find('video').exists()).toBe(false)
    expect(play).not.toHaveBeenCalled()

    Object.assign(connection, { saveData: false, effectiveType: '4g' })
    connection.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('space-relay-stream-r77.mp4')
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('aborts a loaded source when SaveData turns on and respects a manual pause on recovery', async () => {
    const { wrapper, play, pause, load } = setup()
    await flushPromises()
    const oldVideo = wrapper.get('video').element
    connection.saveData = true
    connection.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(oldVideo.hasAttribute('src')).toBe(false)
    expect(pause).toHaveBeenCalled()
    expect(load).toHaveBeenCalledTimes(1)
    expect(wrapper.find('video').exists()).toBe(false)

    await wrapper.setProps({ motion: false })
    connection.saveData = false
    connection.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(play).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ motion: true })
    await flushPromises()
    expect(wrapper.get('video').element).not.toBe(oldVideo)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('never enables video against reduced motion, and follows live preference changes', async () => {
    reducedMotion.matches = true
    const { wrapper, play } = setup()
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    await wrapper.setProps({ motion: false })
    await wrapper.setProps({ motion: true })
    expect(play).not.toHaveBeenCalled()
    reducedMotion.matches = false
    reducedMotion.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(1)
    const oldVideo = wrapper.get('video').element
    reducedMotion.matches = true
    reducedMotion.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    expect(oldVideo.hasAttribute('src')).toBe(false)
  })

  it('waits while hidden, then pauses and resumes the same loaded video on visibility changes', async () => {
    let hidden = true
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
    const { wrapper, play, pause } = setup()
    await flushPromises()
    expect(wrapper.find('video').exists()).toBe(false)
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    const video = wrapper.get('video').element
    expect(play).toHaveBeenCalledTimes(1)
    hidden = true
    document.dispatchEvent(new Event('visibilitychange'))
    expect(pause).toHaveBeenCalled()
    hidden = false
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(wrapper.get('video').element).toBe(video)
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('releases the previous scene when deferring again and resumes only the current theme', async () => {
    const { wrapper, play } = setup()
    await flushPromises()
    const oldVideo = wrapper.get('video').element
    await wrapper.setProps({ defer: true, theme: 'wasteland-industrial' })
    expect(wrapper.find('video').exists()).toBe(false)
    expect(oldVideo.hasAttribute('src')).toBe(false)
    await wrapper.setProps({ defer: false })
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('wasteland-industrial.mp4')
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('leaves a poster after media failure without retrying until the theme changes', async () => {
    const { wrapper, play } = setup()
    await flushPromises()
    await wrapper.get('video').trigger('error')
    expect(wrapper.find('video').exists()).toBe(false)
    expect(wrapper.get('img').attributes('src')).toContain('space-relay-stream-r77.webp')
    await wrapper.setProps({ motion: false })
    await wrapper.setProps({ motion: true })
    expect(play).toHaveBeenCalledTimes(1)
    await wrapper.setProps({ theme: 'cute-space' })
    await flushPromises()
    expect(wrapper.get('video').attributes('src')).toContain('cute-space.mp4')
    expect(play).toHaveBeenCalledTimes(2)
  })

  it('reports current autoplay denial so the visible control can offer play', async () => {
    const { wrapper, play } = setup({ defer: true })
    play.mockRejectedValueOnce(new DOMException('Gesture required', 'NotAllowedError'))
    await wrapper.setProps({ defer: false })
    await flushPromises()
    expect(wrapper.emitted('blocked')).toHaveLength(1)
    await wrapper.setProps({ motion: false })
    await wrapper.setProps({ motion: true })
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(2)
    expect(wrapper.emitted('blocked')).toHaveLength(1)
  })

  it.each(['theme', 'pause', 'unmount'])('ignores a stale play rejection after %s', async change => {
    const { wrapper, play } = setup({ defer: true })
    let rejectPlay!: (error: Error) => void
    play.mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectPlay = reject }))
    await wrapper.setProps({ defer: false })
    await flushPromises()
    if (change === 'theme') await wrapper.setProps({ theme: 'cute-space' })
    if (change === 'pause') await wrapper.setProps({ motion: false })
    if (change === 'unmount') wrapper.unmount()
    rejectPlay(new DOMException('Old play request', 'NotAllowedError'))
    await flushPromises()
    expect(wrapper.emitted('blocked')).toBeUndefined()
    if (change === 'theme') {
      expect(wrapper.get('video').attributes('src')).toContain('cute-space.mp4')
      expect(play).toHaveBeenCalledTimes(2)
    }
  })

  it('removes its listeners and media source on unmount', async () => {
    const removeDocumentListener = vi.spyOn(document, 'removeEventListener')
    const removeNetworkListener = vi.spyOn(connection, 'removeEventListener')
    const removeMotionListener = vi.spyOn(reducedMotion, 'removeEventListener')
    const { wrapper, play, load } = setup()
    await flushPromises()
    const video = wrapper.get('video').element
    wrapper.unmount()
    expect(video.hasAttribute('src')).toBe(false)
    expect(load).toHaveBeenCalledTimes(1)
    expect(removeDocumentListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function))
    expect(removeNetworkListener).toHaveBeenCalledWith('change', expect.any(Function))
    expect(removeMotionListener).toHaveBeenCalledWith('change', expect.any(Function))
    connection.dispatchEvent(new Event('change'))
    reducedMotion.dispatchEvent(new Event('change'))
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(play).toHaveBeenCalledTimes(1)
  })
})
