import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import ProfilePasskeyCard from '../ProfilePasskeyCard.vue'

const { listMock, renameMock, removeMock, registerMock, showSuccessMock, showErrorMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  renameMock: vi.fn(),
  removeMock: vi.fn(),
  registerMock: vi.fn(),
  showSuccessMock: vi.fn(),
  showErrorMock: vi.fn(),
}))

vi.mock('@/api', () => ({
  passkeyAPI: {
    isSupported: () => true,
    list: listMock,
    rename: renameMock,
    remove: removeMock,
    register: registerMock,
  },
}))

vi.mock('@/stores/app', () => ({
  useAppStore: () => ({
    showSuccess: showSuccessMock,
    showError: showErrorMock,
  }),
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
  }),
}))

enableAutoUnmount(afterEach)

describe('ProfilePasskeyCard rename dialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listMock.mockResolvedValue([
      {
        id: 7,
        name: 'MacBook Touch ID',
        backup: true,
        created_at: '2026-10-01T00:00:00Z',
        last_used_at: null,
      },
    ])
    renameMock.mockResolvedValue(undefined)
  })

  it('renames a passkey through BaseDialog without calling window.prompt', async () => {
    const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('Should Not Use Prompt')
    const wrapper = mount(ProfilePasskeyCard, {
      props: { enabled: true },
      global: {
        stubs: {
          Icon: true,
          BaseDialog: {
            props: ['show', 'title'],
            template: '<div v-if="show" data-testid="rename-dialog"><h3>{{ title }}</h3><slot /><slot name="footer" /></div>',
          },
        },
      },
    })
    await flushPromises()

    const editBtn = wrapper.findAll('button').find((b) => b.text() === 'common.edit')!
    await editBtn.trigger('click')
    expect(promptSpy).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="rename-dialog"]').exists()).toBe(true)

    await wrapper.get('#passkey-rename-input').setValue('Workstation Key')
    await wrapper.get('#passkey-rename-form').trigger('submit')
    await flushPromises()

    expect(renameMock).toHaveBeenCalledWith(7, 'Workstation Key')
    expect(showSuccessMock).toHaveBeenCalledWith('profile.passkey.renamed')
    expect(wrapper.find('[data-testid="rename-dialog"]').exists()).toBe(false)
    promptSpy.mockRestore()
  })
})
