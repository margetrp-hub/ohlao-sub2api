import { apiRequest, extractList } from '../transport'
import type {
  PointsRedeemCatalog,
  PointsRedeemResult,
  UserSubscription,
} from '../contracts/subscriptions'

export const subscriptionsDomain = {
  async getMySubscriptions(signal?: AbortSignal): Promise<UserSubscription[]> {
    return extractList<UserSubscription>(await apiRequest<unknown>('/subscriptions', { signal }))
  },
  async getActiveSubscriptions(signal?: AbortSignal): Promise<UserSubscription[]> {
    return extractList<UserSubscription>(await apiRequest<unknown>('/subscriptions/active', { signal }))
  },
  getPointsRedeemCatalog(signal?: AbortSignal): Promise<PointsRedeemCatalog> {
    return apiRequest<PointsRedeemCatalog>('/user/points/redeem-items', { signal })
  },
  redeemPointsItem(itemId: string): Promise<PointsRedeemResult> {
    return apiRequest<PointsRedeemResult>('/user/points/redeem', {
      method: 'POST',
      body: { item_id: itemId },
    })
  },
}
