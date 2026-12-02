import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import BaseDialog from '../BaseDialog.vue'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))

describe('BaseDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.body.classList.remove('modal-open')
  })

  it('resets body scroll position when reopened', async () => {
    const wrapper = mount(BaseDialog, {
      attachTo: document.body,
      props: { show: false, title: 'Details' },
      slots: { default: '<div style="height: 2000px">content</div>' },
      global: { stubs: { Icon: true } }
    })

    await wrapper.setProps({ show: true })
    await nextTick()
    const body = document.body.querySelector<HTMLElement>('.pearl-dialog-body')
    expect(body).not.toBeNull()
    body!.scrollTop = 480

    await wrapper.setProps({ show: false })
    await wrapper.setProps({ show: true })
    await nextTick()

    expect(document.body.querySelector<HTMLElement>('.pearl-dialog-body')?.scrollTop).toBe(0)
    wrapper.unmount()
  })

  it('keeps the parent open and locked when a nested dialog closes', async () => {
    const parent = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Editor', presentation: 'sheet' } })
    await nextTick()
    const child = mount(BaseDialog, { attachTo: document.body, props: { show: true, title: 'Confirm' } })
    const hidden = mount(BaseDialog, { props: { show: false, title: 'Unused' } })
    await nextTick()
    const ids = [...document.querySelectorAll('.pearl-dialog-title')].map(node => node.id)
    expect(new Set(ids).size).toBe(2)
    expect(document.body.classList.contains('modal-open')).toBe(true)
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(child.emitted('close')).toHaveLength(1)
    expect(parent.emitted('close')).toBeUndefined()
    hidden.unmount()
    await child.setProps({ show: false })
    expect(document.body.classList.contains('modal-open')).toBe(true)
    child.unmount()
    parent.unmount()
    expect(document.body.classList.contains('modal-open')).toBe(false)
  })

  it('does not reset input or focus when its presentation changes', async () => {
    const wrapper = mount(BaseDialog, {
      attachTo: document.body,
      props: { show: true, title: 'Editor', presentation: 'sheet' },
      slots: { default: '<input data-test="draft" />' }
    })
    await nextTick()
    const input = document.querySelector<HTMLInputElement>('[data-test="draft"]')!
    input.value = 'Unsaved draft'
    input.focus()
    await wrapper.setProps({ presentation: 'page' })
    expect(document.querySelector('[data-test="draft"]')).toBe(input)
    expect(input.value).toBe('Unsaved draft')
    expect(document.activeElement).toBe(input)
    wrapper.unmount()
  })

  it('does not restore background focus when an underlying dialog closes first', async () => {
    const opener = document.createElement('button')
    opener.textContent = 'Open editor'
    document.body.appendChild(opener)
    opener.focus()
    const parent = mount(BaseDialog, {
      attachTo: document.body,
      props: { show: true, title: 'Editor' },
      slots: { default: '<input data-test="parent-input" />' }
    })
    await flushPromises()
    const child = mount(BaseDialog, {
      attachTo: document.body,
      props: { show: true, title: 'Confirm' },
      slots: { default: '<input data-test="child-input" />' }
    })
    await flushPromises()
    const childInput = document.querySelector<HTMLInputElement>('[data-test="child-input"]')!
    childInput.focus()
    const focusBackground = vi.spyOn(opener, 'focus')
    await parent.setProps({ show: false })
    await flushPromises()
    expect(focusBackground).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(childInput)
    expect(document.body.classList.contains('modal-open')).toBe(true)
    const dialog = childInput.closest('[role="dialog"]')!
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Confirm')
    focusBackground.mockRestore()
    child.unmount()
    parent.unmount()
  })

  it('does not close on outside interaction inside .pearl-toast-stack', async () => {
    const toastStack = document.createElement('div')
    toastStack.className = 'pearl-toast-stack'
    const toastClose = document.createElement('button')
    toastClose.type = 'button'
    toastStack.appendChild(toastClose)
    const outsideButton = document.createElement('button')
    outsideButton.type = 'button'
    document.body.append(toastStack, outsideButton)

    const wrapper = mount(BaseDialog, {
      attachTo: document.body,
      props: { show: true, title: '编辑账号', closeOnClickOutside: true }
    })
    await flushPromises()

    const PointerEvt = typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent
    toastClose.dispatchEvent(new PointerEvt('pointerdown', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(wrapper.emitted('close')).toBeUndefined()

    outsideButton.dispatchEvent(new PointerEvt('pointerdown', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.unmount()
    toastStack.remove()
    outsideButton.remove()
  })
})
