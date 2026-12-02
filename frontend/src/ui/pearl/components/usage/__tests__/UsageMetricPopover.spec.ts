import { afterEach, describe, expect, it } from 'vitest'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import UsageMetricPopover from '../UsageMetricPopover.vue'
import { PopoverRoot } from 'reka-ui'

const wrappers: VueWrapper[] = []
function render(title = 'Token 详情') {
  const wrapper = mount(UsageMetricPopover, { attachTo: document.body, props: { title }, slots: { default: '<p>精确值 175,600</p>' } })
  wrappers.push(wrapper)
  return wrapper
}
afterEach(() => { wrappers.splice(0).forEach(wrapper => wrapper.unmount()); document.body.innerHTML = '' })

describe('metric details hover, focus and touch', () => {
  it('creates positioning and focus machinery only for an open detail', async () => {
    const wrapper = render()
    expect(wrapper.findComponent(PopoverRoot).exists()).toBe(false)
    await wrapper.get('button.pearl-usage-info').trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    expect(wrapper.findComponent(PopoverRoot).exists()).toBe(true)
    await wrapper.get('button.pearl-usage-info').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.findComponent(PopoverRoot).exists()).toBe(false)
  })
  it('opens on mouse hover without clicking, preserves outside focus and stays open across the pointer gap', async () => {
    const outside = document.createElement('button')
    document.body.append(outside)
    outside.focus()
    const wrapper = render()
    const trigger = wrapper.get('button.pearl-usage-info')
    expect(trigger.attributes('title')).toBeUndefined()
    await trigger.trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(document.querySelector('.pearl-usage-popover')?.textContent).toContain('175,600')
    expect(document.activeElement).toBe(outside)
    await trigger.trigger('pointerleave', { pointerType: 'mouse' })
    await new DOMWrapper(document.querySelector('.pearl-usage-popover')!).trigger('pointerenter', { pointerType: 'mouse' })
    await new Promise(resolve => setTimeout(resolve, 180))
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await new DOMWrapper(document.querySelector('.pearl-usage-popover')!).trigger('pointerleave', { pointerType: 'mouse' })
    await new Promise(resolve => setTimeout(resolve, 180))
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(outside)
  })

  it('opens by keyboard focus and stays dismissed after Escape restores focus', async () => {
    const wrapper = render()
    const trigger = wrapper.get('button.pearl-usage-info')
    ;(trigger.element as HTMLButtonElement).focus()
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await trigger.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
    await new Promise(resolve => setTimeout(resolve, 180))
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('ignores touch hover/focus and opens on the first tap, then closes on the second tap', async () => {
    const wrapper = render()
    const trigger = wrapper.get('button.pearl-usage-info')
    await trigger.trigger('pointerenter', { pointerType: 'touch' })
    await trigger.trigger('pointerdown', { pointerType: 'touch' })
    ;(trigger.element as HTMLButtonElement).focus()
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await trigger.trigger('click')
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('pins a hovered detail on click and dismisses it with its close button', async () => {
    const wrapper = render()
    const trigger = wrapper.get('button.pearl-usage-info')
    await trigger.trigger('pointerenter', { pointerType: 'mouse' })
    await trigger.trigger('click')
    await trigger.trigger('pointerleave', { pointerType: 'mouse' })
    await new Promise(resolve => setTimeout(resolve, 180))
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const close = document.querySelector('.pearl-usage-popover-close') as HTMLButtonElement
    close.focus()
    close.click()
    await flushPromises()
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
  })

  it('allows only one metric detail at a time and never steals focus during hover switching', async () => {
    const first = render('Token 详情')
    const second = render('费用详情')
    const firstTrigger = first.get('button.pearl-usage-info')
    const secondTrigger = second.get('button.pearl-usage-info')
    await firstTrigger.trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    await secondTrigger.trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    expect(firstTrigger.attributes('aria-expanded')).toBe('false')
    expect(secondTrigger.attributes('aria-expanded')).toBe('true')
    expect(document.querySelectorAll('.pearl-usage-popover')).toHaveLength(1)
    expect(document.querySelector('.pearl-usage-popover')?.textContent).toContain('费用详情')
    expect(document.activeElement).not.toBe(firstTrigger.element)
  })

  it('cancels a pending pointer close when the owning component unmounts', async () => {
    const wrapper = render()
    await wrapper.get('button.pearl-usage-info').trigger('pointerenter', { pointerType: 'mouse' })
    await wrapper.get('button.pearl-usage-info').trigger('pointerleave', { pointerType: 'mouse' })
    wrapper.unmount()
    wrappers.splice(wrappers.indexOf(wrapper), 1)
    const next = render('后续详情')
    await next.get('button.pearl-usage-info').trigger('pointerenter', { pointerType: 'mouse' })
    await new Promise(resolve => setTimeout(resolve, 180))
    await flushPromises()
    expect(next.get('button.pearl-usage-info').attributes('aria-expanded')).toBe('true')
    expect(document.querySelectorAll('.pearl-usage-popover')).toHaveLength(1)
  })
})
