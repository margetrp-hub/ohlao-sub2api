import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import ProfilePersonalKeysCard from '../ProfilePersonalKeysCard.vue'

const { listMock, createMock, updateMock, revokeMock, copyMock } = vi.hoisted(() => ({
  listMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
  revokeMock: vi.fn(),
  copyMock: vi.fn()
}))

vi.mock('@/api/personalKeys', () => ({
  personalKeysAPI: {
    list: listMock,
    create: createMock,
    update: updateMock,
    revoke: revokeMock
  }
}))

vi.mock('@/composables/useClipboard', () => ({
  useClipboard: () => ({ copyToClipboard: copyMock })
}))

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: ref('zh-CN') })
}))

describe('ProfilePersonalKeysCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    copyMock.mockResolvedValue(true)
    listMock.mockResolvedValue({
      items: [
        {
          id: 'pk1',
          user_id: 1,
          name: 'existing-portal',
          description: '',
          key_prefix: 'uak_pk1...',
          scopes: ['profile:read', 'usage:read'],
          allowed_ips: [],
          enabled: true,
          created_at: '2026-12-02T00:00:00Z',
          updated_at: '2026-12-02T00:00:00Z'
        }
      ],
      allowed_scopes: ['profile:read', 'usage:read', 'keys:read']
    })
  })

  it('lists existing keys and creates a new key showing plaintext once', async () => {
    createMock.mockResolvedValueOnce({
      key: {
        id: 'pk2',
        user_id: 1,
        name: 'new-portal',
        description: '',
        key_prefix: 'uak_pk2...',
        scopes: ['profile:read', 'usage:read'],
        allowed_ips: ['198.51.100.0/24'],
        enabled: true,
        created_at: '2026-12-02T01:00:00Z',
        updated_at: '2026-12-02T01:00:00Z'
      },
      plaintext_key: 'uak_pk2.secret_once'
    })

    const wrapper = mount(ProfilePersonalKeysCard)
    await flushPromises()
    expect(wrapper.text()).toContain('existing-portal')
    expect(wrapper.text()).toContain('uak_pk1...')

    await wrapper.get('button').trigger('click')
    await wrapper.get('input[maxlength="80"]').setValue('new-portal')
    await wrapper.get('input[type="password"]').setValue('my-login-pass')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({
      name: 'new-portal',
      password: 'my-login-pass'
    }))
    expect(wrapper.text()).toContain('uak_pk2.secret_once')
  })

  it('requires login password before submitting creation request', async () => {
    const wrapper = mount(ProfilePersonalKeysCard)
    await flushPromises()

    await wrapper.get('button').trigger('click')
    await wrapper.get('input[maxlength="80"]').setValue('no-pass-portal')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(createMock).not.toHaveBeenCalled()
  })
})
