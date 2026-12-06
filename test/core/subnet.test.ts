import { describe, expect, test } from 'vitest'
import { isInHomeSubnet, isValidSubnet, parseIpv4 } from '../../src/core/subnet'

describe('parseIpv4', () => {
  test('parses dotted quads', () => {
    expect(parseIpv4('0.0.0.0')).toBe(0)
    expect(parseIpv4('192.168.1.10')).toBe(0xc0a8010a)
    expect(parseIpv4('255.255.255.255')).toBe(0xffffffff)
  })

  test.each([
    '',
    '1.2.3',
    '1.2.3.4.5',
    '256.1.1.1',
    '1.2.3.-1',
    '01.2.3.4',
    'a.b.c.d',
    '1.2.3.4 ',
    '::1'
  ])('rejects %j', (value) => {
    expect(parseIpv4(value)).toBeUndefined()
  })
})

describe('isValidSubnet', () => {
  test.each(['', '192.168.1.0/24', '10.0.0.0/8', '0.0.0.0/0', '192.168.1.7/32'])(
    'accepts %j',
    (value) => {
      expect(isValidSubnet(value)).toBe(true)
    }
  )

  test.each([
    '192.168.1.0',
    '192.168.1.0/33',
    '192.168.1.0/-1',
    '192.168.1.0/x',
    'x/24',
    '/24',
    '1.2.3.0/24/1',
    '1.2.3.0/ 24'
  ])('rejects %j', (value) => {
    expect(isValidSubnet(value)).toBe(false)
  })
})

describe('isInHomeSubnet', () => {
  test('a blank subnet always permits publishing, even without addresses', () => {
    expect(isInHomeSubnet(undefined, '')).toBe(true)
    expect(isInHomeSubnet([], '')).toBe(true)
  })

  test('matches when any address is inside the subnet', () => {
    expect(isInHomeSubnet(['10.1.2.3', '192.168.1.44'], '192.168.1.0/24')).toBe(true)
  })

  test('does not match addresses outside the subnet', () => {
    expect(isInHomeSubnet(['192.168.2.44'], '192.168.1.0/24')).toBe(false)
  })

  test('ignores non-IPv4 addresses', () => {
    expect(isInHomeSubnet(['fe80::1', 'nonsense'], '0.0.0.0/0')).toBe(false)
  })

  test('handles /0 and /32 prefixes', () => {
    expect(isInHomeSubnet(['8.8.8.8'], '0.0.0.0/0')).toBe(true)
    expect(isInHomeSubnet(['192.168.1.7'], '192.168.1.7/32')).toBe(true)
    expect(isInHomeSubnet(['192.168.1.8'], '192.168.1.7/32')).toBe(false)
  })

  test('fails closed when local addresses are unknown and a subnet is set', () => {
    expect(isInHomeSubnet(undefined, '192.168.1.0/24')).toBe(false)
  })

  test('throws on an invalid subnet', () => {
    expect(() => isInHomeSubnet(['192.168.1.1'], '192.168.1.0')).toThrow('Invalid home subnet')
  })
})
