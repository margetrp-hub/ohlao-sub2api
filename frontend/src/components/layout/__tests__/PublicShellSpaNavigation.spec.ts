import { mount, flushPromises } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PearlRouteOutlet from '../PearlRouteOutlet.vue'
import PublicImagePage from '@/ui/public/PublicImagePage.vue'
import PublicVideoPage from '@/ui/public/PublicVideoPage.vue'
import PublicSiteLayout from '@/ui/public/PublicSiteLayout.vue'

vi.mock('vue-i18n', async (importOriginal) => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ locale: { value: 'zh-CN' }, t: (k: string) => k }),
}))

vi.mock('@/ui/public/PaperGrid.vue', () => ({
  default: defineComponent({ render: () => h('div', { class: 'mock-paper-grid' }) }),
}))

vi.mock('@/components/common/LocaleSwitcher.vue', () => ({
  default: defineComponent({ render: () => h('div') }),
}))

vi.mock('@/ui/pearl/components/PearlAppearance.vue', () => ({
  default: defineComponent({ render: () => h('div') }),
}))

const StubDocs = defineComponent({
  name: 'PublicDocs',
  components: { PublicSiteLayout },
  template: '<PublicSiteLayout label="DOCS"><div class="stub-docs-page">Docs Content</div></PublicSiteLayout>',
})

const StubPlaza = defineComponent({
  name: 'ModelPlazaView',
  components: { PublicSiteLayout },
  template: '<PublicSiteLayout label="MODELS"><div class="stub-plaza-page">Model Plaza Content</div></PublicSiteLayout>',
})

describe('PearlRouteOutlet persistent public shell SPA transitions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('switches across /docs, /catalog, /image, and /video without remounting the header or throwing Vue errors', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const errors: unknown[] = []
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'Home', component: defineComponent({ template: '<div class="stub-home" />' }) },
        { path: '/docs', name: 'PublicDocs', component: StubDocs },
        { path: '/docs/:slug', name: 'PublicDocsPage', component: StubDocs },
        { path: '/catalog', name: 'ModelPlaza', component: StubPlaza },
        { path: '/image', alias: '/image/', name: 'PublicImage', component: PublicImagePage },
        { path: '/video', alias: '/video/', name: 'PublicVideo', component: PublicVideoPage },
        { path: '/login', name: 'Login', component: defineComponent({ template: '<div>Login</div>' }) },
        { path: '/register', name: 'Register', component: defineComponent({ template: '<div>Register</div>' }) },
      ],
    })

    await router.push('/docs?page=concepts')
    await router.isReady()

    const wrapper = mount(PearlRouteOutlet, {
      global: {
        plugins: [pinia, router],
        config: {
          errorHandler: (err) => {
            errors.push(err)
          },
        },
      },
    })

    await flushPromises()
    expect(wrapper.findAll('.oh-site-header')).toHaveLength(1)
    const initialHeader = wrapper.get('.oh-site-header').element
    expect(wrapper.find('.stub-docs-page').exists()).toBe(true)

    await wrapper.get('.gateway-bar nav a[href="/"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.stub-home').exists()).toBe(true)
    expect(wrapper.get('.oh-site-header').element).toBe(initialHeader)
    await wrapper.get('.gateway-bar nav a[href="/catalog"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.oh-site-header')).toHaveLength(1)
    expect(wrapper.get('.oh-site-header').element).toBe(initialHeader)
    expect(wrapper.find('.stub-plaza-page').exists()).toBe(true)
    expect(wrapper.find('.stub-docs-page').exists()).toBe(false)

    // Switch to AI Image (/image)
    await router.push('/image')
    await flushPromises()
    expect(wrapper.findAll('.oh-site-header')).toHaveLength(1)
    expect(wrapper.get('.oh-site-header').element).toBe(initialHeader)
    expect(wrapper.find('.oh-media-page.is-image').exists()).toBe(true)
    expect(wrapper.find('.stub-plaza-page').exists()).toBe(false)

    // Switch to AI Video (/video)
    await router.push('/video')
    await flushPromises()
    expect(wrapper.findAll('.oh-site-header')).toHaveLength(1)
    expect(wrapper.get('.oh-site-header').element).toBe(initialHeader)
    expect(wrapper.find('.oh-media-page.is-video').exists()).toBe(true)
    expect(wrapper.find('.oh-media-page.is-image').exists()).toBe(false)

    // Switch back to Docs (/docs?page=ohlao-assistant)
    await router.push('/docs?page=ohlao-assistant')
    await flushPromises()
    expect(wrapper.findAll('.oh-site-header')).toHaveLength(1)
    expect(wrapper.get('.oh-site-header').element).toBe(initialHeader)
    expect(wrapper.find('.stub-docs-page').exists()).toBe(true)
    expect(wrapper.find('.oh-media-page.is-video').exists()).toBe(false)

    expect(errors).toEqual([])
    wrapper.unmount()
  })
})
