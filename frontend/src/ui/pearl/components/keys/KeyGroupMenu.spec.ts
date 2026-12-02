import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import KeyGroupMenu from './KeyGroupMenu.vue'
import { groupColorStyle } from '../../lib/platforms'
import type { KeyGroupOption } from './groupOptions'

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
    expect(view.findAll('.platform-list>button').map(button => button.text())).toEqual(['OpenAI2', 'DeepSeek1'])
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

  it('retains stable group colors when names or ordering change', () => {
    expect(groupColorStyle(11, '旧名称')).toEqual(groupColorStyle(11, '新名称'))
    expect(groupColorStyle(11, '共享名称')).not.toEqual(groupColorStyle(12, '共享名称'))
  })

  it('keeps small group names readable across generated hues in both appearances', () => {
    function luminance(color: unknown) {
      const values = String(color).match(/[\d.]+/g)!.map(Number)
      const [hue, saturation, lightness] = [values[0], values[1] / 100, values[2] / 100]
      const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
      const intermediate = chroma * (1 - Math.abs(hue / 60 % 2 - 1))
      const offset = lightness - chroma / 2
      const channels = hue < 60 ? [chroma, intermediate, 0] : hue < 120 ? [intermediate, chroma, 0] : hue < 180 ? [0, chroma, intermediate] : hue < 240 ? [0, intermediate, chroma] : hue < 300 ? [intermediate, 0, chroma] : [chroma, 0, intermediate]
      return channels.map(channel => channel + offset).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4).reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0)
    }
    for (let id = 0; id < 720; id++) {
      const colors = groupColorStyle(id, '分组')
      for (const [foreground, background] of [['--group-color', '--group-tint'], ['--group-dark-color', '--group-dark-tint']]) {
        const values = [luminance(colors[foreground as keyof typeof colors]), luminance(colors[background as keyof typeof colors])].sort((a, b) => b - a)
        expect((values[0] + 0.05) / (values[1] + 0.05)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})
