import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import PlazaModelComparisonTable from '../PlazaModelComparisonTable.vue'
import type { ModelCard } from '../modelCards'
import type { ModelPlazaGroup } from '@/api/modelPlaza'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key }),
}))

const copySpy = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: copySpy }),
}))

const groupDiscount: ModelPlazaGroup = {
  id: 10,
  name: 'KIRO 企业版',
  description: '',
  platform: 'anthropic',
  subscription_type: 'standard',
  rate_multiplier: 0.5,
  peak_rate_enabled: false,
  peak_start: '',
  peak_end: '',
  peak_rate_multiplier: 1,
  is_exclusive: false,
  image_rate_independent: false,
  image_rate_multiplier: 1,
  video_rate_independent: false,
  video_rate_multiplier: 1,
  long_context_pricing_enabled: false,
  models: [],
}

const groupPremium: ModelPlazaGroup = {
  ...groupDiscount,
  id: 20,
  name: 'CC MAX 高稳版',
  rate_multiplier: 1.2,
}

const sampleCards: ModelCard[] = [
  {
    name: 'claude-sonnet-4-5',
    platforms: ['anthropic'],
    offers: [
      {
        key: '10:anthropic:claude-sonnet-4-5',
        group: groupDiscount,
        rate: 0.5,
        model: {
          name: 'claude-sonnet-4-5',
          platform: 'anthropic',
          pricing: {
            billing_mode: 'token',
            input_price: 0.000003,
            output_price: 0.000015,
            cache_write_price: 0.00000375,
            cache_read_price: 0.0000003,
            image_input_price: null,
            image_output_price: null,
            per_request_price: null,
            intervals: [],
          },
          official_pricing: {
            input_price: 0.000003,
            output_price: 0.000015,
            cache_write_price: 0.00000375,
            cache_read_price: 0.0000003,
          },
        },
      },
      {
        key: '20:anthropic:claude-sonnet-4-5',
        group: groupPremium,
        rate: 1.2,
        model: {
          name: 'claude-sonnet-4-5',
          platform: 'anthropic',
          pricing: {
            billing_mode: 'token',
            input_price: 0.000003,
            output_price: 0.000015,
            cache_write_price: null,
            cache_read_price: 0.0000003,
            image_input_price: null,
            image_output_price: null,
            per_request_price: null,
            intervals: [],
          },
          official_pricing: {
            input_price: 0.000003,
            output_price: 0.000015,
            cache_write_price: null,
            cache_read_price: 0.0000003,
          },
        },
      },
    ],
  },
]

describe('PlazaModelComparisonTable', () => {
  it('displays official price side-by-side with discounted price and savings badge', () => {
    const wrapper = mount(PlazaModelComparisonTable, {
      props: { cards: sampleCards, externalComparison: true, comparisonKeys: [] },
      global: { stubs: { PlatformIcon: true } },
    })

    const officialCell = wrapper.get('.cell-official').text()
    const paidCell = wrapper.get('.cell-paid').text()
    expect(officialCell).toContain('$3.00')
    expect(officialCell).toContain('$15.00')
    expect(paidCell).toContain('$1.50')
    expect(paidCell).toContain('$7.50')
    expect(paidCell).toContain('省 50%')
    expect(wrapper.findAll('.plaza-compare-subrow')).toHaveLength(0)

    wrapper.unmount()
  })

  it('expands additional group offers inline and emits connect/compare/inspect actions', async () => {
    const wrapper = mount(PlazaModelComparisonTable, {
      props: { cards: sampleCards, externalComparison: true, comparisonKeys: [] },
      global: { stubs: { PlatformIcon: true } },
    })

    await wrapper.get('.expand-groups-btn').trigger('click')
    const subrows = wrapper.findAll('.plaza-compare-subrow')
    expect(subrows).toHaveLength(1)
    expect(subrows[0].text()).toContain('CC MAX 高稳版')
    expect(subrows[0].text()).toContain('$3.60')
    expect(subrows[0].text()).toContain('$18.00')

    await wrapper.get('.plaza-compare-button').trigger('click')
    expect(wrapper.emitted('select')).toHaveLength(1)

    await wrapper.get('.plaza-model-detail-link').trigger('click')
    expect(wrapper.emitted('inspect')).toHaveLength(1)

    await subrows[0].get('.is-connect').trigger('click')
    expect(wrapper.emitted('connect')?.[0]?.[0]).toMatchObject({ key: '20:anthropic:claude-sonnet-4-5' })

    await wrapper.get('.copy-id-btn').trigger('click')
    expect(copySpy).toHaveBeenCalledWith('claude-sonnet-4-5')

    wrapper.unmount()
  })
})
