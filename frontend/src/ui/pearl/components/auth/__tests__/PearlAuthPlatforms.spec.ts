import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import PearlAuthPlatforms from '../PearlAuthPlatforms.vue'

const reduced = ref(false)
const visibility = ref('visible')
vi.mock('@vueuse/core', () => ({ useMediaQuery: () => reduced, useDocumentVisibility: () => visibility }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ locale: ref('zh-CN') }) }))
let wrapper: ReturnType<typeof mount>
beforeEach(() => { reduced.value = false; visibility.value = 'visible' })
afterEach(() => wrapper?.unmount())

describe('auth model platform cards', () => {
  it('exposes one platform list with local logos and an inaccessible visual copy', () => {
    wrapper = mount(PearlAuthPlatforms)
    expect(wrapper.findAll('ul')).toHaveLength(2)
    expect(wrapper.get('ul[aria-label="模型平台"]').findAll('li')).toHaveLength(7)
    expect(wrapper.get('ul[aria-hidden="true"]').findAll('svg')).toHaveLength(7)
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('keeps an explicit pause across hiding and returning to the page', async () => {
    wrapper = mount(PearlAuthPlatforms)
    await wrapper.get('button').trigger('click')
    expect(wrapper.get('button').attributes('aria-pressed')).toBe('true')
    visibility.value = 'hidden'
    await nextTick()
    visibility.value = 'visible'
    await nextTick()
    expect(wrapper.attributes('data-paused')).toBe('true')
    await wrapper.get('button').trigger('click')
    expect(wrapper.attributes('data-paused')).toBe('false')
    visibility.value = 'hidden'
    await nextTick()
    expect(wrapper.attributes('data-paused')).toBe('true')
  })

  it('reduces to one static keyboard-accessible row when motion is disabled', async () => {
    wrapper = mount(PearlAuthPlatforms)
    reduced.value = true
    await nextTick()
    expect(wrapper.findAll('ul')).toHaveLength(1)
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.get('[role="region"]').attributes('tabindex')).toBe('0')
    reduced.value = false
    await nextTick()
    expect(wrapper.findAll('ul')).toHaveLength(2)
    expect(wrapper.get('button').attributes('aria-pressed')).toBe('false')
  })
})
