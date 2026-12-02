import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import PearlModelComparison from '../PearlModelComparison.vue'
import { aggregateModelCards } from '@/components/modelPlaza/modelCards'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'

vi.mock('vue-i18n', async original => ({
  ...await original<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => `${key}${values ? ` ${Object.values(values).join(' ')}` : ''}` }),
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { server_utc_offset: '+08:00' } }) }))
enableAutoUnmount(afterEach)

const token: PlazaModel = {
  name: 'token-model', platform: 'openai', official_pricing: null,
  pricing: { billing_mode: 'token', input_price: 0.000002, output_price: 0.000008,
    cache_write_price: null, cache_read_price: 0.000001, image_input_price: null,
    image_output_price: null, per_request_price: null, intervals: [] },
}
const group: ModelPlazaGroup = {
  id: 1, name: 'Base', description: '', platform: 'openai', subscription_type: 'standard', rate_multiplier: 0.2,
  peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false,
  image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1,
  long_context_pricing_enabled: true, models: [token],
}
function render(groups: ModelPlazaGroup[]) {
  const entries = aggregateModelCards(groups).flatMap(card => card.offers.map(offer => ({
    key: offer.key, name: offer.model.name, groupName: offer.group.name, platform: offer.model.platform || offer.group.platform, offer,
  })))
  return mount(PearlModelComparison, { props: { entries }, global: { stubs: { PlatformIcon: true } } })
}

describe('Pearl comparison preserves price boundaries', () => {
  it('separates token, image, second and request units while retaining each independent multiplier', () => {
    const models = [token,
      { ...token, name: 'image-model', pricing: { ...token.pricing!, billing_mode: 'image' as const, per_request_price: 0.2 } },
      { ...token, name: 'video-model', pricing: { ...token.pricing!, billing_mode: 'video' as const, per_request_price: 0.06 } },
      { ...token, name: 'request-model', pricing: { ...token.pricing!, billing_mode: 'per_request' as const, per_request_price: 0.8 } },
    ]
    const wrapper = render([{ ...group, user_rate_multiplier: 0.1, image_rate_independent: true, image_rate_multiplier: 0.5, video_rate_independent: true, video_rate_multiplier: 1.25, models }])
    expect(wrapper.findAll('.comparison-unit-group')).toHaveLength(4)
    expect(wrapper.get('[data-billing-mode="token"]').text()).toContain('modelPlaza.table.unitPerMillion')
    expect(wrapper.get('[data-billing-mode="token"]').text()).toContain('$0.20')
    expect(wrapper.get('[data-billing-mode="image"]').text()).toContain('modelPlaza.table.perUnitImage')
    expect(wrapper.get('[data-billing-mode="image"]').text()).toContain('0.5×')
    expect(wrapper.get('[data-billing-mode="image"]').text()).toContain('$0.10')
    expect(wrapper.get('[data-billing-mode="video"]').text()).toContain('modelPlaza.table.perUnitSecond')
    expect(wrapper.get('[data-billing-mode="video"]').text()).toContain('1.25×')
    expect(wrapper.get('[data-billing-mode="video"]').text()).toContain('$0.075')
    expect(wrapper.get('[data-billing-mode="per_request"]').text()).toContain('modelPlaza.table.perUnitRequest')
    expect(wrapper.get('[data-billing-mode="per_request"]').text()).toContain('$0.08')
  })

  it('keeps the real base tier, timed and peak rates, and full official reference inside details', async () => {
    const model: PlazaModel = { ...token,
      pricing: { ...token.pricing!, intervals: [{ min_tokens: 0, max_tokens: 100000 }, { min_tokens: 100000, max_tokens: null, input_multiplier: 2 }] },
      time_pricing: { timezone: 'Asia/Shanghai', weekdays_only: true, periods: [{ start_time: '09:00', end_time: '18:00', multiplier: 2 }] },
      official_pricing: { input_price: 0.00001, output_price: 0.00002, cache_write_price: null, cache_read_price: null },
    }
    const wrapper = render([{ ...group, peak_rate_enabled: true, peak_start: '12:00', peak_end: '13:00', peak_rate_multiplier: 1.5, models: [model] }])
    expect(wrapper.text()).toContain('modelPlaza.cards.baseTier ≤100K')
    expect(wrapper.text()).toContain('分时价')
    expect(wrapper.text()).toContain('高峰 1.5×')
    const details = wrapper.get('details')
    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('toggle')
    expect(wrapper.findAll('.plaza-price-block')).toHaveLength(3)
    expect(wrapper.text()).toContain('09:00–18:00 · 0.4x')
    expect(wrapper.text()).toContain('Asia/Shanghai')
    expect(wrapper.text()).toContain('UTC+08:00')
    expect(wrapper.text()).toContain('>100K')
    expect(wrapper.text()).toContain('$10.00')
  })

  it('keeps missing paid pricing unknown instead of substituting an official or free price', () => {
    const wrapper = render([{ ...group, models: [{ ...token, pricing: null,
      official_pricing: { input_price: 0.00001, output_price: 0.00002, cache_write_price: null, cache_read_price: null },
    }] }])
    expect(wrapper.get('[data-billing-mode="unpriced"]').text()).toContain('modelPlaza.detail.noPricing')
    expect(wrapper.find('.comparison-prices').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('$0.00')
    expect(wrapper.text()).not.toContain('$10.00')
  })

  it('resets a platform filter only when its last selected entry is removed', async () => {
    const wrapper = render([group, { ...group, id: 2, name: 'Anthropic', platform: 'anthropic', models: [{ ...token, platform: 'anthropic', name: 'other' }] }])
    await wrapper.get('[aria-label="比价平台"]').setValue('anthropic')
    expect(wrapper.findAll('.comparison-item')).toHaveLength(1)
    const other = wrapper.props('entries').filter(entry => entry.platform === 'openai')
    await wrapper.setProps({ entries: other })
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('all')
    expect(wrapper.get('.comparison-item').text()).toContain('token-model')
  })
})
