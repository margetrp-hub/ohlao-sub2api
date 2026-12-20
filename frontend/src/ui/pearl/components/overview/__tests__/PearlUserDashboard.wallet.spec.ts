import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PearlUserDashboard from '../PearlUserDashboard.vue'

const state = vi.hoisted(() => ({
  auth: { isSimpleMode: false, user: { balance: 41552.67, frozen_balance: 0, concurrency: 4, rpm_limit: 0 } },
  app: { cachedPublicSettings: { payment_enabled: true } as Record<string, unknown> },
  subscriptions: { loaded: true, loading: false, activeSubscriptions: [], fetchActiveSubscriptions: vi.fn().mockResolvedValue(undefined) }
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => state.app }))
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => state.subscriptions }))
vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh' } }) }))
enableAutoUnmount(afterEach)
beforeEach(() => {
  state.auth.isSimpleMode = false
  state.auth.user.frozen_balance = 0
  state.app.cachedPublicSettings = { payment_enabled: true }
})

const render = () => mount(PearlUserDashboard, {
  props: { stats: null, platformQuotas: [], recentUsage: [], historyLoaded: true, historyLoading: false },
  global: { stubs: {
    RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
    PearlAnnouncementCenter: true, PearlWorkspaceDetails: true, PearlTypewriter: true,
    PearlAnimatedNumber: { props: ['prefix'], template: '<span />' }
  } }
})

describe('wallet controls', () => {
  it('aligns wallet primary CTA label with its destination route', () => {
    const action = render().get('.wallet-action')
    expect(action.attributes('href')).toBe('/purchase')
    expect(action.get('.wallet-action-label').text()).toBe('充值余额')
    expect(action.get('svg').attributes('aria-hidden')).toBe('true')
    expect(action.attributes('data-pearl-glint')).toBe('action')

    state.app.cachedPublicSettings = { payment_enabled: false }
    const redeemAction = render().get('.wallet-action')
    expect(redeemAction.attributes('href')).toBe('/redeem')
    expect(redeemAction.get('.wallet-action-label').text()).toBe('dashboard.redeemCode')
  })

  it('hides frozen balance when zero and renders it with explanation when positive', () => {
    const cardZero = render().get('.wallet-card')
    expect(cardZero.get('.wallet-icon').attributes('aria-hidden')).toBe('true')
    expect(cardZero.get('.wallet-icon svg').attributes('width')).toBe('18')
    expect(cardZero.find('.wallet-frozen').exists()).toBe(false)

    state.auth.user.frozen_balance = 12.5
    const cardFrozen = render().get('.wallet-card')
    expect(cardFrozen.get('.wallet-frozen dd').text()).toBe('$12.50')
  })

  it('does not expose billing controls in simple mode', () => {
    state.auth.isSimpleMode = true
    expect(render().find('.wallet-card').exists()).toBe(false)
  })
})
