import { afterEach, describe, expect, it, vi } from 'vitest'
import { DOMWrapper, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { PopoverContent } from 'reka-ui'
import DateRangePicker from '../DateRangePicker.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key, locale: ref('en') })
}))

let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.replaceChildren()
  document.body.style.overflow = ''
  vi.restoreAllMocks()
})

describe('DateRangePicker overlay lifecycle', () => {
  it.each(['cancel', 'apply', 'escape', 'unmount'])('keeps page scrolling available before and after %s', async (method) => {
    document.body.style.overflow = 'auto'
    wrapper = mount(DateRangePicker, {
      attachTo: document.body,
      props: { startDate: '2026-09-01', endDate: '2026-09-06' },
    })
    await wrapper.get('.date-picker-trigger').trigger('click')
    expect(document.querySelector('.date-picker-dropdown')).not.toBeNull()
    expect(document.body.style.overflow).toBe('auto')
    const body = new DOMWrapper(document.body)
    if (method === 'cancel') await body.get('.pearl-range-cancel').trigger('click')
    else if (method === 'apply') await body.get('.date-picker-apply').trigger('click')
    else if (method === 'escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    else { wrapper.unmount(); wrapper = undefined }
    await vi.waitFor(() => expect(document.querySelector('.date-picker-dropdown')).toBeNull())
    expect(document.body.style.overflow).toBe('auto')
  })

  it('freezes the opening viewport anchor and captures a fresh position on reopen', async () => {
    wrapper = mount(DateRangePicker, {
      attachTo: document.body,
      props: { startDate: '2026-09-01', endDate: '2026-09-06' },
    })
    const trigger = wrapper.get('.date-picker-trigger')
    const initialBounds = new DOMRect(320, 160, 150, 38)
    const movedBounds = new DOMRect(320, 60, 150, 38)
    const measure = vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue(initialBounds)
    await trigger.trigger('click')
    const content = wrapper.getComponent(PopoverContent)
    const reference = content.props('reference')!
    expect(content.props('positionStrategy')).toBe('fixed')
    expect(reference.getBoundingClientRect().top).toBe(160)

    measure.mockReturnValue(movedBounds)
    window.dispatchEvent(new Event('scroll'))
    await nextTick()
    expect(reference.getBoundingClientRect().top).toBe(160)
    expect(content.props('reference')).toBe(reference)

    await new DOMWrapper(document.body).get('.pearl-range-cancel').trigger('click')
    await vi.waitFor(() => expect(document.querySelector('.date-picker-dropdown')).toBeNull())
    await trigger.trigger('click')
    expect(wrapper.getComponent(PopoverContent).props('reference')!.getBoundingClientRect().top).toBe(60)
  })

  it('opens in a later-mounted sibling root and survives route remounts', async () => {
    const showPicker = ref(true)
    const host = defineComponent({
      components: { DateRangePicker },
      setup: () => ({ showPicker }),
      template: `<div>
        <DateRangePicker v-if="showPicker" start-date="2026-09-01" end-date="2026-09-06" />
        <div id="theme-overlay-root"></div>
      </div>`
    })
    wrapper = mount(host, { attachTo: document.body, global: { stubs: { Icon: true } } })
    await nextTick()
    await wrapper.get('.date-picker-trigger').trigger('click')
    const root = new DOMWrapper(document.getElementById('theme-overlay-root')!)
    expect(root.find('.date-picker-dropdown').exists()).toBe(true)

    showPicker.value = false
    await nextTick()
    expect(root.find('.date-picker-dropdown').exists()).toBe(false)
    showPicker.value = true
    await nextTick()
    await wrapper.get('.date-picker-trigger').trigger('click')
    await root.get('.date-picker-apply').trigger('click')
    expect(wrapper.getComponent(DateRangePicker).emitted('change')).toHaveLength(1)
    await vi.waitFor(() => expect(root.find('.date-picker-dropdown').exists()).toBe(false))
  })

  it('uses the body portal when no overlay root is provided', async () => {
    wrapper = mount(DateRangePicker, {
      attachTo: document.body,
      props: { startDate: '2026-09-01', endDate: '2026-09-06' },
      global: { stubs: { Icon: true } }
    })
    await wrapper.get('.date-picker-trigger').trigger('click')
    await new DOMWrapper(document.body).get('.date-picker-apply').trigger('click')
    expect(wrapper.emitted('change')).toHaveLength(1)
  })
})
