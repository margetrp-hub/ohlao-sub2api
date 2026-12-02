import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PearlUserDashboard from '../PearlUserDashboard.vue'

const state = vi.hoisted(() => ({
  auth: { isSimpleMode: false, user: { balance: 41552.67, frozen_balance: 0, concurrency: 4, rpm_limit: 0 } },
  subscriptions: { loaded: true, loading: false, activeSubscriptions: [], fetchActiveSubscriptions: vi.fn().mockResolvedValue(undefined) }
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => state.auth }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: {} }) }))
vi.mock('@/stores/subscriptions', () => ({ useSubscriptionStore: () => state.subscriptions }))
vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key, locale: { value: 'zh' } }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { state.auth.isSimpleMode = false })

const render = () => mount(PearlUserDashboard, {
  props: { stats: null, platformQuotas: [], recentUsage: [], historyLoaded: true, historyLoading: false },
  global: { stubs: {
    RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
    PearlAnnouncementCenter: true, PearlWorkspaceDetails: true, PearlTypewriter: true,
    PearlAnimatedNumber: { props: ['prefix'], template: '<span />' }
  } }
})

describe('wallet controls', () => {
  it('centers a dedicated label without including the trailing decorative arrow', () => {
    const action = render().get('.wallet-action')
    expect(action.attributes('href')).toBe('/purchase')
    expect(action.get('.wallet-action-label').text()).toBe('dashboard.redeemCode')
    expect(action.get('svg').attributes('aria-hidden')).toBe('true')
    expect(action.attributes('data-pearl-glint')).toBe('action')
  })

  it('keeps the wallet icon decorative and retains frozen balance information', () => {
    const card = render().get('.wallet-card')
    expect(card.get('.wallet-icon').attributes('aria-hidden')).toBe('true')
    expect(card.get('.wallet-icon svg').attributes('width')).toBe('18')
    expect(card.get('.wallet-frozen dd').text()).toBe('$0.00')
  })

  it('does not expose billing controls in simple mode', () => {
    state.auth.isSimpleMode = true
    expect(render().find('.wallet-card').exists()).toBe(false)
  })
})
