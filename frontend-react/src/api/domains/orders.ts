import { apiRequest } from '../transport'
import type {
  MyOrdersResponse,
  PaymentOrder,
  UserRefundableSummary,
} from '../contracts/orders'

export const ordersDomain = {
  getMyOrders(
    params?: { page?: number; page_size?: number; status?: string },
    signal?: AbortSignal,
  ): Promise<MyOrdersResponse> {
    return apiRequest<MyOrdersResponse>('/payment/orders/my', { params, signal })
  },
  getOrder(id: number, signal?: AbortSignal): Promise<PaymentOrder> {
    return apiRequest<PaymentOrder>(`/payment/orders/${id}`, { signal })
  },
  cancelOrder(id: number): Promise<void> {
    return apiRequest<void>(`/payment/orders/${id}/cancel`, { method: 'POST' })
  },
  getRefundableSummary(signal?: AbortSignal): Promise<UserRefundableSummary> {
    return apiRequest<UserRefundableSummary>('/payment/orders/refundable-summary', { signal })
  },
  requestRefund(id: number, data: { amount?: number; reason: string }): Promise<void> {
    return apiRequest<void>(`/payment/orders/${id}/refund-request`, {
      method: 'POST',
      body: data,
    })
  },
  appealRefund(id: number, data: { reason: string }): Promise<void> {
    return apiRequest<void>(`/payment/orders/${id}/refund-appeal`, {
      method: 'POST',
      body: data,
    })
  },
  getRefundEligibleProviders(
    signal?: AbortSignal,
  ): Promise<{ provider_instance_ids: string[] }> {
    return apiRequest<{ provider_instance_ids: string[] }>(
      '/payment/orders/refund-eligible-providers',
      { signal },
    )
  },
}
