import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import PearlModelPlaza from '../PearlModelPlaza.vue'
import type { ModelPlazaGroup, ModelPlazaResponse } from '@/api/modelPlaza'

const session = vi.hoisted(() => ({ isAuthenticated: true }))
const navigation = vi.hoisted(() => ({ push: vi.fn(), resolve: vi.fn((target: { path: string; query: Record<string, string> }) => ({ fullPath: `${target.path}?${new URLSearchParams(target.query)}` })) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => session }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { server_utc_offset: '+08:00' } }) }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => navigation }))
beforeEach(() => { session.isAuthenticated = true; navigation.push.mockClear() })

const response: ModelPlazaResponse = {
  description: '',
  groups: [{ id: 42, name: 'mixed', platform: 'composite', rate_multiplier: .5, user_rate_multiplier: .25, models: [{ name: 'alpha', platform: 'openai', pricing: null, official_pricing: null }, { name: 'beta', platform: 'anthropic', pricing: null, official_pricing: null }] } as ModelPlazaGroup]
}
const mounts: ReturnType<typeof mount>[] = []
function render(props = {}, fullCatalog = false) {
  const wrapper = mount(PearlModelPlaza, {
    props: { response, loading: false, ...props },
    attachTo: document.body,
    global: { plugins: [createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })], stubs: { ModelPlazaContent: fullCatalog ? false : { props: ['response'], template: '<div data-testid="model-offers" />' }, PlatformIcon: true, RouterLink: { template: '<a><slot /></a>' } } }
  })
  mounts.push(wrapper)
  return wrapper
}
afterEach(() => { mounts.forEach(wrapper => wrapper.unmount()); mounts.length = 0; document.body.innerHTML = '' })

describe('Pearl platform directory navigation', () => {
  it('opens only the selected platform while preserving group-specific pricing and returns keyboard focus', async () => {
    const wrapper = render()
    await wrapper.get('[data-platform="openai"]').trigger('click')
    await flushPromises()
    const payload = wrapper.getComponent('[data-testid="model-offers"]').props('response') as ModelPlazaResponse
    expect(payload.groups[0].id).toBe(42)
    expect(payload.groups[0].user_rate_multiplier).toBe(.25)
    expect(payload.groups[0].models.map(model => model.name)).toEqual(['alpha'])
    expect(document.activeElement).toBe(wrapper.get('.back-button').element)
    await wrapper.get('.back-button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.platform-card')).toHaveLength(2)
    expect(document.activeElement).toBe(wrapper.get('[data-platform="openai"]').element)
  })

  it('provides an empty-search recovery without losing the original models', async () => {
    const wrapper = render()
    await wrapper.get('input').setValue('no-such-model')
    expect(wrapper.findAll('.platform-card')).toHaveLength(0)
    await wrapper.get('.plaza-state button').trigger('click')
    expect(wrapper.findAll('.platform-card')).toHaveLength(2)
  })

  it('keeps load failures visible and forwards the real retry action', async () => {
    const wrapper = render({ error: true })
    expect(wrapper.get('[role="alert"]').text()).toContain('modelPlaza.loadFailed')
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: false, response: { description: '', groups: [] } })
    expect(wrapper.findAll('.platform-card')).toHaveLength(0)
    expect(wrapper.text()).toContain('modelPlaza.empty')
  })
})

const pricedResponse: ModelPlazaResponse = {
  description: '',
  groups: [
    { ...response.groups[0], models: response.groups[0].models.map(model => ({ ...model, pricing: {
      billing_mode: 'token', input_price: 0.000002, output_price: 0.000008,
      cache_write_price: null, cache_read_price: 0.000001, image_input_price: null,
      image_output_price: null, per_request_price: null, intervals: [],
    } })) },
    { ...response.groups[0], id: 43, name: 'Other group', platform: 'openai', user_rate_multiplier: 0.1, models: [{ ...response.groups[0].models[0], pricing: {
      billing_mode: 'token', input_price: 0.000002, output_price: 0.000008,
      cache_write_price: null, cache_read_price: null, image_input_price: null,
      image_output_price: null, per_request_price: null, intervals: [],
    } }] },
  ],
}

describe('Pearl multi-platform offer comparison', () => {
  it('adds every group once and preserves selection through platform navigation, filtering, removal and clear', async () => {
    const wrapper = render({ response: pricedResponse }, true)
    await wrapper.get('[data-platform="openai"]').trigger('click')
    await flushPromises()
    const compare = wrapper.get('.plaza-model-card[data-model-name="alpha"] .plaza-compare-button')
    await compare.trigger('click')
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    expect(wrapper.find('.plaza-comparison-panel').exists()).toBe(false)
    expect(compare.attributes('aria-pressed')).toBe('true')
    await compare.trigger('click')
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)

    await wrapper.get('[aria-label="浏览平台"]').setValue('anthropic')
    await flushPromises()
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    await wrapper.get('.plaza-model-card[data-model-name="beta"] .plaza-compare-button').trigger('click')
    expect(wrapper.findAll('.comparison-item')).toHaveLength(3)
    await wrapper.get('[aria-label="比价平台"]').setValue('openai')
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    expect(wrapper.get('.comparison-count').text()).toBe('3')
    await wrapper.get('[aria-label="比价平台"]').setValue('all')
    const remove = wrapper.get('[data-comparison-key="42:openai:alpha"] .comparison-remove')
    ;(remove.element as HTMLButtonElement).focus()
    await remove.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    expect(document.activeElement?.classList.contains('comparison-remove')).toBe(true)
    await wrapper.get('.plaza-heading .back-button:not(.comparison-jump)').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.platform-card')).toHaveLength(2)
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    await wrapper.get('.comparison-jump').trigger('click')
    expect(document.activeElement).toBe(wrapper.get('#pearl-model-comparison').element)
    await wrapper.get('[aria-label="清空比价列表"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('#pearl-model-comparison').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('h1').element)
  })

  it('resolves refreshed prices by identity and retains missing selections as unavailable until recovery', async () => {
    const wrapper = render({ response: pricedResponse }, true)
    await wrapper.get('[data-platform="openai"]').trigger('click')
    await wrapper.get('.plaza-model-card[data-model-name="alpha"] .plaza-compare-button').trigger('click')
    const selector = '[data-comparison-key="42:openai:alpha"]'
    expect(wrapper.get(selector).text()).toContain('$0.50')
    const refreshed = { ...pricedResponse, groups: pricedResponse.groups.map(group => ({ ...group, user_rate_multiplier: 0.5 })) }
    await wrapper.setProps({ response: refreshed })
    expect(wrapper.get(selector).text()).toContain('$1.00')
    await wrapper.setProps({ response: { description: '', groups: [] } })
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    expect(wrapper.get(selector).text()).toContain('当前价卡已不包含此报价')
    expect(wrapper.findAll('.comparison-connect')).toHaveLength(0)
    expect(wrapper.get(selector).text()).not.toContain('$0.00')
    await wrapper.setProps({ response: refreshed, error: true })
    expect(wrapper.get('#pearl-model-comparison [role="alert"]').text()).toContain('价格更新失败')
    expect(wrapper.findAll('.comparison-connect').every(button => button.attributes('disabled') !== undefined)).toBe(true)
    await wrapper.get('#pearl-model-comparison [role="alert"] button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
    await wrapper.setProps({ error: false })
    expect(wrapper.get(selector).text()).toContain('$1.00')
    expect(wrapper.get(`${selector} .comparison-connect`).attributes('disabled')).toBeUndefined()
  })

  it('opens separate model details and restores focus without changing the comparison selection', async () => {
    const wrapper = render({ response: pricedResponse }, true)
    await wrapper.get('[data-platform="openai"]').trigger('click')
    await wrapper.get('.plaza-model-card[data-model-name="alpha"] .plaza-compare-button').trigger('click')
    const details = wrapper.get('.plaza-model-card[data-model-name="alpha"] .plaza-model-detail-link')
    ;(details.element as HTMLButtonElement).focus()
    await details.trigger('click')
    await flushPromises()
    await vi.waitFor(() => expect(document.querySelector('.pearl-model-dialog')).not.toBeNull())
    expect(document.querySelectorAll('.pearl-model-dialog .plaza-model-offer')).toHaveLength(2)
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
    ;(document.querySelector('[aria-label="关闭模型详情"]') as HTMLButtonElement).click()
    await flushPromises()
    await vi.waitFor(() => expect(document.activeElement).toBe(details.element))
    expect(wrapper.findAll('.comparison-item')).toHaveLength(2)
  })

  it.each([true, false])('preserves the selected model/group and authentication redirect (authenticated=%s)', async authenticated => {
    session.isAuthenticated = authenticated
    const wrapper = render({ response: pricedResponse }, true)
    await wrapper.get('[data-platform="openai"]').trigger('click')
    await wrapper.get('.plaza-model-card[data-model-name="alpha"] .plaza-compare-button').trigger('click')
    await wrapper.get('[data-comparison-key="43:openai:alpha"] .comparison-connect').trigger('click')
    expect(navigation.push).toHaveBeenCalledWith(authenticated
      ? { path: '/keys/connect', query: { model: 'alpha', group: '43' } }
      : { path: '/login', query: { redirect: '/keys/connect?model=alpha&group=43' } })
  })

  it('renders independent image and video rate multipliers in quick-match cards', async () => {
    const mediaResponse: ModelPlazaResponse = {
      description: '',
      groups: [
        {
          id: 99,
          name: 'media-vip',
          platform: 'openai',
          rate_multiplier: 1,
          user_rate_multiplier: 0.9,
          image_rate_independent: true,
          image_rate_multiplier: 0.4,
          video_rate_independent: true,
          video_rate_multiplier: 0.6,
          models: [
            {
              name: 'gpt-image-1',
              platform: 'openai',
              pricing: {
                billing_mode: 'image',
                input_price: null,
                output_price: null,
                cache_write_price: null,
                cache_read_price: null,
                image_input_price: 0.01,
                image_output_price: 0.04,
                per_request_price: null,
                intervals: [],
              },
              official_pricing: null,
            },
            {
              name: 'sora-video',
              platform: 'openai',
              pricing: {
                billing_mode: 'video',
                input_price: null,
                output_price: null,
                cache_write_price: null,
                cache_read_price: null,
                image_input_price: null,
                image_output_price: null,
                per_request_price: 0.5,
                intervals: [],
              },
              official_pricing: null,
            },
          ],
        } as ModelPlazaGroup,
      ],
    }
    const wrapper = render({ response: mediaResponse }, false)
    await wrapper.get('input[type="search"]').setValue('gpt-image-1')
    await flushPromises()
    expect(wrapper.get('.quick-match-tag').text()).toContain('0.4×')
    expect(wrapper.get('.quick-match-tag').text()).not.toContain('0.9×')

    await wrapper.get('input[type="search"]').setValue('sora-video')
    await flushPromises()
    expect(wrapper.get('.quick-match-tag').text()).toContain('0.6×')
    expect(wrapper.get('.quick-match-tag').text()).not.toContain('0.9×')
  })
})
