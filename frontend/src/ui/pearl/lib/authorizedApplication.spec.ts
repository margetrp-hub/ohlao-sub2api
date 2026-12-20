import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizeApplicationFrame, isTrustedEmbeddedOrigin } from './authorizedApplication'

const destination = new URL('/studio/', window.location.origin).toString()
let frame: Window
let postMessage: ReturnType<typeof vi.fn>
let activeUrl: string
beforeEach(() => {
  vi.useFakeTimers()
  postMessage = vi.fn()
  frame = { postMessage } as unknown as Window
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })
function open(getToken = () => 'private-session') {
  const launch = authorizeApplicationFrame(destination + '?token=old', getToken, () => frame)
  activeUrl = launch.url
  return launch
}
function message(type: string, overrides: Partial<MessageEventInit> = {}) {
  const state = new URL(activeUrl).searchParams.get('state')
  window.dispatchEvent(new MessageEvent('message', { origin: new URL(destination).origin, source: frame, data: { type, state, ok: true }, ...overrides }))
}
describe('direct Studio frame authorization', () => {
  it('opens the original page without a popup or URL credentials, then exchanges once with the exact frame', async () => {
    const popup = vi.spyOn(window, 'open')
    const launch = open()
    expect(new URL(launch.url).pathname).toBe('/studio/')
    expect(launch.url).not.toContain('private-session')
    expect(new URL(launch.url).searchParams.has('token')).toBe(false)
    message('ohlao:studio:ready', { origin: 'https://wrong.invalid' })
    message('ohlao:studio:ready', { source: window })
    message('ohlao:studio:ready', { data: { type: 'ohlao:studio:ready', state: 'wrong' } })
    message('ohlao:studio:result')
    expect(postMessage).not.toHaveBeenCalled()
    message('ohlao:studio:ready'); message('ohlao:studio:ready')
    expect(postMessage).toHaveBeenCalledOnce()
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ token: 'private-session' }), new URL(destination).origin)
    message('ohlao:studio:result')
    await launch.result
    expect(vi.getTimerCount()).toBe(0)
    expect(popup).not.toHaveBeenCalled()
  })
  it('cancels the receiver and ignores the previous attempt when retrying', async () => {
    const first = open()
    const oldState = new URL(first.url).searchParams.get('state')
    const rejected = expect(first.result).rejects.toThrow('AUTHORIZATION_CANCELLED')
    first.cancel()
    await rejected
    expect(postMessage).toHaveBeenCalledWith({ type: 'ohlao:studio:cancel', state: oldState }, new URL(destination).origin)
    const retry = open()
    postMessage.mockClear()
    message('ohlao:studio:ready', { data: { type: 'ohlao:studio:ready', state: oldState } })
    expect(postMessage).not.toHaveBeenCalled()
    message('ohlao:studio:ready'); message('ohlao:studio:result')
    await retry.result
  })
  it('releases listeners on timeout and ignores a late success', async () => {
    const launch = open()
    const rejected = expect(launch.result).rejects.toThrow('AUTHORIZATION_TIMEOUT')
    await vi.advanceTimersByTimeAsync(30_000)
    await rejected
    postMessage.mockClear()
    message('ohlao:studio:ready')
    expect(postMessage).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('reports expired login and failed exchange without success', async () => {
    const launch = authorizeApplicationFrame(destination, () => null, () => frame)
    activeUrl = launch.url
    const rejected = expect(launch.result).rejects.toThrow('LOGIN_EXPIRED')
    message('ohlao:studio:ready')
    await rejected
    expect(postMessage.mock.calls.some(call => 'token' in call[0])).toBe(false)
    const retry = open()
    const failed = expect(retry.result).rejects.toThrow('AUTHORIZATION_FAILED')
    message('ohlao:studio:ready')
    message('ohlao:studio:result', { data: { type: 'ohlao:studio:result', state: new URL(retry.url).searchParams.get('state'), ok: false } })
    await failed
  })
  it('blocks untrusted external origins from receiving auth tokens', () => {
    expect(isTrustedEmbeddedOrigin('https://evil.example.invalid/studio/')).toBe(false)
    expect(isTrustedEmbeddedOrigin('/studio/studio.html')).toBe(true)
    expect(() => authorizeApplicationFrame('https://evil.example.invalid/studio/', () => 'private-session', () => frame)).toThrow('UNTRUSTED_DESTINATION')
    expect(postMessage).not.toHaveBeenCalled()
  })
})
