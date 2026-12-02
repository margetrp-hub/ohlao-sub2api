import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import UserBalanceModal from '../UserBalanceModal.vue'
import type { AdminUser } from '@/types'
const mocks = vi.hoisted(() => ({ updateBalance: vi.fn(), showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@/api/admin', () => ({ adminAPI: { users: mocks } }))
vi.mock('@/stores/app', () => ({ useAppStore: () => mocks }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
enableAutoUnmount(afterEach)
beforeEach(() => { vi.clearAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => vi.restoreAllMocks())
describe('balance operation error feedback', () => {
  it.each([
    [{ message: 'User balance changed; retry' }, 'User balance changed; retry'],
    [{ response: { data: { detail: 'Legacy detail' } } }, 'Legacy detail'],
    [{}, 'common.error'],
  ])('shows the available API error and keeps the dialog open', async (error, message) => {
    mocks.updateBalance.mockRejectedValueOnce(error)
    const w = mount(UserBalanceModal, { props: { show: true, operation: 'add', user: { id: 1, email: 'a@example.com', balance: 5 } as AdminUser },
      global: { stubs: { BaseDialog: { template: '<div><slot /><slot name="footer" /></div>' } } } })
    await w.get('input[type="number"]').setValue('1')
    await w.get('form').trigger('submit'); await flushPromises()
    expect(mocks.showError).toHaveBeenCalledWith(message)
    expect(w.emitted('success')).toBeUndefined(); expect(w.emitted('close')).toBeUndefined()
    expect(w.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })
})


describe('balance draft continuity', () => {
  it('keeps amount and notes while viewing history, clears only for a different user, and submits unchanged API fields', async () => {
    const user = { id: 1, email: 'a@example.com', balance: 5 } as AdminUser
    const updated = { ...user, balance: 17.345678 }
    mocks.updateBalance.mockResolvedValueOnce(updated)
    const w = mount(UserBalanceModal, { props: { show: true, operation: 'add', user },
      global: { stubs: { BaseDialog: { props: ['show'], template: '<div v-if="show"><slot /><slot name="footer" /></div>' } } } })
    await w.get('input[type="number"]').setValue('12.345678')
    await w.get('textarea').setValue('Offline receipt verified')
    await w.get('.balance-form-history').trigger('click')
    expect(w.emitted('history')).toHaveLength(1)
    await w.setProps({ show: false })
    await w.setProps({ show: true })
    expect((w.get('input').element as HTMLInputElement).value).toBe('12.345678')
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('Offline receipt verified')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.updateBalance).toHaveBeenCalledWith(1, 12.345678, 'add', 'Offline receipt verified')
    expect(w.emitted('success')?.[0]).toEqual([updated])
    await w.setProps({ user: { ...user, id: 2 } })
    expect((w.get('input').element as HTMLInputElement).value).toBe('0')
    expect((w.get('textarea').element as HTMLTextAreaElement).value).toBe('')
  })
})
