import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import { defineComponent, h, provide, ref } from 'vue'
import PearlHeader from '../components/PearlHeader.vue'
import ResourceWorkspace from '../components/resources/ResourceWorkspace.vue'
import PearlKeysLayout from '../components/keys/PearlKeysLayout.vue'
import PearlAccountPage from '../components/account/PearlAccountPage.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import { createWorkspaceHeaderController, workspaceHeaderKey } from '../workspaceHeader'

vi.mock('../components/PearlAppearance.vue', () => ({ default: { template: '<div class="stub-appearance" />' } }))
vi.mock('../components/header/PearlAnnouncementCenter.vue', () => ({ default: { template: '<div class="stub-ann" />' } }))
vi.mock('../components/header/PearlAccountOverview.vue', () => ({ default: { template: '<div class="stub-account" />' } }))
vi.mock('../components/header/PearlWeatherBadge.vue', () => ({
  default: defineComponent({
    props: { compact: Boolean },
    setup(props) {
      return () => h('div', { class: ['stub-weather', { 'is-compact': props.compact }] })
    },
  }),
}))

let wrapper: VueWrapper | undefined
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

async function createTestRouter(initialPath: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/users', name: 'AdminUsers', component: { template: '<div />' }, meta: { title: '用户管理' } },
      { path: '/admin/announcements', name: 'AdminAnnouncements', component: { template: '<div />' }, meta: { title: '公告管理' } },
      { path: '/keys', name: 'Keys', component: { template: '<div />' }, meta: { title: 'API 密钥' } },
      { path: '/orders', name: 'Orders', component: { template: '<div />' }, meta: { title: '我的订单' } },
      { path: '/dashboard', name: 'Dashboard', component: { template: '<div />' }, meta: { title: '仪表盘' } },
    ],
  })
  await router.push(initialPath)
  await router.isReady()
  return router
}

describe('PearlHeader workspace slot docking', () => {
  it('lifts ResourceWorkspace title, count, and actions into PearlHeader and restores fallback on unmount', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = await createTestRouter('/admin/users')
    const showPage = ref(true)

    const Host = defineComponent({
      setup() {
        provide(workspaceHeaderKey, createWorkspaceHeaderController())
        return () => h('div', [
          h(PearlHeader),
          showPage.value
            ? h(
              ResourceWorkspace,
              { title: '用户管理', total: 1112, pageCount: 20, loading: false, metrics: [], kind: 'users' },
              {
                actions: () => h('button', { class: 'btn btn-primary', 'data-testid': 'create-user' }, '创建用户'),
                filters: () => h('div', 'filters'),
                table: () => h('div', 'table'),
              },
            )
            : null,
        ])
      },
    })

    wrapper = mount(Host, {
      global: {
        plugins: [pinia, router, createI18n({ legacy: false, locale: 'zh-CN' })],
      },
    })
    await flushPromises()

    const header = wrapper.get('header.pearl-header')
    expect(header.classes()).toContain('has-page-actions')
    expect(header.get('h1.pearl-breadcrumb-title').text()).toBe('用户管理')
    expect(header.find('.pearl-breadcrumb-section').exists()).toBe(false)
    expect(header.get('.pearl-breadcrumb-count').text()).toBe('1,112')
    expect(header.find('.pearl-header-page-actions [data-testid="create-user"]').exists()).toBe(true)
    expect(header.get('.stub-weather').classes()).toContain('is-compact')
    // Only one H1 exists in the DOM (no duplicate inline heading)
    expect(wrapper.findAll('h1')).toHaveLength(1)

    showPage.value = false
    await flushPromises()
    await router.push('/dashboard')
    await flushPromises()

    expect(header.classes()).not.toContain('has-page-actions')
    expect(header.find('h1').exists()).toBe(false)
    expect(header.get('.pearl-breadcrumb-title').text()).toBe('仪表盘')
    expect(header.find('.pearl-header-page-actions [data-testid="create-user"]').exists()).toBe(false)
  })

  it('docks TablePageLayout, PearlKeysLayout, and PearlAccountPage actions cleanly', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = await createTestRouter('/keys')
    const mode = ref<'keys' | 'table' | 'table-hidden' | 'account'>('keys')

    const Host = defineComponent({
      setup() {
        provide(workspaceHeaderKey, createWorkspaceHeaderController())
        return () => h('div', [
          h(PearlHeader),
          mode.value === 'keys'
            ? h(PearlKeysLayout, { title: 'API 密钥', count: 8 }, {
              summary: () => h('span', { 'data-testid': 'keys-summary' }, '活跃 8/8'),
              actions: () => h('button', { 'data-testid': 'create-key' }, '创建密钥'),
              filters: () => h('div'),
              table: () => h('div'),
            })
            : mode.value === 'table'
              ? h(TablePageLayout, { surfaceKind: 'announcements' }, {
                actions: () => h('button', { 'data-testid': 'create-ann' }, '创建公告'),
                table: () => h('div'),
              })
              : mode.value === 'table-hidden'
                ? h(TablePageLayout, { hideHeading: true }, {
                  actions: () => h('button', { 'data-testid': 'hidden-act' }, '隐藏动作'),
                  table: () => h('div'),
                })
                : h(PearlAccountPage, { title: '我的订单' }, {
                  actions: () => h('button', { 'data-testid': 'go-recharge' }, '返回充值'),
                  default: () => h('div'),
                }),
        ])
      },
    })

    wrapper = mount(Host, {
      global: {
        plugins: [pinia, router, createI18n({ legacy: false, locale: 'zh-CN' })],
      },
    })
    await flushPromises()

    expect(wrapper.get('h1.pearl-breadcrumb-title').text()).toBe('API 密钥')
    expect(wrapper.get('.pearl-breadcrumb-count').text()).toBe('8')
    expect(wrapper.find('.pearl-header-page-actions [data-testid="keys-summary"]').exists()).toBe(true)
    expect(wrapper.find('.pearl-header-page-actions [data-testid="create-key"]').exists()).toBe(true)

    await router.push('/admin/announcements')
    mode.value = 'table'
    await flushPromises()
    expect(wrapper.get('h1.pearl-breadcrumb-title').text()).toBe('公告管理')
    expect(wrapper.find('.pearl-header-page-actions [data-testid="create-ann"]').exists()).toBe(true)

    mode.value = 'table-hidden'
    await flushPromises()
    expect(wrapper.find('.pearl-header-page-actions [data-testid="hidden-act"]').exists()).toBe(false)
    expect(wrapper.find('header.pearl-header.has-page-actions').exists()).toBe(false)

    await router.push('/orders')
    mode.value = 'account'
    await flushPromises()
    expect(wrapper.get('h1.pearl-breadcrumb-title').text()).toBe('我的订单')
    expect(wrapper.find('.pearl-header-page-actions [data-testid="go-recharge"]').exists()).toBe(true)
  })

  it('falls back to inline heading when ResourceWorkspace mounts outside PearlWorkspaceShell', async () => {
    wrapper = mount(ResourceWorkspace, {
      props: { title: '代理网络', total: 12, pageCount: 12, loading: false, metrics: [], kind: 'proxies' },
      slots: {
        actions: '<button data-testid="inline-refresh">刷新</button>',
        filters: '<div />',
        table: '<div />',
      },
    })
    await flushPromises()
    expect(wrapper.get('.resource-heading h1').text()).toBe('代理网络')
    expect(wrapper.find('.resource-actions [data-testid="inline-refresh"]').exists()).toBe(true)
  })

  it('auto-undocks page actions below 1120px and collapses secondary header tools into more popover at <=640px (Plan A)', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = await createTestRouter('/keys')
    const controller = createWorkspaceHeaderController()

    const Host = defineComponent({
      setup() {
        provide(workspaceHeaderKey, controller)
        return () => h('div', [
          h(PearlHeader),
          h('main', [
            h('div', {
              class: 'pearl-header-page-actions pearl-page-command-bar ui-page-command-bar',
              ref: (el) => controller.setSubbarTarget(el as HTMLElement | null),
            }),
            h(PearlKeysLayout, { title: 'API 密钥', count: 4 }, {
              actions: () => h('button', { class: 'btn btn-primary', 'data-testid': 'create-key' }, '创建密钥'),
              filters: () => h('div'),
              table: () => h('div'),
            }),
          ]),
        ])
      },
    })

    wrapper = mount(Host, {
      global: {
        plugins: [pinia, router, createI18n({ legacy: false, locale: 'zh-CN' })],
      },
    })
    await flushPromises()

    // Desktop (>1120px): docked inline inside PearlHeader
    controller.setContentWidth(1360)
    await flushPromises()
    expect(wrapper.get('header.pearl-header').classes()).toContain('has-page-actions')
    expect(wrapper.find('header.pearl-header .pearl-header-page-actions [data-testid="create-key"]').exists()).toBe(true)
    expect(wrapper.find('main .pearl-page-command-bar [data-testid="create-key"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="pearl-header-more-trigger"]').exists()).toBe(false)

    // Medium split-screen (641-1120px): actions undock to non-sticky command bar while header stays 1-row
    controller.setContentWidth(960)
    await flushPromises()
    expect(wrapper.get('header.pearl-header').classes()).not.toContain('has-page-actions')
    expect(wrapper.find('header.pearl-header .pearl-header-page-actions [data-testid="create-key"]').exists()).toBe(false)
    expect(wrapper.find('main .pearl-page-command-bar [data-testid="create-key"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="pearl-header-more-trigger"]').exists()).toBe(false)

    // Narrow / Mobile (<=640px): Plan A compact 1-row topbar with More trigger, actions in page command bar
    controller.setContentWidth(480)
    await flushPromises()
    expect(wrapper.get('header.pearl-header').classes()).toContain('is-compact-header')
    expect(wrapper.find('[data-testid="pearl-header-more-trigger"]').exists()).toBe(true)
    expect(wrapper.find('header.pearl-header .stub-weather').exists()).toBe(false)
    expect(wrapper.find('header.pearl-header .stub-appearance').exists()).toBe(false)
    expect(wrapper.find('main .pearl-page-command-bar [data-testid="create-key"]').exists()).toBe(true)

    // Restore to desktop (>1120px): seamlessly re-docks into 1-row desktop topbar
    controller.setContentWidth(1280)
    await flushPromises()
    expect(wrapper.get('header.pearl-header').classes()).toContain('has-page-actions')
    expect(wrapper.get('header.pearl-header').classes()).not.toContain('is-compact-header')
    expect(wrapper.find('header.pearl-header .pearl-header-page-actions [data-testid="create-key"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="pearl-header-more-trigger"]').exists()).toBe(false)
  })
})
