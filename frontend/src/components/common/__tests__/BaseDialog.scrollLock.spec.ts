import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import BaseDialog from '../BaseDialog.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)

function dialog(show = true) {
  return mount(BaseDialog, { attachTo: document.body, props: { show, title: 'Details' }, global: { stubs: { Icon: true } } })
}

const locked = () => document.body.classList.contains('modal-open')

describe('dialog body scroll lock', () => {
  it('keeps the body locked when a hidden sibling mounts or unmounts', () => {
    dialog()
    const hidden = dialog(false)
    expect(locked()).toBe(true)
    hidden.unmount()
    expect(locked()).toBe(true)
  })

  it('keeps the lock until the last visible dialog closes', async () => {
    const first = dialog()
    const second = dialog()
    await second.setProps({ show: false })
    expect(locked()).toBe(true)
    await first.setProps({ show: false })
    expect(locked()).toBe(false)
  })

  it('keeps the lock until the last visible dialog unmounts', () => {
    const first = dialog()
    const second = dialog()
    second.unmount()
    expect(locked()).toBe(true)
    first.unmount()
    expect(locked()).toBe(false)
  })

  it('releases the lock after repeated open and close cycles', async () => {
    const wrapper = dialog(false)
    expect(locked()).toBe(false)
    await wrapper.setProps({ show: true })
    expect(locked()).toBe(true)
    await wrapper.setProps({ show: false })
    expect(locked()).toBe(false)
    await wrapper.setProps({ show: true })
    wrapper.unmount()
    expect(locked()).toBe(false)
  })

  it('avoids body paddingRight compensation when scrollbar-gutter stable is supported', async () => {
    vi.resetModules()
    const supportsSpy = vi.fn((prop: string, value?: string) => prop === 'scrollbar-gutter' && value === 'stable')
    const originalCSS = globalThis.CSS
    Object.defineProperty(globalThis, 'CSS', { value: { supports: supportsSpy }, configurable: true })

    const innerWidthDesc = Object.getOwnPropertyDescriptor(window, 'innerWidth')
    const clientWidthDesc = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth')
    Object.defineProperty(window, 'innerWidth', { value: 1200, configurable: true })
    Object.defineProperty(document.documentElement, 'clientWidth', { value: 1191, configurable: true })

    try {
      const { default: FreshBaseDialog } = await import('../BaseDialog.vue')
      const wrapper = mount(FreshBaseDialog, {
        attachTo: document.body,
        props: { show: true, title: 'OPS Request Details' },
        global: { stubs: { Icon: true } }
      })
      expect(document.body.style.paddingRight === '' || document.body.style.paddingRight === '0px').toBe(true)
      wrapper.unmount()
      expect(document.body.style.paddingRight).toBe('')
    } finally {
      if (originalCSS === undefined) {
        Reflect.deleteProperty(globalThis, 'CSS')
      } else {
        Object.defineProperty(globalThis, 'CSS', { value: originalCSS, configurable: true })
      }
      if (innerWidthDesc) Object.defineProperty(window, 'innerWidth', innerWidthDesc)
      if (clientWidthDesc) Object.defineProperty(document.documentElement, 'clientWidth', clientWidthDesc)
    }
  })
})
