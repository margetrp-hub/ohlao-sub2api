import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PAYMENT_CURRENCY_OPTIONS,
  PROVIDER_CONFIG_FIELDS,
  getPaymentPopupFeatures,
  isBuiltInAlipayMethod,
  isBuiltInWxpayMethod,
  openSafePaymentPopup,
  parseEasyPayCustomMethods,
  serializeEasyPayCustomMethods,
} from '@/components/payment/providerConfig'

function findField(providerKey: string, key: string) {
  const fields = PROVIDER_CONFIG_FIELDS[providerKey] || []
  return fields.find(field => field.key === key)
}

describe('PROVIDER_CONFIG_FIELDS.wxpay', () => {
  it('keeps admin form validation aligned with backend-required credentials', () => {
    expect(findField('wxpay', 'publicKeyId')?.optional).toBeFalsy()
    expect(findField('wxpay', 'certSerial')?.optional).toBeFalsy()
  })

  it('only keeps the simplified visible credential set in the admin form', () => {
    expect(findField('wxpay', 'mpAppId')).toBeUndefined()
    expect(findField('wxpay', 'h5AppName')).toBeUndefined()
    expect(findField('wxpay', 'h5AppUrl')).toBeUndefined()
  })
})

describe('PROVIDER_CONFIG_FIELDS.airwallex', () => {
  it('adds currency config with CNY as the default', () => {
    const currency = findField('airwallex', 'currency')

    expect(currency?.defaultValue).toBe('CNY')
    expect(currency?.hintKey).toBe('admin.settings.payment.field_paymentCurrencyHint')
    expect(currency?.options).toBe(PAYMENT_CURRENCY_OPTIONS)
  })

  it('marks accountId as optional and explains when it can be left blank', () => {
    const accountId = findField('airwallex', 'accountId')

    expect(accountId?.optional).toBe(true)
    expect(accountId?.clearable).toBe(true)
    expect(accountId?.hintKey).toBe('admin.settings.payment.field_accountIdHint')
  })

  it('explains that apiBase must match the Airwallex key environment', () => {
    expect(findField('airwallex', 'apiBase')?.hintKey).toBe('admin.settings.payment.field_airwallexApiBaseHint')
  })
})

describe('PROVIDER_CONFIG_FIELDS.stripe', () => {
  it('adds currency config with CNY as the default', () => {
    const currency = findField('stripe', 'currency')

    expect(currency?.defaultValue).toBe('CNY')
    expect(currency?.hintKey).toBe('admin.settings.payment.field_paymentCurrencyHint')
    expect(currency?.options).toBe(PAYMENT_CURRENCY_OPTIONS)
  })
})

describe('EasyPay custom methods config', () => {
  it('parses customMethods from the JSON string stored in provider config', () => {
    expect(parseEasyPayCustomMethods(
      '[{"type":"ldc","upstreamType":"epay","displayName":"LDC"},{"type":"usdt_trc20","upstreamType":"usdt","displayName":"USDT-TRC20"}]',
    )).toEqual([
      { type: 'ldc', upstreamType: 'epay', displayName: 'LDC' },
      { type: 'usdt_trc20', upstreamType: 'usdt', displayName: 'USDT-TRC20' },
    ])
  })

  it('serializes non-empty custom methods into the config string format', () => {
    expect(serializeEasyPayCustomMethods([
      { type: 'ldc', upstreamType: 'epay', displayName: 'LDC' },
      { type: '  ', upstreamType: 'ignored', displayName: 'Ignored' },
      { type: 'usdt_trc20', upstreamType: 'usdt', displayName: '' },
    ])).toBe('[{"type":"ldc","upstreamType":"epay","displayName":"LDC"},{"type":"usdt_trc20","upstreamType":"usdt","displayName":""}]')
  })

  it('returns an empty string for invalid or empty custom methods', () => {
    expect(parseEasyPayCustomMethods('not-json')).toEqual([])
    expect(serializeEasyPayCustomMethods([{ type: '', upstreamType: 'epay', displayName: 'LDC' }])).toBe('')
  })
})

describe('built-in payment method helpers', () => {
  it('only treats exact built-in aliases as Alipay or WeChat Pay', () => {
    expect(isBuiltInAlipayMethod('alipay')).toBe(true)
    expect(isBuiltInAlipayMethod('alipay_direct')).toBe(true)
    expect(isBuiltInAlipayMethod('card_alipay')).toBe(false)

    expect(isBuiltInWxpayMethod('wxpay')).toBe(true)
    expect(isBuiltInWxpayMethod('wxpay_direct')).toBe(true)
    expect(isBuiltInWxpayMethod('card_wxpay')).toBe(false)
  })
})

describe('payment popup helpers', () => {
  const originalLocation = window.location

  function stubWindowLocation(initialHref = 'https://app.example.com/payment') {
    const locationMock = {
      origin: 'https://app.example.com',
      href: initialHref,
    }
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: locationMock,
    })
    return locationMock
  }

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    })
    vi.restoreAllMocks()
  })

  it('omits noopener/noreferrer by default and includes them only when isolateOpener is requested', () => {
    const defaultFeatures = getPaymentPopupFeatures()
    const isolatedFeatures = getPaymentPopupFeatures({ isolateOpener: true })

    expect(defaultFeatures).not.toContain('noopener')
    expect(defaultFeatures).not.toContain('noreferrer')
    expect(isolatedFeatures).toContain('noopener')
    expect(isolatedFeatures).toContain('noreferrer')
  })

  it('keeps external popup isolated and never navigates the parent tab when fallbackSameTab is false', () => {
    const locationMock = stubWindowLocation()
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(null)

    const result = openSafePaymentPopup('https://pay.example.com/checkout', false)

    expect(result).toBeNull()
    expect(openSpy).toHaveBeenCalledOnce()
    expect(openSpy.mock.calls[0]?.[2]).toContain('noopener,noreferrer')
    expect(locationMock.href).toBe('https://app.example.com/payment')
  })

  it('preserves opener without noopener/noreferrer for same-origin stripe popups', () => {
    stubWindowLocation()
    const popupWindow = { closed: false, opener: window } as unknown as Window
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(popupWindow)

    const result = openSafePaymentPopup('/payment/stripe?order_id=1', false)

    expect(result).toBe(popupWindow)
    expect(openSpy).toHaveBeenCalledOnce()
    expect(openSpy.mock.calls[0]?.[2]).not.toContain('noopener')
    expect(openSpy.mock.calls[0]?.[2]).not.toContain('noreferrer')
    expect(popupWindow.opener).toBe(window)
  })

  it('clears cross-origin opener and keeps parent tab when fallbackSameTab is true and popup opens', () => {
    const locationMock = stubWindowLocation()
    const popupWindow = { closed: false, opener: window } as unknown as Window
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(popupWindow)

    const result = openSafePaymentPopup('https://pay.example.com/checkout', true)

    expect(result).toBe(popupWindow)
    expect(openSpy.mock.calls[0]?.[2]).not.toContain('noopener')
    expect(popupWindow.opener).toBeNull()
    expect(locationMock.href).toBe('https://app.example.com/payment')
  })

  it('falls back to same-tab navigation only when fallbackSameTab is true and popup is actually blocked', () => {
    const locationMock = stubWindowLocation()
    vi.spyOn(window, 'open').mockReturnValue(null)

    const result = openSafePaymentPopup('https://pay.example.com/checkout', true)

    expect(result).toBeNull()
    expect(locationMock.href).toBe('https://pay.example.com/checkout')
  })

  it('blocks unsafe URLs without calling window.open', () => {
    const locationMock = stubWindowLocation()
    const openSpy = vi.spyOn(window, 'open')

    expect(openSafePaymentPopup('javascript:alert(1)', true)).toBeNull()
    expect(openSpy).not.toHaveBeenCalled()
    expect(locationMock.href).toBe('https://app.example.com/payment')
  })
})
