import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useLoginAgreement } from '../useLoginAgreement'

const settings = { login_agreement_enabled: true, login_agreement_revision: 'v1', login_agreement_documents: [{ id: 'terms', title: 'Terms', content: 'Terms' }] }
beforeEach(() => { localStorage.clear(); vi.restoreAllMocks() })

describe('shared login and registration consent', () => {
  it('accepts the same revision across pages and gates a changed revision', () => {
    const login = useLoginAgreement(vi.fn())
    login.applyLoginAgreementSettings(settings)
    expect(login.showAgreementModal.value).toBe(true)
    login.acceptLoginAgreement()
    const register = useLoginAgreement(vi.fn())
    register.applyLoginAgreementSettings(settings)
    expect(register.agreementAccepted.value).toBe(true)
    register.applyLoginAgreementSettings({ ...settings, login_agreement_revision: 'v2', login_agreement_mode: 'checkbox' })
    expect(register.agreementAccepted.value).toBe(false)
    expect(register.showAgreementModal.value).toBe(false)
  })
  it('clears stored consent on rejection and preserves the page warning', () => {
    const warning = vi.fn()
    const agreement = useLoginAgreement(warning)
    agreement.applyLoginAgreementSettings(settings)
    agreement.acceptLoginAgreement()
    agreement.rejectLoginAgreement()
    expect(warning).toHaveBeenCalledOnce()
    agreement.applyLoginAgreementSettings(settings)
    expect(agreement.agreementAccepted.value).toBe(false)
    expect(agreement.showAgreementModal.value).toBe(true)
  })
  it('does not gate disabled or empty agreements and rejects malformed stored consent', () => {
    const agreement = useLoginAgreement(vi.fn())
    agreement.applyLoginAgreementSettings({ ...settings, login_agreement_enabled: false })
    expect(agreement.agreementAccepted.value).toBe(true)
    agreement.applyLoginAgreementSettings({ ...settings, login_agreement_documents: [] })
    expect(agreement.loginAgreementEnabled.value).toBe(false)
    localStorage.setItem('sub2api_login_agreement_consent', 'invalid-json')
    agreement.applyLoginAgreementSettings(settings)
    expect(agreement.agreementAccepted.value).toBe(false)
  })
  it('keeps the consent gate closed when persistence fails', () => {
    const agreement = useLoginAgreement(vi.fn())
    agreement.applyLoginAgreementSettings(settings)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('storage denied') })
    expect(() => agreement.acceptLoginAgreement()).toThrow('storage denied')
    expect(agreement.agreementAccepted.value).toBe(false)
  })
})
