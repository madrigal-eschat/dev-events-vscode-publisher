import type { HostInfo } from '../core/publisher'

export type Platform = HostInfo & {
  kind: 'node' | 'web'
  // Broker URL protocols the host can open.
  protocols: readonly string[]
  // Home directory for `~/...` paths; undefined when there is none.
  homeDir(): string | undefined
  // Whether file paths compare case-insensitively (Windows).
  ignoreCase: boolean
}
