/**
 * Catalog domain — model plaza. Vue counterpart: api/modelPlaza.ts.
 * GET /model-plaza is public (anonymous OK); with a session token the backend
 * adds exclusive groups + per-user rates, so we keep the token when present.
 * Plaza disabled => backend 404 (page shows the load-failed state).
 */
import type { ModelPlazaResponse } from '../contracts/catalog'
import { apiRequest } from '../transport'

export function getModelPlaza(options?: { signal?: AbortSignal }): Promise<ModelPlazaResponse> {
  return apiRequest<ModelPlazaResponse>('/model-plaza', { signal: options?.signal })
}

export const catalogDomain = { getModelPlaza }
