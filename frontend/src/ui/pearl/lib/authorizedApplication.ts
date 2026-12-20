/** Verify that an embedded application destination belongs to the same trusted origin. */
export function isTrustedEmbeddedOrigin(destination: string, host: Pick<Window, 'location'> = window): boolean {
  try {
    const target = new URL(destination, host.location.origin)
    if (target.username || target.password) return false
    const isSecure =
      target.protocol === 'https:' ||
      (target.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))
    if (!isSecure) return false
    return target.origin === host.location.origin
  } catch {
    return false
  }
}

/** Directly load the configured application; send credentials only to its exact same-origin frame. */
export function authorizeApplicationFrame(destination: string, getToken: () => string | null, getFrameWindow: () => Window | null, host = window) {
  const target = new URL(destination, host.location.origin)
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname))) throw new Error('INSECURE_DESTINATION')
  if (target.username || target.password) throw new Error('INVALID_DESTINATION')
  if (!isTrustedEmbeddedOrigin(target.toString(), host)) throw new Error('UNTRUSTED_DESTINATION')
  for (const key of ['token', 'access_token', 'auth_token', 'refresh_token', 'jwt', 'user_id', 'src_url', 'ui_mode']) target.searchParams.delete(key)
  const state = host.crypto.randomUUID()
  target.searchParams.set('ohlao_authorize', '1')
  target.searchParams.set('parent_origin', host.location.origin)
  target.searchParams.set('state', state)
  let finished = false
  let sent = false
  let resolve!: () => void
  let reject!: (reason: Error) => void
  const result = new Promise<void>((yes, no) => { resolve = yes; reject = no })
  function cleanup() { host.removeEventListener('message', onMessage); host.clearTimeout(timeout) }
  function fail(code: string) {
    if (finished) return
    finished = true
    cleanup()
    getFrameWindow()?.postMessage({ type: 'ohlao:studio:cancel', state }, target.origin)
    reject(new Error(code))
  }
  function onMessage(event: MessageEvent) {
    const frame = getFrameWindow()
    if (finished || !frame || event.source !== frame || event.origin !== target.origin || event.origin !== host.location.origin || event.data?.state !== state) return
    if (event.data.type === 'ohlao:studio:ready' && !sent) {
      const token = getToken()
      if (!token) { fail('LOGIN_EXPIRED'); return }
      sent = true
      frame.postMessage({ type: 'ohlao:studio:authorize', state, token }, target.origin)
    } else if (event.data.type === 'ohlao:studio:result' && sent) {
      if (!event.data.ok) { fail('AUTHORIZATION_FAILED'); return }
      finished = true
      cleanup()
      resolve()
    }
  }
  host.addEventListener('message', onMessage)
  const timeout = host.setTimeout(() => fail('AUTHORIZATION_TIMEOUT'), 30_000)
  return { url: target.toString(), result, cancel: () => fail('AUTHORIZATION_CANCELLED') }
}
