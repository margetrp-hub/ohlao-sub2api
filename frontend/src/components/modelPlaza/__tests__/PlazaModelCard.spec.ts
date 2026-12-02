import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PlazaModelCard from '../PlazaModelCard.vue'
import PlazaOfferDetails from '../PlazaOfferDetails.vue'
import { aggregateModelCards } from '../modelCards'
import type { ModelPlazaGroup, PlazaModel } from '@/api/modelPlaza'
import type { UserPricingInterval } from '@/api/channels'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string, values?: Record<string, unknown>) => `${key}${values ? ` ${Object.values(values).join(' ')}` : ''}` })
}))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ cachedPublicSettings: { server_utc_offset: '+08:00' } }) }))

const tokenModel: PlazaModel = {
  name: 'gpt-test', platform: 'openai', official_pricing: null,
  pricing: { billing_mode: 'token', input_price: 0.000002, output_price: 0.000008, cache_write_price: null, cache_read_price: 0.000001,
    image_input_price: null, image_output_price: null, per_request_price: null, intervals: [] }
}
it('describes an included tier without scaling the quoted unit prices twice', () => {
  const model = { ...tokenModel, included_ultrafast_multiplier: 6 }
  const offer = { group: { ...baseGroup, name: 'Neutral name' }, model, rate: 0.12, key: 'quote' }
  const details = mount(PlazaOfferDetails, { props: { offer } })
  expect(details.get('[data-testid="quoted-tier"]').text()).toContain('6 0.12')
  expect(details.get('.plaza-price-values dd').text()).toContain('0.24')
  return details.setProps({ offer: { ...offer, group: { ...baseGroup, name: 'UltraFast' }, model: tokenModel } }).then(() => {
    expect(details.find('[data-testid="quoted-tier"]').exists()).toBe(false)
    details.unmount()
  })
})

const baseGroup: ModelPlazaGroup = {
  id: 1, name: 'Standard', description: '', platform: 'openai', subscription_type: 'standard', rate_multiplier: 0.2,
  peak_rate_enabled: false, peak_start: '', peak_end: '', peak_rate_multiplier: 1, is_exclusive: false,
  image_rate_independent: false, image_rate_multiplier: 1, video_rate_independent: false, video_rate_multiplier: 1,
  long_context_pricing_enabled: true, models: [tokenModel]
}

function render(groups: ModelPlazaGroup[]) {
  return mount(PlazaModelCard, { props: { card: aggregateModelCards(groups)[0] }, global: { stubs: { PlatformIcon: true, Icon: true } } })
}

async function expandDetails(wrapper: ReturnType<typeof render>) {
  const details = wrapper.get('details')
  ;(details.element as HTMLDetailsElement).open = true
  await details.trigger('toggle')
}

describe('model card comparisons', () => {
  it('shows each group paid price, rate and billing mode under a single model heading', () => {
    const wrapper = render([baseGroup, { ...baseGroup, id: 2, name: 'Subscription', subscription_type: 'subscription', user_rate_multiplier: 0.1 }])
    expect(wrapper.findAll('h2')).toHaveLength(1)
    expect(wrapper.get('h2').text()).toBe('gpt-test')
    const offers = wrapper.findAll('.plaza-model-offer')
    expect(offers[0].text()).toContain('Subscription')
    expect(offers[0].text()).toContain('0.1x')
    expect(offers[0].text()).toContain('$0.20')
    expect(offers[0].text()).toContain('$0.80')
    expect(offers[0].text()).toContain('modelPlaza.badges.subscription')
    expect(offers[1].text()).toContain('$0.40')
    expect(offers[1].text()).toContain('$1.60')
    expect(wrapper.findComponent(PlazaOfferDetails).exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows all remaining offers on demand and keeps the control state accessible', async () => {
    const wrapper = render(Array.from({ length: 6 }, (_, i) => ({ ...baseGroup, id: i + 1, name: `Group ${i + 1}` })))
    expect(wrapper.findAll('.plaza-model-offer')).toHaveLength(4)
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('false')
    await wrapper.get('button').trigger('click')
    expect(wrapper.findAll('.plaza-model-offer')).toHaveLength(6)
    expect(wrapper.get('button').attributes('aria-expanded')).toBe('true')
    await wrapper.get('button').trigger('click')
    expect(wrapper.findAll('.plaza-model-offer')).toHaveLength(4)
    wrapper.unmount()
  })

  it('expands real token tier, cache, time window and official prices with peak disclosure', async () => {
    const model: PlazaModel = { ...tokenModel,
      pricing: { ...tokenModel.pricing!, cache_write_price: 0.000004, reasoning_effort_multipliers: { high: 1.5, max: 2, low: 0, medium: Number.NaN },
        intervals: [{ min_tokens: 0, max_tokens: 100_000 }, { min_tokens: 100_000, max_tokens: null, input_multiplier: 2 }] as UserPricingInterval[] },
      official_pricing: { input_price: 0.00001, output_price: 0.00002, cache_write_price: null, cache_read_price: null },
      time_pricing: { timezone: 'Asia/Shanghai', weekdays_only: true, periods: [{ start_time: '09:00', end_time: '18:00', multiplier: 2 }] }
    }
    const wrapper = render([{ ...baseGroup, peak_rate_enabled: true, peak_start: '12:00', peak_end: '13:00', peak_rate_multiplier: 1.5, models: [model] }])
    expect(wrapper.text()).toContain('modelPlaza.cards.baseTier ≤100K')
    await expandDetails(wrapper)
    const detail = wrapper.getComponent(PlazaOfferDetails)
    const sections = detail.findAll('.plaza-price-block')
    expect(sections).toHaveLength(3)
    expect(sections[0].text()).toContain('>100K')
    expect(sections[0].text()).toContain('$0.80')
    expect(sections[1].text()).toContain('09:00–18:00 · 0.4x')
    expect(sections[1].text()).toContain('$1.60')
    expect(sections[1].text()).toContain('Asia/Shanghai')
    expect(detail.text()).toContain('UTC+08:00')
    expect(detail.text()).toContain('modelPlaza.table.reasoningMultiplierHint high 1.5')
    expect(detail.text()).toContain('modelPlaza.table.reasoningMultiplierHint max 2')
    expect(detail.findAll('[data-reasoning-effort]')).toHaveLength(2)
    expect(sections[2].text()).toContain('$10.00')
    wrapper.unmount()
  })

  it('shows image prices per image using the independent rate and every configured resolution', async () => {
    const model: PlazaModel = { ...tokenModel, pricing: { ...tokenModel.pricing!, billing_mode: 'image', per_request_price: 0.2,
      intervals: [{ min_tokens: 0, max_tokens: null, tier_label: '1K', per_request_price: 0.2 }, { min_tokens: 0, max_tokens: null, tier_label: '4K', per_request_price: 0.8 }] as UserPricingInterval[] } }
    const wrapper = render([{ ...baseGroup, user_rate_multiplier: 0.01, image_rate_independent: true, image_rate_multiplier: 0.5, models: [model] }])
    expect(wrapper.text()).toContain('0.5x')
    expect(wrapper.text()).toContain('$0.10')
    expect(wrapper.text()).toContain('modelPlaza.table.perUnitImage')
    expect(wrapper.text()).not.toContain('modelPlaza.table.unitPerMillion')
    await expandDetails(wrapper)
    expect(wrapper.getComponent(PlazaOfferDetails).text()).toContain('4K')
    expect(wrapper.getComponent(PlazaOfferDetails).text()).toContain('$0.40')
    wrapper.unmount()
  })

  it('shows video resolution prices per second using its independent multiplier', async () => {
    const model: PlazaModel = { ...tokenModel, name: 'grok-imagine-video-1.5', pricing: { ...tokenModel.pricing!, billing_mode: 'video', per_request_price: 0.06,
      intervals: [{ min_tokens: 0, max_tokens: null, tier_label: '480p', per_request_price: 0.06 }, { min_tokens: 0, max_tokens: null, tier_label: '1080p', per_request_price: 0.12 }] as UserPricingInterval[] } }
    const wrapper = render([{ ...baseGroup, user_rate_multiplier: 0.01, video_rate_independent: true, video_rate_multiplier: 1.25, models: [model] }])
    expect(wrapper.text()).toContain('1.25x')
    expect(wrapper.text()).toContain('modelPlaza.cards.videoRate')
    expect(wrapper.text()).toContain('modelPlaza.table.perUnitSecond')
    expect(wrapper.text()).not.toContain('modelPlaza.table.perUnitRequest')
    await expandDetails(wrapper)
    expect(wrapper.getComponent(PlazaOfferDetails).text()).toContain('1080p')
    expect(wrapper.getComponent(PlazaOfferDetails).text()).toContain('$0.15')
    wrapper.unmount()
  })

  it.each([
    ['image', ['1K', '2K', '4K']],
    ['video', ['480p', '720p', '1080p']]
  ] as const)('scopes mixed %s reasoning multipliers to their own tier without inheriting the channel multiplier', async (billingMode, labels) => {
    const model: PlazaModel = { ...tokenModel,
      pricing: { ...tokenModel.pricing!, billing_mode: billingMode, reasoning_effort_multipliers: { high: 2 },
        intervals: labels.map(tier_label => ({ min_tokens: 0, max_tokens: null, tier_label, per_request_price: 0.2 })) },
      reasoning_effort_multipliers_by_tier: { [labels[0]]: {}, [labels[1]]: { high: 2 }, [labels[2]]: { high: 2 } }
    }
    const wrapper = render([{ ...baseGroup, models: [model] }])
    await expandDetails(wrapper)
    const detail = wrapper.getComponent(PlazaOfferDetails)
    const tiers = detail.findAll('.plaza-price-tier')
    expect(tiers).toHaveLength(3)
    expect(tiers[0].text()).toContain(labels[0])
    expect(tiers[0].text()).toContain('modelPlaza.table.reasoningMultiplierDefaultHint')
    expect(tiers[0].find('[data-reasoning-effort]').exists()).toBe(false)
    for (const tier of tiers.slice(1)) {
      expect(tier.text()).toContain('modelPlaza.table.reasoningMultiplierHint high 2')
      expect(tier.find('[data-reasoning-default]').exists()).toBe(false)
    }
    expect(detail.findAll('.plaza-offer-details > [data-reasoning-effort]')).toHaveLength(0)
    wrapper.unmount()
  })

  it('discloses unavailable prices instead of inventing a free price from official pricing', async () => {
    const wrapper = render([{ ...baseGroup, models: [{ ...tokenModel, pricing: null,
      official_pricing: { input_price: 0.00001, output_price: 0.00002, cache_write_price: null, cache_read_price: null } }] }])
    expect(wrapper.text()).toContain('modelPlaza.detail.noPricing')
    expect(wrapper.text()).not.toContain('$0.00')
    await expandDetails(wrapper)
    const sections = wrapper.getComponent(PlazaOfferDetails).findAll('.plaza-price-block')
    expect(sections).toHaveLength(1)
    expect(sections[0].text()).toContain('modelPlaza.table.officialPrice')
    wrapper.unmount()
  })
})


describe('compact model overview', () => {
  it('keeps an attributed base-tier price and opens comparison without exposing all offers', async () => {
    const wrapper = mount(PlazaModelCard, { props: { card: aggregateModelCards([baseGroup])[0], compact: true, selected: false, detailId: 'comparison' }, global: { stubs: { PlatformIcon: true, Icon: true } } })
    expect(wrapper.findAll('.plaza-model-offer')).toHaveLength(0)
    expect(wrapper.text()).toContain('Standard')
    expect(wrapper.text()).toContain('$0.40')
    expect(wrapper.text()).toContain('$1.60')
    const button = wrapper.get('button')
    expect(button.attributes('aria-controls')).toBe('comparison')
    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')
    expect(wrapper.emitted('select')).toHaveLength(1)
    wrapper.unmount()
  })

  it('connects the exact offer selected in comparison', async () => {
    const wrapper = mount(PlazaModelCard, { props: { card: aggregateModelCards([baseGroup, { ...baseGroup, id: 2, name: 'Second' }])[0], connectable: true }, global: { stubs: { PlatformIcon: true, Icon: true } } })
    await wrapper.findAll('.plaza-connect-button')[1].trigger('click')
    expect(wrapper.emitted('connect')?.[0]?.[0]).toMatchObject({ group: { id: 1 }, model: { name: 'gpt-test' } })
    wrapper.unmount()
  })
})
