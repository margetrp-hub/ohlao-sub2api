import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import SettingsReactRoutesCard from '../SettingsReactRoutesCard.vue'

const updateSettingsMock = vi.fn()
const fetchPublicSettingsMock = vi.fn()
const showSuccessMock = vi.fn()
const showErrorMock = vi.fn()

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}))

vi.mock('@/api/admin', () => ({
  adminAPI: {
    settings: {
      updateSettings: (...args: unknown[]) => updateSettingsMock(...args),
    },
  },
}))

vi.mock('@/stores', () => ({
  useAppStore: () => ({
    fetchPublicSettings: fetchPublicSettingsMock,
    showSuccess: showSuccessMock,
    showError: showErrorMock,
  }),
}))

describe('SettingsReactRoutesCard', () => {
  beforeEach(() => {
    updateSettingsMock.mockReset()
    fetchPublicSettingsMock.mockReset().mockResolvedValue(null)
    showSuccessMock.mockReset()
    showErrorMock.mockReset()
  })

  it('toggles Batch 1 routes, rejects reserved /admin prefix, and persists hot switch + one-click rollback', async () => {
    const model = reactive({ routes: [] as string[] })
    const wrapper = mount(SettingsReactRoutesCard, {
      props: {
        modelValue: model.routes,
        'onUpdate:modelValue': (next: string[]) => {
          model.routes = next
          void wrapper.setProps({ modelValue: next })
        },
      },
    })

    // Toggle /model-plaza on -> emits ['/model-plaza']
    await wrapper.find('[data-testid="react-route-check-/model-plaza"]').trigger('change')
    expect(model.routes).toEqual(['/model-plaza'])

    // Reject /admin custom route
    const customInput = wrapper.find('[data-testid="react-routes-custom-input"]')
    await customInput.setValue('/admin/settings')
    await wrapper.find('[data-testid="react-routes-custom-add"]').trigger('click')
    expect(wrapper.find('[role="alert"]').text()).toContain('errReservedRoute')
    expect(model.routes).toEqual(['/model-plaza'])

    // Apply hot switch now
    updateSettingsMock.mockResolvedValueOnce({ frontend_react_routes: ['/model-plaza'] })
    await wrapper.find('[data-testid="react-routes-apply-now"]').trigger('click')
    await flushPromises()
    expect(updateSettingsMock).toHaveBeenCalledWith({ frontend_react_routes: ['/model-plaza'] })
    expect(fetchPublicSettingsMock).toHaveBeenCalledWith(true)
    expect(showSuccessMock).toHaveBeenCalled()

    // One-click rollback all to Vue
    updateSettingsMock.mockResolvedValueOnce({ frontend_react_routes: [] })
    await wrapper.find('[data-testid="react-routes-rollback-all"]').trigger('click')
    await flushPromises()
    expect(updateSettingsMock).toHaveBeenLastCalledWith({ frontend_react_routes: [] })
    expect(model.routes).toEqual([])
  })
})
