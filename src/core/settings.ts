import {
  EVENT_SETTING_KEYS,
  EVENT_TYPES,
  type EventMode,
  type EventType,
  isEventMode
} from './events'
import { isValidSubnet } from './subnet'

export type PublisherSettings = {
  brokerUrl: string
  username: string
  clientId: string
  topicPrefix: string
  includeHost: boolean
  hostLabel: string
  homeSubnet: string
  includeProject: boolean
  eventModes: Record<EventType, EventMode>
}

// Reads `devEvents.<key>`; returns undefined when the user has not set it.
export type ConfigReader = (key: string) => unknown

export const NODE_PROTOCOLS = ['tcp:', 'mqtt:', 'ssl:', 'mqtts:', 'ws:', 'wss:'] as const
export const WEB_PROTOCOLS = ['ws:', 'wss:'] as const

export class SettingsError extends Error {
  readonly key: string
  readonly code: string

  constructor(key: string, code: string) {
    // Never include the offending value: a broker URL may carry a password.
    super(`Invalid setting devEvents.${key}: ${code}`)
    this.name = 'SettingsError'
    this.key = key
    this.code = code
  }
}

const HOST_LABEL = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

function readString(get: ConfigReader, key: string, fallback: string): string {
  const value = get(key)
  if (value === undefined) {
    return fallback
  }
  if (typeof value !== 'string') {
    throw new SettingsError(key, 'invalid_type')
  }
  return value.trim()
}

function readBoolean(get: ConfigReader, key: string, fallback: boolean): boolean {
  const value = get(key)
  if (value === undefined) {
    return fallback
  }
  if (typeof value !== 'boolean') {
    throw new SettingsError(key, 'invalid_type')
  }
  return value
}

function validateBrokerUrl(value: string, protocols: readonly string[]): void {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new SettingsError('brokerUrl', 'invalid_broker_url')
  }
  if (!protocols.includes(url.protocol)) {
    throw new SettingsError('brokerUrl', 'unsupported_broker_protocol')
  }
  if (url.hostname === '') {
    throw new SettingsError('brokerUrl', 'invalid_broker_url')
  }
  if (url.username !== '' || url.password !== '') {
    throw new SettingsError('brokerUrl', 'broker_url_has_credentials')
  }
}

function validateTopicPrefix(value: string): void {
  if (value.split('/').some((level) => level === '' || /[#+]/.test(level))) {
    throw new SettingsError('topicPrefix', 'invalid_topic_prefix')
  }
}

export function readSettings(get: ConfigReader, protocols: readonly string[]): PublisherSettings {
  const brokerUrl = readString(get, 'brokerUrl', 'tcp://localhost:1883')
  validateBrokerUrl(brokerUrl, protocols)

  const topicPrefix = readString(get, 'topicPrefix', 'dev-events')
  validateTopicPrefix(topicPrefix)

  const hostLabel = readString(get, 'hostLabel', '')
  if (hostLabel !== '' && !HOST_LABEL.test(hostLabel)) {
    throw new SettingsError('hostLabel', 'invalid_host_label')
  }

  const homeSubnet = readString(get, 'homeSubnet', '')
  if (!isValidSubnet(homeSubnet)) {
    throw new SettingsError('homeSubnet', 'invalid_home_subnet')
  }

  const eventModes = {} as Record<EventType, EventMode>
  for (const type of EVENT_TYPES) {
    const key = `events.${EVENT_SETTING_KEYS[type]}`
    const value = get(key)
    if (value !== undefined && !isEventMode(value)) {
      throw new SettingsError(key, 'invalid_type')
    }
    eventModes[type] = value ?? 'OFF'
  }

  return {
    brokerUrl,
    username: readString(get, 'username', ''),
    clientId: readString(get, 'clientId', ''),
    topicPrefix,
    includeHost: readBoolean(get, 'includeHost', true),
    hostLabel,
    homeSubnet,
    includeProject: readBoolean(get, 'includeProject', true),
    eventModes
  }
}

export function allEventsOff(settings: Pick<PublisherSettings, 'eventModes'>): boolean {
  return EVENT_TYPES.every((type) => settings.eventModes[type] === 'OFF')
}
