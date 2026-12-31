import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const GATEWAY_SESSION_KEY = 'image-agent-studio:gateway-session:v1'

describe('Embedded Studio gateway-proxy token synchronization & 401 recovery', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    ;(globalThis as Record<string, unknown>).__OHLAO_STUDIO_NATIVE_HOST__ = true
    vi.resetModules()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    delete (globalThis as Record<string, unknown>).__OHLAO_STUDIO_NATIVE_HOST__
  })

  it('detects stale sessionStorage token when host localStorage auth_token rotated', async () => {
    localStorage.setItem('auth_token', 'fresh-host-jwt-v2')
    sessionStorage.setItem(
      GATEWAY_SESSION_KEY,
      JSON.stringify({ accessToken: 'expired-jwt-v1', gatewayType: 'sub2api' }),
    )

    const mod = await import('@embedded-studio/aiGatewayClient')
    expect(mod.STUDIO_GATEWAY_PROXY).toBe(true)
    expect(mod.hasSameOriginGatewaySession()).toBe(true)

    sessionStorage.setItem(
      GATEWAY_SESSION_KEY,
      JSON.stringify({ accessToken: 'fresh-host-jwt-v2', gatewayType: 'sub2api' }),
    )
    expect(mod.hasSameOriginGatewaySession()).toBe(false)
  })

  it('recovers transparently from HTTP 401 via host token refresh and retries once', async () => {
    localStorage.setItem('auth_token', 'expired-jwt-v1')
    sessionStorage.setItem(
      GATEWAY_SESSION_KEY,
      JSON.stringify({ accessToken: 'expired-jwt-v1', gatewayType: 'sub2api' }),
    )

    const refreshSpy = vi.fn(async () => {
      localStorage.setItem('auth_token', 'refreshed-jwt-v3')
      return 'refreshed-jwt-v3'
    })

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const authHeader = String((init?.headers as Record<string, string> | undefined)?.Authorization || '')

      if (url.endsWith('/studio-api/auth/embedded')) {
        const body = JSON.parse(String(init?.body || '{}'))
        if (body.token === 'refreshed-jwt-v3') {
          return new Response(
            JSON.stringify({
              ok: true,
              session: {
                accessToken: 'refreshed-jwt-v3',
                gatewayType: 'sub2api',
                credentialMode: 'account',
                user: { id: 1, email: 'owner@example.com' },
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(JSON.stringify({ ok: false, error: 'GATEWAY_AUTH_INVALID' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      if (url.includes('/studio-api/gateway/keys')) {
        if (authHeader === 'Bearer refreshed-jwt-v3') {
          return new Response(
            JSON.stringify({
              code: 0,
              data: [{ id: 8, name: 'st', status: 'active', key: 'sk-recovered-key' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        return new Response(JSON.stringify({ ok: false, error: 'GATEWAY_AUTH_INVALID' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }

      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const [{ registerStudioHostBridge }, mod] = await Promise.all([
      import('@embedded-studio/studio/util/hostBridge.js'),
      import('@embedded-studio/aiGatewayClient'),
    ])
    const unregister = registerStudioHostBridge({ onRefreshAuthToken: refreshSpy })
    try {
      const client = new mod.AiGatewayClient({
        session: { accessToken: 'expired-jwt-v1', gatewayType: 'sub2api' },
      })
      const keys = await client.listKeys()
      expect(refreshSpy).toHaveBeenCalledTimes(1)
      expect(keys).toHaveLength(1)
      expect(keys[0]?.name).toBe('st')
      expect(client.session.accessToken).toBe('refreshed-jwt-v3')
    } finally {
      unregister()
    }
  })
})
