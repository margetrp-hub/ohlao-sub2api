import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import Select from '../Select.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
let unmountWrapper: (() => void) | undefined
afterEach(async () => {
  unmountWrapper?.()
  unmountWrapper = undefined
  await flushPromises()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})
const mountSelect = (props: Record<string, unknown> = {}, slots = {}) => {
  const wrapper = mount(Select, {
    attachTo: document.body,
    props: { modelValue: null, options: [], ...props },
    slots,
  })
  unmountWrapper = () => wrapper.unmount()
  return wrapper
}
const open = async (wrapper: ReturnType<typeof mount>) => {
  await wrapper.get('.select-trigger').trigger('click')
  await flushPromises()
}
const choose = async (label: string) => {
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(el => el.textContent?.trim() === label)!
  option.click()
  await flushPromises()
}

describe('Pearl Select value contract', () => {
  it.each([
    [0, 'Number zero'],
    ['0', 'String zero'],
    [false, 'False'],
    [null, 'All'],
  ])('returns the original value type for %j', async (value, label) => {
    const options = [{ value: 0, label: 'Number zero' }, { value: '0', label: 'String zero' }, { value: false, label: 'False' }, { value: null, label: 'All' }]
    const wrapper = mountSelect({ modelValue: undefined, options })
    await open(wrapper)
    await choose(label as string)
    expect(wrapper.emitted('update:modelValue')).toEqual([[value]])
    expect(wrapper.emitted('change')).toEqual([[value, options.find(option => option.value === value)]])
    expect(wrapper.get('.select-trigger').attributes('aria-expanded')).toBe('false')
  })

  it('preserves custom value keys and the full slot option', async () => {
    const option = { id: 7, name: 'Grok', platform: 'xai' }
    const wrapper = mountSelect({ modelValue: 7, valueKey: 'id', labelKey: 'name', options: [option] }, {
      selected: '<template #selected="{ option }"><span>{{ option?.name }} · {{ option?.platform }}</span></template>',
      option: '<template #option="{ option, selected }"><span>{{ option.name }} · {{ option.platform }} · {{ selected }}</span></template>',
    })
    expect(wrapper.text()).toContain('Grok · xai')
    await open(wrapper)
    await choose('Grok · xai · true')
    expect(wrapper.emitted('change')).toEqual([[7, option]])
  })

  it('keeps group headings and disabled options out of keyboard selection', async () => {
    const wrapper = mountSelect({ options: [
      { value: 'heading', label: 'Models', kind: 'group' },
      { value: 'off', label: 'Unavailable', disabled: true },
      { value: 'on', label: 'Available' },
    ] })
    await open(wrapper)
    expect(document.activeElement?.textContent).toContain('Available')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([['on']])
  })

  it('clears false using a separate keyboard-accessible button', async () => {
    const wrapper = mountSelect({ modelValue: false, clearable: true, options: [{ value: false, label: 'No' }] })
    expect(wrapper.get('.select-trigger').find('button').exists()).toBe(false)
    await wrapper.get('.select-clear').trigger('click')
    expect(wrapper.emitted('change')).toEqual([[null, null]])
    await wrapper.setProps({ disabled: true })
    expect(wrapper.find('.select-clear').exists()).toBe(false)
  })

  it('creates a trimmed value and can recover after an empty search', async () => {
    const wrapper = mountSelect({ searchable: true, creatable: true, options: [] })
    await open(wrapper)
    const input = document.querySelector<HTMLInputElement>('.select-search-input')!
    input.value = '  custom-model  '
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    await choose('common.search "custom-model"')
    expect(wrapper.emitted('update:modelValue')).toEqual([['custom-model']])
  })

  it('cancels pending remote search on disable and unmount', async () => {
    vi.useFakeTimers()
    const wrapper = mountSelect({ remote: true })
    await open(wrapper)
    const input = document.querySelector<HTMLInputElement>('.select-search-input')!
    input.value = 'cancel'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    await wrapper.setProps({ disabled: true })
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.emitted('search')).toBeUndefined()
    await wrapper.setProps({ disabled: false })
    await open(wrapper)
    const reopened = document.querySelector<HTMLInputElement>('.select-search-input')!
    reopened.value = 'gone'
    reopened.dispatchEvent(new Event('input'))
    await nextTick()
    wrapper.unmount()
    unmountWrapper = undefined
    await vi.advanceTimersByTimeAsync(300)
    expect(wrapper.emitted('search')).toBeUndefined()
  })
})

describe('Select remote search', () => {
  const mountRemoteSelect = (props: Record<string, unknown> = {}) => {
    const wrapper = mount(Select, {
      attachTo: document.body,
      props: {
        modelValue: null,
        remote: true,
        options: [
          { value: 'alpha', label: 'Alpha account' },
          { value: 'beta', label: 'Beta account' },
        ],
        ...props,
      },
    })
    unmountWrapper = () => wrapper.unmount()
    return wrapper
  }

  const openDropdown = async () => {
    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')
    expect(dropdown).not.toBeNull()
    return dropdown as HTMLElement
  }

  const typeSearchQuery = async (query: string) => {
    const dropdown = await openDropdown()
    const input = dropdown.querySelector<HTMLInputElement>('.select-search-input')
    expect(input).not.toBeNull()
    input!.value = query
    input!.dispatchEvent(new Event('input'))
    await nextTick()
  }

  it('emits debounced search events and skips local filtering in remote mode', async () => {
    vi.useFakeTimers()
    const wrapper = mountRemoteSelect()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('zzz')

    // 防抖窗口内不触发。
    expect(wrapper.emitted('search')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toEqual([['zzz']])
    // 远程模式不做本地过滤：无命中的 query 下选项仍完整展示（由父组件更新 options）。
    const dropdown = await openDropdown()
    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toContain('Alpha account')
    expect(labels).toContain('Beta account')
  })

  it('does not emit search when the dropdown closes and the query resets', async () => {
    vi.useFakeTimers()
    const wrapper = mountRemoteSelect()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('hidden')

    // 关闭下拉：排队中的防抖定时器应被取消，也不应因 query 重置而尾随 emit。
    await wrapper.get('button').trigger('click')
    await nextTick()
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toBeUndefined()
  })

  it('shows the loading text instead of empty text while loading with no options', async () => {
    const wrapper = mountRemoteSelect({ options: [], loading: true })
    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = await openDropdown()
    expect(dropdown.querySelector('.select-empty')?.textContent).toContain('common.loading')
  })

  it('keeps local filtering and emits nothing when remote is not set', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Select, {
      attachTo: document.body,
      props: {
        modelValue: null,
        searchable: true,
        options: [
          { value: 'alpha', label: 'Alpha account' },
          { value: 'beta', label: 'Beta account' },
        ],
      },
    })
    unmountWrapper = () => wrapper.unmount()
    await wrapper.get('button').trigger('click')
    await nextTick()

    await typeSearchQuery('alpha')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.emitted('search')).toBeUndefined()
    const dropdown = await openDropdown()
    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toEqual(['Alpha account'])
  })
})

describe('Select creatable and value search', () => {
  it('renders search input and creates custom option even when options list is empty', async () => {
    const wrapper = mount(Select, {
      props: {
        modelValue: '',
        options: [],
        creatable: true,
        creatablePrefix: 'Use model',
        valueKey: 'id',
        labelKey: 'display_name',
      },
    })
    unmountWrapper = () => wrapper.unmount()

    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')
    expect(dropdown).not.toBeNull()
    const input = dropdown!.querySelector<HTMLInputElement>('.select-search-input')
    expect(input).not.toBeNull()

    input!.value = 'gpt-image-2.6-sunburst'
    input!.dispatchEvent(new Event('input'))
    await nextTick()

    const option = dropdown!.querySelector<HTMLElement>('.select-option')
    expect(option).not.toBeNull()
    expect(option!.textContent).toContain('Use model "gpt-image-2.6-sunburst"')

    option!.click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toEqual([['gpt-image-2.6-sunburst']])
  })

  it('matches string option values when display labels use spaces', async () => {
    const wrapper = mount(Select, {
      props: {
        modelValue: '',
        searchable: true,
        creatable: true,
        creatablePrefix: 'Use model',
        valueKey: 'id',
        labelKey: 'display_name',
        options: [
          { id: 'gpt-image-2.6-sunburst', display_name: 'GPT Image 2.6 Sunburst' },
          { id: 'gpt-5.6-sol', display_name: 'GPT-5.6 Sol' },
        ],
      },
    })
    unmountWrapper = () => wrapper.unmount()

    await wrapper.get('button').trigger('click')
    await nextTick()

    const dropdown = document.body.querySelector<HTMLElement>('.select-dropdown-portal')!
    const input = dropdown.querySelector<HTMLInputElement>('.select-search-input')!
    input.value = 'gpt-image-2.6-sunburst'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    const labels = [...dropdown.querySelectorAll('.select-option-label')].map((el) => el.textContent)
    expect(labels).toEqual([
      'Use model "gpt-image-2.6-sunburst"',
      'GPT Image 2.6 Sunburst',
    ])
  })
})
