import { describe, expect, test } from 'vitest'
import { EVENT_SETTING_KEYS, EVENT_TYPES, isEventMode } from '../../src/core/events'
import {
  allEventsOff,
  NODE_PROTOCOLS,
  readSettings,
  SettingsError,
  WEB_PROTOCOLS
} from '../../src/core/settings'

function reader(values: Record<string, unknown>) {
  return (key: string): unknown => values[key]
}

describe('readSettings', () => {
  test('defaults match the sibling publishers and every event is OFF', () => {
    const settings = readSettings(reader({}), NODE_PROTOCOLS)
    expect(settings).toEqual({
      brokerUrl: 'tcp://localhost:1883',
      username: '',
      clientId: '',
      topicPrefix: 'dev-events',
      includeHost: true,
      hostLabel: '',
      homeSubnet: '',
      includeProject: true,
      eventModes: Object.fromEntries(EVENT_TYPES.map((type) => [type, 'OFF']))
    })
    expect(allEventsOff(settings)).toBe(true)
  })

  test('reads every configured value', () => {
    const settings = readSettings(
      reader({
        brokerUrl: 'mqtts://broker.example:8883',
        username: 'me',
        clientId: 'client-1',
        topicPrefix: 'home/dev-events',
        includeHost: false,
        hostLabel: 'laptop',
        homeSubnet: '192.168.1.0/24',
        includeProject: false,
        'events.fileSaved': 'FULL',
        'events.vcsBranchChanged': 'REDACTED'
      }),
      NODE_PROTOCOLS
    )
    expect(settings).toMatchObject({
      brokerUrl: 'mqtts://broker.example:8883',
      username: 'me',
      clientId: 'client-1',
      topicPrefix: 'home/dev-events',
      includeHost: false,
      hostLabel: 'laptop',
      homeSubnet: '192.168.1.0/24',
      includeProject: false
    })
    expect(settings.eventModes['devevents.file.saved']).toBe('FULL')
    expect(settings.eventModes['devevents.vcs.branch.changed']).toBe('REDACTED')
    expect(allEventsOff(settings)).toBe(false)
  })

  test('reads every event mode from its own setting key', () => {
    const values: Record<string, unknown> = {}
    for (const type of EVENT_TYPES) {
      values[`events.${EVENT_SETTING_KEYS[type]}`] = 'FULL'
    }
    const settings = readSettings(reader(values), NODE_PROTOCOLS)
    expect(Object.values(settings.eventModes).every((mode) => mode === 'FULL')).toBe(true)
  })

  test.each(['tcp', 'mqtt', 'ssl', 'mqtts', 'ws', 'wss'])('accepts %s broker URLs', (protocol) => {
    expect(
      readSettings(reader({ brokerUrl: `${protocol}://broker:1` }), NODE_PROTOCOLS).brokerUrl
    ).toBe(`${protocol}://broker:1`)
  })

  test('the web host accepts only WebSocket brokers', () => {
    expect(readSettings(reader({ brokerUrl: 'wss://broker/mqtt' }), WEB_PROTOCOLS).brokerUrl).toBe(
      'wss://broker/mqtt'
    )
    expect(() => readSettings(reader({}), WEB_PROTOCOLS)).toThrow(
      new SettingsError('brokerUrl', 'unsupported_broker_protocol')
    )
  })

  test.each([
    ['not a url', 'invalid_broker_url'],
    ['http://broker', 'unsupported_broker_protocol'],
    ['mqtt://', 'invalid_broker_url'],
    ['mqtt://user@broker', 'broker_url_has_credentials'],
    ['mqtt://user:secret@broker', 'broker_url_has_credentials']
  ])('rejects broker URL %j', (brokerUrl, code) => {
    expect(() => readSettings(reader({ brokerUrl }), NODE_PROTOCOLS)).toThrow(
      new SettingsError('brokerUrl', code)
    )
  })

  test('a credentials error never repeats the password', () => {
    try {
      readSettings(reader({ brokerUrl: 'mqtt://user:hunter2@broker' }), NODE_PROTOCOLS)
      expect.unreachable()
    } catch (error) {
      expect(String(error)).not.toContain('hunter2')
      expect(JSON.stringify(error)).not.toContain('hunter2')
    }
  })

  test.each([
    ['brokerUrl', 1],
    ['username', false],
    ['clientId', 3],
    ['topicPrefix', null],
    ['includeHost', 'yes'],
    ['hostLabel', 1],
    ['homeSubnet', 24],
    ['includeProject', 0],
    ['events.fileSaved', 'ON'],
    ['events.taskStarted', 1]
  ])('rejects a wrongly typed %s', (key, value) => {
    expect(() => readSettings(reader({ [key]: value }), NODE_PROTOCOLS)).toThrow(
      new SettingsError(key, 'invalid_type')
    )
  })

  test.each(['', 'a/#', 'a/+/b', '/lead', 'trail/', 'a//b'])(
    'rejects topic prefix %j',
    (prefix) => {
      expect(() => readSettings(reader({ topicPrefix: prefix }), NODE_PROTOCOLS)).toThrow(
        new SettingsError('topicPrefix', 'invalid_topic_prefix')
      )
    }
  )

  test.each(['has space', 'a/b', '#', '+', '-lead', 'é'])('rejects host label %j', (label) => {
    expect(() => readSettings(reader({ hostLabel: label }), NODE_PROTOCOLS)).toThrow(
      new SettingsError('hostLabel', 'invalid_host_label')
    )
  })

  test.each(['laptop', 'my-box_2', 'Box.1'])('accepts host label %j', (label) => {
    expect(readSettings(reader({ hostLabel: label }), NODE_PROTOCOLS).hostLabel).toBe(label)
  })

  test('trims surrounding whitespace from text settings', () => {
    const settings = readSettings(
      reader({
        brokerUrl: ' mqtt://broker ',
        hostLabel: ' laptop ',
        homeSubnet: ' 10.0.0.0/8 ',
        topicPrefix: ' dev-events '
      }),
      NODE_PROTOCOLS
    )
    expect(settings).toMatchObject({
      brokerUrl: 'mqtt://broker',
      hostLabel: 'laptop',
      homeSubnet: '10.0.0.0/8',
      topicPrefix: 'dev-events'
    })
  })

  test('rejects an invalid home subnet', () => {
    expect(() => readSettings(reader({ homeSubnet: '192.168.1.0' }), NODE_PROTOCOLS)).toThrow(
      new SettingsError('homeSubnet', 'invalid_home_subnet')
    )
  })

  test('SettingsError names the setting and the code', () => {
    const error = new SettingsError('brokerUrl', 'invalid_broker_url')
    expect(error.message).toBe('Invalid setting devEvents.brokerUrl: invalid_broker_url')
    expect(error.key).toBe('brokerUrl')
    expect(error.code).toBe('invalid_broker_url')
    expect(error.name).toBe('SettingsError')
  })
})

describe('isEventMode', () => {
  test('accepts only the three modes', () => {
    expect(['OFF', 'REDACTED', 'FULL', 'off', undefined].map(isEventMode)).toEqual([
      true,
      true,
      true,
      false,
      false
    ])
  })
})
