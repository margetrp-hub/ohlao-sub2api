import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import ConnectionView from '../ConnectionView.vue'

const mocks = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), query: vi.fn(), plaza: vi.fn(), groups: vi.fn(), copy: vi.fn(),
  route: { query: { model: 'model-a', group: '11' } as Record<string, string> }
}))
vi.mock('vue-router', () => ({ useRoute: () => mocks.route }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/stores/app', () => ({ useAppStore: () => ({ apiBaseUrl: 'https://api.example.test', fetchPublicSettings: vi.fn().mockResolvedValue({}) }) }))
vi.mock('@/theme/ui-theme-registry', () => ({ useUiTheme: () => ({ activeThemeId: ref('space-relay') }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: mocks.copy }) }))
vi.mock('@/api/keys', () => ({ keysAPI: { list: mocks.list, create: mocks.create } }))
vi.mock('@/api/usage', () => ({ usageAPI: { query: mocks.query } }))
vi.mock('@/api/groups', () => ({ userGroupsAPI: { getAvailable: mocks.groups } }))
vi.mock('@/api/modelPlaza', () => ({ getModelPlaza: mocks.plaza }))
vi.mock('@/components/layout/AppLayout.vue', () => ({ default: { template: '<div><slot /></div>' } }))

const groups = [11, 12].map(id => ({ id, name: `Group ${id}`, platform: 'openai', rate_multiplier: 1, models: [{ name: 'model-a', platform: 'openai', pricing: null }] }))
const key = { id: 101, group_id: 11, name: 'Work key', key: 'INVALID-SECRET-FIXTURE', status: 'active', quota: 0, quota_used: 0, expires_at: null }
const page = (items: unknown[]) => ({ items, page: 1, pages: 1, total: items.length, page_size: 100 })
const mounted: ReturnType<typeof mount>[] = []
const render = () => { const wrapper = mount(ConnectionView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' }, Icon: true } } }); mounted.push(wrapper); return wrapper }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.route.query = { model: 'model-a', group: '11' }
  mocks.plaza.mockResolvedValue({ groups, description: '' })
  mocks.groups.mockResolvedValue(groups)
  mocks.list.mockResolvedValue(page([key]))
  mocks.query.mockResolvedValue(page([]))
  mocks.copy.mockResolvedValue(true)
})
afterEach(() => { mounted.splice(0).forEach(wrapper => wrapper.unmount()); vi.unstubAllGlobals() })

describe('connection flow boundaries', () => {
  it('keeps model/group context, masks credentials, and reads matching usage only', async () => {
    const wrapper = render(); await flushPromises()
    expect(mocks.list).toHaveBeenCalledWith(1, 100, { group_id: 11, status: 'active' })
    await wrapper.get('[data-test="connect-key"]').setValue(101)
    expect(wrapper.text()).not.toContain(key.key)
    expect(wrapper.text()).toContain('model-a')
    const secretButton = wrapper.findAll('.connection-file button').find(button => button.text() === 'connection.copySecret')!
    await secretButton.trigger('click'); await flushPromises()
    expect(mocks.copy).toHaveBeenCalledWith(expect.stringContaining(key.key))
    mocks.query.mockResolvedValue(page([{ api_key_id: 999, group_id: 11, model: 'model-a', actual_cost: 1, created_at: '2026-09-01' }]))
    await wrapper.get('[data-test="read-usage"]').trigger('click'); await flushPromises()
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ api_key_id: 101, group_id: 11, model: 'model-a' }))
    expect(wrapper.text()).toContain('connection.noUsage')
    expect(wrapper.text()).not.toContain('connection.usageFound')
  })
  it('ignores a catalog response arriving after the group changed', async () => {
    let resolve!: (value: unknown) => void
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise(done => { resolve = done })))
    const wrapper = render(); await flushPromises()
    await wrapper.get('[data-test="connect-key"]').setValue(101)
    await wrapper.get('[data-test="check-catalog"]').trigger('click')
    await wrapper.get('[data-test="connect-group"]').setValue(12)
    resolve({ ok: true, json: async () => ({ data: [{ id: 'model-a' }] }) }); await flushPromises()
    expect(wrapper.text()).not.toContain('connection.listed')
    expect(wrapper.get('.connection-preview-banner').text()).toContain('YOUR_API_KEY')
    expect(wrapper.get('.connection-config').text()).not.toContain(key.key)
    expect(wrapper.find('[data-test="check-catalog"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="run-smoke-test"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('connection.copySecret')
  })
  it('cannot create a key while the initial key list is in flight', async () => {
    mocks.list.mockImplementation(() => new Promise(() => {}))
    const wrapper = render(); await flushPromises()
    await wrapper.get('input[maxlength="100"]').setValue('Dedicated key')
    expect(wrapper.get('.connection-create button').attributes('disabled')).toBeDefined()
    await wrapper.get('.connection-create form').trigger('submit'); await flushPromises()
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('clears a missing-selection notice after selecting a valid replacement', async () => {
    mocks.route.query = { model: 'removed-model', group: '99' }
    const wrapper = render(); await flushPromises()
    expect(wrapper.text()).toContain('connection.selectionMissing')
    await wrapper.get('[data-test="connect-model"]').setValue('model-a')
    await wrapper.get('[data-test="connect-group"]').setValue(11); await flushPromises()
    expect(wrapper.text()).not.toContain('connection.selectionMissing')
  })
})
