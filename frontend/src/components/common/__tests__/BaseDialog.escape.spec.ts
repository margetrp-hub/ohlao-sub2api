import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import BaseDialog from '../BaseDialog.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
const pressEscape = () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

describe('stacked dialog Escape handling', () => {
  it('closes only the most recently opened dialog, then allows the parent to close', async () => {
    const parent = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Parent' } })
    const child = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Child' } })
    await flushPromises()
    pressEscape()
    expect(child.emitted('close')).toHaveLength(1)
    expect(parent.emitted('close')).toBeUndefined()
    await child.setProps({ show: false })
    await flushPromises()
    pressEscape()
    expect(parent.emitted('close')).toHaveLength(1)
  })

  it('does not dismiss a parent behind a child that disallows Escape', async () => {
    const parent = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Parent' } })
    const child = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Child', closeOnEscape: false } })
    await flushPromises()
    pressEscape()
    expect(child.emitted('close')).toBeUndefined()
    expect(parent.emitted('close')).toBeUndefined()
    child.unmount()
    await flushPromises()
    pressEscape()
    expect(parent.emitted('close')).toHaveLength(1)
  })
})
