import { describe, expect, it } from 'vitest'
import { findInvalidIPPatterns, isValidIPPattern, parseIPList } from '../ipPattern'

describe('ipPattern utilities', () => {
  it('parses newline, comma, and semicolon separated IP lists cleanly', () => {
    expect(parseIPList(' 192.168.1.1 \n 10.0.0.0/24, 2001:db8::1 ; \n ')).toEqual([
      '192.168.1.1',
      '10.0.0.0/24',
      '2001:db8::1',
    ])
  })

  it('validates IPv4, IPv6, and CIDR patterns accurately', () => {
    expect(isValidIPPattern('1.2.3.4')).toBe(true)
    expect(isValidIPPattern('0.0.0.0/0')).toBe(true)
    expect(isValidIPPattern('192.168.1.0/24')).toBe(true)
    expect(isValidIPPattern('2001:db8::1')).toBe(true)
    expect(isValidIPPattern('::1')).toBe(true)
    expect(isValidIPPattern('2001:db8::/32')).toBe(true)
    expect(isValidIPPattern('::ffff:192.0.2.128')).toBe(true)

    expect(isValidIPPattern('')).toBe(false)
    expect(isValidIPPattern('999.1.1.1')).toBe(false)
    expect(isValidIPPattern('192.168.1.1/33')).toBe(false)
    expect(isValidIPPattern('2001:db8::/129')).toBe(false)
    expect(isValidIPPattern('not-an-ip')).toBe(false)
    expect(isValidIPPattern('192.168.01.1')).toBe(false)
  })

  it('returns only invalid entries from findInvalidIPPatterns', () => {
    expect(findInvalidIPPatterns(['1.1.1.1', 'bad-ip', '10.0.0.0/8', '256.0.0.1'])).toEqual([
      'bad-ip',
      '256.0.0.1',
    ])
  })
})
