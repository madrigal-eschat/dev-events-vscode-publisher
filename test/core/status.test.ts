import { describe, expect, test } from 'vitest'
import { connectionFailure, statusView } from '../../src/core/status'

describe('connectionFailure', () => {
  test.each([
    [{ code: 'ECONNREFUSED' }, 'connection_refused'],
    [{ code: 'ECONNRESET' }, 'connection_reset'],
    [{ code: 'ENOTFOUND' }, 'broker_dns_failed'],
    [{ code: 'ETIMEDOUT' }, 'connection_timeout'],
    [{ code: 'EHOSTUNREACH' }, 'broker_unreachable'],
    [{ code: 'CERT_HAS_EXPIRED' }, 'broker_tls_validation_failed'],
    [{ code: 5 }, 'broker_auth_failed'],
    [{ code: 135 }, 'broker_auth_failed'],
    [{ message: 'connack timeout' }, 'broker_handshake_timeout'],
    [{ code: 'EWHATEVER', message: 'mqtt://user:secret@host failed' }, 'connection_failed'],
    ['a string', 'connection_failed'],
    [null, 'connection_failed']
  ])('%j maps to %s', (error, code) => {
    expect(connectionFailure(error)).toBe(code)
  })
})

describe('statusView', () => {
  test('connected is ok', () => {
    expect(statusView({ connectionState: 'connected', lastError: null }, false)).toEqual({
      text: '$(radio-tower) MQTT: Connected',
      tooltip: 'Dev Events MQTT connection: connected',
      severity: 'ok'
    })
  })

  test('error shows the latest diagnostic code', () => {
    const view = statusView({ connectionState: 'error', lastError: 'broker_auth_failed' }, false)
    expect(view.severity).toBe('error')
    expect(view.text).toBe('$(error) MQTT: Error')
    expect(view.tooltip).toBe('Dev Events MQTT connection: error\nLatest error: broker_auth_failed')
  })

  test('disconnected is a warning and connecting is neutral', () => {
    expect(statusView({ connectionState: 'disconnected', lastError: null }, false).severity).toBe(
      'warning'
    )
    expect(statusView({ connectionState: 'connecting', lastError: null }, false).severity).toBe(
      'neutral'
    )
  })

  test('mentions when every event is OFF', () => {
    expect(statusView({ connectionState: 'connected', lastError: null }, true).tooltip).toContain(
      'All events are OFF.'
    )
  })
})
