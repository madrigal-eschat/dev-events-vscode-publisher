import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, test } from 'vitest'
import { NODE_PROTOCOLS, WEB_PROTOCOLS } from '../../src/core/settings'
import { createNodePlatform, externalIpv4Addresses } from '../../src/platform/node'
import { createWebPlatform } from '../../src/platform/web'

function entry(address: string, family: 'IPv4' | 'IPv6', internal: boolean): NetworkInterfaceInfo {
  return {
    address,
    family,
    internal,
    netmask: '',
    mac: '00:00:00:00:00:00',
    cidr: null,
    ...(family === 'IPv6' ? { scopeid: 0 } : {})
  } as NetworkInterfaceInfo
}

describe('externalIpv4Addresses', () => {
  test('keeps external IPv4 addresses only', () => {
    expect(
      externalIpv4Addresses({
        lo0: [entry('127.0.0.1', 'IPv4', true)],
        en0: [entry('fe80::1', 'IPv6', false), entry('192.168.1.5', 'IPv4', false)],
        en1: undefined
      })
    ).toEqual(['192.168.1.5'])
  })
})

describe('createNodePlatform', () => {
  test('reads the host from node:os', () => {
    const platform = createNodePlatform({
      hostname: () => 'jeff.local',
      homedir: () => '/Users/jeff',
      networkInterfaces: () => ({ en0: [entry('10.0.0.3', 'IPv4', false)] }),
      platform: 'darwin'
    })
    expect(platform.kind).toBe('node')
    expect(platform.protocols).toBe(NODE_PROTOCOLS)
    expect(platform.ignoreCase).toBe(false)
    expect(platform.hostname()).toBe('jeff.local')
    expect(platform.homeDir()).toBe('/Users/jeff')
    expect(platform.localIpv4Addresses()).toEqual(['10.0.0.3'])
  })

  test('is case-insensitive on Windows and tolerates missing data', () => {
    const platform = createNodePlatform({
      hostname: () => 'box',
      homedir: () => '',
      networkInterfaces: () => {
        throw new Error('denied')
      },
      platform: 'win32'
    })
    expect(platform.ignoreCase).toBe(true)
    expect(platform.homeDir()).toBeUndefined()
    expect(platform.localIpv4Addresses()).toEqual([])
  })

  test('defaults to the real operating system', () => {
    const platform = createNodePlatform()
    expect(typeof platform.hostname()).toBe('string')
    expect(Array.isArray(platform.localIpv4Addresses())).toBe(true)
  })
})

describe('createWebPlatform', () => {
  test('has no host details and only WebSocket transports', () => {
    const platform = createWebPlatform()
    expect(platform).toMatchObject({ kind: 'web', protocols: WEB_PROTOCOLS, ignoreCase: false })
    expect(platform.hostname()).toBe('web')
    expect(platform.homeDir()).toBeUndefined()
    expect(platform.localIpv4Addresses()).toBeUndefined()
  })
})
