import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import EmptyState from '../EmptyState.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('EmptyState copy', () => {
  it.each([
    [{ message: '没有错误记录' }, '没有错误记录'],
    [{ title: '没有任务', message: '没有错误记录' }, '没有任务'],
    [{}, 'common.noData']
  ])('renders the most specific supplied title for %j', (props, expected) => {
    const wrapper = mount(EmptyState, { props })
    expect(wrapper.get('.empty-state-title').text()).toBe(expected)
    wrapper.unmount()
  })
})
