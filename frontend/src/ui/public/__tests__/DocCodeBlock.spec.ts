import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount, flushPromises, enableAutoUnmount } from '@vue/test-utils'
import DocCodeBlock from '../DocCodeBlock.vue'
enableAutoUnmount(afterEach)
describe('documentation code examples', () => {
  it('copies the selected language, and recovers after clipboard denial', async () => {
    const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable:true })
    const wrapper = mount(DocCodeBlock, { props: { examples: [{label:'cURL',code:'curl sample'},{label:'Python',code:'print(1)'}] } })
    await wrapper.findAll('.oh-doc-code-tabs button')[1].trigger('click')
    await wrapper.get('.oh-doc-copy').trigger('click'); await flushPromises()
    expect(wrapper.get('[role=status]').text()).toContain('手动复制')
    await wrapper.get('.oh-doc-copy').trigger('click'); await flushPromises()
    expect(writeText).toHaveBeenLastCalledWith('print(1)')
    expect(wrapper.text()).toContain('已复制')
    expect(wrapper.find('[role=status]').exists()).toBe(false)
  })
})
