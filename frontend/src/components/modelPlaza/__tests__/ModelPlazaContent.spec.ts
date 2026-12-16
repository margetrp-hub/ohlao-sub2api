import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ModelPlazaContent from '../ModelPlazaContent.vue'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key })
}))
const session = vi.hoisted(() => ({ isAuthenticated: true }))
const navigation = vi.hoisted(() => ({ push: vi.fn(), resolve: vi.fn((target: { path: string; query: Record<string, string> }) => ({ fullPath: `${target.path}?${new URLSearchParams(target.query)}` })) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => session }))
vi.mock('vue-router', () => ({ useRouter: () => navigation }))
beforeEach(() => { session.isAuthenticated = true; navigation.push.mockClear() })

const filterStub = {
  name: 'PlazaFilterBar',
  props: ['platforms', 'groups', 'rates', 'platform', 'groupId', 'rate', 'search'],
  emits: ['update:platform', 'update:groupId', 'update:rate', 'update:search'],
  template: '<div />'
}
const cardStub = { name: 'PlazaModelCard', props: ['card', 'compact', 'selected'], emits: ['select', 'connect'], template: '<article>{{ card.name }}</article>' }
const tableStub = {
  name: 'PlazaModelComparisonTable',
  props: ['cards', 'externalComparison', 'comparisonKeys', 'selectedName', 'detailId', 'expandAll'],
  emits: ['select', 'inspect', 'connect'],
  template: '<div data-testid="comparison-table"><article v-for="c in cards" :key="c.name" class="stub-row">{{ c.name }}</article></div>'
}
const response: ModelPlazaResponse = {
  description: '',
  groups: [
    { id: 1, name: 'Standard', platform: 'openai', rate_multiplier: 0.1, models: [{ name: 'gpt-test' }] },
    { id: 2, name: 'Personal rate', platform: 'anthropic', rate_multiplier: 0.2, user_rate_multiplier: 0.05, models: [{ name: 'claude-test' }] }
  ] as ModelPlazaGroup[]
}

function render(overrides = {}) {
  return mount(ModelPlazaContent, {
    props: { response, loading: false, ...overrides },
    global: { stubs: { PlazaFilterBar: filterStub, PlazaModelCard: cardStub, PlazaModelComparisonTable: tableStub } }
  })
}

describe('model plaza recovery controls', () => {
  it('offers retry after failure and reports loading without an active retry control', async () => {
    const wrapper = render({ error: true })
    expect(wrapper.get('[role="alert"]').text()).toContain('modelPlaza.loadFailed')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ loading: true })
    expect(wrapper.get('[role="status"]').text()).toBe('common.loading')
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('clears all active filters after no matches while preserving complete model aggregation', async () => {
    const wrapper = render()
    const filters = wrapper.getComponent(filterStub)
    filters.vm.$emit('update:platform', 'openai')
    filters.vm.$emit('update:groupId', 1)
    filters.vm.$emit('update:rate', 0.1)
    filters.vm.$emit('update:search', 'missing-model')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('modelPlaza.noSearchResult')
    expect(wrapper.get('button').text()).toBe('common.reset')
    await wrapper.get('button').trigger('click')
    expect(filters.props()).toMatchObject({ platform: 'all', groupId: 'all', rate: 'all', search: '' })
    expect(wrapper.getComponent(tableStub).props('cards').map((card: { name: string }) => card.name)).toEqual(['claude-test', 'gpt-test'])
    expect(wrapper.find('.plaza-more-models-btn').exists()).toBe(false)
    expect(response.groups[0].models[0].name).toBe('gpt-test')
    wrapper.unmount()
  })

  it('aggregates matching models across groups and preserves each filtered offer', async () => {
    const wrapper = render({ response: { description: '', groups: [
      { ...response.groups[0], models: [{ name: 'gpt-test', platform: 'openai' }] },
      { ...response.groups[0], id: 3, name: 'Other group', user_rate_multiplier: 0.05, models: [{ name: 'gpt-test', platform: 'openai' }] }
    ] } })
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(1)
    expect(wrapper.getComponent(tableStub).props('cards')[0].offers.map((offer: { group: { id: number } }) => offer.group.id)).toEqual([3, 1])
    wrapper.getComponent(filterStub).vm.$emit('update:rate', 0.05)
    await wrapper.vm.$nextTick()
    expect(wrapper.getComponent(tableStub).props('cards')[0].offers).toHaveLength(1)
    expect(wrapper.getComponent(tableStub).props('cards')[0].offers[0].group.id).toBe(3)
    wrapper.unmount()
  })

  it('bounds initial rows but searches the entire catalog, including models not rendered yet', async () => {
    const wrapper = render({ response: { description: '', groups: [{
      ...response.groups[0], models: Array.from({ length: 30 }, (_, i) => ({ name: `model-${i}`, platform: 'openai' }))
    }] } })
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(24)
    await wrapper.get('.plaza-more-models-btn').trigger('click')
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(30)
    wrapper.getComponent(filterStub).vm.$emit('update:search', 'model-29')
    await wrapper.vm.$nextTick()
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(1)
    expect(wrapper.getComponent(tableStub).props('cards')[0].name).toBe('model-29')
    wrapper.unmount()
  })

  it('offers and filters independent image rates without retaining token offers at a different rate', async () => {
    const wrapper = render({ response: { description: '', groups: [{
      ...response.groups[0], user_rate_multiplier: 0.08, image_rate_independent: true, image_rate_multiplier: 0.5,
      models: [
        { name: 'token-model', platform: 'openai', pricing: { billing_mode: 'token' } },
        { name: 'image-model', platform: 'openai', pricing: { billing_mode: 'image' } }
      ]
    }] } })
    const filters = wrapper.getComponent(filterStub)
    expect(filters.props('rates')).toEqual([0.08, 0.5])
    expect(filters.props('groups')[0].rates).toEqual([0.08, 0.5])
    filters.vm.$emit('update:rate', 0.5)
    await wrapper.vm.$nextTick()
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(1)
    expect(wrapper.getComponent(tableStub).props('cards')[0]).toMatchObject({ name: 'image-model', offers: [{ rate: 0.5 }] })
    filters.vm.$emit('update:rate', 0.08)
    await wrapper.vm.$nextTick()
    expect(wrapper.getComponent(tableStub).props('cards')[0].name).toBe('token-model')
    wrapper.unmount()
  })

  it('distinguishes an empty catalog from filters with no matching models', async () => {
    const wrapper = render({ response: { description: '', groups: [] } })
    expect(wrapper.text()).toContain('modelPlaza.empty')
    expect(wrapper.find('button').exists()).toBe(false)
    wrapper.getComponent(filterStub).vm.$emit('update:platform', 'openai')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('modelPlaza.noSearchResult')
    expect(wrapper.get('button').text()).toBe('common.reset')
    wrapper.unmount()
  })
})


describe('model browsing journey', () => {
  it('defaults to list comparison view and allows toggling to card grid', async () => {
    const wrapper = render()
    expect(wrapper.findComponent(tableStub).exists()).toBe(true)
    expect(wrapper.findAllComponents(cardStub)).toHaveLength(0)
    const buttons = wrapper.findAll('.plaza-view-switch-btn')
    await buttons[1].trigger('click')
    expect(wrapper.findComponent(tableStub).exists()).toBe(false)
    expect(wrapper.findAllComponents(cardStub)).toHaveLength(2)
    wrapper.unmount()
  })

  it('opens comparison without removing the catalog and clears selection on filter changes', async () => {
    const wrapper = render()
    const table = wrapper.getComponent(tableStub)
    table.vm.$emit('select', table.props('cards')[0], { currentTarget: document.createElement('button') })
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.plaza-comparison-panel').exists()).toBe(true)
    expect(wrapper.get('.plaza-comparison-panel').text()).toContain('claude-test')
    wrapper.getComponent(filterStub).vm.$emit('update:search', 'gpt')
    await wrapper.vm.$nextTick()
    expect(wrapper.find('.plaza-comparison-panel').exists()).toBe(false)
    expect(wrapper.getComponent(tableStub).props('cards')).toHaveLength(1)
    wrapper.unmount()
  })

  it('restores the invoking control focus on Escape', async () => {
    const wrapper = render()
    const trigger = document.createElement('button')
    const focus = vi.spyOn(trigger, 'focus')
    const table = wrapper.getComponent(tableStub)
    table.vm.$emit('select', table.props('cards')[0], { currentTarget: trigger })
    await wrapper.vm.$nextTick()
    await wrapper.get('.plaza-comparison-panel').trigger('keydown', { key: 'Escape' })
    expect(wrapper.find('.plaza-comparison-panel').exists()).toBe(false)
    expect(focus).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([true, false])('preserves exact chosen model and group during connection (authenticated=%s)', async (authenticated) => {
    session.isAuthenticated = authenticated
    const wrapper = render()
    const table = wrapper.getComponent(tableStub)
    table.vm.$emit('select', table.props('cards')[0], { currentTarget: document.createElement('button') })
    await wrapper.vm.$nextTick()
    const detail = wrapper.get('.plaza-comparison-panel').getComponent(cardStub)
    detail.vm.$emit('connect', detail.props('card').offers[0])
    const target = { path: '/keys/connect', query: { model: 'claude-test', group: '2' } }
    expect(navigation.push).toHaveBeenCalledWith(authenticated ? target : { path: '/login', query: { redirect: '/keys/connect?model=claude-test&group=2' } })
    wrapper.unmount()
  })

  it('preserves the original full offer view when journey is disabled', () => {
    const wrapper = render({ journey: false })
    expect(wrapper.find('.plaza-journey-intro').exists()).toBe(false)
    expect(wrapper.findAllComponents(cardStub).every(card => card.props('compact') === false)).toBe(true)
    wrapper.unmount()
  })
})
