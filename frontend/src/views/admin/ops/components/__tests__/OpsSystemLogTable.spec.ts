import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import OpsSystemLogTable from '../OpsSystemLogTable.vue'
import enLocale from '@/i18n/locales/en'
import zhLocale from '@/i18n/locales/zh'

const mockListSystemLogs = vi.fn()
const mockCleanupSystemLogs = vi.fn()
const mockGetSystemLogSinkHealth = vi.fn()
const mockGetRuntimeLogConfig = vi.fn()
const mockUpdateRuntimeLogConfig = vi.fn()
const mockShowError = vi.fn()
const mockResetRuntimeLogConfig = vi.fn()
enableAutoUnmount(afterEach)

vi.mock('@/api/admin/ops', () => ({
  opsAPI: {
    listSystemLogs: (...args: any[]) => mockListSystemLogs(...args),
    cleanupSystemLogs: (...args: any[]) => mockCleanupSystemLogs(...args),
    getSystemLogSinkHealth: (...args: any[]) => mockGetSystemLogSinkHealth(...args),
    getRuntimeLogConfig: (...args: any[]) => mockGetRuntimeLogConfig(...args),
    updateRuntimeLogConfig: (...args: any[]) => mockUpdateRuntimeLogConfig(...args),
    resetRuntimeLogConfig: (...args: any[]) => mockResetRuntimeLogConfig(...args),
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    showError: (...args: any[]) => mockShowError(...args),
    showSuccess: vi.fn(),
  }),
}))

vi.mock('vue-i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-i18n')>()
  return {
    ...actual,
    useI18n: () => ({ t: (key: string) => key }),
  }
})

const SelectStub = defineComponent({
  name: 'SelectControlStub',
  props: {
    modelValue: {
      type: [String, Number],
      default: '',
    },
  },
  emits: ['update:modelValue'],
  template: '<div class="select-stub" />',
})

const PaginationStub = defineComponent({
  name: 'PaginationStub',
  template: '<div class="pagination-stub" />',
})

const runtimeConfig = {
  level: 'info',
  persist_access_logs: false,
  enable_sampling: false,
  sampling_initial: 100,
  sampling_thereafter: 100,
  caller: true,
  stacktrace_level: 'error',
  retention_days: 30,
  request_retention_days: 90,
}

const sinkHealth = {
  queue_depth: 0,
  queue_capacity: 5000,
  dropped_count: 0,
  write_failed_count: 0,
  written_count: 1,
  avg_write_delay_ms: 0,
}

describe('OpsSystemLogTable host support', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockListSystemLogs.mockResolvedValue({
      items: [
        {
          id: 1,
          created_at: '2026-07-14T00:10:01Z',
          host: 'api-node-1',
          level: 'warn',
          component: 'app',
          message: 'request failed',
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    })
    mockCleanupSystemLogs.mockResolvedValue({ deleted: 1 })
    mockGetSystemLogSinkHealth.mockResolvedValue(sinkHealth)
    mockGetRuntimeLogConfig.mockResolvedValue(runtimeConfig)
    mockUpdateRuntimeLogConfig.mockImplementation(async config => config)
    mockResetRuntimeLogConfig.mockResolvedValue(runtimeConfig)
  })

  it('renders the host and sends it with list and cleanup filters', async () => {
    const wrapper = mount(OpsSystemLogTable, {
      global: {
        stubs: {
          Select: SelectStub,
          Pagination: PaginationStub,
          Teleport: { template: '<div><slot /></div>' },
        },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('api-node-1')

    const hostLabel = wrapper.findAll('label').find((label) => label.text().includes('admin.ops.systemLogs.host'))
    expect(hostLabel).toBeDefined()
    await hostLabel!.find('input').setValue(' api-node-2 ')

    const searchButton = wrapper.findAll('button').find((button) => button.text() === 'admin.ops.systemLogs.search')
    expect(searchButton).toBeDefined()
    await searchButton!.trigger('click')
    await flushPromises()

    expect(mockListSystemLogs).toHaveBeenLastCalledWith(expect.objectContaining({ host: 'api-node-2' }))

    const cleanupButton = wrapper.findAll('button').find((button) => button.text() === 'admin.ops.systemLogs.cleanCurrentFilters')
    expect(cleanupButton).toBeDefined()
    await cleanupButton!.trigger('click')
    await wrapper.get('[data-testid="confirm-dialog-confirm"]').trigger('click')
    await flushPromises()

    expect(mockCleanupSystemLogs).toHaveBeenCalledWith(expect.objectContaining({ host: 'api-node-2' }))
  })

  it('keeps database access-log persistence opt-in', async () => {
    const wrapper = mount(OpsSystemLogTable, {
      global: {
        stubs: {
          Select: SelectStub,
          Pagination: PaginationStub,
        },
      },
    })
    await flushPromises()

    const label = wrapper.findAll('label').find((item) => item.text().includes('admin.ops.systemLogs.persistAccessLogs'))
    expect(label).toBeDefined()
    expect(label!.find('[role="switch"]').attributes('aria-checked')).toBe('false')
  })

  it.each([
    ['zh', zhLocale],
    ['en', enLocale],
  ])('defines the Host translation for %s', (_name, locale) => {
    expect(locale.admin.ops.systemLogs.host).toBe('Host')
    expect(locale.common.loadFailed).toBeTruthy()
    expect(locale.common.retry).toBeTruthy()
  })
})


describe('rolling log retention settings', () => {
  const mountTable = () => mount(OpsSystemLogTable, {
    attachTo: document.body,
    global: { stubs: { Select: SelectStub, Pagination: PaginationStub, Teleport: { template: '<div><slot /></div>' } } }
  })
  const saveButton = (wrapper: ReturnType<typeof mountTable>) => wrapper.findAll('button').find(button => button.text() === 'admin.ops.systemLogs.saveAndApply')!

  beforeEach(() => {
    vi.clearAllMocks()
    mockListSystemLogs.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 })
    mockGetSystemLogSinkHealth.mockResolvedValue(sinkHealth)
    mockGetRuntimeLogConfig.mockResolvedValue(runtimeConfig)
    mockUpdateRuntimeLogConfig.mockImplementation(async config => config)
    mockResetRuntimeLogConfig.mockResolvedValue(runtimeConfig)
  })

  it('opens settings on demand and keeps unsaved edits visible through a failed save', async () => {
    mockUpdateRuntimeLogConfig.mockRejectedValueOnce(new Error('temporary')).mockImplementationOnce(async config => config)
    const wrapper = mountTable()
    await flushPromises()
    const toggle = wrapper.get('[data-testid="log-settings-toggle"]')
    const panel = wrapper.get('#pearl-log-settings-panel')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(panel.isVisible()).toBe(false)
    await toggle.trigger('click')
    expect(panel.isVisible()).toBe(true)
    const requestDays = wrapper.findAll('.pearl-log-retention input')[1]!
    await requestDays.setValue('180')
    expect(toggle.attributes('disabled')).toBeDefined()
    expect(wrapper.get('.pearl-log-settings-unsaved').text()).toBe('opsControls.unsavedChanges')
    await toggle.trigger('click')
    expect(panel.isVisible()).toBe(true)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(panel.isVisible()).toBe(true)
    expect((requestDays.element as HTMLInputElement).valueAsNumber).toBe(180)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(toggle.attributes('disabled')).toBeUndefined()
    await toggle.trigger('click')
    expect(panel.isVisible()).toBe(false)
    await toggle.trigger('click')
    expect((requestDays.element as HTMLInputElement).valueAsNumber).toBe(180)
    expect(mockUpdateRuntimeLogConfig).toHaveBeenLastCalledWith(expect.objectContaining({ request_retention_days: 180 }))
  })

  it('loads and saves separate operations and request retention windows', async () => {
    const wrapper = mountTable()
    await flushPromises()
    const fields = wrapper.findAll('.pearl-log-retention input')
    expect(fields.map(field => (field.element as HTMLInputElement).valueAsNumber)).toEqual([30, 90])
    await fields[0]!.setValue('7')
    await fields[1]!.setValue('180')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockUpdateRuntimeLogConfig).toHaveBeenCalledWith(expect.objectContaining({ retention_days: 7, request_retention_days: 180 }))
    wrapper.unmount()
  })

  it('supports forever and rejects fractional or empty custom days', async () => {
    const wrapper = mountTable()
    await flushPromises()
    const requestField = wrapper.findAll('.pearl-log-retention input')[1]!
    await requestField.setValue('0')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockUpdateRuntimeLogConfig).toHaveBeenCalledWith(expect.objectContaining({ request_retention_days: 0 }))
    mockUpdateRuntimeLogConfig.mockClear()
    for (const value of [1.5, Number.NaN, -1, 3651]) {
      await requestField.setValue(Number.isNaN(value) ? '' : String(value))
      await saveButton(wrapper).trigger('click')
    }
    expect(mockUpdateRuntimeLogConfig).not.toHaveBeenCalled()
    expect(mockShowError).toHaveBeenCalledWith('admin.ops.systemLogs.retentionDaysInvalid')
    wrapper.unmount()
  })

  it('does not overwrite saved retention with defaults after a load failure', async () => {
    mockGetRuntimeLogConfig.mockRejectedValue(new Error('unavailable'))
    const wrapper = mountTable()
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    await saveButton(wrapper).trigger('click')
    expect(mockUpdateRuntimeLogConfig).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('recovers from a failed load using the visible retry and enables saving only after success', async () => {
    mockGetRuntimeLogConfig.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce({ ...runtimeConfig, retention_days: 14 })
    const wrapper = mountTable()
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('.pearl-log-retry button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.pearl-log-retry').exists()).toBe(false)
    expect(saveButton(wrapper).attributes('disabled')).toBeUndefined()
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockUpdateRuntimeLogConfig).toHaveBeenCalledWith(expect.objectContaining({ retention_days: 14 }))
  })

  it('preserves edits after a failed save and retries the same config', async () => {
    mockUpdateRuntimeLogConfig.mockRejectedValueOnce(new Error('temporary')).mockImplementationOnce(async config => config)
    const wrapper = mountTable()
    await flushPromises()
    await wrapper.findAll('.pearl-log-retention input')[1]!.setValue('180')
    await wrapper.get('#pearl-log-persist_access_logs').trigger('click')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockShowError).toHaveBeenCalledWith('admin.ops.systemLogs.runtimeConfigSaveFailed')
    expect(saveButton(wrapper).attributes('disabled')).toBeUndefined()
    expect((wrapper.findAll('.pearl-log-retention input')[1]!.element as HTMLInputElement).valueAsNumber).toBe(180)
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockUpdateRuntimeLogConfig).toHaveBeenLastCalledWith(expect.objectContaining({ request_retention_days: 180, persist_access_logs: true }))
  })

  it('rejects invalid operations-log retention without losing the request retention selection', async () => {
    const wrapper = mountTable()
    await flushPromises()
    const fields = wrapper.findAll('.pearl-log-retention input')
    for (const value of ['0', '1.5', '', '-1', '3651']) {
      await fields[0]!.setValue(value)
      await saveButton(wrapper).trigger('click')
    }
    expect(mockUpdateRuntimeLogConfig).not.toHaveBeenCalled()
    expect((fields[1]!.element as HTMLInputElement).valueAsNumber).toBe(90)
  })

  it('keeps reset cancellable and recovers from reset failure', async () => {
    mockResetRuntimeLogConfig.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce(runtimeConfig)
    const wrapper = mountTable()
    await flushPromises()
    const reset = wrapper.get('.pearl-log-reset')
    await wrapper.findAll('.pearl-log-retention input')[0]!.setValue('14')
    await reset.trigger('click')
    await wrapper.get('[data-testid="confirm-dialog-cancel"]').trigger('click')
    expect(mockResetRuntimeLogConfig).not.toHaveBeenCalled()
    await reset.trigger('click')
    await wrapper.get('[data-testid="confirm-dialog-confirm"]').trigger('click')
    await flushPromises()
    expect(mockShowError).toHaveBeenCalledWith('admin.ops.systemLogs.runtimeConfigResetFailed')
    expect((wrapper.findAll('.pearl-log-retention input')[0]!.element as HTMLInputElement).valueAsNumber).toBe(14)
    await reset.trigger('click')
    await wrapper.get('[data-testid="confirm-dialog-confirm"]').trigger('click')
    await flushPromises()
    expect((wrapper.findAll('.pearl-log-retention input')[0]!.element as HTMLInputElement).valueAsNumber).toBe(30)
  })

  it('makes a successful reset usable after the initial config load failed', async () => {
    mockGetRuntimeLogConfig.mockRejectedValueOnce(new Error('temporary'))
    const wrapper = mountTable()
    await flushPromises()
    expect(saveButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('.pearl-log-reset').trigger('click')
    await wrapper.get('[data-testid="confirm-dialog-confirm"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.pearl-log-retry').exists()).toBe(false)
    expect(saveButton(wrapper).attributes('disabled')).toBeUndefined()
    await wrapper.findAll('.pearl-log-retention input')[1]!.setValue('180')
    await saveButton(wrapper).trigger('click')
    await flushPromises()
    expect(mockUpdateRuntimeLogConfig).toHaveBeenLastCalledWith(expect.objectContaining({ request_retention_days: 180 }))
  })

  it('collapses advanced system log filters by default and shows active count', async () => {
    const wrapper = mount(OpsSystemLogTable, {
      attachTo: document.body,
      global: {
        stubs: {
          Select: SelectStub,
          Pagination: PaginationStub,
        },
      },
    })
    await flushPromises()
    const trigger = wrapper.get('[data-testid="system-logs-more-filters"]')
    const panel = wrapper.get('[data-testid="system-logs-advanced-filters"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(panel.isVisible()).toBe(false)

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(panel.isVisible()).toBe(true)

    const hostLabel = panel.findAll('label').find((label) => label.text().includes('admin.ops.systemLogs.host'))
    await hostLabel!.find('input').setValue('node-a')
    expect(trigger.text()).toContain('1')
  })

})
