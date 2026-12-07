import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import PearlTooltip from '../primitives/PearlTooltip.vue'

let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('PearlTooltip', () => {
  it('does not shadow DropdownMenuRoot PopperRootContext when wrapping DropdownMenuTrigger', async () => {
    const Host = defineComponent({
      components: {
        DropdownMenuRoot,
        DropdownMenuTrigger,
        DropdownMenuPortal,
        DropdownMenuContent,
        DropdownMenuItem,
        PearlTooltip,
      },
      template: `
        <DropdownMenuRoot>
          <PearlTooltip text="7066237@qq.com" side="right" :delay="0">
            <DropdownMenuTrigger class="test-dropdown-trigger">个人资料</DropdownMenuTrigger>
          </PearlTooltip>
          <DropdownMenuPortal>
            <DropdownMenuContent class="test-dropdown-content" side="top" align="start">
              <DropdownMenuItem class="test-dropdown-item">退出登录</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      `,
    })

    wrapper = mount(Host, { attachTo: document.body })
    const trigger = wrapper.get('.test-dropdown-trigger')
    vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue({
      x: 20,
      y: 700,
      top: 700,
      left: 20,
      right: 220,
      bottom: 748,
      width: 200,
      height: 48,
      toJSON: () => ({}),
    } as DOMRect)

    await trigger.trigger('click', { button: 0 })
    await flushPromises()

    await vi.waitFor(() => {
      expect(trigger.attributes('aria-expanded')).toBe('true')
      const content = document.body.querySelector('.test-dropdown-content')
      expect(content).not.toBeNull()
      const popperWrapper = document.body.querySelector('[data-reka-popper-content-wrapper]') as HTMLElement | null
      expect(popperWrapper).not.toBeNull()
      expect(popperWrapper!.style.transform).not.toContain('-200%')
    })
  })

  it('does not shadow PopoverRoot PopperRootContext when wrapping PopoverTrigger', async () => {
    const Host = defineComponent({
      components: {
        PopoverRoot,
        PopoverTrigger,
        PopoverPortal,
        PopoverContent,
        PearlTooltip,
      },
      template: `
        <PopoverRoot>
          <PearlTooltip text="外观与配色" side="bottom" :delay="0">
            <PopoverTrigger class="test-popover-trigger">配色</PopoverTrigger>
          </PearlTooltip>
          <PopoverPortal>
            <PopoverContent class="test-popover-content" align="end">
              <div>外观中心</div>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
      `,
    })

    wrapper = mount(Host, { attachTo: document.body })
    const trigger = wrapper.get('.test-popover-trigger')
    vi.spyOn(trigger.element, 'getBoundingClientRect').mockReturnValue({
      x: 900,
      y: 20,
      top: 20,
      left: 900,
      right: 940,
      bottom: 56,
      width: 40,
      height: 36,
      toJSON: () => ({}),
    } as DOMRect)

    await trigger.trigger('click')
    await flushPromises()

    await vi.waitFor(() => {
      expect(trigger.attributes('aria-expanded')).toBe('true')
      const content = document.body.querySelector('.test-popover-content')
      expect(content).not.toBeNull()
      const popperWrapper = document.body.querySelector('[data-reka-popper-content-wrapper]') as HTMLElement | null
      expect(popperWrapper).not.toBeNull()
      expect(popperWrapper!.style.transform).not.toContain('-200%')
    })
  })

  it('respects disabled prop and toggles tooltip cleanly via focus, pointerenter, pointerdown, blur and Escape', async () => {
    const Host = defineComponent({
      components: { PearlTooltip },
      props: {
        disabled: { type: Boolean, default: true },
      },
      template: `
        <PearlTooltip text="提示信息" side="right" :delay="0" :disabled="disabled">
          <button type="button" class="test-btn">按钮</button>
        </PearlTooltip>
      `,
    })

    wrapper = mount(Host, { attachTo: document.body, props: { disabled: true } })
    const btn = wrapper.get('.test-btn')

    await btn.trigger('focus')
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).toBeNull()

    await wrapper.setProps({ disabled: false })
    await btn.trigger('focus')
    await flushPromises()

    const tip = document.body.querySelector('.pearl-tooltip')
    expect(tip).not.toBeNull()
    expect(tip!.textContent).toContain('提示信息')
    expect(tip!.getAttribute('data-side')).toBe('right')
    expect(tip!.querySelector('.pearl-tooltip-arrow')).not.toBeNull()

    await btn.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).toBeNull()

    await btn.trigger('pointerenter', { pointerType: 'mouse' })
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).not.toBeNull()

    await btn.trigger('pointerdown')
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).toBeNull()
    document.dispatchEvent(new Event('pointerup'))
    await new Promise((resolve) => setTimeout(resolve, 10))

    await btn.trigger('focus')
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).not.toBeNull()

    await btn.trigger('blur')
    await flushPromises()
    expect(document.body.querySelector('.pearl-tooltip')).toBeNull()
  })
})
