import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { EventMode, EventType } from '../../src/core/events'
import {
  type HostInfo,
  type MqttClientLike,
  type MqttConnectionOptions,
  MqttPublisher,
  type PublisherOptions
} from '../../src/core/publisher'
import { NODE_PROTOCOLS, type PublisherSettings, readSettings } from '../../src/core/settings'
import type { Diagnostics } from '../../src/core/status'

type Handler = (...args: never[]) => void

class FakeClient implements MqttClientLike {
  handlers = new Map<string, Handler>()
  published: Array<{ topic: string; message: string; options: { qos: 0 } }> = []
  publishError: Error | undefined
  throwOnPublish = false
  throwOnEnd = false
  endCalls = 0

  on(event: string, listener: Handler): this {
    this.handlers.set(event, listener)
    return this
  }

  emit(event: string, ...args: unknown[]): void {
    const handler = this.handlers.get(event) as ((...values: unknown[]) => void) | undefined
    handler?.(...args)
  }

  end(_force?: boolean, callback?: () => void): this {
    this.endCalls += 1
    if (this.throwOnEnd) {
      throw new Error('end failed')
    }
    callback?.()
    return this
  }

  publish(
    topic: string,
    message: string,
    options: { qos: 0 },
    callback: (error?: Error | null) => void
  ): void {
    if (this.throwOnPublish) {
      throw new Error('publish threw')
    }
    this.published.push({ topic, message, options })
    callback(this.publishError)
  }
}

const TIME = new Date('2026-12-06T12:00:00.000Z')
const ID = '550e8400-e29b-41d4-a716-446655440000'

function settingsWith(
  overrides: Partial<Omit<PublisherSettings, 'eventModes'>> = {},
  modes: Partial<Record<EventType, EventMode>> = {}
): PublisherSettings {
  const base = readSettings(() => undefined, NODE_PROTOCOLS)
  return {
    ...base,
    clientId: 'client-1',
    ...overrides,
    eventModes: { ...base.eventModes, 'devevents.file.saved': 'FULL', ...modes }
  }
}

let client: FakeClient
let connectArgs: { url: string; options: MqttConnectionOptions } | undefined
let logs: string[]
let diagnostics: Diagnostics[]
let host: HostInfo

function create(options: Partial<PublisherOptions> = {}): MqttPublisher {
  return new MqttPublisher({
    settings: settingsWith(),
    specific: 'cursor',
    host,
    connect: (url, connectOptions) => {
      connectArgs = { url, options: connectOptions }
      return client
    },
    now: () => TIME,
    id: () => ID,
    log: (message) => logs.push(message),
    onDiagnostics: (value) => diagnostics.push(value),
    ...options
  })
}

function connected(options: Partial<PublisherOptions> = {}): MqttPublisher {
  const publisher = create(options)
  client.emit('connect')
  return publisher
}

beforeEach(() => {
  client = new FakeClient()
  connectArgs = undefined
  logs = []
  diagnostics = []
  host = { hostname: () => 'jeff.local', localIpv4Addresses: () => ['192.168.1.5'] }
})

describe('MqttPublisher connection', () => {
  test('connects with the client ID, without credentials by default', () => {
    create()
    expect(connectArgs).toEqual({
      url: 'tcp://localhost:1883',
      options: { clientId: 'client-1', reconnectPeriod: 5000, queueQoSZero: false }
    })
    expect(logs).toEqual(['MQTT connection attempt: tcp://localhost:1883'])
  })

  test('passes the username and password and logs only that credentials are used', () => {
    create({ settings: settingsWith({ username: 'me' }), password: 'hunter2' })
    expect(connectArgs?.options).toMatchObject({ username: 'me', password: 'hunter2' })
    expect(logs).toContain('MQTT login attempt: using configured credentials')
    expect(logs.join('\n')).not.toContain('hunter2')
  })

  test('ignores an empty password', () => {
    create({ password: '' })
    expect(connectArgs?.options).not.toHaveProperty('password')
  })

  test('tracks connection state and reports diagnostics', () => {
    const publisher = create()
    expect(publisher.diagnostics).toEqual({ connectionState: 'connecting', lastError: null })
    client.emit('error', Object.assign(new Error('x'), { code: 'ECONNREFUSED' }))
    expect(publisher.diagnostics).toEqual({
      connectionState: 'error',
      lastError: 'connection_refused'
    })
    client.emit('reconnect')
    expect(publisher.diagnostics.connectionState).toBe('connecting')
    client.emit('connect')
    expect(publisher.diagnostics).toEqual({ connectionState: 'connected', lastError: null })
    client.emit('close')
    expect(publisher.diagnostics.connectionState).toBe('disconnected')
    expect(diagnostics.map((d) => d.connectionState)).toEqual([
      'connecting',
      'error',
      'connecting',
      'connected',
      'disconnected'
    ])
    expect(logs).toContain('MQTT latest error: connection_refused')
    expect(logs.filter((line) => line.startsWith('MQTT connection attempt'))).toHaveLength(2)
  })

  test('does not repeat unchanged diagnostics', () => {
    create()
    client.emit('connect')
    client.emit('connect')
    expect(diagnostics).toHaveLength(2)
  })

  test('a throwing connect becomes an error state', () => {
    const publisher = create({
      connect: () => {
        throw new Error('bad')
      }
    })
    expect(publisher.diagnostics).toEqual({
      connectionState: 'error',
      lastError: 'connection_failed'
    })
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
  })

  test('a throwing diagnostics listener does not break the publisher', () => {
    const publisher = connected({
      onDiagnostics: () => {
        throw new Error('ui gone')
      }
    })
    expect(publisher.diagnostics.connectionState).toBe('connected')
  })

  test('an unparsable broker URL skips the attempt log but still connects', () => {
    create({ settings: settingsWith({ brokerUrl: 'not a url' }) })
    expect(logs).toEqual([])
    expect(connectArgs?.url).toBe('not a url')
  })

  test('works without optional callbacks', () => {
    const publisher = new MqttPublisher({
      settings: settingsWith(),
      specific: undefined,
      host,
      connect: () => client
    })
    client.emit('connect')
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(true)
    const message = JSON.parse(client.published[0]?.message as string)
    expect(message.source).toBe('editor/jeff/vscode')
    expect(message.id).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('MqttPublisher.publish', () => {
  test('publishes a CloudEvent at QoS 0 on the host topic', () => {
    const publisher = connected()
    const sent = publisher.publish('devevents.file.saved', (mode) => ({ mode }), '~/projects/app')
    expect(sent).toBe(true)
    expect(client.published).toHaveLength(1)
    const [entry] = client.published
    expect(entry?.topic).toBe('dev-events/jeff')
    expect(entry?.options).toEqual({ qos: 0 })
    expect(JSON.parse(entry?.message as string)).toEqual({
      specversion: '1.0',
      id: ID,
      type: 'devevents.file.saved',
      source: 'editor/jeff/vscode/cursor',
      sourcetype: 'editor',
      subject: '~/projects/app',
      time: '2026-12-06T12:00:00.000Z',
      data: { mode: 'FULL' }
    })
  })

  test('does not build or send an event whose mode is OFF', () => {
    const publisher = connected()
    const build = vi.fn(() => ({}))
    expect(publisher.publish('devevents.task.started', build)).toBe(false)
    expect(build).not.toHaveBeenCalled()
    expect(publisher.modeOf('devevents.task.started')).toBe('OFF')
    expect(publisher.modeOf('devevents.file.saved')).toBe('FULL')
  })

  test('passes REDACTED to the payload builder', () => {
    const publisher = connected({
      settings: settingsWith({}, { 'devevents.file.saved': 'REDACTED' })
    })
    publisher.publish('devevents.file.saved', (mode) => ({ mode }))
    expect(JSON.parse(client.published[0]?.message as string).data).toEqual({ mode: 'REDACTED' })
  })

  test('drops events until connected', () => {
    const publisher = create()
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
    expect(client.published).toEqual([])
  })

  test('omits the subject when includeProject is off', () => {
    const publisher = connected({ settings: settingsWith({ includeProject: false }) })
    publisher.publish('devevents.file.saved', () => ({}), '~/app')
    expect(JSON.parse(client.published[0]?.message as string)).not.toHaveProperty('subject')
  })

  test('uses the configured host label and topic options', () => {
    const publisher = connected({
      settings: settingsWith({ hostLabel: 'desk', includeHost: false, topicPrefix: 'home/ide' })
    })
    publisher.publish('devevents.file.saved', () => ({}))
    expect(client.published[0]?.topic).toBe('home/ide')
    expect(JSON.parse(client.published[0]?.message as string).source).toBe(
      'editor/desk/vscode/cursor'
    )
  })

  test('falls back to "unknown" when no host label can be derived', () => {
    host = { hostname: () => undefined, localIpv4Addresses: () => [] }
    const publisher = connected()
    publisher.publish('devevents.file.saved', () => ({}))
    expect(client.published[0]?.topic).toBe('dev-events/unknown')
  })

  test('publishes only on the home subnet', () => {
    let addresses = ['10.0.0.2']
    host = { hostname: () => 'jeff', localIpv4Addresses: () => addresses }
    const publisher = connected({ settings: settingsWith({ homeSubnet: '192.168.1.0/24' }) })
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
    addresses = ['192.168.1.20']
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(true)
  })

  test('fails closed when local addresses are unknown and a home subnet is set', () => {
    host = { hostname: () => 'web', localIpv4Addresses: () => undefined }
    const publisher = connected({ settings: settingsWith({ homeSubnet: '192.168.1.0/24' }) })
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
  })

  test('reports an invalid home subnet as a diagnostic', () => {
    const publisher = connected({ settings: settingsWith({ homeSubnet: 'nope' }) })
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
    expect(publisher.diagnostics).toEqual({
      connectionState: 'error',
      lastError: 'invalid_home_subnet'
    })
  })

  test('reports publish failures without throwing', () => {
    const publisher = connected()
    client.publishError = new Error('nope')
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(true)
    expect(publisher.diagnostics).toEqual({ connectionState: 'error', lastError: 'publish_failed' })
  })

  test('reports a throwing client publish', () => {
    const publisher = connected()
    client.throwOnPublish = true
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
    expect(publisher.diagnostics.lastError).toBe('publish_failed')
  })
})

describe('MqttPublisher.close', () => {
  test('ends the client once and stops publishing', async () => {
    const publisher = connected()
    const first = publisher.close()
    expect(publisher.close()).toBe(first)
    await first
    expect(client.endCalls).toBe(1)
    expect(publisher.diagnostics.connectionState).toBe('disconnected')
    expect(publisher.publish('devevents.file.saved', () => ({}))).toBe(false)
  })

  test('resolves when the client end throws', async () => {
    const publisher = connected()
    client.throwOnEnd = true
    await publisher.close()
    expect(publisher.diagnostics.connectionState).toBe('disconnected')
  })

  test('resolves when there is no client', async () => {
    const publisher = create({
      connect: () => {
        throw new Error('bad')
      }
    })
    await publisher.close()
    expect(publisher.diagnostics.connectionState).toBe('disconnected')
  })
})
