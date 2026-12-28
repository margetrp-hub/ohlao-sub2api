import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, gatewayRequest, isApiError } from '@/api/transport'
import { AUTH_TOKEN_KEY, REFRESH_TOKEN_KEY, clearAuthSession } from '@/api/tokenRefresh'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

describe('transport.ts', () => {
  const fetchSpy = vi.fn<typeof fetch>()

  beforeEach(() => {
    clearAuthSession()
    localStorage.clear()
    fetchSpy.mockReset()
    vi.stubGlobal('fetch', fetchSpy)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('unwraps { code: 0, data } envelopes and attaches Bearer, Accept-Language, and GET timezone', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'tok-abc')
    fetchSpy.mockResolvedValueOnce(jsonResponse({ code: 0, message: 'ok', data: { hello: 'world' } }))

    const result = await apiRequest<{ hello: string }>('/model-plaza')
    expect(result).toEqual({ hello: 'world' })

    const [url, init] = fetchSpy.mock.calls[0]
    expect(String(url)).toContain('/api/v1/model-plaza')
    expect(String(url)).toContain('timezone=')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok-abc')
    expect(headers.get('Accept-Language')).toBeTruthy()
    expect(init?.credentials).toBe('include')
  })

  it('normalizes non-zero envelope errors to Vue-compatible ApiError shape', async () => {
    fetchSpy.mockResolvedValueOnce(
      jsonResponse({ code: 4001, message: 'Invalid input', reason: 'BAD_INPUT' }, 200),
    )

    try {
      await apiRequest('/settings/public', { anonymous: true })
      expect.unreachable('should throw')
    } catch (err) {
      expect(isApiError(err)).toBe(true)
      if (isApiError(err)) {
        expect(err.code).toBe(4001)
        expect(err.message).toBe('Invalid input')
        expect(err.reason).toBe('BAD_INPUT')
        expect(err.response?.data.detail).toBe('Invalid input')
      }
    }
  })

  it('handles 401 with single-flight token refresh and retries original request once', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'expired-token')
    localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh-123')

    fetchSpy
      .mockResolvedValueOnce(jsonResponse({ code: 401, message: 'token expired' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({
          code: 0,
          data: { access_token: 'fresh-token', refresh_token: 'refresh-456', expires_in: 3600 },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ code: 0, data: { ok: true } }))

    const data = await apiRequest<{ ok: boolean }>('/user/profile')
    expect(data).toEqual({ ok: true })
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    const retryHeaders = new Headers(fetchSpy.mock.calls[2][1]?.headers)
    expect(retryHeaders.get('Authorization')).toBe('Bearer fresh-token')
    expect(localStorage.getItem(AUTH_TOKEN_KEY)).toBe('fresh-token')
  })

  it('keeps gatewayRequest raw without envelope unwrapping or session token injection', async () => {
    localStorage.setItem(AUTH_TOKEN_KEY, 'session-token-must-not-be-used')
    fetchSpy.mockResolvedValueOnce(jsonResponse({ balance: 12.5, usage: { rpm: 1, tpm: 100 } }))

    const res = await gatewayRequest<{ balance: number }>('/v1/usage', {
      bearer: 'sk-user-key',
      params: { days: 7 },
    })
    expect(res.balance).toBe(12.5)
    const [url, init] = fetchSpy.mock.calls[0]
    expect(String(url)).toContain('/v1/usage')
    expect(String(url)).toContain('days=7')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer sk-user-key')
  })
})
