import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LegalDocumentView from '../LegalDocumentView.vue'

const state = vi.hoisted(() => ({ store: null as any }))
vi.mock('@/stores/app', () => ({ useAppStore: () => state.store }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { documentId: 'terms' } }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'en' }))

const summary = {
  site_name: 'Sub2API',
  login_agreement_content_deferred: true,
  login_agreement_documents: [{ id: 'terms', title: 'Terms', content_md: '' }],
}
const complete = { ...summary, login_agreement_content_deferred: false,
  login_agreement_documents: [{ id: 'terms', title: 'Terms', content_md: '# Full agreement\n\nFirst paragraph.\n\nLast paragraph.' }],
}
beforeEach(() => {
  state.store = reactive({ cachedPublicSettings: summary, fetchPublicSettings: vi.fn() })
})

describe('deferred agreement content', () => {
  it('retrieves and renders the complete document instead of treating the injected summary as empty', async () => {
    state.store.fetchPublicSettings.mockImplementation(async () => {
      state.store.cachedPublicSettings = complete
      return complete
    })
    const wrapper = mount(LegalDocumentView, { global: { stubs: { RouterLink: true } } })
    expect(wrapper.text()).not.toContain('legal.empty')
    await flushPromises()
    expect(state.store.fetchPublicSettings).toHaveBeenCalledWith(true)
    expect(wrapper.text()).toContain('First paragraph.')
    expect(wrapper.text()).toContain('Last paragraph.')
    wrapper.unmount()
  })

  it('shows a reachable retry after failure and recovers without changing the agreement', async () => {
    state.store.fetchPublicSettings.mockResolvedValueOnce(null).mockImplementationOnce(async () => {
      state.store.cachedPublicSettings = complete
      return complete
    })
    const wrapper = mount(LegalDocumentView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    expect(wrapper.text()).toContain('legal.loadFailed')
    expect(wrapper.text()).not.toContain('legal.empty')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Last paragraph.')
    expect(wrapper.text()).not.toContain('legal.loadFailed')
    expect(state.store.fetchPublicSettings).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })
})
