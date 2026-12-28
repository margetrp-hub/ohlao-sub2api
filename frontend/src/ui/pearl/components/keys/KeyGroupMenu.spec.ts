import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import KeyGroupMenu from './KeyGroupMenu.vue'

vi.mock('vue-i18n', async () => {
  const actual = await vi.importActual<typeof import('vue-i18n')>('vue-i18n')
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})
import { groupColorStyle } from '../../lib/platforms'
import { canUseAsFallbackGroup, DOMESTIC_PLATFORM_KEY, resolvePlatformCategory, type KeyGroupOption } from './groupOptions'

const groups: KeyGroupOption[] = [
  { value: 11, label: '共享名称', platform: 'openai', description: null, rate: 1, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' },
  { value: 12, label: '共享名称', platform: 'deepseek', description: null, rate: 0.5, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' },
  { value: 13, label: '备用', platform: 'openai', description: null, rate: 0.5, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' }
]
let wrapper: VueWrapper | undefined
afterEach(() => { wrapper?.unmount(); wrapper = undefined })

async function openMenu() {
  wrapper = mount(KeyGroupMenu, {
    props: { open: true, groups, currentId: 11 },
    slots: { default: '<button type="button">切换分组</button>' },
    global: { plugins: [createPinia()], stubs: { PopoverPortal: { template: '<div><slot /></div>' }, GroupOptionItem: true } }
  })
  await flushPromises()
  return wrapper
}

describe('platform-first key group menu', () => {
  it('opens automatic configuration without selecting or saving a group', async () => {
    const view = await openMenu()
    await view.setProps({ automatic: true, busy: true })
    expect(view.get('.group-auto-entry').attributes('disabled')).toBeDefined()
    await view.setProps({ busy: false })
    await view.get('.group-auto-entry').trigger('click')
    expect(view.emitted('update:open')).toEqual([[false]])
    expect(view.emitted('automatic')).toEqual([[]])
    expect(view.emitted('select')).toBeUndefined()
  })
  it('opens with every available platform, isolates groups and supports going back', async () => {
    const view = await openMenu()
    expect(view.findAll('.platform-list>button').map(button => button.text())).toEqual(['OpenAI2', '国产模型1'])
    expect(view.find('.group-list').exists()).toBe(false)
    await view.get('.platform-list>button').trigger('click')
    expect(view.findAll('.group-list>button')).toHaveLength(2)
    expect(view.find('input').exists()).toBe(false)
    await view.get('.group-list>button').trigger('click')
    expect(view.emitted('select')).toEqual([[11, 'openai']])
    await view.get('button[aria-label="返回平台"]').trigger('click')
    await view.findAll('.platform-list>button')[1].trigger('click')
    expect(view.findAll('.group-list>button')).toHaveLength(1)
    await view.get('.group-list>button').trigger('click')
    expect(view.emitted('select')?.[1]).toEqual([12, 'deepseek'])
  })

  it('aggregates domestic platforms into one 国产模型 category while keeping real platform on select and fallback checks', async () => {
    const mixedGroups: KeyGroupOption[] = [
      ...groups,
      { value: 14, label: 'Kimi', platform: 'kimi', description: '月之暗面', rate: 0.08, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' },
      { value: 15, label: 'GLM', platform: 'zhipu', description: '智谱清言', rate: 0.09, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' },
      { value: 16, label: 'DeepSeek 官Key', platform: 'deepseek', description: null, rate: 0.4, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard' }
    ]
    wrapper = mount(KeyGroupMenu, {
      props: { open: true, groups: mixedGroups, currentId: 11 },
      slots: { default: '<button type="button">切换分组</button>' },
      global: { plugins: [createPinia()], stubs: { PopoverPortal: { template: '<div><slot /></div>' }, GroupOptionItem: true } }
    })
    await flushPromises()
    const platformTexts = wrapper.findAll('.platform-list>button').map(button => button.text())
    expect(platformTexts).toEqual(['OpenAI2', '国产模型4'])
    await wrapper.findAll('.platform-list>button')[1].trigger('click')
    const domesticButtons = wrapper.findAll('.group-list>button')
    expect(domesticButtons).toHaveLength(4)
    await domesticButtons[1].trigger('click')
    await domesticButtons[2].trigger('click')
    expect(wrapper.emitted('select')).toEqual([[14, 'kimi'], [15, 'zhipu']])
    expect(resolvePlatformCategory('deepseek')).toBe(DOMESTIC_PLATFORM_KEY)
    expect(resolvePlatformCategory('kimi')).toBe(DOMESTIC_PLATFORM_KEY)
    expect(resolvePlatformCategory('zhipu')).toBe(DOMESTIC_PLATFORM_KEY)
    expect(resolvePlatformCategory('openai')).toBe('openai')
    expect(canUseAsFallbackGroup(mixedGroups, 12, 16)).toBe(true)
    expect(canUseAsFallbackGroup(mixedGroups, 12, 14)).toBe(false)
  })

  it('retains platform and selection on a failed save and permits retry', async () => {
    const view = await openMenu()
    await view.get('.platform-list>button').trigger('click')
    await view.setProps({ busy: true })
    expect(view.findAll('.group-list>button').every(button => button.attributes('disabled') !== undefined)).toBe(true)
    await view.setProps({ busy: false, error: '保存失败，请重试' })
    expect(view.get('[role="alert"]').text()).toContain('保存失败')
    expect(view.get('.group-list>button').attributes('aria-pressed')).toBe('true')
    await view.findAll('.group-list>button')[1].trigger('click')
    expect(view.emitted('select')?.[0]).toEqual([13, 'openai'])
    await view.setProps({ open: false })
    await view.setProps({ open: true, error: '' })
    await flushPromises()
    expect(view.find('.platform-list').exists()).toBe(true)
  })

  it('adds 活动平台 category at top only for explicitly marked activity groups and still emits real option.platform', async () => {
    const promoGroups: KeyGroupOption[] = [
      { value: 21, label: '福利特惠专线', platform: 'anthropic', description: '限时活动优惠', rate: 0.2, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard', isActivity: true },
      { value: 22, label: '未勾选的活动字样分组', platform: 'grok', description: '免费说明但未勾选', rate: 0.5, userRate: null, peakRateEnabled: false, peakStart: '', peakEnd: '', peakRateMultiplier: 1, subscriptionType: 'standard', isActivity: false },
      ...groups,
    ]
    wrapper = mount(KeyGroupMenu, {
      props: { open: true, groups: promoGroups, currentId: 11 },
      slots: { default: '<button type="button">切换分组</button>' },
      global: { plugins: [createPinia()], stubs: { PopoverPortal: { template: '<div><slot /></div>' }, GroupOptionItem: true } }
    })
    await flushPromises()
    const platformTexts = wrapper.findAll('.platform-list>button').map(button => button.text())
    expect(platformTexts[0]).toBe('活动平台1')
    expect(platformTexts).toContain('Anthropic1')
    expect(platformTexts).toContain('Grok1')
    await wrapper.get('.platform-list>button').trigger('click')
    expect(wrapper.findAll('.group-list>button')).toHaveLength(1)
    await wrapper.get('.group-list>button').trigger('click')
    expect(wrapper.emitted('select')).toEqual([[21, 'anthropic']])
  })

  it('retains stable group colors when names or ordering change', () => {
    expect(groupColorStyle(11, '旧名称')).toEqual(groupColorStyle(11, '新名称'))
    expect(groupColorStyle(11, '共享名称')).not.toEqual(groupColorStyle(12, '共享名称'))
  })

  it('renders 48h rate-change and 24h NEW signals when present on group options', async () => {
    const signalGroups: KeyGroupOption[] = [
      {
        value: 31,
        label: '调价分组',
        platform: 'openai',
        description: null,
        rate: 0.12,
        userRate: null,
        peakRateEnabled: false,
        peakStart: '',
        peakEnd: '',
        peakRateMultiplier: 1,
        subscriptionType: 'standard',
        isNew: true,
        recentRateChange: {
          direction: 'up',
          delta: 0.02,
          previous_rate: 0.1,
          changed_at: '2026-12-28T00:00:00Z',
        },
      },
    ]
    wrapper = mount(KeyGroupMenu, {
      props: { open: true, groups: signalGroups, currentId: null },
      slots: { default: '<button type="button">切换分组</button>' },
      global: { plugins: [createPinia()], stubs: { PopoverPortal: { template: '<div><slot /></div>' }, GroupOptionItem: true } },
    })
    await flushPromises()
    await wrapper.get('.platform-list>button').trigger('click')
    expect(wrapper.find('.group-option-signal--new').exists()).toBe(true)
    expect(wrapper.find('.group-option-signal--up').text()).toBe('↑ 0.02x')
  })

  it('keeps small group names readable across generated hues in both appearances', () => {
    // 暗色底色 --group-dark-tint 带透明度，实际呈现是叠加在 Pearl 暗色表面上的结果；
    // 这里按 palettes.css 中所有暗色 --surface / --surface-soft 逐一合成后再校验对比度。
    const darkSurfaces = ['#13100c', '#1d1913', '#121826', '#1a2234', '#13181e', '#1b222a', '#0c0c10', '#15151a']
    const lightSurfaces = ['#ffffff']
    function hexRgb(hex: string) {
      return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    }
    function hslRgba(color: unknown) {
      const values = String(color).match(/[\d.]+/g)!.map(Number)
      const [hue, saturation, lightness] = [values[0], values[1] / 100, values[2] / 100]
      const alpha = values[3] ?? 1
      const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
      const intermediate = chroma * (1 - Math.abs(hue / 60 % 2 - 1))
      const offset = lightness - chroma / 2
      const channels = hue < 60 ? [chroma, intermediate, 0] : hue < 120 ? [intermediate, chroma, 0] : hue < 180 ? [0, chroma, intermediate] : hue < 240 ? [0, intermediate, chroma] : hue < 300 ? [intermediate, 0, chroma] : [chroma, 0, intermediate]
      return { rgb: channels.map(channel => channel + offset), alpha }
    }
    function composite(color: unknown, surface: string) {
      const { rgb, alpha } = hslRgba(color)
      const base = hexRgb(surface)
      return rgb.map((channel, index) => channel * alpha + base[index] * (1 - alpha))
    }
    function luminance(rgb: number[]) {
      return rgb.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4).reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0)
    }
    for (let id = 0; id < 720; id++) {
      const colors = groupColorStyle(id, '分组')
      for (const [foreground, background, surfaces] of [['--group-color', '--group-tint', lightSurfaces], ['--group-dark-color', '--group-dark-tint', darkSurfaces]] as const) {
        for (const surface of surfaces) {
          const tint = composite(colors[background as keyof typeof colors], surface)
          const text = composite(colors[foreground as keyof typeof colors], surface)
          const values = [luminance(text), luminance(tint)].sort((a, b) => b - a)
          expect((values[0] + 0.05) / (values[1] + 0.05)).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })
})
