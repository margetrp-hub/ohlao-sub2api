import { gatewayBlobRequest, gatewayRequest } from '../transport'

export interface BatchImageReferenceImage {
  id?: string
  type?: string
  mime_type: string
  data?: string
  file_uri?: string
}

export interface BatchImageSubmitItem {
  custom_id: string
  prompt: string
  output_count?: number
  reference_images?: BatchImageReferenceImage[]
}

export interface BatchImageSubmitRequest {
  model: string
  task_name?: string
  parent_batch_id?: string
  provider?: string
  image_size?: string
  response_mime_type?: string
  aspect_ratio?: string
  items: BatchImageSubmitItem[]
  metadata?: Record<string, string>
}

export interface BatchImageJob {
  id: string
  object: string
  task_name: string
  parent_batch_id?: string | null
  status: string
  model: string
  provider: string
  item_count: number
  success_count: number
  fail_count: number
  estimated_cost: number
  hold_amount: number
  actual_cost: number | null
  created_at: number
  submitted_at: number | null
  settled_at: number | null
  downloaded_at?: number | null
  output_deleted_at?: number | null
}

export interface BatchImageItem {
  batch_id?: string
  source_task_name?: string
  custom_id: string
  status: string
  prompt_preview?: string | null
  mime_type: string | null
  file_extension: string | null
  image_count: number
  error?: { code: string; message: string; source?: string } | null
}

export interface BatchImageJobsResponse {
  object: string
  data: BatchImageJob[]
  has_more: boolean
}

export interface BatchImageItemsResponse {
  object: string
  data: BatchImageItem[]
  has_more: boolean
}

export interface BatchImageModel {
  id: string
  object: string
  provider: string
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export const batchImageDomain = {
  submitJob(apiKey: string, payload: BatchImageSubmitRequest, idempotencyKey: string): Promise<BatchImageJob> {
    return gatewayRequest<BatchImageJob>('/v1/images/batches', {
      method: 'POST',
      bearer: apiKey,
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    })
  },
  getJob(apiKey: string, batchId: string): Promise<BatchImageJob> {
    return gatewayRequest<BatchImageJob>(`/v1/images/batches/${encodeURIComponent(batchId)}`, {
      bearer: apiKey,
    })
  },
  listJobs(
    apiKey: string,
    options: { limit?: number; status?: string; taskName?: string; downloaded?: string } = {},
  ): Promise<BatchImageJobsResponse> {
    const params: Record<string, string | number> = { limit: options.limit ?? 20 }
    if (options.status) params.status = options.status
    if (options.taskName) params.task_name = options.taskName
    if (options.downloaded) params.downloaded = options.downloaded
    return gatewayRequest<BatchImageJobsResponse>('/v1/images/batches', { bearer: apiKey, params })
  },
  listModels(apiKey: string): Promise<{ data: BatchImageModel[] }> {
    return gatewayRequest<{ data: BatchImageModel[] }>('/v1/images/batches/models', { bearer: apiKey })
  },
  listItems(apiKey: string, batchId: string, status = ''): Promise<BatchImageItemsResponse> {
    return gatewayRequest<BatchImageItemsResponse>(
      `/v1/images/batches/${encodeURIComponent(batchId)}/items`,
      { bearer: apiKey, params: status ? { status } : undefined },
    )
  },
  cancelJob(apiKey: string, batchId: string): Promise<BatchImageJob> {
    return gatewayRequest<BatchImageJob>(`/v1/images/batches/${encodeURIComponent(batchId)}/cancel`, {
      method: 'POST',
      bearer: apiKey,
    })
  },
  downloadZip(apiKey: string, batchId: string): Promise<Blob> {
    return gatewayBlobRequest(`/v1/images/batches/${encodeURIComponent(batchId)}/download`, {
      bearer: apiKey,
    })
  },
  getItemContent(apiKey: string, batchId: string, customId: string, imageIndex = 0): Promise<Blob> {
    return gatewayBlobRequest(
      `/v1/images/batches/${encodeURIComponent(batchId)}/items/${encodeURIComponent(customId)}/content`,
      { bearer: apiKey, params: { image_index: imageIndex } },
    )
  },
  deleteRecord(apiKey: string, batchId: string): Promise<void> {
    return gatewayRequest<void>(`/v1/images/batches/${encodeURIComponent(batchId)}`, {
      method: 'DELETE',
      bearer: apiKey,
    })
  },
}
