import { homedir, hostname, type NetworkInterfaceInfo, networkInterfaces } from 'node:os'
import { NODE_PROTOCOLS } from '../core/settings'
import type { Platform } from './platform'

export function externalIpv4Addresses(interfaces: NodeJS.Dict<NetworkInterfaceInfo[]>): string[] {
  return Object.values(interfaces)
    .flat()
    .filter(
      (entry): entry is NetworkInterfaceInfo =>
        entry !== undefined && entry.family === 'IPv4' && !entry.internal
    )
    .map((entry) => entry.address)
}

type NodeOs = {
  hostname: () => string
  homedir: () => string
  networkInterfaces: () => NodeJS.Dict<NetworkInterfaceInfo[]>
  platform: string
}

export function createNodePlatform(
  os: NodeOs = { hostname, homedir, networkInterfaces, platform: process.platform }
): Platform {
  return {
    kind: 'node',
    protocols: NODE_PROTOCOLS,
    ignoreCase: os.platform === 'win32',
    hostname: () => os.hostname(),
    homeDir: () => os.homedir() || undefined,
    localIpv4Addresses: () => {
      try {
        return externalIpv4Addresses(os.networkInterfaces())
      } catch {
        // An unreadable interface list counts as "not on the home network".
        return []
      }
    }
  }
}
