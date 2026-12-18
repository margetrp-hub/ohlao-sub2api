import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zhSubsite from '@/i18n/locales/zh/subsite'
import { resetSubsiteWorkspaceState } from '@/composables/useSubsiteWorkspace'
import SubsiteFinanceView from '../subsite/SubsiteFinanceView.vue'

const api = vi.hoisted(() => ({
  getOverview: vi.fn(),
  transferCommissionToBalance: vi.fn(),
  listCommissionLedger: vi.fn().mockResolvedValue({ items: [] }),
  getUsageSummary: vi.fn().mockResolvedValue([]),
}))
const app = vi.hoisted(() => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@/api/subsiteAdmin', () => ({ default: api }))
vi.mock('@/stores/app', () => ({ useAppStore: () => app }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ refreshUser: async () => {} }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: vi.fn() }) }))
vi.mock('@/i18n', () => ({ getLocale: () => 'zh-CN' }))
vi.mock('@/components/subsite/SubsiteWorkspaceLayout.vue', () => ({ default: { template: '<div><slot /></div>' } }))
vi.mock('@/components/common/UserEmailAutocomplete.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/common/BaseDialog.vue', () => ({ default: { template: '<div />' } }))

const overview = (amount: number, status = 'active') => ({
  subsite: { status },
  wallet: { available_commission: amount, frozen_commission: 0.00012345, debt_balance: 0 },
})
const render = async (available = 12.34567891, status = 'active') => {
  api.getOverview.mockResolvedValue(overview(available, status))
  const wrapper = mount(SubsiteFinanceView, { global: { plugins: [createI18n({
    legacy: false, locale: 'zh', missingWarn: false, fallbackWarn: false, messages: { zh: { subsite: zhSubsite } },
  })] } })
  await flushPromises()
  const button = (text: string) => wrapper.findAll('button').find(b => b.text() === text)!
  return { wrapper, input: wrapper.get<HTMLInputElement>('#wallet-transfer-amount'), all: button('全部'), confirm: button('确认划转到主站余额') }
}
enableAutoUnmount(afterEach)
beforeEach(() => { resetSubsiteWorkspaceState(); vi.clearAllMocks() })

describe('commission transfers', () => {
  it.each([[12.34567891, '12.34567891'], [0.00000001, '0.00000001'], [10, '10']])('fills the exact available %s and waits for confirmation', async (value, text) => {
    const { wrapper, input, all, confirm } = await render(value as number)
    expect(wrapper.text()).toContain(text)
    expect(input.element.value).toBe('')
    await all.trigger('click')
    expect(input.element.value).toBe(text)
    expect(api.transferCommissionToBalance).not.toHaveBeenCalled()
    api.getOverview.mockResolvedValue(overview(0))
    api.transferCommissionToBalance.mockResolvedValue({ wallet: overview(0).wallet, new_user_balance: 12 })
    await Promise.all([confirm.trigger('click'), confirm.trigger('click')])
    await flushPromises()
    expect(api.transferCommissionToBalance).toHaveBeenCalledOnce()
    expect(api.transferCommissionToBalance).toHaveBeenCalledWith(value, '')
    expect(input.element.value).toBe('')
    expect(all.attributes('disabled')).toBeDefined()
    expect(app.showSuccess).toHaveBeenCalledOnce()
  })

  it('blocks round-up, invalid precision, non-decimal input and zero, allowing partial transfers', async () => {
    const { input, confirm, wrapper } = await render()
    for (const invalid of ['0', '-1', '2e-3', '0.123456789', '12.35']) {
      await input.setValue(invalid)
      expect(confirm.attributes('disabled')).toBeDefined()
      await confirm.trigger('click')
    }
    expect(api.transferCommissionToBalance).not.toHaveBeenCalled()
    expect(wrapper.get('#wallet-transfer-error').text()).toContain('12.34567891')
    await input.setValue('12.34')
    expect(confirm.attributes('disabled')).toBeUndefined()
  })

  it('reloads stale balances after rejection without retrying a transfer', async () => {
    const { input, all, confirm } = await render()
    await all.trigger('click')
    api.getOverview.mockResolvedValue(overview(3.25))
    api.transferCommissionToBalance.mockRejectedValueOnce({ reason: 'SUBSITE_INSUFFICIENT_BALANCE' })
    await confirm.trigger('click')
    await flushPromises()
    expect(api.transferCommissionToBalance).toHaveBeenCalledOnce()
    expect(app.showError).toHaveBeenCalledWith('可用佣金不足，请核对余额后重新填写')
    expect(input.element.value).toBe('')
    await all.trigger('click')
    expect(input.element.value).toBe('3.25')
  })

  it('keeps read-only wallets disabled', async () => {
    const { all, confirm, input } = await render(70, 'suspended')
    expect(all.attributes('disabled')).toBeDefined()
    expect(input.element.disabled).toBe(true)
    expect(confirm.attributes('disabled')).toBeDefined()
  })
})
