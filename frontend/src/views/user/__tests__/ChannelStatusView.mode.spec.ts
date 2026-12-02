import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, reactive, nextTick } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

enableAutoUnmount(afterEach)

const { isV1, route } = vi.hoisted(() => ({
  isV1: vi.fn(() => false),
  route: { query: {} as Record<string, string> },
}))

vi.mock('vue-router', () => ({
  useRoute: () => reactive(route),
}))

vi.mock('@/features/channel-monitor-v2/useMonitorData', () => ({ monitorDataKey: Symbol('monitor'), useMonitorData: () => ({}) }))

vi.mock('@/utils/featureFlags', () => ({
  isChannelMonitorV1Mode: () => isV1(),
}))

vi.mock('../ChannelStatusCardsView.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusCardsView', setup: () => () => h('div', { 'data-testid': 'cards' }) }),
}))
vi.mock('../ChannelStatusV1View.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusV1View', setup: () => () => h('div', { 'data-testid': 'v1' }) }),
}))
vi.mock('../ChannelStatusV2View.vue', () => ({
  default: defineComponent({ name: 'ChannelStatusV2View', setup: () => () => h('div', { 'data-testid': 'v2' }) }),
}))

import ChannelStatusView from '../ChannelStatusView.vue'

describe('ChannelStatusView mode switch', () => {
  beforeEach(() => {
    isV1.mockReset()
    isV1.mockReturnValue(false)
    route.query = {}
    localStorage.clear()
  })

  it('renders V2 cards by default', async () => {
    const wrapper = mount(ChannelStatusView)
    await flushPromises()
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="v2"]').exists()).toBe(false)
  })

  it('renders the card view from the shared monitor route', async () => {
    route.query = { view: 'cards' }
    const wrapper = mount(ChannelStatusView)
    await flushPromises()
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="v2"]').exists()).toBe(false)
  })

  it('keeps V1 mode authoritative', async () => {
    isV1.mockReturnValue(true)
    route.query = { view: 'cards' }
    const wrapper = mount(ChannelStatusView)
    await flushPromises()
    expect(wrapper.find('[data-testid="v1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(false)
  })

  it('opens the original view explicitly and remembers the choice on a later visit', async () => {
    route.query = { view: 'matrix', platform: 'openai' }
    const first = mount(ChannelStatusView)
    await flushPromises()
    expect(first.find('[data-testid="v2"]').exists()).toBe(true)
    expect(localStorage.getItem('channel-monitor-view')).toBe('matrix')
    first.unmount()
    route.query = {}
    const next = mount(ChannelStatusView)
    await flushPromises()
    expect(next.find('[data-testid="v2"]').exists()).toBe(true)
  })

  it('switches both ways in place, with an explicit URL taking priority over saved choice', async () => {
    localStorage.setItem('channel-monitor-view', 'matrix')
    route.query = { view: 'cards' }
    const wrapper = mount(ChannelStatusView)
    await flushPromises()
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(true)
    reactive(route).query = { view: 'matrix' }
    await nextTick()
    await flushPromises()
    expect(wrapper.find('[data-testid="v2"]').exists()).toBe(true)
    reactive(route).query = { view: 'cards' }
    await nextTick()
    await flushPromises()
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(true)
  })

  it('ignores malformed preferences and query values', async () => {
    localStorage.setItem('channel-monitor-view', 'invalid')
    route.query = { view: 'invalid' }
    const wrapper = mount(ChannelStatusView)
    await flushPromises()
    expect(wrapper.find('[data-testid="cards"]').exists()).toBe(true)
  })
})
