import { WEB_PROTOCOLS } from '../core/settings'
import type { Platform } from './platform'

// The web extension host (vscode.dev, github.dev) runs in a browser worker:
// no hostname, no home directory, no network interfaces and no TCP sockets.
export function createWebPlatform(): Platform {
  return {
    kind: 'web',
    protocols: WEB_PROTOCOLS,
    ignoreCase: false,
    hostname: () => 'web',
    homeDir: () => undefined,
    localIpv4Addresses: () => undefined
  }
}
