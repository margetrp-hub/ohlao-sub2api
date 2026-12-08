import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserEmailAutocomplete from '../UserEmailAutocomplete.vue'

describe('UserEmailAutocomplete', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('fetches matching users on focus/input and fills email on click', async () => {
    const fetchOptions = vi.fn().mockResolvedValue([
      { id: 42, email: 'alice@example.com', username: 'alice', meta: '$12.50' },
      { id: 43, email: 'bob@example.com', username: 'bob', meta: '$5.00' },
    ])

    const wrapper = mount(UserEmailAutocomplete, {
      props: {
        modelValue: '',
        fetchOptions,
        placeholder: 'Search email',
      },
      attachTo: document.body,
    })

    const input = wrapper.get('input')
    await input.trigger('focus')
    await flushPromises()

    expect(fetchOptions).toHaveBeenCalledWith('')
    const options = document.body.querySelectorAll('[role="option"]')
    expect(options.length).toBe(2)
    expect(options[0].textContent).toContain('alice@example.com')

    options[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['alice@example.com'])
    expect(wrapper.emitted('select')?.[0]?.[0]).toMatchObject({ id: 42, email: 'alice@example.com' })
    expect(wrapper.emitted('submit')?.at(-1)).toEqual(['alice@example.com'])
    wrapper.unmount()
  })

  it('debounces query while typing and emits submit on Enter', async () => {
    const fetchOptions = vi.fn().mockResolvedValue([
      { id: 7, email: 'partner@xmarch.xyz', username: 'partner' },
    ])

    const wrapper = mount(UserEmailAutocomplete, {
      props: {
        modelValue: '',
        fetchOptions,
      },
      attachTo: document.body,
    })

    const input = wrapper.get('input')
    await input.setValue('part')
    vi.advanceTimersByTime(220)
    await flushPromises()

    expect(fetchOptions).toHaveBeenCalledWith('part')

    await wrapper.setProps({ modelValue: 'part' })
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('submit')?.at(-1)).toEqual(['part'])
    wrapper.unmount()
  })
})
