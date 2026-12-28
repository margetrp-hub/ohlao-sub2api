/**
 * Key-usage domain. Vue counterpart: views/KeyUsageView.vue fetchUsage().
 * Gateway GET /v1/usage?start_date&end_date&days&timezone with
 * Authorization: Bearer <user API key>. The key is only sent to this
 * endpoint and never stored (keyUsage.privacyNote).
 */
import type { KeyUsageResponse } from '../contracts/keyUsage'
import { gatewayRequest } from '../transport'

export interface KeyUsageQuery {
  startDate: string
  endDate: string
  days: 7 | 30 | 90
  timezone: string
}

/** Same input cleaning as Vue cleanApiKeyInput (zero-width/full-width/Bearer). */
export function cleanApiKeyInput(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim()
}

export function getKeyUsage(
  apiKey: string,
  query: KeyUsageQuery,
  options?: { signal?: AbortSignal },
): Promise<KeyUsageResponse> {
  return gatewayRequest<KeyUsageResponse>('/v1/usage', {
    bearer: apiKey,
    signal: options?.signal,
    params: {
      start_date: query.startDate,
      end_date: query.endDate,
      days: query.days,
      timezone: query.timezone,
    },
  })
}

export const keyUsageDomain = { getKeyUsage, cleanApiKeyInput }
