// Diagnostic codes are the only error detail that reaches logs and the status
// bar: never raw error messages, which can contain broker URLs or credentials.

export type ConnectionState = 'connecting' | 'connected' | 'disconnected' | 'error'

export type Diagnostics = {
  connectionState: ConnectionState
  lastError: string | null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const CONNECTION_FAILURES = new Map<unknown, string>([
  ['ECONNREFUSED', 'connection_refused'],
  ['ECONNRESET', 'connection_reset'],
  ['ENOTFOUND', 'broker_dns_failed'],
  ['EAI_AGAIN', 'broker_dns_failed'],
  ['ETIMEDOUT', 'connection_timeout'],
  ['ENETUNREACH', 'broker_unreachable'],
  ['EHOSTUNREACH', 'broker_unreachable'],
  ['CERT_HAS_EXPIRED', 'broker_tls_validation_failed'],
  ['DEPTH_ZERO_SELF_SIGNED_CERT', 'broker_tls_validation_failed'],
  ['SELF_SIGNED_CERT_IN_CHAIN', 'broker_tls_validation_failed'],
  ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'broker_tls_validation_failed'],
  ['ERR_TLS_CERT_ALTNAME_INVALID', 'broker_tls_validation_failed'],
  [4, 'broker_auth_failed'],
  [5, 'broker_auth_failed'],
  [134, 'broker_auth_failed'],
  [135, 'broker_auth_failed']
])

export function connectionFailure(error: unknown): string {
  if (!isRecord(error)) {
    return 'connection_failed'
  }
  if (error.message === 'connack timeout') {
    return 'broker_handshake_timeout'
  }
  return CONNECTION_FAILURES.get(error.code) ?? 'connection_failed'
}

export type StatusView = {
  text: string
  tooltip: string
  severity: 'ok' | 'warning' | 'error' | 'neutral'
}

const ICONS: Record<ConnectionState, string> = {
  connected: '$(radio-tower)',
  connecting: '$(sync~spin)',
  disconnected: '$(debug-disconnect)',
  error: '$(error)'
}

export function statusView(diagnostics: Diagnostics, allOff: boolean): StatusView {
  const { connectionState, lastError } = diagnostics
  const label = `${connectionState.charAt(0).toUpperCase()}${connectionState.slice(1)}`
  const severity =
    connectionState === 'connected'
      ? 'ok'
      : connectionState === 'error'
        ? 'error'
        : connectionState === 'disconnected'
          ? 'warning'
          : 'neutral'
  const lines = [`Dev Events MQTT connection: ${connectionState}`]
  if (lastError !== null) {
    lines.push(`Latest error: ${lastError}`)
  }
  if (allOff) {
    lines.push('All events are OFF.')
  }
  return { text: `${ICONS[connectionState]} MQTT: ${label}`, tooltip: lines.join('\n'), severity }
}
